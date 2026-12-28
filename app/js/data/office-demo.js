// 調度台 — 後台的示範資料：一間小小的假後台，認得同一套指令，按了會真的往下走（收款 → 叫貨 → 到貨 → 寄出）
// 人名、電話、金額都是編的；廠商一律寫成湊單組代號。給的資料跟正式的 /admin/api/data 長得一樣，所以畫面不用分兩套。

import { getItem, getPool, loadCatalog } from "./catalog.js";
import { priceOf, shipFee } from "./rules.js";

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR, NEED = 20000, DOM = shipFee();
const TIER = { none: "非會員", member: "一般會員", vip: "VIP 會員" }, RULE = { none: "none", member: "gen", vip: "vip" };
const WOMEN = "韓系女裝 韓國", CLR = "跳樓大拍賣", SMALL = "少量・", NEED_S = 7500;
const FROM = (m) => (m === CLR ? { from: "分貨廠商", tip: "不用湊單，付款就調貨" } : m.startsWith(SMALL) ? { from: "少量的貨源", tip: "週一、週四上午收單，先付 20% 訂金" } : { from: "原本的貨源", tip: "" });
const pad = (n) => String(n).padStart(2, "0");
/** 毫秒 → 「2026-12-23 14:05」（台灣時間，跟正式的一樣） */
const at = (t) => { const d = new Date(t + 8 * HOUR); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
const day = (t) => at(t).slice(0, 10), md = (s) => `${+s.slice(5, 7)}/${+s.slice(8, 10)}`;
const n0 = (n) => Number(n || 0).toLocaleString("en-US");

let D = null;            // 這間假後台現在的樣子
let seq = 0;

/* ------------------------------------------------------------------ 一開始有哪些單 */

const PEOPLE = {
  an: ["小安", "none"], mi: ["米米", "vip"], kuan: ["阿寬", "member"], hai: ["海苔", "none"], k: ["老K", "none"], yu: ["柚子", "vip"], mo: ["木木", "member"], tang: ["糖糖", "none"],
  zheng: ["阿正", "vip"], nina: ["Nina", "member"], bu: ["布丁媽", "none"], fish: ["小魚", "none"], cola: ["可樂", "member"], bean: ["毛豆", "none"], ting: ["婷婷", "none"], bear: ["大熊", "member"],
};
const STORE = ["中山門市", "永和門市", "民生門市", "文心門市", "青年門市"];
const uid = (who) => `demo-${who}`;

/** 一張批發／女裝的單：什麼時候下的（幾小時前）、誰、買什麼 */
function wholesale(h, who, items, more = {}) {
  const [name, tier] = PEOPLE[who], now = D.now, plat = more.plat || "jp";
  const named = (it, v) => { const [, color, size] = /^(.*)・([^・]+)$/.exec(v) || []; return plat === "women" && size ? `${it.name}（${color}）・尺寸 ${size}` : `${it.name} ${v}`; };      // 女裝照正式的寫法
  const lines = items.map(([id, q, variant]) => {
    const it = getItem(id), small = variant === SMALL, price = priceOf(it, RULE[tier], { small });
    return { k: id, n: small ? `${it.name}（少量）` : variant ? named(it, variant) : it.name, img: it.img, q, price, m: plat === "women" ? WOMEN : it.clr ? CLR : small ? SMALL + it.name.slice(0, 24) : getPool(it.pool)?.label || "湊單組 K2" };
  });
  const i = seq++, when = now - h * HOUR;
  return { id: `${plat === "women" ? "ZW" : "ZO"}${day(when).slice(2).replace(/-/g, "")}${(0x5a3f + i * 7919).toString(36).toUpperCase().slice(-4).padStart(4, "A")}`,
    plat, uid: uid(who), lineName: name, tier, at: at(when), status: "待付款", lines, po: {}, arr: {}, sh: {}, early: "", memo: "", paid5: "", track: "", shipDue: 0,
    form: { name, phone: `0912-000-${String(101 + i)}`, ship: "7-11 賣貨便", addr: STORE[i % STORE.length], note: "", pay: "LINE Pay" }, ...more, ...(more.paid ? { status: "已付款", paidAt: at(now - more.paid * HOUR) } : {}) };
}
/** 一張代購的單 */
function proxy(h, who, id, vi, q, more = {}) {
  const [name] = PEOPLE[who], it = getItem(id), v = it.dg.variants[vi], self = it.dg.mode === "self", i = seq++, when = D.now - h * HOUR, price = self ? v.fee : v.buy;
  return { id: `ZD${day(when).slice(2).replace(/-/g, "")}${(0x7c21 + i * 6151).toString(36).toUpperCase().slice(-4).padStart(4, "A")}`, plat: "daigou", uid: uid(who), lineName: name, tier: "none", at: at(when), status: "待付款",
    mode: it.dg.mode, feeName: self ? "代購費" : "商品款", pname: it.name, cost: self ? 0 : v.buy - v.fee, lines: [{ k: id, n: `${it.name} ${v.name}`, img: it.img, q, price }], memo: "", paid5: "", track: "", fee: "",
    form: { name, phone: `0912-000-${String(101 + i)}`, ship: "7-11 賣貨便", addr: STORE[i % STORE.length], note: "", pay: "LINE Pay" }, ...more, ...(more.paid ? { status: more.status || "已付款", paidAt: at(D.now - more.paid * HOUR) } : {}) };
}

/** 示範的許願：跟正式的長得一樣（app-wish.js 給後台的那一份） */
function wishes(now) {
  const one = (id, who, h, more) => ({ id, uid: uid(who), name: PEOPLE[who][0], at: now - h * HOUR, zone: "jp", from: "", text: "", link: "", qty: 1, when: "now", pic: 0, st: "new", reply: "", rat: 0, pid: "", ...more });
  return [
    one("WQBA2222", "mi", 1.5, { text: "史努比 皇冠系列 毛絨掛件，想要照片這款的其他顏色", qty: 60, when: "week", link: "https://example.com/item/crown-charm", pic: 1, img: getItem("p029")?.img || "" }),
    one("WQBB2222", "kuan", 5, { zone: "women", text: "短版針織外套，米白、淺灰各一半", qty: 10, when: "month" }),
    one("WQBC2222", "yu", 26, { zone: "daigou", from: "kr", text: "韓國限定保溫杯 500ml 奶油白", qty: 5, when: "now", st: "look", reply: "在問韓國那邊了", rat: now - 20 * HOUR }),
    one("WQBD2222", "an", 80, { text: "三麗鷗 大耳狗 文具組", qty: 30, when: "later", st: "found", reply: "找到了，下週開放下單", rat: now - 50 * HOUR }),
  ];
}

function boot(now) {
  D = { now, orders: [], batches: [], past: {}, carts: [], friends: ["bear", "ting"].map(uid), bank: "銀行：示範銀行（代碼 000）\n帳號：000-000-000000\n戶名：示範帳戶", linepay: "收款人：示範帳戶\nLINE ID：demo", news: [{ d: md(day(now - 2 * DAY)), t: "聖誕新品上架，批發區往下滑就看得到" }, { d: md(day(now - 9 * DAY)), t: "年底出貨到 12/30，1/4 恢復" }], tiers: {} };
  seq = 0;
  D.wishes = wishes(now);
  const day0 = (n) => at(now - n * DAY);
  const batch = (id, m, ago, extra = {}) => { D.batches.push({ id, m, at: day0(ago), status: "已叫貨", ...extra }); return { at: day0(ago), bid: id }; };
  const h8 = batch("B1212-7QK", "湊單組 H8", 11), a9 = batch("B1203-2MD", "湊單組 A9", 20, { status: "已到貨", arrAt: day0(0.8) });
  const goA9 = { "湊單組 A9": a9 }, inA9 = { "湊單組 A9": { at: day0(0.8), bid: a9.bid } };
  D.orders = [
    // 要對帳
    wholesale(0.7, "an", [["p029", 12], ["p077", 12]], { status: "已回報匯款", paid5: "58213" }),
    wholesale(2.2, "kuan", [["p036", 12], ["p038", 12]], { status: "待確認", paid5: "90417" }),
    // 等付款
    wholesale(3.5, "hai", [["p047", 8], ["p050", 4]]),
    wholesale(27, "k", [["p081", 8], ["p078", 4]]),
    wholesale(1.4, "ting", [["w06", 1, "米杏・F"], ["w01", 2, "藍・M"]], { plat: "women" }),
    // 湊單中：J1 湊滿了，其他還在湊
    wholesale(30, "mi", [["p028", 18], ["p049", 12]], { paid: 28 }),
    wholesale(52, "yu", [["p047", 24], ["p035", 12]], { paid: 51 }),
    wholesale(70, "zheng", [["p049", 12], ["p048", 12]], { paid: 66 }),
    wholesale(20, "mo", [["p057", 12], ["p037", 12], ["p035", 6]], { paid: 19 }),
    wholesale(44, "nina", [["p077", 12], ["p080", 6]], { paid: 42 }),
    wholesale(9, "bean", [["p002", 6], ["p007", 6]], { paid: 8 }),
    wholesale(26, "k", [["p077", 12, SMALL]], { paid: 25 }),      // 少量：這一款自己湊一組
    // 叫貨了，等廠商
    wholesale(300, "cola", [["p032", 24], ["p061", 12]], { paid: 290, po: { "湊單組 H8": h8 } }),
    wholesale(310, "fish", [["p044", 24], ["p062", 6]], { paid: 305, po: { "湊單組 H8": h8 } }),
    // 到貨了
    wholesale(520, "bu", [["p016", 12], ["p013", 12]], { paid: 510, po: goA9, arr: inA9 }),
    wholesale(530, "zheng", [["p016", 24]], { paid: 512, po: goA9, arr: inA9 }),
    wholesale(508, "tang", [["p018", 24], ["p008", 12]], { paid: 500, po: { ...goA9 }, arr: inA9 }),
    // 女裝、跳樓大拍賣：不用湊
    wholesale(16, "nina", [["w14", 1, "藍・F"], ["w15", 1, "黑・F"]], { plat: "women", paid: 15 }),
    wholesale(33, "fish", [["p094", 12], ["p095", 12]], { paid: 32 }),
    // 寄出了
    wholesale(640, "bu", [["p086", 12], ["p089", 6]], { status: "已出貨", paidAt: day0(25), sh: { "湊單組 S4": { at: day0(1), track: "E63000000121", fee: { dom: DOM, intl: null } } }, track: "E63000000121", shipDue: DOM }),
    wholesale(700, "hai", [["w10", 1, "軍綠・F"], ["w16", 2, "卡其・F"]], { plat: "women", status: "已出貨", paidAt: day0(28), sh: { [WOMEN]: { at: day0(6), track: "E63000000087", fee: { dom: DOM, intl: 400 } } }, track: "E63000000087", shipDue: DOM + 400 }),
    // 取消
    wholesale(96, "bear", [["p060", 6]], { status: "已取消" }),
    // 代購
    proxy(5, "hai", "d03", 2, 2, { paid: 4 }),
    proxy(7, "mi", "d02", 1, 3, { paid: 6 }),
    proxy(120, "fish", "d01", 0, 1, { paid: 118, status: "已採購" }),
    proxy(60, "ting", "d04", 1, 1, { paid: 58, status: "沒搶到-待退款" }),
    proxy(340, "cola", "d04", 0, 1, { paid: 336, status: "已到貨-待收運費", fee: "國際運費 0.8 公斤算 1 公斤 NT$400＋賣貨便 38＝438" }),
  ];
  const vip = { k: "MEMBER|VIP", n: "VIP 會員（月費）", img: "", q: 1, price: 1000, mem: "vip" };
  D.orders.push({ ...wholesale(26, "bear", []), lines: [vip], status: "已付款", paidAt: day0(1), tier: "vip" });
  const last = D.orders.find((o) => o.status === "已到貨-待收運費");
  D.orders.push({ ...proxy(1.1, "cola", "d04", 0, 1), mode: "ship", feeName: "運費", pname: "運費補款", ref: last.id, lines: [{ k: "SHIPPING", n: "運費補款", img: "", q: 1, price: 438 }], status: "已回報匯款", paid5: "33706", cost: 0 });
  D.carts = [["tang", [["p021", 2], ["p049", 6]], 7.5], ["bear", [["p077", 12], ["p073", 24], ["p080", 6]], 20], ["ting", [["w09", 2]], 31]].map(([who, items, h]) => {
    const [name, tier] = PEOPLE[who], lines = items.map(([id, q]) => ({ n: getItem(id).name, q, price: priceOf(getItem(id), RULE[tier]) }));
    return { uid: uid(who), name, tier, at: now - h * HOUR, lines, qty: lines.reduce((a, l) => a + l.q, 0), total: lines.reduce((a, l) => a + l.price * l.q, 0) };
  });
  // 之前每天賣多少：只留總數，畫圖和算這個月用
  for (let i = 1; i <= 75; i++) { const w = (i * 7919) % 97, rev = Math.round((9000 + w * 210 + (i % 7 === 2 ? 14000 : 0)) / 10) * 10; D.past[day(now - i * DAY)] = { rev, profit: Math.round(rev * (0.24 + (w % 9) / 100)), n: 2 + (w % 4), pcs: Math.round(rev / 290) }; }
}

/* ------------------------------------------------------------------ 現在的樣子 → 跟正式一樣的資料 */

const cancelled = (o) => o.status === "已取消";
const paidUp = (o) => ["已付款", "已出貨"].includes(o.status);
const makers = (o) => [...new Set(o.lines.filter((l) => !l.mem).map((l) => l.m))];
const total = (o) => o.lines.reduce((n, l) => n + l.price * l.q, 0);
const costOf = (l) => (l.mem ? 0 : l.price * 0.72);
/** 已付款、還沒叫貨的，一家一堆 */
function poolsNow() {
  const P = {};
  for (const o of D.orders) if (o.plat === "jp" && o.status === "已付款") for (const m of makers(o)) {
    if (o.po[m] || o.sh[m]) continue;
    const p = P[m] = P[m] || { m, nt: 0, orders: [] };
    p.orders.push(o);
    p.nt += o.lines.filter((l) => l.m === m).reduce((n, l) => n + costOf(l) * l.q, 0);
  }
  for (const p of Object.values(P)) { p.nt = Math.round(p.nt); p.need = p.m === CLR ? 1 : p.m.startsWith(SMALL) ? NEED_S : NEED; p.pct = Math.min(100, Math.round((p.nt / p.need) * 100)); p.orders.sort((a, b) => a.paidAt.localeCompare(b.paidAt)); }
  return P;
}
/** 每一家走到哪：字跟正式的一樣 */
function steps(o, P) {
  return makers(o).map((m) => {
    const p = P[m], pct = p ? p.pct : 0;
    if (o.sh[m]) return { m, k: "sh", s: `已出貨（${md(o.sh[m].at)}）${o.sh[m].track ? `・物流單號 ${o.sh[m].track}` : ""}` };
    if (o.status === "已出貨") return { m, k: "sh", s: "已出貨" };
    if (cancelled(o)) return { m, k: "x", s: "已取消" };
    if (m === CLR && !o.arr[m] && !o.po[m]) return { m, k: o.status === "已付款" ? "pool" : "wait", s: "跳樓大拍賣限量商品，不用湊單，已安排調貨" };
    if (o.plat === "women") return { m, k: o.status === "已付款" ? "pool" : "wait", s: o.status === "已付款" ? "女裝現貨，準備出貨" : "付款後安排出貨" };
    if (o.arr[m]) return { m, k: "arr", s: `已到貨（${md(o.arr[m].at)}）` };
    if (o.po[m]) return { m, k: "po", s: `已向日本叫貨（${md(o.po[m].at)}），約 2～3 週到貨，到貨就先寄這家的商品` };
    if (o.status !== "已付款") return { m, k: "wait", s: `付款後開始湊單（這家目前 ${pct}%）` };
    return { m, k: "pool", s: pct >= 100 ? "已湊滿，準備向日本叫貨" : `湊單中 ${pct}%・還差 ${100 - pct}%・排第 ${(p?.orders.indexOf(o) ?? 0) + 1} 位（先付款先寄）` };
  });
}
const canMerge = (o) => o.plat !== "daigou" && ["待付款", "已回報匯款", "待確認", "已付款"].includes(o.status) && ![o.po, o.arr, o.sh].some((x) => Object.keys(x).length);
const diffOf = (o) => (paidUp(o) && o.paidAmt && o.paidAmt !== total(o) && o.diffDone !== total(o) ? (total(o) > o.paidAmt ? `⚠️ 已付 NT$${n0(o.paidAmt)}，還需補 NT$${n0(total(o) - o.paidAmt)}` : `⚠️ 已付 NT$${n0(o.paidAmt)}，需退 NT$${n0(o.paidAmt - total(o))}`) : "");
const SAY = { 待付款: "等客人付款", 待確認: "付款截圖對不上，要人工確認", 已付款: "已付款，等出貨", 已出貨: "已出貨", 已取消: "已取消", 已採購: "搶購成功，等商品到貨", "沒搶到-待退款": "沒搶到，要全額退款給客人", 已退款: "已全額退款", "已到貨-待收運費": "已到貨，等客人付運費" };

function view(o, P) {
  const line = (l) => ({ ...(l.img ? { id: l.k } : {}), n: l.n, q: l.q, price: l.price, sub: l.price * l.q, jan: "", img: l.img, ...(l.m ? { m: l.m } : {}), sh: !!(o.sh && o.sh[l.m]) }), sum = total(o), qty = o.lines.reduce((n, l) => n + l.q, 0);
  const base = { id: o.id, plat: o.plat, uid: o.uid, name: o.lineName, at: o.at, status: o.status, situation: (o.status === "已回報匯款" ? `客人回報後五碼 ${o.paid5}，等截圖` : SAY[o.status] || o.status) + (o.ref ? `\n　原訂單 ${o.ref}` : ""), memo: o.memo, total: sum, qty, pay: o.form.pay, paid5: o.paid5, track: o.track, form: o.form, notes: [], lines: o.lines.map(line) };
  if (o.plat === "daigou") return { ...base, tier: "", diff: "", memOnly: false, mst: [], shipDue: 0, intlPend: false, mergeWith: [], profit: o.mode === "ship" ? 0 : sum - o.cost * qty, profitMissing: false,
    dg: { mode: o.mode, feeName: o.feeName, pname: o.pname, fee: o.fee || "", packSent: !!o.packSent, closeAt: "", ref: o.ref || "", arrAt: o.arrAt || "" } };
  const same = canMerge(o) ? D.orders.filter((x) => x.uid === o.uid && x.plat === o.plat && canMerge(x)).map((x) => x.id) : [];
  return { ...base, tier: TIER[D.tiers[o.uid]?.tier || o.tier], diff: diffOf(o), memOnly: o.lines.length > 0 && o.lines.every((l) => l.mem), mst: steps(o, P), shipDue: o.shipDue, intlPend: Object.values(o.sh).some((x) => x.fee?.intl === null), mergeWith: same.length > 1 ? same : [] };
}

function snapshot() {
  const P = poolsNow(), orders = D.orders.map((o) => view(o, P)).sort((a, b) => b.at.localeCompare(a.at)), byId = new Map(D.orders.map((o) => [o.id, o])), today = day(D.now);
  const list = Object.values(P).map((p) => {
    const items = {};
    for (const o of p.orders) for (const l of o.lines) if (l.m === p.m) { const it = items[l.k] = items[l.k] || { id: l.k, n: l.n, jan: "", img: l.img, q: 0, ids: [] }; it.q += l.q; it.ids.push(o.id); }
    return { m: p.m, nt: p.nt, pct: p.pct, ready: p.nt >= p.need, need: p.need, sg: p.m.startsWith(SMALL), ...FROM(p.m), since: p.orders[0].paidAt, orders: p.orders.map((o) => ({ id: o.id, name: o.lineName, tier: TIER[o.tier], at: o.paidAt, ans: "" })), items: Object.values(items).sort((a, b) => b.q - a.q) };
  }).sort((a, b) => b.nt - a.nt);
  const ready = [], hold = [];
  for (const o of D.orders) {
    if (o.plat === "daigou" || o.status !== "已付款") continue;
    const left = makers(o).filter((m) => !o.sh[m]), arrived = left.filter((m) => o.arr[m]), waiting = left.filter((m) => !o.arr[m]);
    if (!arrived.length) continue;
    (!waiting.length || o.early === "先寄" ? ready : hold).push({ id: o.id, name: o.lineName, tier: TIER[o.tier], arrived, waiting, choice: o.early, paid: o.paidAt, items: o.lines.filter((l) => arrived.includes(l.m)).map((l) => ({ id: l.k, n: l.n, q: l.q, jan: "", img: l.img })) });
  }
  const Z = () => ({ n: 0, rev: 0, profit: 0, pcs: 0, dgN: 0, dgRev: 0, dgProfit: 0, dgMissing: 0, shipRev: 0 }), stats = { today: Z(), week: Z(), month: Z(), all: Z() }, daily = {}, top = {}, cust = {};
  for (let i = 13; i >= 0; i--) daily[day(D.now - i * DAY)] = 0;
  const wd = (new Date(D.now + 8 * HOUR).getUTCDay() + 6) % 7, week = day(D.now - wd * DAY), month = today.slice(0, 7);
  const spread = (d) => [stats.all, d.startsWith(month) && stats.month, d >= week && stats.week, d === today && stats.today].filter(Boolean);
  for (const [d, x] of Object.entries(D.past)) { for (const s of spread(d)) { s.rev += x.rev; s.profit += x.profit; s.n += x.n; s.pcs += x.pcs; } if (d in daily) daily[d] += x.rev; }
  for (const o of D.orders) {
    const v = orders.find((x) => x.id === o.id), c = cust[o.uid] = cust[o.uid] || { uid: o.uid, name: o.lineName, orders: 0, spent: 0, last: o.at, tier: D.tiers[o.uid]?.tier || o.tier };
    c.orders++; if (o.at > c.last) c.last = o.at;
    if (!["已付款", "已出貨", "已採購", "已到貨-待收運費"].includes(o.status)) continue;
    const d = (o.paidAt || o.at).slice(0, 10), dg = o.plat === "daigou", profit = dg ? v.profit : Math.round(o.lines.reduce((n, l) => n + (l.price - costOf(l)) * l.q, 0));
    c.spent += v.total;
    for (const s of spread(d)) { s.n++; s.rev += v.total; s.pcs += v.qty; s.profit += profit; if (dg) { s.dgN++; s.dgRev += v.total; s.dgProfit += profit; if (o.mode === "ship") s.shipRev += v.total; } }
    if (d in daily) daily[d] += v.total;
    if (d.startsWith(month)) for (const l of o.lines) { const t = top[l.n] = top[l.n] || { n: l.n, id: l.k, img: l.img, q: 0, amt: 0 }; t.q += l.q; t.amt += l.price * l.q; }
  }
  for (const u of D.friends) if (!cust[u]) { const [name, tier] = PEOPLE[u.slice(5)]; cust[u] = { uid: u, name, orders: 0, spent: 0, last: "", tier: D.tiers[u]?.tier || tier }; }
  const customers = Object.values(cust).map((c) => ({ ...c, until: c.tier === "none" ? "" : D.tiers[c.uid]?.until || md(day(D.now + 18 * DAY)) })).sort((a, b) => b.spent - a.spent);
  const counts = {}; for (const o of orders) counts[o.status] = (counts[o.status] || 0) + 1;
  const open = (w) => w.st === "new" || w.st === "look";
  const wishList = [...D.wishes].sort((a, b) => open(b) - open(a) || (open(a) ? b.at - a.at : (b.rat || b.at) - (a.rat || a.at)));
  return { ok: true, carts: D.carts, orders, wishes: wishList, stats, daily, counts, customers, top: Object.values(top).sort((a, b) => b.q - a.q).slice(0, 20), dgMissingList: [], dg: {},
    pools: { need: NEED, rate: 4.9, list, waiting: [], P: {}, ready, hold, batches: D.batches.map((b) => { const os = b.orders ? b.orders.map((id) => byId.get(id)).filter(Boolean) : D.orders.filter((o) => o.po?.[b.m]?.bid === b.id); return { ...b, orders: os.map((o) => o.id), n: os.length, nt: Math.round(os.reduce((n, o) => n + o.lines.filter((l) => l.m === b.m).reduce((a, l) => a + costOf(l) * l.q, 0), 0)) }; }) },
    members: { vip: { q: 14, amt: 14000, m: 3, mamt: 3000 }, member: { q: 41, amt: 4100, m: 9, mamt: 900 }, active: { vip: customers.filter((c) => c.tier === "vip").length, member: customers.filter((c) => c.tier === "member").length } },
    settings: { bank: D.bank, linepay: D.linepay, news: D.news } };
}

/* ------------------------------------------------------------------ 指令：跟正式的認同一套字 */

const find = (id) => D.orders.find((o) => o.id === String(id).toUpperCase());
const now = () => at(D.now);

function ship(o, rest) {
  if (!["已付款", "已出貨"].includes(o.status)) return `訂單 ${o.id} 目前是「${o.status}」，付款後才能出貨`;
  const left = makers(o).filter((m) => !o.sh[m]);
  if (!makers(o).length) { o.status = "已出貨"; return `好👌 ${o.id} 是會員費訂單（沒有實體商品），已標記完成`; }
  const who = /^全部(?:\s|$)/.test(rest) ? "全部" : /^已到貨(?:\s|$)/.test(rest) ? "已到貨" : left.slice().sort((a, b) => b.length - a.length).find((m) => rest === m || rest.startsWith(`${m} `));
  if (!who) return `訂單 ${o.id} 裡沒有這家廠商`;
  const group = who === "全部" ? left : who === "已到貨" ? left.filter((m) => o.arr[m]) : [who], tail = rest.slice(who.length).trim();
  if (!group.length) return `訂單 ${o.id} 的商品都已經出貨了`;
  // 會員的運費券自動抵：一般會員抵國內，VIP 國內國際都抵
  const fee = /國際\s*(\d+)/.exec(tail), track = tail.replace(/國際\s*\d+/, "").trim(), rank = D.tiers[o.uid]?.tier || o.tier, free = rank === "vip", dom = rank === "none" ? DOM : 0, intl = free ? 0 : fee ? Number(fee[1]) : null;
  group.forEach((m, i) => { o.sh[m] = { at: now(), track, ...(i ? {} : { fee: { dom, intl } }) }; });
  o.shipDue += dom + (intl || 0); o.early = "";
  const rem = makers(o).filter((m) => !o.sh[m]);
  if (!rem.length) { o.status = "已出貨"; if (track) o.track = track; }
  return `好👌 ${o.id}「${group.join("、")}」已標記出貨${track ? `（賣貨便寄件代碼 ${track}）` : ""}\n運費：國內 ${dom ? `NT$${dom}` : "用券"}・國際 ${free ? "用券" : intl === null ? "❓待填" : `NT$${n0(intl)}`}${dom + (intl || 0) ? `，目前要跟客人收 NT$${n0(dom + (intl || 0))}` : ""}${rem.length ? `\n還沒出貨：${rem.join("、")}` : "\n整張訂單都出貨了，狀態改成「已出貨」"}\n已通知客人`;
}

function run(text) {
  const t = text.trim();
  let m;
  if ((m = /^叫貨\s+(.+?)\s*完成$/.exec(t))) {
    const p = poolsNow()[m[1]];
    if (!p) return `找不到「${m[1]}」已付款、待叫貨的訂單`;
    const bid = `B${day(D.now).slice(5).replace("-", "")}-${(0x3a1 + D.batches.length * 911).toString(36).toUpperCase().padStart(3, "X")}`;
    for (const o of p.orders) o.po[p.m] = { at: now(), bid };
    D.batches.unshift({ id: bid, m: p.m, at: now(), status: "已叫貨", orders: p.orders.map((o) => o.id) });
    return `好👌 ${p.m} 已標記叫貨，批次 ${bid}，共 ${p.orders.length} 筆訂單`;
  }
  if ((m = /^到貨\s+(.+)$/.exec(t))) {
    const b = D.batches.find((x) => x.id === m[1] || (x.m === m[1] && x.status === "已叫貨"));
    if (!b) return `找不到批次「${m[1]}」`;
    if (b.status === "已到貨") return `批次 ${b.id}（${b.m}）已經標記到貨過了`;
    b.status = "已到貨"; b.arrAt = now();
    let ready = 0, asked = 0;
    for (const o of D.orders) if (o.po?.[b.m]?.bid === b.id && !cancelled(o) && !o.sh[b.m]) { o.arr[b.m] = { at: now(), bid: b.id }; if (makers(o).every((x) => o.arr[x] || o.sh[x])) ready++; else asked++; }
    return `好👌 批次 ${b.id}（${b.m}）已標記到貨\n・可以直接出貨：${ready} 筆\n・還有其他廠商沒到、已 LINE 問客人要不要先寄：${asked} 筆`;
  }
  if ((m = /^進價\s+(\S+)\s+¥([\d,]+)(?:\s*匯率([\d.]+))?(?:\s*運費(\d+))?/.exec(t))) {
    const b = D.batches.find((x) => x.id === m[1]);
    if (!b) return `找不到批次「${m[1]}」`;
    const jpy = Number(m[2].replace(/,/g, "")), rate = Number(m[3]) || 0.21, fee = Number(m[4]) || 0, nt = Math.round(jpy * rate + fee);
    b.cost = { jpy, rate, ship: fee, nt };
    return `好👌 ${b.id}（${b.m}）實際進價已記錄\n日圓 ¥${n0(jpy)} × ${rate}${fee ? ` ＋運費 $${n0(fee)}` : ""}\n＝實際成本 NT$${n0(nt)}`;
  }
  if ((m = /^湊單提醒\s+(.+)$/.exec(t))) return !(poolsNow()[m[1]]?.pct < 100) || m[1].startsWith(SMALL) ? `「${m[1]}」目前沒有可以提醒的湊單` : `好👌 已發湊單邀請給全部買家，共 ${Object.keys(PEOPLE).length} 位\n廠商：${m[1]}`;
  if ((m = /^購物車提醒\s*(\S+)$/.exec(t))) { const who = D.carts.filter((c) => m[1] === "全部" || c.uid === m[1]); for (const c of who) c.reminded = true; return who.length ? `好👌 已發購物車結帳提醒給 ${who.length} 位客人` : "目前沒有可以提醒的購物車"; }
  if (/^批次出貨/.test(t)) {
    const ok = [], bad = [];
    for (const row of t.split(/\n+/).slice(1)) {
      const x = /^(Z[OW]\w{10})\s+(.+)$/.exec(row), o = x && find(x[1]);
      if (!o) { bad.push(`${row.slice(0, 30)}：找不到訂單`); continue; }
      const sent = Object.values(o.sh), wait = makers(o).filter((k) => !o.sh[k]), code = x[2].split(/\s+/)[0];
      if (sent.some((s) => s.track === code)) { bad.push(`${o.id}：${code} 已經登記過了，沒有再登記一次`); continue; }
      if (sent.length && wait.length && !wait.some((k) => o.arr[k])) { bad.push(`${o.id}：前一批寄過了，${wait.join("、")} 還沒到貨`); continue; }
      const res = ship(o, `${Object.keys(o.arr).some((k) => !o.sh[k]) ? "已到貨" : "全部"} ${x[2]}`);
      if (/^好👌/.test(res)) ok.push(`${o.id} ✅已通知${/待填/.test(res) ? "・國際運費待填" : ""}`); else bad.push(`${o.id}：${res.split("\n")[0]}`);
    }
    return `🚚 批次出貨完成：${ok.length} 筆${bad.length ? `，${bad.length} 筆沒處理` : ""}\n${ok.map((x) => `・${x}`).join("\n")}${bad.length ? `\n\n沒處理：\n${bad.map((x) => `・${x}`).join("\n")}` : ""}`;
  }
  if ((m = /^轉帳資料\n([\s\S]+)$/.exec(t))) { D.bank = m[1]; return "好👌 轉帳資料已更新"; }
  if ((m = /^LINE Pay資料\n([\s\S]+)$/.exec(t))) { D.linepay = m[1]; return "好👌 LINE Pay 資料已更新"; }
  if ((m = /^刪除公告\s*(\d+)$/.exec(t))) { const [x] = D.news.splice(Number(m[1]) - 1, 1); return x ? `好👌 已刪除公告：${x.t}` : "找不到這則公告"; }
  if ((m = /^公告\s+(.+)$/.exec(t))) { D.news.unshift({ d: md(day(D.now)), t: m[1] }); return `好👌 已新增公告：${m[1]}`; }
  if ((m = /^合併\s+(.+)$/.exec(t))) {
    const os = m[1].split(/\s+/).map(find).filter(Boolean).sort((a, b) => a.at.localeCompare(b.at));
    if (os.length < 2 || !os.every(canMerge)) return "這些訂單不能合併";
    const [keep, ...rest] = os;
    for (const o of rest) for (const l of o.lines) { const x = keep.lines.find((y) => y.k === l.k && y.price === l.price); if (x) x.q += l.q; else keep.lines.push(l); }
    D.orders = D.orders.filter((o) => !rest.includes(o));
    return `好👌 已合併成 ${keep.id}（併入 ${rest.map((o) => o.id).join("、")}）\n已通知客人`;
  }
  if ((m = /^刪除\s*(Z\w{11})$/.exec(t))) { const o = find(m[1]); if (!o) return `找不到訂單 ${m[1]}`; D.orders = D.orders.filter((x) => x !== o); return `🗑️ 已刪除訂單 ${o.id}`; }
  if (!(m = /^(Z[OW]\w{10})\s+([\s\S]+)$/.exec(t))) return "指令沒有執行";
  const o = find(m[1]), c = m[2].trim();
  if (!o) return `找不到訂單 ${m[1]}`;
  if (c === "已付款") { o.status = "已付款"; o.paidAt = now(); o.paidAmt = total(o); return `好👌 ${o.id} 已改成「已付款」\n已通知客人`; }
  if (c === "取消") { o.status = "已取消"; return `好👌 ${o.id} 已改成「已取消」\n已通知客人`; }
  if ((m = /^已出貨 (\S+)$/.exec(c))) { o.track = m[1]; return `好👌 ${o.id} 已改成「已出貨」（物流單號 ${m[1]}）\n已通知客人`; }
  if (c === "差額已處理") { o.diffDone = total(o); return `好👌 ${o.id} 差額已標記處理`; }
  if (/^分批出貨\s/.test(c)) return ship(o, c.slice(4).trim());
  if ((m = /^國際運費\s+(\d+)$/.exec(c))) { const x = Object.values(o.sh).find((s) => s.fee?.intl === null); if (!x) return `訂單 ${o.id} 沒有待填國際運費的出貨紀錄`; x.fee.intl = Number(m[1]); o.shipDue += x.fee.intl; return `好👌 ${o.id} 國際運費 NT$${n0(m[1])}，這次出貨要跟客人收 NT$${n0(x.fee.dom + x.fee.intl)}\n已通知客人`; }
  if ((m = /^備註\s*(.*)$/.exec(c))) { o.memo = m[1].trim(); return `📝 ${o.id} 備註已更新：${o.memo || "（已清除）"}`; }
  if ((m = /^#(\d+) 改 (\d+)$/.exec(c))) {
    const l = o.lines[Number(m[1]) - 1], q = Number(m[2]);
    if (!l) return `${o.id} 裡找不到「#${m[1]}」`;
    if (paidUp(o) && !o.paidAmt) o.paidAmt = total(o);
    if (q) l.q = q; else o.lines = o.lines.filter((x) => x !== l);
    if (!o.lines.length) { D.orders = D.orders.filter((x) => x !== o); return `🗑️ ${o.id} 品項都刪完了，整張訂單已刪除`; }
    return `好👌 ${o.id}「${l.n}」改成 ${q} 個\n新合計 NT$${n0(total(o))}（已通知客人）`;
  }
  if ((m = /^加\s+(.+?)\s+(\d+)$/.exec(c))) {
    const women = o.plat === "women", z = women && /^(.+\S)\s+尺寸\s*(\S{1,12})$/.exec(m[1]), kw = z ? z[1] : m[1], hits = D.all.filter((it) => it.line === o.plat && it.name.includes(kw));
    if (!hits.length) return `目錄裡找不到「${kw}」`;
    if (hits.length > 1) return `「${kw}」對到 ${hits.length} 款，請用 JAN 碼或更完整的名稱：\n${hits.slice(0, 8).map((h) => `・${h.name}`).join("\n")}`;
    const it = hits[0], q = Number(m[2]), name = z ? `${it.name}・尺寸 ${z[2]}` : it.name, has = o.lines.find((l) => l.k === it.id && (!women || l.n === name));
    if (paidUp(o) && !o.paidAmt) o.paidAmt = total(o);
    if (has) has.q += q; else o.lines.push({ k: it.id, n: name, img: it.img, q, price: priceOf(it, RULE[o.tier]), m: women ? WOMEN : it.clr ? CLR : getPool(it.pool)?.label || "湊單組 K2" });
    return `好👌 ${o.id} 已加入「${name}」×${q}\n新合計 NT$${n0(total(o))}（已通知客人）${women && !z ? "\n這款沒有寫尺寸，記得跟客人確認" : ""}`;
  }
  return "指令沒有執行";
}

/* ------------------------------------------------------------------ 給 office.js 用的（跟 js/live/office.js 同一組名字） */

const think = (ms = 420) => new Promise((r) => setTimeout(r, globalThis.document ? ms : 0));      // 假裝在等伺服器，看得到「處理中」
export const ready = () => true;
export async function load() {
  const { items } = await loadCatalog();
  if (!D) { boot(Date.now()); D.all = items; }
  D.now = Date.now();
  return JSON.parse(JSON.stringify(snapshot()));
}
/** 重來。回傳：拿回重設之前的 */
export const reset = () => { const old = D; D = null; return () => { D = old; }; };
export async function cmd(text) { await load(); await think(); return run(text); }
export async function dg({ id, status, track, fee, memo, ref, notify }) {
  await load(); await think();
  const o = find(id), was = o?.status;
  if (!o || o.plat !== "daigou") throw Object.assign(new Error("找不到訂單"), { known: true });
  if (status) { o.status = status; if (status === "已付款" && !o.paidAt) o.paidAt = now(); if (status === "已到貨-待收運費") o.arrAt = now(); }
  if (typeof track === "string") o.track = track;
  if (typeof ref === "string" && o.mode === "ship") o.ref = ref;
  if (typeof fee === "string") o.fee = fee;
  if (typeof memo === "string") o.memo = memo;
  let sent = !!notify && !!status && status !== was;
  if (notify && o.status === "已付款" && o.mode === "self" && !o.packSent) { o.packSent = now(); sent = true; }
  return { ok: true, sent, order: o };
}
export async function tier(who, t) {
  await load(); await think();
  D.tiers[who] = { tier: t, until: t === "none" ? "" : md(day(D.now + 30 * DAY)) };
  return `已設定為 ${TIER[t]}${t === "none" ? "" : `，有效到 ${D.tiers[who].until}`}`;
}
/** 回客人的許願（示範：不會真的傳 LINE） */
export async function wish({ uid: who, id, st, reply = "", pid = "", was }) {
  await load(); await think();
  const w = D.wishes.find((x) => x.uid === who && x.id === id);
  if (!w) throw Object.assign(new Error("這個許願不在了，客人可能自己拿掉了"), { known: true, data: { stale: true } });
  if (was && was !== `${w.st}|${w.rat || 0}`) throw Object.assign(new Error("這個許願剛剛有變動，先看一下最新的再回"), { known: true, data: { stale: true } });
  Object.assign(w, { st, reply, rat: Date.now(), pid: st === "none" ? "" : pid });
  return { ok: true, sent: st !== "look", wish: { ...w } };
}
/** 示範：有客人剛下了一張單 */
export function arrive() {
  if (!D) return "";
  const pick = [["tang", [["p021", 6], ["p049", 6], ["p057", 4]]], ["fish", [["p028", 12], ["p036", 12]]], ["bean", [["p077", 12], ["p081", 6]]]][seq % 3], o = wholesale(0, pick[0], pick[1]);
  D.orders.unshift(o);
  return o.id;
}
