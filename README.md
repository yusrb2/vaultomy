# Vaultomy

Brankas kata sandi, PIN, kode pemulihan 2FA, dan catatan rahasia yang sepenuhnya hidup di perangkatmu. Tanpa akun, tanpa langganan cloud bulanan, dan tanpa server yang diam-diam menanyakan apakah kamu "yakin tidak mau sinkronisasi ke awan?".

Dirancang untuk Web PWA *offline-first* ([`vaultomy.pages.dev`](https://vaultomy.pages.dev)) dan Android APK (`com.vaultomy.app`) sebagai bagian dari ekosistem aplikasi lokal **`yusrb2`**.

---

## Ringkasan Fitur

- **Kunci Lokal Murni (Zero Server):** Enkripsi **PBKDF2-SHA256 (310.000 iterasi)** + **AES-GCM-256** berjalan langsung lewat *Web Crypto API* bawaan browser/WebView. Sandi utama dan kunci enkripsi tidak pernah ditulis ke `localStorage`, *IndexedDB*, atau dikirim ke mana pun—hanya disimpan di memori selama brankas terbuka.
- **Tampilan Kertas Arsip Bersih (`#F8F5EE` & `#1D4ED8`):** Latar kertas hangat solid tanpa tekstur bintik atau *noise*, aksen biru stempel arsip, mode gelap solid (`#161412`), ikonografi lokal **Lucide**, serta tipografi lokal **Onest** dan **JetBrains Mono** agar tetap terbaca tajam di mode pesawat.
- **Mulai Dari Brankas Kosong:** Saat dibuka pertama kali, Vaultomy meminta kamu menetapkan Sandi Utama lalu menyambut dengan brankas kosong (`0` entri contoh), tombol **"+ Simpan Rahasia Pertama"**, dan panduan langkah demi langkah.
- **Dwibahasa Seketika (`ID | EN`):** Sakelar bahasa langsung di *Lock Screen* dan *Workspace* tanpa perlu muat ulang halaman, tersimpan di `vaultomy_lang`.
- **Panduan Interaktif (*Spotlight Walkthrough*):** Panduan 4 langkah langsung di atas antarmuka nyata (Sandi Utama -> Simpan Rahasia Pertama -> Blok Sensor Tinta `██████` & Intip 10 detik -> Kunci Otomatis & Ekosistem `yusrb2`).
- **Sensor Tinta & Clipboard Berumur Pendek:** Nilai rahasia tertutup blok sensor `██████` secara baku, bisa diintip selama **10 detik** sebelum otomatis tertutup lagi, dan salinan *clipboard* otomatis dibersihkan setelah **20 detik** (didukung `@capacitor/clipboard` + getar ringan `@capacitor/haptics`).
- **Kunci Otomatis:** Terkunci kembali setelah **3 menit** tanpa aktivitas, saat tab disembunyikan, atau saat aplikasi Android masuk *background* (`@capacitor/app`).
- **Terhubung ke Ekosistem `yusrb2` (`yusrb2-bridge-v1`):**
  - Mendukung pertukaran payload terkompresi (`lz-string`) melalui `#bridge=` dan `?bridge=` serta *deep link* `vaultomy://`.
  - Terhubung dengan **`yusrb2-os`**, **`walletomy`**, **`poordrops`**, **`lobotomi`**, dan **`cornell-notes`** (hanya menyinkronkan metadata publik non-rahasia seperti status brankas, jumlah entri, dan favorit ke `yusrb2-os`—**nol kebocoran plaintext**).
  - Ekspor/impor berkas cadangan `.vaultomy` terenkripsi maupun transfer terenkripsi via **PoorDrops**.
- **Android Native & Keamanan Cadangan:**
  - `android:allowBackup="false"` pada [`AndroidManifest.xml`](android/app/src/main/AndroidManifest.xml) agar *auto-backup* Android tidak menyalin isi brankas keluar perangkat.
  - Warna *StatusBar* natif menyesuaikan tema terang (`#F8F5EE`) dan gelap (`#161412`), lengkap dengan *Workbox Cache-First PWA*.

---

## Stack Teknologi

- **Web:** Astro (`output: 'static'`), TypeScript (`strict: true`), Tailwind CSS, Vite PWA (`@vite-pwa/astro`)
- **Animasi & Kompresi:** GSAP (`gsap`), `lz-string`
- **Ikon & Font Lokal:** `lucide-astro`, `lucide`, `@fontsource/onest`, `@fontsource/jetbrains-mono`
- **Android Native (Capacitor 7):** `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/app`, `@capacitor/clipboard`, `@capacitor/filesystem`, `@capacitor/haptics`, `@capacitor/share`, `@capacitor/status-bar`

---

## Pengembangan Lokal

```bash
npm install
npm run dev
```

Untuk memeriksa *typecheck* dan membangun aset statis PWA:

```bash
npm run build
npx tsc --noEmit
```

Sinkronisasi ke proyek Android Capacitor setelah build:

```bash
npx cap sync android
```

---

## Rilis Android APK Otomatis (GitHub Actions)

Workflow [`.github/workflows/build-apk.yml`](.github/workflows/build-apk.yml) membangun `dist/`, menyinkronkan Capacitor Android, dan mengompilasi `.apk` secara otomatis setiap kali ada *push* ke `main` atau tag `v*`:

- Jika *secrets* keystore (`KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`) tersedia, CI menghasilkan **Release APK** yang sudah ditandatangani.
- Jika belum disetel, CI otomatis fallback membangun **Debug APK** dan mengunggahnya sebagai *workflow artifact* (serta menempelkannya ke *GitHub Release* pada tag `v*`).
