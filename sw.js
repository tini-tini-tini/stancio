/* Stancio · service worker : l'app démarre et fonctionne hors connexion.
   - Fichiers de l'app : réseau d'abord (pour recevoir les mises à jour), cache en secours.
   - MediaPipe (wasm, bibliothèque) et modèles : cache d'abord, car ils ne changent jamais pour une version donnée. */
const VERSION = 'stancio-v6';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/detector.js', 'js/exercises.js', 'js/recognize.js', 'js/universal.js', 'js/custom.js', 'js/sequence.js', 'pose-worker.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
const IMMUTABLE = [/^https:\/\/cdn\.jsdelivr\.net\/npm\/@mediapipe\//, /^https:\/\/storage\.googleapis\.com\/mediapipe-models\//, /^https:\/\/fonts\.(googleapis|gstatic)\.com\//];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== 'stancio-assets').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = req.url;
  if (IMMUTABLE.some(r => r.test(url))) {
    e.respondWith(caches.open('stancio-assets').then(async c => {
      const hit = await c.match(req, { ignoreVary: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (new URL(url).origin === location.origin) {
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
  }
});
