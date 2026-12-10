# Progres LaciKit

Diperbarui setiap kali satu batch selesai. Buka dengan Markdown Preview (`Ctrl+Shift+V`).

**Terakhir diperbarui:** selesai. Chrome, Firefox, dan WebKit masing-masing 516/516 lulus
**Cakupan alat JellyKit:** 539 / 548 selesai · 9 sengaja belum dibuat (lihat di bawah)

## 🔄 Sedang dikerjakan

Tidak ada. Semua yang bisa dibuat sudah selesai.

- [x] Uji penuh Chrome, Firefox, WebKit: 516/516 lulus (WebKit melewati 29 alat audio/video karena build Playwright-nya tidak punya Web Audio)
- [x] Uji tampilan layar HP 320px dan 390px: tidak ada overflow horizontal

## ⏸️ Belum dibuat dan alasannya

| Alat | Alasan |
|---|---|
| Proteksi PDF, Buka kunci PDF, Ganti sandi PDF, Batasi izin PDF (4) | Library PDF yang dipakai tidak bisa mengenkripsi. Menulis enkripsi PDF sendiri berisiko membuat file rusak atau tidak aman. |
| HTTP client | Mengirim request ke server lain, bertentangan dengan aturan "tanpa unggahan" dan CSP situs ini. |
| JavaScript playground | CSP situs memblokir eksekusi skrip. |
| Editor LaTeX | Butuh mesin TeX besar (puluhan MB). |
| Editor PDF lengkap, PDF Studio (2) | Editor penuh butuh library besar; alat PDF terpisah sudah mencakup sebagian besar kegunaannya. |

## ✅ Selesai

- [x] Tes Keyboard (Full/TKL/60%), Tes Controller (stik, drift, getar, polling), Tes Mouse
- [x] Timer: stopwatch, timer, pomodoro, hitung mundur
- [x] Pemindai QR (kamera dan gambar), foto webcam, perekam webcam/layar/suara
- [x] Audio (21 alat) dan video (6 alat + 8 alat edit video real-time)
- [x] PDF (±40 alat): nomor halaman, header/footer, Bates, crop, margin, n-up, booklet, interleave, redact, compare, inspector, ke gambar/teks, teks/Markdown/HTML/DOCX/PPTX ke PDF
- [x] Dokumen bisnis (9 alat): faktur, kuitansi, penawaran, tagihan, proforma, nota kredit, PO, surat jalan, laporan biaya
- [x] Font inspector, hapus latar belakang polos
- [x] Gambar (80 alat), File (14 alat), Desain (26), Data (17), Teks, Developer, Web, Jaringan, Kripto, Kalkulator
- [x] Perbaikan "Memproses…", lompatan layout, Editor Foto gaya Canva, QR dengan logo
