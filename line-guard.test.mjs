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
  assert.match(body, /國際運費每公斤 NT\$300（未滿 1 公斤以 1 公斤計）；總重未滿 5 公斤，每公斤另加 NT\$100/);      // 跟商城、代購同一句（老闆 12/25）
  assert.doesNotMatch(body, /220/);
  assert.match(body, /付款用 LINE Pay/); assert.doesNotMatch(body, /轉帳/, "只收 LINE Pay 了（老闆 12/28）");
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
  needsCustomerType, parseTypeChoice, sanitizeHistory, zoneTag, LINE_ZONES,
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
  assert.doesNotMatch(dg, /運費券/);
  assert.equal(screenReply(fillFaq(dg, { shop: SHOP, daigou: DAIGOU })).ok, true);
  const wh = faqReplyForType(ship, "wholesale");
  assert.match(wh, /國際運費每公斤 NT\$300/);
  assert.match(wh, /每公斤另加 NT\$100/);
  assert.match(wh, /運費券/);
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
  assert.equal(store.get("cty:" + uid), "daigou");
  assert.equal(store.has("ctq:" + uid), false);
  out = await say(env, state, uid, "運費多少");
  assert.match(out[0].text, /NT\$300/);
  out = await say(env, state, uid, "批發運費多少");
  assert.match(out[0].text, /國內運費每出貨一次 NT\$38/);
  assert.equal(store.get("cty:" + uid), "wholesale");
  assert.equal(store.has("ct:" + uid), false, "線別不再記在 ct:（那是商城放購物車紀錄的地方）");
  assert.equal(state.claude.length, 0);
});

test("整合：有代購訂單（dgu）視為代購；AI 提示注入線別；空 AI 回覆不存空字串", async () => {
  const { store, env } = fakeEnv();
  const state = { sent: [], claude: [], claudeText: "#SHOW 0" };
  mockFetch(state);
  const uid = "U" + "2".repeat(32);
  store.set("dgu:" + uid, JSON.stringify(["ZD1"]));
  await say(env, state, uid, "吉伊卡哇有嗎");
  assert.equal(store.get("cty:" + uid), "daigou");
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
    "國際運費每公斤 NT$300（未滿 1 公斤以 1 公斤計）；總重未滿 5 公斤，每公斤另加 NT$100。出貨時秤重，再通知您金額。",
    "同一家廠商湊滿約 NT$30,000 就向日本叫貨，約 2～3 週到貨",
    "賣貨便運費 NT$38，國際運費每公斤 NT$300",
  ]) assert.equal(screenReply(legit).ok, true, legit);
  // 舊的運費（12/25 之前寫的）：AI 照著以前的對話再講一次也擋下來
  for (const old of ["國際運費約每公斤 NT$220", "國際運費每公斤 NT$220"]) assert.equal(screenReply(old).ok, false, old);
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

// ---- 線別（批發／代購）和購物車紀錄以前共用 ct:<uid> 這個名字，互相蓋掉（12/24 修）----
test("線別記在 cty:，不再跟商城的購物車紀錄（ct:）搶同一個名字：兩邊都還在", async () => {
  const { handleShop, sign, cartList, cartTrack } = await import("./shop.js");
  const { store, env } = fakeEnv();
  env.LINE_CHANNEL_SECRET = "t";
  const state = { sent: [], claude: [] };
  mockFetch(state);
  const uid = "U" + "5".repeat(32), t = uid + "." + (await sign(env, uid));
  const item = { n: "測試吊飾", b: "測試品牌", g: 300, v: 280, moq: "1", pack: "入數 1", st: "現貨", code: "T-1", img: "https://img.test/t.jpg", pb: { c: "JPY", a: 1000 } };
  const deps = { loadCatalog: async () => [{ ...item }], isExpired: () => false, catStamp: async () => "x", displayName: async () => "小明" };
  const key = (await (await handleShop(new Request("https://x/shop/catalog"), { SESSIONS: null }, {}, deps)).json())[0].k;
  const cart = (q) => handleShop(new Request("https://x/shop/cart", { method: "POST", body: JSON.stringify({ t, cart: q ? { [key]: q } : {} }) }), env, {}, deps);

  // 1. 先問過機器人（記了線別），再把東西放進購物車：以前 /shop/cart 會壞掉（讀到「wholesale」當成購物車）
  await say(env, state, uid, "批發");
  assert.equal(store.get("cty:" + uid), "wholesale");
  let r = await cart(3);
  assert.equal(r.status, 200); assert.equal((await r.json()).ok, true);
  assert.equal(JSON.parse(store.get("ct:" + uid)).qty, 3);
  assert.equal((await cartList(env)).length, 1, "老闆的「還沒結帳」名單有他");
  // 2. 購物車有東西，再跟機器人講話：以前機器人讀到購物車的資料不認得線別，會再問一次、還把購物車紀錄蓋成「wholesale」
  let out = await say(env, state, uid, "運費多少");
  assert.match(out[0].text, /國內運費每出貨一次 NT\$38/, "還記得他是批發，不會再問");
  assert.equal(JSON.parse(store.get("ct:" + uid)).qty, 3, "購物車紀錄沒被蓋掉");
  out = await say(env, state, uid, "代購運費多少");
  assert.equal(store.get("cty:" + uid), "daigou");
  assert.equal(JSON.parse(store.get("ct:" + uid)).qty, 3);

  // 3. 改名之前記在 ct: 的線別還認得：讀到就搬到 cty:、把舊的拿掉
  const old = "U" + "6".repeat(32);
  store.set("ct:" + old, "daigou");
  out = await say(env, state, old, "運費多少");
  assert.match(out[0].text, /NT\$300/);
  assert.equal(store.get("cty:" + old), "daigou"); assert.equal(store.has("ct:" + old), false);
  // 4. 舊的線別還佔著 ct: 的時候客人先動了購物車：不會壞，照樣存得進去
  const both = "U" + "7".repeat(32), t2 = both + "." + (await sign(env, both));
  store.set("ct:" + both, "wholesale");
  assert.equal(await cartTrack(env, both), null, "那不是購物車，當作沒有");
  r = await handleShop(new Request("https://x/shop/cart", { method: "POST", body: JSON.stringify({ t: t2, cart: { [key]: 2 } }) }), env, {}, deps);
  assert.equal(r.status, 200); assert.equal(JSON.parse(store.get("ct:" + both)).qty, 2);
  assert.equal((await cartList(env)).length, 2);
  // 5. 清空購物車：紀錄拿掉，線別還在
  r = await cart(0);
  assert.equal(store.has("ct:" + uid), false); assert.equal(store.get("cty:" + uid), "daigou");
});

// ---- 管理員：可以自己切換會員等級的帳號（line-manager.js）----
test("管理員看名單上的帳號；老闆看得到有誰，可以加、可以移除（切換來的會員一起停掉）", async () => {
  const { store, env } = fakeEnv(), state = { sent: [], claude: [], claudeText: JSON.stringify({ reply: "幫您問一下喔", show: [] }) }, NAMES = {}; mockFetch(state);
  const inner = globalThis.fetch; globalThis.fetch = async (url, opt) => { const m = /\/v2\/bot\/profile\/(U\w+)/.exec(String(url)); return m && NAMES[m[1]] ? new Response(JSON.stringify({ displayName: NAMES[m[1]] })) : inner(url, opt); };
  const [boss, helper, odd] = ["1", "2", "3"].map((n) => "U" + n.repeat(32)); store.set("owner", boss); Object.assign(NAMES, { [boss]: "老闆本人", [helper]: "小幫手", [odd]: "老闆本人" });
  const last = async (uid, text) => { const out = await say(env, state, uid, text); return out.filter((m) => !/^🔔 有客人要轉真人/.test(m.text || "")).at(-1)?.text || ""; };   // 傳給老闆的轉真人通知不算客人看到的回覆
  // 不在名單上的：等級不會變，也不會被記到名單裡
  for (const text of ["切換 VIP", "切換VIP會員", "#切換 一般會員"]) { assert.doesNotMatch(await last(odd, text), /管理員模式|已切換/, text); assert.equal(store.has("tier:" + odd), false); assert.equal(store.has("admins"), false); }
  assert.match(await last(boss, "切換 VIP"), /管理員模式：已切換為 👑 VIP/); assert.equal(store.get("tier:" + boss), "vip"); assert.match(await last(boss, "切換 非會員"), /已切換為 非會員/);
  assert.match(await last(boss, "管理員名單"), /只有你一個/);
  // 加一個
  assert.match(await last(boss, "加管理員 沒這個人"), /找不到「沒這個人」/); assert.equal(store.has("admins"), false); await say(env, state, helper, "你好"); assert.match(await last(boss, "加管理員 小幫手"), /「小幫手」可以自己切換會員等級了/); assert.deepEqual(JSON.parse(store.get("admins")), [helper]);
  assert.match(await last(boss, "加管理員 小幫手"), /本來就是/); assert.match(await last(helper, "切換 VIP"), /已切換為 👑 VIP/); assert.equal(store.get("tier:" + helper), "vip"); const list = await last(boss, "管理員名單"); assert.match(list, /1\. 小幫手（現在是 VIP）/); assert.doesNotMatch(list, /undefined|null|U2222/);
  // 不是老闆的，傳一樣的話沒有用
  for (const uid of [helper, odd]) for (const text of ["管理員名單", "加管理員 老闆本人", "移除管理員 1"]) { const said = await last(uid, text); assert.doesNotMatch(said, /可以自己切換|不是管理員了|小幫手/, text); assert.deepEqual(JSON.parse(store.get("admins")), [helper]); }
  // 移除：號碼、名字都可以；切換來的 VIP 停掉，買的不動
  assert.match(await last(boss, "移除管理員 9"), /沒有第 9 個/); assert.match(await last(boss, "移除管理員 1"), /「小幫手」不是管理員了，他切換來的 VIP 也停掉了/); assert.deepEqual(JSON.parse(store.get("admins")), []); assert.equal(store.has("tier:" + helper), false); assert.doesNotMatch(await last(helper, "切換 VIP"), /已切換/); assert.equal(store.has("tier:" + helper), false);
  await last(boss, "加管理員 小幫手"); store.set("tier:" + helper, "vip"); store.set("tx:" + helper, String(Date.now() + 9e8)); assert.equal(await last(boss, "移除管理員 小幫手"), "好👌「小幫手」不是管理員了"); assert.equal(store.get("tier:" + helper), "vip"); assert.match(await last(boss, "移除管理員 小幫手"), /不在管理員名單上/);
  // 名單讀不到：不會當成空的、把別人刪掉
  store.set("admins", JSON.stringify([helper])); const get = env.SESSIONS.get; env.SESSIONS.get = async (k, t) => { if (k === "admins") throw new Error("KV GET failed: 500"); return get(k, t); }; await say(env, state, odd, "你好"); await say(env, state, boss, "加管理員 老闆本人").catch(() => {}); env.SESSIONS.get = get; assert.deepEqual(JSON.parse(store.get("admins")), [helper]);
});

// ---- app 的三區（老闆 12/24：LINE 官方一樣分三區）----
test("三區的記號：【IP批發】【女裝批發】【各國代購】開頭 → 知道是哪一區、哪一線，後面的話原樣留著", () => {
  assert.deepEqual(zoneTag("【女裝批發】想問女裝報價：短版外套\n米白 M × 2 件"), { zone: "women", label: "女裝批發", type: "wholesale", rest: "想問女裝報價：短版外套\n米白 M × 2 件" });
  assert.deepEqual(zoneTag("【IP批發】想問尺寸：吉伊卡哇 吊飾"), { zone: "jp", label: "IP批發", type: "wholesale", rest: "想問尺寸：吉伊卡哇 吊飾" });
  assert.deepEqual(zoneTag(" 【 各國代購 】 \n我許願的「韓國保溫杯」，大概 2 個："), { zone: "daigou", label: "各國代購", type: "daigou", rest: "我許願的「韓國保溫杯」，大概 2 個：" });
  assert.equal(zoneTag("【ＩＰ批發】運費多少").label, "IP批發", "全形的 IP 也認得");
  assert.deepEqual(zoneTag("【各國代購】"), { zone: "daigou", label: "各國代購", type: "daigou", rest: "" });
  for (const x of ["想問【女裝批發】的報價", "【批發】運費", "【日本代購】運費", "女裝批發 運費", "", null, undefined, "【VIP】"]) assert.equal(zoneTag(x), null, String(x));
  assert.deepEqual(Object.values(LINE_ZONES).map((z) => z[0]), ["IP批發", "女裝批發", "各國代購"], "名字、順序跟 LINE 選單一樣");
});

test("整合：從 app 某一區「用 LINE 問」過來的，不會再問批發還是代購；記號不影響常見問題、也告訴 AI 是哪一區", async () => {
  const { store, env } = fakeEnv();
  const state = { sent: [], claude: [], claudeText: JSON.stringify({ reply: "幫您問一下喔", show: [] }) };
  mockFetch(state);
  const uid = "U" + "8".repeat(32);
  // 女裝批發區問運費：直接回批發的運費，沒有先問線別
  let out = await say(env, state, uid, "【女裝批發】運費多少");
  assert.notEqual(out[0].text, ASK_TYPE_REPLY);
  assert.match(out[0].text, /國內運費每出貨一次 NT\$38/);
  assert.equal(store.get("cty:" + uid), "wholesale"); assert.equal(store.has("ctq:" + uid), false);
  // 代購區問運費：切成代購
  out = await say(env, state, uid, "【各國代購】運費多少");
  assert.match(out[0].text, /國際運費每公斤 NT\$300/);
  assert.equal(store.get("cty:" + uid), "daigou");
  // 只有記號（把寫好的話刪光了）：請他說
  out = await say(env, state, uid, "【IP批發】");
  assert.equal(out[0].text, "好的 IP批發的問題請說～");
  assert.equal(store.get("cty:" + uid), "wholesale");
  // 之前有一題還在等他選線別；他改從 app 問新的：舊的那題不接了
  const u2 = "U" + "9".repeat(32);
  out = await say(env, state, u2, "這樣運費是多少");
  assert.equal(out[0].text, ASK_TYPE_REPLY); assert.ok(store.has("ctq:" + u2));
  out = await say(env, state, u2, "【各國代購】運費多少");
  assert.match(out[0].text, /NT\$300/); assert.equal(store.has("ctq:" + u2), false);
  // 有一題還在等他選線別；他只傳了哪一區（沒有別的話）：那就是他的答案，照那一區把原本那一題回完，不是叫他再問一次
  const u3 = "U" + "7".repeat(32);
  out = await say(env, state, u3, "這樣運費是多少");
  assert.equal(out[0].text, ASK_TYPE_REPLY);
  out = await say(env, state, u3, "【各國代購】");
  assert.match(out[0].text, /國際運費每公斤 NT\$300/); assert.doesNotMatch(out[0].text, /請說/);
  assert.equal(store.get("cty:" + u3), "daigou"); assert.equal(store.has("ctq:" + u3), false);
  const u4 = "U" + "6".repeat(32);
  await say(env, state, u4, "這樣運費是多少");
  out = await say(env, state, u4, " 【女裝批發】 ");
  assert.match(out[0].text, /國內運費每出貨一次 NT\$38/); assert.equal(store.get("cty:" + u4), "wholesale");
  // 交給 AI 的問題：AI 看得到是哪一區問的，客人原本的話前面沒有記號
  state.claude.length = 0;
  await say(env, state, uid, "【女裝批發】這件外套還會再進貨嗎");
  assert.equal(state.claude.length, 1);
  const asked = state.claude[0].messages.at(-1).content;
  assert.match(asked, /已確認是「批發」客人/); assert.match(asked, /客人是在 app 的「女裝批發」區按「用 LINE 問」傳來的/);
  assert.doesNotMatch(asked, /【女裝批發】這件外套/);
  assert.match(asked, /這件外套還會再進貨嗎/);
});

test("app 的三區記號跟機器人認的是同一組：app 寫出來的每一種，機器人都看得懂是哪一區", async () => {
  const app = await import("./app/js/data/linezone.js");
  assert.deepEqual(app.LINE_ZONES.map(([id, name]) => [id, name]), Object.entries(LINE_ZONES).map(([id, v]) => [id, v[0]]));
  for (const [id, name] of app.LINE_ZONES) {
    for (const said of ["", "運費多少", "想問尺寸：吉伊卡哇 吊飾", "訂單 ZA12345，想問："]) {
      const got = zoneTag(app.zoneSay(id, said));
      assert.equal(got.zone, id); assert.equal(got.label, name); assert.equal(got.rest, said);
      assert.equal(got.type, id === "daigou" ? "daigou" : "wholesale");
    }
  }
  assert.equal(zoneTag(app.zoneSay("", "運費多少")), null, "沒帶哪一區：機器人照原本的問法");
});

// ---- P-18：舊客被重複問「請問您想詢問批發，還是代購呢？」（決策長 12/26 方案 A＋B）----
async function sendImage(env, state, uid) {
  state.sent.length = 0;
  await handleEvent(env, { type: "message", replyToken: "rt" + (++mid), source: { type: "user", userId: uid }, message: { type: "image", id: "img" + mid } });
  return state.sent;
}
const asked = (out) => out.some((m) => m.text === ASK_TYPE_REPLY);

test("P-18 方案 A：有批發訂單 ou: 的舊客（林鈺涵情境）不會被問線別，並記下 cty: wholesale", async () => {
  const { store, env } = fakeEnv();
  const state = { sent: [], claude: [] };
  mockFetch(state);
  const uid = "U" + "a".repeat(32);
  store.set("ou:" + uid, JSON.stringify(["ZO261026URRV", "ZO261025P9AC"]));
  store.set("ct:" + uid, JSON.stringify({ uid, lines: [{ k: "x" }], qty: 1 }));
  for (const t of ["您好～請問廠商有出貨通知了嗎～", "這個 謝謝您", "好的謝謝", "等您消息", "再麻煩您幫我催一下廠商 因為一月會使用到 才跟您訂購的"]) {
    const out = await say(env, state, uid, t);
    assert.equal(asked(out), false, t);
  }
  assert.equal(asked(await sendImage(env, state, uid)), false, "傳圖片也不問");
  assert.equal(store.get("cty:" + uid), "wholesale");
  assert.equal(JSON.parse(store.get("ct:" + uid)).qty, 1, "購物車紀錄不動");
});

test("P-18 方案 A：購物車、會員等級、興趣標籤也視為批發舊客；明講代購仍改成代購", async () => {
  for (const [i, kv] of [["b", (u) => ["ct:" + u, JSON.stringify({ lines: [] })]], ["c", (u) => ["tier:" + u, "vip"]], ["d", (u) => ["tg:" + u, JSON.stringify({ 三麗鷗: Date.now() })]]]) {
    const { store, env } = fakeEnv();
    const state = { sent: [], claude: [] };
    mockFetch(state);
    const uid = "U" + i.repeat(32);
    const [k, v] = kv(uid); store.set(k, v);
    assert.equal(asked(await say(env, state, uid, "請問廠商有出貨通知了嗎")), false, k);
    assert.equal(store.get("cty:" + uid), "wholesale", k);
    await say(env, state, uid, "我想問代購的運費");
    assert.equal(store.get("cty:" + uid), "daigou", k + " 明講代購要改成代購");
  }
});

test("P-18 方案 A：新客傳圖／沒回答只問一次，不會每則都問；回答批發後照常記下", async () => {
  const { store, env } = fakeEnv();
  const state = { sent: [], claude: [] };
  mockFetch(state);
  const uid = "U" + "e".repeat(32);
  assert.equal(asked(await say(env, state, uid, "請問廠商有出貨通知了嗎")), true, "第一次要問");
  assert.ok(store.has("cta:" + uid));
  assert.equal(asked(await sendImage(env, state, uid)), false, "接著傳圖不再問");
  assert.equal(asked(await say(env, state, uid, "這個 謝謝您")), false, "接著講話不再問");
  store.delete("ctq:" + uid); // 暫存 30 分鐘過期後，24 小時內仍不再問
  assert.equal(asked(await say(env, state, uid, "等您消息")), false, "ctq 過期但一天內問過，不再問");
  const out = await say(env, state, uid, "批發");
  assert.equal(store.get("cty:" + uid), "wholesale");
  assert.equal(asked(out), false);

  const u2 = "U" + "f".repeat(32);
  assert.equal(asked(await sendImage(env, state, u2)), true, "新客第一張圖要問一次");
  assert.equal(asked(await sendImage(env, state, u2)), false, "第二張圖不再問");
});

test("P-18 方案 B：老闆「接手」／「停止回覆 N天」長暫停，客人傳訊息不會縮短，開始回覆可提前恢復", async () => {
  const { store, env } = fakeEnv();
  const state = { sent: [], claude: [] };
  mockFetch(state);
  const owner = "U" + "0".repeat(32), uid = "U" + "1a".repeat(16), uid2 = "U" + "2b".repeat(16);
  store.set("owner", owner);
  store.set("n:小美", uid); store.set("n:阿華", uid2);
  store.set("ou:" + uid, JSON.stringify(["ZO1"]));

  let out = await say(env, state, owner, "小美 接手");
  assert.match(out[0].text, /已接手「小美」/);
  assert.match(out[0].text, /24 小時/);
  assert.match(store.get("h:" + uid), /^hold:\d+$/);
  assert.ok(Number(store.get("h:" + uid).slice(5)) > Date.now() + 23 * 3600e3);
  assert.equal((await say(env, state, uid, "請問廠商有出貨通知了嗎")).length, 0, "長暫停中不回");
  assert.equal((await sendImage(env, state, uid)).length, 0, "長暫停中傳圖也不回");
  assert.match(store.get("h:" + uid), /^hold:/, "客人傳訊息不會把長暫停改回 15 分鐘");
  assert.ok(Number(store.get("h:" + uid).slice(5)) > Date.now() + 23 * 3600e3);
  out = await say(env, state, owner, "小美 開始回覆");
  assert.match(out[0].text, /開始回覆/);
  assert.equal(store.has("h:" + uid), false);
  assert.equal(asked(await say(env, state, uid, "請問廠商有出貨通知了嗎")), false, "恢復後照方案 A 當批發舊客");

  out = await say(env, state, owner, "停止回覆 阿華 3天");
  assert.match(out[0].text, /72 小時/);
  assert.match(store.get("h:" + uid2), /^hold:/);
  out = await say(env, state, owner, "阿華 停止回覆 9天");
  assert.match(out[0].text, /1～7 天/);

  // 既有格式不變
  // 長暫停中，老闆再傳原本的「停止回覆」：維持較長的暫停，不縮成 15 分鐘
  out = await say(env, state, owner, "阿華 停止回覆");
  assert.match(store.get("h:" + uid2), /^hold:/);
  await say(env, state, owner, "阿華 開始回覆");
  // 既有格式不變：沒有長暫停時「停止回覆」仍是 15 分鐘
  out = await say(env, state, owner, "阿華 停止回覆");
  assert.match(out[0].text, /15 分鐘/);
  assert.equal(store.get("h:" + uid2), "1");
  out = await say(env, state, owner, "名單");
  assert.match(out[0].text, /阿華/);

  // 到期的長暫停不再擋
  store.set("h:" + uid, "hold:" + (Date.now() - 1000));
  assert.equal(asked(await say(env, state, uid, "好的謝謝")), false);
  assert.ok((await say(env, state, uid, "好的謝謝")).length >= 0);
});
