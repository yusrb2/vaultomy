import type {
  EcosystemAppId,
  EncryptedVaultEnvelope,
  LoginEntry,
  PendingBridgeHandoff,
  PinCardEntry,
  RecoveryCodeItem,
  RecoveryCodesEntry,
  SecretNoteEntry,
  VaultEntry,
  VaultEntryType,
  VaultFilterTab,
  VaultPayload,
} from '../types/vault';
import {
  VaultCryptoError,
  createEmptyVaultPayload,
  createVaultSession,
  decryptVault,
  destroySession,
  encryptVault,
  isValidEncryptedEnvelope,
  type VaultCryptoSession,
} from './crypto';
import { generatePassword, generatePin } from './generator';
import {
  clearClipboard,
  initNativeStatusBar,
  onAppBackground,
  onDeepLinkOpen,
  triggerHaptic,
  writeClipboard,
} from './platform';
import {
  loadEncryptedEnvelope,
  saveEncryptedEnvelope,
  writePublicMeta,
} from './storage';
import {
  animateBottomSheetIn,
  animateLockTransition,
  animateRedactHide,
  animateRedactReveal,
  animateUnlockTransition,
} from './animations';
import { initInteractiveGuide } from './guide';
import { applyStaticTranslations, getDict, onLangChange, toggleLang } from './i18n';
import { renderIcon } from './icons';

const AUTO_LOCK_SECONDS = 180;
const PEEK_DURATION_SECONDS = 10;
const CLIPBOARD_CLEAR_SECONDS = 20;

export interface VaultBridgeHooks {
  onBeforeOpenEntryModal?: (type: VaultEntryType) => void;
  onWalletomyJump?: () => void;
  onOpenGeneratorForField?: (
    mode: 'password' | 'pin',
    targetInput: HTMLInputElement
  ) => void;
  getPendingHandoff?: () => PendingBridgeHandoff | null;
  clearPendingHandoff?: () => void;
  onIncomingUrl?: (url: string) => PendingBridgeHandoff | null;
  onSyncMeta?: (
    status: 'uninitialized' | 'locked' | 'unlocked',
    entryCount: number,
    lastBackupAt: string | null
  ) => void;
  onParseBackupOrBridgeFile?: (raw: string) => EncryptedVaultEnvelope | null;
}

export interface VaultControllerHandle {
  lockVault: (reason?: string) => void;
  isUnlocked: () => boolean;
  getEnvelope: () => EncryptedVaultEnvelope | null;
  getPayload: () => VaultPayload | null;
  markBackupUpdated: () => Promise<void>;
  openEntryWithHandoff: (handoff: PendingBridgeHandoff) => void;
  showToastMessage: (message: string, seconds?: number) => void;
  copySecretWithAutoClear: (value: string, label?: string) => Promise<void>;
  resetAutoLock: () => void;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60)
    .toString()
    .padStart(2, '0');
  const secs = Math.floor(seconds % 60)
    .toString()
    .padStart(2, '0');
  return `${mins}:${secs}`;
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function initVaultController(
  hooks: VaultBridgeHooks = {}
): VaultControllerHandle {
  let session: VaultCryptoSession | null = null;
  let payload: VaultPayload | null = null;
  let activeFilter: VaultFilterTab = 'all';
  let searchQuery = '';
  let autoLockRemaining = AUTO_LOCK_SECONDS;
  let autoLockInterval: number | null = null;
  let clipboardInterval: number | null = null;
  let pendingDeleteId: string | null = null;
  let pendingDeleteTimeout: number | null = null;
  const peekTimers = new Map<string, number>();

  // DOM References
  const lockScreen = document.getElementById('lock-screen') as HTMLElement;
  const workspace = document.getElementById('vault-workspace') as HTMLElement;
  const unlockForm = document.getElementById('unlock-form') as HTMLFormElement;
  const masterInput = document.getElementById('master-passphrase') as HTMLInputElement;
  const toggleMasterBtn = document.getElementById('toggle-master-visibility') as HTMLButtonElement;
  const setupConfirmWrap = document.getElementById('setup-confirm-wrap') as HTMLElement;
  const setupConfirmInput = document.getElementById('master-passphrase-confirm') as HTMLInputElement;
  const unlockErrorEl = document.getElementById('unlock-error') as HTMLElement;
  const unlockSubmitBtn = document.getElementById('unlock-submit-btn') as HTMLButtonElement;
  const unlockSubmitLabel = document.getElementById('unlock-submit-label') as HTMLElement;
  const lockHeadline = document.getElementById('lock-headline') as HTMLElement;
  const lockReasonBanner = document.getElementById('lock-reason-banner') as HTMLElement;
  const lockImportBtn = document.getElementById('lock-import-backup-btn') as HTMLButtonElement;
  const lockImportInput = document.getElementById('lock-import-file-input') as HTMLInputElement;
  const toggleThemeLockBtn = document.getElementById('toggle-theme-lock-btn') as HTMLButtonElement | null;
  const toggleThemeWorkspaceBtn = document.getElementById('toggle-theme-workspace-btn') as HTMLButtonElement | null;
  const langToggleLockBtn = document.getElementById('lang-toggle-lock') as HTMLButtonElement | null;
  const langToggleWorkspaceBtn = document.getElementById('lang-toggle-workspace') as HTMLButtonElement | null;
  const openGuideLockBtn = document.getElementById('open-guide-lock-btn') as HTMLButtonElement | null;
  const openGuideWorkspaceBtn = document.getElementById('open-guide-workspace-btn') as HTMLButtonElement | null;
  const startGuideBtn = document.getElementById('start-guide-btn') as HTMLButtonElement | null;

  const autolockTimerEl = document.getElementById('autolock-timer') as HTMLElement;
  const lockVaultBtn = document.getElementById('lock-vault-btn') as HTMLButtonElement;
  const searchInput = document.getElementById('vault-search-input') as HTMLInputElement;
  const addEntryBtn = document.getElementById('add-entry-btn') as HTMLButtonElement | null;
  const fabAddEntryBtn = document.getElementById('fab-add-entry-btn') as HTMLButtonElement | null;
  const emptyAddFirstBtn = document.getElementById('empty-add-first-btn') as HTMLButtonElement | null;
  const entriesListEl = document.getElementById('vault-entries-list') as HTMLElement;
  const emptyStateEl = document.getElementById('vault-empty-state') as HTMLElement;
  const filterTabBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-filter-tab]')
  );

  // Ecosystem Drawer
  const ecosystemDrawer = document.getElementById('ecosystem-drawer') as HTMLElement;
  const ecosystemDrawerPanel = document.getElementById('ecosystem-drawer-panel') as HTMLElement;
  const ecosystemBackdrop = document.getElementById('ecosystem-drawer-backdrop') as HTMLElement;
  const openEcosystemBtn = document.getElementById('open-ecosystem-btn') as HTMLButtonElement;
  const closeEcosystemBtn = document.getElementById('close-ecosystem-btn') as HTMLButtonElement;

  // Entry Modal
  const entryModal = document.getElementById('entry-modal') as HTMLElement;
  const entryModalPanel = document.getElementById('entry-modal-panel') as HTMLElement;
  const entryModalTitle = document.getElementById('entry-modal-title') as HTMLElement;
  const entrySourceBadge = document.getElementById('entry-source-badge') as HTMLElement;
  const entryForm = document.getElementById('entry-form') as HTMLFormElement;
  const closeEntryModalBtn = document.getElementById('close-entry-modal-btn') as HTMLButtonElement;
  const cancelEntryModalBtn = document.getElementById('cancel-entry-modal-btn') as HTMLButtonElement;
  const entryIdInput = document.getElementById('entry-id-input') as HTMLInputElement;
  const entryTypeInput = document.getElementById('entry-type-input') as HTMLInputElement;
  const entrySourceAppInput = document.getElementById('entry-source-app-input') as HTMLInputElement;
  const entryTitleInput = document.getElementById('entry-title-input') as HTMLInputElement;
  const entryNotesInput = document.getElementById('entry-notes-input') as HTMLInputElement;
  const entryFormError = document.getElementById('entry-form-error') as HTMLElement;
  const entryTypeBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('.entry-type-btn')
  );

  const loginUsernameInput = document.getElementById('login-username-input') as HTMLInputElement;
  const loginPasswordInput = document.getElementById('login-password-input') as HTMLInputElement;
  const loginUrlInput = document.getElementById('login-url-input') as HTMLInputElement;
  const entryGenPasswordBtn = document.getElementById('entry-generate-password-btn') as HTMLButtonElement;

  const pincardIssuerInput = document.getElementById('pincard-issuer-input') as HTMLInputElement;
  const pincardNumberInput = document.getElementById('pincard-number-input') as HTMLInputElement;
  const pincardPinInput = document.getElementById('pincard-pin-input') as HTMLInputElement;
  const entryGenPinBtn = document.getElementById('entry-generate-pin-btn') as HTMLButtonElement;

  const recoveryServiceInput = document.getElementById('recovery-service-input') as HTMLInputElement;
  const recoveryCodesTextarea = document.getElementById('recovery-codes-textarea') as HTMLTextAreaElement;

  const secretNoteTextarea = document.getElementById('secret-note-textarea') as HTMLTextAreaElement;
  const noteQuarantineInfo = document.getElementById('note-quarantine-info') as HTMLElement;
  const noteQuarantineText = document.getElementById('note-quarantine-text') as HTMLElement;

  // Clipboard Toast
  const toastEl = document.getElementById('clipboard-toast') as HTMLElement;
  const toastTextEl = document.getElementById('clipboard-toast-text') as HTMLElement;
  const toastBarEl = document.getElementById('clipboard-toast-bar') as HTMLElement;

  function syncMeta(status: 'uninitialized' | 'locked' | 'unlocked'): void {
    const existing = loadEncryptedEnvelope();
    const count = payload ? payload.entries.length : existing?.entryCount ?? 0;
    const backupAt = payload?.lastBackupAt ?? null;
    const updatedAt = payload?.updatedAt ?? existing?.updatedAt ?? null;

    if (hooks.onSyncMeta) {
      hooks.onSyncMeta(status, count, backupAt);
    } else {
      writePublicMeta({
        protocol: 'yusrb2-bridge-v1',
        app: 'vaultomy',
        status,
        entryCount: count,
        lastBackupAt: backupAt,
        updatedAt,
      });
    }
  }

  function refreshLockMode(): void {
    const dict = getDict();
    const existing = loadEncryptedEnvelope();
    if (!existing) {
      lockHeadline.textContent = dict.lock.headlineSetup;
      unlockSubmitLabel.textContent = dict.lock.submitCreate;
      setupConfirmWrap.classList.remove('hidden');
      setupConfirmInput.required = true;
      syncMeta('uninitialized');
    } else {
      lockHeadline.textContent = dict.lock.headlineLocked;
      unlockSubmitLabel.textContent = dict.lock.submitUnlock;
      setupConfirmWrap.classList.add('hidden');
      setupConfirmInput.required = false;
      syncMeta('locked');
    }
  }

  function clearAllPeekTimers(): void {
    for (const timerId of peekTimers.values()) {
      window.clearInterval(timerId);
    }
    peekTimers.clear();
  }

  function showToastMessage(message: string, seconds = 4): void {
    if (clipboardInterval !== null) {
      window.clearInterval(clipboardInterval);
      clipboardInterval = null;
    }
    toastTextEl.textContent = message;
    toastBarEl.style.width = '100%';
    toastEl.classList.remove('hidden');

    let remaining = seconds;
    clipboardInterval = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (clipboardInterval !== null) {
          window.clearInterval(clipboardInterval);
          clipboardInterval = null;
        }
        toastEl.classList.add('hidden');
      } else {
        toastBarEl.style.width = `${Math.max(0, (remaining / seconds) * 100)}%`;
      }
    }, 1000);
  }

  async function copySecretWithAutoClear(
    value: string,
    label: string = getDict().toast.defaultLabel
  ): Promise<void> {
    const copied = await writeClipboard(value);
    if (!copied) {
      showToastMessage(getDict().toast.copyFailed, 4);
      return;
    }

    await triggerHaptic('light');
    if (clipboardInterval !== null) {
      window.clearInterval(clipboardInterval);
      clipboardInterval = null;
    }

    let remaining = CLIPBOARD_CLEAR_SECONDS;
    toastTextEl.textContent = getDict().toast.copiedCountdown(label, remaining);
    toastBarEl.style.width = '100%';
    toastEl.classList.remove('hidden');

    clipboardInterval = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (clipboardInterval !== null) {
          window.clearInterval(clipboardInterval);
          clipboardInterval = null;
        }
        void clearClipboard();
        toastEl.classList.add('hidden');
      } else {
        toastTextEl.textContent = getDict().toast.copiedCountdown(label, remaining);
        toastBarEl.style.width = `${(remaining / CLIPBOARD_CLEAR_SECONDS) * 100}%`;
      }
    }, 1000);
  }

  function updateAutoLockDisplay(): void {
    autolockTimerEl.textContent = formatDuration(autoLockRemaining);
    if (autoLockRemaining <= 30) {
      autolockTimerEl.classList.remove('text-[var(--ink)]');
      autolockTimerEl.classList.add('text-[var(--crimson)]');
    } else {
      autolockTimerEl.classList.remove('text-[var(--crimson)]');
      autolockTimerEl.classList.add('text-[var(--ink)]');
    }
  }

  function resetAutoLock(): void {
    if (!session || session.locked) return;
    autoLockRemaining = AUTO_LOCK_SECONDS;
    updateAutoLockDisplay();
  }

  function startAutoLockTicker(): void {
    if (autoLockInterval !== null) {
      window.clearInterval(autoLockInterval);
    }
    autoLockRemaining = AUTO_LOCK_SECONDS;
    updateAutoLockDisplay();
    autoLockInterval = window.setInterval(() => {
      if (!session || session.locked) return;
      autoLockRemaining -= 1;
      updateAutoLockDisplay();
      if (autoLockRemaining <= 0) {
        lockVault(getDict().lock.idleLockReason);
      }
    }, 1000);
  }

  function lockVault(reason?: string): void {
    if (autoLockInterval !== null) {
      window.clearInterval(autoLockInterval);
      autoLockInterval = null;
    }
    clearAllPeekTimers();
    destroySession(session);
    session = null;
    payload = null;
    pendingDeleteId = null;

    // Wipe decrypted DOM nodes immediately
    entriesListEl.innerHTML = '';
    searchInput.value = '';
    searchQuery = '';
    closeEntryModal();
    closeEcosystemDrawer();

    masterInput.value = '';
    setupConfirmInput.value = '';
    unlockErrorEl.classList.add('hidden');

    if (reason) {
      lockReasonBanner.textContent = reason;
      lockReasonBanner.classList.remove('hidden');
    } else {
      lockReasonBanner.classList.add('hidden');
    }

    syncMeta('locked');
    void triggerHaptic('warning');

    if (!workspace.classList.contains('hidden')) {
      animateLockTransition(workspace, lockScreen);
    }
  }

  async function persistVault(): Promise<void> {
    if (!session || !payload || session.locked) {
      throw new Error('Brankas terkunci.');
    }
    payload.updatedAt = new Date().toISOString();
    const envelope = await encryptVault(session, payload);
    saveEncryptedEnvelope(envelope);
    syncMeta('unlocked');
  }

  function updateCategoryCounts(): void {
    const entries = payload?.entries ?? [];
    const counts = {
      all: entries.length,
      login: entries.filter((e) => e.type === 'login').length,
      pin_card: entries.filter((e) => e.type === 'pin_card').length,
      recovery_note: entries.filter(
        (e) => e.type === 'recovery_codes' || e.type === 'secret_note'
      ).length,
    };

    for (const [key, value] of Object.entries(counts)) {
      const span = document.querySelector(`[data-count="${key}"]`);
      if (span) span.textContent = String(value);
    }
  }

  function matchesFilterAndSearch(entry: VaultEntry): boolean {
    if (activeFilter === 'login' && entry.type !== 'login') return false;
    if (activeFilter === 'pin_card' && entry.type !== 'pin_card') return false;
    if (
      activeFilter === 'recovery_note' &&
      entry.type !== 'recovery_codes' &&
      entry.type !== 'secret_note'
    ) {
      return false;
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;

    const haystacks: string[] = [entry.title, entry.notes ?? ''];
    if (entry.type === 'login') {
      haystacks.push(entry.username, entry.url ?? '');
    } else if (entry.type === 'pin_card') {
      haystacks.push(entry.issuer, entry.cardOrAccountNumber);
    } else if (entry.type === 'recovery_codes') {
      haystacks.push(entry.service);
    } else if (entry.type === 'secret_note') {
      haystacks.push(entry.quarantinedFrom ?? '');
    }

    return haystacks.some((item) => item.toLowerCase().includes(q));
  }

  function renderRedactedField(
    entryId: string,
    fieldKey: string,
    label: string,
    secretValue: string
  ): string {
    const dict = getDict();
    const peekId = `${entryId}:${fieldKey}`;
    return `
      <div class="flex flex-wrap items-center justify-between gap-2 py-2.5 border-t border-[var(--border-soft)]">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span class="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">${escapeHtml(label)}</span>
            <span data-peek-countdown="${escapeHtml(peekId)}" class="hidden vault-pill text-[9px] border border-[var(--border)] bg-[var(--blush)] text-[var(--blush-ink)]">10d</span>
          </div>
          <div class="redacted-strip mt-1 max-w-full">
            <span data-curtain="${escapeHtml(peekId)}" class="redacted-curtain" aria-hidden="false"></span>
            <span class="redacted-value text-sm break-all text-[var(--ink)]">${escapeHtml(secretValue)}</span>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-action="peek"
            data-peek-id="${escapeHtml(peekId)}"
            class="vault-key min-h-12 min-w-12 px-3 rounded-xl bg-[var(--surface-soft)] text-[var(--ink)] inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider"
          >
            ${renderIcon('eye')}
            <span>${escapeHtml(dict.common.peek)}</span>
          </button>
          <button
            type="button"
            data-action="copy"
            data-copy-label="${escapeHtml(label)}"
            data-copy-value="${escapeHtml(secretValue)}"
            class="vault-key min-h-12 min-w-12 px-3 rounded-xl bg-[var(--surface)] text-[var(--ink)] inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider"
          >
            ${renderIcon('copy')}
            <span>${escapeHtml(dict.common.copy)}</span>
          </button>
        </div>
      </div>
    `;
  }

  function renderEntryRow(entry: VaultEntry): string {
    const dict = getDict();
    const typeBadges: Record<VaultEntryType, { label: string; icon: string; pillClass: string }> = {
      login: {
        label: dict.entry.badgeLogin,
        icon: renderIcon('key-round', 'w-3.5 h-3.5'),
        pillClass: 'bg-[var(--porcelain)] text-[var(--porcelain-ink)]',
      },
      pin_card: {
        label: dict.entry.badgePin,
        icon: renderIcon('credit-card', 'w-3.5 h-3.5'),
        pillClass: 'bg-[var(--mustard-soft)] text-[var(--mustard-ink)]',
      },
      recovery_codes: {
        label: dict.entry.badgeRecovery,
        icon: renderIcon('shield-alert', 'w-3.5 h-3.5'),
        pillClass: 'bg-[var(--accent-soft)] text-[var(--accent-ink)]',
      },
      secret_note: {
        label: dict.entry.badgeNote,
        icon: renderIcon('file-text', 'w-3.5 h-3.5'),
        pillClass: 'bg-[var(--mint)] text-[var(--mint-ink)]',
      },
    };

    const badge = typeBadges[entry.type];
    const sourceTag = entry.sourceApp
      ? `<span class="vault-pill text-[9px] border border-[var(--mustard)] bg-[var(--mustard-soft)] text-[var(--mustard-ink)]">via ${escapeHtml(entry.sourceApp)}</span>`
      : '';
    const isFav = Boolean(entry.favorite);

    let bodyHtml = '';

    if (entry.type === 'login') {
      bodyHtml = `
        <div class="flex flex-wrap items-center justify-between gap-2 py-2 border-t border-[var(--border-soft)]">
          <div class="min-w-0">
            <span class="block font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">${escapeHtml(dict.entry.cardUsername)}</span>
            <p class="font-mono text-sm text-[var(--ink)] break-all mt-0.5">${escapeHtml(entry.username || '-')}</p>
          </div>
          ${
            entry.username
              ? `<button type="button" data-action="copy" data-copy-label="${escapeHtml(dict.entry.cardUsername)}" data-copy-value="${escapeHtml(entry.username)}" class="vault-key min-h-12 min-w-12 px-3 rounded-xl bg-[var(--surface)] text-[var(--ink)] inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider">${renderIcon('copy')}<span>${escapeHtml(dict.common.copy)}</span></button>`
              : ''
          }
        </div>
        ${renderRedactedField(entry.id, 'password', dict.entry.passwordLabel, entry.password)}
        ${
          entry.url
            ? `<p class="pt-2 border-t border-[var(--border-soft)] font-mono text-xs text-[var(--ink-muted)] truncate">URL: <span class="text-[var(--ink)]">${escapeHtml(entry.url)}</span></p>`
            : ''
        }
      `;
    } else if (entry.type === 'pin_card') {
      bodyHtml = `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2 border-t border-[var(--border-soft)]">
          <div>
            <span class="block font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">${escapeHtml(dict.entry.cardIssuer)}</span>
            <p class="text-sm font-semibold mt-0.5">${escapeHtml(entry.issuer || '-')}</p>
          </div>
          <div>
            <span class="block font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">${escapeHtml(dict.entry.cardAccount)}</span>
            <p class="font-mono text-sm mt-0.5">${escapeHtml(entry.cardOrAccountNumber || '-')}</p>
          </div>
        </div>
        ${renderRedactedField(entry.id, 'pin', dict.entry.cardPin, entry.pin)}
        <div class="pt-2.5 border-t border-[var(--border-soft)] flex flex-wrap items-center justify-between gap-2">
          <span class="font-mono text-[11px] text-[var(--ink-muted)]">${escapeHtml(dict.entry.cardWalletomyHint)}</span>
          <button
            type="button"
            data-action="open-walletomy"
            class="vault-key min-h-12 px-3.5 rounded-full bg-[var(--mint)] text-[var(--mint-ink)] inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider"
          >
            <span>${escapeHtml(dict.entry.cardOpenWalletomy)}</span>
            ${renderIcon('external-link', 'w-3.5 h-3.5')}
          </button>
        </div>
      `;
    } else if (entry.type === 'recovery_codes') {
      const remaining = entry.codes.filter((c) => !c.used).length;
      const codesRows = entry.codes
        .map((item, idx) => {
          const codePeekId = `${entry.id}:code:${idx}`;
          return `
          <div class="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-[var(--border-soft)] last:border-b-0">
            <div class="flex items-center gap-2 min-w-0">
              <div class="redacted-strip">
                <span data-curtain="${escapeHtml(codePeekId)}" class="redacted-curtain" aria-hidden="false"></span>
                <span class="redacted-value text-xs ${item.used ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink)]'}">${escapeHtml(item.code)}</span>
              </div>
              <span data-peek-countdown="${escapeHtml(codePeekId)}" class="hidden vault-pill text-[9px] border border-[var(--border)] bg-[var(--blush)] text-[var(--blush-ink)]">10d</span>
            </div>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                data-action="peek"
                data-peek-id="${escapeHtml(codePeekId)}"
                class="vault-key min-h-12 min-w-12 px-2.5 rounded-xl bg-[var(--surface)] text-[var(--ink)] inline-flex items-center gap-1 text-xs font-mono font-bold uppercase tracking-wider"
              >
                ${renderIcon('eye', 'w-3.5 h-3.5')}
                <span>${escapeHtml(dict.common.peek)}</span>
              </button>
              <button
                type="button"
                data-action="toggle-code"
                data-entry-id="${escapeHtml(entry.id)}"
                data-code-index="${idx}"
                class="vault-key min-h-12 px-2.5 rounded-xl ${item.used ? 'bg-[var(--surface-soft)] text-[var(--ink-muted)]' : 'bg-[var(--surface)] text-[var(--ink)]'} font-mono text-[11px] font-bold uppercase tracking-wider"
              >
                ${item.used ? escapeHtml(dict.entry.cardUsed) : escapeHtml(dict.entry.cardMarkUsed)}
              </button>
              <button
                type="button"
                data-action="copy"
                data-copy-label="2FA"
                data-copy-value="${escapeHtml(item.code)}"
                class="vault-key min-h-12 min-w-12 px-2.5 rounded-xl bg-[var(--surface)] text-[var(--ink)] inline-flex items-center justify-center"
                aria-label="${escapeHtml(dict.common.copy)}"
              >
                ${renderIcon('copy', 'w-3.5 h-3.5')}
              </button>
            </div>
          </div>
        `;
        })
        .join('');

      bodyHtml = `
        <div class="py-2 border-t border-[var(--border-soft)] flex items-center justify-between font-mono text-xs">
          <span class="text-[var(--ink-muted)]">${escapeHtml(dict.entry.cardService)}: <strong class="text-[var(--ink)]">${escapeHtml(entry.service || entry.title)}</strong></span>
          <span class="vault-pill text-[10px] border border-[var(--border-soft)] ${remaining === 0 ? 'bg-[var(--blush)] text-[var(--blush-ink)]' : 'bg-[var(--mint)] text-[var(--mint-ink)]'}">${escapeHtml(dict.entry.cardRemaining(remaining, entry.codes.length))}</span>
        </div>
        ${renderRedactedField(entry.id, 'allcodes', dict.entry.cardAllCodes, entry.codes.map((c) => c.code).join('\n'))}
        <div class="mt-2 p-2.5 vault-well">${codesRows}</div>
      `;
    } else if (entry.type === 'secret_note') {
      bodyHtml = `
        ${renderRedactedField(entry.id, 'note', dict.entry.cardNoteContent, entry.content)}
      `;
    }

    const isPendingDelete = pendingDeleteId === entry.id;

    return `
      <article class="vault-card p-4 sm:p-5" data-entry-card="${escapeHtml(entry.id)}">
        <div class="flex flex-wrap items-start justify-between gap-3 pb-3">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-1.5 mb-1.5">
              <span class="vault-pill text-[10px] border border-[var(--border)] ${badge.pillClass}">
                ${badge.icon}
                <span>${escapeHtml(badge.label)}</span>
              </span>
              ${sourceTag}
            </div>
            <h3 class="font-display text-lg font-bold tracking-tight text-[var(--ink)] break-words">${escapeHtml(entry.title)}</h3>
            ${
              entry.notes
                ? `<p class="text-xs text-[var(--ink-muted)] mt-1">${escapeHtml(entry.notes)}</p>`
                : ''
            }
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-action="toggle-favorite"
              data-entry-id="${escapeHtml(entry.id)}"
              aria-label="${isFav ? escapeHtml(dict.entry.favRemoveAria) : escapeHtml(dict.entry.favAddAria)}"
              class="vault-key min-h-12 min-w-12 px-2.5 rounded-full ${isFav ? 'bg-[var(--mustard-soft)] text-[var(--mustard-ink)]' : 'bg-[var(--surface-soft)] text-[var(--ink-muted)]'} inline-flex items-center justify-center"
            >
              ${renderIcon(isFav ? 'star-filled' : 'star')}
            </button>
            <button
              type="button"
              data-action="edit"
              data-entry-id="${escapeHtml(entry.id)}"
              class="vault-key min-h-12 min-w-12 px-3 rounded-full bg-[var(--surface-soft)] text-[var(--ink)] inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider"
            >
              ${renderIcon('edit')}
              <span class="hidden sm:inline">${escapeHtml(dict.common.edit)}</span>
            </button>
            <button
              type="button"
              data-action="delete"
              data-entry-id="${escapeHtml(entry.id)}"
              class="vault-key min-h-12 min-w-12 px-3 rounded-full ${isPendingDelete ? 'bg-[var(--crimson)] text-white' : 'bg-[var(--blush)] text-[var(--blush-ink)]'} inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider"
            >
              ${renderIcon('trash')}
              <span>${isPendingDelete ? escapeHtml(dict.common.confirmDelete) : escapeHtml(dict.common.delete)}</span>
            </button>
          </div>
        </div>
        ${bodyHtml}
      </article>
    `;
  }

  function renderEntries(): void {
    clearAllPeekTimers();
    updateCategoryCounts();

    const dict = getDict();
    const entries = payload?.entries ?? [];
    const filtered = entries
      .filter(matchesFilterAndSearch)
      .sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)));

    if (entries.length === 0) {
      emptyStateEl.classList.remove('hidden');
      entriesListEl.classList.add('hidden');
      entriesListEl.innerHTML = '';
      return;
    }

    emptyStateEl.classList.add('hidden');
    entriesListEl.classList.remove('hidden');

    if (filtered.length === 0) {
      entriesListEl.innerHTML = `
        <div class="vault-card p-6 text-left space-y-1.5">
          <p class="font-mono text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">${escapeHtml(dict.workspace.noResultsTitle)}</p>
          <p class="text-sm text-[var(--ink)]">${escapeHtml(dict.workspace.noResultsDesc)}</p>
        </div>
      `;
      return;
    }

    entriesListEl.innerHTML = filtered.map(renderEntryRow).join('');
  }

  function setEntryModalType(type: VaultEntryType): void {
    entryTypeInput.value = type;
    for (const btn of entryTypeBtns) {
      const btnType = btn.dataset.entryType;
      if (btnType === type) {
        btn.classList.remove('bg-[var(--surface-soft)]', 'text-[var(--ink)]', 'border-[var(--border-soft)]');
        btn.classList.add('bg-[var(--accent)]', 'text-white', 'border-[var(--border)]');
      } else {
        btn.classList.remove('bg-[var(--accent)]', 'text-white', 'border-[var(--border)]');
        btn.classList.add('bg-[var(--surface-soft)]', 'text-[var(--ink)]', 'border-[var(--border-soft)]');
      }
    }

    const sections: VaultEntryType[] = [
      'login',
      'pin_card',
      'recovery_codes',
      'secret_note',
    ];
    for (const sec of sections) {
      const el = document.getElementById(`fields-${sec}`);
      if (el) {
        el.classList.toggle('hidden', sec !== type);
      }
    }
    hooks.onBeforeOpenEntryModal?.(type);
  }

  function openEntryModal(entry?: VaultEntry, handoff?: PendingBridgeHandoff): void {
    entryForm.reset();
    entryFormError.classList.add('hidden');
    entrySourceBadge.classList.add('hidden');
    noteQuarantineInfo.classList.add('hidden');
    entryIdInput.value = entry?.id ?? '';
    entrySourceAppInput.value = entry?.sourceApp ?? handoff?.source ?? '';

    const dict = getDict();
    if (entry) {
      entryModalTitle.textContent = dict.entry.editTitle;
      entryTitleInput.value = entry.title;
      entryNotesInput.value = entry.notes ?? '';
      setEntryModalType(entry.type);

      if (entry.sourceApp) {
        entrySourceBadge.textContent = `via ${entry.sourceApp}`;
        entrySourceBadge.classList.remove('hidden');
      }

      if (entry.type === 'login') {
        loginUsernameInput.value = entry.username;
        loginPasswordInput.value = entry.password;
        loginUrlInput.value = entry.url ?? '';
      } else if (entry.type === 'pin_card') {
        pincardIssuerInput.value = entry.issuer;
        pincardNumberInput.value = entry.cardOrAccountNumber;
        pincardPinInput.value = entry.pin;
      } else if (entry.type === 'recovery_codes') {
        recoveryServiceInput.value = entry.service;
        recoveryCodesTextarea.value = entry.codes.map((c) => c.code).join('\n');
      } else if (entry.type === 'secret_note') {
        secretNoteTextarea.value = entry.content;
      }
    } else if (handoff) {
      entryModalTitle.textContent =
        handoff.entryType === 'pin_card'
          ? dict.entry.walletomyTitle
          : dict.entry.quarantineTitle;
      setEntryModalType(handoff.entryType);
      entryTitleInput.value = handoff.prefillTitle;
      entryNotesInput.value = handoff.prefillNotes ?? '';
      entrySourceBadge.textContent = `via ${handoff.source}`;
      entrySourceBadge.classList.remove('hidden');

      if (handoff.entryType === 'pin_card') {
        pincardIssuerInput.value = handoff.prefillIssuer ?? '';
        pincardNumberInput.value = handoff.prefillAccount ?? '';
        pincardPinInput.value = handoff.prefillPin ?? '';
      } else {
        secretNoteTextarea.value = handoff.prefillContent ?? '';
        noteQuarantineText.textContent = dict.bridge.quarantineInfo(handoff.source);
        noteQuarantineInfo.classList.remove('hidden');
      }
    } else {
      entryModalTitle.textContent = dict.entry.addTitle;
      setEntryModalType('login');
    }

    entryModal.classList.remove('hidden');
    animateBottomSheetIn(entryModalPanel);
    entryTitleInput.focus();
  }

  function closeEntryModal(): void {
    entryModal.classList.add('hidden');
  }

  function openEcosystemDrawer(): void {
    ecosystemDrawer.classList.remove('hidden');
    animateBottomSheetIn(ecosystemDrawerPanel);
  }

  function closeEcosystemDrawer(): void {
    ecosystemDrawer.classList.add('hidden');
  }

  function togglePeek(peekId: string, buttonEl: HTMLButtonElement): void {
    const curtain = document.querySelector<HTMLElement>(
      `[data-curtain="${CSS.escape(peekId)}"]`
    );
    const countdown = document.querySelector<HTMLElement>(
      `[data-peek-countdown="${CSS.escape(peekId)}"]`
    );
    if (!curtain || !countdown) return;

    const dict = getDict();
    const existingTimer = peekTimers.get(peekId);
    if (existingTimer !== undefined) {
      window.clearInterval(existingTimer);
      peekTimers.delete(peekId);
      animateRedactHide(curtain);
      countdown.classList.add('hidden');
      buttonEl.innerHTML = `${renderIcon('eye')}<span>${escapeHtml(dict.common.peek)}</span>`;
      return;
    }

    animateRedactReveal(curtain);
    let remaining = PEEK_DURATION_SECONDS;
    countdown.textContent = `${remaining}s`;
    countdown.classList.remove('hidden');
    buttonEl.innerHTML = `${renderIcon('eye-off')}<span>${escapeHtml(dict.common.hide)}</span>`;

    const timerId = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        window.clearInterval(timerId);
        peekTimers.delete(peekId);
        animateRedactHide(curtain);
        countdown.classList.add('hidden');
        buttonEl.innerHTML = `${renderIcon('eye')}<span>${escapeHtml(getDict().common.peek)}</span>`;
      } else {
        countdown.textContent = `${remaining}s`;
      }
    }, 1000);

    peekTimers.set(peekId, timerId);
  }

  // Event Listeners
  toggleMasterBtn.addEventListener('click', () => {
    const nextType = masterInput.type === 'password' ? 'text' : 'password';
    masterInput.type = nextType;
    if (!setupConfirmWrap.classList.contains('hidden')) {
      setupConfirmInput.type = nextType;
    }
    toggleMasterBtn.innerHTML = renderIcon(nextType === 'text' ? 'eye-off' : 'eye');
  });

  unlockForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    unlockErrorEl.classList.add('hidden');
    lockReasonBanner.classList.add('hidden');

    const passphrase = masterInput.value;
    if (!passphrase) return;

    const dict = getDict();
    unlockSubmitBtn.disabled = true;
    const prevLabel = unlockSubmitLabel.textContent;
    unlockSubmitLabel.textContent = dict.lock.submitProcessing;

    try {
      const existing = loadEncryptedEnvelope();
      if (!existing) {
        if (passphrase.length < 8) {
          throw new Error(dict.lock.errMinLength);
        }
        if (passphrase !== setupConfirmInput.value) {
          throw new Error(dict.lock.errMismatch);
        }
        session = await createVaultSession(passphrase);
        payload = createEmptyVaultPayload();
        const envelope = await encryptVault(session, payload);
        saveEncryptedEnvelope(envelope);
      } else {
        const decrypted = await decryptVault(passphrase, existing);
        session = decrypted.session;
        payload = decrypted.payload;
      }

      masterInput.value = '';
      setupConfirmInput.value = '';
      syncMeta('unlocked');
      renderEntries();
      startAutoLockTicker();
      await triggerHaptic('success');
      animateUnlockTransition(lockScreen, workspace);

      const pending = hooks.getPendingHandoff?.();
      if (pending) {
        hooks.clearPendingHandoff?.();
        setTimeout(() => {
          openEntryModal(undefined, pending);
        }, 260);
      }
    } catch (error) {
      const message =
        error instanceof VaultCryptoError || error instanceof Error
          ? error.message
          : dict.lock.errGeneric;
      unlockErrorEl.textContent = message;
      unlockErrorEl.classList.remove('hidden');
      await triggerHaptic('warning');
    } finally {
      unlockSubmitBtn.disabled = false;
      unlockSubmitLabel.textContent = prevLabel ?? dict.lock.submitUnlock;
    }
  });

  lockImportBtn.addEventListener('click', () => {
    lockImportInput.click();
  });

  lockImportInput.addEventListener('change', async () => {
    const file = lockImportInput.files?.[0];
    if (!file) return;

    try {
      const raw = await file.text();
      let envelope: EncryptedVaultEnvelope | null = null;
      if (hooks.onParseBackupOrBridgeFile) {
        envelope = hooks.onParseBackupOrBridgeFile(raw);
      } else {
        const parsed: unknown = JSON.parse(raw);
        if (isValidEncryptedEnvelope(parsed)) {
          envelope = parsed;
        }
      }

      const dict = getDict();
      if (!envelope) {
        throw new Error(dict.lock.errInvalidBackup);
      }

      saveEncryptedEnvelope(envelope);
      refreshLockMode();
      lockReasonBanner.textContent = dict.lock.loadedBackupBanner(envelope.entryCount);
      lockReasonBanner.classList.remove('hidden');
      await triggerHaptic('success');
    } catch (error) {
      unlockErrorEl.textContent =
        error instanceof Error ? error.message : getDict().lock.errReadBackup;
      unlockErrorEl.classList.remove('hidden');
    } finally {
      lockImportInput.value = '';
    }
  });

  lockVaultBtn.addEventListener('click', () => {
    lockVault(getDict().lock.manualLockReason);
  });

  for (const tabBtn of filterTabBtns) {
    tabBtn.addEventListener('click', () => {
      const tab = (tabBtn.dataset.filterTab as VaultFilterTab) ?? 'all';
      activeFilter = tab;
      for (const btn of filterTabBtns) {
        const selected = btn.dataset.filterTab === tab;
        const activeClasses = (btn.dataset.activeClass ?? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]').split(' ');
        for (const cls of activeClasses) {
          btn.classList.toggle(cls, selected);
        }
        btn.classList.toggle('bg-transparent', !selected);
        btn.classList.toggle('text-white/75', !selected);
        btn.classList.toggle('hover:text-white', !selected);
        btn.classList.toggle('hover:bg-white/10', !selected);
      }
      renderEntries();
      resetAutoLock();
    });
  }

  const toggleTheme = () => {
    const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    const next: 'light' | 'dark' = current === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', next === 'dark' ? '#161412' : '#F8F5EE');
    }
    try {
      localStorage.setItem('vaultomy_theme', next);
    } catch {
      // Ignore storage errors
    }
    void initNativeStatusBar(next);
    void triggerHaptic('light');
  };

  toggleThemeLockBtn?.addEventListener('click', toggleTheme);
  toggleThemeWorkspaceBtn?.addEventListener('click', toggleTheme);

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value;
    renderEntries();
    resetAutoLock();
  });

  addEntryBtn?.addEventListener('click', () => {
    resetAutoLock();
    openEntryModal();
  });

  fabAddEntryBtn?.addEventListener('click', () => {
    resetAutoLock();
    openEntryModal();
  });

  emptyAddFirstBtn?.addEventListener('click', () => {
    resetAutoLock();
    openEntryModal();
  });

  closeEntryModalBtn.addEventListener('click', closeEntryModal);
  cancelEntryModalBtn.addEventListener('click', closeEntryModal);

  for (const btn of entryTypeBtns) {
    btn.addEventListener('click', () => {
      const type = btn.dataset.entryType as VaultEntryType;
      if (type) setEntryModalType(type);
    });
  }

  entryGenPasswordBtn.addEventListener('click', () => {
    if (hooks.onOpenGeneratorForField) {
      hooks.onOpenGeneratorForField('password', loginPasswordInput);
    } else {
      loginPasswordInput.value = generatePassword({
        length: 20,
        upper: true,
        lower: true,
        digits: true,
        symbols: true,
        excludeAmbiguous: true,
      });
    }
  });

  entryGenPinBtn.addEventListener('click', () => {
    if (hooks.onOpenGeneratorForField) {
      hooks.onOpenGeneratorForField('pin', pincardPinInput);
    } else {
      pincardPinInput.value = generatePin(6);
    }
  });

  entryForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!payload || !session) return;
    entryFormError.classList.add('hidden');

    const title = entryTitleInput.value.trim();
    const type = entryTypeInput.value as VaultEntryType;
    const notes = entryNotesInput.value.trim() || undefined;
    const existingId = entryIdInput.value;
    const sourceAppRaw = entrySourceAppInput.value.trim();
    const sourceApp = sourceAppRaw ? (sourceAppRaw as EcosystemAppId) : undefined;
    const now = new Date().toISOString();

    const dict = getDict();
    if (!title) {
      entryFormError.textContent = dict.entry.errTitleRequired;
      entryFormError.classList.remove('hidden');
      return;
    }

    const prevEntry = existingId
      ? payload.entries.find((item) => item.id === existingId)
      : undefined;
    const createdAt = prevEntry?.createdAt ?? now;
    const id = existingId || createId();

    let nextEntry: VaultEntry;

    if (type === 'login') {
      const password = loginPasswordInput.value;
      if (!password) {
        entryFormError.textContent = dict.entry.errPasswordRequired;
        entryFormError.classList.remove('hidden');
        return;
      }
      const loginEntry: LoginEntry = {
        id,
        type: 'login',
        title,
        username: loginUsernameInput.value.trim(),
        password,
        url: loginUrlInput.value.trim() || undefined,
        notes,
        createdAt,
        updatedAt: now,
        sourceApp,
      };
      nextEntry = loginEntry;
    } else if (type === 'pin_card') {
      const pin = pincardPinInput.value.trim();
      if (!/^\d{4,8}$/.test(pin)) {
        entryFormError.textContent = dict.entry.errPinInvalid;
        entryFormError.classList.remove('hidden');
        return;
      }
      const pinEntry: PinCardEntry = {
        id,
        type: 'pin_card',
        title,
        issuer: pincardIssuerInput.value.trim(),
        cardOrAccountNumber: pincardNumberInput.value.trim(),
        pin,
        notes,
        createdAt,
        updatedAt: now,
        sourceApp,
      };
      nextEntry = pinEntry;
    } else if (type === 'recovery_codes') {
      const lines = recoveryCodesTextarea.value
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      if (lines.length === 0) {
        entryFormError.textContent = dict.entry.errCodesRequired;
        entryFormError.classList.remove('hidden');
        return;
      }

      const prevUsed = new Map<string, boolean>();
      if (prevEntry?.type === 'recovery_codes') {
        for (const item of prevEntry.codes) {
          prevUsed.set(item.code, item.used);
        }
      }
      const codes: RecoveryCodeItem[] = lines.map((code) => ({
        code,
        used: prevUsed.get(code) ?? false,
      }));

      const recEntry: RecoveryCodesEntry = {
        id,
        type: 'recovery_codes',
        title,
        service: recoveryServiceInput.value.trim() || title,
        codes,
        notes,
        createdAt,
        updatedAt: now,
        sourceApp,
      };
      nextEntry = recEntry;
    } else {
      const content = secretNoteTextarea.value.trim();
      if (!content) {
        entryFormError.textContent = dict.entry.errNoteRequired;
        entryFormError.classList.remove('hidden');
        return;
      }
      const noteEntry: SecretNoteEntry = {
        id,
        type: 'secret_note',
        title,
        content,
        quarantinedFrom: sourceApp,
        notes,
        createdAt,
        updatedAt: now,
        sourceApp,
      };
      nextEntry = noteEntry;
    }

    if (prevEntry) {
      nextEntry.favorite = prevEntry.favorite;
      payload.entries = payload.entries.map((item) =>
        item.id === id ? nextEntry : item
      );
    } else {
      payload.entries = [nextEntry, ...payload.entries];
    }

    await persistVault();
    closeEntryModal();
    renderEntries();
    resetAutoLock();
    await triggerHaptic('success');
  });

  entriesListEl.addEventListener('click', async (event) => {
    const target = event.target as HTMLElement;
    const btn = target.closest<HTMLButtonElement>('[data-action]');
    if (!btn || !payload) return;

    resetAutoLock();
    const action = btn.dataset.action;

    if (action === 'peek') {
      const peekId = btn.dataset.peekId;
      if (peekId) togglePeek(peekId, btn);
    } else if (action === 'toggle-favorite') {
      const entryId = btn.dataset.entryId;
      const entry = payload.entries.find((e) => e.id === entryId);
      if (entry) {
        entry.favorite = !entry.favorite;
        entry.updatedAt = new Date().toISOString();
        await persistVault();
        renderEntries();
        await triggerHaptic('light');
      }
    } else if (action === 'copy') {
      const value = btn.dataset.copyValue ?? '';
      const label = btn.dataset.copyLabel ?? getDict().toast.defaultLabel;
      await copySecretWithAutoClear(value, label);
    } else if (action === 'edit') {
      const entryId = btn.dataset.entryId;
      const entry = payload.entries.find((e) => e.id === entryId);
      if (entry) openEntryModal(entry);
    } else if (action === 'delete') {
      const entryId = btn.dataset.entryId;
      if (!entryId) return;
      if (pendingDeleteId !== entryId) {
        pendingDeleteId = entryId;
        if (pendingDeleteTimeout !== null) {
          window.clearTimeout(pendingDeleteTimeout);
        }
        pendingDeleteTimeout = window.setTimeout(() => {
          pendingDeleteId = null;
          if (payload) renderEntries();
        }, 4000);
        renderEntries();
      } else {
        pendingDeleteId = null;
        payload.entries = payload.entries.filter((e) => e.id !== entryId);
        await persistVault();
        renderEntries();
        await triggerHaptic('medium');
      }
    } else if (action === 'toggle-code') {
      const entryId = btn.dataset.entryId;
      const codeIdx = Number(btn.dataset.codeIndex);
      const entry = payload.entries.find((e) => e.id === entryId);
      if (entry?.type === 'recovery_codes' && entry.codes[codeIdx]) {
        entry.codes[codeIdx].used = !entry.codes[codeIdx].used;
        entry.updatedAt = new Date().toISOString();
        await persistVault();
        renderEntries();
      }
    } else if (action === 'open-walletomy') {
      lockVault(getDict().lock.walletomyLockReason);
      if (hooks.onWalletomyJump) {
        hooks.onWalletomyJump();
      } else {
        window.location.href = 'https://walletomy.pages.dev/?from=vaultomy';
      }
    }
  });

  // Ecosystem drawer & navigation auto-lock
  openEcosystemBtn.addEventListener('click', () => {
    resetAutoLock();
    openEcosystemDrawer();
  });
  closeEcosystemBtn.addEventListener('click', closeEcosystemDrawer);
  ecosystemBackdrop.addEventListener('click', closeEcosystemDrawer);

  document.addEventListener('click', (event) => {
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>(
      '[data-ecosystem-link]'
    );
    if (!link) return;
    if (session && !session.locked) {
      event.preventDefault();
      const href = link.href;
      lockVault(getDict().lock.switchLockReason);
      window.location.href = href;
    }
  });

  // Global keyboard shortcuts & activity reset
  const activityEvents = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;
  for (const evt of activityEvents) {
    window.addEventListener(evt, () => resetAutoLock(), { passive: true });
  }

  window.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') {
      if (session && !session.locked) {
        event.preventDefault();
        lockVault(getDict().lock.shortcutLockReason);
      }
      return;
    }

    if (
      event.key === '/' &&
      session &&
      !session.locked &&
      entryModal.classList.contains('hidden') &&
      document.activeElement?.tagName !== 'INPUT' &&
      document.activeElement?.tagName !== 'TEXTAREA'
    ) {
      event.preventDefault();
      searchInput.focus();
      searchInput.select();
    } else if (event.key === 'Escape') {
      if (!entryModal.classList.contains('hidden')) {
        closeEntryModal();
      } else if (!ecosystemDrawer.classList.contains('hidden')) {
        closeEcosystemDrawer();
      } else if (document.activeElement === searchInput && searchInput.value) {
        searchInput.value = '';
        searchQuery = '';
        renderEntries();
      }
    }
  });

  // Quarantine lock on background / appStateChange
  onAppBackground(() => {
    if (session && !session.locked) {
      lockVault(getDict().lock.bgLockReason);
    }
  });

  // Android deep link handler
  onDeepLinkOpen((url) => {
    const handoff = hooks.onIncomingUrl?.(url);
    if (handoff && session && !session.locked) {
      hooks.clearPendingHandoff?.();
      openEntryModal(undefined, handoff);
    }
  });

  const guide = initInteractiveGuide();
  openGuideLockBtn?.addEventListener('click', () => guide.openGuide(0));
  openGuideWorkspaceBtn?.addEventListener('click', () => {
    resetAutoLock();
    guide.openGuide(0);
  });
  startGuideBtn?.addEventListener('click', () => {
    resetAutoLock();
    guide.openGuide(0);
  });

  const handleLangToggle = () => {
    toggleLang();
    void triggerHaptic('light');
  };
  langToggleLockBtn?.addEventListener('click', handleLangToggle);
  langToggleWorkspaceBtn?.addEventListener('click', handleLangToggle);

  onLangChange(() => {
    refreshLockMode();
    if (session && !session.locked) {
      renderEntries();
    }
  });

  const initialTheme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  void initNativeStatusBar(initialTheme);
  applyStaticTranslations();
  refreshLockMode();

  return {
    lockVault,
    isUnlocked: () => Boolean(session && !session.locked),
    getEnvelope: () => loadEncryptedEnvelope(),
    getPayload: () => payload,
    markBackupUpdated: async () => {
      if (!payload || !session || session.locked) return;
      payload.lastBackupAt = new Date().toISOString();
      await persistVault();
    },
    openEntryWithHandoff: (handoff) => {
      if (session && !session.locked) {
        openEntryModal(undefined, handoff);
      }
    },
    showToastMessage,
    copySecretWithAutoClear,
    resetAutoLock,
  };
}
