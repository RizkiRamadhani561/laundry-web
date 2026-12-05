/* GitHub Pages adapter. The frontend is static; API calls go to a separately hosted Node.js backend. */
(() => {
  const KEY = 'dbewok_api_base';
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const raw = typeof input === 'string' ? input : input.url;
    const base = (localStorage.getItem(KEY) || '').replace(/\/+$/, '');
    if (raw && raw.startsWith('/api') && base) return nativeFetch(base + raw, init);
    return nativeFetch(input, init);
  };
  document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('loginForm');
    if (!form || document.getElementById('apiConfigMount')) return;
    const mount = document.createElement('div');
    mount.id = 'apiConfigMount';
    mount.innerHTML = '<details class="api-config"><summary>Konfigurasi koneksi server</summary><p>GitHub Pages hanya menjalankan frontend. Masukkan URL backend Node.js yang sudah di-deploy agar login dan data dapat digunakan.</p><label class="field">URL API backend<input id="apiBaseInput" type="url" placeholder="https://api-domain-anda.com"></label><button id="saveApiBase" class="btn outline full" type="button">Simpan koneksi</button><small id="apiConfigStatus" aria-live="polite"></small></details>';
    const secure = form.querySelector('.login-secure');
    (secure || form.lastElementChild).insertAdjacentElement('afterend', mount);
    const input = mount.querySelector('#apiBaseInput');
    input.value = localStorage.getItem(KEY) || '';
    mount.querySelector('#saveApiBase').addEventListener('click', () => {
      const value = input.value.trim().replace(/\/+$/, '');
      const status = mount.querySelector('#apiConfigStatus');
      if (value && !/^https:\/\//i.test(value)) {
        status.textContent = 'Gunakan URL HTTPS untuk server produksi.';
        return;
      }
      if (value) localStorage.setItem(KEY, value); else localStorage.removeItem(KEY);
      status.textContent = 'Konfigurasi disimpan. Memuat ulang halaman…';
      setTimeout(() => location.reload(), 450);
    });
  });
})();