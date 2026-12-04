# API D'Bewok Laundry POS

Semua endpoint selain /api/health dan /api/auth/login memerlukan header Authorization: Bearer <token>.

- GET /api/health
- POST /api/auth/login; GET /api/auth/me; POST /api/auth/logout; POST /api/auth/change-password
- GET /api/dashboard
- GET/POST /api/customers; PATCH /api/customers/:id
- GET/POST /api/services; PATCH /api/services/:id (owner/admin untuk tulis)
- GET/POST /api/orders; GET /api/orders/:id; PATCH /api/orders/:id/status; POST /api/orders/:id/payments
- GET/POST /api/inventory; POST /api/inventory/:id/movements; GET /api/inventory/:id/movements
- GET /api/reports?from=YYYY-MM-DD&to=YYYY-MM-DD
- GET/PATCH /api/settings
- GET/POST /api/users; PATCH /api/users/:id/active (owner)

Status pesanan: diterima, dicuci, dikeringkan, disetrika, siap_diambil, selesai, dibatalkan. Status selesai hanya dapat diberikan jika tagihan lunas. Pesanan yang sudah dibayar tidak dapat dibatalkan melalui endpoint biasa.
