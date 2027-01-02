// Menyimpan aplikasi di perangkat supaya bisa dibuka tanpa internet.
// Satu versi disimpan utuh, jadi file lama dan baru tidak pernah tercampur. Naikkan VERSI di setiap rilis.
// Versi development punya cache sendiri supaya tidak menghapus cache production (satu origin).
const VERSI = '1.17.0', AWALAN = /-dev\//.test(self.location.pathname) ? 'arivodev-' : 'arivo-', NAMA = AWALAN + VERSI;
const FILES = ['index.html', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'config.js', 'ledger.js', 'charts.js', 'plan.js', 'gopay.js', 'generic.js', 'import.js', 'manage.js', 'ux.js',
  'home.js', 'history.js', 'prices.js', 'assets.js', 'report.js', 'insights.js', 'shell.js', 'brand.js', 'io.js', 'livin.js', 'sync.js', 'phone.js', 'check.js', 'claims.js', 'split.js', 'pilih.js', 'dek.js', 'catat.js', 'app.js', 'rapi.js', 'kartu.js', 'tampilan.js', 'tampilan.css', 'fonts/jakarta.woff2', 'vendor/jspdf.umd.min.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAMA).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(all => Promise.all(all.filter(n => n.startsWith(AWALAN) && n !== NAMA).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'pakai') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return; // Google Sheets dan harga pasar tidak disentuh
  e.respondWith((async () => {
    const cache = await caches.open(NAMA), hit = await cache.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(e.request);
      if (res.ok && url.pathname.includes('/vendor/')) cache.put(e.request, res.clone()); // pembaca screenshot: disimpan setelah dipakai sekali
      return res;
    } catch (x) { return new Response('', { status: 503 }); }
  })());
});
