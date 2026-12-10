# Progres LaciKit

Diperbarui saat pekerjaan dimulai, setiap satu bagian selesai, dan setelah deploy. Buka dengan Markdown Preview (`Ctrl+Shift+V`).

**Terakhir diperbarui:** 10 Desember 2026
**Alat:** 543 · **Cakupan JellyKit:** 541 / 548 (7 belum dibuat, lihat di bawah)

## 🔄 Sedang dikerjakan (CURRENT_WORK)

Tidak ada. Paket peningkatan di bawah sudah live di https://lacikit.vercel.app.

- [x] Tombol "Versi baru tersedia, muat ulang"
- [x] Kunci PDF dan Buka Kunci PDF (AES-256)
- [x] Hapus latar belakang dengan AI di perangkat
- [x] Simpan dan buka proyek (`.lacikit`) di Editor Foto dan Studio Desain
- [x] Studio Desain: warna latar, 3 template baru, snapping saat ubah ukuran
- [x] Konversi massal dan proses PDF jalan di latar
- [x] Potensi drift di Tes Gamepad
- [x] CI GitHub Actions
- [x] Tes penuh Chrome: 519/519 lulus
- [x] Tes penuh Firefox dan WebKit: 519/519 lulus (WebKit melewati 29 alat audio/video karena build tesnya tanpa Web Audio)
- [x] Deploy ke production dan cek ulang di situs live
- [x] Perbaikan setelah review: warna kanvas ikut Reset/Urungkan dan tidak bisa menimpa foto; tab lama tetap jalan setelah versi baru aktif (sudah dideploy)

## ⏳ Perlu kamu

- Coba Editor Foto, hapus latar AI (foto asli), dan Tes Gamepad (controller asli) di perangkatmu.
- Commit dan push ke GitHub (termasuk static/models/silueta.onnx), lalu cek tab Actions.
- Studio Desain multi-halaman belum dibuat.

## ⏸️ Belum dibuat dan alasannya

| Alat | Alasan |
|---|---|
| Ganti sandi PDF, Batasi izin PDF (2) | Belum diminta; ganti sandi sudah bisa lewat Buka Kunci lalu Kunci. |
| HTTP client | Mengirim request ke server lain, bertentangan dengan aturan "tanpa unggahan" dan CSP situs ini. |
| JavaScript playground | CSP situs memblokir eksekusi skrip. |
| Editor LaTeX | Butuh mesin TeX besar (puluhan MB). |
| Editor PDF lengkap, PDF Studio (2) | Editor penuh butuh library besar; alat PDF terpisah sudah mencakup sebagian besar kegunaannya. |

## ✅ Selesai sebelumnya

- [x] Tes Keyboard, Tes Controller, Tes Mouse
- [x] Timer: stopwatch, timer, pomodoro, hitung mundur
- [x] Pemindai QR, foto webcam, perekam webcam/layar/suara
- [x] Audio dan video
- [x] PDF (±40 alat) dan dokumen bisnis (9 alat)
- [x] Gambar, File, Desain, Data, Teks, Developer, Web, Jaringan, Kripto, Kalkulator
- [x] Editor Foto gaya Canva, tombol reset, urutan alat berdasarkan kegunaan, PWA offline, alur berantai
