/* ACADION Installable PWA Service Worker (network-first, never caches sensitive student API responses) */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Network-first passthrough to guarantee fresh authenticated data
});
