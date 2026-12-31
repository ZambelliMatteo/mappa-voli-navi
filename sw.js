/* WAVRadar service worker — build 20261231c
   Scopo: installabilita PWA (Android WebAPK: i link del dominio possono
   aprirsi nell'app installata) + riserva offline della sola interfaccia.
   Regole: network-first sempre; cache solo app shell same-origin;
   dati live, tile e API cross-origin NON vengono mai cachati ne serviti
   vecchi. */
"use strict";
const CACHE = "wavradar-shell-20261231c";
const SHELL = [
  "./",
  "./index.html",
  "./style.css?v=20261231c",
  "./app.js?v=20261231c",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
  "./favicon-32.png",
  "./favicon-16.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  /* Cross-origin (API live, tile, foto, proxy): rete diretta, mai cache. */
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    /* Network-first: pagina fresca; offline -> interfaccia in cache. */
    event.respondWith(
      fetch(req).catch(() => caches.match("./index.html", { ignoreSearch: true }))
    );
    return;
  }

  /* Asset same-origin: network-first, aggiorna la cache, fallback offline. */
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: false }))
  );
});
