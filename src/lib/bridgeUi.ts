import type {
  EncryptedVaultEnvelope,
  PendingBridgeHandoff,
} from '../types/vault';
import {
  buildPoorDropsTransferUrl,
  captureIncomingBridgeFromUrl,
  decodeBridgePacket,
  ECOSYSTEM_URLS,
  parseIncomingBackupOrBridge,
  syncPublicMetaToOs,
} from './bridge';
import {
  calculateEntropy,
  generatePassphrase,
  generatePassword,
  generatePin,
  type GeneratorMode,
} from './generator';
import { shareOrDownloadBackup, triggerHaptic } from './platform';
import { loadEncryptedEnvelope, readPublicMeta, saveEncryptedEnvelope } from './storage';
import { animateBottomSheetIn } from './animations';
import { getDict, onLangChange } from './i18n';
import {
  initVaultController,
  type VaultControllerHandle,
} from './vaultController';

export function initVaultWithBridge(): void {
  let pendingHandoff: PendingBridgeHandoff | null = null;
  let controller: VaultControllerHandle | null = null;
  let genTargetInput: HTMLInputElement | null = null;
  let genMode: GeneratorMode = 'password';
  let genPinLength: 4 | 6 | 8 = 6;

  // Lock screen bridge banner DOM
  const lockBridgeBanner = document.getElementById('lock-bridge-banner') as HTMLElement;
  const lockBridgeTitle = document.getElementById('lock-bridge-title') as HTMLElement;
  const lockBridgeDesc = document.getElementById('lock-bridge-desc') as HTMLElement;

  // Generator Modal DOM
  const genModal = document.getElementById('generator-modal') as HTMLElement;
  const genPanel = document.getElementById('generator-modal-panel') as HTMLElement;
  const openGenBtn = document.getElementById('open-generator-btn') as HTMLButtonElement;
  const closeGenBtn = document.getElementById('close-generator-modal-btn') as HTMLButtonElement;
  const genModeBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.gen-mode-btn'));
  const genOutputEl = document.getElementById('gen-output') as HTMLElement;
  const genEntropyLabel = document.getElementById('gen-entropy-label') as HTMLElement;
  const genCrackEstimate = document.getElementById('gen-crack-estimate') as HTMLElement;
  const genEntropyBar = document.getElementById('gen-entropy-bar') as HTMLElement;
  const genRerollBtn = document.getElementById('gen-reroll-btn') as HTMLButtonElement;
  const genCopyBtn = document.getElementById('gen-copy-btn') as HTMLButtonElement;
  const genApplyBtn = document.getElementById('gen-apply-btn') as HTMLButtonElement;

  const genPwdLen = document.getElementById('gen-pwd-len') as HTMLInputElement;
  const genPwdLenVal = document.getElementById('gen-pwd-len-val') as HTMLElement;
  const genPwdUpper = document.getElementById('gen-pwd-upper') as HTMLInputElement;
  const genPwdLower = document.getElementById('gen-pwd-lower') as HTMLInputElement;
  const genPwdDigits = document.getElementById('gen-pwd-digits') as HTMLInputElement;
  const genPwdSymbols = document.getElementById('gen-pwd-symbols') as HTMLInputElement;
  const genPwdAmbiguous = document.getElementById('gen-pwd-ambiguous') as HTMLInputElement;

  const genPinLenBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.gen-pin-len-btn'));

  const genPhraseWords = document.getElementById('gen-phrase-words') as HTMLInputElement;
  const genPhraseWordsVal = document.getElementById('gen-phrase-words-val') as HTMLElement;
  const genPhraseSep = document.getElementById('gen-phrase-sep') as HTMLSelectElement;
  const genPhraseCap = document.getElementById('gen-phrase-cap') as HTMLInputElement;
  const genPhraseDigit = document.getElementById('gen-phrase-digit') as HTMLInputElement;

  // Backup & Bridge Modal DOM
  const backupModal = document.getElementById('backup-bridge-modal') as HTMLElement;
  const backupPanel = document.getElementById('backup-modal-panel') as HTMLElement;
  const openBackupBtn = document.getElementById('open-backup-bridge-btn') as HTMLButtonElement;
  const closeBackupBtn = document.getElementById('close-backup-modal-btn') as HTMLButtonElement;
  const sendPoorDropsBtn = document.getElementById('send-poordrops-btn') as HTMLButtonElement;
  const exportVaultFileBtn = document.getElementById('export-vault-file-btn') as HTMLButtonElement;
  const bridgeImportTextarea = document.getElementById('bridge-import-textarea') as HTMLTextAreaElement;
  const modalImportFileBtn = document.getElementById('modal-import-file-btn') as HTMLButtonElement;
  const modalImportFileInput = document.getElementById('modal-import-file-input') as HTMLInputElement;
  const applyBridgeStringBtn = document.getElementById('apply-bridge-string-btn') as HTMLButtonElement;
  const backupFeedback = document.getElementById('backup-bridge-feedback') as HTMLElement;
  const publicMetaPreview = document.getElementById('public-meta-preview') as HTMLElement;

  function renderBridgeLockBanner(handoff: PendingBridgeHandoff | null): void {
    if (!handoff) {
      lockBridgeBanner.classList.add('hidden');
      return;
    }
    lockBridgeTitle.textContent =
      handoff.entryType === 'pin_card'
        ? `KIRIMAN PIN DARI ${handoff.source.toUpperCase()}`
        : `KARANTINA CATATAN DARI ${handoff.source.toUpperCase()}`;
    lockBridgeDesc.textContent =
      handoff.entryType === 'pin_card'
        ? `Buka kunci brankas untuk menyimpan "${handoff.prefillTitle}" ke kategori PIN & Kartu.`
        : `Buka kunci brankas untuk mengamankan catatan sensitif "${handoff.prefillTitle}" dengan AES-256.`;
    lockBridgeBanner.classList.remove('hidden');
  }

  function refreshGeneratorOutput(): void {
    let output = '';
    let entropy;

    if (genMode === 'password') {
      const options = {
        length: Number(genPwdLen.value),
        upper: genPwdUpper.checked,
        lower: genPwdLower.checked,
        digits: genPwdDigits.checked,
        symbols: genPwdSymbols.checked,
        excludeAmbiguous: genPwdAmbiguous.checked,
      };
      genPwdLenVal.textContent = String(options.length);
      output = generatePassword(options);
      entropy = calculateEntropy('password', { mode: 'password', options });
    } else if (genMode === 'pin') {
      output = generatePin(genPinLength);
      entropy = calculateEntropy('pin', { mode: 'pin', length: genPinLength });
    } else {
      const sep = genPhraseSep.value as '-' | '.' | '_' | ' ';
      const options = {
        words: Number(genPhraseWords.value),
        separator: sep,
        capitalize: genPhraseCap.checked,
        includeDigit: genPhraseDigit.checked,
      };
      genPhraseWordsVal.textContent = String(options.words);
      output = generatePassphrase(options);
      entropy = calculateEntropy('passphrase', { mode: 'passphrase', options });
    }

    const dict = getDict();
    const crackLabel =
      entropy.bits < 28
        ? dict.gen.crack.sec
        : entropy.bits < 45
          ? dict.gen.crack.minHour
          : entropy.bits < 64
            ? dict.gen.crack.weekYear
            : entropy.bits < 85
              ? dict.gen.crack.century
              : dict.gen.crack.cosmic;

    genOutputEl.textContent = output;
    genEntropyLabel.textContent = `${dict.gen.ratings[entropy.rating]} · ${entropy.bits} bit`;
    genCrackEstimate.textContent = crackLabel;

    const pct = Math.min(100, Math.max(12, Math.round((entropy.bits / 128) * 100)));
    genEntropyBar.style.width = `${pct}%`;

    const isWeak = entropy.rating === 'lemah';
    const isMedium = entropy.rating === 'cukup';
    const isStrong = !isWeak && !isMedium;

    genEntropyLabel.classList.toggle('text-[var(--crimson)]', isWeak);
    genEntropyLabel.classList.toggle('text-[var(--mustard)]', isMedium);
    genEntropyLabel.classList.toggle('text-[var(--mint-ink)]', isStrong);
    genEntropyBar.classList.toggle('bg-[var(--crimson)]', isWeak);
    genEntropyBar.classList.toggle('bg-[var(--mustard)]', isMedium);
    genEntropyBar.classList.toggle('bg-[var(--mint-ink)]', isStrong);
  }

  function setGeneratorMode(mode: GeneratorMode): void {
    genMode = mode;
    for (const btn of genModeBtns) {
      const active = btn.dataset.genMode === mode;
      btn.classList.toggle('bg-[var(--accent)]', active);
      btn.classList.toggle('text-white', active);
      btn.classList.toggle('border-[var(--border)]', active);
      btn.classList.toggle('bg-[var(--surface-soft)]', !active);
      btn.classList.toggle('text-[var(--ink)]', !active);
      btn.classList.toggle('border-[var(--border-soft)]', !active);
    }

    document.getElementById('gen-controls-password')?.classList.toggle('hidden', mode !== 'password');
    document.getElementById('gen-controls-pin')?.classList.toggle('hidden', mode !== 'pin');
    document.getElementById('gen-controls-passphrase')?.classList.toggle('hidden', mode !== 'passphrase');
    refreshGeneratorOutput();
  }

  function openGeneratorModal(
    mode: GeneratorMode = 'password',
    targetInput: HTMLInputElement | null = null
  ): void {
    genTargetInput = targetInput;
    genApplyBtn.classList.toggle('hidden', targetInput === null);
    setGeneratorMode(mode);
    genModal.classList.remove('hidden');
    animateBottomSheetIn(genPanel);
  }

  function closeGeneratorModal(): void {
    genModal.classList.add('hidden');
    genTargetInput = null;
  }

  function refreshMetaPreview(): void {
    publicMetaPreview.textContent = JSON.stringify(readPublicMeta(), null, 2);
  }

  function openBackupModal(): void {
    backupFeedback.classList.add('hidden');
    refreshMetaPreview();
    backupModal.classList.remove('hidden');
    animateBottomSheetIn(backupPanel);
  }

  function closeBackupModal(): void {
    backupModal.classList.add('hidden');
  }

  function setBackupFeedback(message: string, isError = false): void {
    backupFeedback.textContent = message;
    backupFeedback.classList.remove('hidden', 'text-[var(--crimson)]', 'text-[var(--mint-ink)]');
    backupFeedback.classList.add(isError ? 'text-[var(--crimson)]' : 'text-[var(--mint-ink)]');
  }

  // Capture incoming URL bridge before initializing controller
  const initialCapture = captureIncomingBridgeFromUrl();
  if (initialCapture.handoff) {
    pendingHandoff = initialCapture.handoff;
    renderBridgeLockBanner(pendingHandoff);
  }

  controller = initVaultController({
    onSyncMeta: (status, entryCount, lastBackupAt) => {
      syncPublicMetaToOs(status, entryCount, lastBackupAt);
      if (!backupModal.classList.contains('hidden')) {
        refreshMetaPreview();
      }
    },
    getPendingHandoff: () => pendingHandoff,
    clearPendingHandoff: () => {
      pendingHandoff = null;
      renderBridgeLockBanner(null);
    },
    onIncomingUrl: (url) => {
      const captured = captureIncomingBridgeFromUrl(url);
      if (captured.handoff) {
        pendingHandoff = captured.handoff;
        renderBridgeLockBanner(pendingHandoff);
      }
      return captured.handoff;
    },
    onOpenGeneratorForField: (mode, targetInput) => {
      openGeneratorModal(mode, targetInput);
    },
    onParseBackupOrBridgeFile: (raw) => parseIncomingBackupOrBridge(raw),
    onWalletomyJump: () => {
      window.location.href = `${ECOSYSTEM_URLS.walletomy}/?from=vaultomy`;
    },
  });

  // Generator Modal events
  openGenBtn.addEventListener('click', () => {
    controller?.resetAutoLock();
    openGeneratorModal('password', null);
  });
  closeGenBtn.addEventListener('click', closeGeneratorModal);

  for (const btn of genModeBtns) {
    btn.addEventListener('click', () => {
      const m = btn.dataset.genMode as GeneratorMode;
      if (m) setGeneratorMode(m);
    });
  }

  for (const btn of genPinLenBtns) {
    btn.addEventListener('click', () => {
      const len = Number(btn.dataset.pinLen) as 4 | 6 | 8;
      genPinLength = len;
      for (const b of genPinLenBtns) {
        const selected = Number(b.dataset.pinLen) === len;
        b.classList.toggle('bg-[var(--accent)]', selected);
        b.classList.toggle('text-white', selected);
        b.classList.toggle('border-[var(--border)]', selected);
        b.classList.toggle('bg-[var(--surface-soft)]', !selected);
        b.classList.toggle('text-[var(--ink)]', !selected);
        b.classList.toggle('border-[var(--border-soft)]', !selected);
      }
      refreshGeneratorOutput();
    });
  }

  for (const input of [
    genPwdLen,
    genPwdUpper,
    genPwdLower,
    genPwdDigits,
    genPwdSymbols,
    genPwdAmbiguous,
    genPhraseWords,
    genPhraseSep,
    genPhraseCap,
    genPhraseDigit,
  ]) {
    input.addEventListener('input', refreshGeneratorOutput);
    input.addEventListener('change', refreshGeneratorOutput);
  }

  genRerollBtn.addEventListener('click', () => {
    void triggerHaptic('light');
    refreshGeneratorOutput();
  });

  genCopyBtn.addEventListener('click', async () => {
    const value = genOutputEl.textContent ?? '';
    if (!value) return;
    await controller?.copySecretWithAutoClear(value, getDict().gen.copyLabel);
  });

  onLangChange(() => {
    if (!genModal.classList.contains('hidden')) {
      refreshGeneratorOutput();
    }
  });

  genApplyBtn.addEventListener('click', () => {
    const value = genOutputEl.textContent ?? '';
    if (genTargetInput && value) {
      genTargetInput.value = value;
      void triggerHaptic('success');
      closeGeneratorModal();
    }
  });

  // Backup & Bridge Modal events
  openBackupBtn.addEventListener('click', () => {
    controller?.resetAutoLock();
    openBackupModal();
  });
  closeBackupBtn.addEventListener('click', closeBackupModal);

  exportVaultFileBtn.addEventListener('click', async () => {
    const envelope: EncryptedVaultEnvelope | null = loadEncryptedEnvelope();
    if (!envelope) {
      setBackupFeedback('Belum ada brankas terenkripsi untuk diekspor.', true);
      return;
    }

    const filename = `vaultomy-backup-${new Date().toISOString().slice(0, 10)}.vaultomy`;
    try {
      const mode = await shareOrDownloadBackup(filename, JSON.stringify(envelope, null, 2));
      await controller?.markBackupUpdated();
      refreshMetaPreview();
      await triggerHaptic('success');
      setBackupFeedback(
        mode === 'shared'
          ? `Cadangan ${filename} dibagikan.`
          : `Cadangan ${filename} diunduh.`
      );
    } catch (error) {
      setBackupFeedback(
        error instanceof Error ? error.message : 'Ekspor cadangan dibatalkan.',
        true
      );
    }
  });

  sendPoorDropsBtn.addEventListener('click', async () => {
    const envelope = loadEncryptedEnvelope();
    if (!envelope) {
      setBackupFeedback('Belum ada brankas untuk dikirim ke PoorDrops.', true);
      return;
    }

    const transfer = buildPoorDropsTransferUrl(envelope);
    await controller?.markBackupUpdated();
    refreshMetaPreview();

    if (transfer.tooLargeForUrl) {
      await shareOrDownloadBackup(
        transfer.filename,
        JSON.stringify(envelope, null, 2)
      );
      controller?.lockVault('Berkas cadangan diekspor; membuka PoorDrops untuk transfer lokal.');
      window.location.href = `${ECOSYSTEM_URLS.poordrops}/?from=vaultomy`;
      return;
    }

    controller?.lockVault('Mengirim paket ciphertext terenkripsi ke PoorDrops.');
    window.location.href = transfer.url;
  });

  modalImportFileBtn.addEventListener('click', () => {
    modalImportFileInput.click();
  });

  modalImportFileInput.addEventListener('change', async () => {
    const file = modalImportFileInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      bridgeImportTextarea.value = text;
      applyBridgeStringBtn.click();
    } finally {
      modalImportFileInput.value = '';
    }
  });

  applyBridgeStringBtn.addEventListener('click', () => {
    const raw = bridgeImportTextarea.value.trim();
    if (!raw) {
      setBackupFeedback('Tempel paket bridge atau pilih berkas .vaultomy terlebih dahulu.', true);
      return;
    }

    const envelope = parseIncomingBackupOrBridge(raw);
    if (envelope) {
      saveEncryptedEnvelope(envelope);
      bridgeImportTextarea.value = '';
      closeBackupModal();
      controller?.lockVault(
        `Cadangan terenkripsi (${envelope.entryCount} entri) dimuat. Masukkan passphrase cadangan untuk membuka.`
      );
      return;
    }

    const handoff = decodeBridgePacket(raw);
    if (handoff) {
      bridgeImportTextarea.value = '';
      closeBackupModal();
      if (controller?.isUnlocked()) {
        controller.openEntryWithHandoff(handoff);
      } else {
        pendingHandoff = handoff;
        renderBridgeLockBanner(handoff);
      }
      return;
    }

    setBackupFeedback('Format tidak dikenali sebagai cadangan .vaultomy atau paket yusrb2-bridge-v1.', true);
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (!genModal.classList.contains('hidden')) closeGeneratorModal();
      if (!backupModal.classList.contains('hidden')) closeBackupModal();
    }
  });
}
