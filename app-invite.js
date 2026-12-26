// 裝到手機：客人在 LINE 傳「裝到手機」，回他自己的連結。go=install 打開就是教怎麼裝的那一頁。
// 先在 LINE 裡面打開，不直接跳到手機的瀏覽器：購物車、我的商城平常存在 LINE 裡面，從那裡按一下「用 Safari 打開」才會一起搬過去（app/js/live/bag.js）。

const SIMPLE = { 装: "裝", 机: "機", 载: "載", 软: "軟", 件: "體", 体: "體", 画: "畫", 么: "麼", 进: "進" };      // 簡體鍵盤、用講的打出來的字
/** 是不是在問「怎麼裝到手機」 */
export function wantsApp(text) {
  const t = String(text || "").replace(/\s/g, "").replace(/[装机载软件体画么进]/g, (c) => SIMPLE[c]);
  return /^(?:怎麼|如何|我要|想要?|可以)?(?:安?裝(?:到|在|進)(?:手機|主畫面)(?:上|裡)?|加[到入]主畫面|(?:安裝|下載)(?:手機)?(?:app|軟體)|安裝)(?:嗎|呢)?[？?]?$/i.test(t)
    || /^(?:有|有沒有)?(?:手機)?(?:app|軟體)(?:嗎)?[？?]?$/i.test(t);
}

const out = (link, page) => `${link.replace(/\/(?:shop|admin)\?/, `/${page}/?`)}&go=install`;
/** shop：這位客人的商城連結（shopLink）；admin：老闆本人才有的後台連結（adminLink） */
export function appInvite(shop, admin = "") {
  return `📱 把 ZOARÉ 裝到手機\n\n點連結，照畫面上的步驟做，主畫面就會多一個圖示，以後點一下就打開👇\n${out(shop, "app")}\n\n（連結是您專用的，請不要轉傳）`
    + (admin ? `\n\n🤖 你的 QBI bot｜自動化平台也可以裝👇\n${out(admin, "desk")}\n（只有你的帳號能用，請不要轉傳）` : "");
}

/**
 * /shop/liff?ext=1（app/js/live/shop.js 的 homeLink）：用 LINE 登入進來的客人，人在 LINE 自己開的視窗裡，網址帶 openExternalBrowser 沒有用，
 * 要請 LINE 的程式幫忙用手機的瀏覽器打開。登入代號從這支手機裡拿（同一個網站存的），不放在這一頁的網址上。
 * ext=1 打開「裝到手機」｜ext=home 打開首頁；b=1 購物車那些已經打包好了
 */
export function outPage(liffId) {
  return new Response(`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>用手機的瀏覽器打開</title><style>
body{margin:0;min-height:100vh;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:10px;padding:28px 24px;background:#fff;color:#14110f;font:500 15px/1.65 "PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif}
h1{margin:0;font:800 26px/1.35 "Songti TC","Noto Serif TC",serif}p{margin:0;color:#5c5752}button,a{display:flex;align-items:center;justify-content:center;min-height:52px;border:0;border-radius:12px;font:700 16px/1 "PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;text-decoration:none}
button{margin-top:14px;background:#14110f;color:#fff}a{color:#14110f;background:#f4f4f3}[hidden]{display:none}
</style></head><body><h1 id="h">正在打開手機的瀏覽器…</h1><p id="p">跳過去之後，照著做就好。</p><button id="c" type="button" hidden>複製連結</button><a id="b" href="/app/?go=install" hidden>回到上一頁</a>
<script src="https://static.line-scdn.net/liff/edge/2/sdk.js"></script><script>
(async()=>{const $=(i)=>document.getElementById(i),q=new URLSearchParams(location.search);let t="";
try{t=localStorage.getItem("zo_t")||""}catch(e){}
const u=new URLSearchParams();if(/^U[0-9a-f]{32}\\.[\\w-]{16,64}$/.test(t))u.set("t",t);if(q.get("ext")!=="home")u.set("go","install");if(q.get("b")==="1")u.set("b","1");u.set("openExternalBrowser","1");
const url=location.origin+"/app/?"+u;
const help=(h,p)=>{$("h").textContent=h;$("p").textContent=p;$("c").hidden=$("b").hidden=false};
$("c").onclick=async()=>{try{await navigator.clipboard.writeText(url);$("c").textContent="複製好了，貼到瀏覽器"}catch(e){prompt("長按複製這條連結",url)}};
try{await liff.init({liffId:${JSON.stringify(liffId)}});if(!liff.isInClient()){location.replace(url);return}
liff.openWindow({url,external:true});setTimeout(()=>help("已經用瀏覽器打開了","沒有看到的話：複製連結，貼到 Safari 或 Chrome。這條連結是你專用的，不要傳給別人。"),1200)}
catch(e){help("這裡跳不出去","複製連結，貼到 Safari 或 Chrome 打開。這條連結是你專用的，不要傳給別人。")}})();
</script></body></html>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "same-origin" } });
}
