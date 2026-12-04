# API D’Bewok Laundry POS – Multi-Cabang

Semua endpoint selain \`GET /api/health\` dan \`POST /api/auth/login\` memerlukan header \`Authorization: Bearer <token>\`.

## Autentikasi dan pengguna
- \`POST /api/auth/login\`, \`GET /api/auth/me\`, \`POST /api/auth/logout\`, \`POST /api/auth/change-password\`
- \`GET /api/users\`, \`POST /api/users\`, \`PATCH /api/users/:id/active\` (owner)
- Setiap akun non-owner wajib memiliki \`branch_id\`; akun kasir/operator/admin cabang hanya dapat mengakses cabang yang ditetapkan.

## Cabang
- \`GET /api/branches\`: daftar cabang yang dapat diakses akun.
- \`POST /api/branches\`, \`PATCH /api/branches/:id\`: khusus owner.
- Owner dapat mengirim \`branch_id=all\` pada endpoint ringkasan, daftar pesanan, katalog layanan, inventaris, dan laporan untuk melihat gabungan data. Operasi penulisan selalu memerlukan satu cabang aktif.

## Operasional
- \`GET /api/dashboard?branch_id=1|2|3|all\`
- \`GET/POST /api/customers\`, \`PATCH /api/customers/:id\` (data pelanggan digunakan bersama antar-cabang)
- \`GET/POST /api/services\`, \`PATCH /api/services/:id\` (tarif disimpan per cabang)
- \`GET/POST /api/orders\`, \`GET /api/orders/:id\`, \`PATCH /api/orders/:id/status\`, \`POST /api/orders/:id/payments\`
- \`GET/POST /api/inventory\`, \`POST /api/inventory/:id/movements\`, \`GET /api/inventory/:id/movements\` (stok disimpan per cabang)
- \`GET /api/reports?from=YYYY-MM-DD&to=YYYY-MM-DD&branch_id=1|2|3|all\`
- \`GET/PATCH /api/settings?branch_id=1|2|3\` (identitas dan catatan nota per cabang)

## Status pesanan
\`diterima\`, \`dicuci\`, \`dikeringkan\`, \`disetrika\`, \`siap_diambil\`, \`selesai\`, dan \`dibatalkan\`. Pesanan hanya dapat ditandai selesai setelah lunas. Pembatalan pesanan yang telah menerima pembayaran memerlukan rekonsiliasi di luar endpoint pembatalan biasa.

## Migrasi dan data awal
Pada startup pertama setelah pembaruan, sistem membuat tiga data cabang dan menambahkan kolom \`branch_id\` pada tabel pengguna, layanan, pesanan, dan inventaris. Data lama dipetakan ke Cabang 1 agar riwayat tidak hilang. Tarif awal adalah data contoh yang harus diverifikasi dan disunting sesuai daftar resmi masing-masing cabang. Stok awal baru dibuat nol; lakukan stok opname sebelum operasional.

Pelanggan merupakan data terpusat agar riwayat pelanggan dapat ditelusuri lintas cabang. Setiap pesanan tetap menyimpan cabang asal, sedangkan katalog tarif dan inventaris dipisahkan berdasarkan cabang.
