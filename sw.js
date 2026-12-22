// Offline support: cache the app files on first load, then serve them when the network is gone.
// Same-origin GET only. Bump CACHE when files change so old copies are replaced.
const CACHE = "gratitude-jar-v2";
const FILES = [
  "./", "index.html", "app.js", "jar.js", "jarlink.js", "art.js", "shell.js", "share.js", "series-config.js", "styles.css",
  "tokens/tokens.css", "tokens/motion.css", "tokens/graphics.js", "favicon.svg", "favicon-32.png", "apple-touch-icon.png", "manifest.webmanifest",
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  // Network first (fresh when online), cache when offline.
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match("index.html"))),
  );
});
