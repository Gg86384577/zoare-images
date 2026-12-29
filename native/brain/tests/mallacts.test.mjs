// 「我的商城」會動到東西的那些：上架、公式、客人下單、整理喊單、設定、裝潢、自己的商品。做完之後每一頁寫的都要跟著對，可以復原的真的回得去
import test from "node:test";
import assert from "node:assert/strict";
import { phone } from "./phone.mjs";
import { goods } from "../shop/face.js";
import { picture } from "../shop/card.js";

/** 一家開好的示範商城 */
const shop = async () => { const p = phone(); await p.boot({}); await p.act("demoLogin", { way: "line" }); await p.boot({}); await p.act("demoMall"); return p; };
const said = (p) => p.told.findLast((t) => t.name === "toast");
const undo = async (p) => { const t = said(p); assert.equal(t.action, "復原", t.text); await p.act("toastTap", { id: t.id }); };
const listed = (p) => p.view("mall").shop.list.rows;
const done = (p) => { assert.deepEqual(p.errors(), []); p.off(); };
const PIC = `data:image/jpeg;base64,${"A".repeat(400)}`;

test("商品庫：點一下上架、再點一下先不賣，都可以復原；一次全部上架也可以", async () => {
  const p = await shop(), rows = () => p.view("library", { zone: "zoare" }).rows, one = () => rows().find((r) => !r.on) || rows()[0];
  const x = one(), was = x.on;
  await p.act("libToggle", { id: x.id });
  assert.equal(rows().find((r) => r.id === x.id).on, !was);
  await undo(p);
  assert.equal(rows().find((r) => r.id === x.id).on, was);
  const before = rows().map((r) => r.on);
  if (before.includes(false)) { const { n } = await p.act("libAll"); assert.equal(n, before.filter((on) => !on).length); assert.ok(rows().every((r) => r.on)); await undo(p); assert.deepEqual(rows().map((r) => r.on), before); }
  done(p);
});

test("連結：在賣的說可以用，關掉的才說沒在賣；用商品的代號問，答案一樣", async () => {
  const p = await shop(), row = listed(p).find((r) => r.item === "p079"), say = (id) => p.view("link", { id });
  assert.equal(say(row.id).warn, false); assert.deepEqual([say("p079").warn, say("p079").text, say("p079").url], [false, say(row.id).text, say(row.id).url]);
  await p.act("listToggle", { id: row.id });
  for (const id of [row.id, "p079"]) { assert.ok(say(id).warn); assert.match(say(id).text, /沒在賣/); }
  assert.ok(say("L-gone").warn);
  done(p);
});

test("公式：名字和數字沒填好會說哪一格；存了就能套；刪掉就不見", async () => {
  const p = await shop(), all = () => p.view("formulas", { cost: 300 }).rows;
  assert.equal((await p.act("saveFormula", { name: "", mode: "times", value: 1.5, round: "none" })).field, "name");
  assert.equal((await p.act("saveFormula", { name: "薄利", mode: "times", value: 0, round: "none" })).field, "value");
  const n = all().length;
  assert.ok((await p.act("saveFormula", { name: "週年慶", mode: "times", value: 1.5, round: "none" })).ok);
  const mine = all().find((r) => r.name === "週年慶");
  assert.equal(all().length, n + 1);
  assert.equal((await p.act("ownPrice", { formula: mine.id, cost: 200 })).price, 300);
  await p.act("listingFormula", { listing: listed(p).find((r) => r.item === "p079").id, formula: mine.id });
  assert.equal(p.view("listing", { id: "p079" }).it.formula.name, "週年慶");
  await p.act("dropFormula", { id: mine.id });
  assert.equal(all().length, n); assert.ok(p.view("listing", { id: "p079" }).it.formula.name, "公式刪了，套它的商品還是有公式可以用");
  done(p);
});

test("上架的商品：自己訂價、選平台、下架可以復原；尺寸至少填一個數字", async () => {
  const p = await shop(), id = listed(p).find((r) => r.item === "p079").id, it = () => p.view("listing", { id }).it, was = it().price;
  await p.act("listPrice", { id, price: 987 });
  assert.equal(it().price, 987); assert.ok(it().byOwn);
  await p.act("listPrice", { id });
  assert.equal(it().price, was); assert.ok(!it().byOwn);
  const shopee = () => it().plats.find((x) => x.id === "shopee").on, on = shopee();
  await p.act("listPlat", { id, plat: "shopee" }); assert.equal(shopee(), !on);
  await p.act("listDrop", { id }); assert.equal(p.view("listing", { id }).it, null);
  await undo(p); assert.equal(it().price, was);
  assert.equal((await p.act("measureSave", { id: "p031", dims: {} })).ok, false);
  assert.ok((await p.act("measureSave", { id: "p031", dims: { w: "9", h: "12" } })).ok);
  assert.deepEqual(p.view("measure", { id: "p031" }).it.dims, { w: "9", d: "", h: "12" });
  done(p);
});

test("客人從店面下單：缺什麼就指哪一格；送出去之後「整理喊單」看得到；不夠的不能多買", async () => {
  const p = await shop(), it = p.view("storeItem", { id: "own-demo-1" }).it, id = it.goods.id, who = { name: "小晴", contact: "@qing", how: it.ways[0].id };
  assert.equal((await p.act("storeOrder", { id, ...who, name: " " })).field, "name");
  assert.equal((await p.act("storeOrder", { id, ...who, contact: "" })).field, "contact");
  assert.equal((await p.act("storeOrder", { id, ...who, how: "" })).field, "how");
  const pick = it.kinds.map((k) => k.options[0]).join("・"), n = p.view("plusone").sum.pieces, r = await p.act("storeOrder", { id, qty: 1, pick, ...who });
  assert.ok(r.order, r.text); assert.equal(r.order.sum, r.order.total + r.order.fee);
  assert.equal(p.view("plusone").sum.pieces, n + 1); assert.ok(p.view("plusone").buyers.some((b) => b.who === "小晴"));
  const more = await p.act("storeOrder", { id, qty: 99, pick, ...who }); assert.equal(more.order, null); assert.match(more.text, /剩|賣完/);
  done(p);
});

test("整理喊單：貼上、記下、看不懂的留著；拿掉、結束、清掉都可以復原", async () => {
  const p = await shop(), see = () => p.view("plusone"), start = see().sum.pieces;
  assert.equal((await p.act("plusRead", { text: "   " })).n, 0); assert.equal(see().draft, null);
  assert.ok((await p.act("plusRead", { text: (await p.act("plusSample")).text })).n > 3);
  const lost = () => see().draft?.rows.filter((r) => r.state === "unknown").length || 0, bad = lost(), good = see().draft.rows.filter((r) => r.state === "ok").length;
  assert.ok(bad && good); assert.match((await p.act("plusKeep")).text, /記下 \d+ 筆/);
  assert.equal(see().draft.rows.length, bad);
  await p.act("plusFix", { row: "0", listing: see().picks[0].id }); assert.equal(lost(), bad - 1);
  await p.act("plusSkip", { row: "1" }); assert.equal(lost(), bad - 2); assert.equal(see().draft.rows.length, 1); await p.act("plusKeep"); assert.equal(see().draft, null);
  const n = see().sum.pieces; assert.ok(n > start);
  const row = see().buyers.flatMap((b) => b.lines)[0]; await p.act("plusDrop", { id: row.id }); assert.ok(see().sum.pieces < n); await undo(p); assert.equal(see().sum.pieces, n);
  await p.act("plusClear"); assert.ok((see().sum?.pieces || 0) < n); await undo(p); assert.equal(see().sum.pieces, n);
  await p.act("plusFinish"); assert.ok(see().closed); await undo(p); assert.equal(see().sum.pieces, n);
  assert.ok(p.view("cart", { line: "jp" }).empty); assert.match((await p.act("plusFill")).text, /購物車/); assert.ok(!p.view("cart", { line: "jp" }).empty);
  done(p);
});

test("商城設定：店名不能空、改了就存；清掉重來回到還沒開店", async () => {
  const p = await shop(), see = () => p.view("mallset");
  assert.deepEqual(await p.act("setOpen", { on: false }).then((r) => [r.on, see().open]), [false, false]);
  assert.ok(!(await p.act("storeText", { key: "name", text: "  " })).ok); assert.equal(see().name, "小美選物");
  assert.ok((await p.act("storeText", { key: "name", text: "小安選物店" })).ok); assert.equal(see().name, "小安選物店");
  assert.equal((await p.act("storeText", { key: "open", text: "x" })).ok, false);
  await p.act("roundEnd", { text: "週六 22:00" }); assert.equal(see().deadline, "週六 22:00");
  const way = see().pickups[0]; await p.act("pickup", { id: way.id, fee: 45 }); assert.equal(see().pickups[0].fee, 45); await p.act("pickup", { id: way.id, on: !way.on }); assert.equal(see().pickups[0].on, !way.on);
  assert.equal((await p.act("moveOut")).ok, false);
  assert.ok((await p.act("mallReset")).ok); assert.equal(see().has, false); assert.equal(p.view("decorate").has, false); assert.equal(p.view("mall").shop, null);
  done(p);
});

test("裝潢：整套換掉可以復原、寫的字留著；店名空的不存；照片存得進去才換，拿掉可以復原；順序和開關", async () => {
  const p = await shop(), tab = (t) => p.view("decorate", { tab: t })[t], face = () => p.view("decoFace").face;
  const was = tab("style").at, notice = tab("text").notice;
  await p.act("lookPreset", { id: "fair" }); assert.equal(tab("style").at, "market"); assert.equal(tab("text").notice, notice); assert.equal(face().id, "market");
  await undo(p); assert.equal(tab("style").at, was);
  await p.act("lookSet", { key: "style", value: "沒有這種" }); assert.equal(tab("style").at, was, "不認得的不存");
  await p.act("lookSet", { key: "sections", value: "x" }); assert.equal(tab("text").parts.length, 7);
  for (const [key, value, now] of [["color", "sky", () => tab("color").at], ["sign", "kai", () => tab("front").sign], ["shape", "flower", () => tab("front").shape], ["pattern", "wave", () => tab("front").pattern], ["layout", "list", () => tab("goods").layout], ["word", "want", () => tab("goods").word], ["logoMode", "photo", () => tab("front").logo.mode]]) { await p.act("lookSet", { key, value }); assert.equal(now(), value, key); }
  await p.act("lookSet", { key: "mono", value: "安安安" }); assert.equal(tab("front").mono, "安安");
  assert.equal((await p.act("lookStore", { key: "name", text: "  " })).ok, false); assert.equal(tab("front").name, "小美選物");
  await p.act("lookStore", { key: "name", text: "小安 " }); assert.equal(tab("front").name, "小安"); assert.equal(face().name, "小安");
  assert.equal((await p.act("lookPic", { key: "logo", url: "不是照片" })).ok, false); assert.equal(tab("front").logo.pic, null);
  assert.ok((await p.act("lookPic", { key: "cover", url: PIC })).ok); assert.equal(tab("front").cover.mode, "photo"); assert.ok(face().cover.photo);
  await p.act("lookPicOff", { key: "cover" }); assert.equal(tab("front").cover.pic, null); await undo(p); assert.ok(tab("front").cover.pic);
  const names = () => tab("text").parts.map((x) => x.id), before = names();
  await p.act("lookMove", { id: before[1], dir: -1 }); assert.deepEqual(names().slice(0, 2), [before[1], before[0]]); await p.act("lookMove", { id: before[1], dir: -1 }); assert.equal(names()[0], before[1]);
  await p.act("lookPart", { id: "how", on: false }); assert.ok(!face().parts.some((x) => x.id === "how")); await p.act("lookPart", { id: "all", on: false }); assert.ok(face().parts.some((x) => x.id === "all"), "全部商品一定在");
  await p.act("lookPicks", { ids: ["own-demo-1", "own-demo-2"] }); assert.deepEqual(tab("goods").picks.map((x) => x.item), ["own-demo-1", "own-demo-2"]);
  await p.act("lookReset"); assert.equal(tab("style").at, "mini"); assert.deepEqual(tab("goods").picks.map((x) => x.item), ["own-demo-1", "own-demo-2"]);
  done(p);
});

test("自己的商品：沒填好說哪一格；存好就上架；打了沒按加上的也收進來；照片、改、刪掉復原", async () => {
  const p = await shop(), form = (id = "") => p.view("ownForm", { id }).it, d = form().draft;
  assert.equal(form().draft.id, d.id, "還沒存之前代號不會變");
  assert.deepEqual(await p.act("ownSave", { ...d, isNew: true }).then((r) => [r.ok, r.field]), [false, "name"]);
  assert.deepEqual(await p.act("ownSave", { ...d, isNew: true, name: "手縫小包" }).then((r) => [r.ok, r.field]), [false, "price"]);
  const n = listed(p).length, r = await p.act("ownSave", { ...d, isNew: true, name: "手縫小包", price: "350", cost: "120", stock: 3, colors: ["奶茶"], colorsTyped: "雪白、奶茶", dims: { w: "10", d: "", h: "8" }, pic: PIC });
  assert.ok(r.ok, r.text); assert.match(said(p).text, /手縫小包.*上架了/); assert.equal(listed(p).length, n + 1);
  const it = form(d.id); assert.deepEqual([it.isNew, it.draft.colors, it.draft.stock, it.draft.dims.w, it.draft.price], [false, ["奶茶", "雪白"], 3, "10", "350"]); assert.ok(it.pic);
  assert.notEqual(form().draft.id, d.id, "下一個新商品換一個代號");
  assert.equal(p.view("ownSay", it.draft).gain.n, 230); assert.ok(p.view("ownSay", { ...it.draft, desc: "成本價給你" }).warn);
  assert.ok((await p.act("ownSave", { ...it.draft, stock: null, price: "399" })).ok); assert.ok(form(d.id).pic, "照片沒動就留著"); assert.equal(form(d.id).draft.stock, null);
  assert.ok((await p.act("ownSave", { ...form(d.id).draft, pic: "" })).ok); assert.equal(form(d.id).pic, null);
  await p.act("ownDrop", { id: d.id }); assert.equal(form(d.id), null); assert.equal(listed(p).length, n);
  assert.equal((await p.act("ownSave", { ...it.draft })).ok, false, "已經刪掉的不能再存");
  await undo(p); assert.equal(form(d.id).draft.name, "手縫小包"); assert.equal(listed(p).length, n + 1);
  done(p);
});

test("店裡的商品照：讀不到、一張都沒有，都換成畫的小卡。VIP 自己的店，客人看不到我們的標誌", async () => {
  const p = await shop(), shots = [], dig = (x) => { if (Array.isArray(x)) x.forEach(dig); else if (x && typeof x === "object") { if ("src" in x && "cut" in x) shots.push(x); Object.values(x).forEach(dig); } };
  dig(p.view("storefront").face); dig(p.view("storeItem", { id: "own-demo-1" })); dig(p.view("storeItem", { id: "p035" })); assert.ok(shots.length > 10);
  for (const s of shots) { assert.ok(!s.src.includes("logo-cat"), s.src); assert.match(s.spare, /^pic:tile\|/); assert.match(p.view("picture", { ref: s.spare }).src, /^art:\{/); }
  // 沒有照片的（商品檔裡有幾十款）：伺服器給空的，或給我們的標誌，都一樣
  for (const img of ["", "media/logo-cat.png"]) {
    const { shot } = goods({ item: { id: `none-${img.length}`, name: "還沒有照片的", line: "jp", type: "絨毛娃娃", origin: "jp", stock: "now", img }, listing: { id: "L1" }, price: 100, room: { left: null } }, { look: { word: "plus" } });
    assert.match(shot.src, /^pic:tile\|/); assert.match(picture({ ref: shot.src }).src, /^art:\{/); assert.ok(!JSON.stringify(shot).includes("logo-cat"));
  }
  done(p);
});
