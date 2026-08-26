"use strict";

const CACHE = "marketcloser-shell-v10";
const SHELL = [
  "./",
  "./index.html",
  "./legal.html",
  "./styles.css?v=7",
  "./decision-core.js?v=7",
  "./adaptation-core.js?v=7",
  "./terminology-core.js?v=7",
  "./review-workflow-core.js?v=7",
  "./yandex-direct-core.js?v=7",
  "./app.js?v=7",
  "./pilot-shell.js?v=7",
  "./yandex-direct-adapter.js?v=7",
  "./audit.schema.json",
  "./manifest.webmanifest",
  "./icon.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== self.location.origin) return;
  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).catch(async () => (await caches.match(event.request)) || caches.match("./index.html")));
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request).then((response) => {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(event.request, copy));
      return response;
    }))
  );
});
