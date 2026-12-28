// 會動到東西的那些：加減購物車、送單、付款、選寄法、取消、補運費、會員方案、許願。做完之後每一頁寫的都要跟著對
import test from "node:test";
import assert from "node:assert/strict";
import { phone } from "./phone.mjs";
import { kinds } from "./shopwalk.mjs";

const inside = async (o) => { const p = phone(o); await p.boot({}); await p.act("demoLogin", { way: "line" }); await p.boot({}); return p; };
const cart = (p, line = "jp") => p.view("cart", { line });
const goods = (c) => c.groups.flatMap((g) => g.lines).filter((l) => l.good).map((l) => l.good);
const WHO = { name: "王小明", phone: "0912 345 678", store: "123456" };
const orderAt = (p, label) => p.view("orders", { status: "all" }).list.find((o) => o.label === label);

test("加減數量：照一組幾個、不會變成零；拿掉可以復原", async () => {
  const p = await inside();
  await p.act("cartAdd", { id: "p079", qty: 12 });
  assert.equal(goods(cart(p))[0].qty, 12);
  assert.equal((await p.act("cartSet", { id: "p079", n: 30 })).n % 12, 0);
  assert.equal((await p.act("cartSet", { id: "p079", n: 0 })).n, 12);
  await p.act("cartSet", { id: "p079", n: 24 });
  await p.act("cartDrop", { id: "p079", qty: 24 });
  assert.ok(cart(p).empty);
  const said = p.told.findLast((t) => t.name === "toast");
  assert.equal(said.action, "復原");
  await p.act("toastTap", { id: said.id });
  assert.equal(goods(cart(p))[0].qty, 24);
  assert.deepEqual(p.errors(), []);
  p.off();
});

test("購物車最下面那顆按鈕：還沒到門檻寫「再挑幾件」、帶他去挑；女裝帶去差一件的那一款；到了才是「去結帳」", async () => {
  const p = await inside();
  await p.act("tier", { id: "member" });
  await p.act("cartAdd", { id: "p031", qty: 6 });
  let h = cart(p).hero; assert.deepEqual([h.more, h.moreId, h.moreCat, cart(p).ok], ["再挑 15 件", null, "", false]);
  await p.act("cartAdd", { id: "p079", qty: 24 });
  h = cart(p).hero; assert.deepEqual([h.more, h.moreId, h.moreCat, cart(p).ok], [null, null, "", true]);
  // 只有跳樓大拍賣的：帶去跳樓大拍賣那一區，不是全部
  for (const id of ["p031", "p079"]) await p.act("cartDrop", { id, qty: 99 });
  await p.act("cartAdd", { id: "p070", qty: 4 });
  h = cart(p).hero; assert.deepEqual([h.more, h.moreCat], ["再挑 16 件", "clr"]);
  // 非會員看金額
  await p.act("tier", { id: "none" }); await p.act("cartDrop", { id: "p070", qty: 4 }); await p.act("cartAdd", { id: "p031", qty: 3 });
  h = cart(p).hero; assert.match(h.more, /^再挑 NT\$[\d,]+$/); assert.equal(h.need - h.have, Number(h.more.replace(/\D/g, "")));
  // 女裝每款 2 件：差一件的是哪一款，就去那一頁
  await p.act("cartAdd", { id: "w02", qty: 1, variant: kinds(p.view("wproduct", { id: "w02" }))[0] });
  h = cart(p, "women").hero; assert.deepEqual([h.more, h.moreId], ["補到 2 件", "w02"]);
  assert.deepEqual(p.errors(), []);
  p.off();
});

test("只收代購費的：卡片和商品頁都寫明「代購費」，不會被當成商品的價錢；含代買的不寫", async () => {
  const p = await inside(); await p.act("line", { line: "daigou" });
  const cards = p.view("browse").items, of = (id) => cards.find((x) => x.id === id);
  assert.ok(cards.length > 2);
  assert.equal(of("d02").price.fee, "代購費"); assert.ok(cards.some((x) => x.price.n && !x.price.fee), "已含代買的是真的價錢");
  assert.equal(p.view("dproduct", { id: "d02" }).fee, "代購費"); assert.equal(p.view("dproduct", { id: "d01" }).fee, null);
  p.off();
});

test("會員頁的「幫你算」從 60 件開始，跟網頁版一樣（start 是第幾格，不是幾件）", async () => {
  const p = await inside(), { calc } = p.view("member");
  assert.equal(calc.steps[calc.start]?.n, 60); assert.deepEqual([calc.steps[0].n, calc.steps.at(-1).n], [0, 200]);
  p.off();
});

test("送出批發的單：沒填好的先說哪裡；送出後購物車空了、訂單在第一張、回報五碼後變成核對中", async () => {
  const p = await inside();
  await p.act("tier", { id: "member" });
  await p.act("cartAdd", { id: "p031", qty: 12 });
  await p.act("cartAdd", { id: "p079", qty: 24 });
  const c = cart(p), page = p.view("checkout", { line: "jp" });
  assert.equal(c.ok, true, c.why);
  assert.equal(page.total, c.total);
  await assert.rejects(p.act("sendOrder", { line: "jp", ...WHO, phone: "12" }), (e) => /電話|手機/.test(e.message));
  assert.ok(!cart(p).empty);
  const sent = await p.act("sendOrder", { line: "jp", ...WHO, note: "週末到" });
  assert.equal(sent.route, "paid");
  const id = sent.params.id, paid = p.view("paid", { id }), first = p.view("orders", { status: "all" }).list[0];
  assert.ok(cart(p).empty);
  assert.equal(first.id, id);
  assert.equal(first.total, c.total);
  assert.ok(paid.pay);
  await assert.rejects(p.act("pay", { id, five: "12" }));
  assert.equal((await p.act("pay", { id, five: "12345" })).text, "已回報，正在核對");
  assert.notEqual(p.view("orders", { status: "all" }).list.find((o) => o.id === id).act, "去付款");
  assert.deepEqual(p.errors(), []);
  p.off();
});

test("還沒到門檻的不能結帳：寫清楚差多少", async () => {
  const p = await inside();
  await p.act("tier", { id: "none" });
  await p.act("cartAdd", { id: "p031", qty: 3 });
  assert.equal(cart(p).ok, false);
  assert.ok(cart(p).why);
  assert.ok(p.view("checkout", { line: "jp" }).blocked.length);
  await assert.rejects(p.act("sendOrder", { line: "jp", ...WHO }));
  p.off();
});

test("待付款的可以取消；補運費開好單就等他付；選寄法會記下來", async () => {
  const p = await inside();
  const wait = orderAt(p, "待付款"), fee = orderAt(p, "等你補運費"), ship = orderAt(p, "等你選寄法");
  assert.ok(wait && fee && ship);
  assert.equal((await p.act("cancelWhy", { id: wait.id })).why, null);
  await p.act("cancel", { id: wait.id });
  assert.notEqual(p.view("orders", { status: "all" }).list.find((o) => o.id === wait.id)?.label, "待付款");
  await assert.rejects(p.act("sendFee", { id: fee.id, amount: "abc" }));
  const made = await p.act("sendFee", { id: fee.id, amount: "438" });
  assert.ok(made.id, JSON.stringify(made));
  assert.equal(p.view("orders", { status: "all" }).list.find((o) => o.id === fee.id).label, "待付運費");
  assert.equal(p.view("paid", { id: made.id }).id, made.id);
  assert.equal((await p.act("sendFee", { id: fee.id, amount: "438" })).id, made.id);          // 同一張不會開兩張運費單
  assert.ok(p.view("order", { id: ship.id }).ask);
  assert.ok((await p.act("ship", { id: ship.id, how: "first" })).text);
  assert.notEqual(orderAt(p, "等你選寄法")?.id, ship.id);
  assert.deepEqual(p.errors(), []);
  p.off();
});

test("女裝同一款不同顏色尺寸分開記；代購照款式記，每人限幾個守得住", async () => {
  const p = await inside();
  for (const variant of kinds(p.view("wproduct", { id: "w03" })).slice(0, 2)) await p.act("cartAdd", { id: "w03", qty: 1, variant });
  assert.equal(goods(cart(p, "women")).length, 2);
  assert.equal(cart(p, "women").ok, true);
  const d = p.view("dproduct", { id: "d02" });
  await p.act("cartAdd", { id: "d02", qty: 1, variant: d.variants[0].id, mode: "self" });
  await assert.rejects(p.act("cartAdd", { id: "d02", qty: 1, variant: d.variants[0].id, mode: "self" }));
  assert.equal(p.view("dproduct", { id: "d02", fresh: false, picks: { [d.variants[0].id]: 5, [d.variants[1].id]: 5 } }).picks[d.variants[1].id], 1);
  assert.equal(goods(cart(p, "daigou")).length, 1);
  p.off();
});

test("會員：先看只要付多少，放進購物車後價格先用新等級的；都放過了就直接去購物車", async () => {
  const p = await inside();
  await p.act("tier", { id: "none" });
  await assert.rejects(p.act("takePlans", {}));
  const before = p.view("product", { id: "p046", qty: 1 }).price;
  assert.ok((await p.act("takePlans", { tier: "vip" })).text);
  assert.ok(p.view("product", { id: "p046", qty: 1 }).price < before);
  assert.match(p.view("product", { id: "p046", qty: 1 }).planned, /先用新等級的價格/);
  assert.deepEqual(await p.act("takePlans", { tier: "vip" }), { goCart: true });
  p.off();
});

test("許願：缺哪一題就指哪一題；送出去之後「我許的願」看得到，拿掉就沒有", async () => {
  const p = await inside();
  const page = p.view("wish", {}), bad = await p.act("wishSend", { zone: page.zone, text: "", qty: "", when: "" });
  assert.ok(bad.field && bad.why);
  const f = { zone: "daigou", from: "jp", text: "東京車站限定的吉伊卡哇", qty: "5", when: "month", link: "", pic: "", rid: "abcd1234efgh56" };
  const sent = await p.act("wishSend", f);
  assert.ok(sent.text || sent.field, JSON.stringify(sent));
  assert.ok(sent.text, JSON.stringify(sent));
  const mine = p.view("wish", {}).list.find((w) => w.text.includes("東京車站限定的吉伊卡哇"));
  assert.ok(mine);
  await p.act("wishDrop", { id: mine.id });
  assert.ok(!p.view("wish", {}).list.some((w) => w.id === mine.id));
  p.off();
});

test("關掉再打開：購物車、會員、愛心都還在；重設示範資料就全部回到剛裝好的樣子", async () => {
  const kept = {}, p = await inside({ kept });
  await p.act("cartAdd", { id: "p031", qty: 6 });
  await p.act("fav", { id: "p031" });
  p.off();
  const q = phone({ kept });
  assert.equal((await q.boot({})).login, false);
  assert.equal(goods(cart(q))[0].qty, 6);
  assert.equal(q.view("product", { id: "p031" }).fav, true);
  await q.act("demoReset");
  q.off();
  const r = phone({ kept });
  await r.boot({});
  await r.act("demoLogin", { way: "line" });
  assert.ok(cart(r).empty);
  r.off();
});

test("還沒買過的新客人：「我的」一樣看得到「看每一組」，湊單進度也寫清楚怎麼算；購物車空的那句不會把「代購」拆成兩行", async () => {
  const p = phone(); await p.boot({}); await p.act("demoLogin", { way: "google" }); await p.boot({});
  assert.match(p.view("me").all, /看每一組|還有 \d+ 組/);
  const m = p.view("pools"); assert.equal(m.mineTitle, "你的單在這幾組"); assert.equal(m.mineSub, "付款後才算進進度；還沒付款的先幫你標出來");
  assert.ok(p.view("cart").empty.text.includes("代\u2060購"), "「代購」兩個字黏在一起");
  assert.deepEqual(p.errors(), []); p.off();
});
