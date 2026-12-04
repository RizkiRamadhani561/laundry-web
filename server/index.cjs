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
app.use((req,res,next)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');next();});
const run=(sql,p=[])=>new Promise((ok,no)=>db.run(sql,p,function(e){e?no(e):ok({id:this.lastID,changes:this.changes});}));
const get=(sql,p=[])=>new Promise((ok,no)=>db.get(sql,p,(e,r)=>e?no(e):ok(r)));
const all=(sql,p=[])=>new Promise((ok,no)=>db.all(sql,p,(e,r)=>e?no(e):ok(r)));
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const now=()=>new Date().toISOString();
const money=n=>Math.max(0,Math.round(Number(n)||0));
const asyncRoute=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
const roles=(...allowed)=>(req,res,next)=>allowed.includes(req.user.role)?next():res.status(403).json({error:'Akses tidak diizinkan.'});
const statuses=['diterima','dicuci','dikeringkan','disetrika','siap_diambil','selesai','dibatalkan'];
const labels={diterima:'Diterima',dicuci:'Sedang dicuci',dikeringkan:'Dikeringkan',disetrika:'Disetrika',siap_diambil:'Siap diambil',selesai:'Selesai',dibatalkan:'Dibatalkan'};

async function init(){
 await run('PRAGMA foreign_keys=ON'); await run('PRAGMA journal_mode=WAL');
 const schema=[
 'CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,role TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS sessions(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,token_hash TEXT NOT NULL UNIQUE,expires_at TEXT NOT NULL,created_at TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY,name TEXT NOT NULL,phone TEXT,address TEXT,notes TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS services(id INTEGER PRIMARY KEY,name TEXT NOT NULL,category TEXT NOT NULL,unit TEXT NOT NULL,price INTEGER NOT NULL,duration_days INTEGER NOT NULL DEFAULT 3,description TEXT,active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,order_number TEXT NOT NULL UNIQUE,customer_id INTEGER NOT NULL REFERENCES customers(id),received_at TEXT NOT NULL,due_at TEXT,status TEXT NOT NULL,subtotal INTEGER NOT NULL,discount INTEGER NOT NULL,total INTEGER NOT NULL,paid_amount INTEGER NOT NULL DEFAULT 0,notes TEXT,created_by INTEGER REFERENCES users(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS order_items(id INTEGER PRIMARY KEY,order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,service_id INTEGER REFERENCES services(id) ON DELETE SET NULL,service_name TEXT NOT NULL,unit TEXT NOT NULL,quantity REAL NOT NULL,unit_price INTEGER NOT NULL,total INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY,order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,amount INTEGER NOT NULL,method TEXT NOT NULL,reference TEXT,paid_at TEXT NOT NULL,created_by INTEGER REFERENCES users(id))',
 'CREATE TABLE IF NOT EXISTS status_history(id INTEGER PRIMARY KEY,order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,status TEXT NOT NULL,note TEXT,changed_by INTEGER REFERENCES users(id),changed_at TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS inventory_items(id INTEGER PRIMARY KEY,name TEXT NOT NULL,unit TEXT NOT NULL,stock REAL NOT NULL DEFAULT 0,min_stock REAL NOT NULL DEFAULT 0,updated_at TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS inventory_movements(id INTEGER PRIMARY KEY,item_id INTEGER NOT NULL REFERENCES inventory_items(id),movement_type TEXT NOT NULL,quantity REAL NOT NULL,note TEXT,created_by INTEGER REFERENCES users(id),created_at TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL)'
 ];
 for(const sql of schema) await run(sql);
 if(!(await get('SELECT COUNT(*) n FROM users')).n){
  if(process.env.NODE_ENV==='production'&&!process.env.SEED_ADMIN_PASSWORD) throw new Error('SEED_ADMIN_PASSWORD wajib diisi pada production.');
  const salt=crypto.randomBytes(16).toString('hex'), pass=process.env.SEED_ADMIN_PASSWORD||'GantiPassword123!', digest=crypto.scryptSync(pass,salt,64).toString('hex');
  await run('INSERT INTO users(name,email,password_hash,role,created_at) VALUES(?,?,?,?,?)',["Pemilik D'Bewok Laundry",(process.env.SEED_ADMIN_EMAIL||'admin@dbewok.local').toLowerCase(),salt+':'+digest,'owner',now()]);
 }
 if(!(await get('SELECT COUNT(*) n FROM services')).n){
  const rows=[['Cuci Kering Reguler','Kiloan','kg',7000,3],['Cuci Setrika Reguler','Kiloan','kg',9000,3],['Setrika Saja','Kiloan','kg',6000,2],['Bed Cover','Satuan','pcs',25000,3],['Selimut','Satuan','pcs',18000,3],['Jaket','Satuan','pcs',15000,3]];
  for(const s of rows) await run('INSERT INTO services(name,category,unit,price,duration_days,description,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',[s[0],s[1],s[2],s[3],s[4],'Layanan contoh — sesuaikan tarif resmi',now(),now()]);
 }
 if(!(await get('SELECT COUNT(*) n FROM inventory_items')).n){
  for(const x of [['Detergen','kg',10,2],['Pewangi','liter',8,2],['Plastik kemasan','pcs',100,20]]) await run('INSERT INTO inventory_items(name,unit,stock,min_stock,updated_at) VALUES(?,?,?,?,?)',[...x,now()]);
 }
 for(const [k,v] of Object.entries({store_name:"D'Bewok Laundry",store_address:'',store_phone:'',receipt_footer:'Terima kasih telah menggunakan layanan kami.'})) await run('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)',[k,v]);
}
const auth=asyncRoute(async(req,res,next)=>{
 const token=(req.headers.authorization||'').replace(/^Bearer\\s+/i,'');if(!token)return res.status(401).json({error:'Silakan masuk terlebih dahulu.'});
 const u=await get('SELECT s.id sid,s.expires_at,u.id,u.name,u.email,u.role,u.active FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?',[hash(token)]);
 if(!u||new Date(u.expires_at)<new Date()||!u.active)return res.status(401).json({error:'Sesi tidak valid atau sudah berakhir.'});
 req.user=u;req.sessionId=u.sid;next();
});
app.get('/api/health',(req,res)=>res.json({ok:true,app:"D'Bewok Laundry POS"}));
app.post('/api/auth/login',asyncRoute(async(req,res)=>{
 await run('DELETE FROM sessions WHERE expires_at<?',[now()]);
 const email=String(req.body.email||'').trim().toLowerCase(),user=await get('SELECT * FROM users WHERE lower(email)=? AND active=1',[email]);
 if(!user)return res.status(401).json({error:'Email atau kata sandi tidak sesuai.'});
 const [salt,expected]=user.password_hash.split(':'),actual=crypto.scryptSync(String(req.body.password||''),salt,64).toString('hex');
 if(actual.length!==expected.length||!crypto.timingSafeEqual(Buffer.from(actual),Buffer.from(expected)))return res.status(401).json({error:'Email atau kata sandi tidak sesuai.'});
 const token=crypto.randomBytes(32).toString('hex'),expires=new Date(Date.now()+7*86400000).toISOString();
 await run('INSERT INTO sessions(user_id,token_hash,expires_at,created_at) VALUES(?,?,?,?)',[user.id,hash(token),expires,now()]);
 res.json({token,user:{id:user.id,name:user.name,email:user.email,role:user.role}});
}));
app.get('/api/auth/me',auth,(req,res)=>res.json({user:{id:req.user.id,name:req.user.name,email:req.user.email,role:req.user.role}}));
app.post('/api/auth/logout',auth,asyncRoute(async(req,res)=>{await run('DELETE FROM sessions WHERE id=?',[req.sessionId]);res.json({ok:true});}));
app.post('/api/auth/change-password',auth,asyncRoute(async(req,res)=>{
 const u=await get('SELECT password_hash FROM users WHERE id=?',[req.user.id]),[salt,expected]=u.password_hash.split(':'),actual=crypto.scryptSync(String(req.body.current_password||''),salt,64).toString('hex'),next=String(req.body.new_password||'');
 if(actual.length!==expected.length||!crypto.timingSafeEqual(Buffer.from(actual),Buffer.from(expected)))return res.status(400).json({error:'Kata sandi saat ini tidak sesuai.'});
 if(next.length<10)return res.status(400).json({error:'Kata sandi baru minimal 10 karakter.'});
 const ns=crypto.randomBytes(16).toString('hex'),nh=crypto.scryptSync(next,ns,64).toString('hex');
 await run('UPDATE users SET password_hash=? WHERE id=?',[ns+':'+nh,req.user.id]);await run('DELETE FROM sessions WHERE user_id=? AND id!=?',[req.user.id,req.sessionId]);res.json({ok:true});
}));
app.get('/api/dashboard',auth,asyncRoute(async(req,res)=>{
 const d=new Date().toISOString().slice(0,10);
 const [sales,active,ready,receivable,recent,status]=await Promise.all([
 get('SELECT COALESCE(SUM(amount),0) n FROM payments WHERE date(paid_at)=date(?)',[d]),
 get("SELECT COUNT(*) n FROM orders WHERE status NOT IN ('selesai','dibatalkan')"),
 get("SELECT COUNT(*) n FROM orders WHERE status='siap_diambil'"),
 get("SELECT COALESCE(SUM(total-paid_amount),0) n FROM orders WHERE status!='dibatalkan' AND paid_amount<total"),
 all('SELECT o.id,o.order_number,o.status,o.total,o.paid_amount,o.received_at,c.name customer_name FROM orders o JOIN customers c ON c.id=o.customer_id ORDER BY o.id DESC LIMIT 8'),
 all("SELECT status,COUNT(*) total FROM orders WHERE date(received_at)>=date('now','-6 day') GROUP BY status")
 ]);
 res.json({sales_today:sales.n,active_orders:active.n,ready_orders:ready.n,receivable:receivable.n,recent,status});
}));
app.get('/api/customers',auth,asyncRoute(async(req,res)=>{
 const q='%'+String(req.query.q||'').trim()+'%';
 res.json(await all("SELECT c.*,COUNT(o.id) order_count,COALESCE(SUM(o.total),0) lifetime_value FROM customers c LEFT JOIN orders o ON o.customer_id=c.id WHERE c.name LIKE ? OR COALESCE(c.phone,'') LIKE ? GROUP BY c.id ORDER BY c.name",[q,q]));
}));
app.post('/api/customers',auth,asyncRoute(async(req,res)=>{
 const name=String(req.body.name||'').trim();if(!name)return res.status(400).json({error:'Nama pelanggan wajib diisi.'});
 const r=await run('INSERT INTO customers(name,phone,address,notes,created_at,updated_at) VALUES(?,?,?,?,?,?)',[name,req.body.phone||'',req.body.address||'',req.body.notes||'',now(),now()]);
 res.status(201).json(await get('SELECT * FROM customers WHERE id=?',[r.id]));
}));
app.patch('/api/customers/:id',auth,asyncRoute(async(req,res)=>{
 const c=await get('SELECT * FROM customers WHERE id=?',[req.params.id]);if(!c)return res.status(404).json({error:'Pelanggan tidak ditemukan.'});
 const v={name:req.body.name??c.name,phone:req.body.phone??c.phone,address:req.body.address??c.address,notes:req.body.notes??c.notes};
 await run('UPDATE customers SET name=?,phone=?,address=?,notes=?,updated_at=? WHERE id=?',[v.name,v.phone,v.address,v.notes,now(),c.id]);res.json(await get('SELECT * FROM customers WHERE id=?',[c.id]));
}));
app.get('/api/services',auth,asyncRoute(async(req,res)=>res.json(await all('SELECT * FROM services ORDER BY category,name'))));
app.post('/api/services',auth,roles('owner','admin'),asyncRoute(async(req,res)=>{
 const name=String(req.body.name||'').trim(),unit=String(req.body.unit||'kg'),price=money(req.body.price);
 if(!name||!['kg','pcs','paket'].includes(unit))return res.status(400).json({error:'Nama dan satuan layanan harus valid.'});
 const r=await run('INSERT INTO services(name,category,unit,price,duration_days,description,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',[name,req.body.category||'Reguler',unit,price,Math.max(1,Number(req.body.duration_days)||3),req.body.description||'',now(),now()]);
 res.status(201).json(await get('SELECT * FROM services WHERE id=?',[r.id]));
}));
app.patch('/api/services/:id',auth,roles('owner','admin'),asyncRoute(async(req,res)=>{
 const s=await get('SELECT * FROM services WHERE id=?',[req.params.id]);if(!s)return res.status(404).json({error:'Layanan tidak ditemukan.'});
 const v={name:req.body.name??s.name,category:req.body.category??s.category,unit:req.body.unit??s.unit,price:req.body.price===undefined?s.price:money(req.body.price),duration_days:req.body.duration_days??s.duration_days,description:req.body.description??s.description,active:req.body.active===undefined?s.active:(req.body.active?1:0)};
 if(!['kg','pcs','paket'].includes(v.unit))return res.status(400).json({error:'Satuan layanan tidak valid.'});
 await run('UPDATE services SET name=?,category=?,unit=?,price=?,duration_days=?,description=?,active=?,updated_at=? WHERE id=?',[v.name,v.category,v.unit,v.price,v.duration_days,v.description,v.active,now(),s.id]);res.json(await get('SELECT * FROM services WHERE id=?',[s.id]));
}));
const orderNo=()=>{const d=new Date();return 'DB-'+d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0')+'-'+crypto.randomBytes(2).toString('hex').toUpperCase();};
app.get('/api/orders',auth,asyncRoute(async(req,res)=>{
 const q='%'+String(req.query.q||'').trim()+'%',p=[q,q,q];let where="WHERE (o.order_number LIKE ? OR c.name LIKE ? OR COALESCE(c.phone,'') LIKE ?)";
 if(req.query.status&&statuses.includes(req.query.status)){where+=' AND o.status=?';p.push(req.query.status);}
 res.json(await all('SELECT o.*,c.name customer_name,c.phone customer_phone,o.total-o.paid_amount remaining FROM orders o JOIN customers c ON c.id=o.customer_id '+where+' ORDER BY o.id DESC LIMIT 300',p));
}));
app.get('/api/orders/:id',auth,asyncRoute(async(req,res)=>{
 const o=await get('SELECT o.*,c.name customer_name,c.phone customer_phone,c.address customer_address FROM orders o JOIN customers c ON c.id=o.customer_id WHERE o.id=?',[req.params.id]);if(!o)return res.status(404).json({error:'Pesanan tidak ditemukan.'});
 const [items,payments,history]=await Promise.all([all('SELECT * FROM order_items WHERE order_id=?',[o.id]),all('SELECT * FROM payments WHERE order_id=? ORDER BY id DESC',[o.id]),all('SELECT * FROM status_history WHERE order_id=? ORDER BY id DESC',[o.id])]);
 res.json({...o,items,payments,history});
}));
app.post('/api/orders',auth,asyncRoute(async(req,res)=>{
 const items=Array.isArray(req.body.items)?req.body.items:[];if(!items.length)return res.status(400).json({error:'Tambahkan minimal satu layanan.'});
 let customerId=Number(req.body.customer_id);
 if(!customerId&&req.body.new_customer&&String(req.body.new_customer.name||'').trim()){
  const c=await run('INSERT INTO customers(name,phone,address,notes,created_at,updated_at) VALUES(?,?,?,?,?,?)',[String(req.body.new_customer.name).trim(),req.body.new_customer.phone||'',req.body.new_customer.address||'','',now(),now()]);customerId=c.id;
 }
 if(!(await get('SELECT id FROM customers WHERE id=?',[customerId])))return res.status(400).json({error:'Pilih atau masukkan pelanggan.'});
 const clean=[];
 for(const x of items){const s=await get('SELECT * FROM services WHERE id=? AND active=1',[Number(x.service_id)]),qty=Number(x.quantity);if(!s||!Number.isFinite(qty)||qty<=0||qty>9999)return res.status(400).json({error:'Layanan atau kuantitas tidak valid.'});clean.push({service_id:s.id,service_name:s.name,unit:s.unit,quantity:qty,unit_price:s.price,total:Math.round(s.price*qty)});}
 const subtotal=clean.reduce((a,x)=>a+x.total,0),discount=Math.min(subtotal,money(req.body.discount)),total=subtotal-discount,paid=Math.min(total,money(req.body.initial_payment)),received=now(),number=orderNo();
 await run('BEGIN IMMEDIATE');
 try{
  const o=await run('INSERT INTO orders(order_number,customer_id,received_at,due_at,status,subtotal,discount,total,paid_amount,notes,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',[number,customerId,received,req.body.due_at?new Date(req.body.due_at).toISOString():null,'diterima',subtotal,discount,total,paid,req.body.notes||'',req.user.id,received,received]);
  for(const x of clean)await run('INSERT INTO order_items(order_id,service_id,service_name,unit,quantity,unit_price,total) VALUES(?,?,?,?,?,?,?)',[o.id,x.service_id,x.service_name,x.unit,x.quantity,x.unit_price,x.total]);
  await run('INSERT INTO status_history(order_id,status,note,changed_by,changed_at) VALUES(?,?,?,?,?)',[o.id,'diterima','Pesanan dibuat',req.user.id,received]);
  if(paid)await run('INSERT INTO payments(order_id,amount,method,reference,paid_at,created_by) VALUES(?,?,?,?,?,?)',[o.id,paid,req.body.payment_method||'Tunai',req.body.payment_reference||'',received,req.user.id]);
  await run('COMMIT');res.status(201).json(await get('SELECT * FROM orders WHERE id=?',[o.id]));
 }catch(e){await run('ROLLBACK');throw e;}
}));
app.patch('/api/orders/:id/status',auth,asyncRoute(async(req,res)=>{
 const next=req.body.status;if(!statuses.includes(next))return res.status(400).json({error:'Status tidak dikenal.'});
 const o=await get('SELECT * FROM orders WHERE id=?',[req.params.id]);if(!o)return res.status(404).json({error:'Pesanan tidak ditemukan.'});
 if(['selesai','dibatalkan'].includes(o.status))return res.status(409).json({error:'Pesanan selesai/dibatalkan tidak dapat diubah.'});
 if(next==='selesai'&&o.paid_amount<o.total)return res.status(409).json({error:'Pesanan harus lunas sebelum ditandai selesai.'});
 if(next==='dibatalkan'&&o.paid_amount>0)return res.status(409).json({error:'Pesanan dengan pembayaran tidak dapat dibatalkan tanpa proses rekonsiliasi.'});
 await run('UPDATE orders SET status=?,updated_at=? WHERE id=?',[next,now(),o.id]);await run('INSERT INTO status_history(order_id,status,note,changed_by,changed_at) VALUES(?,?,?,?,?)',[o.id,next,req.body.note||'',req.user.id,now()]);res.json(await get('SELECT * FROM orders WHERE id=?',[o.id]));
}));
app.post('/api/orders/:id/payments',auth,asyncRoute(async(req,res)=>{
 const o=await get('SELECT * FROM orders WHERE id=?',[req.params.id]),amount=money(req.body.amount);if(!o)return res.status(404).json({error:'Pesanan tidak ditemukan.'});
 if(amount<=0||amount>o.total-o.paid_amount)return res.status(400).json({error:'Nominal melebihi sisa tagihan atau tidak valid.'});
 await run('BEGIN IMMEDIATE');try{await run('INSERT INTO payments(order_id,amount,method,reference,paid_at,created_by) VALUES(?,?,?,?,?,?)',[o.id,amount,req.body.method||'Tunai',req.body.reference||'',now(),req.user.id]);await run('UPDATE orders SET paid_amount=paid_amount+?,updated_at=? WHERE id=?',[amount,now(),o.id]);await run('COMMIT');}catch(e){await run('ROLLBACK');throw e;}
 res.status(201).json(await get('SELECT * FROM orders WHERE id=?',[o.id]));
}));
app.get('/api/inventory',auth,asyncRoute(async(req,res)=>res.json(await all('SELECT * FROM inventory_items ORDER BY name'))));
app.post('/api/inventory',auth,roles('owner','admin'),asyncRoute(async(req,res)=>{
 const name=String(req.body.name||'').trim(),stock=Number(req.body.stock||0),min=Number(req.body.min_stock||0);if(!name||!Number.isFinite(stock)||stock<0||!Number.isFinite(min)||min<0)return res.status(400).json({error:'Nama atau jumlah stok tidak valid.'});
 const r=await run('INSERT INTO inventory_items(name,unit,stock,min_stock,updated_at) VALUES(?,?,?,?,?)',[name,req.body.unit||'pcs',stock,min,now()]);res.status(201).json(await get('SELECT * FROM inventory_items WHERE id=?',[r.id]));
}));
app.post('/api/inventory/:id/movements',auth,roles('owner','admin','operator'),asyncRoute(async(req,res)=>{
 const item=await get('SELECT * FROM inventory_items WHERE id=?',[req.params.id]),qty=Number(req.body.quantity),type=req.body.type;if(!item)return res.status(404).json({error:'Barang tidak ditemukan.'});
 if(!['masuk','keluar','penyesuaian'].includes(type)||!Number.isFinite(qty)||qty<=0)return res.status(400).json({error:'Jenis/jumlah stok tidak valid.'});
 const next=type==='masuk'?item.stock+qty:type==='keluar'?item.stock-qty:qty;if(next<0)return res.status(400).json({error:'Stok tidak mencukupi.'});
 await run('BEGIN IMMEDIATE');try{await run('INSERT INTO inventory_movements(item_id,movement_type,quantity,note,created_by,created_at) VALUES(?,?,?,?,?,?)',[item.id,type,qty,req.body.note||'',req.user.id,now()]);await run('UPDATE inventory_items SET stock=?,updated_at=? WHERE id=?',[next,now(),item.id]);await run('COMMIT');}catch(e){await run('ROLLBACK');throw e;}
 res.json(await get('SELECT * FROM inventory_items WHERE id=?',[item.id]));
}));
app.get('/api/inventory/:id/movements',auth,asyncRoute(async(req,res)=>res.json(await all('SELECT * FROM inventory_movements WHERE item_id=? ORDER BY id DESC LIMIT 50',[req.params.id]))));
app.get('/api/reports',auth,asyncRoute(async(req,res)=>{
 const from=String(req.query.from||new Date().toISOString().slice(0,10)),to=String(req.query.to||new Date().toISOString().slice(0,10));
 const [summary,daily,popular,orders]=await Promise.all([
 get("SELECT COUNT(*) order_count,COALESCE(SUM(total),0) sales,COALESCE(SUM(paid_amount),0) collected,COALESCE(SUM(total-paid_amount),0) receivable FROM orders WHERE status!='dibatalkan' AND date(received_at) BETWEEN date(?) AND date(?)",[from,to]),
 all('SELECT date(p.paid_at) day,SUM(p.amount) revenue FROM payments p WHERE date(p.paid_at) BETWEEN date(?) AND date(?) GROUP BY date(p.paid_at) ORDER BY day',[from,to]),
 all("SELECT i.service_name,SUM(i.quantity) quantity,SUM(i.total) revenue FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.status!='dibatalkan' AND date(o.received_at) BETWEEN date(?) AND date(?) GROUP BY i.service_name ORDER BY revenue DESC LIMIT 10",[from,to]),
 all('SELECT o.order_number,o.received_at,c.name customer_name,o.total,o.paid_amount,o.status FROM orders o JOIN customers c ON c.id=o.customer_id WHERE date(o.received_at) BETWEEN date(?) AND date(?) ORDER BY o.id DESC LIMIT 500',[from,to])
 ]);
 res.json({from,to,summary,daily,popular,orders});
}));
app.get('/api/settings',auth,asyncRoute(async(req,res)=>{const rows=await all('SELECT key,value FROM settings');res.json(Object.fromEntries(rows.map(x=>[x.key,x.value])));}));
app.patch('/api/settings',auth,roles('owner','admin'),asyncRoute(async(req,res)=>{
 for(const k of ['store_name','store_address','store_phone','receipt_footer'])if(req.body[k]!==undefined)await run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[k,String(req.body[k]).slice(0,500)]);
 const rows=await all('SELECT key,value FROM settings');res.json(Object.fromEntries(rows.map(x=>[x.key,x.value])));
}));
app.get('/api/users',auth,roles('owner'),asyncRoute(async(req,res)=>res.json(await all('SELECT id,name,email,role,active,created_at FROM users ORDER BY name'))));
app.post('/api/users',auth,roles('owner'),asyncRoute(async(req,res)=>{
 const name=String(req.body.name||'').trim(),email=String(req.body.email||'').trim().toLowerCase(),pass=String(req.body.password||''),role=String(req.body.role||'kasir');
 if(!name||!/^\\S+@\\S+\\.\\S+$/.test(email)||pass.length<10||!['owner','admin','kasir','operator'].includes(role))return res.status(400).json({error:'Data akun tidak valid. Kata sandi minimal 10 karakter.'});
 const salt=crypto.randomBytes(16).toString('hex'),digest=crypto.scryptSync(pass,salt,64).toString('hex'),r=await run('INSERT INTO users(name,email,password_hash,role,created_at) VALUES(?,?,?,?,?)',[name,email,salt+':'+digest,role,now()]);res.status(201).json(await get('SELECT id,name,email,role,active FROM users WHERE id=?',[r.id]));
}));
app.patch('/api/users/:id/active',auth,roles('owner'),asyncRoute(async(req,res)=>{
 if(Number(req.params.id)===req.user.id)return res.status(400).json({error:'Akun yang sedang dipakai tidak dapat dinonaktifkan.'});
 await run('UPDATE users SET active=? WHERE id=?',[req.body.active?1:0,req.params.id]);res.json({ok:true});
}));
app.use('/api',(req,res)=>res.status(404).json({error:'Endpoint tidak ditemukan.'}));
app.use((err,req,res,next)=>{console.error(err);if(err.code==='SQLITE_CONSTRAINT_UNIQUE')return res.status(409).json({error:'Data tersebut sudah digunakan.'});res.status(500).json({error:process.env.NODE_ENV==='production'?'Terjadi kesalahan pada server.':err.message});});
app.use(express.static(path.join(__dirname,'..','public')));
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'..','public','index.html')));
init().then(()=>app.listen(PORT,'0.0.0.0',()=>console.log("D'Bewok Laundry POS berjalan pada port "+PORT))).catch(e=>{console.error(e);process.exit(1);});
