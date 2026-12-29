// 機器人自動回覆的「下單」連結：客人點開，舊的訂購頁上真的看得到那一款（清單不放條碼、編號，帶那兩樣會一款都找不到）
import test from "node:test";
import assert from "node:assert/strict";
import { handleEvent, itemLine } from "./worker.js";
import { handleShop, buyLink } from "./shop.js";

const UID = "U" + "a".repeat(32), IMG = "https://example.com/a.jpg";
const ITEMS = [
  { n: "Kamio 測試筆袋 藍色", ja: "カミオ テストペンケース", b: "Kamio 文具", code: "K-1001", jan: "4970381929411", g: 200, v: 180, moq: "6", pack: "6 個起", st: "現貨", img: IMG },
  { n: "測試吊飾", ja: "", b: "Nakajima 吊飾", code: "SR180-26", g: 300, v: 270, moq: "4", pack: "4 個起", st: "現貨", img: IMG },
  { n: "測試吊飾 舊的那一筆", ja: "", b: "日本現貨", code: "OLD-9001", g: 300, v: 270, moq: "4", st: "現貨", hid: 1, alt: "Nakajima 吊飾|SR180-26", img: IMG },
  { n: "韓系女裝 高腰牛仔褲（藍）R01", ja: "", b: "韓系女裝 韓國", code: "ZW-R01-1", g: 1010, v: 890, moq: "1", st: "現貨", hid: 1, img: IMG },
];
function world() {
  const store = new Map([["tier:" + UID, "vip"], ["tx:" + UID, String(Date.now() + 9e9)]]), state = { sent: [], claude: [], say: "" };
  const env = { LINE_CHANNEL_SECRET: "test", LINE_CHANNEL_ACCESS_TOKEN: "x", ANTHROPIC_API_KEY: "x", CATALOG_URL: "https://example.com/catalog.json",
    SESSIONS: { get: async (k, t) => { const v = store.get(k) ?? null; return t === "json" && v != null ? JSON.parse(v) : v; }, put: async (k, v) => { store.set(k, String(v)); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix = "" } = {}) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
  globalThis.fetch = async (url, opt = {}) => {
    url = String(url);
    if (url.includes("api.line.me")) { if (opt.body && url.includes("/message/")) state.sent.push(...(JSON.parse(opt.body).messages || [])); return new Response(JSON.stringify({ displayName: "小明" })); }
    if (url.includes("api.anthropic.com")) { state.claude.push(opt.body); return new Response(JSON.stringify({ content: [{ type: "text", text: state.say }] })); }
    return new Response(url.includes("catalog.json") ? JSON.stringify(ITEMS) : "{}");
  };
  return { env, state };
}
const deps = { loadCatalog: async () => ITEMS.map((x) => ({ ...x })), isExpired: () => false, displayName: async () => "小明", ver: "t", catStamp: async () => "t" };
const open = (env, url) => handleShop(new Request(url), env, { waitUntil() {} }, deps);
const word = (url) => new URL(url).searchParams.get("q");

test("自動回覆：「下單」那一行換成帶品名的連結，搜得到那一款；沒有條碼，給 AI 看的資料也沒有廠商名", async () => {
  const { env, state } = world(); state.say = "1️⃣ 測試筆袋 藍色\n　價格：NT$200｜VIP：NT$180\n　下單：{訂購連結:4970381929411}\n#SHOW 0";
  await handleEvent(env, { type: "message", replyToken: "r1", source: { type: "user", userId: UID }, message: { type: "text", id: "m1", text: "測試筆袋多少錢" } });
  const text = state.sent.filter((x) => x.type === "text").map((x) => x.text).join("\n"), link = /下單：(https:\/\/\S+)/.exec(text)?.[1];
  assert.ok(link, text); assert.equal(word(link), "測試筆袋 藍色"); assert.doesNotMatch(text, /4970381929411|Kamio/);
  const list = await (await open(env, "https://x/shop/catalog")).json(); assert.equal(list.filter((x) => x.n.includes(word(link))).length, 1, "清單上搜得到"); assert.ok(list.every((x) => !x.jan), "清單上沒有條碼，所以不能拿它當連結");
  assert.equal(state.claude.length, 1); assert.match(state.claude[0], /測試筆袋 藍色/); assert.doesNotMatch(state.claude[0], /Kamio 測試|品牌：Kamio/); assert.match(itemLine(1, ITEMS[0]), /^\[1\] 測試筆袋 藍色｜.*品牌：文具｜/);
});

test("換連結：編號、重複款、女裝、角色名各去對的地方", () => {
  const items = ITEMS.map((x) => ({ ...x })); Object.defineProperty(items[2], "_alt", { value: items[1] }); const L = "https://x/shop?t=T", to = (k) => buyLink(items, L, k);
  assert.equal(word(to("SR180-26")), "測試吊飾"); assert.equal(word(to(" OLD-9001 ")), "測試吊飾", "藏起來的重複款帶去看得到的那一款");
  assert.equal(to("ZW-R01-1"), "https://x/women?t=T", "女裝在自己的網站"); assert.equal(word(to("吉伊卡哇")), "吉伊卡哇"); assert.equal(word(to("9999999999999")), "9999999999999");
});

test("以前發出去、帶條碼或編號的連結：打開自動換成品名，不會一直轉", async () => {
  const { env } = world(), hop = async (q) => { const r = await open(env, "https://x/shop?t=T&q=" + encodeURIComponent(q) + "&v=x"); return r.status === 302 ? new URL(r.headers.get("location")) : r.status; };
  const u = await hop("4970381929411"); assert.deepEqual([u.pathname, word(u), u.searchParams.get("t"), u.searchParams.get("v")], ["/shop", "測試筆袋 藍色", "T", "x"]); assert.equal(await hop(word(u)), 200);
  const w = await hop("ZW-R01-1"); assert.deepEqual([w.pathname, w.searchParams.get("t"), w.searchParams.has("q")], ["/women", "T", false]);
  for (const q of ["吉伊卡哇", "mofusand", "會員方案", "123", ""]) assert.equal(await hop(q), 200, q);
});
