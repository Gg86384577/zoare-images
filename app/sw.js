// 裝到主畫面的 app 打開時沒有網路：給一頁看得懂的，附一顆「再試一次」（主畫面的 app 沒有重新整理的按鈕，不然就是一片白）。
// 打開頁面只管這一件事：不存程式、不存資料，有網路的時候跟沒有這一支一樣。
// 另外一件：手機通知（core/push.js 打開的）。伺服器送來 { t 標題, x 內容, u 點了去哪 }，跳出來；點了就打開 app。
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

const DESK = new URL(self.registration.scope).pathname.startsWith("/desk");
self.addEventListener("push", (e) => {
  let n = {};
  try { n = e.data.json(); } catch { /* 看不懂也要跳一則：手機規定收到就要顯示 */ }
  e.waitUntil(self.registration.showNotification(n.t || (DESK ? "QBI bot 有新消息" : "ZOARÉ 有新消息"), { body: n.x || "", icon: `/media/icon-${DESK ? "desk" : "shop"}-192.png`, data: { u: n.u || "" } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const home = self.registration.scope, u = new URL(e.notification.data?.u || "", home), to = u.href.startsWith(home) ? u.href : home;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((all) => {
    const c = all.find((x) => x.url.startsWith(home) && !/[?&]m=/.test(x.url));
    if (!c) return self.clients.openWindow(to);
    c.postMessage({ go: new URL(to).search });
    return c.focus();
  }));
});
