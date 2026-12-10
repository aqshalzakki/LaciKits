# Urutan pengerjaan LaciKit

[Produk](PRD.md) · [Desain](DESIGN_SYSTEM.md) · [Arsitektur](ARCHITECTURE.md) · [Katalog](TOOLS_CATALOG.md)

Tahap aktif adalah uji rilis. Katalog memuat 24 alat dalam dua bahasa. Build statis menghasilkan 67 halaman termasuk beranda umum.

| Tahap | Lingkup | Syarat selesai |
|---|---|---|
| 1. Fondasi | SvelteKit statis, tema, dua bahasa, registri, navigasi, pencarian, favorit dan riwayat | Build dapat dibuka langsung pada kedua bahasa. Navigasi keyboard, drawer dan penyimpanan sementara berfungsi. |
| 2. Empat alat percontohan | Hitung Kata, Format JSON, Kompres Gambar, Gabung PDF. Sertakan pemilihan file dari beranda. | Verifikasi teks langsung, kesalahan input, worker, unduhan, pembatalan dan urutan beberapa file. Ukur transfer awal dan memori di ponsel. |
| 3. Lengkapi katalog | Tambah enam alat Teks dan Developer, enam alat Gambar dan PDF, serta delapan alat Desain dan Utilitas. | Semua 24 contoh uji katalog lulus. Tidak ada kartu untuk alat yang belum siap. |
| 4. Uji rilis | Periksa aksesibilitas, privasi, bahasa, performa dan SEO pada build produksi. | Uji 48 rute alat dan 12 kategori, dua tema, Chrome, Firefox, Safari, Android dan iOS. Catat masalah sebelum rilis. |
| 5. Publikasi | Verifikasi penggunaan paket Vercel, deploy pratinjau saat disetujui, uji tautan langsung lalu rilis. | Periksa URL produksi, header keamanan, ukuran aset, 404 dan kemampuan kembali ke versi sebelumnya. |

## Keputusan yang perlu data uji

- Bandingkan ukuran modul dan penggunaan memori sebelum memilih mesin PDF dan editor kode. Uji dokumen besar, perangkat terbatas, dan kegagalan unduhan modul.
- Ukur beranda pada cache kosong. Periksa bahwa membuka Hitung Kata tidak mengunduh mesin PDF atau encoder gambar.
- Sesudah MVP, prioritaskan offline penuh dan penerusan hasil berdasarkan kebutuhan pengguna. Evaluasi OCR dan video terpisah karena ukuran dependensi.
