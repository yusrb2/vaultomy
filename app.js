import {
  PBKDF2_ITERATIONS,
  SALT_BYTES,
  VaultAuthError,
  VaultFormatError,
  createKeySession,
  decryptVault,
  deriveKey,
  estimatePassphraseStrength,
  generatePassword,
  generatePin,
  randomBytes
} from './crypto.js';

const STORAGE_KEY = 'vaultomy_envelope_v1';
const AUTO_LOCK_SECONDS = 180;
const PEEK_SECONDS = 10;
const CLIPBOARD_SECONDS = 20;

const session = createKeySession();

let vaultData = null;
let currentFilter = 'all';
let searchQuery = '';
let activeTemplate = 'login';
let editingEntryId = null;
let pendingDeleteId = null;
let pendingDeleteTimer = null;

const peekTimers = new Map();
let autoLockRemaining = AUTO_LOCK_SECONDS;
let autoLockInterval = null;

let clipboardInterval = null;
let clipboardRemaining = 0;
let activeToastEl = null;

const el = {
  lockScreen: document.getElementById('lock-screen'),
  vaultApp: document.getElementById('vault-app'),
  lockHeading: document.getElementById('lock-heading'),
  lockSubtitle: document.getElementById('lock-subtitle'),
  lockModeTag: document.getElementById('lock-mode-tag'),
  unlockForm: document.getElementById('unlock-form'),
  masterPassInput: document.getElementById('master-passphrase'),
  toggleMasterVis: document.getElementById('toggle-master-vis'),
  setupEntropy: document.getElementById('setup-entropy'),
  setupEntropyLabel: document.getElementById('setup-entropy-label'),
  setupEntropyBar: document.getElementById('setup-entropy-bar'),
  lockError: document.getElementById('lock-error'),
  unlockSubmit: document.getElementById('unlock-submit'),
  unlockSubmitText: document.getElementById('unlock-submit-text'),
  lockImportBtn: document.getElementById('lock-import-btn'),

  entryCountBadge: document.getElementById('entry-count-badge'),
  autolockPill: document.querySelector('.autolock-pill'),
  autolockTimer: document.getElementById('autolock-timer'),
  openGeneratorBtn: document.getElementById('open-generator-btn'),
  openBridgeBtn: document.getElementById('open-bridge-btn'),
  addEntryBtn: document.getElementById('add-entry-btn'),
  lockVaultBtn: document.getElementById('lock-vault-btn'),

  searchInput: document.getElementById('search-input'),
  clearSearchBtn: document.getElementById('clear-search-btn'),
  categoryNav: document.getElementById('category-nav'),
  metaCipher: document.getElementById('meta-cipher'),
  metaSalt: document.getElementById('meta-salt'),
  metaSaved: document.getElementById('meta-saved'),

  activeFilterTitle: document.getElementById('active-filter-title'),
  filteredCountLabel: document.getElementById('filtered-count-label'),
  entriesList: document.getElementById('entries-list'),
  emptyState: document.getElementById('empty-state'),
  emptyTitle: document.getElementById('empty-title'),
  emptyDesc: document.getElementById('empty-desc'),
  emptyAddBtn: document.getElementById('empty-add-btn'),

  entryModal: document.getElementById('entry-modal'),
  entryForm: document.getElementById('entry-form'),
  entryModalTitle: document.getElementById('entry-modal-title'),
  closeEntryModal: document.getElementById('close-entry-modal'),
  cancelEntryModal: document.getElementById('cancel-entry-modal'),
  entryIdInput: document.getElementById('entry-id'),
  entryTitleInput: document.getElementById('entry-title'),
  entryTitleLabel: document.getElementById('entry-title-label'),
  entryFormError: document.getElementById('entry-form-error'),

  loginUsername: document.getElementById('login-username'),
  loginPassword: document.getElementById('login-password'),
  loginUrl: document.getElementById('login-url'),
  loginNotes: document.getElementById('login-notes'),
  quickGenPassword: document.getElementById('quick-gen-password'),

  pinCardNumber: document.getElementById('pin-card-number'),
  pinSecret: document.getElementById('pin-secret'),
  pinNotes: document.getElementById('pin-notes'),
  quickGenPin: document.getElementById('quick-gen-pin'),

  recoveryCodes: document.getElementById('recovery-codes'),
  noteContent: document.getElementById('note-content'),

  toastRegion: document.getElementById('toast-region')
};

function getGsap() {
  if (typeof window === 'undefined' || !window.gsap) return null;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return null;
  }
  return window.gsap;
}

function generateEntryId() {
  if (crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return Array.from(randomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
}

function hasStoredVault() {
  return Boolean(localStorage.getItem(STORAGE_KEY));
}

function loadStoredEnvelope() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    throw new VaultFormatError('Data brankas di penyimpanan lokal rusak atau bukan JSON valid.');
  }
}

async function persistVault() {
  if (!session.isUnlocked() || !vaultData) {
    throw new VaultAuthError('Brankas terkunci.');
  }
  vaultData.updatedAt = new Date().toISOString();
  const envelope = await session.encrypt(vaultData);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(envelope));
  updateTelemetry(envelope.updatedAt);
}

function showLockError(msg) {
  el.lockError.textContent = msg;
  el.lockError.hidden = false;
  const gsap = getGsap();
  if (gsap) {
    gsap.fromTo(
      el.unlockForm,
      { x: 0 },
      {
        keyframes: [
          { x: -6, duration: 0.05 },
          { x: 6, duration: 0.05 },
          { x: -4, duration: 0.05 },
          { x: 4, duration: 0.05 },
          { x: 0, duration: 0.04 }
        ]
      }
    );
  }
}

function clearLockError() {
  el.lockError.textContent = '';
  el.lockError.hidden = true;
}

function refreshLockScreenMode(customReason = '') {
  const exists = hasStoredVault();
  clearLockError();

  if (exists) {
    el.lockHeading.textContent = 'Buka Brankas.';
    el.lockSubtitle.textContent =
      customReason ||
      'Masukkan Master Passphrase untuk mendekripsi arsip dari penyimpanan lokal perangkat ini.';
    el.lockModeTag.textContent = 'VERIFIKASI';
    el.unlockSubmitText.textContent = 'Buka Brankas';
    el.setupEntropy.hidden = true;
  } else {
    el.lockHeading.textContent = 'Buat Brankas.';
    el.lockSubtitle.textContent =
      customReason ||
      'Tetapkan Master Passphrase baru untuk mengenkripsi brankas lokal ini dengan AES-256-GCM.';
    el.lockModeTag.textContent = 'INISIALISASI';
    el.unlockSubmitText.textContent = 'Inisialisasi Brankas';
    el.setupEntropy.hidden = false;
    updateSetupEntropyBar('');
  }
}

function updateSetupEntropyBar(text) {
  const result = estimatePassphraseStrength(text);
  el.setupEntropyLabel.textContent = `${result.bits} bit · ${result.label}`;
  const pct = Math.min(100, Math.round((result.bits / 100) * 100));
  el.setupEntropyBar.style.width = `${pct}%`;
  el.setupEntropyBar.classList.remove('is-fair', 'is-strong');
  if (result.level === 'fair') el.setupEntropyBar.classList.add('is-fair');
  if (result.level === 'strong') el.setupEntropyBar.classList.add('is-strong');
}

function formatClock(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatSavedTime(iso) {
  if (!iso) return '-';
  try {
    const dt = new Date(iso);
    return dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '-';
  }
}

function updateTelemetry(updatedAtIso = null) {
  const meta = session.getMetadata();
  if (!meta) return;
  el.metaCipher.textContent = meta.cipher;
  el.metaSalt.textContent = meta.saltFingerprint;
  el.metaSaved.textContent = formatSavedTime(updatedAtIso || vaultData?.updatedAt);
}

function resetAutoLock() {
  autoLockRemaining = AUTO_LOCK_SECONDS;
  el.autolockTimer.textContent = formatClock(autoLockRemaining);
  el.autolockPill?.classList.remove('is-warning');
}

function startAutoLockTimer() {
  stopAutoLockTimer();
  resetAutoLock();
  autoLockInterval = window.setInterval(() => {
    if (!session.isUnlocked()) {
      stopAutoLockTimer();
      return;
    }
    autoLockRemaining = Math.max(0, autoLockRemaining - 1);
    el.autolockTimer.textContent = formatClock(autoLockRemaining);
    if (autoLockRemaining <= 30) {
      el.autolockPill?.classList.add('is-warning');
    }
    if (autoLockRemaining === 0) {
      lockVault('Brankas dikunci otomatis setelah 3 menit tidak aktif.');
    }
  }, 1000);
}

function stopAutoLockTimer() {
  if (autoLockInterval !== null) {
    clearInterval(autoLockInterval);
    autoLockInterval = null;
  }
}

function clearAllPeeks() {
  for (const state of peekTimers.values()) {
    clearInterval(state.intervalId);
  }
  peekTimers.clear();
}

function clearEntryPeek(entryId) {
  const state = peekTimers.get(entryId);
  if (state) {
    clearInterval(state.intervalId);
    peekTimers.delete(entryId);
  }
}

function toggleEntryPeek(entryId) {
  if (peekTimers.has(entryId)) {
    clearEntryPeek(entryId);
    renderEntries();
    return;
  }

  const state = {
    secondsLeft: PEEK_SECONDS,
    intervalId: null
  };

  state.intervalId = window.setInterval(() => {
    const current = peekTimers.get(entryId);
    if (!current) return;
    current.secondsLeft -= 1;
    if (current.secondsLeft <= 0) {
      clearEntryPeek(entryId);
      renderEntries();
    } else {
      const badge = document.querySelector(`[data-peek-badge="${entryId}"]`);
      if (badge) {
        badge.textContent = `TERBUKA · ${current.secondsLeft}d`;
      }
    }
  }, 1000);

  peekTimers.set(entryId, state);
  renderEntries({ animateRevealId: entryId });
}

function refreshEntryPeek(entryId) {
  const current = peekTimers.get(entryId);
  if (current) {
    current.secondsLeft = PEEK_SECONDS;
    const badge = document.querySelector(`[data-peek-badge="${entryId}"]`);
    if (badge) {
      badge.textContent = `TERBUKA · ${PEEK_SECONDS}d`;
    }
  }
}

function enterWorkspace(envelopeUpdatedAt = null) {
  el.lockScreen.hidden = true;
  el.vaultApp.hidden = false;

  updateTelemetry(envelopeUpdatedAt);
  startAutoLockTimer();
  renderAll();

  const gsap = getGsap();
  if (gsap) {
    gsap.fromTo(
      el.vaultApp,
      { opacity: 0, y: 10 },
      { opacity: 1, y: 0, duration: 0.24, ease: 'power2.out' }
    );
  }
}

function lockVault(reason = '') {
  stopAutoLockTimer();
  clearAllPeeks();
  if (pendingDeleteTimer) {
    clearTimeout(pendingDeleteTimer);
    pendingDeleteTimer = null;
  }
  pendingDeleteId = null;

  session.destroy();
  vaultData = null;
  searchQuery = '';
  el.searchInput.value = '';
  el.clearSearchBtn.hidden = true;

  // Wipe rendered plaintext & open dialogs immediately
  el.entriesList.innerHTML = '';
  resetEntryFormInputs();
  if (el.entryModal.open) {
    el.entryModal.close();
  }

  el.vaultApp.hidden = true;
  el.lockScreen.hidden = false;
  el.masterPassInput.value = '';
  el.masterPassInput.type = 'password';
  updateMasterToggleIcon();

  refreshLockScreenMode(reason);
  el.masterPassInput.focus();
}

function updateMasterToggleIcon() {
  const isText = el.masterPassInput.type === 'text';
  el.toggleMasterVis.innerHTML = isText
    ? '<i class="ph ph-eye-slash" aria-hidden="true"></i>'
    : '<i class="ph ph-eye" aria-hidden="true"></i>';
}

async function handleUnlockSubmit(event) {
  event.preventDefault();
  clearLockError();

  const passphrase = el.masterPassInput.value;
  el.masterPassInput.value = '';
  el.masterPassInput.type = 'password';
  updateMasterToggleIcon();

  if (!passphrase) {
    showLockError('Master passphrase wajib diisi.');
    el.masterPassInput.focus();
    return;
  }

  const isSetup = !hasStoredVault();
  if (isSetup && passphrase.length < 6) {
    showLockError('Untuk keamanan minimum, Master Passphrase minimal 6 karakter.');
    el.masterPassInput.focus();
    return;
  }

  el.unlockSubmit.disabled = true;
  const originalLabel = el.unlockSubmitText.textContent;
  el.unlockSubmitText.textContent = 'Memproses PBKDF2...';

  try {
    if (isSetup) {
      const salt = randomBytes(SALT_BYTES);
      const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
      const now = new Date().toISOString();
      vaultData = {
        version: 1,
        entries: [],
        createdAt: now,
        updatedAt: now
      };
      session.unlock(key, salt, PBKDF2_ITERATIONS);
      await persistVault();
      enterWorkspace(now);
    } else {
      const envelope = loadStoredEnvelope();
      const { data, key, saltBytes, iterations } = await decryptVault(envelope, passphrase);
      vaultData = normalizeVaultData(data);
      session.unlock(key, saltBytes, iterations);
      enterWorkspace(envelope.updatedAt);
    }
  } catch (err) {
    if (err instanceof VaultAuthError || err instanceof VaultFormatError) {
      showLockError(err.message);
    } else {
      showLockError('Gagal mendekripsi brankas lokal.');
    }
    el.masterPassInput.focus();
  } finally {
    el.unlockSubmit.disabled = false;
    el.unlockSubmitText.textContent = originalLabel;
  }
}

function normalizeVaultData(data) {
  const entries = Array.isArray(data?.entries) ? data.entries : [];
  return {
    version: 1,
    entries,
    createdAt: data?.createdAt || new Date().toISOString(),
    updatedAt: data?.updatedAt || new Date().toISOString()
  };
}

function getCategoryFilterLabel(filter) {
  switch (filter) {
    case 'login':
      return 'Login';
    case 'pin':
      return 'PIN & Kartu';
    case 'recovery_note':
      return 'Recovery / Catatan';
    default:
      return 'Semua Entri';
  }
}

function matchesFilter(entry, filter) {
  if (filter === 'all') return true;
  if (filter === 'login') return entry.type === 'login';
  if (filter === 'pin') return entry.type === 'pin';
  if (filter === 'recovery_note') return entry.type === 'recovery' || entry.type === 'note';
  return true;
}

function matchesQuery(entry, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  const haystack = [
    entry.title,
    entry.username,
    entry.url,
    entry.cardNumber,
    entry.notes
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return haystack.includes(q);
}

function updateCategoryCounts() {
  const entries = vaultData?.entries || [];
  const counts = {
    all: entries.length,
    login: entries.filter((e) => e.type === 'login').length,
    pin: entries.filter((e) => e.type === 'pin').length,
    recovery_note: entries.filter((e) => e.type === 'recovery' || e.type === 'note').length
  };

  el.entryCountBadge.textContent = `${counts.all} ENTRI`;
  for (const [key, val] of Object.entries(counts)) {
    const node = document.querySelector(`[data-count-for="${key}"]`);
    if (node) node.textContent = String(val);
  }
}

function renderAll() {
  updateCategoryCounts();
  renderEntries();
}

function getEntryPrimarySecret(entry) {
  if (entry.type === 'login') return entry.password || '';
  if (entry.type === 'pin') return entry.pin || '';
  if (entry.type === 'note') return entry.content || '';
  if (entry.type === 'recovery') {
    const unused = (entry.codes || []).filter((c) => !c.used).map((c) => c.code);
    const list = unused.length > 0 ? unused : (entry.codes || []).map((c) => c.code);
    return list.join('\n');
  }
  return '';
}

function getTypeMeta(type) {
  switch (type) {
    case 'login':
      return { label: 'LOGIN', icon: 'ph-sign-in' };
    case 'pin':
      return { label: 'PIN / KARTU', icon: 'ph-credit-card' };
    case 'recovery':
      return { label: '2FA RECOVERY', icon: 'ph-key' };
    case 'note':
      return { label: 'CATATAN', icon: 'ph-note' };
    default:
      return { label: 'ENTRI', icon: 'ph-file' };
  }
}

function createActionButton({ icon, label, className = 'btn btn-outline btn-sm', title = label, onClick }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.title = title;
  btn.innerHTML = `<i class="ph ${icon}" aria-hidden="true"></i><span>${label}</span>`;
  btn.addEventListener('click', onClick);
  return btn;
}

function renderEntries({ animateRevealId = null } = {}) {
  if (!vaultData) return;

  const entries = vaultData.entries
    .filter((entry) => matchesFilter(entry, currentFilter) && matchesQuery(entry, searchQuery))
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

  el.activeFilterTitle.textContent = getCategoryFilterLabel(currentFilter);
  el.filteredCountLabel.textContent = `${entries.length} ditampilkan`;
  el.entriesList.innerHTML = '';

  if (entries.length === 0) {
    el.emptyState.hidden = false;
    if (vaultData.entries.length === 0) {
      el.emptyTitle.textContent = 'Brankas masih kosong.';
      el.emptyDesc.textContent = 'Belum ada entri terenkripsi. Tambahkan kata sandi, PIN, atau catatan rahasia pertama Anda.';
    } else {
      el.emptyTitle.textContent = 'Tidak ada kecocokan.';
      el.emptyDesc.textContent = 'Ubah kata kunci pencarian atau pilih kategori lain.';
    }
    return;
  }

  el.emptyState.hidden = true;
  const fragment = document.createDocumentFragment();

  for (const entry of entries) {
    const row = document.createElement('article');
    row.className = 'entry-row';
    row.dataset.entryId = entry.id;

    const mainCol = document.createElement('div');
    mainCol.className = 'entry-main';

    // Header
    const head = document.createElement('div');
    head.className = 'entry-head';
    const meta = getTypeMeta(entry.type);

    const stamp = document.createElement('span');
    stamp.className = 'type-stamp';
    stamp.innerHTML = `<i class="ph ${meta.icon}" aria-hidden="true"></i><span>${meta.label}</span>`;

    const title = document.createElement('h3');
    title.className = 'entry-title';
    title.textContent = entry.title;

    head.append(stamp, title);
    mainCol.appendChild(head);

    // Non-secret metadata line
    if (entry.type === 'login' && (entry.username || entry.url)) {
      const metaLine = document.createElement('div');
      metaLine.className = 'entry-meta-line';

      if (entry.username) {
        const userSpan = document.createElement('span');
        userSpan.className = 'mono';
        userSpan.textContent = entry.username;
        metaLine.appendChild(userSpan);
      }

      if (entry.url) {
        const urlLink = document.createElement('a');
        urlLink.className = 'mono entry-url';
        urlLink.textContent = entry.url;
        urlLink.href = entry.url.startsWith('http') ? entry.url : `https://${entry.url}`;
        urlLink.target = '_blank';
        urlLink.rel = 'noopener noreferrer';
        metaLine.appendChild(urlLink);
      }
      mainCol.appendChild(metaLine);
    } else if (entry.type === 'pin' && entry.cardNumber) {
      const metaLine = document.createElement('div');
      metaLine.className = 'entry-meta-line';
      const cardSpan = document.createElement('span');
      cardSpan.className = 'mono';
      cardSpan.textContent = entry.cardNumber;
      metaLine.appendChild(cardSpan);
      mainCol.appendChild(metaLine);
    }

    // Secret Slot (Redacted by default; never puts plaintext in DOM unless peek active)
    const peekInfo = peekTimers.get(entry.id);
    const isRevealed = Boolean(peekInfo);
    const secretStrip = document.createElement('div');
    secretStrip.className = 'secret-strip';

    if (entry.type === 'recovery') {
      if (!isRevealed) {
        const slot = document.createElement('div');
        slot.className = 'secret-slot secret-redacted';
        const total = (entry.codes || []).length;
        const unusedCount = (entry.codes || []).filter((c) => !c.used).length;
        const mask = document.createElement('span');
        mask.className = 'redacted-mask';
        mask.textContent = `████ ████ · ${unusedCount}/${total} SISA`;
        slot.appendChild(mask);
        secretStrip.appendChild(slot);
      } else {
        const grid = document.createElement('div');
        grid.className = 'recovery-grid';
        for (let idx = 0; idx < (entry.codes || []).length; idx++) {
          const item = entry.codes[idx];
          const codeBtn = document.createElement('button');
          codeBtn.type = 'button';
          codeBtn.className = `code-item${item.used ? ' is-used' : ''}`;
          codeBtn.title = item.used ? 'Tandai belum terpakai' : 'Tandai sudah terpakai';

          const codeText = document.createElement('span');
          codeText.textContent = item.code;
          const statusIcon = document.createElement('i');
          statusIcon.className = item.used ? 'ph-bold ph-check-square' : 'ph ph-square';
          statusIcon.setAttribute('aria-hidden', 'true');

          codeBtn.append(codeText, statusIcon);
          codeBtn.addEventListener('click', () => toggleRecoveryCodeUsed(entry.id, idx));
          grid.appendChild(codeBtn);
        }
        secretStrip.appendChild(grid);

        const badge = document.createElement('span');
        badge.className = 'peek-badge';
        badge.dataset.peekBadge = entry.id;
        badge.textContent = `TERBUKA · ${peekInfo.secondsLeft}d`;
        secretStrip.appendChild(badge);
      }
    } else {
      const slot = document.createElement('div');
      slot.className = `secret-slot ${isRevealed ? 'secret-revealed' : 'secret-redacted'}`;

      if (!isRevealed) {
        const mask = document.createElement('span');
        mask.className = 'redacted-mask';
        mask.textContent = entry.type === 'pin' ? '████ ████' : '████ ████ ████';
        slot.appendChild(mask);
      } else {
        const secretValue = document.createElement('span');
        secretValue.style.whiteSpace = entry.type === 'note' ? 'pre-wrap' : 'normal';
        secretValue.textContent = getEntryPrimarySecret(entry) || '(kosong)';
        slot.appendChild(secretValue);

        const badge = document.createElement('span');
        badge.className = 'peek-badge';
        badge.dataset.peekBadge = entry.id;
        badge.textContent = `TERBUKA · ${peekInfo.secondsLeft}d`;
        slot.appendChild(badge);
      }

      secretStrip.appendChild(slot);
    }

    if (animateRevealId === entry.id && isRevealed) {
      const gsap = getGsap();
      if (gsap) {
        const targetEl = secretStrip.firstElementChild;
        requestAnimationFrame(() => {
          gsap.fromTo(
            targetEl,
            { clipPath: 'inset(0 100% 0 0)' },
            { clipPath: 'inset(0 0% 0 0)', duration: 0.2, ease: 'power2.out' }
          );
        });
      }
    }

    mainCol.appendChild(secretStrip);

    if (entry.notes && (entry.type === 'login' || entry.type === 'pin')) {
      const notesEl = document.createElement('p');
      notesEl.className = 'entry-notes';
      notesEl.textContent = entry.notes;
      mainCol.appendChild(notesEl);
    }

    // Actions column (Fitts's Law >= 44x44px)
    const actionsCol = document.createElement('div');
    actionsCol.className = 'entry-actions';

    actionsCol.appendChild(
      createActionButton({
        icon: isRevealed ? 'ph-eye-slash' : 'ph-eye',
        label: isRevealed ? 'Tutup' : 'Intip',
        onClick: () => toggleEntryPeek(entry.id)
      })
    );

    if (entry.type === 'login' && entry.username) {
      actionsCol.appendChild(
        createActionButton({
          icon: 'ph-user',
          label: 'User',
          title: 'Salin user / email',
          onClick: () => copySecret(entry.username, 'User')
        })
      );
    }

    actionsCol.appendChild(
      createActionButton({
        icon: 'ph-copy',
        label: 'Salin',
        title: 'Salin rahasia ke clipboard',
        onClick: () => {
          const secret = getEntryPrimarySecret(entry);
          if (!secret) {
            showSimpleToast('Nilai rahasia masih kosong.', true);
            return;
          }
          copySecret(secret, meta.label);
        }
      })
    );

    actionsCol.appendChild(
      createActionButton({
        icon: 'ph-pencil-simple',
        label: 'Edit',
        onClick: () => openEntryModal(entry)
      })
    );

    const isConfirmDelete = pendingDeleteId === entry.id;
    actionsCol.appendChild(
      createActionButton({
        icon: isConfirmDelete ? 'ph-warning' : 'ph-trash',
        label: isConfirmDelete ? 'Hapus?' : 'Hapus',
        className: isConfirmDelete ? 'btn btn-confirm-danger btn-sm' : 'btn btn-danger btn-sm',
        onClick: () => handleDeleteClick(entry.id)
      })
    );

    row.append(mainCol, actionsCol);
    fragment.appendChild(row);
  }

  el.entriesList.appendChild(fragment);
}

async function toggleRecoveryCodeUsed(entryId, codeIndex) {
  if (!vaultData) return;
  const entry = vaultData.entries.find((e) => e.id === entryId);
  if (!entry || !Array.isArray(entry.codes) || !entry.codes[codeIndex]) return;

  entry.codes[codeIndex].used = !entry.codes[codeIndex].used;
  entry.updatedAt = new Date().toISOString();
  await persistVault();
  refreshEntryPeek(entryId);
  renderEntries();
}

async function handleDeleteClick(entryId) {
  if (pendingDeleteId !== entryId) {
    pendingDeleteId = entryId;
    if (pendingDeleteTimer) clearTimeout(pendingDeleteTimer);
    pendingDeleteTimer = window.setTimeout(() => {
      pendingDeleteId = null;
      renderEntries();
    }, 3500);
    renderEntries();
    return;
  }

  if (pendingDeleteTimer) {
    clearTimeout(pendingDeleteTimer);
    pendingDeleteTimer = null;
  }
  pendingDeleteId = null;
  clearEntryPeek(entryId);
  vaultData.entries = vaultData.entries.filter((e) => e.id !== entryId);
  await persistVault();
  renderAll();
  showSimpleToast('Entri dihapus permanen.');
}

// Entry Modal CRUD
function setTemplate(tpl) {
  activeTemplate = tpl;
  document.querySelectorAll('.tpl-btn').forEach((btn) => {
    const active = btn.dataset.template === tpl;
    btn.classList.toggle('is-active', active);
  });

  document.getElementById('tpl-fields-login').hidden = tpl !== 'login';
  document.getElementById('tpl-fields-pin').hidden = tpl !== 'pin';
  document.getElementById('tpl-fields-recovery').hidden = tpl !== 'recovery';
  document.getElementById('tpl-fields-note').hidden = tpl !== 'note';

  if (tpl === 'pin') {
    el.entryTitleLabel.textContent = 'BANK / PERANGKAT';
    el.entryTitleInput.placeholder = 'cth. BCA Debit / Brankas Fisik';
  } else if (tpl === 'note') {
    el.entryTitleLabel.textContent = 'JUDUL CATATAN';
    el.entryTitleInput.placeholder = 'cth. Kunci SSH Cadangan';
  } else {
    el.entryTitleLabel.textContent = 'NAMA LAYANAN / LABEL';
    el.entryTitleInput.placeholder = 'cth. GitHub / Cloudflare / Proton';
  }
}

function resetEntryFormInputs() {
  el.entryIdInput.value = '';
  el.entryTitleInput.value = '';
  el.loginUsername.value = '';
  el.loginPassword.value = '';
  el.loginPassword.type = 'password';
  el.loginUrl.value = '';
  el.loginNotes.value = '';
  el.pinCardNumber.value = '';
  el.pinSecret.value = '';
  el.pinSecret.type = 'password';
  el.pinNotes.value = '';
  el.recoveryCodes.value = '';
  el.noteContent.value = '';
  el.entryFormError.hidden = true;
  el.entryFormError.textContent = '';
}

function openEntryModal(entry = null) {
  resetEntryFormInputs();
  if (entry) {
    editingEntryId = entry.id;
    el.entryModalTitle.textContent = 'Edit Entri';
    el.entryIdInput.value = entry.id;
    el.entryTitleInput.value = entry.title || '';
    setTemplate(entry.type);

    if (entry.type === 'login') {
      el.loginUsername.value = entry.username || '';
      el.loginPassword.value = entry.password || '';
      el.loginUrl.value = entry.url || '';
      el.loginNotes.value = entry.notes || '';
    } else if (entry.type === 'pin') {
      el.pinCardNumber.value = entry.cardNumber || '';
      el.pinSecret.value = entry.pin || '';
      el.pinNotes.value = entry.notes || '';
    } else if (entry.type === 'recovery') {
      el.recoveryCodes.value = (entry.codes || []).map((c) => c.code).join('\n');
    } else if (entry.type === 'note') {
      el.noteContent.value = entry.content || '';
    }
  } else {
    editingEntryId = null;
    el.entryModalTitle.textContent = 'Tambah Entri';
    const defaultTpl =
      currentFilter === 'pin' ? 'pin' : currentFilter === 'recovery_note' ? 'recovery' : 'login';
    setTemplate(defaultTpl);
  }

  el.entryModal.showModal();
  el.entryTitleInput.focus();
}

async function handleEntryFormSubmit(event) {
  event.preventDefault();
  el.entryFormError.hidden = true;

  const title = el.entryTitleInput.value.trim();
  if (!title) {
    el.entryFormError.textContent = 'Nama layanan atau judul wajib diisi.';
    el.entryFormError.hidden = false;
    el.entryTitleInput.focus();
    return;
  }

  const now = new Date().toISOString();
  const existing = editingEntryId
    ? vaultData.entries.find((e) => e.id === editingEntryId)
    : null;

  let record = {
    id: existing ? existing.id : generateEntryId(),
    type: activeTemplate,
    title,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now
  };

  if (activeTemplate === 'login') {
    const password = el.loginPassword.value;
    if (!password) {
      el.entryFormError.textContent = 'Kata sandi wajib diisi untuk entri Login.';
      el.entryFormError.hidden = false;
      el.loginPassword.focus();
      return;
    }
    record = {
      ...record,
      username: el.loginUsername.value.trim(),
      password,
      url: el.loginUrl.value.trim(),
      notes: el.loginNotes.value.trim()
    };
  } else if (activeTemplate === 'pin') {
    const pin = el.pinSecret.value.trim();
    if (!/^\d{4,8}$/.test(pin)) {
      el.entryFormError.textContent = 'PIN harus berupa 4 hingga 8 digit angka.';
      el.entryFormError.hidden = false;
      el.pinSecret.focus();
      return;
    }
    record = {
      ...record,
      cardNumber: el.pinCardNumber.value.trim(),
      pin,
      notes: el.pinNotes.value.trim()
    };
  } else if (activeTemplate === 'recovery') {
    const lines = el.recoveryCodes.value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      el.entryFormError.textContent = 'Masukkan minimal 1 recovery code.';
      el.entryFormError.hidden = false;
      el.recoveryCodes.focus();
      return;
    }
    const existingMap = new Map((existing?.codes || []).map((c) => [c.code, Boolean(c.used)]));
    record = {
      ...record,
      codes: lines.map((code) => ({
        code,
        used: existingMap.get(code) || false
      }))
    };
  } else if (activeTemplate === 'note') {
    const content = el.noteContent.value.trim();
    if (!content) {
      el.entryFormError.textContent = 'Isi catatan rahasia tidak boleh kosong.';
      el.entryFormError.hidden = false;
      el.noteContent.focus();
      return;
    }
    record = {
      ...record,
      content
    };
  }

  if (existing) {
    const idx = vaultData.entries.findIndex((e) => e.id === existing.id);
    vaultData.entries[idx] = record;
  } else {
    vaultData.entries.unshift(record);
  }

  await persistVault();
  el.entryModal.close();
  resetEntryFormInputs();
  renderAll();
  showSimpleToast(existing ? 'Perubahan disimpan terenkripsi.' : 'Entri baru disimpan terenkripsi.');
}

// Zeigarnik 20s Clipboard Auto-Clear
async function writeClipboardText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const helper = document.createElement('textarea');
  helper.value = text;
  helper.style.position = 'fixed';
  helper.style.opacity = '0';
  document.body.appendChild(helper);
  helper.select();
  document.execCommand('copy');
  helper.remove();
}

function clearToastState() {
  if (clipboardInterval !== null) {
    clearInterval(clipboardInterval);
    clipboardInterval = null;
  }
  if (activeToastEl) {
    activeToastEl.remove();
    activeToastEl = null;
  }
}

function showSimpleToast(message, isError = false) {
  clearToastState();
  const card = document.createElement('div');
  card.className = `toast-card${isError ? ' is-error' : ''}`;
  card.innerHTML = `
    <div class="toast-body">
      <span class="toast-msg">
        <i class="ph-bold ${isError ? 'ph-warning-circle' : 'ph-check-circle'}" aria-hidden="true"></i>
        <span></span>
      </span>
    </div>
  `;
  card.querySelector('.toast-msg span').textContent = message;
  el.toastRegion.appendChild(card);
  activeToastEl = card;

  window.setTimeout(() => {
    if (activeToastEl === card) {
      clearToastState();
    }
  }, 2600);
}

async function copySecret(text, label = 'Tersalin') {
  try {
    await writeClipboardText(text);
  } catch {
    showSimpleToast('Izin clipboard browser ditolak.', true);
    return;
  }

  clearToastState();
  clipboardRemaining = CLIPBOARD_SECONDS;

  const card = document.createElement('div');
  card.className = 'toast-card';
  card.innerHTML = `
    <div class="toast-body">
      <span class="toast-msg">
        <i class="ph-bold ph-check-circle" aria-hidden="true"></i>
        <span class="toast-text"></span>
      </span>
      <button type="button" class="btn btn-ghost btn-sm" aria-label="Tutup notifikasi">
        <i class="ph ph-x" aria-hidden="true"></i>
      </button>
    </div>
    <div class="toast-progress">
      <div class="toast-progress-bar" style="width: 100%"></div>
    </div>
  `;

  const textSpan = card.querySelector('.toast-text');
  const bar = card.querySelector('.toast-progress-bar');
  const closeBtn = card.querySelector('button');
  textSpan.textContent = `${label} tersalin · Clipboard dibersihkan dalam ${clipboardRemaining}d`;

  closeBtn.addEventListener('click', () => clearToastState());
  el.toastRegion.appendChild(card);
  activeToastEl = card;

  clipboardInterval = window.setInterval(async () => {
    clipboardRemaining -= 1;
    if (clipboardRemaining <= 0) {
      clearInterval(clipboardInterval);
      clipboardInterval = null;
      try {
        await writeClipboardText('');
      } catch {
        // Ignore document-not-focused clipboard clear error
      }
      textSpan.textContent = 'Clipboard dibersihkan.';
      bar.style.width = '0%';
      window.setTimeout(() => {
        if (activeToastEl === card) clearToastState();
      }, 1500);
      return;
    }
    textSpan.textContent = `${label} tersalin · Clipboard dibersihkan dalam ${clipboardRemaining}d`;
    bar.style.width = `${(clipboardRemaining / CLIPBOARD_SECONDS) * 100}%`;
  }, 1000);
}

// Event Listeners
function bindEvents() {
  el.unlockForm.addEventListener('submit', handleUnlockSubmit);

  el.toggleMasterVis.addEventListener('click', () => {
    el.masterPassInput.type = el.masterPassInput.type === 'password' ? 'text' : 'password';
    updateMasterToggleIcon();
    el.masterPassInput.focus();
  });

  el.masterPassInput.addEventListener('input', () => {
    if (!hasStoredVault()) {
      updateSetupEntropyBar(el.masterPassInput.value);
    }
  });

  el.lockVaultBtn.addEventListener('click', () => {
    lockVault('Brankas dikunci manual oleh pengguna.');
  });

  el.addEntryBtn.addEventListener('click', () => openEntryModal(null));
  el.emptyAddBtn.addEventListener('click', () => openEntryModal(null));
  el.closeEntryModal.addEventListener('click', () => {
    el.entryModal.close();
    resetEntryFormInputs();
  });
  el.cancelEntryModal.addEventListener('click', () => {
    el.entryModal.close();
    resetEntryFormInputs();
  });

  document.querySelectorAll('.tpl-btn').forEach((btn) => {
    btn.addEventListener('click', () => setTemplate(btn.dataset.template));
  });

  document.querySelectorAll('.toggle-secret-input').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.target);
      if (!target) return;
      const show = target.type === 'password';
      target.type = show ? 'text' : 'password';
      btn.innerHTML = show
        ? '<i class="ph ph-eye-slash" aria-hidden="true"></i>'
        : '<i class="ph ph-eye" aria-hidden="true"></i>';
    });
  });

  el.quickGenPassword.addEventListener('click', () => {
    const res = generatePassword({ length: 20 });
    el.loginPassword.value = res.value;
    el.loginPassword.type = 'text';
  });

  el.quickGenPin.addEventListener('click', () => {
    const res = generatePin(6);
    el.pinSecret.value = res.value;
    el.pinSecret.type = 'text';
  });

  el.entryForm.addEventListener('submit', handleEntryFormSubmit);

  el.categoryNav.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentFilter = btn.dataset.filter;
      el.categoryNav.querySelectorAll('.filter-btn').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      renderEntries();
    });
  });

  el.searchInput.addEventListener('input', () => {
    searchQuery = el.searchInput.value.trim();
    el.clearSearchBtn.hidden = searchQuery.length === 0;
    renderEntries();
  });

  el.clearSearchBtn.addEventListener('click', () => {
    searchQuery = '';
    el.searchInput.value = '';
    el.clearSearchBtn.hidden = true;
    renderEntries();
    el.searchInput.focus();
  });

  // Auto-Lock Quarantine: activity reset + visibilitychange
  ['pointerdown', 'keydown', 'input'].forEach((evtName) => {
    document.addEventListener(evtName, () => {
      if (session.isUnlocked()) {
        resetAutoLock();
      }
    });
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && session.isUnlocked()) {
      lockVault('Brankas dikunci otomatis saat tab ditinggalkan.');
    }
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (!session.isUnlocked()) return;

    if (e.altKey && (e.key === 'l' || e.key === 'L')) {
      e.preventDefault();
      lockVault('Brankas dikunci lewat pintasan Alt+L.');
      return;
    }

    const activeTag = document.activeElement?.tagName;
    const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

    if (e.key === '/' && !isTyping && !el.entryModal.open) {
      e.preventDefault();
      el.searchInput.focus();
    } else if (e.key === 'Escape' && document.activeElement === el.searchInput && searchQuery) {
      searchQuery = '';
      el.searchInput.value = '';
      el.clearSearchBtn.hidden = true;
      renderEntries();
    }
  });
}

function init() {
  refreshLockScreenMode();
  bindEvents();
  el.masterPassInput.focus();
}

init();
