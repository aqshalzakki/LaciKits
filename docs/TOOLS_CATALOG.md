# Katalog MVP · 24 alat

[Produk](PRD.md) · [Arsitektur](ARCHITECTURE.md) · [Tahapan](ROADMAP.md)

Slug dipakai oleh rute, favorit, dan riwayat. Nama Inggris juga menjadi alias pencarian. Contoh di bawah adalah kriteria uji yang diusulkan. Format gambar awal mencakup JPEG, PNG dan WebP sejauh encoder browser mendukungnya.

| Kategori | Indonesia | English | Slug | Perilaku dan contoh uji |
|---|---|---|---|---|
| Gambar | Kompres Gambar | Image Compressor | image-compress | Ubah kualitas JPEG atau WebP, bandingkan ukuran asli dan hasil. Peringatkan bila hasil lebih besar. |
| Gambar | Ubah Ukuran | Image Resizer | image-resize | Kunci rasio. Lebar 1200 menjadi 600 pada foto 1200 × 800 memberi tinggi 400. |
| Gambar | Konversi Gambar | Image Converter | image-convert | Pilih format tujuan. Sebelum PNG transparan menjadi JPEG, tampilkan pilihan latar. |
| Gambar | Editor Foto | Photo Editor | image-crop | Potong dengan area bebas atau rasio tetap (1:1 menghasilkan sisi sama panjang), putar, luruskan, perspektif, penyesuaian, filter, anotasi berlapis, bingkai, zoom, dan satu riwayat urungkan. |
| PDF | Gabung PDF | Merge PDF | pdf-merge | Gabung dua file atau lebih. Urutan file dua halaman dan satu halaman menghasilkan tiga halaman sesuai urutan pilihan. |
| PDF | Pisah PDF | Split PDF | pdf-split | Simpan rentang terpilih sebagai PDF. Halaman 2–4 menghasilkan tiga halaman. Tolak rentang di luar dokumen. |
| PDF | Putar PDF | Rotate PDF | pdf-rotate | Putar halaman terpilih 90°, 180° atau 270°. Periksa orientasi halaman lain. |
| PDF | Gambar ke PDF | Images to PDF | images-to-pdf | Tiga gambar menghasilkan tiga halaman sesuai urutan, rasio gambar terjaga. |
| Developer | Format JSON | JSON Formatter | json-formatter | Rapikan atau padatkan JSON. Tunjukkan lokasi kesalahan dan hindari pembulatan diam-diam untuk bilangan besar. |
| Developer | Base64 | Base64 Encoder and Decoder | base64 | Teks UTF-8 termasuk emoji kembali identik setelah encode dan decode. Tolak Base64 rusak. |
| Developer | Enkode URL | URL Encoder and Decoder | url-encode | Proses satu komponen URL. Spasi menjadi %20 dan tanda tambah literal menjadi %2B. |
| Developer | Buat UUID | UUID Generator | uuid-generator | Hasilkan UUID v4 dengan sumber acak kriptografis browser. Periksa versi dan varian. |
| Teks | Hitung Kata | Word Counter | word-counter | Tampilkan kata dan karakter. “Laci kita” memuat dua kata dan sembilan karakter termasuk spasi. |
| Teks | Ubah Kapital | Case Converter | case-converter | Ubah ke huruf besar, kecil atau kapital awal kata. Pertahankan baris kosong. |
| Teks | Hapus Baris Duplikat | Remove Duplicate Lines | remove-duplicate-lines | Pertahankan kemunculan pertama. Baris A, B, A menghasilkan A, B. Bedakan kapital. |
| Teks | Bandingkan Teks | Text Diff | text-diff | Tandai baris yang ditambah dan dihapus dengan simbol serta warna. Teks sama menampilkan status identik. |
| Desain | Pilih Warna | Color Picker | color-picker | Masukkan HEX atau RGB dan salin nilainya. #FFFFFF menghasilkan RGB 255, 255, 255. |
| Desain | Buat Gradien | Gradient Generator | gradient-generator | Pilih dua warna dan sudut. Hasil CSS linear-gradient sesuai pratinjau. |
| Desain | Buat Palet | Palette Generator | palette-generator | Buat lima warna dari warna dasar, tampilkan dan salin kode HEX tiap warna. |
| Desain | Cek Kontras | Contrast Checker | contrast-checker | Hitung rasio dua warna solid. Hitam dan putih menghasilkan 21 banding 1. |
| Utilitas | Buat Kode QR | QR Code Generator | qr-generator | Ekspor teks atau URL sebagai PNG. Pindai kembali untuk memeriksa isi. Tolak input melebihi kapasitas. |
| Utilitas | Buat Kata Sandi | Password Generator | password-generator | Gunakan Web Crypto, panjang dan kelompok karakter pilihan. Tolak pilihan kosong. Hasil hanya di memori. |
| Utilitas | Konversi Satuan | Unit Converter | unit-converter | Panjang, massa, suhu. Periksa 1 km menjadi 1000 m dan 0 °C menjadi 32 °F. |
| Utilitas | Konversi Timestamp | Timestamp Converter | timestamp-converter | Pilih detik atau milidetik serta UTC atau lokal. Nilai 0 menghasilkan 1 Januari 1970 pukul 00.00 UTC. |

Untuk semua alat file, uji file kosong, format keliru, pembatalan, pemilihan ulang dan kegagalan baca. PDF terenkripsi yang tidak dapat dibuka harus menghasilkan pesan yang jelas.
