require('dotenv').config();
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT || 4000);
const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new sqlite3.Database(path.join(DATA_DIR, 'dbewok.sqlite'));
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'no-store');
  next();
});

const run = (sql, params = []) => new Promise((resolve, reject) => db.run(sql, params, function (err) { err ? reject(err) : resolve({ id: this.lastID, changes: this.changes }); }));
const get = (sql, params = []) => new Promise((resolve, reject) => db.get(sql, params, (err, row) => err ? reject(err) : resolve(row)));
const all = (sql, params = []) => new Promise((resolve, reject) => db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows)));
const now = () => new Date().toISOString();
const money = n => Math.max(0, Math.round(Number(n) || 0));
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const fail = (status, message) => Object.assign(new Error(message), { status });
const roles = (...allowed) => (req, res, next) => allowed.includes(req.user.role) ? next() : res.status(403).json({ error: 'Akses tidak diizinkan.' });
const statuses = ['diterima', 'dicuci', 'dikeringkan', 'disetrika', 'siap_diambil', 'selesai', 'dibatalkan'];
const branchSeeds = [
  { code: 'GEM', name: "D'Bewok Laundry", address: 'Jl. Utama Purati No.27 Blk J5, RT.004/RW.004, Gembor, Kec. Periuk, Kota Tangerang, Banten 15133, Indonesia', phone: '+62 821-6486-0188' },
  { code: 'ALJ', name: "D'Bewok Laundry 2", address: 'Jalan Ki Rasikhun, RT.02/RW.05, Alam Jaya, Kec. Jatiuwung, Kota Tangerang, Banten 15133, Indonesia', phone: '+62 823-1055-6258' },
  { code: 'KTB', name: "D'Bewok Laundry 3", address: 'Jl. Grand Sutra Raya No.3 Blk A2, RT.01/RW.23, Kutabumi, Kec. Pasar Kemis, Kabupaten Tangerang, Banten 15560, Indonesia', phone: '+62 852-8586-1525' }
];

async function ensureColumn(table, column, definition) {
  const columns = await all('PRAGMA table_info(' + table + ')');
  if (!columns.some(row => row.name === column)) await run('ALTER TABLE ' + table + ' ADD COLUMN ' + column + ' ' + definition);
}

async function initDb() {
  await run('PRAGMA foreign_keys = ON');
  await run('PRAGMA journal_mode = WAL');
  const schema = [
    'CREATE TABLE IF NOT EXISTS branches(id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, address TEXT, phone TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS sessions(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, created_at TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT, address TEXT, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS services(id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, unit TEXT NOT NULL, price INTEGER NOT NULL, duration_days INTEGER NOT NULL DEFAULT 3, description TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, order_number TEXT NOT NULL UNIQUE, customer_id INTEGER NOT NULL REFERENCES customers(id), received_at TEXT NOT NULL, due_at TEXT, status TEXT NOT NULL, subtotal INTEGER NOT NULL, discount INTEGER NOT NULL, total INTEGER NOT NULL, paid_amount INTEGER NOT NULL DEFAULT 0, notes TEXT, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS order_items(id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, service_id INTEGER REFERENCES services(id) ON DELETE SET NULL, service_name TEXT NOT NULL, unit TEXT NOT NULL, quantity REAL NOT NULL, unit_price INTEGER NOT NULL, total INTEGER NOT NULL)',
    'CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, amount INTEGER NOT NULL, method TEXT NOT NULL, reference TEXT, paid_at TEXT NOT NULL, created_by INTEGER REFERENCES users(id))',
    'CREATE TABLE IF NOT EXISTS status_history(id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, status TEXT NOT NULL, note TEXT, changed_by INTEGER REFERENCES users(id), changed_at TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS inventory_items(id INTEGER PRIMARY KEY, name TEXT NOT NULL, unit TEXT NOT NULL, stock REAL NOT NULL DEFAULT 0, min_stock REAL NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS inventory_movements(id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES inventory_items(id), movement_type TEXT NOT NULL, quantity REAL NOT NULL, note TEXT, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS branch_settings(branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(branch_id,key))'
  ];
  for (const sql of schema) await run(sql);
  for (const b of branchSeeds) await run('INSERT OR IGNORE INTO branches(code,name,address,phone,active,created_at,updated_at) VALUES(?,?,?,?,1,?,?)', [b.code, b.name, b.address, b.phone, now(), now()]);
  await ensureColumn('users', 'branch_id', 'INTEGER REFERENCES branches(id)');
  await ensureColumn('services', 'branch_id', 'INTEGER REFERENCES branches(id)');
  await ensureColumn('orders', 'branch_id', 'INTEGER REFERENCES branches(id)');
  await ensureColumn('inventory_items', 'branch_id', 'INTEGER REFERENCES branches(id)');
  await run('UPDATE services SET branch_id=1 WHERE branch_id IS NULL');
  await run('UPDATE orders SET branch_id=1 WHERE branch_id IS NULL');
  await run('UPDATE inventory_items SET branch_id=1 WHERE branch_id IS NULL');
  await run("UPDATE users SET branch_id=NULL WHERE role='owner'");
  await run("UPDATE users SET branch_id=1 WHERE role!='owner' AND branch_id IS NULL");
  await run('CREATE INDEX IF NOT EXISTS idx_orders_branch_received ON orders(branch_id,received_at)');
  await run('CREATE INDEX IF NOT EXISTS idx_services_branch_active ON services(branch_id,active)');
  await run('CREATE INDEX IF NOT EXISTS idx_inventory_branch ON inventory_items(branch_id)');
  await run('CREATE INDEX IF NOT EXISTS idx_users_branch ON users(branch_id)');

  if (!(await get('SELECT COUNT(*) AS n FROM users')).n) {
    if (process.env.NODE_ENV === 'production' && !process.env.SEED_ADMIN_PASSWORD) throw new Error('SEED_ADMIN_PASSWORD wajib diisi pada production.');
    const salt = crypto.randomBytes(16).toString('hex');
    const password = process.env.SEED_ADMIN_PASSWORD || 'GantiPassword123!';
    const digest = crypto.scryptSync(password, salt, 64).toString('hex');
    await run('INSERT INTO users(name,email,password_hash,role,branch_id,created_at) VALUES(?,?,?,?,NULL,?)', ["Pemilik D'Bewok Laundry", (process.env.SEED_ADMIN_EMAIL || 'admin@dbewok.local').toLowerCase(), salt + ':' + digest, 'owner', now()]);
  }

  const defaultServices = [
    ['Cuci Kering Reguler', 'Kiloan', 'kg', 7000, 3],
    ['Cuci Setrika Reguler', 'Kiloan', 'kg', 9000, 3],
    ['Setrika Saja', 'Kiloan', 'kg', 6000, 2],
    ['Bed Cover', 'Satuan', 'pcs', 25000, 3],
    ['Selimut', 'Satuan', 'pcs', 18000, 3],
    ['Jaket', 'Satuan', 'pcs', 15000, 3]
  ];
  for (const branch of await all('SELECT id FROM branches ORDER BY id')) {
    if (!(await get('SELECT COUNT(*) AS n FROM services WHERE branch_id=?', [branch.id])).n) {
      const source = branch.id === 1 ? defaultServices : await all('SELECT name,category,unit,price,duration_days FROM services WHERE branch_id=1 ORDER BY id');
      for (const service of source) await run('INSERT INTO services(branch_id,name,category,unit,price,duration_days,description,active,created_at,updated_at) VALUES(?,?,?,?,?,?,?,1,?,?)', [branch.id, service.name, service.category, service.unit, service.price, service.duration_days, 'Data contoh awal; sesuaikan dengan tarif resmi cabang.', now(), now()]);
    }
    if (!(await get('SELECT COUNT(*) AS n FROM inventory_items WHERE branch_id=?', [branch.id])).n) {
      const stockRows = branch.id === 1 ? [['Detergen','kg',0,2],['Pewangi','liter',0,2],['Plastik kemasan','pcs',0,20]] : await all('SELECT name,unit,0 AS stock,min_stock FROM inventory_items WHERE branch_id=1 ORDER BY id');
      for (const item of stockRows) await run('INSERT INTO inventory_items(branch_id,name,unit,stock,min_stock,updated_at) VALUES(?,?,?,?,?,?)', [branch.id, item.name, item.unit, item.stock, item.min_stock, now()]);
    }
    const defaults = { store_name: branchSeeds[branch.id - 1]?.name || "D'Bewok Laundry", store_address: branchSeeds[branch.id - 1]?.address || '', store_phone: branchSeeds[branch.id - 1]?.phone || '', receipt_footer: 'Terima kasih telah menggunakan layanan kami.' };
    for (const [key, value] of Object.entries(defaults)) {
      const legacy = await get('SELECT value FROM settings WHERE key=?', [key]);
      await run('INSERT OR IGNORE INTO branch_settings(branch_id,key,value) VALUES(?,?,?)', [branch.id, key, branch.id === 1 && legacy && String(legacy.value).trim() ? legacy.value : value]);
    }
  }
}

const auth = asyncRoute(async (req, res, next) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
  const user = await get('SELECT s.id AS session_id,s.expires_at,u.id,u.name,u.email,u.role,u.active,u.branch_id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?', [hash(token)]);
  if (!user || new Date(user.expires_at) < new Date() || !user.active) return res.status(401).json({ error: 'Sesi tidak valid atau sudah berakhir.' });
  req.user = user;
  req.sessionId = user.session_id;
  next();
});

async function resolveBranch(req, allowAll = false) {
  const raw = String(req.query.branch_id ?? req.body?.branch_id ?? '');
  if (raw === 'all') {
    if (allowAll && req.user.role === 'owner') return null;
    throw fail(400, 'Pilih satu cabang untuk melakukan perubahan data.');
  }
  const fallback = req.user.role === 'owner' ? 1 : (req.user.branch_id || 1);
  const id = Number(raw || fallback);
  if (!Number.isInteger(id) || id < 1) throw fail(400, 'Cabang tidak valid.');
  if (req.user.role !== 'owner' && Number(req.user.branch_id) !== id) throw fail(403, 'Akun ini hanya dapat mengakses cabang yang ditetapkan.');
  const branch = await get('SELECT id FROM branches WHERE id=? AND active=1', [id]);
  if (!branch) throw fail(404, 'Cabang tidak ditemukan atau tidak aktif.');
  return id;
}

app.get('/api/health', (req, res) => res.json({ ok: true, app: "D'Bewok Laundry POS", branch_mode: 'multi-branch' }));
app.post('/api/auth/login', asyncRoute(async (req, res) => {
  await run('DELETE FROM sessions WHERE expires_at<?', [now()]);
  const email = String(req.body.email || '').trim().toLowerCase();
  const user = await get('SELECT * FROM users WHERE lower(email)=? AND active=1', [email]);
  if (!user) return res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
  const [salt, expected] = user.password_hash.split(':');
  const actual = crypto.scryptSync(String(req.body.password || ''), salt, 64).toString('hex');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected))) return res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + 7 * 86400000).toISOString();
  await run('INSERT INTO sessions(user_id,token_hash,expires_at,created_at) VALUES(?,?,?,?)', [user.id, hash(token), expires, now()]);
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role, branch_id: user.branch_id } });
}));
app.get('/api/auth/me', auth, (req, res) => res.json({ user: { id: req.user.id, name: req.user.name, email: req.user.email, role: req.user.role, branch_id: req.user.branch_id } }));
app.post('/api/auth/logout', auth, asyncRoute(async (req, res) => { await run('DELETE FROM sessions WHERE id=?', [req.sessionId]); res.json({ ok: true }); }));
app.post('/api/auth/change-password', auth, asyncRoute(async (req, res) => {
  const user = await get('SELECT password_hash FROM users WHERE id=?', [req.user.id]);
  const [salt, expected] = user.password_hash.split(':');
  const actual = crypto.scryptSync(String(req.body.current_password || ''), salt, 64).toString('hex');
  const next = String(req.body.new_password || '');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected))) return res.status(400).json({ error: 'Kata sandi saat ini tidak sesuai.' });
  if (next.length < 10) return res.status(400).json({ error: 'Kata sandi baru minimal 10 karakter.' });
  const nextSalt = crypto.randomBytes(16).toString('hex');
  const digest = crypto.scryptSync(next, nextSalt, 64).toString('hex');
  await run('UPDATE users SET password_hash=? WHERE id=?', [nextSalt + ':' + digest, req.user.id]);
  await run('DELETE FROM sessions WHERE user_id=? AND id!=?', [req.user.id, req.sessionId]);
  res.json({ ok: true });
}));

app.get('/api/branches', auth, asyncRoute(async (req, res) => {
  const rows = req.user.role === 'owner'
    ? await all('SELECT id,code,name,address,phone,active FROM branches ORDER BY id')
    : await all('SELECT id,code,name,address,phone,active FROM branches WHERE id=? AND active=1', [req.user.branch_id || 1]);
  res.json(rows);
}));
app.post('/api/branches', auth, roles('owner'), asyncRoute(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const code = String(req.body.code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  if (!name || !code) return res.status(400).json({ error: 'Nama dan kode cabang wajib diisi.' });
  const result = await run('INSERT INTO branches(code,name,address,phone,active,created_at,updated_at) VALUES(?,?,?,?,1,?,?)', [code, name, req.body.address || '', req.body.phone || '', now(), now()]);
  const branch = await get('SELECT * FROM branches WHERE id=?', [result.id]);
  for (const [key, value] of Object.entries({ store_name: name, store_address: branch.address || '', store_phone: branch.phone || '', receipt_footer: 'Terima kasih telah menggunakan layanan kami.' })) await run('INSERT OR IGNORE INTO branch_settings(branch_id,key,value) VALUES(?,?,?)', [branch.id, key, value]);
  const baseServices = await all('SELECT name,category,unit,price,duration_days,description,active FROM services WHERE branch_id=1');
  for (const s of baseServices) await run('INSERT INTO services(branch_id,name,category,unit,price,duration_days,description,active,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', [branch.id, s.name, s.category, s.unit, s.price, s.duration_days, s.description, s.active, now(), now()]);
  const baseInventory = await all('SELECT name,unit,min_stock FROM inventory_items WHERE branch_id=1');
  for (const item of baseInventory) await run('INSERT INTO inventory_items(branch_id,name,unit,stock,min_stock,updated_at) VALUES(?,?,?,0,?,?)', [branch.id, item.name, item.unit, item.min_stock, now()]);
  res.status(201).json(branch);
}));
app.patch('/api/branches/:id', auth, roles('owner'), asyncRoute(async (req, res) => {
  const branch = await get('SELECT * FROM branches WHERE id=?', [req.params.id]);
  if (!branch) return res.status(404).json({ error: 'Cabang tidak ditemukan.' });
  const value = { name: String(req.body.name ?? branch.name).trim(), address: req.body.address ?? branch.address, phone: req.body.phone ?? branch.phone, active: req.body.active === undefined ? branch.active : (req.body.active ? 1 : 0) };
  if (!value.name) return res.status(400).json({ error: 'Nama cabang wajib diisi.' });
  await run('UPDATE branches SET name=?,address=?,phone=?,active=?,updated_at=? WHERE id=?', [value.name, value.address, value.phone, value.active, now(), branch.id]);
  const mapping = { store_name: value.name, store_address: value.address || '', store_phone: value.phone || '' };
  for (const [key, v] of Object.entries(mapping)) await run('INSERT INTO branch_settings(branch_id,key,value) VALUES(?,?,?) ON CONFLICT(branch_id,key) DO UPDATE SET value=excluded.value', [branch.id, key, String(v)]);
  res.json(await get('SELECT * FROM branches WHERE id=?', [branch.id]));
}));

app.get('/api/dashboard', auth, asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, true);
  const d = now().slice(0, 10);
  const branchWhere = branchId ? ' AND o.branch_id=?' : '';
  const branchArgs = branchId ? [branchId] : [];
  const sales = await get('SELECT COALESCE(SUM(p.amount),0) AS n FROM payments p JOIN orders o ON o.id=p.order_id WHERE date(p.paid_at)=date(?)' + branchWhere, [d, ...branchArgs]);
  const active = await get("SELECT COUNT(*) AS n FROM orders o WHERE o.status NOT IN ('selesai','dibatalkan')" + branchWhere, branchArgs);
  const ready = await get("SELECT COUNT(*) AS n FROM orders o WHERE o.status='siap_diambil'" + branchWhere, branchArgs);
  const receivable = await get("SELECT COALESCE(SUM(o.total-o.paid_amount),0) AS n FROM orders o WHERE o.status!='dibatalkan' AND o.paid_amount<o.total" + branchWhere, branchArgs);
  const recent = await all('SELECT o.id,o.order_number,o.status,o.total,o.paid_amount,o.received_at,c.name AS customer_name,b.name AS branch_name FROM orders o JOIN customers c ON c.id=o.customer_id JOIN branches b ON b.id=o.branch_id WHERE 1=1' + branchWhere + ' ORDER BY o.id DESC LIMIT 8', branchArgs);
  const status = await all("SELECT o.status,COUNT(*) AS total FROM orders o WHERE date(o.received_at)>=date('now','-6 day')" + branchWhere + ' GROUP BY o.status', branchArgs);
  const branchSummary = branchId ? [] : await all("SELECT b.id,b.code,b.name,COUNT(o.id) AS order_count,COALESCE(SUM(CASE WHEN o.status NOT IN ('selesai','dibatalkan') THEN 1 ELSE 0 END),0) AS active_orders,COALESCE(SUM(CASE WHEN o.status='siap_diambil' THEN 1 ELSE 0 END),0) AS ready_orders,COALESCE(SUM(CASE WHEN o.status!='dibatalkan' THEN o.total ELSE 0 END),0) AS sales FROM branches b LEFT JOIN orders o ON o.branch_id=b.id GROUP BY b.id ORDER BY b.id");
  res.json({ sales_today: sales.n, active_orders: active.n, ready_orders: ready.n, receivable: receivable.n, recent, status, branch_id: branchId, branch_summary: branchSummary });
}));

app.get('/api/customers', auth, asyncRoute(async (req, res) => {
  const q = '%' + String(req.query.q || '').trim() + '%';
  res.json(await all("SELECT c.*,COUNT(o.id) AS order_count,COALESCE(SUM(o.total),0) AS lifetime_value FROM customers c LEFT JOIN orders o ON o.customer_id=c.id AND o.status!='dibatalkan' WHERE c.name LIKE ? OR COALESCE(c.phone,'') LIKE ? GROUP BY c.id ORDER BY c.name", [q, q]));
}));
app.post('/api/customers', auth, asyncRoute(async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Nama pelanggan wajib diisi.' });
  const result = await run('INSERT INTO customers(name,phone,address,notes,created_at,updated_at) VALUES(?,?,?,?,?,?)', [name, req.body.phone || '', req.body.address || '', req.body.notes || '', now(), now()]);
  res.status(201).json(await get('SELECT * FROM customers WHERE id=?', [result.id]));
}));
app.patch('/api/customers/:id', auth, asyncRoute(async (req, res) => {
  const customer = await get('SELECT * FROM customers WHERE id=?', [req.params.id]);
  if (!customer) return res.status(404).json({ error: 'Pelanggan tidak ditemukan.' });
  const v = { name: req.body.name ?? customer.name, phone: req.body.phone ?? customer.phone, address: req.body.address ?? customer.address, notes: req.body.notes ?? customer.notes };
  await run('UPDATE customers SET name=?,phone=?,address=?,notes=?,updated_at=? WHERE id=?', [v.name, v.phone, v.address, v.notes, now(), customer.id]);
  res.json(await get('SELECT * FROM customers WHERE id=?', [customer.id]));
}));

app.get('/api/services', auth, asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, true);
  const where = branchId ? 'WHERE s.branch_id=?' : '';
  res.json(await all('SELECT s.*,b.name AS branch_name FROM services s JOIN branches b ON b.id=s.branch_id ' + where + ' ORDER BY b.id,s.category,s.name', branchId ? [branchId] : []));
}));
app.post('/api/services', auth, roles('owner', 'admin'), asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, false);
  const name = String(req.body.name || '').trim(), unit = String(req.body.unit || 'kg'), price = money(req.body.price);
  if (!name || !['kg', 'pcs', 'paket'].includes(unit)) return res.status(400).json({ error: 'Nama dan satuan layanan harus valid.' });
  const result = await run('INSERT INTO services(branch_id,name,category,unit,price,duration_days,description,active,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', [branchId, name, req.body.category || 'Reguler', unit, price, Math.max(1, Number(req.body.duration_days) || 3), req.body.description || '', 1, now(), now()]);
  res.status(201).json(await get('SELECT * FROM services WHERE id=?', [result.id]));
}));
app.patch('/api/services/:id', auth, roles('owner', 'admin'), asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, false);
  const service = await get('SELECT * FROM services WHERE id=? AND branch_id=?', [req.params.id, branchId]);
  if (!service) return res.status(404).json({ error: 'Layanan tidak ditemukan pada cabang aktif.' });
  const v = { name: req.body.name ?? service.name, category: req.body.category ?? service.category, unit: req.body.unit ?? service.unit, price: req.body.price === undefined ? service.price : money(req.body.price), duration_days: req.body.duration_days ?? service.duration_days, description: req.body.description ?? service.description, active: req.body.active === undefined ? service.active : (req.body.active ? 1 : 0) };
  if (!['kg', 'pcs', 'paket'].includes(v.unit)) return res.status(400).json({ error: 'Satuan layanan tidak valid.' });
  await run('UPDATE services SET name=?,category=?,unit=?,price=?,duration_days=?,description=?,active=?,updated_at=? WHERE id=? AND branch_id=?', [v.name, v.category, v.unit, v.price, v.duration_days, v.description, v.active, now(), service.id, branchId]);
  res.json(await get('SELECT * FROM services WHERE id=?', [service.id]));
}));

const orderNo = code => code + '-' + now().slice(0, 10).replaceAll('-', '') + '-' + crypto.randomBytes(2).toString('hex').toUpperCase();
app.get('/api/orders', auth, asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, true);
  const q = '%' + String(req.query.q || '').trim() + '%';
  const p = [q, q, q];
  let where = 'WHERE (o.order_number LIKE ? OR c.name LIKE ? OR COALESCE(c.phone,\'\') LIKE ?)';
  if (branchId) { where += ' AND o.branch_id=?'; p.push(branchId); }
  if (req.query.status && statuses.includes(req.query.status)) { where += ' AND o.status=?'; p.push(req.query.status); }
  res.json(await all('SELECT o.*,c.name AS customer_name,c.phone AS customer_phone,o.total-o.paid_amount AS remaining,b.name AS branch_name,b.code AS branch_code FROM orders o JOIN customers c ON c.id=o.customer_id JOIN branches b ON b.id=o.branch_id ' + where + ' ORDER BY o.id DESC LIMIT 500', p));
}));
app.get('/api/orders/:id', auth, asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, true);
  const where = branchId ? ' AND o.branch_id=?' : '';
  const args = branchId ? [req.params.id, branchId] : [req.params.id];
  const order = await get('SELECT o.*,c.name AS customer_name,c.phone AS customer_phone,c.address AS customer_address,b.name AS branch_name,b.code AS branch_code FROM orders o JOIN customers c ON c.id=o.customer_id JOIN branches b ON b.id=o.branch_id WHERE o.id=?' + where, args);
  if (!order) return res.status(404).json({ error: 'Pesanan tidak ditemukan pada cakupan cabang aktif.' });
  const [items, payments, history] = await Promise.all([
    all('SELECT * FROM order_items WHERE order_id=?', [order.id]),
    all('SELECT * FROM payments WHERE order_id=? ORDER BY id DESC', [order.id]),
    all('SELECT * FROM status_history WHERE order_id=? ORDER BY id DESC', [order.id])
  ]);
  res.json({ ...order, items, payments, history });
}));
app.post('/api/orders', auth, asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, false);
  const branch = await get('SELECT code FROM branches WHERE id=?', [branchId]);
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) return res.status(400).json({ error: 'Tambahkan minimal satu layanan.' });
  let customerId = Number(req.body.customer_id);
  if (!customerId && req.body.new_customer && String(req.body.new_customer.name || '').trim()) {
    const c = await run('INSERT INTO customers(name,phone,address,notes,created_at,updated_at) VALUES(?,?,?,?,?,?)', [String(req.body.new_customer.name).trim(), req.body.new_customer.phone || '', req.body.new_customer.address || '', '', now(), now()]);
    customerId = c.id;
  }
  if (!(await get('SELECT id FROM customers WHERE id=?', [customerId]))) return res.status(400).json({ error: 'Pilih atau masukkan pelanggan.' });
  const clean = [];
  for (const item of items) {
    const service = await get('SELECT * FROM services WHERE id=? AND branch_id=? AND active=1', [Number(item.service_id), branchId]);
    const qty = Number(item.quantity);
    if (!service || !Number.isFinite(qty) || qty <= 0 || qty > 9999) return res.status(400).json({ error: 'Layanan pada cabang ini atau kuantitas tidak valid.' });
    clean.push({ service_id: service.id, service_name: service.name, unit: service.unit, quantity: qty, unit_price: service.price, total: Math.round(service.price * qty) });
  }
  const subtotal = clean.reduce((sum, item) => sum + item.total, 0);
  const discount = Math.min(subtotal, money(req.body.discount));
  const total = subtotal - discount;
  const paid = Math.min(total, money(req.body.initial_payment));
  const received = now();
  const number = orderNo(branch.code);
  await run('BEGIN IMMEDIATE');
  try {
    const result = await run('INSERT INTO orders(branch_id,order_number,customer_id,received_at,due_at,status,subtotal,discount,total,paid_amount,notes,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', [branchId, number, customerId, received, req.body.due_at ? new Date(req.body.due_at).toISOString() : null, 'diterima', subtotal, discount, total, paid, req.body.notes || '', req.user.id, received, received]);
    for (const item of clean) await run('INSERT INTO order_items(order_id,service_id,service_name,unit,quantity,unit_price,total) VALUES(?,?,?,?,?,?,?)', [result.id, item.service_id, item.service_name, item.unit, item.quantity, item.unit_price, item.total]);
    await run('INSERT INTO status_history(order_id,status,note,changed_by,changed_at) VALUES(?,?,?,?,?)', [result.id, 'diterima', 'Pesanan dibuat', req.user.id, received]);
    if (paid) await run('INSERT INTO payments(order_id,amount,method,reference,paid_at,created_by) VALUES(?,?,?,?,?,?)', [result.id, paid, req.body.payment_method || 'Tunai', req.body.payment_reference || '', received, req.user.id]);
    await run('COMMIT');
    res.status(201).json(await get('SELECT * FROM orders WHERE id=?', [result.id]));
  } catch (error) { await run('ROLLBACK'); throw error; }
}));
app.patch('/api/orders/:id/status', auth, asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, false);
  const next = req.body.status;
  if (!statuses.includes(next)) return res.status(400).json({ error: 'Status tidak dikenal.' });
  const order = await get('SELECT * FROM orders WHERE id=? AND branch_id=?', [req.params.id, branchId]);
  if (!order) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
  if (['selesai', 'dibatalkan'].includes(order.status)) return res.status(409).json({ error: 'Pesanan selesai/dibatalkan tidak dapat diubah.' });
  if (next === 'selesai' && order.paid_amount < order.total) return res.status(409).json({ error: 'Pesanan harus lunas sebelum ditandai selesai.' });
  if (next === 'dibatalkan' && order.paid_amount > 0) return res.status(409).json({ error: 'Pesanan dengan pembayaran tidak dapat dibatalkan tanpa proses rekonsiliasi.' });
  await run('UPDATE orders SET status=?,updated_at=? WHERE id=? AND branch_id=?', [next, now(), order.id, branchId]);
  await run('INSERT INTO status_history(order_id,status,note,changed_by,changed_at) VALUES(?,?,?,?,?)', [order.id, next, req.body.note || '', req.user.id, now()]);
  res.json(await get('SELECT * FROM orders WHERE id=?', [order.id]));
}));
app.post('/api/orders/:id/payments', auth, asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, false);
  const order = await get('SELECT * FROM orders WHERE id=? AND branch_id=?', [req.params.id, branchId]);
  const amount = money(req.body.amount);
  if (!order) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
  if (amount <= 0 || amount > order.total - order.paid_amount) return res.status(400).json({ error: 'Nominal melebihi sisa tagihan atau tidak valid.' });
  await run('BEGIN IMMEDIATE');
  try {
    await run('INSERT INTO payments(order_id,amount,method,reference,paid_at,created_by) VALUES(?,?,?,?,?,?)', [order.id, amount, req.body.method || 'Tunai', req.body.reference || '', now(), req.user.id]);
    await run('UPDATE orders SET paid_amount=paid_amount+?,updated_at=? WHERE id=?', [amount, now(), order.id]);
    await run('COMMIT');
  } catch (error) { await run('ROLLBACK'); throw error; }
  res.status(201).json(await get('SELECT * FROM orders WHERE id=?', [order.id]));
}));

app.get('/api/inventory', auth, asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, true);
  const where = branchId ? 'WHERE i.branch_id=?' : '';
  res.json(await all('SELECT i.*,b.name AS branch_name FROM inventory_items i JOIN branches b ON b.id=i.branch_id ' + where + ' ORDER BY b.id,i.name', branchId ? [branchId] : []));
}));
app.post('/api/inventory', auth, roles('owner', 'admin'), asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, false);
  const name = String(req.body.name || '').trim(), stock = Number(req.body.stock || 0), min = Number(req.body.min_stock || 0);
  if (!name || !Number.isFinite(stock) || stock < 0 || !Number.isFinite(min) || min < 0) return res.status(400).json({ error: 'Nama atau jumlah stok tidak valid.' });
  const result = await run('INSERT INTO inventory_items(branch_id,name,unit,stock,min_stock,updated_at) VALUES(?,?,?,?,?,?)', [branchId, name, req.body.unit || 'pcs', stock, min, now()]);
  res.status(201).json(await get('SELECT * FROM inventory_items WHERE id=?', [result.id]));
}));
app.post('/api/inventory/:id/movements', auth, roles('owner', 'admin', 'operator'), asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, false);
  const item = await get('SELECT * FROM inventory_items WHERE id=? AND branch_id=?', [req.params.id, branchId]);
  const qty = Number(req.body.quantity), type = req.body.type;
  if (!item) return res.status(404).json({ error: 'Barang tidak ditemukan pada cabang aktif.' });
  if (!['masuk', 'keluar', 'penyesuaian'].includes(type) || !Number.isFinite(qty) || qty <= 0) return res.status(400).json({ error: 'Jenis/jumlah stok tidak valid.' });
  const next = type === 'masuk' ? item.stock + qty : type === 'keluar' ? item.stock - qty : qty;
  if (next < 0) return res.status(400).json({ error: 'Stok tidak mencukupi.' });
  await run('BEGIN IMMEDIATE');
  try {
    await run('INSERT INTO inventory_movements(item_id,movement_type,quantity,note,created_by,created_at) VALUES(?,?,?,?,?,?)', [item.id, type, qty, req.body.note || '', req.user.id, now()]);
    await run('UPDATE inventory_items SET stock=?,updated_at=? WHERE id=?', [next, now(), item.id]);
    await run('COMMIT');
  } catch (error) { await run('ROLLBACK'); throw error; }
  res.json(await get('SELECT * FROM inventory_items WHERE id=?', [item.id]));
}));
app.get('/api/inventory/:id/movements', auth, asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, false);
  const item = await get('SELECT id FROM inventory_items WHERE id=? AND branch_id=?', [req.params.id, branchId]);
  if (!item) return res.status(404).json({ error: 'Barang tidak ditemukan pada cabang aktif.' });
  res.json(await all('SELECT * FROM inventory_movements WHERE item_id=? ORDER BY id DESC LIMIT 100', [item.id]));
}));

app.get('/api/reports', auth, asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, true);
  const from = String(req.query.from || now().slice(0, 10));
  const to = String(req.query.to || now().slice(0, 10));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) return res.status(400).json({ error: 'Rentang tanggal tidak valid.' });
  const branchClause = branchId ? ' AND o.branch_id=?' : '';
  const args = branchId ? [from, to, branchId] : [from, to];
  const summary = await get("SELECT COUNT(*) AS order_count,COALESCE(SUM(o.total),0) AS sales,COALESCE(SUM(o.paid_amount),0) AS collected,COALESCE(SUM(o.total-o.paid_amount),0) AS receivable FROM orders o WHERE o.status!='dibatalkan' AND date(o.received_at) BETWEEN date(?) AND date(?)" + branchClause, args);
  const daily = await all('SELECT date(p.paid_at) AS day,SUM(p.amount) AS revenue FROM payments p JOIN orders o ON o.id=p.order_id WHERE date(p.paid_at) BETWEEN date(?) AND date(?)' + branchClause + ' GROUP BY date(p.paid_at) ORDER BY day', args);
  const popular = await all("SELECT i.service_name,SUM(i.quantity) AS quantity,SUM(i.total) AS revenue FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.status!='dibatalkan' AND date(o.received_at) BETWEEN date(?) AND date(?)" + branchClause + ' GROUP BY i.service_name ORDER BY revenue DESC LIMIT 10', args);
  const orders = await all("SELECT o.branch_id,b.name AS branch_name,o.order_number,o.received_at,c.name AS customer_name,o.total,o.paid_amount,o.status FROM orders o JOIN customers c ON c.id=o.customer_id JOIN branches b ON b.id=o.branch_id WHERE date(o.received_at) BETWEEN date(?) AND date(?)" + branchClause + ' ORDER BY o.id DESC LIMIT 1000', args);
  const branchSummary = branchId ? [] : await all("SELECT b.id,b.name,COUNT(o.id) AS order_count,COALESCE(SUM(CASE WHEN o.status!='dibatalkan' THEN o.total ELSE 0 END),0) AS sales,COALESCE(SUM(o.paid_amount),0) AS collected FROM branches b LEFT JOIN orders o ON o.branch_id=b.id AND date(o.received_at) BETWEEN date(?) AND date(?) GROUP BY b.id ORDER BY b.id", [from, to]);
  res.json({ from, to, summary, daily, popular, orders, branch_id: branchId, branch_summary: branchSummary });
}));

app.get('/api/settings', auth, asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, false);
  const rows = await all('SELECT key,value FROM branch_settings WHERE branch_id=?', [branchId]);
  const branch = await get('SELECT id AS branch_id,code AS branch_code,name AS branch_name,address,phone FROM branches WHERE id=?', [branchId]);
  res.json({ ...Object.fromEntries(rows.map(row => [row.key, row.value])), ...branch });
}));
app.patch('/api/settings', auth, roles('owner', 'admin'), asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, false);
  for (const key of ['store_name', 'store_address', 'store_phone', 'receipt_footer']) {
    if (req.body[key] !== undefined) await run('INSERT INTO branch_settings(branch_id,key,value) VALUES(?,?,?) ON CONFLICT(branch_id,key) DO UPDATE SET value=excluded.value', [branchId, key, String(req.body[key]).slice(0, 500)]);
  }
  const rows = await all('SELECT key,value FROM branch_settings WHERE branch_id=?', [branchId]);
  res.json(Object.fromEntries(rows.map(row => [row.key, row.value])));
}));
app.get('/api/users', auth, roles('owner'), asyncRoute(async (req, res) => res.json(await all('SELECT u.id,u.name,u.email,u.role,u.active,u.branch_id,b.name AS branch_name,u.created_at FROM users u LEFT JOIN branches b ON b.id=u.branch_id ORDER BY u.name'))));
app.post('/api/users', auth, roles('owner'), asyncRoute(async (req, res) => {
  const name = String(req.body.name || '').trim(), email = String(req.body.email || '').trim().toLowerCase(), password = String(req.body.password || ''), role = String(req.body.role || 'kasir');
  let branchId = req.body.branch_id === '' || req.body.branch_id === null || req.body.branch_id === undefined ? null : Number(req.body.branch_id);
  if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 10 || !['owner', 'admin', 'kasir', 'operator'].includes(role)) return res.status(400).json({ error: 'Data akun tidak valid. Kata sandi minimal 10 karakter.' });
  if (role !== 'owner' && (!Number.isInteger(branchId) || !(await get('SELECT id FROM branches WHERE id=? AND active=1', [branchId])))) return res.status(400).json({ error: 'Pilih cabang untuk akun selain owner.' });
  if (role === 'owner') branchId = null;
  const salt = crypto.randomBytes(16).toString('hex'), digest = crypto.scryptSync(password, salt, 64).toString('hex');
  const result = await run('INSERT INTO users(name,email,password_hash,role,active,branch_id,created_at) VALUES(?,?,?,?,1,?,?)', [name, email, salt + ':' + digest, role, branchId, now()]);
  res.status(201).json(await get('SELECT id,name,email,role,active,branch_id FROM users WHERE id=?', [result.id]));
}));
app.patch('/api/users/:id/active', auth, roles('owner'), asyncRoute(async (req, res) => {
  if (Number(req.params.id) === req.user.id) return res.status(400).json({ error: 'Akun yang sedang dipakai tidak dapat dinonaktifkan.' });
  const result = await run('UPDATE users SET active=? WHERE id=?', [req.body.active ? 1 : 0, req.params.id]);
  if (!result.changes) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
  res.json({ ok: true });
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }));
app.use((error, req, res, next) => {
  console.error(error);
  if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'Data tersebut sudah digunakan.' });
  res.status(error.status || 500).json({ error: error.status ? error.message : (process.env.NODE_ENV === 'production' ? 'Terjadi kesalahan pada server.' : error.message) });
});
app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

initDb().then(() => app.listen(PORT, '0.0.0.0', () => console.log("D'Bewok Laundry multi-branch POS berjalan pada port " + PORT))).catch(error => { console.error(error); process.exit(1); });