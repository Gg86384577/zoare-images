// 會員方案、素材包在這個 app 賣不賣（data/sells.js）。網頁一定賣；iPhone 版可以設成不賣：價格、門檻、券照舊，不叫人買
import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { ready } from "./helpers.mjs";
import { pitchy, plain, sells } from "../js/data/sells.js";
import { rulesOf, shipHelp, upsellOf } from "../js/shop/cart.js";
import { lockSay } from "../js/seller/gate.js";
import { listItems } from "../js/data/catalog.js";
import { vipSave } from "../js/data/rules.js";

await ready();
const PEN = listItems({ line: "jp" }).find((x) => vipSave(x) > 0);
const off = () => { globalThis.ZO_CONF = { plans: false }; };
afterEach(() => { delete globalThis.ZO_CONF; });

test("沒有特別設定就是賣（網頁）；只有明明白白寫 false 才是不賣", () => {
  assert.equal(sells(), true);
  for (const c of [{}, { plans: true }, { plans: null }, { live: "https://x.test" }]) { globalThis.ZO_CONF = c; assert.equal(sells(), true, JSON.stringify(c)); }
  off(); assert.equal(sells(), false);
});

test("認得出哪一句在叫人買；只是講到會員、VIP 的不算", () => {
  for (const s of ["加入 VIP 會員就沒有總件數限制，可以真正少量叫貨", "一般會員 NT$100／月", "隨時想恢復會員價，就能直接續約喔～", "到「會員方案」續約", "開團素材包這週更新了", "升級 VIP 每月 10 張國內運費券", "每個月月費 NT$1,000"]) assert.ok(pitchy(s), s);
  for (const s of ["您的 VIP 會員將在 12/28 到期", "VIP 沒有門檻", "一般會員整張訂單混批合計要 21 件以上（目前 6 件），請再加 15 件以上", "會員價", "混搭滿 20 件就能買，不用湊單、不用會員。", "", null, undefined]) assert.ok(!pitchy(s), String(s));
});

test("別人寫好的字：只拿掉叫人買的那幾句，其他一個字都不動；整段都在叫人買就是空的；會賣的時候原樣還給他", () => {
  const s = "一般會員整張訂單混批合計要 21 件以上（目前 6 件），請再加 15 件以上\n\n加入 VIP 會員就沒有總件數限制，可以真正少量叫貨";
  assert.equal(plain(s), s);
  off();
  assert.equal(plain(s), "一般會員整張訂單混批合計要 21 件以上（目前 6 件），請再加 15 件以上");
  assert.equal(plain("您的會員資格已在 12/28 到期，謝謝您這段時間的支持\n隨時想恢復會員價，到「會員方案」就能續約喔～"), "您的會員資格已在 12/28 到期，謝謝您這段時間的支持");
  assert.equal(plain("加入會員就沒有金額門檻：一般會員 NT$100／月。"), "");
  for (const x of ["訂單 ZO1 已出貨！\n追蹤碼 1234。\n\n謝謝你～", "第一行\n\n\n\n第二行", ""]) assert.equal(plain(x), x);      // 沒在賣的，空行也不收
  assert.equal(plain(null), "");
});

test("購物車：不賣的時候沒有「升級省多少」、只寫自己那一種規則、不寫月費；賣的時候照舊", () => {
  const car = { tier: "none", groups: [{ lines: [{ item: PEN, qty: 10 }] }] };
  assert.deepEqual(rulesOf("none").map((r) => [r.id, r.fee]), [["none", "免費"], ["gen", "NT$100／月"], ["vip", "NT$1,000／月"]]); assert.match(shipHelp().foot, /會員每月/); assert.match(upsellOf("jp", car).text, /月費/);
  off();
  for (const id of ["none", "gen", "vip"]) assert.deepEqual(rulesOf(id).map((r) => [r.id, r.fee, r.on]), [[id, "", true]], id);
  assert.ok(!pitchy(shipHelp().foot)); assert.equal(upsellOf("jp", car), null);
});

test("我的商城沒開的時候：不賣就不說「VIP 才能開」，也沒有要他去哪裡", () => {
  for (const had of [false, true]) {
    delete globalThis.ZO_CONF; assert.ok(lockSay(had, { name: "非會員" }).go); off();
    const no = lockSay(had, { name: "非會員" }), say = JSON.stringify(no); assert.ok(!no.go); assert.ok(!pitchy(say), say); if (!had) assert.doesNotMatch(say, /VIP/);
  }
});
