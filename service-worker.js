"use strict";
const CACHE = "momentumvelo-public-v13";
const PAGES = new Set(["/mercados", "/radar", "/practica", "/comparar", "/offline"]);
const OFFLINE_ENTRY_POINTS = new Set(["/", "/centro-operaciones"]);
const ASSETS = new Set([
  "/neon-tools.css", "/images/markets-calm.webp", "/images/markets-calm-mobile.webp", "/images/radar-calm.webp", "/images/radar-calm-mobile.webp", "/images/practice-calm.webp", "/images/practice-calm-mobile.webp", "/images/academy-calm.webp", "/images/academy-calm-mobile.webp", "/images/compare-calm.webp", "/images/compare-calm-mobile.webp",
  "/responsive-shell.css", "/panel.css", "/practica-promos.css", "/mercados.css", "/neon.css", "/neon-unificado.css", "/styles.css",
  "/practica.css", "/comparar.css", "/pwa.css", "/pwa.js", "/workspace-core.js",
  "/market-catalog.js", "/market-route-core.js", "/mercados-global.js", "/mercados.js", "/detector-core.js", "/detector-chart-core.js",
  "/detector-chart.js", "/mercados-detector.js", "/radar-feed.js", "/radar-core.js", "/radar-history.js", "/radar.js", "/radar-enhancements.css",
  "/practica-core.js", "/practica.js", "/practica-review-core.js", "/practica-review.js",
  "/comparador-core.js", "/comparar.js", "/site.js",
  "/images/practica-neon.webp", "/images/diario-neon.webp",
  "/icons/icon-192.png", "/icons/icon-512.png"
]);
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([...PAGES, ...ASSETS])));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith("momentumvelo-public-") && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  const publicResource = PAGES.has(url.pathname) || ASSETS.has(url.pathname);
  const entryNavigation = request.mode === "navigate" && OFFLINE_ENTRY_POINTS.has(url.pathname);
  // Authentication, payments, APIs, user files and third-party quotes are never cached.
  if (request.method !== "GET" || url.origin !== self.location.origin
      || (!publicResource && !entryNavigation)) return;
  event.respondWith((async () => {
    const key = url.pathname;
    try {
      const response = await fetch(request);
      if (publicResource && response.ok && response.type === "basic") {
        // Storage is optional: its failure must never discard fresh network data.
        try {
          const cache = await caches.open(CACHE);
          await cache.put(key, response.clone());
        } catch (_) { /* Keep the successful network response. */ }
      }
      return response;
    } catch (error) {
      try {
        const cache = await caches.open(CACHE);
        const saved = publicResource ? await cache.match(key) : null;
        if (saved) return saved;
        if (request.mode === "navigate") {
          const offline = await cache.match("/offline");
          if (offline) return offline;
        }
      } catch (_) { /* Without a saved response, preserve the network error. */ }
      throw error;
    }
  })());
});
