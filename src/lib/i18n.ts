export type VaultLang = 'id' | 'en';

export const LANG_STORAGE_KEY = 'vaultomy_lang';

const DICT = {
  id: {
    header: {
      autoLock: 'Kunci',
      guideAria: 'Buka panduan singkat',
      themeAria: 'Ganti tema terang atau gelap',
      ecosystemAria: 'Ekosistem yusrb2',
      lockAria: 'Kunci brankas',
      lockBtn: 'Kunci',
    },
    common: {
      localFooter: 'Disimpan lokal di perangkat ini. Cloud tidak diundang.',
      cancel: 'Batal',
      copy: 'Salin',
      edit: 'Ubah',
      delete: 'Hapus',
      confirmDelete: 'Yakin?',
      peek: 'Intip',
      hide: 'Tutup',
      back: 'Kembali',
      next: 'Lanjut',
      skip: 'Lewati',
      done: 'Selesai',
    },
    lock: {
      statusLocked: 'TERKUNCI',
      headlineSetup: 'Buat sandi utama pertama kali.',
      headlineLocked: 'Brankas terkunci. Masukkan sandi utama untuk buka.',
      subtitle:
        'Data tersimpan hanya di perangkat ini. Tanpa akun, tanpa cloud, dan tanpa email permintaan maaf setelah kebocoran data.',
      passphraseLabel: 'Sandi Utama',
      passphrasePlaceholder: 'Ketik sandi utama Anda...',
      togglePassphraseAria: 'Tampilkan atau sembunyikan sandi',
      confirmLabel: 'Konfirmasi Sandi Baru',
      confirmPlaceholder: 'Ulangi sandi utama untuk membuat brankas...',
      confirmHint:
        'Tidak ada tombol lupa sandi. Simpan baik-baik di kepala Anda karena tidak ada salinan cadangan di mana pun.',
      submitCreate: 'Buat Brankas',
      submitUnlock: 'Buka Brankas',
      submitProcessing: 'Membuka brankas...',
      importBtn: 'Impor .vaultomy',
      errMinLength: 'Sandi utama minimal 8 karakter.',
      errMismatch: 'Konfirmasi sandi utama tidak cocok.',
      errGeneric: 'Gagal membuka brankas.',
      errInvalidBackup: 'Berkas cadangan tidak valid atau bukan format Vaultomy.',
      errReadBackup: 'Gagal membaca berkas cadangan.',
      loadedBackupBanner: (count: number) =>
        `Cadangan dimuat (${count} entri). Masukkan sandi utama cadangan tersebut untuk membuka.`,
      manualLockReason: 'Brankas dikunci manual. Kunci sesi telah dihapus dari memori.',
      idleLockReason: 'Brankas dikunci otomatis setelah 3 menit tidak aktif.',
      shortcutLockReason: 'Brankas dikunci via pintasan keyboard.',
      bgLockReason: 'Aplikasi dipindahkan ke latar belakang. Brankas dikunci otomatis.',
      switchLockReason: 'Berpindah ke aplikasi lain. Brankas dikunci otomatis.',
      walletomyLockReason: 'Berpindah ke Walletomy. Brankas dikunci otomatis.',
      poordropsExportLockReason: 'Berkas cadangan diekspor; membuka PoorDrops untuk transfer lokal.',
      poordropsSendLockReason: 'Mengirim paket terenkripsi ke PoorDrops. Brankas dikunci otomatis.',
    },
    workspace: {
      searchPlaceholder: 'Cari entri (/)...',
      generatorBtn: 'Generator Sandi',
      backupBtn: 'Cadangan',
      fabLabel: 'Simpan Baru',
      fabAria: 'Simpan Rahasia Baru',
      noResultsTitle: 'TIDAK ADA HASIL',
      noResultsDesc: 'Tidak ada entri yang cocok dengan filter atau kata kunci saat ini.',
    },
    empty: {
      title: 'Belum ada rahasia di sini. Aman, tidak ada yang bisa bocor kalau memang kosong.',
      subtitle:
        'Simpan kata sandi, PIN kartu, kode pemulihan 2FA, atau catatan rahasia langsung di perangkat Anda.',
      addFirstBtn: 'Simpan Rahasia Pertama',
      startGuideBtn: 'Mulai Panduan Singkat',
    },
    tabs: {
      all: 'Semua',
      login: 'Login',
      pin: 'PIN',
      archive: 'Arsip',
    },
    entry: {
      addTitle: 'Tambah Entri Baru',
      editTitle: 'Ubah Entri Brankas',
      walletomyTitle: 'Simpan PIN dari Walletomy',
      quarantineTitle: 'Karantina Catatan Rahasia',
      categoryLabel: 'Template Kategori',
      typePinCard: 'PIN & Kartu',
      typeRecovery: '2FA Codes',
      typeNote: 'Catatan',
      titleLabel: 'Judul / Nama Layanan',
      titlePlaceholder: 'Mis. Email Utama, BCA Debit, GitHub 2FA...',
      usernameLabel: 'Username / Email',
      passwordLabel: 'Password',
      passwordPlaceholder: 'Kata sandi...',
      generateBtn: 'Buat',
      urlLabel: 'URL (Opsional)',
      issuerLabel: 'Bank / Penerbit / Perangkat',
      issuerPlaceholder: 'Mis. Mandiri, Jenius, Brankas Fisik',
      accountLabel: 'Nomor Kartu / Rekening',
      accountPlaceholder: '4 digit akhir atau nomor rekening',
      pinLabel: 'PIN (4–8 Digit)',
      pinPlaceholder: '6 digit PIN',
      serviceLabel: 'Layanan 2FA',
      codesLabel: 'Daftar Kode Pemulihan (1 kode per baris)',
      noteLabel: 'Isi Catatan Rahasia',
      notePlaceholder: 'Seed phrase, kunci lisensi, atau catatan sensitif...',
      extraNotesLabel: 'Catatan Tambahan (Opsional)',
      extraNotesPlaceholder: 'Konteks singkat...',
      saveBtn: 'Simpan',
      errTitleRequired: 'Judul entri wajib diisi.',
      errPasswordRequired: 'Password tidak boleh kosong.',
      errPinInvalid: 'PIN harus berupa 4 hingga 8 digit angka.',
      errCodesRequired: 'Masukkan minimal 1 kode pemulihan.',
      errNoteRequired: 'Isi catatan rahasia tidak boleh kosong.',
      cardUsername: 'Username / Email',
      cardIssuer: 'Bank / Penerbit',
      cardAccount: 'Nomor Kartu / Rekening',
      cardPin: 'PIN Rahasia',
      cardAllCodes: 'Salin Semua Kode',
      cardNoteContent: 'Isi Catatan Rahasia',
      cardService: 'Layanan',
      cardRemaining: (rem: number, total: number) => `${rem}/${total} tersisa`,
      cardMarkUsed: 'Tandai',
      cardUsed: 'Terpakai',
      cardWalletomyHint: 'Buka catatan keuangan tanpa membawa PIN.',
      cardOpenWalletomy: 'Buka Walletomy',
      favAddAria: 'Tandai favorit',
      favRemoveAria: 'Hapus dari favorit',
      badgeLogin: 'LOGIN',
      badgePin: 'PIN & KARTU',
      badgeRecovery: '2FA CODES',
      badgeNote: 'CATATAN',
    },
    gen: {
      title: 'Generator Sandi & PIN',
      modePassword: 'Password',
      modePin: 'PIN',
      modePassphrase: 'Passphrase',
      lengthLabel: 'Panjang Karakter',
      upper: 'Huruf Besar (A-Z)',
      lower: 'Huruf Kecil (a-z)',
      digits: 'Angka (0-9)',
      symbols: 'Simbol (!@#$)',
      ambiguous: 'Hindari karakter mirip (I, l, 1, O, 0)',
      pinLengthLabel: 'Panjang PIN',
      wordCountLabel: 'Jumlah Kata',
      separatorLabel: 'Pemisah',
      capitalize: 'Kapital Awal',
      includeDigit: 'Sisipkan 1 angka acak',
      reroll: 'Acak Ulang',
      applyBtn: 'Pakai di Form',
      copyLabel: 'Hasil generator',
      ratings: {
        lemah: 'Lemah',
        cukup: 'Cukup',
        kuat: 'Kuat',
        sangat_kuat: 'Sangat Kuat',
      },
      crack: {
        sec: 'Hitungan detik (rawan tebak cepat)',
        minHour: 'Menit – jam (khusus PIN / sementara)',
        weekYear: 'Minggu – tahun (cukup untuk login harian)',
        century: 'Abad – ribuan tahun',
        cosmic: 'Melampaui usia tata surya',
      },
    },
    backup: {
      title: 'Cadangan & Transfer Lokal',
      exportTitle: 'Ekspor Berkas Terenkripsi',
      exportDesc:
        'Hanya data terenkripsi yang dikirim. Tanpa sandi utama Anda, berkas cadangan ini tidak bisa dibuka siapa pun.',
      sendPoorDrops: 'Kirim via PoorDrops',
      downloadBtn: 'Unduh / Bagikan .vaultomy',
      importTitle: 'Impor Cadangan atau Kiriman Ekosistem',
      importPlaceholder:
        'Tempel tautan atau paket dari PoorDrops, Walletomy, Lobotomi, atau pilih berkas .vaultomy...',
      pickFileBtn: 'Pilih Berkas .vaultomy',
      processBtn: 'Proses Paket',
      metaTitle: 'Status Ringkas untuk yusrb2-os',
      errNoVaultExport: 'Belum ada brankas tersimpan untuk diekspor.',
      errNoVaultPoorDrops: 'Belum ada brankas untuk dikirim ke PoorDrops.',
      errCancelExport: 'Ekspor cadangan dibatalkan.',
      errEmptyInput: 'Tempel paket atau pilih berkas .vaultomy terlebih dahulu.',
      errUnknownPacket: 'Format tidak dikenali sebagai cadangan .vaultomy atau paket yusrb2-bridge-v1.',
      sharedMsg: (name: string) => `Cadangan ${name} dibagikan.`,
      downloadedMsg: (name: string) => `Cadangan ${name} diunduh.`,
      loadedRestoreMsg: (count: number) =>
        `Cadangan terenkripsi (${count} entri) dimuat. Masukkan sandi utama cadangan untuk membuka.`,
    },
    ecosystem: {
      title: 'Pindah Aplikasi Ekosistem',
      closeAria: 'Tutup daftar aplikasi',
      warning: 'Berpindah ke aplikasi lain otomatis mengunci brankas dan membersihkan memori sesi.',
    },
    bridge: {
      pinTitle: (src: string) => `KIRIMAN PIN DARI ${src.toUpperCase()}`,
      noteTitle: (src: string) => `KARANTINA CATATAN DARI ${src.toUpperCase()}`,
      pinDesc: (title: string) => `Buka brankas untuk menyimpan "${title}" ke kategori PIN & Kartu.`,
      noteDesc: (title: string) => `Buka brankas untuk mengamankan catatan "${title}" di perangkat Anda.`,
      quarantineInfo: (src: string) => `Teks dari ${src} siap dikarantina ke dalam brankas lokal.`,
    },
    toast: {
      copyFailed: 'Gagal menyalin ke clipboard.',
      copiedCountdown: (label: string, sec: number) =>
        `${label} tersalin! Jejak clipboard otomatis dihapus dalam ${sec}d.`,
      defaultLabel: 'Rahasia',
    },
    guide: {
      headerLabel: 'PANDUAN SINGKAT',
      demoLabel: 'CONTOH BLOK SENSOR',
      demoValue: 'kunci-rahasia-contoh',
      steps: [
        {
          title: '1. Sandi Utama Satu Pintu',
          body: 'Brankas hanya bisa dibuka oleh Sandi Utama di kepala Anda. Tidak ada server, akun, maupun tombol lupa sandi.',
        },
        {
          title: '2. Simpan Rahasia Pertama',
          body: 'Tekan tombol biru + Simpan Baru (atau Simpan Rahasia Pertama) untuk mencatat login, PIN kartu, kode 2FA, atau catatan rahasia.',
        },
        {
          title: '3. Sensor Tinta & Intip 10 Detik',
          body: 'Setiap nilai rahasia tertutup blok tinta hitam agar aman dari intipan sekitar. Ketuk Intip untuk membuka selama 10 detik, atau Salin dengan hapus otomatis 20 detik.',
        },
        {
          title: '4. Kunci Otomatis & Ekosistem',
          body: 'Brankas langsung mengunci diri saat Anda tidak aktif 3 menit, keluar ke background, atau berpindah ke Walletomy, PoorDrops, Lobotomi, dan yusrb2-os.',
        },
      ],
    },
  },
  en: {
    header: {
      autoLock: 'Lock',
      guideAria: 'Open quick walkthrough',
      themeAria: 'Toggle light or dark theme',
      ecosystemAria: 'yusrb2 ecosystem',
      lockAria: 'Lock vault',
      lockBtn: 'Lock',
    },
    common: {
      localFooter: 'Stored locally on this device. Cloud not invited.',
      cancel: 'Cancel',
      copy: 'Copy',
      edit: 'Edit',
      delete: 'Delete',
      confirmDelete: 'Sure?',
      peek: 'Peek',
      hide: 'Hide',
      back: 'Back',
      next: 'Next',
      skip: 'Skip',
      done: 'Done',
    },
    lock: {
      statusLocked: 'LOCKED',
      headlineSetup: 'Create your master passphrase.',
      headlineLocked: 'Vault locked. Enter your master passphrase to unlock.',
      subtitle:
        'Everything stays on this device only. No account, no cloud sync, and no annual apology emails after a data breach.',
      passphraseLabel: 'Master Passphrase',
      passphrasePlaceholder: 'Type your master passphrase...',
      togglePassphraseAria: 'Show or hide passphrase',
      confirmLabel: 'Confirm New Passphrase',
      confirmPlaceholder: 'Repeat master passphrase to initialize vault...',
      confirmHint:
        'There is no password reset button. Keep it in your head—there is no hidden recovery copy anywhere.',
      submitCreate: 'Create Vault',
      submitUnlock: 'Unlock Vault',
      submitProcessing: 'Unlocking vault...',
      importBtn: 'Import .vaultomy',
      errMinLength: 'Master passphrase must be at least 8 characters.',
      errMismatch: 'Passphrase confirmation does not match.',
      errGeneric: 'Failed to unlock vault.',
      errInvalidBackup: 'Backup file is invalid or not in Vaultomy format.',
      errReadBackup: 'Failed to read backup file.',
      loadedBackupBanner: (count: number) =>
        `Backup loaded (${count} entries). Enter that backup's master passphrase to unlock.`,
      manualLockReason: 'Vault locked manually. Session key wiped from memory.',
      idleLockReason: 'Vault auto-locked after 3 minutes of inactivity.',
      shortcutLockReason: 'Vault locked via keyboard shortcut.',
      bgLockReason: 'App moved to background. Vault locked automatically.',
      switchLockReason: 'Switched to another app. Vault locked automatically.',
      walletomyLockReason: 'Switching to Walletomy. Vault locked automatically.',
      poordropsExportLockReason: 'Backup exported; opening PoorDrops for local transfer.',
      poordropsSendLockReason: 'Sending encrypted package to PoorDrops. Vault locked automatically.',
    },
    workspace: {
      searchPlaceholder: 'Search entries (/)...',
      generatorBtn: 'Password Gen',
      backupBtn: 'Backup',
      fabLabel: 'Save Secret',
      fabAria: 'Save New Secret',
      noResultsTitle: 'NO MATCHES',
      noResultsDesc: 'No entries match your active filter or search query.',
    },
    empty: {
      title: 'Nothing here yet. Safe—nothing can leak if the vault is empty.',
      subtitle:
        'Store logins, card PINs, 2FA recovery codes, or private notes directly on this device.',
      addFirstBtn: 'Save First Secret',
      startGuideBtn: 'Start Quick Guide',
    },
    tabs: {
      all: 'All',
      login: 'Logins',
      pin: 'PINs',
      archive: 'Notes',
    },
    entry: {
      addTitle: 'Add New Entry',
      editTitle: 'Edit Vault Entry',
      walletomyTitle: 'Save PIN from Walletomy',
      quarantineTitle: 'Quarantine Secret Note',
      categoryLabel: 'Category Template',
      typePinCard: 'PIN & Card',
      typeRecovery: '2FA Codes',
      typeNote: 'Secret Note',
      titleLabel: 'Title / Service Name',
      titlePlaceholder: 'e.g. Primary Email, Debit PIN, GitHub 2FA...',
      usernameLabel: 'Username / Email',
      passwordLabel: 'Password',
      passwordPlaceholder: 'Secret password...',
      generateBtn: 'Generate',
      urlLabel: 'URL (Optional)',
      issuerLabel: 'Bank / Issuer / Device',
      issuerPlaceholder: 'e.g. Chase, Wise, Hardware Safe',
      accountLabel: 'Card / Account Number',
      accountPlaceholder: 'Last 4 digits or account number',
      pinLabel: 'PIN (4–8 Digits)',
      pinPlaceholder: '6-digit PIN',
      serviceLabel: '2FA Service',
      codesLabel: 'Recovery Codes (1 code per line)',
      noteLabel: 'Secret Note Content',
      notePlaceholder: 'Seed phrase, license key, or sensitive note...',
      extraNotesLabel: 'Extra Notes (Optional)',
      extraNotesPlaceholder: 'Short context...',
      saveBtn: 'Save',
      errTitleRequired: 'Entry title is required.',
      errPasswordRequired: 'Password cannot be empty.',
      errPinInvalid: 'PIN must be 4 to 8 numeric digits.',
      errCodesRequired: 'Enter at least 1 recovery code.',
      errNoteRequired: 'Secret note content cannot be empty.',
      cardUsername: 'Username / Email',
      cardIssuer: 'Bank / Issuer',
      cardAccount: 'Card / Account Number',
      cardPin: 'Secret PIN',
      cardAllCodes: 'Copy All Codes',
      cardNoteContent: 'Secret Note Content',
      cardService: 'Service',
      cardRemaining: (rem: number, total: number) => `${rem}/${total} left`,
      cardMarkUsed: 'Mark used',
      cardUsed: 'Used',
      cardWalletomyHint: 'Jump to finance log without carrying the PIN.',
      cardOpenWalletomy: 'Open Walletomy',
      favAddAria: 'Add to favorites',
      favRemoveAria: 'Remove from favorites',
      badgeLogin: 'LOGIN',
      badgePin: 'PIN & CARD',
      badgeRecovery: '2FA CODES',
      badgeNote: 'NOTE',
    },
    gen: {
      title: 'Password & PIN Generator',
      modePassword: 'Password',
      modePin: 'PIN',
      modePassphrase: 'Passphrase',
      lengthLabel: 'Character Length',
      upper: 'Uppercase (A-Z)',
      lower: 'Lowercase (a-z)',
      digits: 'Digits (0-9)',
      symbols: 'Symbols (!@#$)',
      ambiguous: 'Avoid look-alike characters (I, l, 1, O, 0)',
      pinLengthLabel: 'PIN Length',
      wordCountLabel: 'Word Count',
      separatorLabel: 'Separator',
      capitalize: 'Capitalize Words',
      includeDigit: 'Include 1 random digit',
      reroll: 'Regenerate',
      applyBtn: 'Use in Form',
      copyLabel: 'Generated secret',
      ratings: {
        lemah: 'Weak',
        cukup: 'Fair',
        kuat: 'Strong',
        sangat_kuat: 'Very Strong',
      },
      crack: {
        sec: 'Seconds (vulnerable to fast guessing)',
        minHour: 'Minutes – hours (PIN / short-term only)',
        weekYear: 'Weeks – years (solid for daily logins)',
        century: 'Centuries – millennia',
        cosmic: 'Longer than the age of the solar system',
      },
    },
    backup: {
      title: 'Backup & Local Transfer',
      exportTitle: 'Export Encrypted File',
      exportDesc:
        'Only encrypted ciphertext is sent. Without your master passphrase, nobody can open this backup.',
      sendPoorDrops: 'Send via PoorDrops',
      downloadBtn: 'Download / Share .vaultomy',
      importTitle: 'Import Backup or Ecosystem Handoff',
      importPlaceholder:
        'Paste link or packet from PoorDrops, Walletomy, Lobotomi, or pick a .vaultomy file...',
      pickFileBtn: 'Choose .vaultomy File',
      processBtn: 'Process Packet',
      metaTitle: 'Summary Status for yusrb2-os',
      errNoVaultExport: 'No stored vault to export yet.',
      errNoVaultPoorDrops: 'No stored vault to send to PoorDrops yet.',
      errCancelExport: 'Backup export cancelled.',
      errEmptyInput: 'Paste a packet or choose a .vaultomy file first.',
      errUnknownPacket: 'Unrecognized format for .vaultomy backup or yusrb2-bridge-v1 packet.',
      sharedMsg: (name: string) => `Shared backup ${name}.`,
      downloadedMsg: (name: string) => `Downloaded backup ${name}.`,
      loadedRestoreMsg: (count: number) =>
        `Encrypted backup (${count} entries) loaded. Enter its master passphrase to unlock.`,
    },
    ecosystem: {
      title: 'Switch Ecosystem App',
      closeAria: 'Close app switcher',
      warning: 'Switching to another app locks your vault and clears active session memory immediately.',
    },
    bridge: {
      pinTitle: (src: string) => `PIN HANDOFF FROM ${src.toUpperCase()}`,
      noteTitle: (src: string) => `QUARANTINE NOTE FROM ${src.toUpperCase()}`,
      pinDesc: (title: string) => `Unlock your vault to save "${title}" into PIN & Card.`,
      noteDesc: (title: string) => `Unlock your vault to protect note "${title}" locally.`,
      quarantineInfo: (src: string) => `Text from ${src} is ready to be quarantined in your local vault.`,
    },
    toast: {
      copyFailed: 'Failed to copy to clipboard.',
      copiedCountdown: (label: string, sec: number) =>
        `${label} copied! Clipboard auto-clears in ${sec}s.`,
      defaultLabel: 'Secret',
    },
    guide: {
      headerLabel: 'QUICK GUIDE',
      demoLabel: 'SAMPLE INK STRIP',
      demoValue: 'sample-secret-value',
      steps: [
        {
          title: '1. One Master Passphrase',
          body: 'Only your Master Passphrase can unlock the vault. No servers, no accounts, and no password-reset backdoors.',
        },
        {
          title: '2. Save Your First Secret',
          body: 'Tap + Save Secret (or Save First Secret) to store logins, card PINs, 2FA recovery codes, or private notes.',
        },
        {
          title: '3. Ink Strip & 10s Peek',
          body: 'Secrets stay hidden under solid ink bars to block shoulder-surfing. Tap Peek to reveal for 10s, or Copy with a 20s clipboard auto-clear.',
        },
        {
          title: '4. Auto-Lock & yusrb2 Ecosystem',
          body: 'Your vault locks automatically after 3 minutes idle, when backgrounded, or when switching to Walletomy, PoorDrops, Lobotomi, or yusrb2-os.',
        },
      ],
    },
  },
} as const;

export type VaultDictionary = typeof DICT.id;

const listeners = new Set<(lang: VaultLang) => void>();

export function getLang(): VaultLang {
  if (typeof localStorage === 'undefined') return 'id';
  try {
    return localStorage.getItem(LANG_STORAGE_KEY) === 'en' ? 'en' : 'id';
  } catch {
    return 'id';
  }
}

export function getDict(lang: VaultLang = getLang()): VaultDictionary {
  return (lang === 'en' ? DICT.en : DICT.id) as unknown as VaultDictionary;
}

function lookupPath(obj: unknown, path: string): string | null {
  const parts = path.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (!current || typeof current !== 'object') return null;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === 'string' ? current : null;
}

export function applyStaticTranslations(lang: VaultLang = getLang()): void {
  if (typeof document === 'undefined') return;
  const dict = getDict(lang);
  document.documentElement.lang = lang;

  const textEls = document.querySelectorAll<HTMLElement>('[data-i18n]');
  for (const el of textEls) {
    const key = el.dataset.i18n;
    if (!key) continue;
    const val = lookupPath(dict, key);
    if (val !== null) el.textContent = val;
  }

  const placeholderEls = document.querySelectorAll<
    HTMLInputElement | HTMLTextAreaElement
  >('[data-i18n-placeholder]');
  for (const el of placeholderEls) {
    const key = el.dataset.i18nPlaceholder;
    if (!key) continue;
    const val = lookupPath(dict, key);
    if (val !== null) el.placeholder = val;
  }

  const ariaEls = document.querySelectorAll<HTMLElement>('[data-i18n-aria]');
  for (const el of ariaEls) {
    const key = el.dataset.i18nAria;
    if (!key) continue;
    const val = lookupPath(dict, key);
    if (val !== null) el.setAttribute('aria-label', val);
  }

  const roleEls = document.querySelectorAll<HTMLElement>('[data-role-id][data-role-en]');
  for (const el of roleEls) {
    const val = lang === 'en' ? el.dataset.roleEn : el.dataset.roleId;
    if (val) el.textContent = val;
  }

  const lockToggle = document.getElementById('lang-toggle-lock');
  const wsToggle = document.getElementById('lang-toggle-workspace');
  const label = lang === 'id' ? 'ID | EN' : 'EN | ID';
  if (lockToggle) lockToggle.textContent = label;
  if (wsToggle) wsToggle.textContent = label;
}

export function setLang(next: VaultLang): void {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }
  applyStaticTranslations(next);
  for (const cb of listeners) {
    cb(next);
  }
}

export function toggleLang(): VaultLang {
  const next: VaultLang = getLang() === 'id' ? 'en' : 'id';
  setLang(next);
  return next;
}

export function onLangChange(cb: (lang: VaultLang) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
