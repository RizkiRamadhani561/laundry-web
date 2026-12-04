# D’Bewok Laundry – Sistem POS Multi-Cabang

Aplikasi web responsif untuk membantu pencatatan transaksi dan pengelolaan operasional D’Bewok Laundry pada tiga cabang. Stack: Node.js, Express, SQLite, HTML, CSS, dan JavaScript.

## Cabang awal

| Kode | Cabang | Lokasi |
|---|---|---|
| GEM | D’Bewok Laundry | Jl. Utama Purati No.27 Blk J5, Gembor, Periuk, Kota Tangerang |
| ALJ | D’Bewok Laundry 2 | Jalan Ki Rasikhun, Alam Jaya, Jatiuwung, Kota Tangerang |
| KTB | D’Bewok Laundry 3 | Jl. Grand Sutra Raya No.3 Blk A2, Kutabumi, Pasar Kemis, Kabupaten Tangerang |

Nama, alamat, dan nomor kontak cabang awal diisi berdasarkan listing direktori publik. Pengelola perlu mengecek ulang kesesuaian alamat dan nomor sebelum digunakan sebagai informasi resmi pada nota atau dokumen perusahaan.

## Modul
- **Dashboard:** ringkasan penerimaan pembayaran, pesanan berjalan, pesanan siap diambil, piutang, dan ringkasan cabang.
- **POS:** transaksi layanan kiloan/satuan, beberapa item dalam satu pesanan, diskon, pembayaran awal, dan target selesai.
- **Pesanan:** pencarian, detail order, riwayat status, catatan, pembayaran parsial/pelunasan, serta nota cetak melalui dialog printer browser.
- **Pelanggan:** database terpusat yang dapat dipakai oleh ketiga cabang.
- **Layanan dan tarif:** katalog dan harga terpisah untuk setiap cabang.
- **Inventaris:** stok dan mutasi barang dipisahkan per cabang.
- **Laporan:** laporan masing-masing cabang atau konsolidasi pemilik berdasarkan rentang tanggal, dengan ekspor CSV.
- **Pengguna dan hak akses:** owner lintas cabang; admin/kasir/operator ditempatkan pada satu cabang.
- **Identitas cabang:** pengaturan nama, alamat, nomor telepon, dan footer nota per cabang.

## Menjalankan secara lokal
1. Gunakan Node.js 22 atau lebih baru (disarankan Node.js LTS yang masih didukung).
2. \`git clone https://github.com/RizkiRamadhani561/laundry-web.git\`
3. \`cd laundry-web && npm install\`
4. Salin \`.env.example\` menjadi \`.env\`, kemudian isi \`SEED_ADMIN_PASSWORD\` dengan kata sandi kuat.
5. Jalankan \`npm start\` lalu buka \`http://localhost:4000\`.

Akun owner dibuat saat database baru pertama kali diinisialisasi, mengikuti \`SEED_ADMIN_EMAIL\` dan \`SEED_ADMIN_PASSWORD\`. Jangan menggunakan kata sandi contoh pada lingkungan operasional. Ganti kata sandi segera setelah instalasi.

## Database dan migrasi
Database SQLite berada di \`DATA_DIR/dbewok.sqlite\`. Startup versi multi-cabang menambahkan tabel \`branches\` dan \`branch_settings\`, lalu menambahkan \`branch_id\` ke tabel pengguna, layanan, pesanan, dan inventaris. Data historis dari versi satu cabang dipetakan ke Cabang 1; data lama tidak dihapus. Lakukan backup sebelum pembaruan produksi dan periksa hasil migrasi sebelum mengaktifkan transaksi.

Tarif contoh hanya template awal agar katalog tidak kosong. Verifikasi dan ubah seluruh tarif, satuan, estimasi, dan nama layanan sesuai ketetapan pengelola. Stok awal baru dibuat nol; lakukan stok opname per cabang sebelum mencatat mutasi operasional.

## Deployment
GitHub menyimpan kode, bukan menjalankan server. Aplikasi membutuhkan hosting Node.js dengan disk/volume persisten. Atur \`DATA_DIR\` ke volume permanen, \`NODE_ENV=production\`, \`PORT\`, serta \`SEED_ADMIN_PASSWORD\`. Gunakan HTTPS dan buat backup SQLite terjadwal. GitHub Pages tidak dapat menjalankan Express maupun SQLite.

## Batasan yang perlu diketahui
- Penggunaan detergen/pewangi belum otomatis dihitung dari berat cucian; mutasi inventaris masih dicatat manual.
- Transfer stok antar-cabang belum dibuat sebagai transaksi dua sisi; gunakan prosedur pencatatan mutasi yang disetujui pengelola sampai modul transfer disediakan.
- Cetak nota memanggil dialog cetak browser; integrasi langsung ke printer thermal/ESC-POS belum tersedia.
- Data pelanggan disimpan bersama, sedangkan transaksi, tarif, dan stok dipisahkan per cabang.
- Refund, layanan antar-jemput, pajak, biaya tambahan, dan SOP khusus cabang perlu ditetapkan sebelum penerapan penuh.

Lihat \`docs/API.md\` untuk ringkasan endpoint.
