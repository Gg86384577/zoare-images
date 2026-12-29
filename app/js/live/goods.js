// ZOARÉ app — 把商城現在的商品清單，換成 app 用的樣子（純函式，不碰畫面、不連網路）
//
// 伺服器給的（跟現在的商城同一份，已經拿掉進價、廠商名、品番）：
//   /shop/catalog         批發全部商品      /shop/hot    熱賣排行      /shop/clr    跳樓大拍賣還剩幾個
//   /shop/pools           各組湊單進度      /shop/specs  尺寸、材質
//   /women/app.json       女裝              /daigou/api/products  代購
//   /media/week/list.json      每週自動去背的照片（沒有這一份，就放原本的照片）
// 換好的樣子跟 app/data/catalog.json（示範資料）一樣，畫面不用知道資料從哪裡來。

import { putCuts } from "../data/cut.js";
import { tidyName } from "../data/names.js";
import { poolLabels } from "../data/rules.js";
const DAY = 86400000;

/**
 * 一次找很多詞。lists：[[名字, [詞, 詞…]], …]，前面的優先。回傳 find(t) → t 裡面有的那一個名字，都沒有是 undefined。
 * 兩萬多款、每款要比幾十個詞：一個一個比，手機 app（規則跑得比瀏覽器慢很多）一打開要多等一兩秒。這裡先看「是不是某個詞的第一個字」，不是就跳過去，快四五倍。
 */
export function finder(lists) {
  const rank = new Map(), all = lists.flatMap(([, words], i) => words.map((w) => { if (!rank.has(w)) rank.set(w, i); return w; }));
  const heads = [...new Set(all.map((w) => w[0]))].join(""), re = new RegExp(`(?=[${heads}])(?:${all.join("|")})`, "g");
  return (t) => {
    let best = lists.length;
    re.lastIndex = 0;
    for (let m; best && (m = re.exec(t)); re.lastIndex = m.index + 1) { const r = rank.get(m[0]); if (r < best) best = r; }
    return lists[best]?.[0];
  };
}

/* ---------- 時間 ---------- */

const times = new Map();                      // 看過的日期：兩萬多款只有幾百種，記著就不用再算
/** 「2026-12-15」「2026-12-31 18:00」（台灣時間）→ 毫秒；沒寫幾點就是那天的 end（預設 00:00） */
export function twTime(text, end = "00:00") {
  if (!text) return 0;
  const key = end + text;
  let at = times.get(key);
  if (at === undefined) { if (times.size > 5000) times.clear(); times.set(key, (at = readTime(text, end))); }
  return at;
}
function readTime(text, end) {
  const m = /(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]+(\d{1,2}):(\d{2}))?/.exec(String(text || ""));
  if (!m) return 0;
  const [h, mi] = m[4] ? [m[4], m[5]] : end.split(":");
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +h - 8, +mi) || 0;
}
const twNow = (now) => { const d = new Date(now + 8 * 3600000); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 }; };

/**
 * 商城的到貨字樣 → 預購的出貨時間。
 * 「預計 1月下旬到貨」→ { text: "1 月下旬", at }；「預計 1/18 發售」→ { text: "1/18", at }；「下一批 3月到貨」→ { text: "3 月", at }；「現貨」、看不出來 → null
 * at 是那段時間的最後一天（排「最快出貨」、算多久用）
 */
export function shipOf(sh, now = Date.now()) {
  const t = String(sh || "");
  if (!/^(?:預計|下一批)/.test(t)) return null;
  const { y, m } = twNow(now), at = (mo, day) => Date.UTC(mo < m - 1 ? y + 1 : y, mo - 1, day, 4);      // 月份比現在早兩個月以上，就是明年的
  const last = (mo) => new Date(Date.UTC(2027, mo, 0)).getUTCDate();
  let x = /(\d{1,2})\/(\d{1,2})/.exec(t);
  if (x) return { text: `${+x[1]}/${+x[2]}`, at: at(+x[1], +x[2]) };
  x = /(\d{1,2})[～~〜–-](\d{1,2})月/.exec(t);
  if (x) return { text: `${+x[1]}–${+x[2]} 月`, at: at(+x[2], last(+x[2])) };
  x = /(\d{1,2})月(上旬|中旬|下旬)?/.exec(t);
  if (x) return { text: `${+x[1]} 月${x[2] || ""}`, at: at(+x[1], x[2] === "上旬" ? 10 : x[2] === "中旬" ? 20 : last(+x[1])) };
  return null;
}

/**
 * 代購商品的出貨時間，官方寫在一段話裡：「預購，預計 2027 年 3 月下旬發售，國際運費…」→ { text: "3 月下旬", at }。
 * 有寫「幾年幾月」才算（「12/18 官方線上開賣」是開賣日，不是出貨時間）。離現在十一個月以上的連年份一起寫，才不會看錯年。
 */
export function dgShipOf(text, now = Date.now()) {
  const x = /(20\d\d)\s*年\s*(\d{1,2})\s*月\s*(上旬|中旬|下旬|底|初)?/.exec(String(text || ""));
  if (!x || +x[2] < 1 || +x[2] > 12) return null;
  const y = +x[1], m = +x[2], part = { 底: "下旬", 初: "上旬" }[x[3]] || x[3] || "", last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const at = Date.UTC(y, m - 1, part === "上旬" ? 10 : part === "中旬" ? 20 : last, 4);
  return { text: `${at - now > 330 * DAY ? `${y} 年 ` : ""}${m} 月${part}`, at };
}

/* ---------- 角色、類型 ---------- */

// 三麗鷗有好幾千款，要分到角色才好找（前面的優先；日文、簡寫也認）
const SANRIO = [["美樂蒂", ["美樂蒂", "マイメロ"]], ["酷洛米", ["酷洛米", "クロミ"]], ["大耳狗", ["大耳狗", "喜拿", "シナモ"]], ["布丁狗", ["布丁狗", "ポムポムプリン"]], ["帕恰狗", ["帕恰狗", "ポチャッコ"]],
  ["人魚漢頓", ["漢頓", "ハンギョドン"]], ["酷企鵝", ["酷企鵝", "バッドばつ丸", "XO"]], ["大眼蛙", ["大眼蛙", "けろっぴ"]], ["巧克力貓", ["巧克力貓", "チョコキャット"]], ["花小兔", ["花小兔", "ウィッシュミー"]],
  ["雙子星", ["雙子星", "キキララ", "リトルツイン"]], ["蛋黃哥", ["蛋黃哥", "ぐでたま"]], ["小麥粉", ["小麥粉", "コギムギコ"]], ["山姆企鵝", ["山姆企鵝", "タキシードサム"]], ["Piano 小綿羊", ["小綿羊", "琵亞諾", "マロンクリーム"]],
  ["Hello Kitty", ["Kitty", "KITTY", "凱蒂貓", "キティ"]]];
const known = finder(SANRIO);
/** 「キキ＆ララ」中間隔著的一兩個字先拿掉；Kitty 大小寫怎麼寫都認 */
const sanrio = (t) => known(t.includes("キキ") ? t.replace(/キキ.{1,2}ララ/g, "キキララ") : t) || (/kitty/i.test(t) ? "Hello Kitty" : "");
// 這幾個分類是「哪一種東西」，不是角色
const KINDS = new Set(["其他", "動漫角色", "包袋收納", "雨傘雨具", "襪子", "居家保暖", "零食包裝系列", "平成懷舊", "捏捏療癒小物", "跳樓大拍賣", "三麗鷗", "絨毛娃娃"]);
const VAGUE = /^(?:其他|綜合|原創|三麗鷗(?:明星|角色)?$|角色|[A-Z]{1,3}$|\d)/;

/** 商品檔裡的分類，在 app 裡怎麼寫（老闆 12/27：不要寫角色，寫 IP） */
const CAT_NAMES = { clr: "跳樓大拍賣", 動漫角色: "動漫 IP" };

/** 這個商品是哪個角色／作品（一定有字：認不出來就寫「日本雜貨」這種） */
export function seriesOf(x) {
  const cats = x.c || [];
  if (cats.includes("三麗鷗")) { const hit = sanrio(String(x.n || "")) || sanrio(String(x.s || "")); if (hit) return hit; }
  const own = cats.find((c) => !KINDS.has(c));
  if (own) return own;
  if (cats.includes("三麗鷗")) return "三麗鷗";
  const tail = String(x.s || "").split(/[／/]/).pop().trim();
  if (tail.length >= 2 && tail.length <= 10 && !VAGUE.test(tail) && !/[ぁ-ヿ]/.test(tail)) return tail;
  return cats.includes("動漫角色") ? "動漫 IP" : { kr: "韓國雜貨", cn: "中國雜貨" }[x.o] || "日本雜貨";
}

const kindBy = finder([["盒玩・盲盒", ["盲盒", "盲款", "盒玩"]], ["雨傘雨具", ["傘", "雨衣", "雨披"]], ["襪子", ["襪"]], ["包袋・收納", ["收納", "束口袋", "環保袋", "購物袋", "手提袋", "托特包", "票卡夾", "瓶套", "筆袋", "錢包", "背包", "小包", "包＄"]],
  ["吊飾・鑰匙圈", ["吊飾", "掛件", "鑰匙圈", "鑰匙扣", "防塵塞", "徽章", "吊繩"]], ["絨毛娃娃", ["娃娃", "玩偶", "公仔", "絨毛", "毛絨", "抱枕"]], ["文具", ["筆", "貼紙", "便條", "筆記", "文件夾", "橡皮擦", "印章", "膠帶"]]]);
/** 哪一種東西。後面補一個「＄」：最後一個字是「包」的也算包包 */
export const typeOf = (x) => (x.box && /盲/.test(x.pk || "") ? "盒玩・盲盒" : kindBy(`${x.n || ""}＄`) || "生活雜貨");

/* ---------- 同一款的其他角色、顏色、尺寸（跟商城同一套認法，兩邊分組才會一樣） ---------- */

const CODES = new Set(["XO", "TX", "KR", "HG", "PC", "PN", "CN", "KU", "MM", "KT", "AP", "MP", "US", "MA", "MN", "SB", "LT"]);
const CHARS = ["鴨鴨Pekkle", "小羊琵亞諾", "Hello Kitty", "凱蒂貓", "美樂蒂", "酷洛米", "大耳狗喜拿", "大耳狗", "布丁狗", "帕恰狗", "人魚漢頓", "山姆企鵝", "大眼蛙", "酷企鵝", "雙子星", "優莎娜", "琵亞諾", "巧克力貓", "小麥粉", "栗子兔",
  "吉伊卡哇", "吉伊", "小八", "烏薩奇", "兔兔", "小桃", "飛鼠", "栗子饅頭", "海獺", "史努比", "糊塗塌客", "皮卡丘", "蛋黃哥"];
const SIZES = new Set(["SS", "S", "M", "L", "LL", "XL", "3L", "A", "B", "C", "D", "E", "F", "G", "H", "RD", "PK", "BL", "BK", "YE", "GR", "WH", "BR", "PU", "GY", "BE", "NV", "OR", "LB", "LP", "DB",
  ..."紅 粉 粉紅 藍 水藍 黑 白 黃 綠 紫 棕 灰 米 橘 金 銀 淺藍 深藍 紅色 粉色 藍色 黑色 白色 黃色 綠色 紫色 棕色 灰色".split(" ")]);
const ORDER = { SS: 1, S: 2, M: 3, L: 4, LL: 5, XL: 6, "3L": 7 };
const AT = new Map(CHARS.map((c, i) => [c, i])), ANY = new RegExp(`(?=[${[...new Set(CHARS.map((c) => c[0]))].join("")}])(?:${CHARS.join("|")})`, "g");
/** 品名裡有哪幾個角色，照 CHARS 的順序 */
function charsIn(t) {
  let found = null;
  ANY.lastIndex = 0;
  for (let m; (m = ANY.exec(t)); ANY.lastIndex = m.index + 1) if (!found) found = [m[0]]; else if (!found.includes(m[0])) found.push(m[0]);
  return found && found.length > 1 ? found.sort((a, b) => AT.get(a) - AT.get(b)) : found;
}
/** 這一段字是不是尺寸、顏色、代號（代號和尺寸最長兩個字） */
const isSize = (t) => { if (t.length <= 2 && (SIZES.has(t.toUpperCase()) || CODES.has(t))) return true; const c = t.charCodeAt(0); return (c === 46 || (c >= 48 && c <= 57)) && /^[0-9.]+(cm|mm|ml)$/i.test(t); };

/** 品名拆成「同款的名字」和「這一個是哪一款」 */
export function famOf(x) {
  const n = String(x.n || ""), i = Math.max(n.lastIndexOf("/"), n.lastIndexOf("／"));
  if (i > 0) return [n.slice(0, i).trim(), n.slice(i + 1).trim()];
  let base = n;
  const vs = [], m = base.match(/[（(]([^（）()]{1,20})[)）]\s*$/);
  if (m) { vs.push(m[1]); base = base.slice(0, m.index); }
  const s = String(x.s || "").trim();
  if (s && base.includes(s) && base.trim() !== s) { base = base.split(s).join(" "); vs.push(s); }
  for (const c of charsIn(base) || []) if (base.includes(c)) { base = base.split(c).join(" "); vs.push(c); }
  const keep = [];
  for (const t of base.split(" ")) if (t) (isSize(t) ? vs : keep).push(t);
  return [keep.join(" "), vs.join(" ")];
}

/** 幫每個商品標上 fam（同款的代號）、variant（哪一款）；同款只有一個的不標 */
function families(items, raw) {
  const groups = new Map();
  items.forEach((it, i) => {
    if (it.hid || !it.img) return;
    const [base, v] = famOf(raw[i]);
    if (base.length < 2) return;
    const key = `${raw[i].b}|${base}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push([it, v || it.name, base]);
  });
  const rank = (v) => { let r = 0; const rest = v.split(" ").filter((t) => { const k = t.length <= 2 && ORDER[t.toUpperCase()]; if (k) r = k; return !k; }).join(" "); return [rest, r]; };
  const tidy = (t) => (t.includes("·") ? t.replace(/(?:\s*·\s*){2,}/g, " · ").replace(/^[\s·]+|[\s·]+$/g, "") : t.trim());      // 拿掉角色名之後，多出來的間隔點收乾淨
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    for (const x of list) x.push(...rank(x[1]));                    // 先算好再排，不要每比一次算一次
    list.sort((a, b) => (a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : a[4] - b[4]));
    const fam = tidy(list[0][2]), key = list[0][0].id;               // 同一組的名字都一樣
    list.forEach(([it, v], i) => { it.fam = fam; it.famKey = key; it.famAt = i; it.variant = tidy(v) || it.name; });
  }
}

/* ---------- 一個一個換 ---------- */

/** 建議售價：進貨價的 1.5 倍左右，尾數 9（只是給小賣家參考） */
export const retailOf = (g) => Math.ceil((g * 1.5) / 10) * 10 - 1;

/** 批發商品。ctx：{ now, base 圖片網址前面要不要補、hot 熱賣名次 Map、left 跳樓大拍賣剩幾個、specs 尺寸 } */
export function toItem(x, { now = Date.now(), base = "", hot, left, specs } = {}) {
  const unit = Number(x.box) || Number(x.moq) || 3, clr = !!x.clr, origin = ["kr", "cn"].includes(x.o) ? x.o : "jp", quote = !!x.inq;
  // 預購：現在日期還沒過廠商寫的發售日；過了就是已經出了，當現貨賣
  const said = shipOf(x.sh, now), ship = said && said.at + DAY > now ? said : null, blind = /盲/.test(x.pk || "");
  const pre = !!ship || (!said && /預購/.test(x.st || "") && x.sh !== "現貨");
  const cats = (x.c || []).map((c) => (c === "跳樓大拍賣" ? "clr" : c)), abs = (u) => (u && u[0] === "/" ? base + u : u || "");
  const it = { id: x.k, line: "jp", name: x.n.includes("品番") ? tidyName(x.n) : x.n, series: seriesOf(x), cat: cats[0] || "其他", cats: cats.length ? cats : ["其他"], type: typeOf(x), img: abs(x.img), g: x.g, v: clr ? x.g : x.v || x.g, unit,
    packText: x.box ? (blind ? `盲盒整盒 ${unit} 個・隨機出貨` : `${/整箱/.test(x.pk || "") ? "整箱" : "整盒"} ${unit} 個`) : unit === 1 ? "1 個起" : `${unit} 個起，每次加 ${unit} 個`,
    origin, stock: pre ? "pre" : "now", added: twTime(x.ad), retail: retailOf(x.g) };
  if (x.box) it.boxed = true;
  if (ship) { it.shipAt = ship.at; it.shipText = ship.text; }
  const deadline = twTime(x.dl, "23:59");
  if (deadline) it.deadline = deadline;
  if (quote) it.quote = true;
  if (clr) { it.clr = true; it.left = Math.max(0, left?.[x.k] ?? (Number(x.stk) || 0)); }
  // 日本的跟同一家廠商一起湊；韓國、中國、跳樓大拍賣不用湊單
  if (origin === "jp" && !clr) it.pool = x.m;
  if (x.su && !quote && origin === "jp" && !clr) {
    const pool = x.sp || ("少量・" + String(x.n).slice(0, 24)).trim();      // 伺服器用品名的前 24 個字當這一組的名字
    it.small = { g: Math.ceil(x.g * 1.05), v: Math.ceil((x.v || x.g) * 1.05), unit: x.su, pool, ...(String(x.n).trim().length > pool.length - 3 ? { cut: true } : {}) };
  }
  if (hot?.has(x.k)) it.hot = hot.get(x.k);
  if (specs?.[x.k]) it.spec = specs[x.k];
  if (x.gi?.length) it.imgs = x.gi.map(abs);
  if (x.alt) it.alt = x.alt;
  if (x.hid) it.hid = true;
  return it;
}

const W_CATS = [["w-kr", "韓國新品"], ["w-new", "新款羽絨"], ["w-more", "更多款式（私訊報價）"]];
/** 女裝：一款一個商品，顏色、尺寸在裡面選。keys 是每個顏色下單用的代號 */
export function toWomen(s, i = 0) {
  const quote = !s.p, cat = quote ? "w-more" : s.c === "kr" ? "w-kr" : "w-new";
  const [head, ...rest] = String(s.sz || "F").split("｜"), sizes = head.split("/").map((t) => t.trim()).filter(Boolean);
  const stuff = String(s.m || "").replace(/[・，]?\s*韓國(?:東大門)?新品.*$/, "").replace(/^[・，\s]+|[・，\s]+$/g, "");
  const spec = [rest.join("｜").trim(), stuff].filter(Boolean).join("｜");
  const it = { id: s.id, line: "women", name: s.n, series: W_CATS.find((c) => c[0] === cat)[1], cat, cats: [cat], type: s.g || "外套", img: s.img, photo: true, g: s.p || 0, v: s.v || s.p || 0,
    unit: 1, min: 2, packText: "每款 2 件起，可以混色", origin: s.c === "kr" ? "kr" : "cn", stock: "now", added: 1000 - i, colors: String(s.co || "").split("、").map((t) => t.trim()).filter(Boolean), sizes: sizes.length ? sizes : ["F"], keys: s.keys || {} };
  if (spec) it.spec = spec;
  if (quote) it.quote = true; else it.retail = retailOf(it.g);
  return it;
}

const COUNTRY = { 韓國: "kr", KR: "kr", kr: "kr", 日本: "jp", JP: "jp", jp: "jp" };
/** 代購。p 是伺服器給客人看的那一份（unit 已經是新台幣）；補運費那個不算商品，回 null */
export function toDaigou(p, { base = "", at = 0, now = Date.now() } = {}) {
  if (p.kind === "ship" || p.state === "off") return null;
  const self = p.mode === "self", origin = COUNTRY[p.country] || (/韓/.test(p.country || "") ? "kr" : "jp"), abs = (u) => (u && u[0] === "/" ? base + u : u || "");
  const imgs = (p.imgs || []).map(abs).filter(Boolean), dgimgs = (p.variants || []).map((v) => abs(v.img)).filter(Boolean), img = imgs[0] || dgimgs[0] || "media/logo-cat.png";
  const price = p.unit || 0, cat = origin === "kr" ? "dg-kr" : "dg-jp";
  const variants = (p.variants || []).map((v) => ({ id: String(v.i), name: v.n, buy: price, fee: price, ...(v.limit ? { limit: v.limit } : {}), ...(v.img ? { img: abs(v.img) } : {}) }));
  const limits = variants.map((v) => v.limit).filter(Boolean);
  const it = { id: p.id, line: "daigou", name: p.name, series: p.ip || (origin === "kr" ? "韓國代購" : "日本代購"), cat, cats: [cat], type: "代購", img, imgs: [...new Set([...imgs, ...dgimgs])], photo: true, g: price, v: price, unit: 1,
    packText: limits.length ? `每款限 ${Math.min(...limits)} 個` : "1 個起", origin, stock: "pre", added: (p.state === "closed" ? 0 : 1000) - at,      // 已經結單的排最後
    dg: { mode: self ? "self" : "buy", only: true, variants, note: "", rules: p.rules || [], rv: p.rv } };
  if (p.totalLimit) it.dg.totalLimit = p.totalLimit;
  if (p.publishMs) it.dg.openAt = p.publishMs;
  if (p.closeMs) it.dg.closeAt = p.closeMs;
  if (p.state === "tba" || p.tba || !price) it.quote = true;
  const ship = dgShipOf(p.ship, now);
  if (ship && ship.at + DAY > now) { it.shipText = ship.text; it.shipAt = ship.at; }
  if (p.ship) it.dg.ship = p.ship;
  return it;
}

/* ---------- 全部合起來 ---------- */

/** 湊單組：有商品的每一組都要有，沒有人付款的就是 0%。label 是給客人看的短名字（少量那組的品名被切短的，後面補「…」） */
export function poolsOf(items, pct = {}) {
  const out = new Map(), add = (id, kind) => { if (id && !out.has(id)) { const p = Math.min(100, Math.max(0, Math.round(pct[id] || 0))); out.set(id, { id, label: id, pct: p, kind, target: kind === "small" ? "約 NT$10,000" : "約 NT$30,000", state: p >= 100 ? "full" : "open" }); } };
  for (const it of items) add(it.pool, "normal");
  const cut = new Set();
  for (const it of items) if (it.small) { add(it.small.pool, "small"); if (it.small.cut) cut.add(it.small.pool); }
  const names = poolLabels([...out.keys()]);
  for (const p of out.values()) p.label = names.get(p.id) + (cut.has(p.id) ? "…" : "");
  return [...out.values()];
}

/** raw：{ catalog, hot, clr, pools, specs, women, daigou }（少哪一份就少那一塊，其他照常） */
export function buildCatalog(raw, { now = Date.now(), base = "" } = {}) {
  const src = (raw.catalog || []).filter((x) => x && x.k && !x.mem && x.n && (x.g > 0 || x.inq) && x.img);
  const ctx = { now, base, hot: new Map((raw.hot || []).map((k, i) => [k, i + 1])), left: raw.clr?.left, specs: raw.specs };
  const jp = src.map((x) => toItem(x, ctx));
  families(jp, src);
  const women = (raw.women || []).map(toWomen), daigou = (raw.daigou?.products || []).map((p, i) => toDaigou(p, { base, at: i, now })).filter(Boolean);
  // 分類：商品多的排前面，「其他」放最後；同款算一款
  const cats = new Map();
  const seen = new Map();
  for (const it of jp) {
    if (it.hid) continue;
    for (const c of it.cats) {
      if (!cats.has(c)) { cats.set(c, { id: c, name: CAT_NAMES[c] || c, line: "jp", img: it.img, count: 0 }); seen.set(c, new Set()); }
      seen.get(c).add(it.famKey || it.id);
    }
  }
  for (const [c, x] of cats) x.count = seen.get(c).size;
  const rank = (c) => (c.id === "clr" ? 1 : c.id === "其他" ? 2 : 0);
  const extra = (list, defs, line) => defs.map(([id, name]) => ({ id, name, line, img: list.find((it) => it.cat === id)?.img, count: list.filter((it) => it.cat === id).length })).filter((c) => c.count);
  const items = putCuts([...jp, ...women, ...daigou], raw.week, base);
  return { version: 3, built: "live", fold: true, missed: ["women", "daigou"].filter((k) => !raw[k]), items, pools: poolsOf(jp, raw.pools?.pct),
    cats: [...[...cats.values()].sort((a, b) => rank(a) - rank(b) || b.count - a.count), ...extra(women, W_CATS, "women"), ...extra(daigou, [["dg-jp", "日本代購"], ["dg-kr", "韓國代購"]], "daigou")] };
}
export { DAY };
