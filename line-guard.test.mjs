import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { mentionsVendor, scrub, VENDOR } from "./mask.js";
import {
  fillFaq, gateAiOutput, HANDOFF_REPLY, matchFaq, pricesFromItems, routeText,
  RULE_PRICES, SAFE_FALLBACK, screenReply, UNLISTED_QUOTE_REPLY, asksUnlistedEstimate,
} from "./line-guard.js";
console.log = console.error;      // 被測程式印的記錄改走 stderr：node 22 的測試工具用 stdout 傳結果，混在一起偶爾會把整個檔誤判成失敗

const SHOP = "https://shiny-mud-319f.ojason90816-a70.workers.dev/shop?t=Uabc.sig";
const DAIGOU = "https://shiny-mud-319f.ojason90816-a70.workers.dev/daigou";
const filled = (text) => fillFaq(matchFaq(text).reply, { shop: SHOP, daigou: DAIGOU });

test("FAQ：批發規則／起批門檻回固定繁體答案，價格都在核對過的數字裡", () => {
  const r = routeText("請問批發的起批門檻是多少");
  assert.equal(r.kind, "faq");
  assert.equal(r.intent, "wholesale");
  assert.equal(r.handoff, false);
  const body = filled("請問起批規則");
  assert.match(body, /NT\$3,000/);
  assert.match(body, /NT\$100/);
  assert.match(body, /NT\$1,000/);
  assert.match(body, /NT\$30,000/);
  assert.match(body, /3 件起/);
  assert.equal(screenReply(body).ok, true);
  assert.equal(routeText("吉伊卡哇起批多少").kind, "ai");
});

test("FAQ：代購流程", () => {
  const r = routeText("可以代購嗎 流程怎麼走");
  assert.equal(r.intent, "daigou");
  const body = filled("代購流程");
  assert.match(body, /代購費全額退款/);
  assert.match(body, /NT\$300/);
  assert.match(body, /NT\$38/);
  assert.match(body, new RegExp(DAIGOU.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.equal(screenReply(body).ok, true);
});

test("FAQ：運費／付款", () => {
  const body = filled("運費怎麼算 可以 LINE Pay 嗎");
  assert.match(body, /7-11 賣貨便/);
  assert.match(body, /NT\$38/);
  assert.match(body, /NT\$220/);
  assert.match(body, /銀行轉帳/);
  assert.equal(screenReply(body).ok, true);
});

test("FAQ：客服／轉真人要接手，不把問題丟給模型", () => {
  const r = routeText("我想轉人工客服");
  assert.equal(r.intent, "human");
  assert.equal(r.handoff, true);
  assert.equal(r.reply, "好的 我請專人來回覆您喔 請稍等一下～");
  assert.equal(screenReply(r.reply).ok, true);
});

test("FAQ：官網商品目錄連結", () => {
  const r = routeText("官網商品目錄連結在哪");
  assert.equal(r.intent, "catalog");
  const body = filled("請給我商品目錄連結");
  assert.match(body, /批發商城/);
  assert.match(body, /日韓代購/);
  assert.equal(screenReply(body).ok, true);
});

test("正常 AI 回覆：繁體、核對過的價格、沒有廠商名，可以送出", () => {
  const allow = pricesFromItems([{ g: 329, v: 505, moq: "10", pack: "" }]);
  const reply = "好的👌 這款一般 NT$329、VIP NT$505，起批照商品頁。合適再跟我說數量～";
  const g = gateAiOutput({ reply, handoff: false, allowedPrices: allow });
  assert.equal(g.action, "send");
  assert.equal(g.notify, false);
  assert.equal(g.text, reply);
  assert.equal(screenReply("好的👌 有的喔 這幾款給您參考～").ok, true);
  assert.equal(screenReply("這款是着脱式，映画角色，猫さん在学園").ok, true);
  assert.equal(screenReply("スヌーピー 加湿器、雪灯り、空条承太郎、国木田独歩").ok, true);
});

test("紅線：人民幣／¥／RMB 不送出，改安全句並通知老闆", () => {
  for (const reply of ["這款用人民幣報價", "售價 ¥2200", "成本 RMB 50", "標價￥100"]) {
    const g = gateAiOutput({ reply, handoff: false, allowedPrices: RULE_PRICES });
    assert.equal(g.action, "redline", reply);
    assert.equal(g.text, SAFE_FALLBACK);
    assert.equal(g.notify, true);
    assert.equal(g.text.includes("人民幣") || /RMB|¥|￥/.test(g.text), false);
    assert.equal(g.reason, "rmb");
  }
});

test("紅線：進價／成本／利潤／毛利", () => {
  for (const reply of ["進價不能講", "這是成本價", "批發進貨價是秘密", "利潤很高", "毛利不高"]) {
    const g = gateAiOutput({ reply, allowedPrices: RULE_PRICES });
    assert.equal(g.action, "redline", reply);
    assert.equal(g.reason, "cost");
    assert.equal(g.text, SAFE_FALLBACK);
  }
});

test("紅線：沿用 mask.js 的廠商名單", () => {
  assert.match(VENDOR.source, /FuRyu/);
  assert.match(VENDOR.source, /萬代/);
  assert.match(VENDOR.source, /リーメント/);
  assert.match(VENDOR.source, /Nakajima/);
  assert.equal(mentionsVendor("FuRyu"), true);
  assert.equal(mentionsVendor("這是正版"), false);
  assert.equal(scrub("FuRyu 娃娃"), "娃娃");
  for (const name of ["FuRyu", "フリュー", "萬代", "三英貿易", "Nakajima", "RE-MENT", "リーメント", "J's Planning", "SEGA"]) {
    const g = gateAiOutput({ reply: `這款是 ${name} 的喔`, allowedPrices: RULE_PRICES });
    assert.equal(g.action, "redline", name);
    assert.equal(g.reason, "supplier");
    assert.equal(g.text, SAFE_FALLBACK);
    assert.equal(g.text.includes(name), false);
  }
});

test("紅線：簡體中文", () => {
  const g = gateAiOutput({ reply: "这个商品没有了，批发价以后再说", allowedPrices: RULE_PRICES });
  assert.equal(g.action, "redline");
  assert.equal(g.reason, "simplified");
  assert.equal(g.text, SAFE_FALLBACK);
  assert.equal(screenReply("這是批發價格，沒有問題喔～").ok, true);
});

test("紅線：目錄和規則裡沒有的 NT$ 價格", () => {
  const allow = pricesFromItems([{ g: 329, v: 505, pack: "整箱 10 個", moq: "10" }]);
  assert.equal(allow.has(3290), true);
  assert.equal(screenReply("一般價 NT$329", { allowedPrices: allow }).ok, true);
  const g = gateAiOutput({ reply: "這款我算你 NT$9,999", handoff: false, allowedPrices: allow });
  assert.equal(g.action, "redline");
  assert.equal(g.reason, "price:9999");
  assert.equal(g.text, SAFE_FALLBACK);
  assert.equal(g.notify, true);
});

test("#HANDOFF：丟棄模型原文（即使裡面有成本或人民幣），改轉真人並通知", () => {
  const g = gateAiOutput({ reply: "客人問的成本是人民幣 500，我先分析", handoff: true, allowedPrices: RULE_PRICES });
  assert.equal(g.action, "handoff");
  assert.equal(g.notify, true);
  assert.equal(g.text, HANDOFF_REPLY);
  assert.equal(/人民幣|成本|分析/.test(g.text), false);
  const off = routeText("今天天氣如何");
  assert.equal(off.kind, "handoff");
  assert.equal(off.intent, "offtopic");
  assert.equal(off.reply, HANDOFF_REPLY);
  assert.equal(routeText("請問有沒有吉伊卡哇").kind, "ai");
});

test("worker 接上 FAQ、AI_CHAT 與紅線，沒有改掉簽章和 notifyOwner", () => {
  const src = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  assert.match(src, /const AI_CHAT = true/);
  assert.match(src, /AI_SCOPE \+ `你是 ZOARÉ/);
  assert.match(src, /routeText\(text\)/);
  assert.match(src, /gateAiOutput\(\{ reply: out\.reply \|\| ""/);
  assert.match(src, /temperature != null/);
  assert.match(src, /async function verifySignature/);
  assert.match(src, /async function notifyOwner/);
  assert.match(src, /model: model \|\| env\.MODEL \|\| DEFAULT_MODEL/);
});

// ---------- 批發／代購分流（老闆 2026-12-18 23:12）＋系統忙碌中防護 ----------
import {
  ASK_TYPE_REPLY, TYPE_QUICK_REPLY, explicitType, faqReplyForType, historyAssistantText,
  needsCustomerType, parseTypeChoice, sanitizeHistory,
} from "./line-guard.js";
import { handleEvent } from "./worker.js";

test("國內運費統一 NT$38：line-guard.js 與 worker.js 不再出現賣貨便／國內運費 NT$60", () => {
  for (const f of ["./line-guard.js", "./worker.js"]) {
    const t = readFileSync(new URL(f, import.meta.url), "utf8");
    assert.doesNotMatch(t, /賣貨便\s*(?:運費)?\s*NT\$60(?!\d)/, f);
    assert.doesNotMatch(t, /國內運費[^\n]{0,12}NT\$60(?!\d)/, f);
  }
  assert.match(filled("運費怎麼算"), /國內運費每出貨一次 NT\$38/);
});

test("未確認先問線別：問句不寫「日韓代購」，附批發／代購快速回覆", () => {
  assert.equal(ASK_TYPE_REPLY, "請問您想詢問批發，還是代購呢？");
  assert.doesNotMatch(ASK_TYPE_REPLY, /日韓/);
  assert.deepEqual(TYPE_QUICK_REPLY.items.map((i) => i.action.text), ["批發", "代購"]);
});

test("線別判斷：選項、明確提及、切換", () => {
  assert.equal(parseTypeChoice("批發"), "wholesale");
  assert.equal(parseTypeChoice("代購"), "daigou");
  assert.equal(parseTypeChoice("我想問批發"), "wholesale");
  assert.equal(parseTypeChoice("這樣運費是多少"), null);
  assert.equal(explicitType("代購運費怎麼算"), "daigou");
  assert.equal(explicitType("我想問批發"), "wholesale");
  assert.equal(explicitType("這樣運費是多少"), null);
  assert.equal(explicitType("批發跟代購差在哪"), null);
  assert.equal(routeText("代購運費怎麼算").intent, "daigou");
});

test("分線別問題：運費／起批／目錄／AI 問答與照片都要先確認類型；轉真人不用", () => {
  for (const t of ["這樣運費是多少", "請問起批規則", "官網商品目錄連結在哪", "吉伊卡哇有嗎", "你好"])
    assert.equal(needsCustomerType(routeText(t), "text"), true, t);
  assert.equal(needsCustomerType(routeText("我想轉人工客服"), "text"), false);
  assert.equal(needsCustomerType(null, "image"), true);
});

test("已確認代購的運費問題回代購運費；批發維持批發運費", () => {
  const ship = routeText("這樣運費是多少");
  const dg = faqReplyForType(ship, "daigou");
  assert.match(dg, /國際運費每公斤 NT\$300/);
  assert.match(dg, /每公斤另加 NT\$100/);
  assert.match(dg, /賣貨便運費 NT\$38/);
  assert.doesNotMatch(dg, /NT\$220|運費券/);
  assert.equal(screenReply(fillFaq(dg, { shop: SHOP, daigou: DAIGOU })).ok, true);
  assert.match(faqReplyForType(ship, "wholesale"), /NT\$220/);
});

test("空記憶防護：不存空字串、讀出濾掉空內容、第一則是 user、不連續同角色", () => {
  assert.equal(historyAssistantText(""), "（已傳送商品卡片）");
  assert.equal(historyAssistantText("  "), "（已傳送商品卡片）");
  assert.equal(historyAssistantText("好的"), "好的");
  const h = sanitizeHistory([
    { role: "assistant", content: "舊" },
    { role: "user", content: "A" },
    { role: "assistant", content: "" },
    { role: "user", content: "B" },
    { role: "assistant", content: "回B" },
  ]);
  assert.deepEqual(h, [
    { role: "user", content: "A\nB" },
    { role: "assistant", content: "回B" },
  ]);
  assert.deepEqual(sanitizeHistory(null), []);
});

// ---- 以假 KV／假 LINE／假 Claude 跑 handleEvent ----
function fakeEnv() {
  const store = new Map();
  const kv = {
    async get(k, t) { const v = store.has(k) ? store.get(k) : null; return t === "json" && v != null ? JSON.parse(v) : v; },
    async put(k, v) { store.set(k, String(v)); },
    async delete(k) { store.delete(k); },
    async list({ prefix = "" } = {}) { return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
  };
  return { store, env: { SESSIONS: kv, LINE_CHANNEL_ACCESS_TOKEN: "x", ANTHROPIC_API_KEY: "x", CATALOG_URL: "https://example.com/catalog.json" } };
}
function mockFetch(state) {
  globalThis.fetch = async (url, opt = {}) => {
    url = String(url);
    if (url.includes("api.line.me")) { if (opt.body && url.includes("/message/")) state.sent.push(...(JSON.parse(opt.body).messages || [])); return new Response(JSON.stringify({ sentMessages: [] }), { status: 200 }); }
    if (url.includes("api.anthropic.com")) { state.claude.push(JSON.parse(opt.body)); if (state.claudeStatus) return new Response("overloaded", { status: state.claudeStatus }); return new Response(JSON.stringify({ content: [{ type: "text", text: state.claudeText || "好的👌\n#SHOW 0" }] }), { status: 200 }); }
    if (url.includes("catalog.json")) return new Response("[]", { status: 200 });
    return new Response("{}", { status: 200 });
  };
}
let mid = 0;
async function say(env, state, uid, text) {
  state.sent.length = 0;
  await handleEvent(env, { type: "message", replyToken: "rt" + (++mid), source: { type: "user", userId: uid }, message: { type: "text", id: "m" + mid, text } });
  return state.sent;
}

test("整合：未確認問運費先問線別；選代購後接續回代購運費；改問批發運費會切換", async () => {
  const { store, env } = fakeEnv();
  const state = { sent: [], claude: [] };
  mockFetch(state);
  const uid = "U" + "1".repeat(32);
  let out = await say(env, state, uid, "這樣運費是多少");
  assert.equal(out[0].text, ASK_TYPE_REPLY);
  assert.ok(out[0].quickReply);
  assert.equal(JSON.parse(store.get("ctq:" + uid)).text, "這樣運費是多少");
  out = await say(env, state, uid, "代購");
  assert.match(out[0].text, /國際運費每公斤 NT\$300/);
  assert.equal(store.get("ct:" + uid), "daigou");
  assert.equal(store.has("ctq:" + uid), false);
  out = await say(env, state, uid, "運費多少");
  assert.match(out[0].text, /NT\$300/);
  out = await say(env, state, uid, "批發運費多少");
  assert.match(out[0].text, /國內運費每出貨一次 NT\$38/);
  assert.equal(store.get("ct:" + uid), "wholesale");
  assert.equal(state.claude.length, 0);
});

test("整合：有代購訂單（dgu）視為代購；AI 提示注入線別；空 AI 回覆不存空字串", async () => {
  const { store, env } = fakeEnv();
  const state = { sent: [], claude: [], claudeText: "#SHOW 0" };
  mockFetch(state);
  const uid = "U" + "2".repeat(32);
  store.set("dgu:" + uid, JSON.stringify(["ZD1"]));
  await say(env, state, uid, "吉伊卡哇有嗎");
  assert.equal(store.get("ct:" + uid), "daigou");
  assert.equal(state.claude.length, 1);
  assert.match(state.claude[0].messages.at(-1).content, /已確認是「代購」客人/);
  const s = JSON.parse(store.get("s:" + uid));
  assert.equal(s.history.at(-1).content, "（已傳送商品卡片）");
});

test("整合：Claude 529 重試 1 次仍失敗 → 記 aierr、轉專人、不回系統忙碌中", async () => {
  const { store, env } = fakeEnv();
  const state = { sent: [], claude: [], claudeStatus: 529 };
  mockFetch(state);
  const uid = "U" + "3".repeat(32);
  store.set("ct:" + uid, "wholesale");
  const out = await say(env, state, uid, "美樂蒂呢");
  assert.equal(state.claude.length, 2);
  assert.doesNotMatch(out[0].text, /系統忙碌中/);
  assert.match(out[0].text, /專人/);
  assert.match(store.get("aierr"), /claude 529/);
  assert.equal(store.get("h:" + uid), "auto");
  const src = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /系統忙碌中/);
  assert.doesNotMatch(src, /不提供個人代購/);
});

test("即時關鍵字直回：9090／小窩／福袋許願／批發群不需先問線別且全過紅線", () => {
  for (const [msg, intent, wantHandoff, expectSub] of [
    ["請問 9090 第二彈怎麼登記", "daigou_9090", false, "17 款登記中"],
    ["小窩", "xiaowo", true, "吉伊卡哇快樂小窩"],
    ["想許願羊年福袋", "wishlist", false, "許願清單"],
    ["想加批發群看定期上架", "wholesale_group", true, "ZOARÉ 批發 定期上架"],
    ["想了解女裝批發", "womenswear", true, "ZOARÉ 韓系女裝批發"],
  ]) {
    const r = routeText(msg);
    assert.equal(r.kind, "faq", msg);
    assert.equal(r.intent, intent, msg);
    assert.equal(r.handoff, wantHandoff, msg);
    assert.equal(needsCustomerType(r, "text"), false, msg);
    const filled = fillFaq(r.reply, { shop: "https://example.com/shop", daigou: "https://example.com/daigou" });
    assert.ok(filled.includes(expectSub), msg);
    assert.equal(screenReply(filled).ok, true, msg + " redline: " + screenReply(filled).reason);
  }
});

test("未上架紅線（輸入）：客人貼日幣價目／要求估價 → 程式層直接轉專人、不估價、handoff", () => {
  for (const msg of [
    "さくらんぼルージュ 1,980円 / 2,200円 幫我算台幣",
    "這批新品 ¥1980 ¥2200 ¥2750 大概多少錢？",
    "新品價目 2500日圓 3000日幣 請幫我估價",
    "麻煩換算成台幣",
  ]) {
    const r = routeText(msg);
    assert.equal(r.kind, "handoff", msg);
    assert.equal(r.intent, "unlisted_quote", msg);
    assert.equal(r.handoff, true, msg);
    assert.equal(r.reply, UNLISTED_QUOTE_REPLY);
    assert.equal(needsCustomerType(r, "text"), false, msg);
    assert.equal(screenReply(r.reply, { allowedPrices: RULE_PRICES }).ok, true, "安全話術本身要過紅線");
    assert.doesNotMatch(r.reply, /約|大概|預估|NT\$|\d{3,}\s*元/);
  }
  assert.match(UNLISTED_QUOTE_REPLY, /尚未在官網上架/);
  assert.match(UNLISTED_QUOTE_REPLY, /日本境內運費/);
  assert.match(UNLISTED_QUOTE_REPLY, /預購／退款/);
});

test("未上架紅線（輸出）：AI 回覆夾帶約／大概／預估價或日幣×匯率 → 硬攔截換成轉人工話術並通知老闆", () => {
  const sakuranbo = "收到～さくらんぼルージュ 7 品項約 NT$ 396、約 NT$ 430、約 NT$ 520、約 NT$ 610、約 NT$ 700、約 NT$ 810、約 NT$ 905 喔";
  for (const reply of [
    sakuranbo,
    "這款大概 450 元左右",
    "預估 NT$300 喔",
    "換算後約 1,200 元",
    "日幣 1980 x 0.2082，約 412 元",
    "預估台幣 300",
  ]) {
    const g = gateAiOutput({ reply, handoff: false, allowedPrices: pricesFromItems([]) });
    assert.equal(g.action, "redline", reply);
    assert.equal(g.text, UNLISTED_QUOTE_REPLY, reply);
    assert.equal(g.notify, true, reply);
    assert.equal(screenReply(g.text).ok, true);
  }
  // 沒有候選商品（官網沒有）時，連單一非規則金額都擋
  const g2 = gateAiOutput({ reply: "這款 NT$396 喔", handoff: false, allowedPrices: pricesFromItems([]) });
  assert.equal(g2.action, "redline");
  assert.equal(g2.notify, true);
  // AI 自己標 handoff → 丟棄原文改轉人工
  const g3 = gateAiOutput({ reply: "約 NT$396", handoff: true });
  assert.equal(g3.action, "handoff");
  assert.equal(g3.text, HANDOFF_REPLY);
  assert.equal(g3.notify, true);
});

test("未上架紅線：不誤殺已上架商品查詢、規則數字與 5 條秒回 FAQ", () => {
  const items = [{ g: 378, v: 348, moq: "48" }];
  const ok = gateAiOutput({ reply: "這款一般價 NT$378、VIP NT$348，48 件起批喔", allowedPrices: pricesFromItems(items) });
  assert.equal(ok.action, "send");
  for (const legit of [
    "國際運費約每公斤 NT$220，出貨時才確定再通知您",
    "同一家廠商湊滿約 NT$30,000 就向日本叫貨，約 2～3 週到貨",
    "賣貨便運費 NT$38，國際運費每公斤 NT$300",
  ]) assert.equal(screenReply(legit).ok, true, legit);
  for (const [msg, intent] of [
    ["請問 9090 第二彈怎麼登記", "daigou_9090"],
    ["小窩", "xiaowo"],
    ["想許願羊年福袋", "wishlist"],
    ["想加批發群看定期上架", "wholesale_group"],
    ["想了解女裝批發", "womenswear"],
    ["請問代購運費怎麼算", "daigou"],
    ["國際運費多少", "ship"],
  ]) {
    const r = routeText(msg);
    assert.equal(r.kind, "faq", msg);
    assert.equal(r.intent, intent, msg);
  }
  assert.equal(asksUnlistedEstimate("請問酷洛米吊飾有貨嗎"), false);
  assert.equal(routeText("請問酷洛米吊飾多少錢").kind, "ai");
});
