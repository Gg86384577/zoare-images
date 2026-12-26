// 我的貨什麼時候寄出：一張訂單拆成幾批、每一批的時間照店裡的規則推，推不出來就不寫日期
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NOW, DAY, HOUR, ready } from "./helpers.mjs";
import { listItems } from "../js/data/catalog.js";
import * as S from "../js/data/session.js";
import { tripsOf, etaOf, myGoods, LEAD } from "../js/data/trips.js";
import { md } from "../js/core/format.js";
import { ORIGIN } from "../js/data/rules.js";

await ready();
const jp = listItems({ line: "jp" }).filter((i) => i.pool && !i.clr), a = jp[0], b = jp.find((i) => i.pool !== a.pool);
const w = listItems({ line: "women" }).find((i) => !i.quote), dg = listItems({ line: "daigou" })[0];
const line = (it, more) => ({ id: it.id, name: it.name, img: it.img, qty: 3, price: 100, sub: 300, pool: it.pool, ...more });
const grp = (it, state, more) => ({ pool: it.pool, label: `湊單組 ${it.pool}`, pct: 40, state, ...more });
const order = (o) => ({ id: "ZO1", line: "jp", at: NOW - 3 * DAY, status: "已付款", times: { 待付款: NOW - 3 * DAY, 已付款: NOW - 2 * DAY }, lines: [line(a)], groups: [grp(a, "pool")], ...o });
const one = (o) => { const t = tripsOf(order(o), NOW); assert.equal(t.length, 1); return t[0]; };
const days = (from, to) => `${md(from)}–${md(to)}`;

test("湊單中：寫還差多少、湊滿後多久，不寫日期", () => {
  const t = one({});
  assert.equal(t.step, "pool");
  assert.equal(t.when, "湊滿後約 2–3 週");
  assert.equal(t.why, "還差 60% 就向日本叫貨");
  assert.equal(t.from, undefined);
  assert.equal(etaOf(order({}), NOW), "");
  assert.equal(one({ groups: [grp(a, "pool", { pct: 100 })] }).step, "full");
});

test("還沒付款、核對付款中：先說付款後才開始", () => {
  const t = one({ status: "待付款", groups: [grp(a, "wait")] });
  assert.equal(t.step, "pay");
  assert.equal(t.when, "付款後才開始湊單");
  assert.equal(one({ status: "已回報匯款", groups: [grp(a, "wait")] }).step, "check");
  assert.equal(one({ status: "待付款", line: "women", lines: [line(w, { pool: undefined })], groups: [{ pool: "women", label: "女裝", state: "direct" }] }).when, "付款後才安排出貨");
});

test("已向日本叫貨：從叫貨那天算 2–3 週；過了還沒到就說晚了", () => {
  const at = NOW - 6 * DAY, t = one({ status: "已叫貨", groups: [grp(a, "po", { at })] });
  assert.equal(t.step, "way");
  assert.deepEqual([t.from, t.to], [at + LEAD.pool[0] * DAY, at + LEAD.pool[1] * DAY]);
  assert.equal(t.when, days(at + 14 * DAY, at + 21 * DAY));
  assert.match(t.why, new RegExp(`已向日本叫貨（${md(at)}），約 2–3 週到台灣`));
  assert.equal(etaOf(order({ status: "已叫貨", groups: [grp(a, "po", { at })] }), NOW), `預計 ${t.when} 寄出`);
  const late = one({ status: "已叫貨", groups: [grp(a, "po", { at: NOW - 23 * DAY })] });
  assert.equal(late.step, "late");
  assert.equal(late.when, "比預計晚");
});

test("到了一部分：到的那批等客人選寄法，其他照叫貨日算；選了就換說法", () => {
  const o = order({ status: "已到貨", times: { 已到貨: NOW - DAY }, lines: [line(a), line(b)], groups: [grp(a, "arr", { at: NOW - DAY }), grp(b, "po", { at: NOW - 5 * DAY })] });
  assert.deepEqual(tripsOf(o, NOW).map((t) => t.step), ["ask", "way"]);
  assert.deepEqual(tripsOf({ ...o, ship: "first" }, NOW).map((t) => t.step), ["here", "way"]);
  assert.deepEqual(tripsOf({ ...o, ship: "together" }, NOW).map((t) => t.step), ["keep", "way"]);
  assert.equal(etaOf(o, NOW), "", "有一批已經到了，不要用另一批的日期代表整張單");
});

test("女裝和韓國、中國現貨：從付款那天算 1–2 週", () => {
  const paid = NOW - 2 * DAY, t = one({ line: "women", status: "已付款", lines: [line(w, { pool: undefined })], groups: [{ pool: "women", label: "女裝", state: "direct" }] });
  assert.equal(t.when, days(paid + 7 * DAY, paid + 14 * DAY));
  assert.match(t.why, /^從.+寄來，約 1–2 週到台灣，到了就寄$/);
});

test("預購照廠商給的時間，不推日期；還沒給時間就說在等", () => {
  const g = (ship) => ({ groups: [{ pool: "direct-jp-pre", label: "日本預購", state: "direct", origin: "jp", ship }], lines: [line(a, { pool: undefined, grp: "direct-jp-pre" })] });
  const t = one(g("2 月中旬"));
  assert.equal(t.when, "2 月中旬以後");
  assert.equal(t.from, undefined);
  assert.match(t.why, /日本廠商 2 月中旬出貨/);
  assert.equal(one(g("廠商確認時間後")).when, "等廠商給時間");
});

test("代購：還沒買到不寫日期，買到了從那天算；到台灣要先補運費", () => {
  const base = { id: "ZD1", line: "daigou", groups: [], lines: [line(dg, { mode: "buy", pool: undefined })] };
  assert.equal(one({ ...base }).from, undefined);
  const got = NOW - DAY;
  assert.equal(one({ ...base, status: "已叫貨", times: { 已付款: NOW - 2 * DAY, 已叫貨: got } }).when, days(got + 7 * DAY, got + 14 * DAY));
  assert.equal(one({ ...base, status: "已到貨", times: { 已到貨: NOW } }).when, "補完運費就寄");
  assert.equal(one({ ...base, lines: [line(dg, { mode: "self", pool: undefined })] }).when, `${ORIGIN[dg.origin]}收到後約 1–2 週`);
});

test("寄出了寫日期；會員方案、取消的訂單沒有東西要寄", () => {
  const t = one({ status: "已出貨", times: { 已出貨: NOW - 2 * DAY }, groups: [grp(a, "sh", { at: NOW - 2 * DAY })] });
  assert.deepEqual([t.step, t.tag, t.when], ["sent", "已寄出", md(NOW - 2 * DAY)]);
  assert.deepEqual(tripsOf(order({ status: "已取消" }), NOW), []);
  assert.deepEqual(tripsOf(order({ lines: [{ id: "plan:vip", plan: "vip", qty: 1 }], groups: [] }), NOW), []);
});

test("我的貨：同一組的好幾張單合成一條；要處理的排最前面；寄出超過一週就收起來", () => {
  const list = [
    order({ id: "ZO1" }), order({ id: "ZO2", lines: [line(a, { qty: 6 })], groups: [grp(a, "pool", { pct: 55 })] }),
    order({ id: "ZO3", status: "待付款", groups: [grp(b, "wait")], lines: [line(b)] }),
    order({ id: "ZO4", status: "已叫貨", groups: [grp(b, "po", { at: NOW - 3 * DAY })], lines: [line(b)] }),
    order({ id: "ZO5", status: "已到貨", times: { 已到貨: NOW }, lines: [line(a), line(b)], groups: [grp(a, "arr", { at: NOW }), grp(b, "po", { at: NOW - 8 * DAY })] }),
    order({ id: "ZO6", status: "已出貨", times: { 已出貨: NOW - 2 * DAY }, groups: [grp(a, "sh", { at: NOW - 2 * DAY })] }),
    order({ id: "ZO7", status: "已出貨", times: { 已出貨: NOW - 9 * DAY }, groups: [grp(a, "sh", { at: NOW - 9 * DAY })] }),
  ];
  const g = myGoods(list, NOW);
  assert.equal(g.pools.length, 1);
  assert.deepEqual(g.pools[0].orders.map((o) => o.id), ["ZO1", "ZO2"]);
  assert.equal(g.pools[0].lines.reduce((n, l) => n + l.qty, 0), 9);
  assert.equal(g.pools[0].pct, 55);
  assert.deepEqual(g.unpaid.map((o) => o.id), ["ZO3"]);
  assert.deepEqual(g.ships.map((t) => `${t.order.id}:${t.step}`), ["ZO5:ask", "ZO5:way", "ZO4:way", "ZO6:sent"]);
});

test("示範資料的每一張訂單都拆得出來，每一批都有字、有商品", () => {
  S.resetSession(); S.seedSession(NOW);
  for (const o of S.listOrders()) for (const t of tripsOf(o, NOW)) {
    assert.ok(t.when && t.why && t.tag, `${o.id} ${t.step}`);
    assert.ok(t.lines.length);
    assert.doesNotMatch(t.when + t.why, /undefined|NaN|null/);
  }
  const g = myGoods(S.listOrders(), NOW);
  assert.ok(g.pools.length >= 2 && g.ships.length >= 3 && g.unpaid.length === 1);
});

test("預購的出貨日過了：從那天開始算，不再叫客人等「1 月下旬以後」", () => {
  const out = NOW - DAY - HOUR, pre = (more) => ({ groups: [{ pool: "direct-kr-pre", label: "韓國預購", state: "direct", origin: "kr", ship: "12 月中旬", shipAt: out, ...more }], lines: [line(a, { pool: undefined, grp: "direct-kr-pre" })] });
  assert.equal(one(pre()).when, days(out + 7 * DAY, out + 14 * DAY));
  assert.equal(one(pre({ shipAt: NOW + 5 * DAY })).when, "12 月中旬以後");
  assert.equal(one(pre({ shipAt: NOW - 9 * DAY })).when, days(NOW + 5 * DAY, NOW + 12 * DAY), "出貨日之後才付款的，從付款那天算");
  // 湊單組裡有預購的：已經叫貨，但廠商還沒出貨 → 照廠商的時間；出貨日過了 → 從出貨日算
  const po = (shipAt) => one({ status: "已叫貨", groups: [grp(a, "po", { at: NOW - 10 * DAY })], lines: [line(a, { ship: "12 月中旬", shipAt })] });
  assert.equal(po(NOW + 5 * DAY).when, "12 月中旬以後");
  assert.equal(po(out).when, days(out + 14 * DAY, out + 21 * DAY));
});

test("一張單有湊單的、也有韓國寄的：日本的到了，韓國的還是在路上", () => {
  const kr = { pool: "direct-kr", label: "韓國現貨", state: "direct", origin: "kr" };
  const o = order({ status: "已到貨", times: { 已付款: NOW - 5 * DAY, 已到貨: NOW }, lines: [line(a), line(b, { pool: undefined, grp: "direct-kr" })], groups: [grp(a, "arr", { at: NOW }), kr] });
  assert.deepEqual(tripsOf(o, NOW).map((t) => t.step), ["ask", "way"]);
  assert.equal(tripsOf(o, NOW)[1].when, days(NOW + 2 * DAY, NOW + 9 * DAY));
  const all = order({ status: "已到貨", times: { 已到貨: NOW }, lines: [line(b, { pool: undefined, grp: "direct-kr" })], groups: [kr] });
  assert.deepEqual(tripsOf(all, NOW).map((t) => t.step), ["here"], "整張單都到了，就準備寄");
  assert.match(one({ lines: [line(b, { pool: undefined, grp: "direct-kr" })], groups: [{ ...kr, po: NOW - 4 * DAY }] }).why, /向韓國叫貨/);
});

test("同一張單、同一句話的合成一列；組多的寫「等 N 組」；排第幾位取最前面的", () => {
  const c = jp.find((i) => i.pool !== a.pool && i.pool !== b.pool), at = NOW - 2 * DAY, two = order({ status: "已叫貨", lines: [line(a), line(b)], groups: [grp(a, "po", { at }), grp(b, "po", { at })] });
  let g = myGoods([two], NOW);
  assert.equal(g.ships.length, 1);
  assert.equal(g.ships[0].label, `湊單組 ${a.pool}、${b.pool}`);
  assert.equal(g.ships[0].lines.length, 2);
  g = myGoods([order({ status: "已叫貨", lines: [line(a), line(b), line(c)], groups: [grp(a, "po", { at }), grp(b, "po", { at }), grp(c, "po", { at })] })], NOW);
  assert.equal(g.ships[0].label, `湊單組 ${a.pool} 等 3 組`);
  assert.equal(myGoods([order({ status: "已叫貨", lines: [line(a), line(b)], groups: [grp(a, "po", { at }), grp(b, "po", { at: NOW - 6 * DAY })] })], NOW).ships.length, 2, "不同天叫貨的分開");
  g = myGoods([order({ id: "A", groups: [grp(a, "pool", { nth: 4 })] }), order({ id: "B", groups: [grp(a, "pool", { nth: 2 })] }), order({ id: "C", groups: [grp(b, "pool")] })], NOW);
  assert.deepEqual(g.pools.map((p) => [p.pool, p.nth]), [[a.pool, 2], [b.pool, Infinity]]);
  assert.equal(one({ groups: [grp(a, "pool", { defer: true })] }).tag, "下一批");
});

test("代購：官方幾月出貨照寫；買到了也要等出貨；運費付了沒，寫得清楚", async () => {
  const { dg: d } = dg, it = { ...dg, shipText: "3 月下旬", shipAt: NOW + 90 * DAY, dg: d }, buy = (o, fee) => tripsOf({ ...order({ line: "daigou", groups: [], lines: [line(dg, { mode: "buy", pool: undefined })] }), ...o }, NOW, fee)[0];
  const raw = JSON.parse(JSON.stringify((await import("./helpers.mjs")).RAW));
  const put = async (more) => { const x = raw.items.find((i) => i.id === dg.id); delete x.shipIn; Object.assign(x, more); await (await import("../js/data/catalog.js")).loadCatalog(raw, NOW); };
  await put({ shipText: it.shipText, shipAt: it.shipAt });
  assert.equal(buy({}).when, "3 月下旬以後");
  assert.match(buy({ status: "已叫貨", times: { 已付款: NOW - 3 * DAY, 已叫貨: NOW - DAY } }).why, /已經買到.+官方 3 月下旬出貨/);
  await put({ shipAt: NOW - 2 * DAY });
  assert.equal(buy({ status: "已叫貨", times: { 已付款: NOW - 9 * DAY, 已叫貨: NOW - 8 * DAY } }).when, days(NOW + 5 * DAY, NOW + 12 * DAY), "出貨日過了，從那天算");
  await ready();
  const here = { status: "已到貨", times: { 已到貨: NOW }, feeNote: "2 公斤，共 NT$838" }, fee = (status) => ({ id: "F", ref: "ZO1", status, total: 838 });
  assert.equal(buy(here).when, "等你補運費");
  assert.equal(buy(here, fee("待付款")).when, "等你付運費");
  assert.match(buy(here, fee("待付款")).why, /838/);
  assert.equal(buy(here, fee("已回報匯款")).when, "對到帳就寄");
  assert.equal(buy(here, fee("已付款")).step, "here");
});
