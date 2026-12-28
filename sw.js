const CACHE_NAME = "botonfutbol-3d-v1.24.1";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./style.css?v=1.24.0",
  "./manifest.json",
  "./data/clubs.json?v=1.9.18",
  "./i18n.js?v=1.24.0",
  "./sound.js?v=1.9.15",
  "./standalone_adapter.js?v=1.24.1",
  "./game/vendor/three.min.js?v=1.1.0",
  "./game/edition.js?v=1.23.1",
  "./game/progression.js?v=1.23.1",
  "./game/achievements.js?v=1.9.22",
  "./game/themes.js?v=1.23.1",
  "./game/attributes.js?v=1.23.1",
  "./game/physics.js?v=1.19.0",
  "./game/rules.js?v=1.23.2",
  "./game/tactics_board.js?v=1.23.1",
  "./game/ai.js?v=1.17.2",
  "./game/replays.js?v=1.1.0",
  "./game/online.js?v=1.10.3",
  "./game/championship.js?v=1.19.0",
  "./game/challenges.js?v=1.9.34",
  "./game/training.js?v=1.23.1",
  "./game/renderer.js?v=1.23.1",
  "./game/renderer3d.js?v=1.23.1",
  "./game/tutorial.js?v=1.14.0",
  "./game/game_ui.js?v=1.24.1",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/stadium_bg.jpg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Para index.html / navegación: intentar red primero (toma actualizaciones rápido) con respaldo offline en caché
  const isNav = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith("/index.html");
  if (isNav) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() => caches.match(req).then((c) => c || caches.match("./index.html")))
    );
    return;
  }

  // Para JS/CSS versionados (?v=...) e imágenes estáticas (escudos/fotos/texturas):
  // Cache-First estricto (0 bytes de red en visitas repetidas; las actualizaciones cambian CACHE_NAME y ?v=)
  const isImmutable = url.search.includes("v=") || /\.(png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(url.pathname);
  if (isImmutable) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        });
      })
    );
    return;
  }

  // Otros recursos no versionados (manifest.json, etc.): caché primero con actualización en segundo plano
  event.respondWith(
    caches.match(req).then((cached) => {
      const netFetch = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || netFetch;
    })
  );
});
