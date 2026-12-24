// MuseWave Service Worker v5
// Strategy: network-first for all same-origin GET requests.
// Falls back to cache when offline. Never blocks install on missing files.
//
// Navigation and shell requests bypass the HTTP cache so an installed PWA
// receives fresh HTML/manifest references after a deploy. The client can ask
// this worker to skip waiting or clear caches via postMessage; see
// src/lib/pwa/update.ts.

const CACHE_NAME = "musewave-v5";

// App shell — pre-cached during install for offline support
const SHELL_URLS = [
  "/",
  "/favicon.png",
  "/favicon_io/android-chrome-192x192.png",
  "/favicon_io/android-chrome-512x512.png",
  "/favicon_io/apple-touch-icon.png",
  "/manifest.json",
];

// Files whose contents must always reflect the latest deploy when online.
function shouldBypassHttpCache(request, url) {
  return (
    request.mode === "navigate" ||
    url.pathname === "/" ||
    url.pathname === "/index.html" ||
    url.pathname === "/manifest.json" ||
    url.pathname === "/sw.js"
  );
}

function offlineResponse() {
  return new Response("Offline — resource not available", {
    status: 503,
    statusText: "Service Unavailable",
    headers: { "Content-Type": "text/plain" },
  });
}

// ── Install ───────────────────────────────────────────────────────────────────
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        SHELL_URLS.map(async (url) => {
          try {
            // Avoid copying stale HTTP-cached shell files into the new cache.
            const response = await fetch(url, { cache: "no-store" });
            if (response.ok) await cache.put(url, response);
          } catch {
            // Missing/offline shell files must not block install.
          }
        })
      )
    )
  );
});

// ── Activate ──────────────────────────────────────────────────────────────────
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

// ── Messages ──────────────────────────────────────────────────────────────────
self.addEventListener("message", (event) => {
  const data = event.data && typeof event.data === "object" ? event.data : {};

  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }

  if (data.type === "CLEAR_CACHES") {
    event.waitUntil(
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
        .catch(() => {})
    );
  }
});

// ── Fetch ─────────────────────────────────────────────────────────────────────
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Pass through: non-GET, API calls, range requests, cross-origin,
  // chrome-extension, and the service worker script itself.
  if (
    request.method !== "GET" ||
    url.pathname.startsWith("/api/") ||
    url.origin !== self.location.origin ||
    url.protocol === "chrome-extension:" ||
    request.headers.has("range")
  ) {
    return;
  }

  // Never serve a cached service worker script.
  if (url.pathname === "/sw.js") {
    return;
  }

  const networkFetch = shouldBypassHttpCache(request, url)
    ? fetch(request, { cache: "no-store" })
    : fetch(request);

  // Keep the worker alive until the background cache write finishes.
  let finishCacheWrite = () => {};
  const cacheWriteDone = new Promise((resolve) => {
    finishCacheWrite = resolve;
  });
  event.waitUntil(cacheWriteDone);

  // Network-first: try network, write to cache, fall back to cache on failure
  event.respondWith(
    networkFetch
      .then((networkResponse) => {
        if (networkResponse.ok) {
          const clone = networkResponse.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(request, clone))
            .catch(() => {})
            .finally(finishCacheWrite);
        } else {
          finishCacheWrite();
        }
        return networkResponse;
      })
      .catch(() =>
        caches
          .match(request)
          .then((cached) => {
            if (cached) return cached;
            // For page navigations, serve the cached root so the SPA can handle routing
            if (request.mode === "navigate") {
              return caches.match("/").then((root) => root || offlineResponse());
            }
            return offlineResponse();
          })
          .finally(finishCacheWrite)
      )
  );
});
