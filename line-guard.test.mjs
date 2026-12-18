import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { mentionsVendor, scrub, VENDOR } from "./mask.js";
import {
  fillFaq, gateAiOutput, HANDOFF_REPLY, matchFaq, pricesFromItems, routeText,
  RULE_PRICES, SAFE_FALLBACK, screenReply,
} from "./line-guard.js";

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
