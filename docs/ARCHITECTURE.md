# LaciKit · Arsitektur modular

[Produk](PRD.md) · [Katalog](TOOLS_CATALOG.md) · [Roadmap](ROADMAP.md)

## Keputusan teknis yang diusulkan

| Bagian | Pilihan dan alasan |
|---|---|
| Build | pnpm, SvelteKit, Svelte 5, TypeScript dan adapter-static. Prerender halaman agar tautan alat bisa dibuka langsung dari hosting statis. |
| UI | Tailwind CSS, komponen shadcn-svelte seperlunya, Lucide. Gunakan Svelte Runes untuk status satu sesi. |
| Bahasa | Paraglide JS untuk pesan bertipe. Bangun versi Indonesia dan Inggris dari daftar rute yang sama. |
| Data lokal | IndexedDB melalui Dexie untuk favorit dan riwayat. Preferensi ringan di localStorage. Cadangan di memori saat penyimpanan diblokir. |
| Pemrosesan | API browser untuk operasi ringan. Muat worker atau pustaka berat hanya ketika alat membutuhkannya. |
| Hosting | Vercel Hobby selama penggunaan personal atau nonkomersial memenuhi ketentuan. Periksa ulang sebelum monetisasi. |

## Rute statis

- Akar `/` menyediakan beranda Indonesia yang tetap terbaca dan memilih bahasa di browser saat kunjungan umum. Gunakan penggantian riwayat untuk menghindari putaran tombol Kembali.
- Rute eksplisit `/{lang}/`, `/{lang}/category/{category}/`, `/{lang}/tools/{slug}/`. Gunakan slug yang sama dalam kedua bahasa. Contoh `/id/tools/json-formatter/` dan `/en/tools/json-formatter/`.
- Hasilkan daftar rute dari registri saat build. Periksa 48 halaman alat dan 12 halaman kategori, termasuk akses langsung dan reload. Sediakan judul, deskripsi, canonical, hreflang, sitemap, dan halaman 404. Favorit, riwayat serta pengaturan bersifat lokal dan tidak perlu diindeks.
- Pertahankan rendering HTML saat build. Akses DOM, clipboard, IndexedDB dan worker sesudah halaman aktif di browser. Hanya terbitkan folder hasil build. Folder riset, mockup dan catatan lokal berada di luar aset publik.

## Batas modul

| Lokasi rencana | Tanggung jawab |
|---|---|
| `src/routes/` | Halaman umum, kategori, alat, preferensi, dan metadata SEO. |
| `src/lib/catalog/` | Registri ringan untuk navigasi, alias pencarian, jenis file dan pemetaan pemuat komponen. |
| `src/lib/tools/<slug>/` | UI dan operasi khusus alat. Tambahkan worker hanya bila diperlukan. |
| `src/lib/ui/` | Shell, dialog pencarian, input file, status, perbandingan dan unduhan yang dipakai bersama. |
| `src/lib/storage/` | Preferensi, versi skema, favorit dan riwayat. |
| `messages/` | Pesan Indonesia dan Inggris dengan kunci yang sama. |

Setiap alat mempunyai slug unik, kategori, kunci nama dan deskripsi, alias, ikon, jenis input, jumlah file, format hasil dan pemuat dinamis. Gunakan slug sebagai ID stabil. Perubahan slug memerlukan pemetaan ID lama dan pengalihan tautan. Registri harus bisa dibaca tanpa mengimpor editor atau mesin PDF.

## Alur file dan kegagalan

1. Cocokkan MIME, ekstensi, jumlah file dan pemeriksaan isi sesuai format. Validasi ulang ketika alat membaca file. Filter pemilih file hanya membantu pemilihan.
2. Simpan objek File dalam memori sesi untuk navigasi internal. Ambil sekali saat alat dibuka. Jika halaman dimuat ulang, tawarkan pilih ulang. Perubahan bahasa yang memerlukan reload harus memperingatkan pengguna saat masih ada pekerjaan.
3. Beri setiap proses ID. Saat input berubah, batalkan tugas lama dan abaikan hasil terlambat. Lepas worker dan URL pratinjau ketika selesai digunakan. Nonaktifkan unduh sampai hasil sesuai input terbaru.
4. Pisahkan kegagalan memuat modul, file rusak, tipe tak didukung, dan kehabisan memori. Tawarkan muat ulang modul atau file lebih kecil sesuai penyebab. Uji batas praktis per jenis alat di ponsel sebelum menetapkan angka.
5. Untuk penyimpanan gunakan transaksi ketika memperbarui riwayat dan memangkas entri lama. Jika gagal, pertahankan fungsi utama dalam memori dan tampilkan pemberitahuan.

## Privasi dan kinerja

Sajikan font, worker, ikon, dan dependensi dari origin sendiri. Batasi koneksi melalui CSP yang diuji pada build produksi. Tampilkan masukan pengguna sebagai teks inert. Hindari analitik pihak ketiga pada MVP. Clipboard dibaca hanya dari tindakan pengguna. Jangan menyimpan konten input di cache aplikasi, parameter URL atau pelaporan error.

Pada pengujian JellyKit, pemrosesan file pertama memicu unduhan modul. Uji LaciKit dalam tiga kondisi terpisah, yaitu cache kosong, modul sudah tersedia, serta koneksi putus saat modul dimuat. PWA penuh memerlukan kebijakan cache versi, pembaruan dan penghapusan tersendiri.

## Sumber

[Static generation SvelteKit](https://svelte.dev/docs/kit/adapter-static) · [Paraglide untuk SvelteKit](https://paraglidejs.com/en/sveltekit) · [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Ketentuan Vercel](https://vercel.com/legal/terms)
