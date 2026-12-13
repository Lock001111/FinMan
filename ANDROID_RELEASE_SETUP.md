# Panduan Setup Manual Google Cloud & GitHub Releases untuk FinTrack Android (v1.5.0)

Dokumen ini merangkum langkah-langkah manual yang perlu dilakukan **sekali saja** agar:
1. Login Google & Sinkronisasi Google Drive (`drive.appdata`) + Lupa PIN bekerja mulus di APK Android Native.
2. GitHub Actions otomatis menghasilkan APK versi terbaru di halaman **GitHub Releases** dan mendukung **update langsung menimpa versi lama tanpa uninstall**.

---

## Bagian 1: Setup Keystore & SHA-1 Android (Tanpa Install JDK / Android Studio)

> **Kabar Baik**: Anda **tidak perlu menginstal Android Studio, Java, atau JDK** di komputer Anda sama sekali! GitHub Actions telah kami sediakan untuk membuat Keystore dan mengekstrak SHA-1 secara otomatis di cloud dalam 15 detik.

### Cara 1 (Paling Mudah — Cukup 1 Klik di GitHub):
1. Buka repositori GitHub Anda di browser (setelah kode dipush).
2. Klik tab **Actions** di bagian atas repositori.
3. Pada panel sebelah kiri, klik workflow bernama **`Generate Android Release Keystore & SHA-1`**.
4. Klik tombol **Run workflow** (sebelah kanan) -> klik **Run workflow** warna hijau.
5. Tunggu sekitar 10–15 detik hingga muncul tanda centang hijau.
6. Klik pada baris riwayat eksekusi tersebut:
   - Di layar ringkasan (*Job Summary*), Anda akan langsung melihat nilai **SHA-1 Fingerprint** (tinggal salin untuk Google Cloud Console di Bagian 2).
   - Di layar yang sama, Anda akan melihat nilai untuk **4 GitHub Secrets** (tinggal salin ke `Settings -> Secrets and variables -> Actions` di Bagian 3).
   - Di bagian bawah (*Artifacts*), Anda juga bisa mengunduh file cadangan `fintrack-release.jks` untuk disimpan di Google Drive Anda.

---

### Cara 2 (Opsional — Hanya jika Anda memiliki JDK di komputer lokal):
Jika di masa mendatang Anda memiliki komputer dengan JDK:
```bash
keytool -genkeypair -v -keystore fintrack-release.jks -alias fintrack -keyalg RSA -keysize 2048 -validity 10000
keytool -list -v -keystore fintrack-release.jks -alias fintrack
base64 -w 0 fintrack-release.jks
```

---

## Bagian 2: Langkah Manual di Google Cloud Console

Agar tombol **Login Akun Google**, **Cloud Sync Google Drive**, dan **Lupa PIN via Google** bekerja di APK Android Native (`com.fintrack.finance`):

1. Buka [Google Cloud Console](https://console.cloud.google.com/) dan pilih Project yang sama dengan Web FinTrack Anda (atau buat Project baru).
2. Aktifkan API: masuk ke **APIs & Services -> Library**, cari **Google Drive API**, lalu klik **Enable**.
3. Pastikan **Google Auth Platform / OAuth Consent Screen** sudah aktif:
   - Scope yang digunakan: `https://www.googleapis.com/auth/drive.appdata`, `email`, `profile`.
   - Jika status aplikasi masih **Testing**, tambahkan email Google Anda ke bagian **Test Users** (atau ajukan **Publish App** agar semua akun Gmail bisa login).
4. Buat **OAuth Client ID bertipe Android** (penting: **Android**, bukan Web application):
   - Masuk ke **APIs & Services -> Credentials -> + Create Credentials -> OAuth client ID**.
   - **Application type**: pilih **Android**.
   - **Name**: misal `FinTrack Android Release`.
   - **Package name**: masukkan persis **`com.fintrack.finance`**.
   - **SHA-1 certificate fingerprint**: tempel nilai **SHA-1** dari keystore `fintrack-release.jks` (jika Anda juga ingin mengetes build debug lokal dari Android Studio, buat 1 OAuth Client Android tambahan untuk SHA-1 `debug.keystore`).
   - Klik **Create**.
   - *Catatan*: Android Native Play Services otomatis mengenali OAuth Client ID Android melalui Package Name + SHA-1, sehingga di halaman Pengaturan APK Android Anda tidak perlu mengetik Client ID secara manual.

---

## Bagian 3: Langkah Manual di GitHub (Secrets & Release APK)

1. Push seluruh kode proyek FinTrack ke repositori GitHub Anda (branch `main` atau `master`).
2. Aktifkan izin pembuatan Release oleh GitHub Actions:
   - Buka repositori GitHub -> **Settings -> Actions -> General**.
   - Pada bagian **Workflow permissions**, pilih **Read and write permissions**, lalu klik **Save**.
3. Tambahkan **4 Repository Secrets** untuk penandatanganan APK rilis:
   - Buka **Settings -> Secrets and variables -> Actions -> New repository secret**, lalu tambahkan:
     - `ANDROID_KEYSTORE_BASE64`: hasil string Base64 dari `fintrack-release.jks`
     - `ANDROID_KEYSTORE_PASSWORD`: password keystore Anda
     - `ANDROID_KEY_ALIAS`: alias kunci (misal `fintrack`)
     - `ANDROID_KEY_PASSWORD`: password alias kunci
4. Jalankan Build & Release:
   - Setiap push ke `main`/`master` yang mengubah kode aplikasi (`js/`, `android/`, `index.html`, dll.) atau saat Anda klik **Actions -> Build & Release FinTrack Android APK -> Run workflow**, GitHub Actions akan otomatis:
     1. Menaikkan versi aplikasi secara otomatis (rilis perdana dimulai dari `v1.5.0` / `versionCode 10500`).
     2. Membangun & menandatangani APK rilis bernama `FinTrack-vX.Y.Z.apk`.
     3. Mempublikasikan berkas APK ke halaman **Releases** repositori GitHub Anda.
5. Di dalam aplikasi FinTrack Android, buka **Pengaturan -> Aplikasi Android Native, Widget & Pembaruan APK**, isi repositori dengan format `owner/nama-repo` untuk mengecek & mengunduh APK pembaruan terbaru langsung tanpa uninstall versi lama.
