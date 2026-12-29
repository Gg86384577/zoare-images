// 首頁要放什麼：三區的封面放哪幾個、下面每一段放哪些商品、旁邊寫什麼。網頁（js/shop/home.js）和手機原生版（native/brain）用同一份。
// 這裡只挑商品、寫字，不碰畫面。
//
//   封面跟著店裡走：這週上了什麼就放什麼，不用有人去換（老闆 12/26：每週都會更新）。
//   店裡沒有的那一段就回空的，畫面整段不放，不留空格子。
//   挑圖：有去背照的先（商品直接放在紙上，整個看得到）；娃娃、吊飾、包這種立得住的先，貼紙、卡片這種扁的不當封面。
import { canLead, cutOf } from "./cut.js";
import { listItems, listPools, catsOf, hotItems, closingSoon, clearance } from "./catalog.js";
import { badgeOf, dgState, poolView, unitOf } from "./rules.js";
import { sizeShort, sizesText } from "./size.js";
import { sp } from "../core/format.js";
import { tidyName, onceName } from "./names.js";
import { session, listOrders, mainOrders, poolNow, leftNow } from "./session.js";

const DAY = 86400000;

/* ---------------------------------------------------------------- 挑圖 */

const STAND = ["絨毛娃娃", "吊飾・鑰匙圈", "包袋・收納", "盒玩・盲盒", "生活雜貨", "雨傘雨具"];
const FLAT = /貼紙|貼|卡片|賀卡|立牌|便條|膠帶|明信片|筆記|記事|速寫|資料夾|海報|掛畫|掛軸|毛巾|手帕|圍裙|壓克力|亞克力|登山扣|掛繩|磁鐵|徽章|胸章|透明卡|拉鍊袋/;
/** 放大好不好看：越小越好 */
const standing = (it) => (FLAT.test(it.name) ? 9 : STAND.includes(it.type) ? STAND.indexOf(it.type) : 7);
/** 認得出來的角色先：分在「其他」的放後面 */
const known = (it) => (it.cat === "其他" ? 1 : 0);
/** 去背照的寬高比；沒有去背照是 0 */
const shape = (it) => { const c = cutOf(it); return c ? c[0] / c[1] : 0; };
const between = (x, a, b) => x >= a && x <= b;
/** 去背照夠不夠大：封面會放得很大，照片太小的會糊，一樣好的話大張的先 */
const crisp = (it) => { const c = cutOf(it); return !!c && Math.max(c[0], c[1]) >= 480; };
/** 大家認得的 IP：店裡款數佔 1% 以上的那些。封面先放它們，第一眼才知道這家在賣什麼 */
function famous(all) {
  const m = new Map();
  for (const it of all) if (it.series && !MANY.test(it.series)) m.set(it.series, (m.get(it.series) || 0) + 1);
  return (it) => (m.get(it.series) || 0) >= Math.max(2, all.length / 100);
}
/** 真的有照片的（還沒有照片的商品，店裡先放字標） */
const pictured = (it) => !!it.img && !it.img.endsWith("logo-cat.png");
/** 首頁先放有照片的；有照片的不到兩個，沒照片的才補上 */
const seen = (list) => { const a = list.filter(pictured); return a.length >= 2 ? a : list; };

/** 封面放得下的寬高比 [最窄, 最寬]：太寬的（一整排、筆袋）放上去會變得很小 */
const FIT = { jp: [0.45, 1.5], women: [0.2, 0.72], daigou: [0.45, 1.9] };

/**
 * 封面的主角：最多 n 個。same(item) 一樣的只放一個（一個角色一個），這樣還不到 least 個才放第二個。
 * 去背照有 least 個以上就只用去背照：紙上直接放商品、旁邊又一張照片，看起來會亂。fit 是這個版面放得下的寬高比 [最窄, 最寬]。
 * first(item) 是真的排前面（大家認得的 IP）。真的不夠了，才用去背照太小、太寬的，最後才是去背沒過的（照片上有字、缺一塊…）
 */
function stars(list, n, { fit = FIT.jp, same = (it) => it.series || it.id, least = 3, first = () => true } = {}) {
  const pics = list.filter((it) => pictured(it) && !it.quote), rows = pics.filter(canLead), cut = rows.filter((it) => between(shape(it), ...fit)), from = cut.length >= Math.min(least, 3, n) ? cut : [...cut, ...rows.filter((it) => !shape(it))];
  const line = from.map((it, i) => [(shape(it) ? 0 : 2) + (first(it) ? 0 : 1), standing(it) + known(it) * 2 + (crisp(it) ? 0 : 0.5), i, it]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).map((x) => x[3]);
  const used = new Set(), out = [], rest = [];
  for (const it of line) { const k = same(it); if (used.has(k)) rest.push(it); else { used.add(k); out.push(it); } if (out.length >= n) return out; }
  const spare = pics.filter((it) => !from.includes(it));
  return [...out, ...rest, ...spare.filter((it) => !it.uncut), ...spare.filter((it) => it.uncut)].slice(0, Math.max(out.length, least));
}

/* ---------------------------------------------------------------- 寫字 */

const HAN = /[\u4e00-\u9fff]/;
/** 一次要買幾個，短的說法：「3 個起」「整箱 48 個」「整盒 10 個」 */
export function unitShort(item, opts) {
  const u = unitOf(item, opts);
  return item.boxed ? `${item.type === "盒玩・盲盒" ? "整盒" : "整箱"} ${u} 個` : `${u} 個起`;
}

/** 品名，整理過的（多的空格接回去、廠商的品番拿掉） */
export const plainName = (item) => tidyName(item.name, item.series);

/** 封面上的大標：「（韓國正版）」這種說明、尺寸、「｜」後面一長串的介紹拿掉（下面那一行、商品頁會寫）；後面已經有角色的名字，前面的「三麗鷗」就不用再寫 */
export function coverName(item) {
  let s = plainName(item).replace(/\s*[（(][^（()）]*(?:正版|授權|現貨|預購)[^（()）]*[）)]/g, "");
  const [head] = s.split(/\s*[｜|]\s*/);
  if ([...head].length >= 6) s = head;
  if (sizeShort(item)) s = s.replace(/(.?)\s*(?:\d+(?:\.\d+)?\s*[*×x]\s*)*\d+(?:\.\d+)?\s*cm(?:\s+(.)|$)/i, (_, a, b = "") => (b && !(HAN.test(a) && HAN.test(b)) ? `${a} ${b}` : a + b));
  s = onceName(s);
  const [first, ...rest] = s.split(" "), tail = rest.join(" ");
  return first === "三麗鷗" && item.series !== first && tail.includes(item.series) ? tail : s.trim();
}

/** 每一頁最後那隻小貓旁邊的字（首頁、逛逛） */
export const WISH_SAY = { title: ["找不到", "想要的？"], text: ["想要什麼、大概幾個，", "找到了就通知你。"], go: "許願" };

/** 女裝幾乎每一件都寫「冬季」，整排看過去都一樣：列表上不寫，直接從款式開始 */
const SEASON = /^(?:冬季|秋冬|春夏|夏季|春季|秋季)\s*(?=.{5})/;

/**
 * 列表上的短品名：是誰的寫最前面、長長的括號說明拿掉，兩行就看得出是哪一款（整個名字商品頁看得到）。
 * 「三麗鷗 毛茸茸絨毛娃娃（出門毛茸茸風） 布丁狗」→「布丁狗 毛茸茸絨毛娃娃」；括號裡寫的是角色就留著
 */
export function listName(item) {
  let s = coverName(item).replace(SEASON, "");
  const who = item.line === "jp" ? item.series : "";
  if (who && !s.startsWith(who) && s.endsWith(` ${who}`)) s = `${who} ${s.slice(0, -who.length - 1)}`;
  const short = s.replace(/\s*[（(]([^（()）]*)[）)]/g, (all, x) => (who && x.includes(who) ? all : "")).trim();
  return [...s].length > 18 && [...short].length >= 8 ? short : s;
}

/** 封面大標下面那一行：從哪裡來、多大、一次買幾個 */
export function coverSpec(item, now = Date.now()) {
  if (item.line === "women") { const c = item.colors || [], all = c.join("、"); return [c.length > 2 || [...all].length > 8 ? `${c.length} 色` : all, sizesText(item.sizes)].filter(Boolean).join("・"); }
  const b = badgeOf(item).text;
  if (item.line === "daigou") {
    const s = dgState(item, now), n = item.dg?.variants?.length || 0;
    if (s !== "open") return `${b}・${s === "soon" ? "還沒開放" : "已結單"}`;
    return item.dg.mode === "self" ? `${b}・這是代購費，商品自己在官網買` : [b, n > 1 ? `${n} 款` : "", "到貨再秤運費"].filter(Boolean).join("・");
  }
  return [b, item.stock === "pre" ? (item.shipText ? `${item.shipText}出貨` : "") : sizeShort(item), unitShort(item)].filter(Boolean).join("・");
}

/**
 * 代購的價格是什麼錢：[跟數字寫在一起的, 下面那一行]。每一張卡都要寫，才不會把代購費當成商品的價格。
 */
export const dgWhat = (item) => (item.dg?.mode === "self" ? ["代購費", "商品款自己在官網付"] : ["含代買", "國際運費到貨再秤"]);

/** 小圖下面只寫角色名：「愛心登山扣 花小兔」→「花小兔」；沒有款式就拿品名最前面的角色 */
export function faceName(item) {
  const note = [...item.name.matchAll(/[（(]([^（()）]+)[）)]/g)].flatMap((m) => m[1].split(/\s+/)), v = String(item.variant || "").split(/\s+/).filter((w) => w && !note.includes(w)).join(" ");
  if (v && [...v].length <= 9) return v;
  return item.series && item.name.startsWith(item.series) ? item.series : item.name.split(/\s+/)[0];
}

/* ---------------------------------------------------------------- 湊單、訂單 */

/** 我的訂單在哪幾個湊單組：Map(湊單組 id → "paid" 已付款、算進進度了｜"wait" 還沒付款) */
export function myPools() {
  const m = new Map();
  for (const o of listOrders({ line: "jp" })) {
    if (o.status === "已取消") continue;
    for (const g of o.groups || []) {
      if (g.state === "pool") m.set(g.pool, "paid");
      else if (g.state === "wait" && !m.has(g.pool)) m.set(g.pool, "wait");
    }
  }
  return m;
}

/**
 * 首頁的湊單進度放哪幾組：[{ id, label, pct, note, mine }]。你付了款的那幾組最前面，再來是快湊滿的。
 * 還沒有進度的不放：三個大大的 0% 只會讓人覺得沒人買（ChatGPT 12/27）。別人的要湊到一成才放；都沒有就放一組已經湊滿的。
 */
export function poolsFront(n = 3) {
  const live = session.get().pools, pct = (p) => live[p.id]?.pct ?? p.pct ?? 0, by = (a, b) => pct(b) - pct(a), mine = myPools();
  const own = [...mine.keys()].filter((id) => mine.get(id) === "paid").map((id) => poolNow(id)).filter((p) => p && pct(p) >= 1).sort(by), big = listPools().filter((p) => p.kind !== "small" && pct(p) >= 10 && !own.some((o) => o.id === p.id)).sort(by);
  const list = [...own, ...big.filter((p) => pct(p) < 100)].slice(0, n);
  return (list.length ? list : big.slice(0, 1)).map((p, i) => {
    const v = poolView(poolNow(p.id)), yes = i < own.length;
    return { id: v.id, label: v.label, pct: v.pct, mine: yes, note: v.pct >= 100 ? "湊滿了，準備向日本叫貨" : yes ? "有你付款的單" : sp(`湊滿${v.target}就叫貨`) };
  });
}

/**
 * 你的訂單現在怎樣：{ title 最要緊的那一件, text 另外還有什麼, need 要不要你動手 }。要付款的寫最前面。沒有進行中的就是 null
 */
export function orderSay() {
  const n = (f) => orders.filter(f).length, orders = mainOrders();
  const [a, ...more] = [["待付款", n((o) => o.status === "待付款")], ["到台灣了", n((o) => o.status === "已到貨")], ["正在湊單", n((o) => o.status === "已付款" && o.groups?.some((g) => g.state === "pool"))], ["已經叫貨", n((o) => o.status === "已叫貨")]].filter(([, k]) => k);
  if (!a) return null;
  return { title: `你有 ${a[1]} 張訂單${a[0]}`, text: more.length ? `另外 ${more.map(([t, k]) => `${k} 張${t}`).join("、")}` : a[0] === "待付款" ? "付款了才會開始湊單、叫貨" : "點進來看進度", need: a[0] === "待付款" };
}

/* ---------------------------------------------------------------- IP批發 */

/** 這些不是一個角色，是一整類，找角色的時候不放 */
const MANY = /^(?:三麗鷗|迪士尼|動漫(?:角色| IP)|平成懷舊|吊飾|盲盒|其他|綜合)$|雜貨|^[^\p{L}]/u;

/** 商品最多的 n 個角色，同一家的最多一半，其他的才露得出來。[{ name, list 這個角色有照片的商品 }] */
function roles(all, n) {
  const m = new Map();
  for (const it of all) {
    if (!it.series) continue;
    let s = m.get(it.series);
    if (s === undefined) m.set(it.series, (s = MANY.test(it.series) ? null : { name: it.series, cat: it.cat, count: 0, list: [] }));
    if (!s) continue;
    s.count += 1;
    if (pictured(it)) s.list.push(it);
  }
  const out = [], per = new Map();
  for (const s of [...m.values()].filter((x) => x?.list.length).sort((a, b) => b.count - a.count)) {
    const k = per.get(s.cat) || 0;
    if (k >= n / 2) continue;
    per.set(s.cat, k + 1);
    out.push(s);
    if (out.length >= n) break;
  }
  return out;
}

/** 分數最低的那一個（一樣的話，前面的） */
const least = (list, score) => list.reduce((best, it) => { const s = score(it); return !best || s < best[0] ? [s, it] : best; }, null)?.[1];

/** 找角色：[{ name, item }]，item 是拿來當圖的那一個：有去背照的、立得住的先 */
const faces = (all, n) => roles(all, n).map((s) => ({ name: s.name, item: least(s.list, (it) => { const r = shape(it); return (r ? (between(r, 0.5, 1.5) ? 0 : 10) : 20) + standing(it); }) }));

/**
 * 逛逛的分類：[{ id, name, n 幾款, item 拿來當圖的那一個 }]，照商品數排（跳樓大拍賣排最前面，「其他」排最後）。
 * 圖一樣是有去背照的、立得住的先；沒有照片的分類就沒有 item
 */
export function shelves(line) {
  const m = new Map(catsOf(line).map((c) => [c.id, { id: c.id, name: c.name, has: new Set(), item: null, s: Infinity }]));
  for (const it of listItems({ line })) for (const id of it.cats || [it.cat]) {
    const c = m.get(id);
    if (!c) continue;
    c.has.add(it.famKey ? `同款 ${it.famKey}` : it.id);      // 同款的代號有時候剛好跟別的商品的編號一樣
    if (!pictured(it)) continue;
    const r = shape(it), s = (r ? (between(r, 0.5, 1.5) ? 0 : 10) : 20) + standing(it) + (it.uncut ? 5 : 0) + (it.clr && id !== "clr" ? 30 : 0);      // 照片上有字的、跳樓大拍賣的往後排
    if (s < c.s) { c.s = s; c.item = it; }
  }
  const at = (c) => (c.id === "clr" ? -1 : c.id === "其他" ? 1 : 0);
  return [...m.values()].filter((c) => c.has.size).map(({ id, name, has, item }) => ({ id, name, n: has.size, item })).sort((a, b) => at(a) - at(b));
}

/** 新品：七天內有三款以上就叫這週，不然看三十天內的 */
function ipNews(now) {
  const all = listItems({ line: "jp", fold: true, sort: "new" }), fresh = all.filter((it) => !it.clr), within = (d) => fresh.filter((it) => now - it.added <= d * DAY);
  const seven = within(7), week = seven.length >= 3;
  return { all, fresh, week, recent: week ? seven : within(30) };
}

/** 跳樓大拍賣放哪幾個：同一款、不同角色的排在一起，看起來才是一組 */
function clearOf(n) {
  const groups = new Map(), key = (it) => it.name.replace(faceName(it), "").replace(it.series || " ", "").replace(/\s+/g, "");
  for (const it of clearance()) if (pictured(it) && leftNow(it) !== 0) { const k = key(it); groups.set(k, [...(groups.get(k) || []), it]); }
  const cut = (list) => [...list.filter((it) => shape(it)), ...list.filter((it) => !shape(it))];      // 有去背照的先，紅紙上才不會夾一張白底的
  return [...groups.values()].sort((a, b) => Math.min(b.length, n) - Math.min(a.length, n)).flatMap(cut).slice(0, n);
}

/**
 * { total 全部幾款, goods 封面, news: { n, week } 新品幾款（七天內有三款以上才叫這週）, faces 角色, closing 快結單, clear 跳樓大拍賣, hot 熱賣 }
 */
export function ipFront(now = Date.now()) {
  const { all, fresh, recent, week } = ipNews(now), first = famous(all), goods = stars(recent, 5, { first });
  return {
    total: all.length,
    goods: goods.length >= 3 ? goods : stars(fresh.slice(0, 80), 5, { first }),
    news: { n: recent.length, week },
    faces: faces(all, 8),
    closing: closingSoon(4, now),
    clear: clearOf(4),
    hot: hotItems("jp", 5),
  };
}

/* ---------------------------------------------------------------- 女裝批發 */

const LOOKS = ["褲裝", "裙裝", "針織", "大衣", "短版", "輕量", "上衣"];

/** 女裝照款式分的那一排，首頁和逛逛一樣：全部、褲裝、裙裝……。[{ name, q, list }]，有照片的兩款以上才放，最多六格 */
export const womenLooks = () => [{ name: "全部", q: "", list: listItems({ line: "women", sort: "new" }) }, ...LOOKS.map((q) => ({ name: q, q, list: listItems({ line: "women", q, sort: "new" }) })).filter((t) => t.list.filter(pictured).length >= 2).slice(0, 5)];

/** { total, quotes 私訊報價幾款, goods 封面（直的去背照）, tabs 照款式分 [{ name, q, n, items }]，第一個是全部：封面上沒有的六款 } */
export function womenFront() {
  const [{ list: all }, ...looks] = womenLooks(), priced = all.filter((it) => !it.quote), goods = stars(priced, 4, { fit: FIT.women, same: (it) => it.type, least: 4 });
  const on = new Set(goods.map((it) => it.id)), more = seen(priced.filter((it) => !on.has(it.id))), even = (list) => list.slice(0, list.length > 6 ? 6 : list.length > 2 ? list.length & ~1 : list.length);
  // 其他幾格跟點了「看全部」看到的是同一份；有標價的先，再來才是要私訊問的
  const tabs = [{ name: "全部", q: "", n: all.length, items: even(more.length >= 2 ? more : priced) }, ...looks.map(({ name, q, list }) => { const pics = list.filter(pictured); return { name, q, n: list.length, items: even([...pics.filter((it) => !it.quote), ...pics.filter((it) => it.quote)]) }; })];
  return { total: all.length, quotes: all.length - priced.length, goods, tabs };
}

/* ---------------------------------------------------------------- 各國代購 */

/** { total, open 現在能買幾款, goods 封面, closing 快收單, always 隨時可以買, soon 即將開放, closed 已結束 } */
export function daigouFront(now = Date.now()) {
  const all = listItems({ line: "daigou" }), by = { open: [], soon: [], closed: [] };
  for (const it of all) by[dgState(it, now)].push(it);
  const end = (it) => it.dg.closeAt || Infinity, closing = by.open.filter((it) => it.dg.closeAt).sort((a, b) => end(a) - end(b)), always = by.open.filter((it) => !it.dg.closeAt);
  // 封面先放「商品款已含代買」的：只收代購費的，大大的數字會被看成商品的價格
  const buy = [...always, ...closing].filter((it) => it.dg.mode !== "self"), goods = stars(buy.length ? buy : by.open.length ? by.open : by.soon, 3, { fit: FIT.daigou, same: (it) => it.id, least: 2 });
  const on = new Set(goods.map((it) => it.id));
  return { total: all.length, open: by.open.length, goods, closing: seen(closing).slice(0, 4), always: seen(always.filter((it) => !on.has(it.id))).slice(0, 6), soon: by.soon.sort((a, b) => (a.dg.openAt || Infinity) - (b.dg.openAt || Infinity)), closed: by.closed.sort((a, b) => end(b) - end(a)) };
}

/* ---------------------------------------------------------------- 每週自動去背 */

/** 照順序輪流：每個角色先各拿一個，再各拿第二個…… */
function turns(list, same) {
  const m = new Map();
  for (const it of list) m.set(same(it), [...(m.get(same(it)) || []), it]);
  const rows = [...m.values()], out = [];
  for (let i = 0; out.length < list.length; i++) for (const r of rows) if (r[i]) out.push(r[i]);
  return out;
}

/**
 * 首頁現在會用到哪些商品的圖，照先後排好，給每週自動去背的工作用（tools/week）：[{ use 用在哪裡, need 要幾張好的, one 一個角色一張, items }]
 * 照順序試，湊到 need 張就停。封面要大、要乾淨，所以多給一些讓它挑；熱賣、大拍賣是固定那幾個，好的就用、不好的首頁放原本的照片。
 */
export function weekWants(now = Date.now()) {
  const { all, fresh, recent } = ipNews(now), pool = recent.length >= 3 ? recent : fresh.slice(0, 80), role = (it) => it.series || it.id, first = famous(all);
  const good = (list) => list.filter((it) => pictured(it) && !it.quote && standing(it) < 9).map((it, i) => [(first(it) ? 0 : 20) + standing(it) + known(it) * 2, i, it]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
  const women = listItems({ line: "women", sort: "new" }).filter((it) => pictured(it) && !it.quote), dg = listItems({ line: "daigou" }).filter((it) => pictured(it) && dgState(it, now) !== "closed");
  return [
    { use: "封面", need: 7, one: true, fit: FIT.jp, items: turns(good(pool), role).slice(0, 90) },
    ...roles(all, 8).map((s) => ({ use: "角色", need: 1, name: s.name, items: good(s.list).slice(0, 8) })),
    { use: "熱賣", need: 99, items: hotItems("jp", 5).filter(pictured) },
    { use: "快結單", need: 99, items: closingSoon(4, now).filter(pictured) },
    { use: "大拍賣", need: 99, items: clearOf(8) },
    { use: "女裝", need: 99, items: women },
    { use: "代購", need: 99, items: dg },
  ].filter((x) => x.items.length);
}
