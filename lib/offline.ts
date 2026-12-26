/** Saves everything the app needs, including the engine, for use without a connection. */
export async function saveForOffline() {
  await navigator.serviceWorker.ready;
  // Parts of the app that otherwise load only when first needed.
  await Promise.all([import("jszip"), import("pdfjs-dist/legacy/build/pdf.mjs")]);

  const list: string[] = await (await fetch("/precache.json")).json();
  const loaded = performance.getEntriesByType("resource").map((e) => e.name);
  const linked = [...document.querySelectorAll<HTMLLinkElement & HTMLScriptElement>("link[href], script[src]")].map((e) => e.href || e.src);
  const all = new Set(
    ["/", ...list, ...loaded, ...linked].map((u) => new URL(u, location.href)).filter((u) => u.origin === location.origin).map((u) => u.href),
  );

  const cache = await caches.open("pagecinch-v1"); // the same cache sw.js reads
  const queue = [...all];
  const next = async () => {
    for (let url = queue.pop(); url; url = queue.pop()) {
      if (await cache.match(url)) continue;
      const response = await fetch(url);
      if (response.status === 200) await cache.put(url, response);
    }
  };
  await Promise.all(Array.from({ length: 6 }, next));
}
