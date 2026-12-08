/* Service worker: guarda la app para usarla sin internet. */
var CACHE = 'revisorhtml-v5';
var FILES = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/vendor/capacitor.js', 'js/anchor.js', 'js/review.js', 'js/markdown.js', 'js/htmlmath.js', 'js/sample.js', 'js/app.js',
  'css/markdown.css', 'vendor/marked/marked.umd.js', 'vendor/hljs/highlight.min.js', 'vendor/hljs/github.min.css',
  'vendor/katex/katex.min.js', 'vendor/katex/katex.min.css',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'
].concat([
  'KaTeX_AMS-Regular',
  'KaTeX_Caligraphic-Bold',
  'KaTeX_Caligraphic-Regular',
  'KaTeX_Fraktur-Bold',
  'KaTeX_Fraktur-Regular',
  'KaTeX_Main-Bold',
  'KaTeX_Main-BoldItalic',
  'KaTeX_Main-Italic',
  'KaTeX_Main-Regular',
  'KaTeX_Math-BoldItalic',
  'KaTeX_Math-Italic',
  'KaTeX_SansSerif-Bold',
  'KaTeX_SansSerif-Italic',
  'KaTeX_SansSerif-Regular',
  'KaTeX_Script-Regular',
  'KaTeX_Size1-Regular',
  'KaTeX_Size2-Regular',
  'KaTeX_Size3-Regular',
  'KaTeX_Size4-Regular',
  'KaTeX_Typewriter-Regular'
].map(function (f) { return 'vendor/katex/fonts/' + f + '.woff2'; }));

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// red primero (para recibir actualizaciones) y caché si no hay conexión.
// cache: 'no-cache' pide al servidor la versión vigente aunque el navegador tenga una copia reciente,
// así una actualización se ve con una sola recarga.
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(function (res) {
      if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
      return res;
    }).catch(function () {
      return caches.match(e.request, { ignoreSearch: true }).then(function (r) { return r || caches.match('index.html'); });
    })
  );
});
