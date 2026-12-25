// 裝到手機：每一種手機、瀏覽器、別的 app 裡面，認得出來、教對的步驟；登入用 cookie 帶進 iPhone 主畫面的 app
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { placeOf, guideOf, asPhone, webOf, APP_NAME } from "../js/core/place.js";
import { topColor, isStale, typing } from "../js/core/homescreen.js";
import { parseStart, startQuery, carryOf, fromCarry, startSay } from "../js/data/startlink.js";

const IOS = (os, rest) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${rest}`;
const DROID = (rest, model = "Pixel 8") => `Mozilla/5.0 (Linux; Android 15; ${model}) AppleWebKit/537.36 (KHTML, like Gecko) ${rest}`;
const UA = {
  safari26: IOS("18_6", "Version/26.0 Mobile/15E148 Safari/604.1"), safari18: IOS("18_5", "Version/18.5 Mobile/15E148 Safari/604.1"),
  safari172: IOS("17_2_1", "Version/17.2.1 Mobile/15E148 Safari/604.1"), safari171: IOS("17_1", "Version/17.1 Mobile/15E148 Safari/604.1"), safari15: IOS("15_0", "Version/15.0 Mobile/15E148 Safari/604.1"),
  crios: IOS("18_6", "CriOS/143.0.7499.92 Mobile/15E148 Safari/604.1"), edgios: IOS("18_6", "Version/18.0 EdgiOS/143.0.0.0 Mobile/15E148 Safari/604.1"), fxios: IOS("18_6", "FxiOS/146.0 Mobile/15E148 Safari/604.1"), gsa: IOS("18_6", "GSA/398.0 Mobile/15E148 Safari/604.1"),
  lineIos: IOS("18_6", "Mobile/15E148 Safari Line/15.20.0"), liffIos: IOS("18_6", "Mobile/15E148 Safari Line/15.20.0 LIFF"),
  igIos: IOS("18_6", "Mobile/15E148 Instagram 410.0.0.30.112 (iPhone15,3; iOS 18_6; zh_TW; zh-Hant; scale=3.00; 1290x2796)"), fbIos: IOS("18_6", "Mobile/15E148 [FBAN/FBIOS;FBAV/542.0.0.40.71;FBBV/800;FBDV/iPhone15,3;FBLC/zh_TW]"),
  threadsIos: IOS("18_6", "Mobile/15E148 Barcelona 410.0.0.30.112 (iPhone15,3; iOS 18_6; zh_TW)"), wechatIos: IOS("18_6", "Mobile/15E148 MicroMessenger/8.0.66(0x18004232) NetType/WIFI Language/zh_TW"), webIos: IOS("18_6", "Mobile/15E148"),
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15", ipadOld: "Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
  chrome: DROID("Chrome/143.0.0.0 Mobile Safari/537.36"), samsung: DROID("SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36", "SM-S928B"), edgeA: DROID("Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.0.0"), firefoxA: "Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0",
  lineA: DROID("Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 Line/15.20.0/IAB", "Pixel 8 Build/AP4A; wv"), liffA: DROID("Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 Line/15.20.0 LIFF", "Pixel 8 Build/AP4A; wv"),
  igA: DROID("Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 Instagram 410.0.0.30.112 Android (35/15; 420dpi)", "Pixel 8 Build/AP4A; wv"), fbA: DROID("Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/542.0.0.40.71;]", "Pixel 8 Build/AP4A; wv"), webA: DROID("Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36", "Pixel 8 Build/AP4A; wv"),
  win: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
};

test("認得出是哪一種手機、哪一個瀏覽器、是不是在別的 app 裡面", () => {
  for (const [ua, os, app, inside, more] of [
    ["safari26", "ios", "safari", false, { ver: 2600, carries: "yes", pad: false }], ["safari18", "ios", "safari", false, { ver: 1805, carries: "yes" }], ["safari172", "ios", "safari", false, { ver: 1702, carries: "yes" }], ["safari171", "ios", "safari", false, { ver: 1701, carries: "no" }], ["safari15", "ios", "safari", false, { ver: 1500, carries: "no" }],
    ["crios", "ios", "chrome", false], ["edgios", "ios", "edge", false], ["fxios", "ios", "firefox", false], ["gsa", "ios", "other", false],
    ["lineIos", "ios", "line", true], ["liffIos", "ios", "liff", true], ["igIos", "ios", "ig", true], ["fbIos", "ios", "fb", true], ["threadsIos", "ios", "threads", true], ["wechatIos", "ios", "wechat", true], ["webIos", "ios", "web", true],
    ["ipadOld", "ios", "safari", false, { pad: true, ver: 1704 }],
    ["chrome", "android", "chrome", false, { ver: 0, carries: "yes" }], ["samsung", "android", "samsung", false], ["edgeA", "android", "edge", false], ["firefoxA", "android", "firefox", false],
    ["lineA", "android", "line", true], ["liffA", "android", "liff", true], ["igA", "android", "ig", true], ["fbA", "android", "fb", true], ["webA", "android", "web", true],
    ["win", "pc", "chrome", false], ["edge", "pc", "edge", false],
  ]) { const p = placeOf({ ua: UA[ua], touch: os === "pc" ? 0 : 5 }); assert.deepEqual([p.os, p.app, p.inside], [os, app, inside], ua); for (const [k, v] of Object.entries(more || {})) assert.equal(p[k], v, `${ua} ${k}`); if (inside) assert.ok(APP_NAME[p.app], ua); }
  // iPad 的字串寫的是 Mac：靠觸控分；真的 Mac 是電腦
  const pad = placeOf({ ua: UA.ipad, touch: 5 }); assert.deepEqual([pad.os, pad.app, pad.pad, pad.inside], ["ios", "safari", true, false]);
  assert.equal(placeOf({ ua: UA.ipad, touch: 0 }).os, "pc");
  // 從主畫面打開的：字串裡沒有 Safari，也不能當成在別的 app 裡面；安裝版也一樣
  const home = placeOf({ ua: UA.webIos, touch: 5, home: true }); assert.deepEqual([home.home, home.inside, home.carries], [true, false, "yes"]);
  // 登入帶不帶得過去：Safari 看版本；在 LINE、IG 裡面的會先換到 Safari，一樣看版本；別的瀏覽器不一定；安卓本來就共用
  for (const [ua, want] of [["safari18", "yes"], ["lineIos", "yes"], ["igIos", "yes"], ["crios", "maybe"], ["fxios", "maybe"], ["gsa", "maybe"], ["ipadOld", "yes"], ["lineA", "yes"]]) assert.equal(placeOf({ ua: UA[ua], touch: 5 }).carries, want, ua);
  assert.equal(placeOf({ ua: IOS("16_6", "Mobile/15E148 Safari Line/15.20.0"), touch: 5 }).carries, "no"); assert.equal(placeOf({ ua: "Mozilla/5.0 (iPhone) Safari/604.1", touch: 5 }).carries, "maybe", "看不出版本");
  assert.equal(placeOf({ ua: UA.webA, packed: true }).inside, false);
  // 沒有字串的地方也不會壞
  assert.equal(placeOf({}).os, "pc"); assert.equal(placeOf().inside, false);
});

test("每一種該教什麼：LINE 先換瀏覽器、IG 自己換、安卓按一下、iPhone 照步驟、裝好了就不用、電腦請他用手機", () => {
  const how = (ua, o = {}, ask) => guideOf(placeOf({ ua: UA[ua], touch: 5, ...o }), ask).how;
  for (const [ua, want] of [["lineIos", "open"], ["liffIos", "open"], ["lineA", "open"], ["liffA", "open"], ["igIos", "leave"], ["fbA", "leave"], ["webIos", "leave"], ["safari26", "steps"], ["safari15", "steps"], ["crios", "steps"], ["chrome", "steps"], ["samsung", "steps"]]) assert.equal(how(ua), want, ua);
  assert.equal(how("chrome", {}, { canAsk: true }), "ask"); assert.equal(how("win", { touch: 0 }), "pc"); assert.equal(how("win", { touch: 0 }, { canAsk: true }), "pc", "電腦：先請他用手機，裝在電腦的是另外一顆按鈕");
  assert.equal(how("webIos", { home: true }), "done"); assert.equal(how("lineA", {}, { canAsk: true }), "open", "在 LINE 裡面，不管怎樣都要先換過去");
  // iPhone 的 16.4 以前，只有 Safari 能加到主畫面：別的瀏覽器請他換過去
  const old = guideOf(placeOf({ ua: IOS("16_1", "CriOS/143.0.7499.92 Mobile/15E148 Safari/604.1"), touch: 5 })); assert.equal(old.how, "leave"); assert.match(old.steps[0].t, /改用 Safari/); assert.equal(old.next.length, 3);
  assert.equal(guideOf(placeOf({ ua: IOS("16_4", "CriOS/143.0.7499.92 Mobile/15E148 Safari/604.1"), touch: 5 })).how, "steps"); assert.equal(guideOf(placeOf({ ua: UA.safari15, touch: 5 })).how, "steps");
  const first = (ua, o) => guideOf(placeOf({ ua: UA[ua], touch: 5, ...o })).steps[0];
  assert.match(first("safari26").t, /網址旁邊的「⋯」/); assert.match(first("safari18").t, /最下面的分享/); assert.match(first("crios").t, /網址右邊的分享/); assert.match(first("ipad").t, /網址右邊的分享/); assert.match(first("fxios").n, /改用 Safari/);
  assert.match(first("samsung").n, /右下角/); assert.match(first("chrome").n, /右上角/);
  assert.match(guideOf(placeOf({ ua: UA.safari26, touch: 5 })).steps[2].n, /打開為網頁 App/); assert.equal(guideOf(placeOf({ ua: UA.safari18, touch: 5 })).steps[2].n, undefined, "舊系統沒有那個開關，不要講");
  // 每一步都有字、有圖；換過去之後還有哪幾步也先講
  for (const ua of Object.keys(UA)) { const g = guideOf(placeOf({ ua: UA[ua], touch: ua === "win" || ua === "edge" ? 0 : 5 })); for (const s of g.steps) { assert.ok(s.t && !/undefined/.test(JSON.stringify(s)), ua); assert.ok(Array.isArray(s.art), ua); } if (g.how === "open" || g.how === "leave") assert.equal(g.next.length, 3, ua); }
  assert.equal(webOf({ os: "ios" }), "Safari"); assert.equal(webOf({ os: "android" }), "Chrome");
  const pc = placeOf({ ua: UA.win }); assert.equal(guideOf(asPhone(pc, "ios")).steps.length, 3); assert.equal(guideOf(asPhone(pc, "android")).steps[2].art[0], "ok");
});

test("狀態列的底色：跟畫面最上面那一塊一樣；透明的往裡面找；都沒有就用整頁的", () => {
  const node = (bg, kid) => ({ bg, firstElementChild: kid || null }), styleOf = (x) => ({ backgroundColor: x.bg });
  const page = (first, bg = "rgb(255, 255, 255)") => ({ bg, scrollEl: first ? { firstElementChild: first } : null });
  assert.equal(topColor(page(node("rgb(255, 204, 196)")), styleOf), "rgb(255, 204, 196)");
  assert.equal(topColor(page(node("rgba(0, 0, 0, 0)", node("rgb(180, 235, 192)"))), styleOf), "rgb(180, 235, 192)");
  assert.equal(topColor(page(node("rgba(1, 2, 3, 0.5)", node("transparent"))), styleOf), "rgb(255, 255, 255)", "半透明的不算");
  assert.equal(topColor(page(null, "rgb(250, 250, 249)"), styleOf), "rgb(250, 250, 249)"); assert.equal(topColor(page(null, "transparent"), styleOf), "#ffffff");
});

test("放很久再打開才重新載入；做到一半的事、剛離開一下都不動", () => {
  const H = 3600e3, now = 1e12;
  const box = (type, value) => ({ type, value }); assert.equal(typing([box("text", ""), box("checkbox", "on"), box("textarea", " \n")]), false); for (const t of ["textarea", "search", "tel", "url", "email", "text"]) assert.equal(typing([box("text", ""), box(t, "訂 50 個")]), true, t);
  assert.equal(isStale(now - 7 * H, now, false), true); assert.equal(isStale(now - 5 * H, now, false), false); assert.equal(isStale(now - 7 * H, now, true), false); assert.equal(isStale(0, now, false), false, "沒離開過");
});

test("連結：go=install、b=1、go=app 看得懂、組得回來、登入完帶得回來", () => {
  for (const [q, want] of [["?go=install", { go: "install" }], ["?go=install&b=1", { go: "install", b: "1" }], ["?go=install&b=2", { go: "install" }], ["?go=app", { go: "app" }], ["?b=1", null], ["?go=INSTALL", null], ["?go=install&p=R01", { p: "R01" }], ["?m=abcdefghjkmn&go=install", { m: "abcdefghjkmn" }]]) assert.deepEqual(parseStart(q), want, q);
  assert.equal(startQuery({ go: "install", b: "1" }), "?go=install&b=1"); assert.equal(startQuery({ b: "1" }), "");
  for (const s of [{ go: "install" }, { go: "app" }]) assert.deepEqual(fromCarry(carryOf(s)), s);
  assert.equal(carryOf({ go: "install", b: "1" }), "go-install", "登入之前打包的不是這個人的，不帶"); assert.equal(fromCarry("go-home"), null); assert.equal(fromCarry("go-install2"), null);
  assert.match(startSay({ go: "install" }), /裝到手機/); assert.equal(startSay({ go: "app" }), "");
});

/* ------------------------------------------------------------------ 登入怎麼帶進 iPhone 主畫面的 app。每一種手機開一個新的程式跑（place() 只看一次） */

const run = promisify(execFile), API = new URL("../js/live/api.js", import.meta.url).href, TOKEN = `U${"a".repeat(32)}.${"b".repeat(22)}`, OTHER = `U${"c".repeat(32)}.${"d".repeat(22)}`;
/** 假的瀏覽器：只寫得進自己網址範圍的 cookie；做完把看到的東西印出來 */
async function phone({ ua, home = false, search = "", kept = {}, cookie = {}, noStore = false, desk = false }, body) {
  const src = `const kept = new Map(Object.entries(${JSON.stringify(kept)})), jar = new Map(Object.entries(${JSON.stringify(cookie)})), wrote = []; let shown = "";
const def = (k, value) => Object.defineProperty(globalThis, k, { configurable: true, writable: true, value });
def("navigator", { userAgent: ${JSON.stringify(ua)}, maxTouchPoints: 5, standalone: ${home} });
def("window", { matchMedia: () => ({ matches: false }) }); window.self = window.top = window;
def("location", { search: ${JSON.stringify(search)}, pathname: "/app/", hash: "" }); def("history", { state: null, replaceState: (a, b, u) => { shown = u; } });
def("localStorage", { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { if (${noStore}) throw new Error("no"); kept.set(k, String(v)); }, removeItem: (k) => kept.delete(k) });
def("document", { documentElement: { dataset: { live: "" } }, get cookie() { return [...jar].map(([k, v]) => k + "=" + v).join("; "); }, set cookie(line) { wrote.push(line); const [, k, v] = /^([^=]+)=([^;]*)/.exec(line); if (/max-age=0/.test(line)) jar.delete(k); else jar.set(k, v); } });
const { tokenBox } = await import(${JSON.stringify(API)}), box = tokenBox("zo_t", { name: "zo_app", path: "/app/" }, { desk: ${desk} }), out = {};
${body}
console.log(JSON.stringify({ ...out, kept: Object.fromEntries(kept), jar: Object.fromEntries(jar), wrote, shown }));`;
  return JSON.parse((await run(process.execPath, ["--input-type=module", "-e", src])).stdout);
}

test("iPhone 的瀏覽器登入：代號另外放一份在 cookie，只給 /app/、七天；主畫面的 app 第一次打開就是登入好的，拿到就丟掉那一份", async () => {
  const a = await phone({ ua: UA.safari26, search: `?t=${TOKEN}&go=install` }, "out.took = box.take();");
  assert.equal(a.took, TOKEN); assert.equal(a.jar.zo_app, TOKEN); assert.equal(a.kept.zo_t, TOKEN); assert.equal(a.shown, "/app/?go=install", "登入代號不留在網址上"); assert.match(a.wrote[0], /; path=\/app\/; max-age=604800; samesite=lax; secure$/);
  const b = await phone({ ua: UA.webIos, home: true, cookie: { zo_app: TOKEN, other: "1" } }, "out.took = box.take(); out.who = box.who;");
  assert.equal(b.took, TOKEN); assert.equal(b.who, TOKEN.split(".")[0]); assert.equal(b.kept.zo_t, TOKEN); assert.deepEqual(b.jar, { other: "1" }, "只丟自己放的那一個");
  // 主畫面的 app 已經登入了：以自己的為準，cookie 那一份丟掉
  const c = await phone({ ua: UA.webIos, home: true, kept: { zo_t: OTHER }, cookie: { zo_app: TOKEN } }, "out.took = box.take();"); assert.equal(c.took, OTHER); assert.deepEqual(c.jar, {});
  // 存不了東西的手機：cookie 先留著，下次打開還有
  const d = await phone({ ua: UA.webIos, home: true, cookie: { zo_app: TOKEN }, noStore: true }, "out.took = box.take();"); assert.equal(d.took, TOKEN); assert.equal(d.jar.zo_app, TOKEN);
  // 亂寫的 cookie 不收
  const e = await phone({ ua: UA.webIos, home: true, cookie: { zo_app: "<script>" } }, "out.took = box.take();"); assert.equal(e.took, "");
});

test("安卓共用同一份，不放 cookie；登出的時候 cookie 也清掉", async () => {
  const a = await phone({ ua: UA.chrome, search: `?t=${TOKEN}` }, "out.took = box.take();"); assert.equal(a.took, TOKEN); assert.deepEqual(a.jar, {}); assert.deepEqual(a.wrote, []);
  const b = await phone({ ua: UA.safari26, search: `?t=${TOKEN}` }, "box.take(); box.drop(); out.now = box.value;"); assert.equal(b.now, ""); assert.deepEqual([b.jar, b.kept], [{}, {}]);
});

test("貼上登入碼、整條連結、整則 LINE 回覆都看得懂；不是的不收；別的地方登入好了看得出來", async () => {
  const say = `點連結👇\nhttps://x.example/app/?t=${OTHER}&go=install`;
  const r = await phone({ ua: UA.webIos, home: true }, `out.bad = [box.put(""), box.put(null), box.put("你好"), box.put("https://x.example/?t=abc")]; out.came0 = box.came(); localStorage.setItem("zo_t", ${JSON.stringify(TOKEN)}); out.came1 = box.came(); out.code = box.put(" ${TOKEN}\\n"); out.v1 = box.value; out.came2 = box.came(); out.link = box.put(${JSON.stringify(say)}); out.v2 = box.value;`);
  assert.deepEqual(r.bad, [false, false, false, false]); assert.deepEqual([r.came0, r.came1, r.came2], [false, true, false], "已經登入的就不用再看"); assert.equal(r.v1, TOKEN); assert.equal(r.v2, OTHER);
  assert.equal((await phone({ ua: UA.webIos, home: true, cookie: { zo_app: TOKEN } }, "out.came = box.came();")).came, true, "在 iPhone 的瀏覽器登入的：從 cookie 看得到");
});

test("Google、Apple 的登入代號：網址上的、貼上來的連結都不收；這支手機自己存的、從瀏覽器帶進主畫面的照用；調度台只認老闆的 LINE", async () => {
  const GOO = `G${"a".repeat(32)}.${"b".repeat(22)}`, APPLE = `A${"a".repeat(32)}.${"b".repeat(22)}`, url = `out.url = box.take(); out.link = box.put("https://x.example/app/?t=${GOO}"); out.now = box.value;`;
  const a = await phone({ ua: UA.chrome, search: `?t=${GOO}&z=jp` }, url); assert.deepEqual([a.url, a.link, a.now, a.shown, a.kept], ["", false, "", "/app/?z=jp", {}], "網址還是要清乾淨");
  assert.equal((await phone({ ua: UA.chrome, search: `?t=${GOO}`, kept: { zo_t: TOKEN } }, url)).url, TOKEN, "本來登入的人不會被換掉");
  for (const t of [GOO, APPLE]) {
    assert.equal((await phone({ ua: UA.chrome, kept: { zo_t: t } }, "out.took = box.take();")).took, t); const b = await phone({ ua: UA.safari26, kept: { zo_t: t } }, "out.took = box.take();"); assert.equal(b.jar.zo_app, t, "加到主畫面的時候登入跟著走"); assert.equal((await phone({ ua: UA.webIos, home: true, cookie: b.jar }, "out.took = box.take();")).took, t);
    const d = await phone({ ua: UA.webIos, home: true, desk: true, kept: { zo_t: t }, cookie: { zo_app: t } }, `out.took = box.take(); out.raw = box.put("${t}"); out.link = box.put("https://x.example/desk/?t=${t}"); out.renew = box.renew("${t}"); out.came = box.came();`); assert.deepEqual([d.took, d.raw, d.link, d.renew, d.came], ["", false, false, false, false]);
  }
});

test("老闆的 LINE 回覆裡有好幾條連結：商城拿商城的、調度台拿後台的（商家後台、代購後台都是同一把鑰匙）；只有另一邊的不收", async () => {
  const SHOP = `📱 把 ZOARÉ 裝到手機\n點連結👇\nhttps://x.example/app/?t=${TOKEN}&go=install\n`, DESK = `🤖 你的 QBI bot👇\nhttps://x.example/desk/?t=${OTHER}&go=install\n`, OLD = `🔐 商家後台：\nhttps://x.example/admin?t=${OTHER}\n`, PROXY = `🔐 代購後台：\nhttps://x.example/daigou/admin?t=${OTHER}\n`;
  const see = async (desk, text) => { const r = await phone({ ua: UA.webIos, home: true, desk }, `out.ok = box.put(${JSON.stringify(text)}); out.v = box.value;`); return r.ok ? r.v : ""; };
  assert.deepEqual(await Promise.all([see(true, SHOP + DESK), see(true, OLD + DESK), see(true, OLD), see(false, SHOP + DESK), see(false, DESK + SHOP)]), [OTHER, OTHER, OTHER, TOKEN, TOKEN]);
  assert.deepEqual(await Promise.all([see(true, SHOP), see(false, DESK), see(true, PROXY), see(false, PROXY)]), ["", "", OTHER, ""]);
});

test("在原本的商城登出了：之前要帶進主畫面 app 的那一份登入也丟掉，不會裝好變成登入上一個人", async () => {
  const a = await phone({ ua: UA.safari26, cookie: { zo_app: TOKEN } }, "out.took = box.take();"); assert.equal(a.took, ""); assert.deepEqual(a.jar, {});
  const b = await phone({ ua: UA.safari26, kept: { zo_t: OTHER }, cookie: { zo_app: TOKEN } }, "out.took = box.take();"); assert.equal(b.took, OTHER); assert.equal(b.jar.zo_app, OTHER, "換了人登入：換成現在這個人的");
});
