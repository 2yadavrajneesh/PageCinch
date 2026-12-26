// Keeps a copy of the app so the installed version opens and compresses without a connection.
// The network is asked first, so a new deployment shows up as soon as you are online.
const CACHE = "pagecinch-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // Build files have their content in their name, so a saved copy is never out of date.
      if (url.pathname.startsWith("/_next/static/")) {
        const saved = await cache.match(request);
        if (saved) return saved;
      }
      try {
        const fresh = await fetch(request);
        if (fresh.status === 200) event.waitUntil(cache.put(request, fresh.clone()).catch(() => {}));
        return fresh;
      } catch (error) {
        const saved = await cache.match(request, { ignoreSearch: request.mode === "navigate" });
        if (saved) return saved;
        throw error;
      }
    })(),
  );
});
