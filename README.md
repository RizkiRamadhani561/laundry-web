# D'Bewok Laundry POS

Aplikasi web responsif untuk mengelola operasional laundry kiloan dan satuan. Dibangun dengan Node.js, Express, SQLite, HTML, CSS, dan JavaScript.

## Fitur utama
- Dashboard penerimaan hari ini, pesanan berjalan, siap diambil, dan sisa tagihan.
- POS multi-layanan: pelanggan lama/baru, kiloan dan satuan, diskon, target selesai, pembayaran awal, dan nota cetak.
- Manajemen pesanan, riwayat status, pembayaran parsial/pelunasan, serta pemeriksaan lunas sebelum pesanan ditutup.
- Data pelanggan, katalog layanan dan tarif, inventaris dengan stok masuk/keluar/penyesuaian.
- Laporan periode, layanan teratas, dan ekspor CSV.
- Pengaturan usaha, akun owner/admin/kasir/operator, hash kata sandi scrypt, dan token sesi.
- UI responsif laptop dan smartphone.

## Instalasi lokal
1. Pastikan Node.js 20.6+ dan npm tersedia.
2. Clone repo: `git clone https://github.com/RizkiRamadhani561/laundry-web.git`
3. Masuk folder: `cd laundry-web`
4. Install: `npm install`
5. Salin `.env.example` menjadi `.env`, lalu ubah SEED_ADMIN_PASSWORD menjadi kata sandi kuat.
6. Jalankan: `npm start`
7. Buka `http://localhost:4000`.

Akun awal diambil dari SEED_ADMIN_EMAIL dan SEED_ADMIN_PASSWORD. Database dibuat otomatis dalam folder `data/`. Akun owner hanya dibuat pada instalasi database baru. Ganti kata sandi setelah login.

## Konfigurasi
Atur PORT, DATA_DIR, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, dan NODE_ENV melalui environment. Untuk production, SEED_ADMIN_PASSWORD wajib diisi. Tarif awal dan stok awal merupakan data contoh; sesuaikan dengan tarif dan kondisi riil D'Bewok Laundry sebelum transaksi operasional.

## Deployment
GitHub adalah tempat penyimpanan kode, bukan tempat menjalankan database. Jalankan pada hosting yang mendukung Node.js serta persistent disk/volume, kemudian set DATA_DIR ke direktori volume permanen. GitHub Pages tidak dapat menjalankan API Express atau SQLite. Gunakan HTTPS pada production.

## Catatan operasional
Stok bahan saat ini dicatat melalui pergerakan stok manual; pemakaian detergen/pewangi belum otomatis dihitung dari berat cucian. Kebijakan refund, antar-jemput, pajak, dan biaya tambahan perlu disesuaikan dengan SOP pengelola. Buat backup database secara berkala dan jangan commit file .env atau database pelanggan.

Lihat [docs/API.md](docs/API.md) untuk ringkasan endpoint.
