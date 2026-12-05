/* GitHub Pages adapter: keep the application frontend static and point API calls to a separately hosted Node server. */
(() => {
  const KEY = 'dbewok_api_base';
  const saved = localStorage.getItem(KEY) || '';
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const raw = typeof input === 'string' ? input : input.url;
    if (raw && raw.startsWith('/api') && localStorage.getItem(KEY)) {
      const base = localStorage.getItem(KEY).replace(/\/+$/, '');
      return nativeFetch(base + raw, init);
    }
    return nativeFetch(input, init);
  };
  document.addEventListener('DOMContentLoaded', () => {
    const mount = document.getElementById('apiConfigMount');
    if (!mount) return;
    mount.innerHTML = '<details class="api-config"><summary>Konfigurasi koneksi server</summary><p>Masukkan URL backend Node.js yang sudah di-deploy. GitHub Pages hanya menjalankan frontend.</p><label class="field">URL API backend<input id="apiBaseInput" type="url" placeholder="https://api-domain-anda.com" value="' + (saved.replace(/&/g,'&amp;').replace(/"/g,'&quot;')) + '"></label><button id="saveApiBase" class="btn outline full" type="button">Simpan koneksi</button><small id="apiConfigStatus" aria-live="polite"></small></details>';
    document.getElementById('saveApiBase').addEventListener('click', () => {
      const value = document.getElementById('apiBaseInput').value.trim().replace(/\/+$/, '');
      if (value && !/^https:\/\//i.test(value)) {
        document.getElementById('apiConfigStatus').textContent = 'Gunakan URL HTTPS untuk server produksi.';
        return;
      }
      if (value) localStorage.setItem(KEY, value); else localStorage.removeItem(KEY);
      document.getElementById('apiConfigStatus').textContent = value ? 'URL API tersimpan. Halaman akan dimuat ulang.' : 'Koneksi lokal dipilih.';
      setTimeout(() => location.reload(), 500);
    });
  });
})();