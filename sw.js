/* Service worker de «combina ≈»: permet instal·lar l'app i obrir-la sense connexió.
 * Estratègia «primer la xarxa»: sempre es carrega la versió més nova si hi ha internet;
 * la còpia desada només s'usa sense connexió. Només desa fitxers del mateix lloc. */
var CACHE = 'combina-v41';
var SHELL = ['./', 'index.html', 'css/styles.css', 'css/ofici.css', 'js/config.js', 'js/expr.js', 'js/reptes.js', 'js/puzzle.js',
  'js/medals.js', 'js/backend.js', 'js/sound.js', 'js/exacte.js', 'js/app.js', 'manifest.webmanifest', 'img/icon-192.png', 'fonts/fonts.css', 'privacitat.html'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

/* Avís de les 9:00: el servidor envia { title, body, url, tag } xifrat; aquí només es mostra. */
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = {}; }
  e.waitUntil(self.registration.showNotification(d.title || 'combina\u00a0≈', {
    body: d.body || 'El repte d’avui ja és aquí.',
    icon: 'img/icon-192.png',
    tag: d.tag || 'repte',
    data: { url: d.url || './?ref=avis' }
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = new URL((e.notification.data && e.notification.data.url) || './?ref=avis', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.url.indexOf(self.registration.scope) === 0 && 'navigate' in c)
        return c.focus().then(function () { return c.navigate(url); }).catch(function () { return self.clients.openWindow(url); });
    }
    return self.clients.openWindow(url);
  }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(fetch(req).then(function (res) {
    if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (m) { return m || caches.match('index.html'); });
  }));
});
