// 後台每一頁寫什麼字、哪一張單放哪裡、哪一步按下去開哪一張面板。網頁（office*.js）和 iPhone（native/brain/desk/office.js）用同一份。
// 「面板」一律寫成 [哪一種, 哪一張, …]，內容在 officeask.js；要換頁的寫成 { go: [哪一頁, 參數] }。

import { hm, md, mdhm, nt, num, rel } from "../core/format.js";
import {
  PERIODS, PLATS, STAGES, codeIn, codesOf, countStages, daysOf, dateIn, directOf, feeChoices, findOrders, has, isDirect, isFee, leftOf, lineOf, ms, orderOf, partOf, pctOf, platName, poolName, refOf, roadOf, rowsOf, salesOf, searchWords, sumOf, todoOf, warnText, wishesOf,
} from "../data/office.js";
import { planText, whereText } from "../data/wishrules.js";
import { PAY, WISH_WORD, diffSay, tierName } from "./officeask.js";

/** 照大標找到面板：給 [種類, 東西, …] */
const ask = (...x) => ({ ask: x }), to = (route, params = {}) => ({ go: [route, params] });

/* ------------------------------------------------------------------ 每一頁都有的 */

/** 最上面更新的那句：11:00 更新 */
export const freshSay = (s) => (s.err && s.data ? "沒更新到，點右上角再試" : s.at ? `${hm(s.at)} 更新` : "");
/** 總覽上那一條要寫的字；沒事＝null（不出現） */
export function stripSay(s) {
  const list = todoOf(s.data), n = list.reduce((a, x) => a + x.n, 0);
  if (s.key && !n) return null;
  return s.key ? { head: `後台有 ${n} 件要處理`, text: `${list.slice(0, 3).map((x) => `${x.n} ${x.unit}${x.word}`).join("、")}${list.length > 3 ? "…" : ""}` } : { head: "後台還沒連上", text: "連上就看得到客人的訂單" };
}
/** 有幾項這次沒讀到：每一頁大標下面都會寫 */
export const missSay = (d) => (d?.warn?.length ? warnText(d.warn) : "");
/** 還沒有資料的時候 */
export const NODATA = {
  key: { title: "連上你的後台", text: "連上就看得到客人的訂單。" }, err: "打不開後台", again: "再試一次", wait: "正在拿訂單",
  steps: ["到官方帳號的 LINE 對話，傳「後台」", "長按回覆的那一則，選「複製」", "回到這裡，按「貼上」"], tap: ["到官方帳號的 LINE 對話，傳「後台」", "點回覆裡「QBI bot」的連結，就連上了"],
  line: "去 LINE 傳「後台」", paste: "貼上", label: "長按輸入框，選「貼上」", only: "只有老闆的 LINE 拿得到這個連結，不要傳給別人。", bad: "這裡面沒有 QBI bot 的連結，回 LINE 把整則回覆複製過來", none: "先把連結貼上來",
};

/* ------------------------------------------------------------------ 首頁 */

export const HOME = { title: "後台", todo: "其他等你做的", wait: "在等別人", sold: "這個月賣了", rest: "其他" };
/** 最急的那一件，按鈕上寫的字 */
const VERB = { check: "去對帳", refund: "去退款", match: "去對單", ship: "去寄貨", po: "去叫貨", direct: "看要調哪些", buy: "去買", pack: "去傳資源包", wish: "去看許願", intl: "去填運費", diff: "去處理", mem: "去標記", cost: "去填進價" };
/** 最急的那一件：一個大數字、一句話、一顆按鈕。沒有要做的就說做完了；有資料沒讀到的時候不能說做完了 */
export function heroOf(d) {
  const x = todoOf(d)[0];
  if (x) return { n: x.n, word: `${x.unit}${x.word}`, text: x.text, sum: x.sum ? nt(x.sum) : "", btn: VERB[x.id], go: x.go, miss: false };
  return d?.warn ? { n: 0, word: "有些資料沒讀到", text: "還不知道有沒有要處理的，再更新一次看看。", sum: "", btn: "再更新一次", go: null, miss: true }
    : { n: 0, word: "都處理完了", text: "有新的單、有人付款，這裡會告訴你。", sum: "", btn: "", go: null, miss: false, stamp: "收工" };
}
/** 四個入口，下面寫現在有幾件 */
export function tilesOf(d) {
  const rows = rowsOf(d), n = (...s) => rows.filter((r) => s.includes(r.stage)).length;
  return [
    ["orders", "訂單", "receipt", rows.filter((r) => ["me", "them"].includes(STAGES[r.stage].who)).length, "筆", "還沒完成的"],
    ["pools", "叫貨", "layers", (d.pools?.list || []).length, "組", "正在湊單的"],
    ["ship", "寄貨", "truck", n("ship", "direct"), "筆", "可以寄的"],
    ["people", "客人", "users", (d.customers || []).length, "位", ""],
  ].map(([route, name, icon, count, unit, say]) => ({ route, name, icon, n: `${num(count)} ${unit}`, say }));
}
/** 一種事一列 */
export const todoRow = (x) => ({ id: x.id, n: x.n, cls: x.cls || "", say: `${x.n} ${x.unit || "筆"}`, word: x.word, text: `${x.text}${x.sum ? `・${nt(x.sum)}` : ""}`, go: x.go });
/** 這個月賣多少 */
export function peekOf(d) {
  const m = salesOf(d), t = salesOf(d, "today"), days = daysOf(d);
  return { rev: m.rev, facts: [["淨利約", m.profit], ["今天", t.rev], ["昨天", days.at(-2)?.v || 0]].map(([k, v]) => [k, nt(v)]), days };
}
/** 最下面：不用每天看的 */
export function restOf(d) {
  const wish = wishesOf(d);
  return [["wishes", "star", "客人的許願", wish.open.length ? `${num(wish.open.length)} 個還沒有結果` : "客人想要什麼、大概幾個、什麼時候訂"], ["payset", "card", "收款資料、公告", "客人付款時看到的帳號、逛逛那頁的公告"]];
}
export const OLD = [["daigou", "tag", "代購商品", "上架、改價、匯率，在代購後台做"], ["admin", "grid", "原本的後台", "同一份訂單，兩邊都能用"]];
export const TRY = { title: "假裝有客人下單", text: "看新的單進來會怎樣（示範才有）", note: "這裡的客人、金額都是編的。上線後打開，看到的就是你真的訂單。", go: "去看" };
export const trySay = (o) => `${o.name}剛下單：${nt(o.total)}`;

/* ------------------------------------------------------------------ 訂單 */

export const ORDERS = { title: "訂單", find: "客人、電話、商品、訂單編號", page: 30 };
const ONLY = { intl: "運費沒填", diff: "有差額" };
/** 上面那排標籤：卡在哪一步的各有幾張。dot＝等你做的（need 黃、warn 紅）；say＝現在只看某一種的（右邊一個叉），點了看全部 */
export function chipsOf(d, p) {
  const n = countStages(d, p.plat), all = Object.values(n).reduce((a, b) => a + b, 0), who = (s) => (s.who === "me" ? (s.cls === "is-stuck" ? "warn" : "need") : "");
  return [
    ...(p.only ? [{ id: "all", name: ONLY[p.only], n: 0, on: true, dot: "", say: `只看${ONLY[p.only]}的，點一下看全部` }] : []),
    ...[["all", "全部", all, p.stage === "all" && !p.only, ""], ...Object.entries(STAGES).filter(([id]) => n[id]).map(([id, s]) => [id, s.label, n[id], p.stage === id, who(s)])].map(([id, name, n, on, dot]) => ({ id, name, n, on, dot, say: "" })),
  ];
}
/** 換平台的時候，那個平台沒有這一步的單就看全部 */
export const stageIn = (d, p) => (p.stage !== "all" && !countStages(d, p.plat)[p.stage] ? "all" : p.stage);
export const ordersOf = (d, p) => { const rows = findOrders(d, p); return { rows, note: rows.length ? `${num(rows.length)} 筆，共 ${nt(sumOf(rows))}` : "" }; };
export const ordersNone = (q, demo) => (q ? [`找不到「${q}」`, "換客人的 LINE 名字、電話，或商品的一兩個字試試。"] : ["這裡沒有訂單", demo ? "換一個標籤看看。" : "有新的單進來就會出現。"]);

/** 訂單的一句話：批發・24 件・後五碼 58213 */
export function orderLine(o) {
  const what = o.memOnly ? "會員費" : isFee(o) ? "補運費" : `${platName(o.plat)}・${num(o.qty)} 件`;
  return [what, o.paid5 && ["已回報匯款", "待確認"].includes(o.status) ? `後五碼 ${o.paid5}` : o.status === "待付款" && o.pay === "轉帳" ? "轉帳" : "", /VIP/.test(o.tier) ? "VIP" : ""].filter(Boolean).join("・");
}
export const orderSub = (o) => `${orderLine(o)}・${rel(ms(o.at))}`;
/** 一排小圖：最多幾張；more＝還有幾張沒放 */
export function thumbsOf(lines, max = 4) { const list = lines.filter((l) => l.img || l.id), more = list.length - max; return { list: list.slice(0, more > 0 ? max - 1 : max), more: more > 0 ? more + 1 : 0 }; }

/* ------------------------------------------------------------------ 一張訂單 */

export const ORDER = {
  title: "訂單", steps: "走到哪", first: "先寄", fee: "運費", feeFor: "補哪一張的運費", mem: "會員費", lines: "買了什麼", where: "寄到哪", copied: "收件資料複製好了", book: "帳", memo: ["備註", "寫備註", "只有你看得到"], more: "其他可以做的", diff: "處理好了",
};
/** 現在的狀況，一句話 */
function sayOf(o, stage, d) {
  const when = rel(ms(o.at));
  switch (stage) {
    case "unpaid": return `${when}下單，還沒付款`;
    case "check": return o.status === "待確認" ? "付款截圖對不上，要你自己確認一次" : `客人說付了${o.paid5 ? `，後五碼 ${o.paid5}` : ""}`;
    case "refund": return "沒買到，把錢退給客人";
    case "match": return refOf(o) ? `客人付了運費，寫的 ${refOf(o)} 找不到` : "客人付了運費，沒寫是哪一張的";
    case "ship": return o.plat === "daigou" ? "運費收到了，可以寄" : "貨到齊了，可以寄";
    case "direct": return "不用湊單：跟廠商調貨，到了就寄";
    case "buy": return `客人付款了，去幫他買${o.dg?.closeAt ? `（${o.dg.closeAt.slice(5)} 截止）` : ""}`;
    case "pack": return "客人付了代購費，在等資源包";
    case "mem": return "會員費，沒有東西要寄";
    case "pool": return "在湊單，湊滿就叫貨";
    case "coming": return o.plat === "daigou" ? "買到了，等商品到貨" : "跟廠商叫貨了，等到貨";
    case "hold": return (d.pools?.hold || []).find((x) => x.id === o.id)?.choice === "等齊" ? "有一部分到了，客人說等到齊再寄" : "有一部分到了，等客人說要不要先寄";
    case "away": return "資源包傳了，等他買的包裹到";
    case "fee": return "到貨了，等客人付運費";
    case "done": return isFee(o) ? "運費收到了" : o.track ? `寄出了，${o.track}` : "寄出了";
    default: return o.status === "已退款" ? "錢退給客人了，不算進營業額" : "這張不寄，也不算進營業額";
  }
}
/** 到齊的整張寄；只到一部分的寄到了的那幾家 */
const shipAsk = (o) => (o.plat === "daigou" ? ask("dgShip", o) : ask("ship", o, (o.mst || []).some((g) => g.k === "arr") ? "已到貨" : "全部"));
/** 底下那一顆：{ label, ask 或 go }；沒有要做的就沒有 */
export function mainOf(o, stage) {
  const one = (label, x) => ({ label, ...x });
  if (o.intlPend) return one("填國際運費", ask("intl", o));
  if (stage === "check" || stage === "unpaid") return one(`收到 ${nt(o.total)} 了`, ask("paid", o));
  if (stage === "refund") return one("錢退給他了", ask("refund", o));
  if (stage === "match") return one("選是哪一張", ask("match", o));
  if (stage === "fee") return one("運費收到了，寄出", ask("dgShip", o));
  if (stage === "ship") return one("寄出", shipAsk(o));
  if (stage === "direct") return one("寄出", ask("ship", o, directOf(o)));
  if (stage === "buy") return one("買到了", ask("bought", o));
  if (stage === "pack") return one("傳資源包給客人", ask("pack", o));
  if (stage === "mem") return one("標記完成", ask("mem", o));
  if (o.plat === "daigou" && (stage === "coming" || stage === "away")) return one("到貨了，通知運費", ask("arrived", o));
  const full = stage === "pool" && (o.mst || []).find((g) => g.k === "pool" && !isDirect(g) && pctOf(g) >= 100);
  return full ? one("去叫貨", to("pool", { m: full.m })) : null;
}
/** 寄的時候沒填代碼的 */
const noCode = (o) => !isFee(o) && !o.memOnly && !o.track && !(o.mst || []).some((g) => codeIn(g.s));
/** 其他動作：不常用、或做了收不回來的 → { icon, name, text, ask } */
export function moreOf(o, stage, d) {
  const dg = o.plat === "daigou", gone = stage === "off", out = [], add = (icon, name, text, x) => out.push({ icon, name, text, ...x });
  if (stage === "done" && noCode(o)) add("truck", "補寄件代碼", "寄的時候沒填的", ask("code", o));
  if (isFee(o) && !gone && stage !== "match" && feeChoices(d, o).some((g) => g.id !== refOf(o))) add("receipt", refOf(o) ? "改成補別張的" : "選是補哪一張", "客人沒寫、寫錯的時候", ask("match", o));
  if (stage === "buy") add("x", "沒買到", "變成要退款，會通知客人", ask("nobuy", o));
  if (!dg && !gone && stage !== "done") add("plus", "加一樣商品", "打品名或 JAN 碼", ask("add", o));
  if (!dg && ["pool", "coming", "hold"].includes(stage)) add("truck", "不等了，整張先寄", "你手上本來就有貨的時候", ask("ship", o, "全部"));
  if (o.mergeWith?.length > 1) add("layers", `合併他的 ${o.mergeWith.length} 張單`, "變成一張，運費只算一次", ask("merge", o));
  if (!gone && !["done", "ship"].includes(stage)) add("trash", "取消這張單", dg ? "要自己跟客人說" : "會通知客人", ask("cancel", o));
  if (gone && !dg) add("trash", "刪掉這張單", "刪了就找不回來", ask("remove", o));
  return out;
}
/** 最上面那塊：輪到誰、誰的單、多少錢、一句話、走到第幾站 */
export function topOf(o, stage, d) {
  const kind = isFee(o) ? "補運費" : o.memOnly ? "會員" : platName(o.plat);
  return { st: STAGES[stage], kind: `${kind}${stage === "unpaid" ? "" : `・${rel(ms(o.at))}`}`, say: sayOf(o, stage, d), road: roadOf(o, stage) };
}
/** 剛剛在這一頁按的才蓋章，本來就寄出的不用 */
export const stampOf = (was, stage, o) => (was && was !== stage && stage === "done" ? (isFee(o) ? "收到了" : "寄出了") : "");
/**
 * 一組一列：湊到幾成、叫了沒、到了沒、寄了沒。pct＝還在湊的才有；done＝寄了；ask＝可以先寄這一組。
 * 分好幾組的，還沒寄的可以點開來先寄這一組；只有一組就用底下那顆，不重複放；還在湊的，貨都還沒叫，不放「先寄」
 */
export function stepsOf(o) {
  const can = o.status === "已付款" && o.mst.length > 1;
  return o.mst.map((g) => {
    const pct = pctOf(g), code = codeIn(g.s), on = dateIn(g.s) && `，${dateIn(g.s)}`, now = isDirect(g);
    const text = { wait: now ? "現貨，付款就調" : `付款後開始湊，現在 ${pct}%`, pool: now ? "現貨，付款就調" : pct >= 100 ? "湊滿了，等你叫貨" : `湊單中 ${pct}%`, po: `叫貨了${on}`, arr: `到貨了${on}`, sh: `寄出了${on}${code && `　${code}`}`, x: "取消了", defer: "這一批不等，下一批再寄" }[g.k] || g.s;
    return { m: g.m, text, pct: ["wait", "pool"].includes(g.k) && !now ? pct : null, done: g.k === "sh", ...(can && (["arr", "po"].includes(g.k) || now && g.k === "pool") ? ask("ship", o, g.m) : { ask: null }) };
  });
}
/** 買了什麼。批發、女裝還沒寄的，點一列可以改數量、拿掉 */
export function linesOf(o) {
  const can = o.plat !== "daigou" && !["已取消", "已出貨"].includes(o.status);
  return o.lines.map((l, i) => ({ l, ...lineOf(l), price: `${nt(l.price)} × ${num(l.q)}${l.sh ? "　寄了" : ""}`, sub: nt(l.sub), ...(can && !l.sh ? ask("qty", o, i) : { ask: null }) }));
}
const filled = (rows) => rows.filter((x) => x[1]);
/** 寄到哪 */
export const whereOf = (o) => { const f = o.form || {}; return filled([["收件人", f.name], ["電話", f.phone], ["取貨門市", f.addr], ["客人備註", f.note]]); };
export const whereCopy = (o) => { const f = o.form || {}; return [f.name, f.phone, f.addr].filter(Boolean).join("\n"); };
/** 帳 */
export const bookOf = (o) => filled([
  ["訂單編號", o.id], ["下單", mdhm(ms(o.at))], ["付款方式", o.form?.pay || o.pay], ["後五碼", o.paid5], ["會員", o.tier], ["要收的運費", o.shipDue ? `${nt(o.shipDue)}${o.intlPend ? "，國際還沒填" : ""}` : ""],
  ["淨利約", o.profitMissing ? "這個代購沒填原價" : typeof o.profit === "number" && !isFee(o) ? nt(o.profit) : ""],
]);
/** 補哪一張的運費：id＝找得到的那張；找不到就寫一句 */
export const feeFor = (o, d) => (orderOf(d, refOf(o)) ? { id: refOf(o), text: "" } : { id: "", text: refOf(o) ? `客人寫的是 ${refOf(o)}，找不到這張` : "客人沒有寫是哪一張" });
export const GONE = { order: ["找不到這張單", "可能刪掉了，或併到別張去了。"], pool: ["這組沒有在湊的單了", "可能已經叫好貨，回上一頁看「叫了的貨」。"], back: "回上一頁" };
export { diffSay };

/* ------------------------------------------------------------------ 叫貨 */

/** 少量的排後面：貨源不一樣，分開看比較不會叫錯 */
const last = (list) => [...list.filter((p) => !p.sg), ...list.filter((p) => p.sg)];
/** 一組一列：first 商品的照片、名字、還差多少、湊到幾成。滿的一塊黃的；不用湊的寫幾件；少量的另外寫跟誰叫（貨源不一樣） */
function poolRow(p, need, code) {
  const direct = isDirect(p), full = p.ready && !direct, pct = Math.min(100, p.pct);
  const say = direct ? "付款了，可以調貨" : full ? "湊滿了，可以叫貨" : `還差 ${nt(Math.max(0, (p.need || need) - p.nt))}`;
  return { m: p.m, name: poolName(p.m), first: p.items.find((i) => i.img || i.id), full, direct, pct, n: direct ? num(p.items.reduce((n, i) => n + i.q, 0)) : String(pct), unit: direct ? "件" : "%",
    text: `${p.sg ? "少量・" : ""}${say}・${num(p.orders.length)} 筆`, code: code ? `客人看到「${code}」` : "", tip: full && p.from ? `跟${p.from}叫${p.tip ? `，${p.tip}` : ""}` : "" };
}
/** 叫了的一批：還沒到的可以按「到貨了」，到了的填實際花多少 */
function batchRow(b, now) {
  const here = b.status === "已到貨", at = ms(b.at), days = Math.max(0, Math.round((now - at) / 86400e3)), name = poolName(b.m), btn = here ? (b.cost ? "改進價" : "填進價") : "到貨了";
  return { id: b.id, name, text: here ? `到貨了，${num(b.n)} 筆訂單` : `${md(at)} 叫的，第 ${days + 1} 天・${num(b.n)} 筆訂單`, cost: b.cost ? `實際花 ${nt(b.cost.nt)}（日圓 ${num(b.cost.jpy)}）` : `估 ${nt(b.nt)}`, btn, say: here ? `${name}這批，${btn}` : `${name}這批到貨了`, ...ask(here ? "cost" : "here", b) };
}
export function poolsOf(d, now = Date.now()) {
  const P = d.pools || {}, all = P.list || [], codes = codesOf(all), rows = (list) => list.map((p) => poolRow(p, P.need, codes.get(p.m))), done = (b) => b.status === "已到貨", batches = P.batches || [];
  const full = rows(last(all.filter((p) => p.ready && !isDirect(p)))), rest = rows(last(all.filter((p) => !p.ready).sort((a, b) => b.pct - a.pct))), direct = rows(all.filter(isDirect));
  return {
    say: !all.length ? POOLS.say : [full.length ? `${full.length} 組湊滿了` : "", rest.length ? `${rest.length} 組還在湊` : "", direct.length ? `${direct.length} 組可以直接調` : ""].filter(Boolean).join("，"),
    full, rest, direct, none: !all.length, batches: [...batches.filter((b) => !done(b)), ...batches.filter(done).sort((a, b) => !!a.cost - !!b.cost).slice(0, 12)].map((b) => batchRow(b, now)),
  };
}
export const POOLS = { title: "叫貨", say: "湊滿的先叫，還沒滿的看差多少", full: "湊滿了", rest: "還在湊", direct: "不用湊的", batches: ["叫了的貨", "到貨了按一下，會排進「寄貨」"], none: ["現在沒有在湊的", "客人付款之後，每一組湊到多少會出現在這裡。"], never: "還沒有叫過貨。" };

/** 一組湊單 */
export const poolIn = (d, m) => (d?.pools?.list || []).find((x) => x.m === m);
export function poolOf(d, p) {
  const direct = isDirect(p), need = p.need || d.pools.need, qty = p.items.reduce((n, i) => n + i.q, 0), pct = Math.min(100, p.pct);
  return {
    name: poolName(p.m), cls: direct || p.ready ? "is-need" : "", tag: direct ? "可以調貨" : p.ready ? "湊滿了" : "還在湊", wait: `${p.sg ? "少量・" : ""}${num(p.orders.length)} 筆訂單在等`, direct, pct, n: direct ? num(qty) : String(pct), unit: direct ? "件" : "%",
    facts: [["進價", nt(p.nt)], ...(direct ? [] : [["要到", nt(need)]])], from: p.from ? `跟${p.from}叫${p.tip ? `。${p.tip}` : ""}` : "", code: p.code ? `客人看到的是「湊單組 ${codesOf(d.pools.list).get(p.m)}」` : "",
    items: p.items.map((i) => ({ i, name: p.sg ? i.n.replace(/（少量）$/, "") : i.n, jan: i.jan || "", n: num(i.q) })), all: `一共 ${num(p.items.length)} 款 ${num(qty)} 件`,
    orders: p.orders.map((o) => ({ id: o.id, name: o.name, text: `${ms(o.at) ? `${md(ms(o.at))} 付款` : o.id}${o.ans && o.ans !== "未回覆" ? `・${o.ans === "順延" ? "這批先不要" : "要出貨"}` : ""}` })),
    // 湊滿了：「叫好貨了」；還沒滿：「請大家一起湊」。少量叫貨（單一款自己一組、另一個貨源）不發全體邀請
    btns: (p.ready ? [["叫好貨了", true, "ordered"]] : p.sg ? [["還沒滿，先叫", false, "ordered"]] : [["先叫", false, "ordered"], ["請大家一起湊", true, "invite"]]).map(([label, main, kind]) => ({ label, main, kind })),
  };
}
export const POOL = { items: "要叫的貨", copied: "叫貨單複製好了，貼給廠商", orders: ["誰在等", "先付款的先寄"] };

/* ------------------------------------------------------------------ 寄貨 */

const cnt = (list) => `${num(list.reduce((n, i) => n + (i.q || 0), 0))} 件`;
/** 一張要寄的：誰、寄什麼、寄到哪、按下去開哪一張面板 */
export function shipOf(d) {
  const rows = rowsOf(d), P = d.pools || {}, set = new Map((P.ready || []).map((r) => [r.id, r])), at = (stage) => rows.filter((r) => r.stage === stage).map((r) => r.o), ready = at("ship"), direct = at("direct");
  // 先付款的先寄：照伺服器排好的順序，代購的接在後面
  const order = (P.ready || []).map((r) => r.id), rank = (id) => { const i = order.indexOf(id); return i < 0 ? 1e6 : i; };
  ready.sort((a, b) => rank(a.id) - rank(b.id));
  const one = (o, items, note, word = "", now = false) => ({ o, items, text: [note, o.form?.addr].filter(Boolean).join("・"), word, direct: now });
  return {
    say: !ready.length && !direct.length ? SHIP.say : [ready.length ? `${ready.length} 筆可以寄了` : "", direct.length ? `${direct.length} 筆要調貨` : ""].filter(Boolean).join("，"),
    bulk: ready.filter((o) => set.has(o.id)).length,
    ready: ready.map((o) => { const r = set.get(o.id), items = r?.items || o.lines; return one(o, items, r?.waiting?.length ? `先寄 ${cnt(items)}` : cnt(items), "寄出"); }),
    direct: direct.map((o) => { const who = directOf(o), items = partOf(o, who); return one(o, items, who === "全部" ? cnt(items) : `先寄 ${cnt(items)}，還有 ${leftOf(o).length - 1} 家在湊或還沒到`, "調到了，寄出", true); }),
    hold: at("hold").map((o) => { const h = (P.hold || []).find((x) => x.id === o.id); return one(o, h?.items || o.lines, h?.choice === "等齊" ? "客人說等到齊再寄" : "有一部分到了，等客人說要不要先寄"); }),
  };
}
/** 按「寄出」「調到了」（direct）：照這張單現在的樣子開面板 */
export const shipNow = (o, direct) => (direct ? ask("ship", o, directOf(o)) : shipAsk(o));
export const SHIP = { title: "寄貨", say: "貨到齊的會排到這裡，先付款的先寄", ready: "可以寄了", direct: "要調貨", hold: "先等等", bulk: ["很多張一起寄：", "先把資料複製到賣貨便建單，拿到代碼再整批貼回來。", "複製資料", "貼代碼"], none: ["現在沒有要寄的", "貨到了，到「叫貨」按「到貨了」，到齊的就會排到這裡。"] };
export const bulkSay = (n) => `${n} 張的寄件資料複製好了`;

/* ------------------------------------------------------------------ 客人 */

export const PEOPLE = { title: "客人", page: 40, tabs: ["名單", "還沒結帳"], find: "客人的 LINE 名字", tier: "改會員", none: "最近沒有訂單。" };
export const peopleIn = (d, q) => (d.customers || []).filter((c) => has(c.name, searchWords(q)));
export const cartsIn = (d) => [...(d.carts || [])].sort((a, b) => b.total - a.total);
export const peopleNone = (carts, q) => (carts ? "沒有還沒結帳的購物車" : q ? `找不到「${q}」` : "還沒有客人");
export const personRow = (c) => ({ uid: c.uid, name: c.name, tier: c.tier === "none" ? "" : tierName(c.tier), vip: c.tier === "vip", text: c.orders ? `${num(c.orders)} 筆・最近 ${md(ms(c.last))}` : "還沒下過單", sum: nt(c.spent) });
export const cartRow = (c) => ({
  uid: c.uid, name: c.name, sum: nt(c.total), when: `${rel(c.at)}放的`, n: `${num(c.qty)} 件`, text: `${c.lines.slice(0, 3).map((l) => `${l.n} ×${l.q}`).join("、")}${c.lines.length > 3 ? `，還有 ${c.lines.length - 3} 樣` : ""}`, off: !!c.reminded, btn: c.reminded ? "提醒過了" : "提醒他",
});
export const remindSay = (n) => `一次提醒 ${n} 位`;
/** 一位客人：會員、買過多少、購物車、他的訂單 */
export function personOf(d, c) {
  const rows = rowsOf(d).filter((r) => r.o.uid === c.uid), cart = (d.carts || []).find((x) => x.uid === c.uid);
  return {
    kv: [["會員", `${tierName(c.tier)}${c.until && c.tier !== "none" ? `，到 ${c.until}` : ""}`], ["買過", `${num(c.orders)} 筆，付了 ${nt(c.spent)}`], ...(cart ? [["購物車", `${num(cart.qty)} 件，${nt(cart.total)}`]] : [])],
    rows: rows.slice(0, 12).map(({ o, stage }) => ({ id: o.id, name: `${STAGES[stage].label}　${nt(o.total)}`, text: `${md(ms(o.at))}・${o.id}` })),
  };
}

/* ------------------------------------------------------------------ 許願 */

export const WISHES = {
  title: "客人的許願", page: 30, sub: "客人想要、商城還沒有的商品。", tabs: ["還沒有結果", "回過的"], lost: "照片讀不到了", gone: "這張照片讀不到了（放超過半年會自己消失，或客人把許願拿掉了）", link: "客人給的參考連結，會另外開網頁",
  note: (done) => (done ? "回過的會留著，客人自己拿掉的就不見了。" : "客人在商城 app 的「許願」填的。數量和時間是他先抓的大概，不是訂單。"),
  none: (done) => (done ? ["還沒有回過的許願", "回過結果的會放在這裡。"] : ["沒有等你回的許願", "客人許願了，首頁會告訴你。"]),
};
export const wishRow = (w) => ({
  name: w.name, tag: WISH_WORD[w.st] || WISH_WORD.new, fresh: w.st === "new", sub: `${whereText(w)}・${rel(w.at)}`, text: w.text, plan: planText(w),
  said: w.reply ? `你回的：${w.reply}` : w.st === "new" ? "還沒回" : w.st === "look" ? "跟他說在找了" : "沒有另外留話", btn: w.st === "new" ? "回覆" : "改回覆",
});
/** 分頁看：還有幾個沒放出來 */
export const moreSay = (all, shown, page, unit) => (all > shown ? `再看 ${Math.min(page, all - shown)} ${unit}` : "");

/* ------------------------------------------------------------------ 營業額 */

/** 刻度最上面那條：比最高的那天大一點、對半也好念的整數（3 萬、6 萬、10 萬） */
export function niceTop(max) {
  if (!(max > 0)) return 1000;
  const p = 10 ** Math.floor(Math.log10(max)), m = max / p;
  return [1, 1.2, 2, 3, 4, 6, 8, 10].find((x) => m <= x) * p;
}
const short = (n) => (n >= 10000 ? `${+(n / 10000).toFixed(1)} 萬` : num(n));
/** 14 天的長條：h 每天多高（%）、x 底下寫的字（只寫頭、一週前、今天）、say 選到那天要念的；at＝一開始停在哪天（今天還沒賣就停在最高的那天） */
export function barsOf(days) {
  const top = niceTop(Math.max(...days.map((x) => x.v), 0)), last = days.length - 1, best = days.reduce((b, x, i) => (x.v > days[b].v ? i : b), 0);
  return {
    ticks: [1, 0.5].map((y) => [y, short(top * y)]), at: last < 0 ? 0 : days[last].v ? last : best,
    bars: days.map((x, i) => ({ h: Math.round((x.v / top) * 1000) / 10, x: i === last ? "今天" : i === 0 || i === last - 7 ? x.day : "", say: `${x.day}${i === last ? "（今天）" : ""}　${nt(x.v)}` })),
  };
}
export const SALES = {
  title: "營業額", days: "最近 14 天", table: "看每天的數字", best: "這個月賣最好", mem: "會員和代購",
  note: "淨利：填過進價的批次用實際的成本，其他用報價公式估；沒有扣收款手續費。補運費是代收代付，不算毛利率。",
};
export const periodAt = (id) => Math.max(0, PERIODS.findIndex((p) => p[0] === (id || "month")));
export function moneyOf(d, id) {
  const label = PERIODS[periodAt(id)][1], s = salesOf(d, id), mem = d.members || {}, who = (k) => `${num(mem.active?.[k] || 0)} 位，這個月收 ${nt(mem[k]?.mamt || 0)}`;
  return {
    sold: `${label}賣了`, rev: s.rev, profit: `淨利約 ${nt(s.profit)}`, nums: [[num(s.n), "筆訂單"], [num(s.pcs), "件"], [s.rate ? `${s.rate}%` : "－", "毛利率"]],
    best: (d.top || []).slice(0, 8), mem: [["VIP 會員", who("vip")], ["一般會員", who("member")], [`代購（${label}）`, `${num(s.dg.n)} 筆，${nt(s.dg.rev)}`]], miss: s.dg.missing ? `有 ${s.dg.missing} 筆代購沒填原價，沒有算進淨利。到代購後台補上就會準。` : "",
  };
}

/* ------------------------------------------------------------------ 收款資料、公告 */

export const PAYSET = { title: "收款資料", sub: "客人付款時看到的帳號，和逛逛那頁的公告", miss: ["收款資料這次沒讀到", "資料還在，沒有不見。"], news: "公告", none: "現在沒有公告。", add: "寫一則公告", first: "先填收款資料" };
export { PAY, PLATS, STAGES };
