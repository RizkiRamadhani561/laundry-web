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
- **WhatsApp Business:** notifikasi transaksi, perubahan status, laundry siap diambil, pembayaran, dan pengingat pengambilan. Pesan hanya dikirim kepada pelanggan dengan izin WhatsApp yang tercatat.
- **Laundry belum diambil:** daftar tindak lanjut sejak status “Siap Diambil”, pengingat bertahap, dan opsi biaya penyimpanan yang memerlukan persetujuan pelanggan sebelumnya. Tidak ada penyitaan atau perpindahan hak milik otomatis.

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

## WhatsApp Business Cloud API
1. Siapkan Meta Business Portfolio, aplikasi Meta, akun WhatsApp Business, dan nomor telepon.
2. Dapatkan Phone Number ID, Access Token, dan Graph API version dari konfigurasi Meta.
3. Buat template notifikasi di WhatsApp Manager dan tunggu persetujuan Meta.
4. Isi environment variables dari .env.example pada server hosting. Jangan pernah menyimpan access token di source code atau commit ke GitHub.
5. Template body memakai parameter berurutan:
   - order_received: nama pelanggan, nomor pesanan, cabang, target selesai, total.
   - order_status: nama pelanggan, nomor pesanan, cabang, status.
   - order_ready: nama pelanggan, nomor pesanan, cabang, tanggal siap diambil, sisa tagihan.
   - payment_received: nama pelanggan, nomor pesanan, cabang, nominal diterima, sisa tagihan.
   - pickup_reminder: nama pelanggan, nomor pesanan, cabang, jumlah hari, kontak cabang.

Permintaan pesan yang diterima Meta dicatat sebagai submitted; ini tidak membuktikan pesan telah sampai atau dibaca. Webhook konfirmasi delivered/read belum diimplementasikan.

## Laundry belum diambil
Waktu penghitungan dimulai ketika status order berubah menjadi siap_diambil, bukan tanggal target selesai. Masa tenggang dapat diatur per cabang (default 30 hari). Pengingat dijadwalkan pada hari ke-3, 7, 14, 30, 45, 60, dan 90; proses pemindaian berjalan setiap enam jam jika WhatsApp Cloud API dikonfigurasi.

Biaya penyimpanan nonaktif secara default. Jika pengelola mengaktifkannya, tarif harian dan batas maksimum perlu diatur per cabang. Sistem hanya mengizinkan owner/admin meninjau biaya untuk pesanan yang melewati masa tenggang serta memiliki persetujuan ketentuan yang tercatat saat transaksi. Barang tidak otomatis disita, dibuang, atau dialihkan kepemilikannya.

## Batasan yang perlu diketahui
- Penggunaan detergen/pewangi belum otomatis dihitung dari berat cucian; mutasi inventaris masih dicatat manual.
- Transfer stok antar-cabang belum dibuat sebagai transaksi dua sisi; gunakan prosedur pencatatan mutasi yang disetujui pengelola sampai modul transfer disediakan.
- Cetak nota memanggil dialog cetak browser; integrasi langsung ke printer thermal/ESC-POS belum tersedia.
- Data pelanggan disimpan bersama, sedangkan transaksi, tarif, dan stok dipisahkan per cabang.
- Refund, layanan antar-jemput, pajak, dan SOP khusus cabang perlu ditetapkan sebelum penerapan penuh.
- Biaya penyimpanan hanya dapat diberlakukan dengan ketentuan transparan dan persetujuan pelanggan sebelumnya; penerapan akhir kebijakan barang tertinggal perlu ditinjau secara hukum.
- Integrasi WhatsApp belum aktif tanpa kredensial Meta dan template disetujui. Log submitted hanya menyatakan permintaan diterima API, belum ada webhook konfirmasi terkirim/dibaca.

Lihat \`docs/API.md\` untuk ringkasan endpoint.
