// 安卓版的下載頁：哪種手機、哪個瀏覽器打開，看到的按鈕對不對；還沒放、GitHub 壞掉的時候不能給一顆按了沒用的按鈕
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { droid, droidPage, latestDroid } from "./app-droid.js";
import { serveApp } from "./app-live.js";
import { toHant } from "./app/js/core/hant.js";

const V = { code: 10000, name: "1.0", size: 17.4 * 1048576, sha256: "00", at: "2026-12-27" };
const says = (body, status = 200) => async (url) => { says.asked = url; return new Response(typeof body === "string" ? body : JSON.stringify(body), { status }); };
const at = (path) => new URL(`https://shop.example/app/${path}`);
const UA = {
  chrome: "Mozilla/5.0 (Linux; Android 16; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36",
  samsung: "Mozilla/5.0 (Linux; Android 15; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36",
  line: "Mozilla/5.0 (Linux; Android 15; SM-S921B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0.0.0 Mobile Safari/537.36 Line/15.20.1/IAB",
  ig: "Mozilla/5.0 (Linux; Android 15; SM-S921B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0.0.0 Mobile Safari/537.36 Instagram 400.0.0.0.0 Android",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  pc: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
};
const DOWN = 'href="/app/android.apk"';

test("最新的是第幾版：還沒放是空的；壞掉、看不懂的就說問不到，不會拿亂七八糟的檔名去組網址", async () => {
  assert.deepEqual(await latestDroid(says(V)), { code: 10000, name: "1.0", file: "zoare-1.0.apk", mb: 17 });
  assert.match(says.asked, /^https:\/\/github\.com\/[\w-]+\/zoare-images\/releases\/download\/android\/android\.json$/);
  assert.equal(await latestDroid(says("Not Found", 404)), null);
  for (const bad of [{ ...V, code: "12" }, { ...V, code: 0 }, { ...V, name: "../../x/evil" }, { ...V, name: "1.0/../../x" }, { ...V, name: "<b>1</b>" }, { ...V, name: "1.0\n" }, {}, "壞掉的檔"]) await assert.rejects(latestDroid(says(bad)), JSON.stringify(bad));
  await assert.rejects(latestDroid(says("", 500)));
  assert.equal((await latestDroid(says({ ...V, size: "?" }))).mb, 0, "大小看不懂就不寫");
});

test("下載頁：安卓的瀏覽器才有下載的按鈕；LINE、IG 裡面先教他換出去；iPhone、電腦說清楚", () => {
  const v = { code: 10000, name: "1.0", file: "zoare-1.0.apk", mb: 17 };
  for (const k of ["chrome", "samsung"]) { const t = droidPage(v, UA[k]); assert.ok(t.includes(DOWN), k); assert.ok(t.includes("版本 1.0・約 17 MB・安卓 8 以上")); assert.ok(t.includes("<h2>四步就裝好")); }
  const line = droidPage(v, UA.line); assert.ok(!line.includes(DOWN)); assert.ok(line.includes('href="/app/android?openExternalBrowser=1"'), "LINE 裡面：換到外面的瀏覽器");
  const ig = droidPage(v, UA.ig); assert.ok(!ig.includes(DOWN)); assert.ok(ig.includes("用瀏覽器開啟"));
  const ip = droidPage(v, UA.iphone); assert.ok(!ip.includes(DOWN)); assert.ok(ip.includes("這一頁是給安卓手機的")); assert.ok(ip.includes('href="/app/"'));
  const pc = droidPage(v, UA.pc); assert.ok(!pc.includes(DOWN)); assert.ok(pc.includes("請用安卓手機打開這一頁"));
  assert.ok(!droidPage({ ...v, mb: 0 }, UA.chrome).includes("MB"));
});

test("還沒放、GitHub 壞掉：不會有按了沒用的按鈕，也不教怎麼裝", () => {
  for (const [v, say] of [[null, "還沒開放下載"], ["down", "現在下載不了"]]) for (const k of Object.keys(UA)) { const t = droidPage(v, UA[k]); assert.ok(t.includes(say), `${say} ${k}`); assert.ok(!t.includes(DOWN)); assert.ok(!t.includes("<h2>四步就裝好")); assert.ok(t.includes('href="/app/"'), "還有網頁版可以用"); }
});

test("安裝檔轉到 GitHub 上最新的那一個；app 問的那一份帶著第幾版和下載頁", async () => {
  const a = await droid(at("android.apk"), UA.chrome, says(V)); assert.equal(a.status, 302); assert.match(a.headers.get("location"), /\/releases\/download\/android\/zoare-1\.0\.apk$/); assert.equal(a.headers.get("cache-control"), "no-store");
  const j = await droid(at("android.json"), "", says(V)); assert.equal(j.status, 200); assert.deepEqual(await j.json(), { code: 10000, name: "1.0", url: "https://shop.example/app/android" });
  for (const p of ["android.apk", "android.json"]) { assert.equal((await droid(at(p), "", says("", 404))).status, 404); assert.equal((await droid(at(p), "", says("", 502))).status, 503); }
  // 安卓那邊讀的就是這兩個（Droid.kt 的 Newer）
  assert.match(readFileSync(new URL("./native/android/app/src/main/kotlin/Droid.kt", import.meta.url), "utf8"), /class Newer\(val code: Int = 0, val url: String = ""\)/);
  for (const p of ["androidx", "android.exe", "android/x", "js/android", ""]) assert.equal(await droid(at(p), "", says(V)), null, p);
});

test("從網站打開：一般和 HEAD 都可以，其他頁不受影響，也不會為了別的頁去問 GitHub", async () => {
  const env = { ASSETS: { fetch: async () => new Response("<html lang=x><title>app</title></html>", { headers: { "content-type": "text/html" } }) } }, old = globalThis.fetch; let asked = 0;
  globalThis.fetch = async (u) => { asked++; return says(V)(u); };
  try {
    for (const p of ["android", "android/"]) { const r = await serveApp(new Request(at(p), { headers: { "user-agent": UA.chrome } }), env), t = await r.text(); assert.equal(r.status, 200); assert.ok(t.startsWith("<!doctype html>")); assert.ok(t.includes(DOWN)); assert.equal(r.headers.get("vary"), "user-agent"); }
    const h = await serveApp(new Request(at("android"), { method: "HEAD" }), env); assert.equal(h.status, 200); assert.equal(await h.text(), "");
    const n = asked; assert.match(await (await serveApp(new Request(at("")), env)).text(), /<title>app<\/title>/); await serveApp(new Request(at("js/main.js")), env); assert.equal(asked, n);
    assert.equal((await serveApp(new Request("https://shop.example/desk/android"), { ASSETS: { fetch: async () => new Response("", { status: 404 }) } })).status, 404, "QBI bot 沒有安卓版");
  } finally { globalThis.fetch = old; }
});

test("字：繁體、沒有漏換的記號；圖示、logo、字型真的有這個檔", () => {
  for (const v of [null, "down", { code: 1, name: "1.0", file: "zoare-1.0.apk", mb: 17 }]) for (const k of Object.keys(UA)) {
    const t = droidPage(v, UA[k]), text = t.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ");
    assert.equal(toHant(text), text, "有簡體字"); assert.ok(!/\$\{|\bundefined\b|\bNaN\b|\[object/.test(t), t.match(/\$\{|\bundefined\b|\bNaN\b|\[object/)?.[0]);
    for (const [, src] of t.matchAll(/(?:src|href)="\/((?:media|fonts)\/[^"]+)"/g)) assert.doesNotThrow(() => readFileSync(new URL(`./app/${src}`, import.meta.url)), src);
  }
});
