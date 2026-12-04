const $ = id => document.getElementById(id);
const state = { token: localStorage.getItem('dbewok_token') || '', user: null, page: 'dashboard', store: {store_name:"D'Bewok Laundry"}, cart: [], services: [], customers: [], order: null, toastTimer: null };
const STATUS = {diterima:['Diterima','blue'],dicuci:['Sedang dicuci','cyan'],dikeringkan:['Dikeringkan','violet'],disetrika:['Disetrika','amber'],siap_diambil:['Siap diambil','green'],selesai:['Selesai',''],dibatalkan:['Dibatalkan','red']};
const STATUS_FLOW = ['diterima','dicuci','dikeringkan','disetrika','siap_diambil','selesai'];
const NAV_LABEL = {dashboard:'Ringkasan',pos:'Transaksi POS',orders:'Pesanan',unclaimed:'Laundry belum diambil',customers:'Pelanggan',services:'Layanan & Tarif',inventory:'Inventaris',reports:'Laporan',settings:'Pengaturan usaha',users:'Pengguna'};
function money(n){return new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(n)||0);}
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function initials(v){return String(v||'?').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();}
function date(v){if(!v)return '—';return new Date(v).toLocaleDateString('id-ID',{day:'2-digit',month:'short',year:'numeric'});}
function dateTime(v){if(!v)return '—';return new Date(v).toLocaleString('id-ID',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});}
function today(){return new Date().toISOString().slice(0,10);}
function badge(status){const x=STATUS[status]||[status||'—',''];return '<span class="tag '+x[1]+'">'+esc(x[0])+'</span>';}
function notify(msg,error){const t=$('toast');t.textContent=msg;t.className='toast show'+(error?' error':'');clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>t.className='toast',3300);}
async function api(path,opts){
 opts=opts||{};const headers={'Content-Type':'application/json'};if(state.token)headers.Authorization='Bearer '+state.token;
 const res=await fetch('/api'+path,{method:opts.method||'GET',headers,body:opts.body});
 let data={};try{data=await res.json();}catch(e){}
 if(!res.ok){if(res.status===401&&path!=='/auth/login'){state.token='';localStorage.removeItem('dbewok_token');showLogin();}throw new Error(data.error||('Permintaan gagal ('+res.status+')'));}
 return data;
}
function pageHead(kicker,title,desc,action){return '<div class="page-head"><div><small class="eyebrow">'+kicker+'</small><h1>'+title+'</h1><p>'+desc+'</p></div>'+(action||'')+'</div>';}
function btn(text,action,variant){return '<button class="btn '+(variant||'outline')+'" data-action="'+action+'">'+text+'</button>';}
function modal(title,subtitle,body,wide){$('modalRoot').innerHTML='<div class="modal-back" data-action="modal-back"><section class="modal '+(wide?'wide':'')+'"><div class="modal-head"><div><h3>'+title+'</h3><p>'+ (subtitle||'')+'</p></div><button class="btn ghost small-btn" data-action="close-modal">✕</button></div><div class="modal-body">'+body+'</div></section></div>';}
function closeModal(){$('modalRoot').innerHTML='';}
function field(label,name,type,value,extra){return '<label class="field">'+label+'<input name="'+name+'" type="'+(type||'text')+'" value="'+esc(value||'')+'" '+(extra||'')+'></label>';}
function selectField(label,name,options,value){return '<label class="field">'+label+'<select name="'+name+'">'+options.map(o=>'<option value="'+esc(o[0])+'" '+(String(value)===String(o[0])?'selected':'')+'>'+esc(o[1])+'</option>').join('')+'</select></label>';}
function tableEmpty(cols,title,detail){return '<tr><td colspan="'+cols+'"><div class="empty"><b>'+title+'</b>'+detail+'</div></td></tr>';}
function showLogin(){ $('app').hidden=true; $('login').hidden=false; $('loginError').textContent=''; }
async function showApp(user){state.user=user;$('login').hidden=true;$('app').hidden=false;document.querySelector('[data-page="users"]').hidden=user.role!=='owner';document.querySelector('[data-page="settings"]').hidden=!['owner','admin'].includes(user.role);$('userName').textContent=user.name;$('topName').textContent=user.name;$('userRole').textContent=user.role.toUpperCase();$('userInitial').textContent=initials(user.name);$('topInitial').textContent=initials(user.name);$('today').textContent=new Date().toLocaleDateString('id-ID',{weekday:'short',day:'numeric',month:'short',year:'numeric'});$('year').textContent=new Date().getFullYear();try{state.store=await api('/settings');$('storeName').textContent=state.store.store_name||"D'Bewok Laundry";}catch(e){}await go('dashboard');}
async function go(page){
 state.page=page;document.querySelectorAll('#nav [data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===page));$('crumb').textContent=NAV_LABEL[page]||page;document.querySelector('.sidebar').classList.remove('open');
 try{
  if(page==='dashboard')await dashboard();
  else if(page==='pos')await pos();
  else if(page==='orders')await orders();
  else if(page==='unclaimed')await unclaimedOrders();
  else if(page==='customers')await customers();
  else if(page==='services')await services();
  else if(page==='inventory')await inventory();
  else if(page==='reports')await reports();
  else if(page==='settings')await settings();
  else if(page==='users')await users();
 }catch(e){$('view').innerHTML='<div class="panel"><div class="empty"><b>Data tidak dapat dimuat</b>'+esc(e.message)+'</div></div>';notify(e.message,true);}
}
$('nav').addEventListener('click',e=>{const b=e.target.closest('[data-page]');if(b)go(b.dataset.page);});
$('menuToggle').addEventListener('click',()=>$('sidebar').classList.toggle('open'));
$('logout').addEventListener('click',async()=>{try{await api('/auth/logout',{method:'POST'});}catch(e){}state.token='';state.user=null;localStorage.removeItem('dbewok_token');showLogin();});
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();$('loginError').textContent='';try{const r=await api('/auth/login',{method:'POST',body:JSON.stringify({email:$('loginEmail').value,password:$('loginPassword').value})});state.token=r.token;localStorage.setItem('dbewok_token',r.token);await showApp(r.user);}catch(err){$('loginError').textContent=err.message;}});
async function init(){if(state.token){try{const r=await api('/auth/me');await showApp(r.user);return;}catch(e){state.token='';localStorage.removeItem('dbewok_token');}}showLogin();}
async function dashboard(){
 const d=await api('/dashboard'),max=Math.max(1,...d.status.map(x=>x.total));
 $('view').innerHTML=pageHead('OVERVIEW / HARI INI','Ringkasan operasional','Pantau aktivitas D’Bewok Laundry dalam satu tampilan.',btn('↻ Segarkan','refresh','outline'))+
 '<div class="stats">'+[
 ['▣','Penerimaan hari ini',money(d.sales_today),'Berdasarkan pembayaran yang tercatat',''],
 ['◉','Pesanan berjalan',d.active_orders,'Belum selesai atau dibatalkan','blue'],
 ['▤','Siap diambil',d.ready_orders,'Menunggu pelanggan','amber'],
 ['Rp','Sisa tagihan',money(d.receivable),'Akumulasi pesanan belum lunas','violet']
 ].map(x=>'<div class="stat '+x[4]+'"><div class="ico">'+x[0]+'</div><small>'+x[1]+'</small><strong>'+x[2]+'</strong><p>'+x[3]+'</p></div>').join('')+'</div>'+
 '<div class="grid-2"><section class="panel"><div class="panel-head"><div><h3>Komposisi status pesanan</h3><p>Pesanan diterima dalam 7 hari terakhir</p></div><button class="link-btn" data-page="orders">Lihat semua ↗</button></div><div class="status-list">'+(d.status.length?d.status.map(x=>'<div class="status-row"><span>'+esc(STATUS[x.status]?.[0]||x.status)+'</span><div class="bar"><i style="width:'+Math.max(5,x.total/max*100)+'%"></i></div><b>'+x.total+'</b></div>').join(''):'<div class="empty"><b>Belum ada pesanan</b>Transaksi baru akan tampil di sini.</div>')+'</div></section>'+
 '<section class="panel"><div class="panel-head"><div><h3>Akses cepat</h3><p>Aktivitas yang sering digunakan</p></div></div><div class="quick-list">'+[['＋','Buat transaksi','Input pesanan pelanggan','pos'],['▤','Kelola pesanan','Perbarui status pengerjaan','orders'],['♙','Data pelanggan','Tambah atau cari pelanggan','customers'],['▥','Lihat laporan','Ringkasan hasil usaha','reports']].map(x=>'<button data-page="'+x[3]+'"><span class="quick-icon">'+x[0]+'</span><span><b>'+x[1]+'</b><small>'+x[2]+'</small></span>›</button>').join('')+'</div></section></div>'+
 '<section class="panel panel-table"><div class="panel-head"><div><h3>Pesanan terbaru</h3><p>Transaksi yang terakhir dicatat</p></div><button class="link-btn" data-page="orders">Semua pesanan ↗</button></div>'+orderTable(d.recent)+'</section>';
}
function orderTable(rows){return '<div class="table-wrap"><table><thead><tr><th>No. Pesanan</th><th>Pelanggan</th><th>Tanggal masuk</th><th>Status</th><th>Total</th><th>Pembayaran</th><th></th></tr></thead><tbody>'+(rows.length?rows.map(o=>'<tr><td><b class="no">'+esc(o.order_number)+'</b></td><td><span class="person"><span class="avatar tiny">'+initials(o.customer_name)+'</span>'+esc(o.customer_name)+'</span></td><td>'+date(o.received_at)+'</td><td>'+badge(o.status)+'</td><td><b>'+money(o.total)+'</b></td><td>'+(o.paid_amount>=o.total?'<span class="tag green">Lunas</span>':o.paid_amount>0?'<span class="tag amber">Sebagian</span>':'<span class="tag red">Belum bayar</span>')+'</td><td><button class="btn ghost small-btn" data-order="'+o.id+'">Detail ›</button></td></tr>').join(''):tableEmpty(7,'Belum ada pesanan','Buat transaksi pertama untuk mulai menggunakan sistem.'))+'</tbody></table></div>';}
async function pos(){
 const [sv,cu,store]=await Promise.all([api('/services'),api('/customers'),api('/settings')]);state.services=sv.filter(x=>x.active);state.customers=cu;state.store=store;state.cart=[];
 $('view').innerHTML=pageHead('POINT OF SALE / KASIR','Transaksi baru','Buat pesanan laundry kiloan maupun satuan dan catat pembayaran awal.')+
 '<form id="posForm" class="pos-layout"><div class="pos-left">'+
 '<section class="panel"><div class="step-head"><h3>01 · Informasi pelanggan</h3><span class="step">01</span></div><div class="pad"><div class="form-grid">'+selectField('Pilih pelanggan','customer_id',[['','Pelanggan baru / belum terdaftar'],...cu.map(c=>[c.id,c.name+(c.phone?' · '+c.phone:'')])],'')+field('Atau nama pelanggan baru','new_name','text','')+'</div><div class="form-grid">'+field('Nomor telepon pelanggan','new_phone','tel','')+field('Target selesai','due_at','date','', 'min="'+today()+'"')+'</div><label class="consent-line"><input type="checkbox" name="whatsapp_opt_in" value="1"><span>Pelanggan menyetujui notifikasi transaksi dan status laundry melalui WhatsApp. Centang hanya setelah mendapat persetujuan pelanggan.</span></label></div></section>'+
 '<section class="panel"><div class="step-head"><h3>02 · Tambah layanan</h3><span class="step">02</span></div><div class="pad"><div class="form-grid">'+selectField('Jenis layanan','service_id',state.services.map(s=>[s.id,s.name+' · '+money(s.price)+' / '+s.unit]),state.services[0]?.id||'')+field('Jumlah','quantity','number','1','min="0.1" step="0.1"')+'</div><p style="margin:10px 0 0"><button class="btn outline" type="button" data-action="add-cart">＋ Tambah layanan</button></p><div id="cartBox" class="cart"></div></div></section>'+
 '<section class="panel"><div class="step-head"><h3>03 · Catatan dan ketentuan pengambilan</h3><span class="step">03</span></div><div class="pad"><label class="field">Catatan pesanan<textarea name="notes" rows="2" placeholder="Contoh: pisahkan pakaian putih"></textarea></label><div class="notice">Masa tindak lanjut barang yang belum diambil dihitung sejak status pesanan menjadi Siap Diambil, bukan dari tanggal target selesai. Pengingat dapat dikirim setelah 3, 7, 14, dan 30 hari. Barang tidak otomatis disita atau berpindah kepemilikan.</div><label class="consent-line"><input type="checkbox" name="pickup_policy_accepted" value="1"><span>Pelanggan telah membaca dan menyetujui ketentuan pengambilan dan penyimpanan yang berlaku di cabang ini. Persetujuan ini tidak mengalihkan kepemilikan barang kepada usaha.</span></label></div></section></div>'+
 '<aside class="panel summary"><small class="eyebrow">RINGKASAN TRANSAKSI</small><h3>Tagihan</h3><div class="summary-line"><span>Subtotal</span><b id="subTotal">'+money(0)+'</b></div><label class="field">Diskon (Rp)<input id="discount" name="discount" type="number" min="0" value="0"></label><div class="grand"><span>Total pembayaran</span><b id="grandTotal">'+money(0)+'</b></div><label class="field">Pembayaran awal (Rp)<input id="initialPayment" name="initial_payment" type="number" min="0" value="0"></label>'+selectField('Metode pembayaran','payment_method',[['Tunai','Tunai'],['Transfer','Transfer'],['QRIS','QRIS'],['Debit','Debit']],'Tunai')+'<div class="summary-note"><span>Sisa tagihan</span><b id="remaining">'+money(0)+'</b></div><button class="btn primary full" type="submit">✓ Simpan pesanan</button><p class="muted-line">Transaksi tersimpan di database operasional.</p></aside></form>';
 drawCart();
}
function cartTotals(){const sub=state.cart.reduce((a,x)=>a+x.total,0),discount=Math.min(sub,Math.max(0,Number($('discount')?.value)||0)),total=sub-discount,paid=Math.min(total,Math.max(0,Number($('initialPayment')?.value)||0));return {sub,discount,total,paid,remain:total-paid};}
function drawCart(){
 const box=$('cartBox');if(!box)return;const t=cartTotals();
 $('subTotal').textContent=money(t.sub);$('grandTotal').textContent=money(t.total);$('remaining').textContent=money(t.remain);
 box.innerHTML='<div class="cart-title"><span>Rincian layanan</span><span>'+state.cart.length+' item</span></div>'+(state.cart.length?state.cart.map((x,i)=>'<div class="cart-row"><div>◌</div><div><b>'+esc(x.name)+'</b><small>'+x.quantity+' '+x.unit+' × '+money(x.price)+'</small></div><strong>'+money(x.total)+'</strong><button type="button" class="btn ghost small-btn" data-remove="'+i+'">×</button></div>').join(''):'<div class="empty">Belum ada layanan. Pilih layanan di atas.</div>');
}
async function orders(){
 $('view').innerHTML=pageHead('ORDER MANAGEMENT','Daftar pesanan','Lacak setiap cucian sejak diterima hingga diserahkan kepada pelanggan.',btn('＋ Transaksi baru','new-pos','primary'))+
 '<section class="panel"><form id="orderFilter" class="tools"><input class="search" name="q" placeholder="Cari nomor pesanan, pelanggan, telepon…"><select name="status"><option value="">Semua status</option>'+Object.keys(STATUS).map(k=>'<option value="'+k+'">'+STATUS[k][0]+'</option>').join('')+'</select><button class="btn outline">Cari</button></form><div id="ordersTable"></div></section>';
 await loadOrders();
}
async function loadOrders(){const f=$('orderFilter'),q=f?f.elements.q.value:'',s=f?f.elements.status.value:'';const rows=await api('/orders?q='+encodeURIComponent(q)+'&status='+encodeURIComponent(s));$('ordersTable').innerHTML=orderTable(rows);}
async function customers(){
 const rows=await api('/customers');
 $('view').innerHTML=pageHead('CUSTOMER DATABASE','Data pelanggan','Simpan informasi pelanggan dan telusuri jumlah pesanan mereka.',btn('＋ Tambah pelanggan','new-customer','primary'))+
 '<section class="panel"><div class="tools"><input class="search" id="customerSearch" placeholder="Cari nama atau nomor telepon…"><span class="toolbar-right">'+rows.length+' pelanggan</span></div><div id="customerTable">'+customerTable(rows)+'</div></section>';
}
function customerTable(rows){return '<div class="table-wrap"><table><thead><tr><th>Nama pelanggan</th><th>Telepon</th><th>Alamat</th><th>WhatsApp</th><th>Pesanan</th><th>Total transaksi</th></tr></thead><tbody>'+(rows.length?rows.map(c=>'<tr><td><span class="person"><span class="avatar tiny">'+initials(c.name)+'</span>'+esc(c.name)+'</span></td><td>'+esc(c.phone||'—')+'</td><td>'+esc(c.address||'—')+'</td><td>'+(c.whatsapp_opt_in?'<span class="tag green">Diizinkan</span>':'<span class="tag">Tidak diizinkan</span>')+' <button class="btn ghost small-btn" data-wa-toggle="'+c.id+'" data-enabled="'+(c.whatsapp_opt_in?0:1)+'">'+(c.whatsapp_opt_in?'Cabut izin':'Aktifkan izin')+'</button></td><td>'+c.order_count+'</td><td><b>'+money(c.lifetime_value)+'</b></td></tr>').join(''):tableEmpty(6,'Belum ada pelanggan','Tambahkan pelanggan untuk mulai mencatat transaksi.'))+'</tbody></table></div>';}
async function services(){
 const rows=await api('/services');state.services=rows;$('view').innerHTML=pageHead('SERVICE CATALOG','Layanan & tarif','Atur layanan, harga, satuan, dan estimasi pengerjaan.',btn('＋ Tambah layanan','new-service','primary'))+
 '<div class="service-grid">'+(rows.map(s=>'<article class="service-card '+(!s.active?'off':'')+'"><div class="top"><span class="service-icon">◌</span>'+ (s.active?'<span class="tag green">Aktif</span>':'<span class="tag">Nonaktif</span>')+'</div><small>'+esc(s.category)+'</small><h3>'+esc(s.name)+'</h3><p>'+esc(s.description||'Layanan laundry')+'</p><div class="price">'+money(s.price)+' <span>/ '+s.unit+'</span></div><div class="meta"><span>◷ '+s.duration_days+' hari</span><span>'+s.unit+'</span></div><div class="buttons"><button class="btn outline small-btn" data-edit-service="'+s.id+'">Edit</button><button class="btn ghost small-btn" data-toggle-service="'+s.id+'">'+(s.active?'Nonaktifkan':'Aktifkan')+'</button></div></article>').join(''))+'</div>';
}
async function inventory(){
 const rows=await api('/inventory');$('view').innerHTML=pageHead('SUPPLY CONTROL','Inventaris operasional','Pantau persediaan bahan dan perlengkapan laundry.',btn('＋ Tambah barang','new-inventory','primary'))+
 '<section class="panel"><div class="panel-head"><div><h3>Daftar inventaris</h3><p>Catat stok masuk, stok keluar, dan penyesuaian.</p></div></div><div class="table-wrap"><table><thead><tr><th>Barang</th><th>Stok tersedia</th><th>Minimum</th><th>Kondisi</th><th>Terakhir diperbarui</th><th></th></tr></thead><tbody>'+(rows.length?rows.map(x=>'<tr><td><b>'+esc(x.name)+'</b></td><td><b>'+x.stock+' '+esc(x.unit)+'</b></td><td>'+x.min_stock+' '+esc(x.unit)+'</td><td>'+(x.stock<=x.min_stock?'<span class="tag amber">Stok rendah</span>':'<span class="tag green">Tersedia</span>')+'</td><td>'+dateTime(x.updated_at)+'</td><td><button class="btn outline small-btn" data-stock="'+x.id+'">Kelola stok</button></td></tr>').join(''):tableEmpty(6,'Belum ada barang','Tambahkan persediaan operasional.'))+'</tbody></table></div></section>';
}
async function unclaimedOrders(){
 const rows=await api('/unclaimed');
 const data=rows.map(o=>'<tr><td>'+esc(o.branch_name)+'</td><td><b class="no">'+esc(o.order_number)+'</b></td><td>'+esc(o.customer_name)+'</td><td>'+date(o.ready_at)+'</td><td><span class="tag amber">'+o.days_since_ready+' hari</span></td><td>'+(o.suggested_storage_fee?money(o.suggested_storage_fee):'<span class="muted">Belum ada biaya</span>')+'</td><td><button class="btn outline small-btn" data-order="'+o.id+'">Tinjau ›</button></td></tr>').join('');
 $('view').innerHTML=pageHead('PICKUP FOLLOW-UP','Laundry belum diambil','Daftar pesanan yang sudah melewati masa tenggang pengambilan. Hari dihitung sejak status menjadi Siap Diambil.')+'<div class="notice">Peringatan 30 hari adalah eskalasi tindak lanjut, bukan penyitaan atau perpindahan hak milik. Biaya penyimpanan hanya dapat ditinjau jika pelanggan menyetujui ketentuan sebelumnya dan pengelola mengaktifkan tarif cabang.</div><section class="panel"><div class="panel-head"><div><h3>Perlu tindak lanjut</h3><p>'+rows.length+' pesanan melewati masa tenggang pada cakupan cabang aktif.</p></div></div><div class="table-wrap"><table><thead><tr><th>Cabang</th><th>No. pesanan</th><th>Pelanggan</th><th>Siap diambil sejak</th><th>Usia</th><th>Estimasi biaya</th><th></th></tr></thead><tbody>'+(data||tableEmpty(7,'Tidak ada laundry tertinggal','Belum ada pesanan yang melewati masa tenggang.'))+'</tbody></table></div></section>';
}
async function reports(){
 const first=today().slice(0,8)+'01';$('view').innerHTML=pageHead('BUSINESS REPORT','Laporan usaha','Tinjau transaksi dan penerimaan pembayaran berdasarkan periode.',btn('↓ Ekspor CSV','export-report','outline'))+
 '<section class="panel report-filter"><label class="field">Dari tanggal<input type="date" id="reportFrom" value="'+first+'"></label><label class="field">Sampai tanggal<input type="date" id="reportTo" value="'+today()+'"></label><button class="btn primary" data-action="filter-report">Terapkan filter</button></section><div id="reportBody"></div>';await loadReport();
}
async function loadReport(){
 const from=$('reportFrom').value,to=$('reportTo').value,d=await api('/reports?from='+from+'&to='+to);state.report=d;
 const max=Math.max(1,...d.daily.map(x=>x.revenue));
 $('reportBody').innerHTML='<div class="stats"><div class="stat"><div class="ico">▤</div><small>Jumlah pesanan</small><strong>'+d.summary.order_count+'</strong><p>Dalam periode terpilih</p></div><div class="stat blue"><div class="ico">Rp</div><small>Nilai transaksi</small><strong>'+money(d.summary.sales)+'</strong><p>Pesanan tidak dibatalkan</p></div><div class="stat"><div class="ico">↙</div><small>Pembayaran diterima</small><strong>'+money(d.summary.collected)+'</strong><p>Akumulasi pembayaran</p></div><div class="stat amber"><div class="ico">◷</div><small>Piutang berjalan</small><strong>'+money(d.summary.receivable)+'</strong><p>Sisa tagihan</p></div></div><div class="grid-2"><section class="panel"><div class="panel-head"><div><h3>Penerimaan per hari</h3><p>Akumulasi pembayaran masuk</p></div></div><div class="report-bars">'+(d.daily.map(x=>'<div class="report-bar"><b>'+money(x.revenue)+'</b><i style="height:'+Math.max(4,x.revenue/max*100)+'%"></i><small>'+date(x.day)+'</small></div>').join('')||'<div class="empty">Belum ada penerimaan.</div>')+'</div></section><section class="panel"><div class="panel-head"><div><h3>Layanan teratas</h3><p>Berdasarkan nilai transaksi</p></div></div><div class="status-list">'+(d.popular.map((x,i)=>'<div class="status-row"><span>'+esc(x.service_name)+'</span><div class="bar"><i style="width:'+Math.max(5,x.revenue/Math.max(1,...d.popular.map(z=>z.revenue))*100)+'%"></i></div><b>'+money(x.revenue)+'</b></div>').join('')||'<div class="empty">Belum ada data.</div>')+'</div></section></div><section class="panel panel-table"><div class="panel-head"><div><h3>Rincian transaksi</h3><p>'+from+' sampai '+to+'</p></div></div>'+reportTable(d.orders)+'</section>';
}
function reportTable(rows){return '<div class="table-wrap"><table><thead><tr><th>No. pesanan</th><th>Tanggal</th><th>Pelanggan</th><th>Total</th><th>Dibayar</th><th>Status</th></tr></thead><tbody>'+(rows.length?rows.map(o=>'<tr><td class="no">'+esc(o.order_number)+'</td><td>'+date(o.received_at)+'</td><td>'+esc(o.customer_name)+'</td><td>'+money(o.total)+'</td><td>'+money(o.paid_amount)+'</td><td>'+badge(o.status)+'</td></tr>').join(''):tableEmpty(6,'Tidak ada transaksi','Pilih rentang tanggal yang berbeda.'))+'</tbody></table></div>';}
async function settings(){
 const s=await api('/settings');state.store=s;$('storeName').textContent=s.store_name||"D'Bewok Laundry";
 $('view').innerHTML=pageHead('WORKSPACE CONFIGURATION','Pengaturan usaha','Atur identitas usaha dan keamanan akun.')+
 '<div class="settings-grid"><section class="panel"><div class="panel-head"><div><h3>Identitas usaha</h3><p>Informasi yang digunakan pada sistem dan nota.</p></div></div><form id="settingsForm" class="modal-body modal-form">'+field('Nama usaha','store_name','text',s.store_name)+field('Alamat usaha','store_address','text',s.store_address)+field('Nomor telepon','store_phone','tel',s.store_phone)+ '<label class="field">Pesan pada nota<textarea name="receipt_footer" rows="3">'+esc(s.receipt_footer||'')+'</textarea></label><button class="btn primary">Simpan pengaturan</button></form></section><section class="panel profile-panel"><div class="service-icon">✦</div><h3>Ruang kerja aktif</h3><p>Pengaturan ini digunakan pada transaksi dan dokumen cetak selanjutnya.</p><div class="line-item"><span>Pengguna</span><b>'+esc(state.user.name)+'</b></div><div class="line-item"><span>Peran</span><b>'+state.user.role.toUpperCase()+'</b></div><div class="line-item"><span>Versi sistem</span><b>1.0.0</b></div></section></div>'+
 '<section class="panel" style="margin-top:14px"><div class="panel-head"><div><h3>Keamanan akun</h3><p>Ganti kata sandi akun yang sedang digunakan.</p></div></div><form id="passwordForm" class="modal-body modal-form">'+field('Kata sandi saat ini','current_password','password','', 'required')+field('Kata sandi baru (minimal 10 karakter)','new_password','password','', 'minlength="10" required')+field('Konfirmasi kata sandi baru','confirm_password','password','', 'minlength="10" required')+'<button class="btn primary">Perbarui kata sandi</button></form></section>';
}
async function users(){
 const rows=await api('/users');$('view').innerHTML=pageHead('ACCESS CONTROL','Manajemen pengguna','Atur akun dan peran pengguna yang dapat mengakses sistem.',btn('＋ Tambah pengguna','new-user','primary'))+
 '<section class="panel"><div class="table-wrap"><table><thead><tr><th>Nama</th><th>Email</th><th>Peran</th><th>Status</th><th></th></tr></thead><tbody>'+rows.map(x=>'<tr><td><b>'+esc(x.name)+'</b></td><td>'+esc(x.email)+'</td><td><span class="tag blue">'+x.role.toUpperCase()+'</span></td><td>'+(x.active?'<span class="tag green">Aktif</span>':'<span class="tag">Nonaktif</span>')+'</td><td><button class="btn outline small-btn" data-user-toggle="'+x.id+'" data-active="'+(x.active?0:1)+'">'+(x.active?'Nonaktifkan':'Aktifkan')+'</button></td></tr>').join('')+'</tbody></table></div></section>';
}
function openOrderModal(id){
 api('/orders/'+id).then(o=>{state.order=o;renderOrderDetail(o);}).catch(e=>notify(e.message,true));
}
function renderOrderDetail(o){
 const items=o.items.map(x=>'<div class="detail-item"><div><b>'+esc(x.service_name)+'</b><small>'+x.quantity+' '+x.unit+' × '+money(x.unit_price)+'</small></div><b>'+money(x.total)+'</b></div>').join('');
 const history=o.history.map(h=>'<div><b>'+esc(STATUS[h.status]?.[0]||h.status)+'</b><small>'+dateTime(h.changed_at)+' · '+esc(h.note||'')+'</small></div>').join('');
 const payments=o.payments.map(p=>'<div class="line-item"><span>'+esc(p.method)+' · '+dateTime(p.paid_at)+'</span><b>'+money(p.amount)+'</b></div>').join('');
 const options=Object.keys(STATUS).map(k=>'<option value="'+k+'" '+(k===o.status?'selected':'')+'>'+STATUS[k][0]+'</option>').join('');
 modal('Pesanan '+esc(o.order_number),'Diterima '+dateTime(o.received_at)+' · '+esc(o.customer_name),
 '<div class="order-detail"><div><div class="form-grid"><div><small class="eyebrow">STATUS PENGERJAAN</small><p>'+badge(o.status)+'</p></div><div><small class="eyebrow">PEMBAYARAN</small><p>'+(o.paid_amount>=o.total?'<span class="tag green">Lunas</span>':o.paid_amount>0?'<span class="tag amber">Sebagian</span>':'<span class="tag red">Belum bayar</span>')+'</p></div></div><h3>Rincian layanan</h3><div class="detail-items">'+items+'</div><div class="totals"><div><span>Subtotal</span><b>'+money(o.subtotal)+'</b></div><div><span>Diskon</span><b>− '+money(o.discount)+'</b></div><div class="total"><span>Total tagihan</span><b>'+money(o.total)+'</b></div><div><span>Sudah dibayar</span><b>'+money(o.paid_amount)+'</b></div><div><span>Sisa tagihan</span><b>'+money(o.total-o.paid_amount)+'</b></div></div><div class="action-row" style="margin-top:12px"><button class="btn outline" data-print="'+o.id+'">Cetak nota</button>'+(o.total>o.paid_amount&&o.status!=='selesai'&&o.status!=='dibatalkan'?'<button class="btn primary" data-pay="'+o.id+'">Catat pembayaran</button>':'')+'</div><label class="field" style="margin-top:14px">Ubah status<select id="statusChange">'+options+'</select></label><button class="btn outline" data-status-save="'+o.id+'">Simpan status</button></div><aside><div class="side-detail"><small>PELANGGAN</small><p><b>'+esc(o.customer_name)+'</b><br>'+esc(o.customer_phone||'Nomor belum dicatat')+'<br>'+esc(o.customer_address||'Alamat belum dicatat')+'</p></div><div class="side-detail"><small>RIWAYAT STATUS</small><div class="timeline">'+history+'</div></div><div class="side-detail"><small>RIWAYAT PEMBAYARAN</small>'+(payments||'<p>Belum ada pembayaran.</p>')+'</div></aside></div>',true);
}
function printOrder(o){
 const w=window.open('','_blank','width=420,height=720');if(!w){notify('Izinkan pop-up untuk mencetak nota.',true);return;}
 const lines=o.items.map(x=>'<tr><td>'+esc(x.service_name)+'<br><small>'+x.quantity+' '+x.unit+' × '+money(x.unit_price)+'</small></td><td style="text-align:right">'+money(x.total)+'</td></tr>').join('');
 w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Nota '+esc(o.order_number)+'</title><style>body{font:12px Arial;color:#173c2e;width:320px;margin:22px auto}h2,p{text-align:center}h2{font-size:18px;margin:0}p{font-size:10px;color:#718078}.meta{border-block:1px dashed #aaa;padding:9px 0;font-size:10px;line-height:1.8}table{width:100%;border-collapse:collapse;margin:10px 0}td{padding:6px 0;font-size:10px;vertical-align:top}small{font-size:9px;color:#78857d}.line{display:flex;justify-content:space-between;padding:5px 0;font-size:10px}.total{border-top:1px dashed #aaa;font-weight:bold;font-size:14px;padding-top:10px}.foot{text-align:center;border-top:1px dashed #aaa;margin-top:12px;padding-top:12px;font-size:9px;color:#6d7e73}</style></head><body><h2>'+esc(state.store.store_name||"D'Bewok Laundry")+'</h2><p>BUKTI TRANSAKSI</p><div class="meta">No: <b>'+esc(o.order_number)+'</b><br>Pelanggan: '+esc(o.customer_name)+'<br>Telepon: '+esc(o.customer_phone||'—')+'<br>Tanggal: '+dateTime(o.received_at)+'<br>Target selesai: '+date(o.due_at)+'</div><table>'+lines+'</table><div class="line"><span>Subtotal</span><b>'+money(o.subtotal)+'</b></div><div class="line"><span>Diskon</span><b>'+money(o.discount)+'</b></div><div class="line total"><span>Total</span><b>'+money(o.total)+'</b></div><div class="line"><span>Dibayar</span><b>'+money(o.paid_amount)+'</b></div><div class="line"><span>Sisa tagihan</span><b>'+money(o.total-o.paid_amount)+'</b></div><div class="foot">'+esc(state.store.receipt_footer||'Terima kasih telah menggunakan layanan kami.')+'</div><script>window.onload=()=>window.print()</script></body></html>');w.document.close();
}
function csvExport(){
 const data=state.report;if(!data)return;const rows=[['Nomor Pesanan','Tanggal','Pelanggan','Total','Dibayar','Status'],...data.orders.map(o=>[o.order_number,dateTime(o.received_at),o.customer_name,o.total,o.paid_amount,STATUS[o.status]?.[0]||o.status])];const csv='\ufeff'+rows.map(r=>r.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='laporan-db-wok-'+data.from+'-'+data.to+'.csv';a.click();URL.revokeObjectURL(url);
}
document.addEventListener('click',async e=>{
 const nav=e.target.closest('[data-page]');if(nav){go(nav.dataset.page);return;}
 const action=e.target.closest('[data-action]');if(action){
  const a=action.dataset.action;
  if(a==='close-modal'||a==='modal-back'&&e.target===action)closeModal();
  if(a==='refresh')dashboard();
  if(a==='new-pos')go('pos');
  if(a==='new-customer')openCustomerForm();
  if(a==='new-service')openServiceForm();
  if(a==='new-inventory')openInventoryForm();
  if(a==='new-user')openUserForm();
  if(a==='add-cart')addCart();
  if(a==='filter-report')loadReport();
  if(a==='export-report')csvExport();
  return;
 }
 const remove=e.target.closest('[data-remove]');if(remove){state.cart.splice(Number(remove.dataset.remove),1);drawCart();return;}
 const order=e.target.closest('[data-order]');if(order){openOrderModal(order.dataset.order);return;}
 const stock=e.target.closest('[data-stock]');if(stock){openStockModal(stock.dataset.stock);return;}
 const pay=e.target.closest('[data-pay]');if(pay){openPaymentForm(pay.dataset.pay);return;}
 const print=e.target.closest('[data-print]');if(print&&state.order)printOrder(state.order);
 const saveStatus=e.target.closest('[data-status-save]');if(saveStatus){try{await api('/orders/'+saveStatus.dataset.statusSave+'/status',{method:'PATCH',body:JSON.stringify({status:$('statusChange').value})});notify('Status pesanan diperbarui.');closeModal();if(state.page==='orders')await loadOrders();}catch(err){notify(err.message,true);}return;}
 const edit=e.target.closest('[data-edit-service]');if(edit)openServiceForm(edit.dataset.editService);
 const toggle=e.target.closest('[data-toggle-service]');if(toggle)toggleService(toggle.dataset.toggleService);
 const ut=e.target.closest('[data-user-toggle]');if(ut){try{await api('/users/'+ut.dataset.userToggle+'/active',{method:'PATCH',body:JSON.stringify({active:ut.dataset.active==='1'})});notify('Status akun diperbarui.');await users();}catch(err){notify(err.message,true);}}
});
document.addEventListener('submit',async e=>{
 const f=e.target;
 if(f.id==='posForm'){e.preventDefault();await savePOS(f);}
 if(f.id==='orderFilter'){e.preventDefault();await loadOrders();}
 if(f.id==='customerForm'){e.preventDefault();await saveCustomer(f);}
 if(f.id==='serviceForm'){e.preventDefault();await saveService(f);}
 if(f.id==='inventoryForm'){e.preventDefault();await saveInventory(f);}
 if(f.id==='stockForm'){e.preventDefault();await saveMovement(f);}
 if(f.id==='paymentForm'){e.preventDefault();await savePayment(f);}
 if(f.id==='settingsForm'){e.preventDefault();await saveSettings(f);}
 if(f.id==='passwordForm'){e.preventDefault();await savePassword(f);}
 if(f.id==='userForm'){e.preventDefault();await saveUser(f);}
});
document.addEventListener('input',async e=>{
 if(e.target.id==='discount'||e.target.id==='initialPayment')drawCart();
 if(e.target.id==='customerSearch'){const r=await api('/customers?q='+encodeURIComponent(e.target.value));$('customerTable').innerHTML=customerTable(r);}
});
function addCart(){
 const id=Number($('posForm').elements.service_id.value),service=state.services.find(x=>x.id===id),qty=Number($('posForm').elements.quantity.value);
 if(!service||!Number.isFinite(qty)||qty<=0){notify('Pilih layanan dan jumlah yang valid.',true);return;}
 state.cart.push({service_id:id,name:service.name,unit:service.unit,quantity:qty,price:service.price,total:Math.round(service.price*qty)});$('posForm').elements.quantity.value='1';drawCart();
}
async function savePOS(form){
 if(!state.cart.length){notify('Tambahkan minimal satu layanan.',true);return;}
 const f=form.elements,whatsappOptIn=!!f.whatsapp_opt_in.checked,body={customer_id:f.customer_id.value||undefined,new_customer:f.new_name.value.trim()?{name:f.new_name.value.trim(),phone:f.new_phone.value,whatsapp_opt_in:whatsappOptIn}:undefined,whatsapp_opt_in:whatsappOptIn,pickup_policy_accepted:!!f.pickup_policy_accepted.checked,items:state.cart.map(x=>({service_id:x.service_id,quantity:x.quantity})),discount:Number(f.discount.value||0),initial_payment:Number(f.initial_payment.value||0),payment_method:f.payment_method.value,due_at:f.due_at.value||undefined,notes:f.notes.value};
 const submit=form.querySelector('[type=submit]');submit.disabled=true;try{const r=await api('/orders',{method:'POST',body:JSON.stringify(body)});notify('Pesanan '+r.order_number+' berhasil dibuat.');await go('orders');openOrderModal(r.id);}catch(err){notify(err.message,true);}finally{submit.disabled=false;}
}
function openCustomerForm(){modal('Tambah pelanggan','Masukkan informasi dasar pelanggan.','<form id="customerForm" class="modal-form">'+field('Nama pelanggan','name','text','','required')+field('Nomor telepon pelanggan (format 08xx)','phone','tel')+field('Alamat','address')+'<label class="field">Catatan<textarea name="notes" rows="2"></textarea></label><label class="consent-line"><input type="checkbox" name="whatsapp_opt_in" value="1"><span>Pelanggan menyetujui menerima notifikasi layanan melalui WhatsApp.</span></label><div class="modal-actions"><button type="button" class="btn outline" data-action="close-modal">Batal</button><button class="btn primary">Simpan pelanggan</button></div></form>');}
async function saveCustomer(f){try{await api('/customers',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(f)))});notify('Pelanggan berhasil ditambahkan.');closeModal();await customers();}catch(e){notify(e.message,true);}}
function openServiceForm(id){
 const s=id?state.services.find(x=>x.id===Number(id)):null;
 const content='<form id="serviceForm" class="modal-form"><input type="hidden" name="id" value="'+(s?s.id:'')+'">'+field('Nama layanan','name','text',s?.name||'','required')+field('Kategori','category','text',s?.category||'Reguler')+selectField('Satuan','unit',[['kg','Kilogram (kg)'],['pcs','Satuan (pcs)'],['paket','Paket']],s?.unit||'kg')+field('Tarif (Rp)','price','number',s?.price||'','min="0" required')+field('Estimasi pengerjaan (hari)','duration_days','number',s?.duration_days||3,'min="1"')+'<label class="field">Deskripsi<textarea name="description" rows="2">'+esc(s?.description||'')+'</textarea></label><div class="modal-actions"><button type="button" class="btn outline" data-action="close-modal">Batal</button><button class="btn primary">Simpan layanan</button></div></form>';
 modal(s?'Edit layanan':'Tambah layanan','Atur detail dan tarif layanan.',content);
}
async function saveService(f){const id=f.elements.id.value,body=Object.fromEntries(new FormData(f));body.price=Number(body.price);body.duration_days=Number(body.duration_days);try{await api(id?'/services/'+id:'/services',{method:id?'PATCH':'POST',body:JSON.stringify(body)});notify('Layanan berhasil disimpan.');closeModal();await services();}catch(e){notify(e.message,true);}}
async function toggleService(id){try{const s=await api('/services');const item=s.find(x=>x.id===Number(id));await api('/services/'+id,{method:'PATCH',body:JSON.stringify({active:!item.active})});notify('Status layanan diperbarui.');await services();}catch(e){notify(e.message,true);}}
function openInventoryForm(){modal('Tambah barang','Tambahkan barang yang digunakan dalam operasional.','<form id="inventoryForm" class="modal-form">'+field('Nama barang','name','text','','required')+field('Satuan','unit','text','pcs','required')+field('Stok awal','stock','number','0','min="0" step="0.1"')+field('Stok minimum','min_stock','number','0','min="0" step="0.1"')+'<div class="modal-actions"><button type="button" class="btn outline" data-action="close-modal">Batal</button><button class="btn primary">Simpan barang</button></div></form>');}
async function saveInventory(f){const b=Object.fromEntries(new FormData(f));b.stock=Number(b.stock);b.min_stock=Number(b.min_stock);try{await api('/inventory',{method:'POST',body:JSON.stringify(b)});notify('Barang inventaris ditambahkan.');closeModal();await inventory();}catch(e){notify(e.message,true);}}
async function openStockModal(id){const rows=await api('/inventory'),item=rows.find(x=>x.id===Number(id));if(!item)return;modal('Kelola stok · '+esc(item.name),'Stok saat ini: '+item.stock+' '+esc(item.unit),'<form id="stockForm" class="modal-form"><input type="hidden" name="id" value="'+item.id+'">'+selectField('Jenis pergerakan','type',[['masuk','Stok masuk'],['keluar','Stok keluar'],['penyesuaian','Penyesuaian stok (saldo akhir)']],'masuk')+field('Jumlah','quantity','number','','min="0.1" step="0.1" required')+'<label class="field">Catatan<textarea name="note" rows="2"></textarea></label><div class="modal-actions"><button type="button" class="btn outline" data-action="close-modal">Batal</button><button class="btn primary">Simpan pergerakan</button></div></form>');}
async function saveMovement(f){const b=Object.fromEntries(new FormData(f));try{await api('/inventory/'+b.id+'/movements',{method:'POST',body:JSON.stringify({type:b.type,quantity:Number(b.quantity),note:b.note})});notify('Pergerakan stok dicatat.');closeModal();await inventory();}catch(e){notify(e.message,true);}}
async function openPaymentForm(id){const o=await api('/orders/'+id);modal('Catat pembayaran','Sisa tagihan: '+money(o.total-o.paid_amount),'<form id="paymentForm" class="modal-form"><input type="hidden" name="id" value="'+o.id+'">'+field('Nominal pembayaran (Rp)','amount','number','','min="1" max="'+(o.total-o.paid_amount)+'" required')+selectField('Metode pembayaran','method',[['Tunai','Tunai'],['Transfer','Transfer'],['QRIS','QRIS'],['Debit','Debit']],'Tunai')+'<div class="modal-actions"><button type="button" class="btn outline" data-action="close-modal">Batal</button><button class="btn primary">Simpan pembayaran</button></div></form>');}
async function savePayment(f){const b=Object.fromEntries(new FormData(f));try{await api('/orders/'+b.id+'/payments',{method:'POST',body:JSON.stringify({amount:Number(b.amount),method:b.method})});notify('Pembayaran berhasil dicatat.');closeModal();if(state.order?.id===Number(b.id))openOrderModal(b.id);if(state.page==='orders')await loadOrders();}catch(e){notify(e.message,true);}}
async function saveSettings(f){try{state.store=await api('/settings',{method:'PATCH',body:JSON.stringify(Object.fromEntries(new FormData(f)))});$('storeName').textContent=state.store.store_name;notify('Pengaturan usaha disimpan.');}catch(e){notify(e.message,true);}}
async function savePassword(f){const b=Object.fromEntries(new FormData(f));if(b.new_password!==b.confirm_password){notify('Konfirmasi kata sandi belum sama.',true);return;}try{await api('/auth/change-password',{method:'POST',body:JSON.stringify({current_password:b.current_password,new_password:b.new_password})});f.reset();notify('Kata sandi berhasil diperbarui.');}catch(e){notify(e.message,true);}}
function openUserForm(){modal('Tambah pengguna','Buat akun untuk anggota operasional.','<form id="userForm" class="modal-form">'+field('Nama','name','text','','required')+field('Email','email','email','','required')+field('Kata sandi (minimal 10 karakter)','password','password','','minlength="10" required')+selectField('Peran','role',[['kasir','Kasir'],['operator','Operator'],['admin','Admin'],['owner','Owner']],'kasir')+'<div class="modal-actions"><button type="button" class="btn outline" data-action="close-modal">Batal</button><button class="btn primary">Buat akun</button></div></form>');}
async function saveUser(f){try{await api('/users',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(f)))});notify('Pengguna berhasil dibuat.');closeModal();await users();}catch(e){notify(e.message,true);}}
init();