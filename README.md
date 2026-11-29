# Vaultomy

Brankas kata sandi, PIN, kode pemulihan 2FA, dan catatan rahasia yang berjalan 100% di perangkat Anda (`vaultomy.pages.dev` & Android `com.vaultomy.app`).

Tidak ada akun. Tidak ada server cloud yang menyimpan salinan data Anda. Tidak ada telemetri, dan tidak ada surel permintaan maaf tahunan berisi kalimat *"kami sangat menghargai privasi Anda"* setelah basis data mereka bocor.

---

## Arsitektur Kriptografi

Seluruh operasi kriptografi memakai **Native Web Crypto API** bawaan browser/Android WebView tanpa library enkripsi pihak ketiga:

- **Key Derivation:** `PBKDF2` dengan `SHA-256`, `310.000` iterasi, dan `16-byte` random salt per brankas.
- **Cipher:** `AES-GCM 256-bit` dengan `12-byte` random IV baru setiap kali brankas disimpan.
- **Memori Sesi:** `CryptoKey` berstatus non-extractable (`extractable: false`) dan hanya hidup di RAM sesi aktif. Buffer passphrase di-zero-out setelah derivasi kunci; menutup tab, pindah ke aplikasi lain, memindahkan aplikasi Android ke background, atau diam selama 3 menit langsung menghancurkan kunci dari memori.
- **Perlindungan Layar & Clipboard:** Nilai rahasia tertutup blok strip tinta (`Intip` membuka tampilan selama 10 detik), sedangkan penyalinan memicu penghapusan clipboard otomatis dalam 20 detik.

---

## Identitas Visual & Ergonomi Android

- **Palet Arsip Hangat:** Latar kertas arsip `#F8F5EE`, permukaan manila `#EFECE2`, tinta espresso `#1C1917`, aksen identitas **Cobalt Blueprint** `#1D4ED8`, serta **Marigold Mustard** `#D97706` untuk entri favorit, badge sumber `via Walletomy`, dan indikator entropi menengah.
- **Ergonomi Satu Tangan:** Tombol aksi minimum `48x48px`, **Floating Action Button** `+ Simpan Rahasia` di sudut kanan bawah (`env(safe-area-inset-bottom)`), **Bottom Sheet Modal** untuk form entri/generator/cadangan, serta `@capacitor/status-bar` agar status bar Android menyatu dengan latar `#F8F5EE`.

---

## Ekosistem `yusrb2-bridge-v1`

Vaultomy terhubung dengan modul lokal `yusrb2` lain tanpa pernah membocorkan plaintext ke `localStorage`:

| Modul | Peran Integrasi |
| :--- | :--- |
| **yusrb2-os** | Menerima metadata publik non-sensitif (`yusrb2_vaultomy_meta`: status kunci, jumlah entri, waktu cadangan terakhir) dan menyediakan navigasi kembali satu ketukan. |
| **Walletomy** | Menerima kiriman PIN kartu/rekening via `?bridge=<lz_payload>&source=walletomy` (atau `vaultomy://`) dan menyediakan pintasan **Buka Walletomy** tanpa membawa PIN. |
| **PoorDrops** | Mengekspor paket ciphertext `.vaultomy` terenkripsi (AES-GCM-256) langsung ke `poordrops` untuk transfer antar-perangkat via jaringan lokal. |
| **Cornell Notes & Lobotomi** | Mengkarantina teks sensitif yang tidak sengaja ditulis di catatan atau pembersih pikiran menjadi **Catatan Rahasia Terenkripsi**. |
| **Calctopsy** | Dapat diakses dari Ecosystem Switcher; berpindah modul otomatis mengunci Vaultomy seketika. |

---

## Pengembangan Lokal

Prasyarat: **Node.js 22+**, dan **Java 21 + Android SDK** jika ingin mengompilasi `.apk` secara lokal.

```bash
# 1. Pasang dependensi
npm install

# 2. Jalankan server pengembangan Astro
npm run dev

# 3. Verifikasi tipe TypeScript & build statis PWA offline-first
npm run check
npm run build
```

---

## Build Android APK (Capacitor)

```bash
# Bangun aset web statis & sinkronkan ke proyek Android
npm run build
npx cap sync android

# Kompilasi Debug APK via Gradle
cd android && ./gradlew assembleDebug
```

Plugin natif Android yang terpasang: `@capacitor/app`, `@capacitor/clipboard`, `@capacitor/filesystem`, `@capacitor/haptics`, `@capacitor/share`, dan `@capacitor/status-bar`.

Konfigurasi keamanan native di `android/app/src/main/AndroidManifest.xml`:
- `android:allowBackup="false"` mencegah pencadangan otomatis OS atas data lokal aplikasi.
- Custom URL scheme `vaultomy://` terdaftar pada `.MainActivity` untuk deep-link dari aplikasi ekosistem di Android.

---

## Build Otomatis GitHub Actions (`.github/workflows/build-apk.yml`)

Setiap push ke `main` atau tag `v*` otomatis membangun APK Android:

- Jika secret GitHub belum diisi, workflow akan menghasilkan **Debug APK** sebagai artifact.
- Untuk menghasilkan **Signed Release APK** dan merilis otomatis pada tag `v*`, isi 4 repository secrets berikut:
  - `KEYSTORE_BASE64`: file `.keystore` / `.jks` yang di-encode Base64
  - `KEYSTORE_PASSWORD`: password keystore
  - `KEY_ALIAS`: alias kunci penandatangan
  - `KEY_PASSWORD`: password key alias

---

## Lisensi

[GNU General Public License v3.0](LICENSE)
