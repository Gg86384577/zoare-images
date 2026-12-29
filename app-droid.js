// 安卓版的下載。商城的安卓 app 不走 Google Play，安裝檔放在 GitHub 的 Releases（標籤 android），客人只看得到我們自己的網址：
//   /app/android        下載頁：按一下下載，照圖裝好
//   /app/android.apk    轉到最新的安裝檔
//   /app/android.json   現在最新是第幾版（app 打開的時候會問，有新的就說一聲）
// 雲端打包好會自己放上去（.github/workflows/droid-release.yml），放好這裡就看得到，不用改程式、不用重新上線。
// 還沒放過任何一版：下載頁會說還沒開放，另外兩個回 404。

import { placeOf } from "./app/js/core/place.js";

const AT = "https://github.com/Gg86384577/zoare-images/releases/download/android/";
const LINE = "https://line.me/R/ti/p/%40475fizio";

/** 最新的那一版 { code 數字越大越新, name 版本, file 檔名, mb 多大 }；還沒有是 null；問不到就丟錯 */
export async function latestDroid(get = fetch) {
  const r = await get(`${AT}android.json`, { cf: { cacheTtl: 300, cacheEverything: true }, signal: AbortSignal.timeout(6000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const d = await r.json();
  if (!Number.isInteger(d.code) || d.code < 1 || !/^\d{1,3}(?:\.\d{1,3}){1,2}$/.test(d.name)) throw new Error("版本資料看不懂");
  return { code: d.code, name: d.name, file: `zoare-${d.name}.apk`, mb: Math.max(1, Math.round(Number(d.size) / 1048576)) || 0 };
}

/* ------------------------------------------------------------------ 下載頁 */

const CSS = `:root{color-scheme:light}*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;background:#fff;color:#14110f;font:16px/1.7 "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif}
main{max-width:560px;margin:auto}.top{overflow:hidden;border-radius:0 0 28px 28px;background:#b0e4ff;padding:26px 20px 0}.logo{display:block;height:34px;width:auto}h1,h2,h3{font-family:"ZO Ming","Noto Serif TC",serif;font-weight:900;text-wrap:balance}h1{font-size:34px;line-height:1.3;margin:22px 0 6px}.sum{margin:0;font-size:16px;max-width:19em}
.phone{width:248px;margin:26px auto -40px;padding:14px 20px 62px;border-radius:38px 38px 0 0;border:1px solid rgba(255,255,255,.85);border-bottom:0;background:linear-gradient(160deg,rgba(255,255,255,.72),rgba(255,255,255,.34));box-shadow:0 24px 48px -24px rgba(20,17,15,.4)}
.st{display:flex;justify-content:space-between;align-items:center;padding:0 4px 14px;font-size:12px;font-weight:700;line-height:1}.st i{width:22px;height:11px;border-radius:4px;background:#14110f;opacity:.8}.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px 12px;align-items:start}.grid i{aspect-ratio:1;border-radius:50%;background:linear-gradient(150deg,rgba(255,255,255,.9),rgba(255,255,255,.3));box-shadow:inset 0 0 0 1px rgba(255,255,255,.7),0 6px 14px -9px rgba(20,17,15,.4)}
.grid span{display:flex;flex-direction:column;align-items:center;gap:5px;font-size:11px;font-weight:700;line-height:1}.grid img{width:100%;border-radius:50%;box-shadow:0 0 0 2px #14110f,0 10px 20px -10px rgba(20,17,15,.55);animation:pop .62s cubic-bezier(.3,1.5,.5,1) .35s both}@keyframes pop{from{transform:scale(.4);opacity:0}}
.in{padding:30px 20px 56px}.go{display:flex;align-items:center;justify-content:center;gap:10px;min-height:58px;padding:8px 22px;border-radius:14px;background:#14110f;color:#fff;font-size:18px;font-weight:700;text-decoration:none;text-align:center}.go:active{transform:scale(.98)}.go svg{flex:none;width:22px;height:22px}.go.soft{background:#f3f2f0;color:#14110f}
.fine{margin:12px 0 0;color:#5c5752;font-size:14px;text-align:center}.box{margin:0;padding:16px 18px;border-radius:14px;background:#ffef9e}.box b{display:block}h2{font-size:23px;line-height:1.4;margin:44px 0 6px}ol{list-style:none;margin:0;padding:0;counter-reset:n}ol li{counter-increment:n;padding:20px 0 22px 44px;position:relative;border-bottom:1px solid #e6e3df}
ol li::before{content:counter(n);position:absolute;left:0;top:21px;width:28px;height:28px;border-radius:50%;background:#14110f;color:#fff;display:grid;place-items:center;font-size:14px;font-weight:700;line-height:1}h3{font-size:18px;line-height:30px;margin:0}li p{margin:4px 0 0;color:#5c5752;font-size:15px}
.art{display:flex;align-items:center;gap:12px;margin-top:12px;min-height:56px;padding:8px 14px;border-radius:16px;background:#f3f2f0;font-weight:600;font-size:15px}.art>span{flex:1;min-width:0}.art u{text-decoration:none;color:#5c5752;font-weight:600}.hit{flex:none;display:inline-flex;align-items:center;min-height:38px;padding:0 16px;border-radius:999px;background:#fff;font-weight:700;box-shadow:0 0 0 2px #14110f}
.sw{flex:none;width:52px;height:30px;border-radius:99px;background:#14110f;position:relative}.sw::after{content:"";position:absolute;right:4px;top:4px;width:22px;height:22px;border-radius:50%;background:#fff}.ap{flex:none;width:36px;height:36px;border-radius:9px}
dl{margin:0}dl div{padding:16px 0;border-bottom:1px solid #e6e3df}dt{font-weight:700}dd{margin:2px 0 0;color:#3d3834}.last{margin-top:32px;display:grid;gap:10px}.last a:not(.go){justify-self:center;display:inline-flex;align-items:center;min-height:44px;color:#14110f}@media(prefers-reduced-motion:reduce){.grid img{animation:none}}`;
const DOWN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/></svg>';

const STEPS = [
  ["按上面的「下載安裝檔」", "手機提醒這種檔案要小心的話，按「仍要下載」就可以。", '<span>zoare.apk</span><b class="hit">仍要下載</b>'],
  ["下載好了，按「開啟」", "出現一排下載的檔案，就按 zoare 那一個。沒看到的話，從螢幕最上面往下拉，點下載好的那一則。", '<span>zoare.apk <u>下載完成</u></span><b class="hit">開啟</b>'],
  ["第一次會問能不能安裝，按「設定」，把開關打開", "開好就會自己跳到下一步；沒有跳的話，按返回。以後更新不會再問。", '<span>允許這個來源的應用程式</span><i class="sw"></i>'],
  ["按「安裝」", "裝好，手機的主畫面就有 ZOARÉ 了。", '<img class="ap" src="/media/icon-shop-192.png" alt=""><span>ZOARÉ</span><b class="hit">安裝</b>'],
];
const ASK = [
  ["為什麼不在 Google Play？", "我們自己放安裝檔，一樣是 ZOARÉ 做的。請只從這一頁下載，別的地方傳來的不要裝。"],
  ["手機跳出「Play 安全防護」？", "不是從 Google Play 裝的 app，手機都會先檢查一次。檢查完，照畫面繼續裝就好。"],
  ["之前的訂單還在嗎？", "用同一個帳號登入，訂單、購物車、會員都在。"],
  ["怎麼更新？", "有新版的時候，打開 app 會跟你說，按「去更新」再裝一次就好，資料都會留著。"],
  ["哪些手機可以裝？", "安卓 8 以上的手機、平板。"],
];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** 下載頁。v＝最新的那一版（latestDroid 給的）、null 還沒有、"down" 現在問不到；ua＝打開的是哪一種手機、哪個瀏覽器 */
export function droidPage(v, ua = "") {
  const p = placeOf({ ua }), box = (b, t) => `<p class="box"><b>${b}</b>${t}</p>`, ready = v && v !== "down";
  const main = v === "down" ? `${box("現在下載不了", "等一兩分鐘，再打開這一頁試一次。")}`
    : !ready ? `${box("還沒開放下載", "安卓版快好了。現在先用網頁版，一樣可以下單、看訂單。")}`
    : p.os === "android" && p.inside ? (p.app === "line" || p.app === "liff" ? `<a class="go" href="/app/android?openExternalBrowser=1">用 Chrome 打開，再下載</a><p class="fine">LINE 裡面不能下載，要換到手機的瀏覽器。</p>`
      : box("這裡面不能下載", "點畫面角落的「⋮」，選「用瀏覽器開啟」，再按下載。"))
    : p.os === "android" ? `<a class="go" href="/app/android.apk">${DOWN}下載安裝檔</a><p class="fine">版本 ${esc(v.name)}${v.mb ? `・約 ${v.mb} MB` : ""}・安卓 8 以上</p>`
    : box(p.os === "ios" ? "這一頁是給安卓手機的" : "請用安卓手機打開這一頁", p.os === "ios" ? "iPhone 用不到這個檔案。用網頁版一樣可以下單、看訂單。" : "把網址傳到手機，用手機的 Chrome 打開，再按下載。");
  return `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ZOARÉ 安卓版下載</title>
<meta name="theme-color" content="#b0e4ff"><meta property="og:title" content="ZOARÉ 安卓版下載"><meta property="og:description" content="批發、女裝、各國代購，一次逛。照圖四步就裝好。"><link rel="icon" href="/media/icon-shop-192.png"><link rel="stylesheet" href="/fonts/fonts.css"><style>${CSS}</style></head>
<body><main><div class="top"><img class="logo" src="/media/logo-cat.png" alt="ZOARÉ"><h1>裝在安卓手機上</h1><p class="sum">批發、女裝、各國代購，一個 app 逛完。</p>
<div class="phone" aria-hidden="true"><div class="st"><b>9:41</b><i></i></div><div class="grid"><i></i><i></i><i></i><i></i><i></i><i></i><span><img src="/media/icon-shop-192.png" alt="">ZOARÉ</span><i></i></div></div></div>
<div class="in">${main}
${ready ? `<h2>四步就裝好</h2><ol>${STEPS.map(([t, n, art]) => `<li><h3>${t}</h3><p>${n}</p><div class="art" aria-hidden="true">${art}</div></li>`).join("")}</ol>` : ""}
<h2>想先知道的</h2><dl>${ASK.map(([q, a]) => `<div><dt>${q}</dt><dd>${a}</dd></div>`).join("")}</dl>
<div class="last">${ready && p.os === "android" ? `<a class="go soft" href="${LINE}">裝不起來？用 LINE 問我們</a>` : '<a class="go soft" href="/app/">先用網頁版逛</a>'}<a href="/app/privacy">隱私權政策</a></div>
</div></main></body></html>`;
}

/** /app/android、/app/android.apk、/app/android.json；其他的回 null */
export async function droid(url, ua = "", get = fetch) {
  const what = /^\/app\/android(\.apk|\.json)?\/?$/.exec(url.pathname); if (!what) return null;
  let v = null; try { v = await latestDroid(get); } catch (e) { v = "down"; }
  const plain = (status, text) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  if (what[1] === ".json") return v && v !== "down" ? new Response(JSON.stringify({ code: v.code, name: v.name, url: `${url.origin}/app/android` }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" } }) : plain(v ? 503 : 404, "");
  if (what[1] === ".apk") return v && v !== "down" ? new Response(null, { status: 302, headers: { location: AT + v.file, "cache-control": "no-store", "referrer-policy": "no-referrer" } }) : plain(v ? 503 : 404, v ? "現在下載不了，等一兩分鐘再試一次" : "還沒開放下載");
  return new Response(droidPage(v, ua), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", vary: "user-agent", "x-content-type-options": "nosniff", "referrer-policy": "same-origin" } });
}
