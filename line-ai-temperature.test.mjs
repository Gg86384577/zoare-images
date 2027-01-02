// LINE 自動回覆：模型不收 temperature（400）時，拿掉 temperature 重送一次；仍失敗才轉專人，並以小時計數
import test from "node:test";
import assert from "node:assert/strict";
import { handleEvent } from "./worker.js";
import { explicitType, routeText } from "./line-guard.js";

const UID = "U" + "d".repeat(32);
const TAMMY = "目前還在看，我是新手\n不好意思\n批發";
const CATCH_TEXT = "不好意思 這個我請專人來幫您確認 請稍等一下～";
const ITEMS = [{ n: "三麗鷗 測試吊飾", ja: "", b: "x", code: "T-1", g: 135, v: 123, moq: "3", st: "現貨", img: "https://example.com/a.jpg" }];
const TEMP_400 = JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "`temperature` is deprecated for this model." } });

// mode: "retry-ok" 第一次 temperature 400、之後成功｜"always-400" 一直 temperature 400｜"other-400" 其他 400
function world(mode) {
  const store = new Map(), ttl = {}, state = { sent: [], claude: [], push: [] };
  const env = { LINE_CHANNEL_SECRET: "test", LINE_CHANNEL_ACCESS_TOKEN: "x", ANTHROPIC_API_KEY: "x", CATALOG_URL: "https://example.com/catalog.json",
    SESSIONS: { get: async (k, t) => { const v = store.get(k) ?? null; return t === "json" && v != null ? JSON.parse(v) : v; }, put: async (k, v, o) => { store.set(k, String(v)); if (o && o.expirationTtl) ttl[k] = o.expirationTtl; }, delete: async (k) => { store.delete(k); }, list: async ({ prefix = "" } = {}) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
  globalThis.fetch = async (url, opt = {}) => {
    url = String(url);
    if (url.includes("api.line.me")) {
      if (opt.body && url.includes("/message/reply")) state.sent.push(...(JSON.parse(opt.body).messages || []));
      if (opt.body && url.includes("/message/push")) state.push.push(JSON.parse(opt.body));
      return new Response(JSON.stringify({ displayName: "測試客人" }));
    }
    if (url.includes("api.anthropic.com")) {
      const b = JSON.parse(opt.body); state.claude.push(b);
      if (mode === "always-400") return new Response(TEMP_400, { status: 400 });
      if (mode === "other-400") return new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "max_tokens: invalid" } }), { status: 400 });
      if (mode === "retry-ok" && b.temperature != null) return new Response(TEMP_400, { status: 400 });
      return new Response(JSON.stringify({ content: [{ type: "text", text: "好的～批發的話，看到喜歡的商品直接傳圖片給我，我幫您查起批數和價格喔" }] }));
    }
    return new Response(url.includes("catalog.json") ? JSON.stringify(ITEMS) : "{}");
  };
  return { env, state, store, ttl };
}
const ev = (text, id) => ({ type: "message", replyToken: "r" + id, source: { type: "user", userId: UID }, message: { type: "text", id, text } });
const texts = (state) => state.sent.filter((m) => m.type === "text").map((m) => m.text).join("\n");

test("Tammy 原文：第一次 400 temperature、重送成功 → 正常回答，不出現 catch 那句，不設 h:", async () => {
  const { env, state, store } = world("retry-ok");
  await handleEvent(env, ev(TAMMY, "m1"));
  const t = texts(state);
  assert.match(t, /批發的話/);
  assert.doesNotMatch(t, new RegExp(CATCH_TEXT));
  assert.equal(store.get("h:" + UID), undefined);
  assert.equal(store.get("cty:" + UID), "wholesale");
  assert.equal(state.claude.length, 2);
});

test("重送的請求 body 沒有 temperature，第一次有", async () => {
  const { env, state } = world("retry-ok");
  await handleEvent(env, ev(TAMMY, "m1"));
  assert.equal(state.claude.length, 2);
  assert.equal(state.claude[0].temperature, 0);
  assert.equal("temperature" in state.claude[1], false);
  assert.equal(state.claude[1].model, state.claude[0].model);
});

test("一直回 400 temperature → 只重送一次，仍走 catch，行為不變", async () => {
  const { env, state, store } = world("always-400");
  await handleEvent(env, ev(TAMMY, "m1"));
  assert.equal(state.claude.length, 2);
  assert.match(texts(state), new RegExp(CATCH_TEXT));
  assert.equal(store.get("h:" + UID), "auto");
});

test("其他 400（訊息不含 temperature）→ 不重送，走 catch", async () => {
  const { env, state, store } = world("other-400");
  await handleEvent(env, ev(TAMMY, "m1"));
  assert.equal(state.claude.length, 1);
  assert.match(texts(state), new RegExp(CATCH_TEXT));
  assert.equal(store.get("h:" + UID), "auto");
});

test("判斷函式：Tammy 原文明確是批發，且交給 AI", () => {
  assert.equal(explicitType(TAMMY), "wholesale");
  assert.equal(routeText(TAMMY).kind, "ai");
});

test("catch 失敗計數：同一小時第 3 次才通知老闆一次，之後同小時不再通知；計數與 alert 留 2 小時", async () => {
  const { env, state, store, ttl } = world("always-400");
  store.set("owner", "U" + "e".repeat(32));
  for (let i = 1; i <= 4; i++) await handleEvent(env, ev(TAMMY, "c" + i));
  const failKeys = [...store.keys()].filter((k) => k.startsWith("aifail:"));
  const alertKeys = [...store.keys()].filter((k) => k.startsWith("aialert:"));
  assert.equal(failKeys.length, 1);
  assert.match(failKeys[0], /^aifail:\d{10}$/);
  assert.equal(store.get(failKeys[0]), "4");
  assert.equal(ttl[failKeys[0]], 7200);
  assert.equal(alertKeys.length, 1);
  assert.equal(ttl[alertKeys[0]], 7200);
  const alerts = state.push.filter((p) => JSON.stringify(p).includes("LINE 自動回覆這一小時"));
  assert.equal(alerts.length, 1);
});
