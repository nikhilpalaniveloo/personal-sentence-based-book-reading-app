/* Keeps the app on the phone so it opens without internet. tools/build.py changes VERSION whenever the files change. */
const VERSION = 'reader-6da3b43d7c8c', OCR = 'reader-ocr-1', CORE = ['index.html', 'app.css', 'app.js', 'text.js', 'pdf.min.js', 'pdf.worker.min.js', 'manifest.webmanifest', 'icons/180.png', 'icons/192.png'];
addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(['./', ...CORE].map(u => new Request(u, {cache: 'reload'})))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('reader-') && k !== VERSION && k !== OCR).map(k => caches.delete(k)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const hit = await caches.match(e.request, {ignoreSearch: true}); if (hit) return hit;
    const r = await fetch(e.request); if (r.ok && u.pathname.includes('/ocr/')) { const c = await caches.open(OCR); await c.put(e.request, r.clone()); } // the page scanner, kept after first use
    return r;
  })());
});
