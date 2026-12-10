# LaciKit · Sistem desain

[Produk](PRD.md) · [Panduan visual dan maskot](../design/panduan-visual.png)

Maskot menyambut pengguna dan menjelaskan status. Saat alat terbuka, berikan ruang utama untuk input, hasil dan tindakan. Angka berikut merupakan usulan desain untuk diuji pada implementasi.

## Acuan layar

| Layar | Keputusan |
|---|---|
| [Desktop](../design/beranda-desktop.png) | Kategori di sidebar. Sembunyikan bagian Favorit bila kosong. |
| [Mobile](../design/beranda-mobile.png) | Drawer, satu kolom, pemilih kategori di samping judul. Tampilkan tiga favorit dan akses ke sisanya. |
| [Gambar](../design/kategori-gambar.png) | Diagram membedakan ukuran file, dimensi, format, dan pemotongan. Hindari janji kualitas hasil. |
| [Kompres Gambar](../design/kompres-gambar.png) | Pratinjau dan pengaturan berdampingan. Di ponsel, pengaturan di bawah pratinjau. Laporkan juga bila hasil membesar. |
| [Format JSON gelap](../design/format-json-gelap.png) | Editor dua panel. Di ponsel gunakan tab Input dan Hasil dengan posisi gulir masing-masing. |

## Warna

| Peran | Terang | Gelap |
|---|---|---|
| Latar | #FFFFFF | #101521 |
| Permukaan sekunder | #F4F6FC | #1C2535 |
| Teks utama | #15162E | #F5F7FF |
| Teks sekunder | #475569 | #CBD5E1 |
| Tombol utama dengan teks putih | #174BD6 | #2355D4 |
| Pemisah dekoratif | #DFE5EE | #354156 |
| Fokus | #174BD6 | #93C5FD |

Kuning #FFD84D untuk maskot. Gambar memakai mint, PDF koral, Developer lavender, Teks biru, Desain merah muda, Utilitas kuning. Selalu sertakan label atau ikon pembeda.

## Tipografi dan tata letak

- DM Sans untuk antarmuka, JetBrains Mono untuk kode. Judul utama 32/40 px desktop dan 24/32 px mobile, bobot 700. Judul bagian 22/30 px, label 16/24 px bobot 600, isi 16/24 px, keterangan 14/20 px.
- Jarak 4, 8, 12, 16, 24, 32, 48 px. Ikon Lucide 20–24 px. Radius kontrol 10 px, panel 16 px. Garis halus antarbaris katalog.
- Mulai 1200 px gunakan sidebar 224 px, margin konten 32 px, tiga kolom. Pada 768–1199 px gunakan drawer, margin 24 px, dua kolom. Di bawah 768 px gunakan satu kolom dan margin 16 px.
- Periksa 320, 390, 768, 1024, 1440 px dengan kedua bahasa. Susun ulang toolbar yang panjang. Batasi gulir horizontal pada konten seperti editor.

## Komponen dan aksesibilitas

- Ctrl/Cmd + K membuka pencarian. Panah memindahkan pilihan, Enter membuka, Escape menutup. Hormati pintasan editor. Dialog menahan fokus saat aktif dan mengembalikannya ketika ditutup.
- Tautan alat dan tombol favorit terpisah. Bintang penuh menandakan favorit aktif dengan label “Hapus dari favorit”.
- Tombol pilih file selalu tersedia. Slider perbandingan mendukung tombol panah dan pilihan Asli atau Hasil.
- Maskot memiliki empat keadaan, yaitu Siap, Memproses, Selesai, Gagal. Sertai status dengan teks. Tampilkan persentase hanya ketika terukur. Umumkan hasil ke pembaca layar.
- Area sentuh minimal 44 × 44 px, jarak 8 px. Fokus 2 px dengan offset 2 px. Target kontras teks biasa 4,5:1, teks besar dan kontrol penting 3:1.

## Animasi dan transisi

Saat berpindah dari Beranda ke Kompres Gambar, pertahankan posisi sidebar dan pencarian. Tampilkan respons klik segera. Setelah tujuan siap, baurkan konten lama ke konten baru dalam satu transisi. Saat kembali, pulihkan posisi gulir katalog dan fokus pada alat asal jika masih tersedia.

| Interaksi | Gerak yang diusulkan | Durasi |
|---|---|---|
| Pindah halaman | Konten utama memudar bergantian dengan sedikit tumpang tindih. Konten baru naik 4 px. | 180 ms total |
| Tombol dan kartu | Saat ditekan, tombol mengecil ke 98%. Pada perangkat dengan hover, kartu terangkat 2 px. | 90 ms tekan, 150 ms lepas atau hover |
| Favorit | Bintang langsung berubah isi, membesar ke 112% lalu kembali sekali. Pertahankan posisi baris yang sedang dipilih. | 180 ms |
| Pencarian dan dialog | Panel muncul dari skala 98% ke 100% sambil latar meredup. Fokus langsung masuk ke kontrol utama. | 160 ms buka, 120 ms tutup |
| Drawer ponsel | Panel bergeser dari tepi kiri di atas halaman. Pertahankan posisi gulir saat ditutup. | 220 ms buka, 160 ms tutup |
| Filter, editor dan slider | Perbarui nilai langsung. Saat mengetik atau menyeret, jaga kursor dan pratinjau tetap mengikuti input. | Tanpa jeda |
| File dan maskot | Saat file masuk, sorot area tujuan dan buka laci sekali. Saat selesai, tampilkan ekspresi baru bersama pesan hasil. | 200 ms |

Gunakan perlambatan alami saat masuk dengan `cubic-bezier(0.2, 0, 0, 1)` dan percepatan singkat saat keluar dengan `ease-in`. Utamakan `transform` dan `opacity`. Tetapkan ruang pratinjau sebelum gambar dimuat agar tombol tetap pada tempatnya.

### Navigasi dan kondisi khusus

- Gunakan [onNavigate di SvelteKit](https://svelte.dev/docs/kit/$app-navigation#onNavigate) dan [View Transition API](https://developer.mozilla.org/en-US/docs/Web/API/Document/startViewTransition) saat tersedia. Batasi transisi ke konten utama dan matikan animasi bawaan seluruh halaman. Browser lain langsung menampilkan tujuan.
- Pertahankan halaman lama selama modul dimuat. Setelah 250 ms, tampilkan status memuat yang bisa dibaca pembaca layar. Jika gagal, sediakan Coba lagi. Mulai animasi hanya saat tujuan siap.
- Saat ada interaksi baru, hentikan atau balikkan transisi aktif dari posisi saat ini. Prioritaskan tindakan terbaru. Hindari antrean animasi dan animasi ganda antara halaman dan komponen.
- Saat [prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion) aktif, ubah keadaan langsung. Pertahankan indikator fokus, teks progres, dan status hasil.

### Uji penerimaan gerak

Uji di desktop dan ponsel dengan cache kosong serta koneksi lambat. Pindah alat dua kali dengan cepat, tekan Kembali, tutup drawer saat baru terbuka, lalu geser kualitas saat kompresi berlangsung. Periksa rekaman untuk kilatan kosong, lompatan posisi, fokus hilang, dan respons yang tertunda. Ulangi dengan pengurangan gerak. Target awal pada layar 60 Hz adalah sekitar 16,7 ms per frame selama transisi.

Acuan [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) dan [Taste Skill](https://github.com/Leonxlnx/taste-skill). Verifikasi perilaku dan kontras dilakukan saat komponen tersedia.
