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
    'CREATE TABLE IF NOT EXISTS branch_settings(branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(branch_id,key))',
    'CREATE TABLE IF NOT EXISTS wa_message_logs(id INTEGER PRIMARY KEY,order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,event_key TEXT NOT NULL,to_phone TEXT NOT NULL,status TEXT NOT NULL,provider_message_id TEXT,error_message TEXT,attempt_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,UNIQUE(order_id,event_key))'
  ];
  for (const sql of schema) await run(sql);
  for (const b of branchSeeds) await run('INSERT OR IGNORE INTO branches(code,name,address,phone,active,created_at,updated_at) VALUES(?,?,?,?,1,?,?)', [b.code, b.name, b.address, b.phone, now(), now()]);
  await ensureColumn('users', 'branch_id', 'INTEGER REFERENCES branches(id)');
  await ensureColumn('services', 'branch_id', 'INTEGER REFERENCES branches(id)');
  await ensureColumn('orders', 'branch_id', 'INTEGER REFERENCES branches(id)');
  await ensureColumn('inventory_items', 'branch_id', 'INTEGER REFERENCES branches(id)');
  await ensureColumn('customers', 'whatsapp_opt_in', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('customers', 'whatsapp_opt_in_at', 'TEXT');
  await ensureColumn('orders', 'ready_at', 'TEXT');
  await ensureColumn('orders', 'pickup_policy_accepted', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('orders', 'pickup_policy_version', 'TEXT');
  await ensureColumn('orders', 'pickup_policy_accepted_at', 'TEXT');
  await ensureColumn('orders', 'storage_fee_amount', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('orders', 'pickup_policy_grace_days', 'INTEGER');
  await ensureColumn('orders', 'pickup_policy_fee_enabled', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('orders', 'pickup_policy_fee_daily', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('orders', 'pickup_policy_fee_max', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('orders', 'pickup_policy_terms', 'TEXT');
  await run('UPDATE services SET branch_id=1 WHERE branch_id IS NULL');
  await run('UPDATE orders SET branch_id=1 WHERE branch_id IS NULL');
  await run('UPDATE inventory_items SET branch_id=1 WHERE branch_id IS NULL');
  await run("UPDATE orders SET ready_at=COALESCE((SELECT MAX(sh.changed_at) FROM status_history sh WHERE sh.order_id=orders.id AND sh.status='siap_diambil'),updated_at) WHERE status='siap_diambil' AND ready_at IS NULL");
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
    const defaults = { store_name: branchSeeds[branch.id - 1]?.name || "D'Bewok Laundry", store_address: branchSeeds[branch.id - 1]?.address || '', store_phone: branchSeeds[branch.id - 1]?.phone || '', receipt_footer: 'Terima kasih telah menggunakan layanan kami.', pickup_grace_days: '30', storage_fee_enabled: '0', storage_fee_daily: '0', storage_fee_max: '0', pickup_policy_version: '2026-12-v1' };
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


function normalizeWhatsAppNumber(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = '62' + digits.slice(1);
  else if (digits.startsWith('8')) digits = '62' + digits;
  return digits;
}
function whatsappConfig() {
  return { version: process.env.WHATSAPP_GRAPH_API_VERSION, phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID, token: process.env.WHATSAPP_ACCESS_TOKEN, language: process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'id' };
}
function whatsappConfigured() {
  const c = whatsappConfig();
  return Boolean(c.version && c.phoneNumberId && c.token);
}
function whatsappTemplateName(eventKey) {
  return ({
    order_received: process.env.WHATSAPP_TEMPLATE_ORDER_RECEIVED,
    order_status: process.env.WHATSAPP_TEMPLATE_ORDER_STATUS,
    order_ready: process.env.WHATSAPP_TEMPLATE_ORDER_READY,
    payment_received: process.env.WHATSAPP_TEMPLATE_PAYMENT_RECEIVED,
    pickup_reminder: process.env.WHATSAPP_TEMPLATE_PICKUP_REMINDER
  })[eventKey] || '';
}
async function sendWhatsAppTemplateRaw(to, templateName, params) {
  const config = whatsappConfig();
  if (!config.version || !config.phoneNumberId || !config.token) throw fail(503, 'WhatsApp Cloud API belum dikonfigurasi.');
  if (!templateName) throw fail(503, 'Nama template WhatsApp belum diatur atau belum disetujui Meta.');
  const recipient = normalizeWhatsAppNumber(to);
  if (recipient.length < 8) throw fail(400, 'Nomor WhatsApp pelanggan tidak valid. Gunakan format internasional, misalnya 62812xxxxxxx.');
  const response = await fetch('https://graph.facebook.com/' + config.version + '/' + config.phoneNumberId + '/messages', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + config.token, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', recipient_type: 'individual', to: recipient, type: 'template',
      template: { name: templateName, language: { code: config.language }, components: [{ type: 'body', parameters: params.map(value => ({ type: 'text', text: String(value ?? '-') })) }] }
    }),
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw fail(502, data.error?.message || 'Meta WhatsApp API menolak permintaan pesan.');
  return data.messages?.[0]?.id || null;
}
function displayDate(value) {
  if (!value) return 'sesuai konfirmasi cabang';
  return new Date(value).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
}
async function sendOrderWhatsAppEvent(orderId, branchId, eventKey, extra = {}) {
  const row = await get('SELECT o.*,c.id AS customer_id,c.name AS customer_name,c.phone,c.whatsapp_opt_in,b.name AS branch_name,b.phone AS branch_phone FROM orders o JOIN customers c ON c.id=o.customer_id JOIN branches b ON b.id=o.branch_id WHERE o.id=? AND o.branch_id=?', [orderId, branchId]);
  if (!row) return { status: 'not_found' };
  const existing = await get('SELECT * FROM wa_message_logs WHERE order_id=? AND event_key=?', [orderId, eventKey]);
  if (existing && ['submitted', 'skipped_no_consent'].includes(existing.status)) return { status: existing.status };
  const toPhone = normalizeWhatsAppNumber(row.phone);
  if (existing) await run('UPDATE wa_message_logs SET status=?,error_message=NULL,attempt_count=attempt_count+1,updated_at=? WHERE id=?', ['pending', now(), existing.id]);
  else await run('INSERT INTO wa_message_logs(order_id,customer_id,branch_id,event_key,to_phone,status,attempt_count,created_at,updated_at) VALUES(?,?,?,?,?,?,1,?,?)', [orderId, row.customer_id, branchId, eventKey, toPhone || '-', 'pending', now(), now()]);
  const log = existing || await get('SELECT * FROM wa_message_logs WHERE order_id=? AND event_key=?', [orderId, eventKey]);
  if (!row.whatsapp_opt_in) {
    await run('UPDATE wa_message_logs SET status=?,error_message=?,updated_at=? WHERE id=?', ['skipped_no_consent', 'Pelanggan belum menyetujui notifikasi WhatsApp.', now(), log.id]);
    return { status: 'skipped_no_consent' };
  }
  const templateKey = ['order_status', 'order_ready', 'payment_received', 'pickup_reminder'].find(prefix => eventKey === prefix || eventKey.startsWith(prefix + '_')) || eventKey;
  const stageMatch = eventKey.match(/_(\d+)d$/);
  const reminderDays = Number(extra.days || stageMatch?.[1] || 30);
  const paramsByEvent = {
    order_received: [row.customer_name, row.order_number, row.branch_name, displayDate(row.due_at), money(row.total)],
    order_status: [row.customer_name, row.order_number, row.branch_name, extra.status_label || 'diperbarui'],
    order_ready: [row.customer_name, row.order_number, row.branch_name, displayDate(row.ready_at), money(Math.max(0, row.total - row.paid_amount))],
    payment_received: [row.customer_name, row.order_number, row.branch_name, money(extra.amount || 0), money(Math.max(0, row.total - row.paid_amount))],
    pickup_reminder: [row.customer_name, row.order_number, row.branch_name, String(reminderDays), row.branch_phone || 'hubungi cabang']
  };
  try {
    const messageId = await sendWhatsAppTemplateRaw(row.phone, whatsappTemplateName(templateKey), paramsByEvent[templateKey] || []);
    await run('UPDATE wa_message_logs SET status=?,provider_message_id=?,error_message=NULL,updated_at=? WHERE id=?', ['submitted', messageId, now(), log.id]);
    return { status: 'submitted', message_id: messageId };
  } catch (error) {
    await run('UPDATE wa_message_logs SET status=?,error_message=?,updated_at=? WHERE id=?', ['failed', String(error.message || error).slice(0, 500), now(), log.id]);
    return { status: 'failed', error: error.message || String(error) };
  }
}
async function scanUnclaimedOrders() {
  if (!whatsappConfigured()) return;
  const rows = await all("SELECT id,branch_id,ready_at FROM orders WHERE status='siap_diambil' AND ready_at IS NOT NULL");
  const stages = [3, 7, 14, 30, 45, 60, 90];
  for (const order of rows) {
    const days = Math.floor((Date.now() - new Date(order.ready_at).getTime()) / 86400000);
    if (days < stages[0]) continue;
    const stage = stages.filter(n => days >= n).pop();
    await sendOrderWhatsAppEvent(order.id, order.branch_id, 'pickup_reminder_' + stage + 'd', { days: stage });
  }
}

app.get('/api/health', (req, res) => res.json({ ok: true, app: "D'Bewok Laundry POS", branch_mode: 'multi-branch', whatsapp_configured: whatsappConfigured() }));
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
  const branchDefaults = { store_name: name, store_address: branch.address || '', store_phone: branch.phone || '', receipt_footer: 'Terima kasih telah menggunakan layanan kami.', pickup_grace_days: '30', storage_fee_enabled: '0', storage_fee_daily: '0', storage_fee_max: '0', pickup_policy_version: '2026-12-v1' };
  for (const [key, value] of Object.entries(branchDefaults)) await run('INSERT OR IGNORE INTO branch_settings(branch_id,key,value) VALUES(?,?,?)', [branch.id, key, value]);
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
  const optIn = req.body.whatsapp_opt_in === true || req.body.whatsapp_opt_in === 1 || req.body.whatsapp_opt_in === '1';
  const result = await run('INSERT INTO customers(name,phone,address,notes,whatsapp_opt_in,whatsapp_opt_in_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)', [name, req.body.phone || '', req.body.address || '', req.body.notes || '', optIn ? 1 : 0, optIn ? now() : null, now(), now()]);
  res.status(201).json(await get('SELECT * FROM customers WHERE id=?', [result.id]));
}));
app.patch('/api/customers/:id', auth, asyncRoute(async (req, res) => {
  const customer = await get('SELECT * FROM customers WHERE id=?', [req.params.id]);
  if (!customer) return res.status(404).json({ error: 'Pelanggan tidak ditemukan.' });
  const optInSpecified = Object.prototype.hasOwnProperty.call(req.body, 'whatsapp_opt_in');
  const optIn = optInSpecified ? (req.body.whatsapp_opt_in === true || req.body.whatsapp_opt_in === 1 || req.body.whatsapp_opt_in === '1' ? 1 : 0) : customer.whatsapp_opt_in;
  const v = { name: req.body.name ?? customer.name, phone: req.body.phone ?? customer.phone, address: req.body.address ?? customer.address, notes: req.body.notes ?? customer.notes };
  await run('UPDATE customers SET name=?,phone=?,address=?,notes=?,whatsapp_opt_in=?,whatsapp_opt_in_at=?,updated_at=? WHERE id=?', [v.name, v.phone, v.address, v.notes, optIn, optIn ? (customer.whatsapp_opt_in_at || now()) : null, now(), customer.id]);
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
  const order = await get('SELECT o.*,c.name AS customer_name,c.phone AS customer_phone,c.address AS customer_address,c.whatsapp_opt_in AS customer_whatsapp_opt_in,b.name AS branch_name,b.code AS branch_code FROM orders o JOIN customers c ON c.id=o.customer_id JOIN branches b ON b.id=o.branch_id WHERE o.id=?' + where, args);
  if (!order) return res.status(404).json({ error: 'Pesanan tidak ditemukan pada cakupan cabang aktif.' });
  const [items, payments, history] = await Promise.all([
    all('SELECT * FROM order_items WHERE order_id=?', [order.id]),
    all('SELECT * FROM payments WHERE order_id=? ORDER BY id DESC', [order.id]),
    all('SELECT * FROM status_history WHERE order_id=? ORDER BY id DESC', [order.id])
  ]);
  const days_since_ready = order.ready_at ? Math.max(0, Math.floor((Date.now() - new Date(order.ready_at).getTime()) / 86400000)) : null;
  const settings = await all('SELECT key,value FROM branch_settings WHERE branch_id=? AND key IN (?,?,?,?)', [order.branch_id, 'pickup_grace_days', 'storage_fee_enabled', 'storage_fee_daily', 'storage_fee_max']);
  const config = Object.fromEntries(settings.map(item => [item.key, item.value]));
  const grace = Math.max(1, Number(order.pickup_policy_accepted ? order.pickup_policy_grace_days : config.pickup_grace_days || 30));
  const suggested_storage_fee = order.pickup_policy_accepted && order.pickup_policy_fee_enabled === 1 && days_since_ready > grace
    ? Math.min(money(order.pickup_policy_fee_max), money(order.pickup_policy_fee_daily) * (days_since_ready - grace))
    : 0;
  res.json({ ...order, items, payments, history, days_since_ready, grace_days: grace, suggested_storage_fee });
}));
app.post('/api/orders', auth, asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, false);
  const branch = await get('SELECT code FROM branches WHERE id=?', [branchId]);
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) return res.status(400).json({ error: 'Tambahkan minimal satu layanan.' });
  let customerId = Number(req.body.customer_id);
  if (!customerId && req.body.new_customer && String(req.body.new_customer.name || '').trim()) {
    const newOptIn = req.body.new_customer.whatsapp_opt_in === true || req.body.new_customer.whatsapp_opt_in === 1 || req.body.new_customer.whatsapp_opt_in === '1';
    const c = await run('INSERT INTO customers(name,phone,address,notes,whatsapp_opt_in,whatsapp_opt_in_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)', [String(req.body.new_customer.name).trim(), req.body.new_customer.phone || '', req.body.new_customer.address || '', '', newOptIn ? 1 : 0, newOptIn ? now() : null, now(), now()]);
    customerId = c.id;
  }
  if (customerId && (req.body.whatsapp_opt_in === true || req.body.whatsapp_opt_in === 1 || req.body.whatsapp_opt_in === '1')) await run('UPDATE customers SET whatsapp_opt_in=1,whatsapp_opt_in_at=COALESCE(whatsapp_opt_in_at,?) WHERE id=?', [now(), customerId]);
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
  const policyRows = await all('SELECT key,value FROM branch_settings WHERE branch_id=? AND key IN (?,?,?,?)', [branchId, 'pickup_policy_version', 'pickup_grace_days', 'storage_fee_enabled', 'storage_fee_daily']);
  const policyConfig = Object.fromEntries(policyRows.map(item => [item.key, item.value]));
  const policySettings = await get("SELECT value FROM branch_settings WHERE branch_id=? AND key='storage_fee_max'", [branchId]);
  const policyAccepted = req.body.pickup_policy_accepted === true || req.body.pickup_policy_accepted === 1 || req.body.pickup_policy_accepted === '1';
  const policyVersion = policyAccepted ? (policyConfig.pickup_policy_version || '2026-12-v1') : null;
  const policyGraceDays = Math.max(1, Number(policyConfig.pickup_grace_days || 30));
  const policyFeeEnabled = policyConfig.storage_fee_enabled === '1' ? 1 : 0;
  const policyFeeDaily = money(policyConfig.storage_fee_daily || 0);
  const policyFeeMax = money(policySettings?.value || 0);
  const policyTerms = policyAccepted
    ? 'Masa tenggang ' + policyGraceDays + ' hari sejak status Siap Diambil; biaya penyimpanan ' + (policyFeeEnabled ? money(policyFeeDaily) + ' per hari, maksimum ' + money(policyFeeMax) : 'nonaktif') + '; barang tidak otomatis dialihkan kepemilikannya.'
    : null;
  await run('BEGIN IMMEDIATE');
  try {
    const result = await run('INSERT INTO orders(branch_id,order_number,customer_id,received_at,due_at,status,subtotal,discount,total,paid_amount,notes,created_by,pickup_policy_accepted,pickup_policy_version,pickup_policy_accepted_at,pickup_policy_grace_days,pickup_policy_fee_enabled,pickup_policy_fee_daily,pickup_policy_fee_max,pickup_policy_terms,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', [branchId, number, customerId, received, req.body.due_at ? new Date(req.body.due_at).toISOString() : null, 'diterima', subtotal, discount, total, paid, req.body.notes || '', req.user.id, policyAccepted ? 1 : 0, policyVersion, policyAccepted ? received : null, policyAccepted ? policyGraceDays : null, policyAccepted ? policyFeeEnabled : 0, policyAccepted ? policyFeeDaily : 0, policyAccepted ? policyFeeMax : 0, policyTerms, received, received]);
    for (const item of clean) await run('INSERT INTO order_items(order_id,service_id,service_name,unit,quantity,unit_price,total) VALUES(?,?,?,?,?,?,?)', [result.id, item.service_id, item.service_name, item.unit, item.quantity, item.unit_price, item.total]);
    await run('INSERT INTO status_history(order_id,status,note,changed_by,changed_at) VALUES(?,?,?,?,?)', [result.id, 'diterima', 'Pesanan dibuat', req.user.id, received]);
    if (paid) await run('INSERT INTO payments(order_id,amount,method,reference,paid_at,created_by) VALUES(?,?,?,?,?,?)', [result.id, paid, req.body.payment_method || 'Tunai', req.body.payment_reference || '', received, req.user.id]);
    await run('COMMIT');
    await sendOrderWhatsAppEvent(result.id, branchId, 'order_received');
    if (paid > 0) {
      const initialPayment = await get('SELECT id FROM payments WHERE order_id=? ORDER BY id DESC LIMIT 1', [result.id]);
      if (initialPayment) await sendOrderWhatsAppEvent(result.id, branchId, 'payment_received_' + initialPayment.id, { amount: paid });
    }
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
  const changedAt = now();
  await run('UPDATE orders SET status=?,ready_at=?,updated_at=? WHERE id=? AND branch_id=?', [next, next === 'siap_diambil' ? changedAt : null, changedAt, order.id, branchId]);
  await run('INSERT INTO status_history(order_id,status,note,changed_by,changed_at) VALUES(?,?,?,?,?)', [order.id, next, req.body.note || '', req.user.id, changedAt]);
  if (next === 'siap_diambil') await sendOrderWhatsAppEvent(order.id, branchId, 'order_ready_' + changedAt.replace(/\D/g, ''));
  else await sendOrderWhatsAppEvent(order.id, branchId, 'order_status_' + next, { status_label: ({diterima:'Diterima',dicuci:'Sedang dicuci',dikeringkan:'Dikeringkan',disetrika:'Disetrika',selesai:'Selesai',dibatalkan:'Dibatalkan'})[next] || next });
  res.json(await get('SELECT * FROM orders WHERE id=?', [order.id]));
}));
app.post('/api/orders/:id/payments', auth, asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, false);
  const order = await get('SELECT * FROM orders WHERE id=? AND branch_id=?', [req.params.id, branchId]);
  const amount = money(req.body.amount);
  if (!order) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
  if (amount <= 0 || amount > order.total - order.paid_amount) return res.status(400).json({ error: 'Nominal melebihi sisa tagihan atau tidak valid.' });
  let paymentId;
  await run('BEGIN IMMEDIATE');
  try {
    const payment = await run('INSERT INTO payments(order_id,amount,method,reference,paid_at,created_by) VALUES(?,?,?,?,?,?)', [order.id, amount, req.body.method || 'Tunai', req.body.reference || '', now(), req.user.id]);
    paymentId = payment.id;
    await run('UPDATE orders SET paid_amount=paid_amount+?,updated_at=? WHERE id=?', [amount, now(), order.id]);
    await run('COMMIT');
  } catch (error) { await run('ROLLBACK'); throw error; }
  await sendOrderWhatsAppEvent(order.id, branchId, 'payment_received_' + paymentId, { amount });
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


app.get('/api/unclaimed', auth, asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, true);
  const where = branchId ? ' AND o.branch_id=?' : '';
  const rows = await all("SELECT o.id,o.branch_id,o.order_number,o.customer_id,o.received_at,o.ready_at,o.due_at,o.total,o.paid_amount,o.storage_fee_amount,o.pickup_policy_accepted,o.pickup_policy_grace_days,o.pickup_policy_fee_enabled,o.pickup_policy_fee_daily,o.pickup_policy_fee_max,o.pickup_policy_terms,o.status,c.name AS customer_name,c.phone AS customer_phone,c.whatsapp_opt_in,b.name AS branch_name,(SELECT value FROM branch_settings bs WHERE bs.branch_id=o.branch_id AND bs.key='pickup_grace_days') AS pickup_grace_days,(SELECT value FROM branch_settings bs WHERE bs.branch_id=o.branch_id AND bs.key='storage_fee_enabled') AS storage_fee_enabled,(SELECT value FROM branch_settings bs WHERE bs.branch_id=o.branch_id AND bs.key='storage_fee_daily') AS storage_fee_daily,(SELECT value FROM branch_settings bs WHERE bs.branch_id=o.branch_id AND bs.key='storage_fee_max') AS storage_fee_max FROM orders o JOIN customers c ON c.id=o.customer_id JOIN branches b ON b.id=o.branch_id WHERE o.status='siap_diambil' AND o.ready_at IS NOT NULL" + where + ' ORDER BY o.ready_at ASC', branchId ? [branchId] : []);
  const mapped = rows.map(row => {
    const days = Math.max(0, Math.floor((Date.now() - new Date(row.ready_at).getTime()) / 86400000));
    const grace = Math.max(1, Number(row.pickup_policy_accepted ? row.pickup_policy_grace_days : row.pickup_grace_days || 30));
    const enabled = row.pickup_policy_accepted === 1 && row.pickup_policy_fee_enabled === 1;
    const suggested = enabled && days > grace ? Math.min(money(row.pickup_policy_fee_max), money(row.pickup_policy_fee_daily) * (days - grace)) : 0;
    return { ...row, days_since_ready: days, grace_days: grace, suggested_storage_fee: suggested, follow_up_required: days >= grace };
  });
  res.json(mapped.filter(row => row.follow_up_required));
}));
app.patch('/api/orders/:id/storage-fee', auth, roles('owner', 'admin'), asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, false);
  const order = await get('SELECT * FROM orders WHERE id=? AND branch_id=?', [req.params.id, branchId]);
  if (!order) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
  if (order.status !== 'siap_diambil' || !order.ready_at) return res.status(409).json({ error: 'Biaya penyimpanan hanya dapat ditinjau untuk pesanan siap diambil.' });
  if (!order.pickup_policy_accepted) return res.status(409).json({ error: 'Tidak ada persetujuan ketentuan penyimpanan pada transaksi ini.' });
  const grace = Math.max(1, Number(order.pickup_policy_grace_days || 30));
  const days = Math.max(0, Math.floor((Date.now() - new Date(order.ready_at).getTime()) / 86400000));
  if (days <= grace) return res.status(409).json({ error: 'Masa tenggang pengambilan belum terlampaui.' });
  if (order.pickup_policy_fee_enabled !== 1) return res.status(409).json({ error: 'Ketentuan yang disetujui pada transaksi ini tidak mengaktifkan biaya penyimpanan.' });
  const amount = money(req.body.amount), daily = money(order.pickup_policy_fee_daily), maximum = money(order.pickup_policy_fee_max);
  const suggested = Math.min(maximum, daily * Math.max(0, days - grace));
  const reason = String(req.body.reason || '').trim();
  if (!reason || amount <= 0 || amount > suggested) return res.status(400).json({ error: 'Nominal harus lebih dari nol, tidak melebihi estimasi sistem, dan disertai alasan.' });
  const difference = amount - money(order.storage_fee_amount);
  await run('UPDATE orders SET storage_fee_amount=?,total=MAX(0,total+?),updated_at=? WHERE id=? AND branch_id=?', [amount, difference, now(), order.id, branchId]);
  await run('INSERT INTO status_history(order_id,status,note,changed_by,changed_at) VALUES(?,?,?,?,?)', [order.id, order.status, 'Biaya penyimpanan ditetapkan pengelola sebesar Rp' + amount + '. Alasan: ' + reason, req.user.id, now()]);
  res.json(await get('SELECT * FROM orders WHERE id=?', [order.id]));
}));
app.get('/api/whatsapp/status', auth, roles('owner'), (req, res) => {
  res.json({
    configured: whatsappConfigured(),
    phone_number_id_present: Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID),
    access_token_present: Boolean(process.env.WHATSAPP_ACCESS_TOKEN),
    graph_api_version_present: Boolean(process.env.WHATSAPP_GRAPH_API_VERSION),
    templates: {
      order_received: Boolean(process.env.WHATSAPP_TEMPLATE_ORDER_RECEIVED),
      order_status: Boolean(process.env.WHATSAPP_TEMPLATE_ORDER_STATUS),
      order_ready: Boolean(process.env.WHATSAPP_TEMPLATE_ORDER_READY),
      payment_received: Boolean(process.env.WHATSAPP_TEMPLATE_PAYMENT_RECEIVED),
      pickup_reminder: Boolean(process.env.WHATSAPP_TEMPLATE_PICKUP_REMINDER)
    }
  });
});
app.post('/api/whatsapp/test', auth, roles('owner'), asyncRoute(async (req, res) => {
  if (req.body.confirm_test_recipient !== true) return res.status(400).json({ error: 'Konfirmasikan bahwa nomor tujuan adalah nomor yang berwenang menerima pesan uji.' });
  const messageId = await sendWhatsAppTemplateRaw(req.body.to, whatsappTemplateName('order_received'), ['Pengujian', 'DB-TEST-0001', "D'Bewok Laundry", displayDate(now()), money(0)]);
  res.json({ ok: true, provider_message_id: messageId, message: 'Permintaan pesan uji diterima oleh Meta. Status terkirim ke perangkat belum dipastikan.' });
}));
app.get('/api/whatsapp/logs', auth, roles('owner', 'admin'), asyncRoute(async (req, res) => {
  const branchId = await resolveBranch(req, true);
  const where = branchId ? 'WHERE w.branch_id=?' : '';
  res.json(await all('SELECT w.*,c.name AS customer_name,b.name AS branch_name FROM wa_message_logs w LEFT JOIN customers c ON c.id=w.customer_id LEFT JOIN branches b ON b.id=w.branch_id ' + where + ' ORDER BY w.id DESC LIMIT 200', branchId ? [branchId] : []));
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
  const currentSettings = Object.fromEntries((await all('SELECT key,value FROM branch_settings WHERE branch_id=?', [branchId])).map(row => [row.key, row.value]));
  const graceValue = req.body.pickup_grace_days ?? currentSettings.pickup_grace_days ?? '30';
  const feeEnabledValue = req.body.storage_fee_enabled ?? currentSettings.storage_fee_enabled ?? '0';
  const dailyValue = req.body.storage_fee_daily ?? currentSettings.storage_fee_daily ?? '0';
  const maximumValue = req.body.storage_fee_max ?? currentSettings.storage_fee_max ?? '0';
  const graceDays = Number(graceValue), dailyFee = Number(dailyValue), maximumFee = Number(maximumValue);
  if (!Number.isInteger(graceDays) || graceDays < 1 || graceDays > 365) return res.status(400).json({ error: 'Masa tenggang harus 1 sampai 365 hari.' });
  if (!['0', '1', 0, 1, false, true].includes(feeEnabledValue)) return res.status(400).json({ error: 'Pilihan biaya penyimpanan tidak valid.' });
  if (!Number.isSafeInteger(dailyFee) || dailyFee < 0 || !Number.isSafeInteger(maximumFee) || maximumFee < 0) return res.status(400).json({ error: 'Tarif harian dan batas maksimum harus berupa angka Rupiah positif atau nol.' });
  if (String(feeEnabledValue) === '1' && (dailyFee <= 0 || maximumFee <= 0)) return res.status(400).json({ error: 'Isi biaya harian dan batas maksimum sebelum mengaktifkan biaya penyimpanan.' });
  for (const key of ['store_name', 'store_address', 'store_phone', 'receipt_footer', 'pickup_grace_days', 'storage_fee_enabled', 'storage_fee_daily', 'storage_fee_max']) {
    if (req.body[key] !== undefined) await run('INSERT INTO branch_settings(branch_id,key,value) VALUES(?,?,?) ON CONFLICT(branch_id,key) DO UPDATE SET value=excluded.value', [branchId, key, String(req.body[key]).slice(0, 500)]);
  }
  const pickupPolicyChanged = ['pickup_grace_days', 'storage_fee_enabled', 'storage_fee_daily', 'storage_fee_max']
    .some(key => req.body[key] !== undefined && String(req.body[key]) !== String(currentSettings[key] ?? ''));
  if (pickupPolicyChanged) {
    await run('INSERT INTO branch_settings(branch_id,key,value) VALUES(?,?,?) ON CONFLICT(branch_id,key) DO UPDATE SET value=excluded.value', [branchId, 'pickup_policy_version', 'policy-' + now()]);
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

initDb().then(() => {
  app.listen(PORT, '0.0.0.0', () => console.log("D'Bewok Laundry multi-branch POS berjalan pada port " + PORT));
  scanUnclaimedOrders().catch(error => console.error('Pickup reminder scan:', error));
  setInterval(() => scanUnclaimedOrders().catch(error => console.error('Pickup reminder scan:', error)), 6 * 60 * 60 * 1000);
}).catch(error => { console.error(error); process.exit(1); });