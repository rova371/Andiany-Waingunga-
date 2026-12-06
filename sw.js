// Service worker : l'app s'ouvre hors connexion grâce à une copie gardée en
// mémoire, MAIS quand il y a du réseau il va toujours chercher la version la
// plus récente (plus de vieux fichiers qui restent coincés après une mise à
// jour). Les échanges avec Firebase et ntfy ne passent jamais par ici :
// Firestore gère lui-même son cache hors-ligne et l'envoi des messages en
// attente dès que le réseau revient.

const CACHE_NAME = 'andiany-mamikely-v9';
const FILES_TO_CACHE = [
  './',
  './index.html',
  './css/style.css?v=9',
  './js/app.js?v=9',
  './js/firebase-config.js?v=9',
  './manifest.json',
  './icons/logo.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // un fichier qui manque ne doit pas empêcher les autres d'être gardés
      Promise.all(FILES_TO_CACHE.map((u) => cache.add(u).catch(() => {})))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = req.url;
  // Les envois (POST) et tout ce qui touche Firebase / Google / ntfy partent
  // directement au réseau, sans jamais passer par notre cache.
  if(req.method !== 'GET') return;
  if(url.includes('googleapis.com') || url.includes('gstatic.com') || url.includes('firebaseio.com') || url.includes('google.com') || url.includes('ntfy.sh')){
    return;
  }
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if(res && res.status === 200){
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: false }).then((m) => m || caches.match('./index.html')))
  );
});
