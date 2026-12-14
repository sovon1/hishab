const cacheName = "daybreak-1";
self.addEventListener("install", (event) =>
  event.waitUntil(self.skipWaiting()),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("message", (event) => {
  const staticAssets = event.data?.assets;
  if (!Array.isArray(staticAssets)) return;
  const files = [
    "/",
    "/day.svg",
    "/night.svg",
    "/icon.png",
    "/small.png",
    "/manifest.webmanifest",
    ...staticAssets.filter(
      (url) =>
        typeof url === "string" &&
        url.startsWith(location.origin + "/_next/static/"),
    ),
  ];
  event.waitUntil(
    caches.open(cacheName).then(async (cache) => {
      await Promise.allSettled(
        [...new Set(files)].map(async (url) => {
          if (!(await cache.match(url))) await cache.add(url);
        }),
      );
    }),
  );
});
// Store only the app shell. Household JSON never enters the shared HTTP cache.
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (
    req.method !== "GET" ||
    url.origin !== location.origin ||
    url.pathname.startsWith("/api/") ||
    req.headers.has("rsc")
  )
    return;
  if (
    req.mode !== "navigate" &&
    !["font", "script", "style", "image"].includes(req.destination)
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      const key = req.mode === "navigate" ? "/" : req;
      try {
        const response = await fetch(req);
        if (response.ok) await cache.put(key, response.clone());
        return response;
      } catch {
        return (await cache.match(key)) || Response.error();
      }
    })(),
  );
});
