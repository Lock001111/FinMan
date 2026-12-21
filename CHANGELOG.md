# Changelog FinTrack

Catatan ringkas perubahan dan penambahan fitur pada setiap versi FinTrack. Workflow rilis GitHub membaca bagian versi yang sesuai dari berkas ini secara otomatis.

## v1.5.13 — Pengaturan Analisa, Mode Fokus Tren, Sinkronisasi Harian & Log Perubahan
- Menambahkan panel **Pengaturan Analisa** (default tertutup) yang menyatukan pencarian teks, filter transaksi (jenis, sumber dana, kategori, subkategori, kelas), dan Pengecualian Analisa — konsisten hingga perbandingan MoM/YoY, breakdown, tag, kalender, serta rincian tanggal/bulan.
- Menambahkan **mode fokus legend** (*solo / multi-pilih* dan reset otomatis saat semua tercoret) pada seluruh grafik tren termasuk Tren Tahunan di Dashboard.
- Menambahkan **sinkronisasi wajib pertama hari ini** dengan retry 5× jeda 5 detik, sinkronisasi senyap di latar belakang saat *idle* di System Tray, serta penundaan notifikasi hingga data mutakhir.
- Menambahkan **Log Perubahan Aplikasi** di Pengaturan & pop-up Update dengan penyaring catatan rilis agar perbedaan tiap versi tampil jelas.
- Memperbaiki pop-up **System Tray** yang sempat tertahan menampilkan logo saja setelah sinkronisasi latar belakang.

## v1.5.12 — Penyempurnaan System Tray Windows & Pop-Up Pembaruan
- Memperbaiki ukuran pop-up **Catat Transaksi** dari System Tray agar tampil utuh tanpa terpotong scroll.
- Menambahkan splash logo FinTrack saat berpindah antar pop-up System Tray agar transisi lebih halus.
- Menyelaraskan privasi nominal **Lihat Saldo** dan **Lihat Tagihan** di System Tray langsung dengan pengaturan aplikasi utama.
- Memindahkan notifikasi in-app ke bawah menu bar pojok kanan atas dan merapikan tampilan catatan rilis GitHub.

## v1.5.11 — Perbaikan Tata Letak Desktop & Stabilitas OAuth
- Mengembalikan title bar native Windows dengan sinkronisasi warna tema terang/gelap lewat DWM.
- Menggunakan alamat tetap `http://localhost:14200` agar sesi login Google Drive pada aplikasi Windows lebih stabil.

## v1.5.10 — Aplikasi Windows Desktop (Tauri v2) & Auto-Updater
- Menambahkan dukungan penuh Windows Desktop dengan **System Tray**, **Autostart**, *Minimize to Tray*, dan notifikasi **Windows Toast**.
- Menambahkan pembaruan 1-klik dari GitHub Releases dengan fallback unduhan Schannel (`curl.exe`) serta dukungan elevasi UAC otomatis.

## v1.5.8 — Integrasi Android Native, Widget & Notifikasi Lokal
- Menambahkan login Google native (Play Services), notifikasi lokal terjadwal real-time, widget layar utama, dan pemeriksa pembaruan APK otomatis.
