// 裝到主畫面的 app 打開時沒有網路：給一頁看得懂的，附一顆「再試一次」（主畫面的 app 沒有重新整理的按鈕，不然就是一片白）。
// 只管「打開頁面」這一件事：不存程式、不存資料，有網路的時候跟沒有這一支一樣。
// 商城、調度台、VIP 的店都用這一頁，所以不寫是誰的店。
const PAGE = `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>現在沒有網路</title><style>
body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;box-sizing:border-box;background:#fff;color:#14110f;font:500 15px/1.6 "PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;text-align:center}
h1{margin:0;font:800 26px/1.3 "Songti TC","Noto Serif TC",serif}p{margin:0 0 14px;color:#5c5752}
button{min-height:52px;padding:0 34px;border:0;border-radius:12px;background:#14110f;color:#fff;font:700 16px/1 inherit;font-family:inherit}
</style></head><body><h1>現在沒有網路</h1><p>連上網路之後，按一下就會打開。</p><button type="button" onclick="location.reload()">再試一次</button></body></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate" || e.request.method !== "GET") return;
  e.respondWith(fetch(e.request).catch(() => new Response(PAGE, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } })));
});
