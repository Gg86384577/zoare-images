// 只給測試用：把 app/ 開成示範版網頁，網址第一段決定頂端用哪一種做法。node tools/webtop/serve.mjs 8790
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../app/", import.meta.url));
const TYPE = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".mp4": "video/mp4" };
const roof = (css) => `<i id="t-roof" style="position:fixed;left:0;right:0;top:0;height:14px;z-index:9999;pointer-events:none;background-color:#cfd8e1;${css}"></i>`;
const long = "<style>html{height:auto!important;overflow:visible!important}body{height:calc(100% + 1px)!important;min-height:calc(100vh + 1px);overflow:visible!important}#stage{position:fixed!important;inset:0;height:auto!important}</style>";
// g 網站真正的做法｜a 沒有那一條｜b 頂端一條實色｜c 頂端一條看不見的（只有底色的設定）｜d 整頁可以捲 1px＋實色｜e 整頁可以捲 1px＋看不見的｜f 只有整頁可以捲
export const WAYS = { a: "<style>.roof{display:none!important}</style>", g: "", b: roof(""), c: roof("-webkit-background-clip:text;background-clip:text"), d: long + roof(""), e: long + roof("-webkit-background-clip:text;background-clip:text"), f: long };
createServer(async (q, r) => {
  const [, way, ...rest] = new URL(q.url, "http://x").pathname.split("/"), p = normalize(rest.join("/") || "index.html");
  if (!(way in WAYS) || p.startsWith("..")) { r.writeHead(404).end(); return; }
  try {
    let b = await readFile(join(ROOT, p));
    if (/^(index|desk)\.html$/.test(p)) {
      const say = `<script>addEventListener("load",()=>setTimeout(()=>{const d=document.createElement("div");d.style.cssText="position:absolute;left:0;top:0;height:env(safe-area-inset-top,0px)";document.body.append(d);fetch("/a/x-say?"+encodeURIComponent("${way} "+navigator.userAgent.replace(/.*OS (\\S+) .*/,"$1")+" inner "+innerWidth+"x"+innerHeight+" safe "+d.offsetHeight+" media "+matchMedia("(display-mode: standalone)").matches+" roof "+[...document.querySelectorAll(".roof")].map(x=>getComputedStyle(x).display+getComputedStyle(x).backgroundColor)+" home "+navigator.standalone))},1500))</script>`;
      b = Buffer.from(String(b).replace("</body>", () => WAYS[way] + say + "</body>"));
    }
    r.writeHead(200, { "content-type": TYPE[extname(p)] || "application/octet-stream", "cache-control": "no-store" }).end(b);
  } catch { if (p === "x-say") console.log("說：", decodeURIComponent(q.url.split("?")[1] || "")); r.writeHead(404).end(); }
}).listen(+process.argv[2] || 8790);
