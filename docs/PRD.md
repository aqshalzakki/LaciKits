# LaciKit · Rencana produk

Draf MVP · 9 Desember 2026

LaciKit membantu orang mengolah file dan teks langsung di browser tanpa akun. Pengguna bisa memilih alat, memeriksa hasil, lalu mengunduh atau menyalinnya. Isi pekerjaan tetap di perangkat.

[Desain](DESIGN_SYSTEM.md) · [Arsitektur](ARCHITECTURE.md) · [24 alat](TOOLS_CATALOG.md) · [Roadmap](ROADMAP.md)

## Tugas utama

| Situasi | Hasil yang diharapkan |
|---|---|
| Pengguna ponsel perlu memperkecil foto untuk formulir | Ia melihat ukuran hasil dan menyimpan salinan sambil mempertahankan foto asli. |
| Staf administrasi menerima beberapa PDF | Ia mengatur urutan, memeriksa jumlah halaman, lalu menyimpan satu PDF. |
| Developer menerima JSON yang sulit dibaca | Ia melihat lokasi kesalahan atau menyalin hasil yang sudah rapi. |

## Alur produk

1. **Temukan alat.** Beranda menampilkan pencarian, area file, favorit bila tersedia, dan katalog. Cocokkan nama dan alias Indonesia serta Inggris. Prioritaskan kecocokan persis, awalan, lalu kata lain. Jika kosong, tawarkan hapus filter.
2. **Mulai dari file.** Pilih, seret, atau tempel file. Tampilkan nama, jumlah, ukuran dan tindakan yang sesuai. Untuk dua PDF, sarankan Gabung PDF. Jika campuran tidak didukung, sebutkan file bermasalah dan izinkan pemilihan ulang.
3. **Kerjakan.** Bawa input ke alat yang dipilih. Tampilkan progres dan Batal untuk proses panjang. Pertahankan input jika pengguna masih bisa memperbaiki kesalahan.
4. **Periksa dan simpan.** Tampilkan hasil, ukuran bila relevan, serta salin atau unduh dengan nama baru. Peringatkan sebelum navigasi yang membuang pekerjaan.
5. **Kembali.** Sinkronkan bintang di katalog, alat, dan Favorit. Usulan awal riwayat memuat 20 ID alat unik, terbaru di atas. Sediakan hapus riwayat di Pengaturan.

## Cakupan

- Enam kategori dan 24 alat sesuai [katalog MVP](TOOLS_CATALOG.md). [Inventaris 548 rute](../catalog.json) mendokumentasikan situs referensi.
- Bahasa Indonesia dan Inggris. Hormati bahasa pada URL. Di beranda umum gunakan pilihan tersimpan, bahasa browser yang didukung, lalu Indonesia. Ganti bahasa mempertahankan alat aktif.
- Tema awal mengikuti perangkat. Simpan pilihan terang, gelap, atau sistem. Desktop mendukung grid dan daftar.
- Simpan hanya preferensi serta ID favorit dan riwayat. File, nama file, teks, kata sandi dan hasil hanya berada di memori selama pengerjaan.
- Koneksi mungkin diperlukan untuk memuat modul. Offline penuh, OCR, video dan penerusan hasil antaralat masuk tahap lanjutan.

## Kriteria penerimaan

| Area | Uji |
|---|---|
| Pencarian | Ketik “merge” di UI Indonesia dan buka Gabung PDF dengan keyboard. Escape mengembalikan fokus ke pemicu. |
| Privasi | Gunakan penanda unik di file dan teks. Pastikan nama dan isi tidak masuk permintaan jaringan, URL, log aplikasi atau penyimpanan setelah reload. |
| Ketahanan | Blokir penyimpanan browser. Alat tetap bekerja dan pengguna tahu preferensi bersifat sementara. |
| Lokalisasi | Buka dan muat ulang setiap URL alat dalam kedua bahasa. Periksa judul, petunjuk, validasi, dan tindakan. |
| Aksesibilitas | Selesaikan alur utama dengan keyboard dan layar sentuh. Periksa fokus, pembaca layar, zoom dan kedua tema. |
| Performa | Target awal transfer beranda maksimal 500 KB terkompresi saat cache kosong, termasuk font dan ilustrasi. Ukur pada build produksi. |
