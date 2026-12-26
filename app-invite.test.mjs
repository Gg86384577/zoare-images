// 裝到手機：LINE 傳「裝到手機」拿到自己的連結；LINE 登入視窗裡怎麼換到手機的瀏覽器；VIP 的店加到主畫面是他自己的店
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { wantsApp, appInvite, outPage } from "./app-invite.js";
import { handleEvent, tidyAsked } from "./worker.js";
import { handleShop, sign } from "./shop.js";
import { serveApp } from "./app-live.js";
import { screenReply } from "./line-guard.js";
import { mallIdOf } from "./app-mall.js";
import { parseStart } from "./app/js/data/startlink.js";
console.log = console.error;

const UID = "U" + "1".repeat(32), OWNER = "U" + "9".repeat(32);

test("聽得懂在問怎麼裝；一般的問題不會被攔走", () => {
  for (const t of ["裝到手機", "装到手机", "安裝到手機", "怎麼裝到手機", "怎么装到手机？", "我要裝到手機", "加到主畫面", "加入主畫面", "加入主画面", "安裝", "下載app", "下載 APP", "安裝軟體", "下载软件", "app", "有app嗎", "有沒有 app？", "手機軟體", "有手機app嗎"]) assert.equal(wantsApp(t), true, t);
  for (const t of ["", null, undefined, "後台", "商城", "吉伊卡哇手機殼", "有手機殼嗎", "手機", "app 的訂單怎麼沒有出來", "安裝費多少", "可以裝在手機上的吊飾", "手機包裝可愛嗎", "加購", "主畫面的圖好可愛", "這個軟體動物吊飾", "applepay 可以嗎"]) assert.equal(wantsApp(t), false, String(t));
});

test("回的連結：打開就是教怎麼裝的那一頁，先留在 LINE 裡面（東西才搬得走）；老闆多一個 QBI bot 的", () => {
  const shop = `https://x.example/shop?t=${UID}.sig`, admin = `https://x.example/admin?t=${OWNER}.sig`, one = appInvite(shop), two = appInvite(shop, admin);
  const links = (t) => t.match(/https:\S+/g).map((u) => new URL(u));
  assert.equal(links(one).length, 1); assert.equal(links(one)[0].pathname, "/app/"); assert.deepEqual(parseStart(links(one)[0].search), { go: "install" }); assert.equal(links(one)[0].searchParams.get("t"), `${UID}.sig`); assert.doesNotMatch(one, /openExternalBrowser|QBI|admin|desk/);
  assert.deepEqual(links(two).map((u) => u.pathname), ["/app/", "/desk/"]); assert.equal(links(two)[1].searchParams.get("t"), `${OWNER}.sig`); assert.match(two, /只有你的帳號能用/); assert.equal(screenReply(one).ok, true, "過得了紅線");
});

async function line(text, uid, source, kept = {}) {
  const store = new Map([["owner", OWNER], ...Object.entries(kept)]), sent = [], real = globalThis.fetch;
  const env = { LINE_CHANNEL_SECRET: "test", LINE_CHANNEL_ACCESS_TOKEN: "x", ANTHROPIC_API_KEY: "x", CATALOG_URL: "https://example.com/catalog.json", SESSIONS: { get: async (k, t) => { const v = store.get(k) ?? null; return t === "json" && v != null ? JSON.parse(v) : v; }, put: async (k, v) => { store.set(k, String(v)); }, delete: async (k) => { store.delete(k); }, list: async () => ({ keys: [], list_complete: true }) } };
  let asked = 0;
  globalThis.fetch = async (url, o = {}) => { url = String(url); if (url.includes("api.line.me")) { if (o.body && url.includes("/message/")) sent.push(...(JSON.parse(o.body).messages || [])); return Response.json({ displayName: "小明", sentMessages: [] }); } if (url.includes("anthropic")) asked++; return url.includes("catalog.json") ? new Response("[]") : new Response("{}"); };
  try { await handleEvent(env, { type: "message", replyToken: "r1", source: source || { type: "user", userId: uid }, message: { type: "text", id: "m1", text } }); } finally { globalThis.fetch = real; }
  return { env, asked, store, text: sent.map((m) => m.text || "").join("\n") };
}

test("LINE 記的「問過什麼」只留 90 天、「問過哪些系列」只留 180 天：一筆一筆算，常常來問的人，舊的也會不見", async () => {
  const DAY = 86400e3, now = Date.now(), at = (d) => now - d * DAY, q = [{ at: at(89), t: "快三個月前" }, { at: at(91), t: "三個月以前" }, { at: at(240), t: "很久以前" }], tg = { 三麗鷗: at(181), 角落小夥伴: at(179) };
  const { store } = await line("吉伊卡哇還有嗎", UID, undefined, { ["iq:" + UID]: JSON.stringify(q), ["tg:" + UID]: JSON.stringify(tg) });
  assert.deepEqual(JSON.parse(store.get("iq:" + UID)).map((x) => x.t), ["吉伊卡哇還有嗎", "快三個月前"]); assert.deepEqual(Object.keys(JSON.parse(store.get("tg:" + UID))).sort(), ["吉伊卡哇", "角落小夥伴"].sort());
});

test("過期的就不算：後來沒有再來的客人，老闆查得到的、群發找得到的，都只有還沒滿的；每天真的清掉一次，沒過期的不動", async () => {
  const DAY = 86400e3, now = Date.now(), at = (d) => now - d * DAY, U2 = "U" + "2".repeat(32), U3 = "U" + "3".repeat(32), store = new Map([["owner", OWNER], ["n:小明", UID], ["n:小美", U2], ["n:小安", U3]]), life = new Map(), sent = [], real = globalThis.fetch;
  store.set("iq:" + UID, JSON.stringify([{ at: at(20), t: "哥斯拉有新的嗎" }, { at: at(120), t: "吉伊卡哇還有嗎" }])); store.set("tg:" + UID, JSON.stringify({ 三麗鷗: at(20), 吉伊卡哇: at(200) }));
  store.set("iq:" + U2, JSON.stringify([{ at: at(100), t: "很久以前問的" }])); store.set("tg:" + U2, JSON.stringify({ 吉伊卡哇: at(181) }));
  store.set("iq:" + U3, JSON.stringify([{ at: at(5), t: "寶可夢有嗎" }])); store.set("tg:" + U3, JSON.stringify({ 寶可夢: at(5) })); store.set("iq:壞的", "{壞掉"); store.set("tg:壞的", "null");
  const env = { LINE_CHANNEL_SECRET: "test", LINE_CHANNEL_ACCESS_TOKEN: "x", ANTHROPIC_API_KEY: "x", CATALOG_URL: "https://example.com/catalog.json", SESSIONS: { get: async (k, t) => { const v = store.get(k) ?? null; return t === "json" && v != null ? JSON.parse(v) : v; }, put: async (k, v, o = {}) => { store.set(k, String(v)); life.set(k, o.expirationTtl); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
  globalThis.fetch = async (url, o = {}) => { url = String(url); if (url.includes("api.line.me")) { if (o.body && url.includes("/message/")) sent.push(...(JSON.parse(o.body).messages || [])); return Response.json({ displayName: "小明", sentMessages: [] }); } return url.includes("catalog.json") ? new Response("[]") : new Response("{}"); };
  const boss = async (text) => { sent.length = 0; await handleEvent(env, { type: "message", replyToken: "r1", source: { type: "user", userId: OWNER }, message: { type: "text", id: "m" + text, text } }); return sent.map((m) => m.text || "").join("\n"); };
  try {
    const list = await boss("詢問紀錄"); assert.match(list, /共 2 位/); assert.match(list, /哥斯拉有新的嗎/); assert.doesNotMatch(list, /很久以前|吉伊卡哇、|、吉伊卡哇|🏷 吉伊卡哇/);
    const one = await boss("小明 詢問紀錄"); assert.match(one, /哥斯拉有新的嗎/); assert.match(one, /興趣：三麗鷗\n/); assert.doesNotMatch(one, /吉伊卡哇/);
    const crowd = await boss("群發名單"); assert.match(crowd, /三麗鷗：1 位/); assert.match(crowd, /寶可夢：1 位/); assert.doesNotMatch(crowd, /吉伊卡哇：/);
    assert.match(await boss("小明 標記 寶可夢"), /已標記：三麗鷗、寶可夢\n/); assert.deepEqual(Object.keys(JSON.parse(store.get("tg:" + UID))), ["三麗鷗", "寶可夢"], "說標記了哪些，就是真的存了哪些"); assert.match(await boss("小明 取消標記 寶可夢"), /目前標記：三麗鷗$/);
    // 每天清一次：全部過期的整筆刪掉；還有沒過期的只拿掉過期的，留的時間照最新那一筆算，不會因為清了一次又多留一輪
    store.set("tg:" + UID, JSON.stringify({ 三麗鷗: at(20), 吉伊卡哇: at(200) })); life.clear(); const kept = store.get("iq:" + U3);
    assert.equal(await tidyAsked(env, 1), 1, "一天寫幾次有上限"); assert.equal(await tidyAsked(env), 3); assert.equal(await tidyAsked(env), 0, "清過就不再寫");
    assert.deepEqual([store.has("iq:" + U2), store.has("tg:" + U2), store.get("iq:" + U3) === kept, store.has("iq:壞的")], [false, false, true, true]);
    assert.deepEqual([JSON.parse(store.get("iq:" + UID)).map((x) => x.t), Object.keys(JSON.parse(store.get("tg:" + UID)))], [["哥斯拉有新的嗎"], ["三麗鷗"]]);
    assert.deepEqual([...life].map(([k, t]) => [k.slice(0, 3), Math.round(t / 86400)]), [["iq:", 70], ["tg:", 160]]);
  } finally { globalThis.fetch = real; }
});

test("LINE：客人只拿到自己的商城連結；老闆多拿到 QBI bot；群組裡不回（連結帶著登入，不能貼在群組）", async () => {
  const a = await line("裝到手機", UID); assert.match(a.text, new RegExp(`/app/\\?t=${UID}\\.`)); assert.doesNotMatch(a.text, /desk|QBI/); assert.equal(a.asked, 0, "不用問 AI");
  assert.equal(new URL(a.text.match(/https:\S+/)[0]).searchParams.get("t"), `${UID}.${await sign(a.env, UID)}`, "簽名是這個人的，點了就登入好");
  const b = await line("裝到手機", OWNER); assert.match(b.text, new RegExp(`/app/\\?t=${OWNER}\\.`)); assert.match(b.text, new RegExp(`/desk/\\?t=${OWNER}\\.`));
  assert.equal((await line("裝到手機", UID, { type: "group", groupId: "G1", userId: UID })).text, ""); assert.equal((await line("裝到手機", OWNER, { type: "room", roomId: "R1", userId: OWNER })).text, "");
  assert.match((await line("後台", OWNER)).text, /傳「裝到手機」/, "老闆傳「後台」時順便告訴他"); assert.doesNotMatch((await line("後台", UID)).text, /\/desk\/|\/admin\?/);
});

test("LINE 登入開的視窗：用 LINE 的方法換到手機的瀏覽器；登入代號不寫在頁面裡；原本的登入頁不受影響", async () => {
  const env = { LINE_CHANNEL_SECRET: "test", SESSIONS: null }, get = (q) => handleShop(new Request("https://x/shop/liff" + q), env, {}, {});
  const r = await get("?ext=1&b=1"), page = await r.text(); assert.equal(r.headers.get("cache-control"), "no-store"); assert.match(page, /openWindow\(\{url,external:true\}\)/); assert.match(page, /noindex/); assert.doesNotMatch(page, /U[0-9a-f]{32}\./);
  const liffId = /liffId:"([^"]+)"/.exec(page)[1]; assert.match(liffId, /^\d+-\w+$/); assert.doesNotMatch(await (await get("?g=APP")).text(), /openWindow/);
  // 那一頁的程式真的跑一次：組出來的網址、要不要帶「打包好了」
  const run = async (search, kept) => { const seen = [], el = () => ({ set textContent(x) {}, hidden: true }), code = /<script>\n([\s\S]*?)<\/script>/.exec(page)[1];
    await new Function("document", "location", "localStorage", "liff", "setTimeout", "navigator", "URLSearchParams", `return ${code}`)({ getElementById: el }, { search, origin: "https://x", replace: (u) => seen.push(u) }, { getItem: () => kept }, { init: async () => {}, isInClient: () => true, openWindow: (o) => seen.push(o) }, () => {}, {}, URLSearchParams); return seen; };
  const t = `${UID}.${"b".repeat(22)}`; let u = new URL((await run("?ext=1&b=1", t))[0].url); assert.equal(u.origin + u.pathname, "https://x/app/"); assert.deepEqual(parseStart(u.search), { go: "install", b: "1" }); assert.equal(u.searchParams.get("t"), t); assert.equal(u.searchParams.get("openExternalBrowser"), "1");
  u = new URL((await run("?ext=home", t))[0].url); assert.equal(parseStart(u.search), null, "回首頁的不帶「裝到手機」"); u = new URL((await run("?ext=1", "<script>"))[0].url); assert.equal(u.searchParams.has("t"), false, "壞掉的登入代號不帶");
});

/* ------------------------------------------------------------------ 加到主畫面之後叫什麼、打開是哪裡 */
async function mall(name) {
  const env = { LINE_CHANNEL_SECRET: "test", ASSETS: { fetch: async (r) => { try { return new Response(readFileSync("app" + new URL(r.url).pathname), { headers: { "content-type": /\.html/.test(r.url) ? "text/html" : "application/octet-stream" } }); } catch { return new Response("", { status: 404 }); } } } };
  const m = await mallIdOf(env, UID), doc = { m, uid: UID, at: Date.now(), by: "ABCDEFGH", pub: { store: { name, open: true }, items: [{ id: "L12345", name: "測試吊飾", price: 320, img: "" }] } };
  env.SESSIONS = { get: async (k, t) => { const v = { [`ml:${m}`]: JSON.stringify(doc), [`tier:${UID}`]: "vip", [`tx:${UID}`]: String(Date.now() + 864e5) }[k] ?? null; return t === "json" && v ? JSON.parse(v) : v; }, list: async () => ({ keys: [], list_complete: true }) };
  const get = (p) => serveApp(new Request("https://x" + p), env); return { env, m, get };
}

test("VIP 的店加到主畫面：名字是他的店、圖示不是 ZOARÉ 的、點開還是那家店；奇怪的店名不會變成網頁程式", async () => {
  const s = await mall('小美"><script>alert(1)</script>'), page = await (await s.get(`/app/?m=${s.m}`)).text();
  assert.match(page, new RegExp(`<link rel="manifest" href="store\\.webmanifest\\?m=${s.m}">`)); assert.match(page, /apple-mobile-web-app-title" content="小美&quot;&gt;&lt;script/); assert.doesNotMatch(page, /<script>alert/); assert.match(page, /apple-touch-icon" href="\/media\/icon-store-180\.png"/); assert.doesNotMatch(page.slice(0, page.indexOf("<body")), /ZOARÉ/);
  // 打開的那一瞬間（程式還沒跑）看到的也是他的店，不是 ZOARÉ 的 logo
  assert.match(page, /<b class="boot-name">小美&quot;&gt;&lt;script/); for (const x of [page, await (await s.get("/app/?m=zzzzzzzzzzzz")).text()]) assert.doesNotMatch(x.replace(/<script[\s\S]*?<\/script>/g, ""), /logo-cat|ZOARÉ/);
  const man = await (await s.get(`/app/store.webmanifest?m=${s.m}`)).json(); assert.equal(man.name, '小美"><script>alert(1)</script>'); assert.equal(man.start_url, `/app/?m=${s.m}`); assert.equal(man.id, man.start_url); assert.equal(man.scope, "/app/"); assert.equal(man.display, "browser", "用瀏覽器打開：不會跟客人自己裝的 ZOARÉ 搶同一個 app"); assert.ok(man.icons.every((i) => /icon-store/.test(i.src)) && man.icons.some((i) => i.purpose === "maskable"));
  for (const q of ["?m=zzzzzzzzzzzz", "?m=a/b", ""]) { const x = await (await s.get("/app/store.webmanifest" + q)).json(); assert.equal(x.name, "商店", q); assert.doesNotMatch(JSON.stringify(x), /ZOAR|a\/b/); }
  const gone = await (await s.get("/app/?m=zzzzzzzzzzzz")).text(); assert.match(gone, /<title>商店<\/title>/); assert.doesNotMatch(gone.slice(0, gone.indexOf("<body")), /ZOARÉ/);
});

test("兩個 app 自己的安裝資料：從各自的入口打開、圖示齊全、檔案真的在；沒有網路的那一頁不從 Cloudflare 直接給（範圍才對）", async () => {
  const s = await mall("小美選物");
  for (const [page, file, start] of [["/app/", "shop.webmanifest", "/app/"], ["/desk/", "desk.webmanifest", "/desk/"]]) {
    const html = await (await s.get(page)).text(), href = /<link rel="manifest" href="([^"]+)"/.exec(html)[1], man = await (await s.get(page + href)).json(); assert.equal(href, file); assert.equal(man.display, "standalone");
    const from = new URL(man.start_url, "https://x" + page + href).pathname; assert.ok(from.startsWith(start), from); assert.equal(new URL(man.scope, "https://x" + page + href).pathname, start);
    assert.equal(await (await s.get(from)).text(), html, "從主畫面點開的那一頁，跟平常打開的一模一樣（也接著真的資料）"); assert.ok(man.icons.some((i) => i.purpose === "maskable" && i.sizes === "512x512"));
    for (const i of man.icons) assert.ok(readFileSync("app/" + i.src.replace(/^\.?\//, "")).length > 500, i.src);
    const sw = await s.get(page + "sw.js"); assert.equal(sw.status, 200); assert.match(await sw.text(), /addEventListener\("fetch"/);
  }
});
