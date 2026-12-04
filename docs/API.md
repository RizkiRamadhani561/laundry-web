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

## WhatsApp Business Platform
Pesan dikirim melalui WhatsApp Cloud API resmi dengan template Meta. Environment variables: WHATSAPP_GRAPH_API_VERSION, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN, WHATSAPP_TEMPLATE_LANGUAGE, dan lima variabel nama template WHATSAPP_TEMPLATE_*.

Parameter template secara berurutan:
- order_received: pelanggan, nomor pesanan, cabang, target selesai, total.
- order_status: pelanggan, nomor pesanan, cabang, status.
- order_ready: pelanggan, nomor pesanan, cabang, tanggal siap diambil, sisa tagihan.
- payment_received: pelanggan, nomor pesanan, cabang, pembayaran diterima, sisa tagihan.
- pickup_reminder: pelanggan, nomor pesanan, cabang, lama menunggu, kontak cabang.

Pelanggan harus memiliki whatsapp_opt_in=1. Pengiriman dicatat dalam wa_message_logs: submitted berarti permintaan diterima API Meta, bukan bukti delivered/read. Webhook status pesan belum tersedia.

## Laundry belum diambil
Endpoint GET /api/unclaimed menampilkan pesanan berstatus siap_diambil yang melewati masa tenggang per cabang. Hari dihitung dari orders.ready_at, yang diisi saat status menjadi siap diambil. Pengingat berjalan di hari ke-3, 7, 14, 30, 45, 60, dan 90 (pemindaian setiap enam jam ketika WhatsApp dikonfigurasi).

pickup_grace_days default 30. storage_fee_enabled default 0. Tarif storage_fee_daily dan storage_fee_max diatur owner/admin melalui pengaturan cabang. Endpoint PATCH /api/orders/:id/storage-fee mensyaratkan status siap diambil, masa tenggang terlewati, persetujuan kebijakan tercatat pada order, nominal tidak melebihi estimasi, dan alasan yang masuk ke riwayat status. Tidak ada perpindahan kepemilikan atau penyitaan otomatis.

## Migrasi dan data awal
Pada startup pertama setelah pembaruan, sistem membuat tiga data cabang dan menambahkan kolom \`branch_id\` pada tabel pengguna, layanan, pesanan, dan inventaris. Data lama dipetakan ke Cabang 1 agar riwayat tidak hilang. Tarif awal adalah data contoh yang harus diverifikasi dan disunting sesuai daftar resmi masing-masing cabang. Stok awal baru dibuat nol; lakukan stok opname sebelum operasional.

Pelanggan merupakan data terpusat agar riwayat pelanggan dapat ditelusuri lintas cabang. Setiap pesanan tetap menyimpan cabang asal, sedangkan katalog tarif dan inventaris dipisahkan berdasarkan cabang.
