// 給模擬器連的伺服器：跟線上同一份程式、同一份商品檔（兩萬多件），資料放記憶體，關掉就沒了。Google、Apple、LINE 是假的，不會連出去。
//   node tools/live.mjs <埠> <憑證.pem> <鑰匙.pem>
// app 只肯連加密的網址，所以要給憑證（tools/shots.sh 自己做一張、裝進模擬器）。審查用的代碼是測試的那一組，不是真的。
//   假的 Google、Apple、LINE：手機的瀏覽器打開是一整頁「按這裡登入」，按了才帶著票回 app（跟真的一樣，是送出表單之後轉過來的）；不是瀏覽器來問的，馬上就登入好。GET /__who?sub=bea&name=王小明 換一個人；why=access_denied 假裝他按了取消
//   GET /__down?ms=8000   接下來這麼久假裝壞掉（每個都回 503）；GET /__log 到現在每一個網址問了幾次、最慢多久、最大多大
//   APK=<安裝檔>          下載頁（/app/android）真的可以下載這一個；GET /__new?code=2 假裝出了更新的一版
import { createServer } from "node:https";
import { readFileSync } from "node:fs";
import { server, CODE, DAIGOU } from "../brain/tests/server.mjs";
import { legal } from "../../app-legal.js";
import { droid } from "../../app-droid.js";

const [port, cert, key] = process.argv.slice(2), s = server({ review: true, items: JSON.parse(readFileSync(new URL("../../catalog.json", import.meta.url), "utf8")), more: DAIGOU });
s.env.APPLE_WEB_ID = "tw.test.web";          // 安卓、網頁用 Apple 登入走網頁；iPhone 走手機自己的，用不到這個
const seen = new Map(), say = process.stdout, APK = process.env.APK ? readFileSync(process.env.APK) : null;
let newest = 1;
/** 下載頁和安裝檔：版本那一份是這裡給的，檔案不去 GitHub 拿，轉到這台電腦上的 */
async function apk(url, ua) {
  if (url.pathname.startsWith("/__apk/") && APK) return new Response(APK, { headers: { "content-type": "application/vnd.android.package-archive", "content-disposition": `attachment; filename=${url.pathname.slice(7)}` } });
  const r = await droid(url, ua, async () => (APK ? Response.json({ code: newest, name: "1.0", size: APK.length }) : new Response("", { status: 404 }))), to = r?.headers.get("location");
  return to ? new Response(null, { status: 302, headers: { location: "/__apk/" + to.split("/").pop() } }) : r;
}
/** 下載頁上的圖和字型 */
const KIND = { css: "text/css", woff2: "font/woff2", png: "image/png" }, still = (p) => { const m = /^\/(?:media|fonts)\/[\w-]+\.(css|woff2|png)$/.exec(p); return m && new Response(readFileSync(new URL("../../app" + p, import.meta.url)), { headers: { "content-type": KIND[m[1]] } }); };
let down = 0, links = 0, tlsBad = 0, who = { sub: "tester", name: "王小明", why: "" };
const opts = { cert: readFileSync(cert), key: readFileSync(key) };
const serve = async (rq, res) => {
  const at = Date.now(), url = new URL(rq.url, `https://localhost:${port}`), out = (status, body, headers = { "content-type": "application/json; charset=utf-8" }) => { res.writeHead(status, headers); res.end(rq.method === "HEAD" ? undefined : body); };
  try {
    if (url.pathname === "/__down") { down = at + Number(url.searchParams.get("ms")); return out(200, "{}"); }
    if (url.pathname === "/__log") return out(200, [...seen].map(([k, r]) => `${k}  ${r.n} 次，最慢 ${r.slow} 毫秒，最大 ${Math.ceil(r.bytes / 1024)} KB，${JSON.stringify(r.status)}`).join("\n") + `\n連進來 ${links} 條，加密失敗 ${tlsBad} 次\n`, { "content-type": "text/plain; charset=utf-8" });
    if (url.pathname === "/__who") { who = { sub: "tester", name: "王小明", why: "", ...Object.fromEntries(url.searchParams) }; return out(200, "{}"); }
    if (url.pathname === "/__new") { newest = Number(url.searchParams.get("code")); return out(200, "{}"); }
    if (at < down) return out(503, JSON.stringify({ ok: false, busy: true, error: "系統忙線中，等幾秒再試一次" }));
    if (url.pathname === "/__in") return out(302, "", { location: await s.away(url.searchParams.get("open"), who.sub, who) });
    if (/^\/shop\/auth\/(google|apple|line)$/.test(url.pathname) && url.searchParams.get("app")) return /Mozilla/.test(rq.headers["user-agent"]) ? out(200, `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>假的登入</title><form method="post" action="/__in?open=${encodeURIComponent(url.href)}"><button style="position:fixed;inset:0;border:0;background:#fff;font-size:9vw">假的登入<br>按這裡</button></form>`, { "content-type": "text/html; charset=utf-8" }) : out(302, "", { location: await s.away(url.href, who.sub, who) });
    const parts = []; for await (const x of rq) parts.push(x);
    const body = Buffer.concat(parts), r = legal("app", url.pathname.replace(/^\/app/, "")) || await apk(url, rq.headers["user-agent"] || "") || still(url.pathname) || await s.serve(new Request(url, { method: rq.method, headers: Object.entries(rq.headers).filter(([k]) => !k.startsWith(":")), body: rq.method === "GET" || rq.method === "HEAD" ? undefined : body })), back = Buffer.from(await r.arrayBuffer());
    const row = seen.get(url.pathname) || { n: 0, slow: 0, bytes: 0, status: {} }; row.n++; row.slow = Math.max(row.slow, Date.now() - at); row.bytes = Math.max(row.bytes, back.length); row.status[r.status] = (row.status[r.status] || 0) + 1; seen.set(url.pathname, row);
    if (r.status >= 500) say.write(`${r.status} ${url.pathname} ${back.toString().slice(0, 200)}\n`);
    out(r.status, back, Object.fromEntries([...r.headers].filter(([k]) => k !== "content-length")));
  } catch (e) { say.write(`壞掉 ${url.pathname} ${e.stack}\n`); out(500, JSON.stringify({ ok: false, error: "壞掉了" })); }
};
// 舊款 Intel 的 Mac 上，模擬器連 localhost 可能只走 IPv4 或只走 IPv6。兩邊都聽，免得只聽一邊時模擬器一筆都連不到。
function listen(host, ipv6Only) {
  return new Promise((resolve) => {
    const srv = createServer(opts, serve);
    srv.on("connection", () => { links++; });
    srv.on("tlsClientError", (e) => { tlsBad++; say.write(`加密接不上 ${e.message}\n`); });
    srv.once("error", (e) => { say.write(`聽不到 ${host}：${e.code || e.message}\n`); resolve(null); });
    srv.listen({ port: Number(port), host, ipv6Only }, () => resolve(srv));
  });
}
const six = await listen("::", true), four = await listen("0.0.0.0", false);
if (!six && !four) { say.write("伺服器開不起來\n"); process.exit(1); }
say.write(`開好了 ${CODE}\n`);
say.write(`聽在 ${[six && "IPv6 ::", four && "IPv4 0.0.0.0"].filter(Boolean).join("、")}\n`);
