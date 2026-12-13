// Stores every game file on the phone at first visit, so the game then runs with no internet.
// Online, it still fetches fresh files first so updates reach players.
const CACHE = 'ver-v7';
const FILES = ['./', 'index.html', 'game.js', 'models.js', 'style.css', 'manifest.webmanifest', 'lib/three.module.min.js', 'lib/jsQR.js',
  'rooms/clockmaker.js', 'rooms/tomb.js', 'rooms/deepsea.js', 'rooms/library.js', 'rooms/pirate.js', 'cards.js',
  'rooms/space.js', 'rooms/haunted.js', 'rooms/dino.js', 'rooms/arctic.js', 'rooms/detective.js', 'rooms/candy.js', 'rooms/bonus.js', 'rooms/layouts.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
