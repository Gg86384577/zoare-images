/* ZOARÉ管家
   JSON 與頁面導覽走網路優先，離線才用上次成功的內容。
   GitHub Pages 會給 Cache-Control: max-age=600，而且忽略網址後面的查詢字串，
   所以這裡用 cache:"no-store" 避開瀏覽器自己的快取。
   api.github.com 的即時狀態不經過這個 worker，避免把舊的 API 回應存下來。 */
const PREFIX = "zoare-guanjia-";
const CACHE = PREFIX + "v1";
const SHELL = ["./", "./index.html", "./manifest.json", "./icon-180.png", "./icon.png", "./status.json"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map(async (path) => {
      try {
        const url = new URL(path, self.registration.scope).toString();
        const res = await fetch(url, { cache: "no-store" });
        if (res && res.ok) await store(cache, url, res);
      } catch (e) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.hostname === "api.github.com") return;
  if (url.origin !== self.location.origin) return;
  if (req.headers.has("range")) return;
  const fresh = url.pathname.endsWith(".json") || req.mode === "navigate" || url.pathname.endsWith(".html") || url.pathname.endsWith("/");
  event.respondWith(fresh ? networkFirst(req) : cacheFirst(req));
});

async function store(cache, url, response) {
  const headers = new Headers(response.headers);
  headers.delete("cache-control");
  headers.delete("expires");
  const body = await response.blob();
  await cache.put(url, new Response(body, { status: response.status, statusText: response.statusText, headers }));
}

function cleanURL(request) {
  const url = new URL(request.url);
  url.search = "";
  url.hash = "";
  return url.toString();
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const url = cleanURL(request);
  try {
    const fresh = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(4000), headers: { "Cache-Control": "no-cache", "Pragma": "no-cache" } });
    if (fresh && fresh.ok) {
      try { await store(cache, url, fresh.clone()); } catch (e) {}
      return fresh;
    }
    const cached = await fromCache(cache, url);
    if (cached && fresh && fresh.status >= 500) return cached;
    if (fresh) return fresh;
  } catch (e) {}
  const cached = await fromCache(cache, url);
  if (cached) return cached;
  return new Response("offline", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

async function fromCache(cache, url) {
  const cached = await cache.match(url);
  if (!cached) return null;
  const headers = new Headers(cached.headers);
  headers.set("X-ZOARE-Cache", "1");
  const body = await cached.blob();
  return new Response(body, { status: cached.status, statusText: cached.statusText, headers });
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const url = cleanURL(request);
  const hit = await cache.match(url);
  if (hit) {
    fetch(url, { cache: "no-store" }).then((res) => { if (res && res.ok) return store(cache, url, res); }).catch(() => {});
    return hit;
  }
  try {
    const fresh = await fetch(url, { cache: "no-store" });
    if (fresh && fresh.ok) { try { await store(cache, url, fresh.clone()); } catch (e) {} }
    return fresh;
  } catch (e) {
    return new Response("", { status: 504, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
