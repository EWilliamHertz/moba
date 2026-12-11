/*
 * Glimmerfall Arena service worker.
 *
 * The shell opens offline, hashed build assets are cached first and refreshed
 * in the background. Firebase calls, the arena WebSocket and media range
 * requests are never touched, and the large GLB/MP3 payloads stay out of the
 * cache so Safari does not evict the whole site.
 *
 * `BUILD` is filled by scripts/sw-manifest.mjs after `vite build`, so the first
 * visit stores the hashed script and stylesheet too and a later offline open
 * still boots a playable client.
 */
const CACHE = "glimmerfall-shell-v1";
const BUILD = [];
const MAX_ASSETS = 120;
const SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([...SHELL, ...BUILD]))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_ASSETS) return;
  // The shell is added first, so a plain oldest-first trim would delete the
  // offline page before any hashed asset. Only build output may go.
  const shell = new Set(SHELL.map((path) => new URL(path, self.location.origin).href));
  const removable = keys.filter((request) => !shell.has(request.url));
  await Promise.all(
    removable.slice(0, keys.length - MAX_ASSETS).map((request) => cache.delete(request)),
  );
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put("/index.html", response.clone());
    return response;
  } catch {
    return (await cache.match(request)) || (await cache.match("/index.html")) || Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) {
    cache
      .put(request, response.clone())
      .then(() => trim(cache))
      .catch(() => undefined);
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/ws" || url.pathname === "/health") return;
  if (request.headers.has("range")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
    return;
  }

  // Small, immutable build output only; models and music are streamed live.
  if (!/\.(?:js|css|woff2?|png|jpe?g|webp|svg)$/i.test(url.pathname)) return;
  event.respondWith(cacheFirst(request));
});
