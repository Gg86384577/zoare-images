// ZOARÉ app — 尺寸規格（純函式，沒有畫面）
//
// 廠商的寫法五花八門：「13.0x 2.0x 19.0cm」「H25.5xW21.5xD11.5cm」「約 H180×W112×D112mm・聚酯纖維」「全長約18cm」
// 「27cm(座高)」「8cm」「22~24cm」「約 φ58×D8mm」……這裡全部讀成同一種：公分，寬、深、高分開。
// 讀不懂就當沒有，絕對不猜：「0.0x 0.0x 0.0cm」是廠商沒填；「13×9×14cm」沒寫哪個是寬、哪個是高，就只寫三個數字。
//
//   sizeOf(item)     → { w, d, h }｜{ len }｜{ dia }｜{ box: [13, 9, 14] }…（公分）；沒有回 null
//   sizeText(size)   → 「約寬 8 × 深 5 × 高 12 公分」（商品頁、貼文用）
//   sizeShort(item)  → 「高 12 cm」「S–XL」（商品卡用，一眼看得懂）
//   chartOf(item)    → 衣服的尺寸表 { cols: ["衣長", "胸圍"], rows: [{ size: "F", v: [74, 146] }] }
//   specRows(item)   → 規格表的每一列 [["尺寸", …], ["材質", …], …]，批發條件、備貨天數不會混進來
//   sizeLines(item)  → 貼文用的一行一行
//   bandOf(item)     → 逛逛的大小篩選：s 10 公分內｜m 10–20 公分｜l 20 公分以上

/* ---------- 小工具 ---------- */

/** 全形、各種乘號、波浪號都換成同一種，比較好讀 */
const plain = (s) => String(s || "").normalize("NFKC").replace(/[×✕✖╳*]/g, "x").replace(/[〜∼]/g, "~").replace(/直径/g, "直徑").replace(/公釐/g, "mm").replace(/公分/g, "cm").replace(/\s+/g, " ").trim();
/** 印出來的字：括號、加號用全形，範圍用「–」 */
const print = (s) => s.replace(/\(/g, "（").replace(/\)/g, "）").replace(/\+/g, "＋").replace(/(\d)\s*~\s*(\d)/g, "$1–$2").replace(/\s+/g, " ").trim();
/** 公分，最多一位小數；整數就不寫 .0 */
const cm = (n) => Math.round(n * 10) / 10;
const N = "(\\d+(?:\\.\\d+)?|\\.\\d+)\\.?";
const re = (src, flags = "i") => new RegExp(src.replace(/N/g, N).replace(/U/g, "(mm|cm)"), flags);

/** 這一段講的是配件（提把、肩帶、伸縮繩）有多長，不是商品本身多大 */
const PART = /提把|肩帶|背帶|伸縮繩|繩長|鍊長|鏈長/;
/** 尺寸量的是什麼狀態：廠商寫在後面的括號裡 */
const STATES = [[/パッケージ|含?包裝/, "含包裝"], [/収納時|收納時/, "收起來的時候"], [/平たい|攤平/, "攤平的時候"], [/帽子込/, "含帽子"], [/セット|整組/, "整組"], [/(\d+)段階調節/, "可調"]];

const ROUND_H = re("H\\s*N\\s*cm\\s*x\\s*直徑\\s*N\\s*cm");
const SIDES3 = re("(?:([HWD])\\s*)?N\\s*x\\s*(?:([HWD])\\s*)?N\\s*x\\s*(?:([HWD])\\s*)?N\\s*U");
const SIDES2 = re("(?:([HWD])\\s*)?N\\s*x\\s*(?:([HWD])\\s*)?N\\s*U");
const ROUND = re("(?:φ|直徑)\\s*N\\s*(?:x\\s*([HD])\\s*N\\s*)?U");
const SPAN = re("N\\s*~\\s*N\\s*U");
const TALL = re("([HWD])\\s*N\\s*U");
const ONE = re("N\\s*U");
// 「12.0x 4.0x 15.0cm」：三個數字都有一位小數、x 後面空一格。這家型錄固定是「寬 x 深 x 高」（手提包 34 x 12 x 19、毛毯 95 x 1 x 160 對得起來）
const WDH = /^\s*\d*\.\d+x \d*\.\d+x \d*\.\d+cm/;

const real = (...n) => n.every((x) => x > 0 && x <= 400);          // 0 是沒填；超過 4 公尺一定是讀錯
const times = (u) => (/mm/i.test(u) ? 0.1 : 1);

/** 一段文字裡的尺寸。讀不到回 null；一組好幾件、每件不一樣大的，第二件以後放在 also */
export function parseSize(text) {
  const all = plain(text);
  if (!/\d/.test(all)) return null;
  // 「・」「｜」隔開的一段一段看，第一段讀得到的就是；講提把、肩帶的跳過
  for (const part of all.split(/[・|]/)) {
    if (PART.test(part)) continue;
    const got = part.replace(/(cm|\)) +(?=H\d)/gi, "$1\n").split("\n").map(readOne).filter(Boolean);
    if (got.length) return got.length > 1 ? { ...got[0], also: got.slice(1) } : got[0];
  }
  return null;
}

function readOne(part) {
  const about = /約/.test(part), state = STATES.find(([k]) => k.test(part))?.[1] || "";
  const done = (x) => {
    const out = {};
    for (const [k, v] of Object.entries(x)) out[k] = typeof v === "number" ? cm(v) : Array.isArray(v) ? v.map(cm) : v;
    return { ...out, ...(about ? { about } : {}), ...(state ? { state } : {}) };
  };
  let m = ROUND_H.exec(part);
  if (m) return real(+m[1], +m[2]) ? done({ dia: +m[2], h: +m[1] }) : null;
  m = SIDES3.exec(part);
  if (m) {
    const k = times(m[7]), v = [m[2], m[4], m[6]].map((x) => +x * k), letters = [m[1], m[3], m[5]];
    if (WDH.test(part)) return real(v[0], v[2]) ? done(v[1] ? { w: v[0], d: v[1], h: v[2] } : { w: v[0], h: v[2] }) : null;      // 厚度 0＝平的東西（貼紙）
    return real(...v) ? sides(letters, v, ["w", "d", "h"], done) : null;
  }
  m = ROUND.exec(part);
  if (m) {
    const k = times(m[4]), dia = +m[1] * k, t = m[3] ? +m[3] * k : 0;
    return real(dia) ? done(t ? { dia, [m[2].toLowerCase()]: t } : { dia }) : null;
  }
  m = SIDES2.exec(part);
  if (m) { const k = times(m[5]), v = [+m[2] * k, +m[4] * k]; return real(...v) ? sides([m[1], m[3]], v, ["h", "w", "d"], done) : null; }
  const sit = /座高|坐高/.test(part);
  m = SPAN.exec(part);
  if (m) { const k = times(m[3]), lo = +m[1] * k, hi = +m[2] * k; return real(lo, hi) && hi > lo ? done({ lo, hi, ...(sit ? { sit } : {}) }) : null; }
  m = TALL.exec(part);
  if (m) return real(+m[2] * times(m[3])) ? done({ [m[1].toLowerCase()]: +m[2] * times(m[3]) }) : null;
  m = ONE.exec(part);
  if (m) { const len = +m[1] * times(m[2]); return real(len) ? done(sit ? { h: len, sit } : { len }) : null; }
  return null;
}

/** 有寫字母的照字母（漏寫一個的補剩下那個）；全部沒寫的不猜，只留數字；字母重複是寫錯，不讀 */
function sides(letters, v, all, done) {
  const keys = letters.map((x) => (x ? x.toLowerCase() : ""));
  if (!keys.some(Boolean)) return done({ box: v });
  for (let i = 0; i < keys.length; i++) if (!keys[i]) keys[i] = all.find((k) => !keys.includes(k));
  return new Set(keys).size === keys.length ? done(Object.fromEntries(keys.map((k, i) => [k, v[i]]))) : null;
}

/* ---------- 一個商品的尺寸 ---------- */

/** 小賣家自己填的尺寸 → 跟讀出來的長一樣；沒填、亂填的回 null */
export function fixSize(x) {
  if (!x || typeof x !== "object") return null;
  const out = {};
  for (const k of ["w", "d", "h"]) { const n = Number(x[k]); if (n > 0 && n <= 400) out[k] = cm(n); }
  return Object.keys(out).length ? out : null;
}

const cache = new WeakMap();
/** 商品多大（公分）。先看填好的、再看規格、最後看品名有沒有寫；衣服看尺寸表，不看這個 */
export function sizeOf(item) {
  if (!item) return null;
  if (item.size) return fixSize(item.size);
  if (item.line === "women") return null;
  if (!cache.has(item)) {
    const s = parseSize(item.spec) || parseSize(item.name);
    cache.set(item, s && s.lo && FOOT.test(item.name || "") ? { ...s, foot: true } : s);       // 襪子、鞋子寫的範圍是「適合腳長」
  }
  return cache.get(item);
}
const FOOT = /襪|鞋/;

/** 平的東西（貼紙、徽章、毛毯）：深度很小，叫「厚」比較對 */
const thin = (s) => s.d && s.w && s.h && s.d <= 1.5 && s.d * 4 <= Math.min(s.w, s.h);

/** 一個尺寸拆成一格一格的數字：[["寬", 8], ["深", 5], ["高", 12]]；一條長度就只有一格 */
export function sizeParts(s) {
  if (!s) return [];
  if (s.lo) return [[s.foot ? "腳長" : s.sit ? "坐高" : "長", `${s.lo}–${s.hi}`]];
  if (s.dia) return [["直徑", s.dia], ...(s.h ? [["高", s.h]] : []), ...(s.d ? [["厚", s.d]] : [])];
  if (s.len) return [["長", s.len]];
  if (s.box) return s.box.map((n) => ["", n]);
  const long = thin(s) && s.h >= 40;                                    // 毛毯、浴巾：寫「長」，不寫「高」
  return [["寬", s.w], [thin(s) ? "厚" : "深", s.d], [s.sit ? "坐高" : long ? "長" : "高", s.h]].filter(([, n]) => n);
}

/** 「約寬 8 × 深 5 × 高 12 公分」「約 18 公分」「坐高約 27 公分」 */
export function sizeText(s) {
  if (!s) return "";
  const one = (x) => {
    const p = sizeParts(x), tail = x.state ? `（${x.state}）` : "";
    if (x.foot) return `適合腳長 ${p[0][1]} 公分`;
    if (x.lo) return `${p[0][0]}約 ${p[0][1]} 公分${tail}`;
    if (p.length === 1) return `${p[0][0] === "長" ? "" : p[0][0]}約 ${p[0][1]} 公分${tail}`;
    return `約${p.map(([k, n]) => (k ? `${k} ${n}` : ` ${n}`)).join(" ×")} 公分${tail}`.replace(/ ×(?! )/g, " × ");
  };
  return [s, ...(s.also || [])].map(one).join("；");
}

/** 最長的那一邊幾公分：分大小、比大小都看這個 */
export const longest = (s) => (s && !s.foot ? Math.max(0, ...[s.w, s.d, s.h, s.len, s.dia, s.hi, ...(s.box || [])].filter(Boolean)) : 0);

/**
 * 正面看過去多寬、多高（公分），畫在方格紙上用。ratio＝照片的寬高比：只知道一個長度時，另一邊照照片的比例算。
 * 回傳 { w, h, show: "wh"｜"w"｜"h"｜"" }：show 是「真的量過、可以標數字」的那幾邊
 */
export function faceOf(s, ratio = 1) {
  if (!s || s.foot) return null;
  const by = (n) => (ratio >= 1 ? { w: n, h: cm(n / ratio), show: "w" } : { w: cm(n * ratio), h: n, show: "h" });      // 長度算在比較長的那一邊
  // 照片跟寫的寬高差太多（拍到提把、斜著拍、兩面排在一起）：只有比較長的那一邊照實畫，另一邊照照片的比例
  const both = (w, h) => (ratio / (w / h) >= 0.8 && ratio / (w / h) <= 1.25 ? { w, h, show: "wh" } : w >= h ? { w, h: cm(w / ratio), show: "w" } : { w: cm(h * ratio), h, show: "h" });
  if (s.dia) return s.h ? both(s.dia, s.h) : { w: s.dia, h: cm(s.dia / ratio), show: "w" };
  if (s.w && s.h) return both(s.w, s.h);
  if (s.h) return { w: cm(s.h * ratio), h: s.h, show: "h" };
  if (s.w) return { w: s.w, h: cm(s.w / ratio), show: "w" };
  const n = longest(s);
  return n ? by(n) : null;
}

const ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "3XL", "4XL"];
/** 有哪些尺寸：「S–XL」「S、M」「單一尺寸」 */
export function sizesText(sizes) {
  const list = (sizes || []).filter(Boolean);
  if (list.length <= 1) return list[0] === "F" ? "單一尺寸" : list[0] || "";
  const at = list.map((x) => ORDER.indexOf(x));
  return list.length > 2 && at.every((n, i) => n >= 0 && (!i || n === at[i - 1] + 1)) ? `${list[0]}–${list[list.length - 1]}` : list.join("、");
}

/** 商品卡上的一小段：「高 12 cm」「寬 30 cm」「8 cm」；衣服寫有哪些尺寸「S–XL」 */
export function sizeShort(item) {
  if (item?.sizes?.length) return sizesText(item.sizes);
  const s = sizeOf(item);
  if (!s) return "";
  if (s.lo) return `${s.foot ? "腳長 " : ""}${s.lo}–${s.hi} cm`;
  if (s.dia) return `直徑 ${s.dia} cm`;
  if (s.len || s.box) return `約 ${longest(s)} cm`;
  return (s.h || 0) >= (s.w || 0) ? `${s.sit ? "坐" : ""}高 ${s.h} cm` : `寬 ${s.w} cm`;
}

/** 逛逛的大小篩選 */
export const BANDS = [["s", "10 公分內"], ["m", "10–20 公分"], ["l", "20 公分以上"]];
export function bandOf(item) {
  const n = longest(sizeOf(item));
  return !n ? "" : n <= 10 ? "s" : n <= 20 ? "m" : "l";
}

/* ---------- 衣服的尺寸表 ---------- */

/** 量哪裡。照衣服由上往下排，沒有的那一欄不會出現 */
export const PLACES = ["衣長", "肩寬", "胸圍", "胸寬", "袖長", "腰圍", "臀圍", "大腿圍", "褲襠", "褲長", "裙長", "下擺", "褲口"];
const WEAR = `(${PLACES.join("|")})\\s*:?\\s*約?\\s*(\\d+(?:\\.\\d+)?)\\s*(?:cm)?(?:\\s*\\(彈性至\\s*(\\d+(?:\\.\\d+)?)\\))?`;

/** 存好的尺寸表 → 整理過的；一格數字都沒有就回 null */
export function fixChart(c, sizes) {
  if (!c || !Array.isArray(c.cols) || !Array.isArray(c.rows)) return null;
  const cols = c.cols.map((x) => String(x).slice(0, 6)).filter(Boolean).slice(0, 6);
  const rows = c.rows.filter((r) => r && r.size && (!sizes?.length || sizes.includes(r.size)))
    .map((r) => ({ size: String(r.size), v: cols.map((_, i) => { const n = Number(r.v?.[i]); return n > 0 && n <= 300 ? cm(n) : null; }) }))
    .filter((r) => r.v.some(Boolean));
  const keep = cols.map((_, i) => rows.some((r) => r.v[i]));
  return rows.length ? { cols: cols.filter((_, i) => keep[i]), rows: rows.map((r) => ({ ...r, v: r.v.filter((_, i) => keep[i]) })) } : null;
}

/** 這件衣服的尺寸表：有存好的表就用表；規格裡寫「衣長74 胸圍146」的讀成一列 */
export function chartOf(item) {
  if (!item) return null;
  if (item.chart) return fixChart(item.chart, item.sizes);
  const got = [...plain(item.spec).matchAll(new RegExp(WEAR, "g"))].map(([, k, n, up]) => [k, cm(+n), up ? cm(+up) : 0]);
  if (!got.length || item.sizes?.length > 1) return null;                 // 有好幾個尺寸卻只有一組數字：不知道是哪一號的，不能亂套
  got.sort((a, b) => PLACES.indexOf(a[0]) - PLACES.indexOf(b[0]));
  const stretch = got.filter((x) => x[2]).map(([k, , up]) => `${k}可以撐到 ${up} 公分`);
  return { cols: got.map((x) => x[0]), rows: [{ size: item.sizes?.[0] || "F", v: got.map((x) => x[1]) }], ...(stretch.length ? { note: stretch.join("、") } : {}) };
}

/* ---------- 規格表 ---------- */

// 批發條件、備貨天數寫在別的地方了，規格表不要再出現（「盲盒不保證整盒齊款」「隨機出貨」客人要知道，會留著）
const NOISE = /批發|叫貨|整箱|一箱|專區|拍賣|售完為止|滿\s*\d+\s*[件個]|\d\s*[件個]起|起訂|起批|最低訂購|拆賣|混搭|湊|進貨|廠商|會員價|VIP|在庫|備貨|到台|\d\s*月出貨|單品條碼/i;
const STUFF = "聚酯纖維|壓克力纖維|彈性纖維|中空纖維|壓克力|PVC|PU|PP|PET|EVA|ABS|矽膠|合成皮革|皮革|燈芯絨|馬口鐵|尼龍|鴨絨|羽絨|羊毛|磁鐵|鐵|金屬|棉|紙|面料|塑膠|玻璃|陶瓷|不鏽鋼";
const MATERIAL = new RegExp(`^(透明|果凍感|亮面|仿|\\d+)*\\s*(${STUFF})|(${STUFF})(面料|\\s*\\d|$)|(面料|纖維|覆膜)`);
const PACK = /紙卡|盒裝|吊卡|袋裝|個別包裝/;
// 一段字裡的尺寸（要整段拿掉，因為已經讀過、另外排好了）
const DIMS = new RegExp("(?:カップ口)?(?:本體|全長|座高|坐高|長さ)?\\s*約?\\s*(?:[HWD]|φ|直徑)?\\s*(?:\\d+(?:\\.\\d+)?|\\.\\d+)\\.?\\s*(?:cm)?(?:\\s*[x~]\\s*(?:[HWD]|直徑)?\\s*(?:\\d+(?:\\.\\d+)?|\\.\\d+)\\s*(?:cm)?)*\\s*(?:mm|cm)?(?:\\s*\\([^)]*\\))?", "gi");
const isDims = (x) => /(mm|cm)/i.test(x);

/** 規格文字拆成一段一段：拿掉尺寸和批發條件，剩下的分成材質、配件長度、包裝、說明 */
function pieces(item) {
  const out = { material: [], part: [], pack: [], more: [], vol: [] };
  const put = (x) => {
    const t = print(x.replace(/^[\s,，、]+|[\s,，、]+$/g, ""));
    if (!t || NOISE.test(t)) return;
    const two = /^(\S+)\s+(.+)$/.exec(t);                               // 「矽膠 紙卡」「ABS 紙盒裝」：前面是材質、後面是包裝
    if (two && PACK.test(two[2]) && !PACK.test(two[1])) { put(two[1]); out.pack.push(two[2]); return; }
    if (PACK.test(t) && !/^附/.test(t)) out.pack.push(t); else if (MATERIAL.test(t) && !/^附|貼紙|小包|吊牌|[＋]/.test(t)) out.material.push(t); else out.more.push(t);
  };
  for (const raw of plain(item?.spec).split(/[・|]/)) {
    if (!raw.trim() || NOISE.test(raw)) continue;
    if (PART.test(raw) && /\d/.test(raw)) { out.part.push(partText(raw)); continue; }
    const vol = /^\s*(?:容量\s*)?約?\s*(\d+(?:\.\d+)?)\s*(ml|毫升|l|公升)\s*$/i.exec(raw);
    if (vol) { out.vol.push(`${vol[1]} ${/^(l|公升)$/i.test(vol[2]) ? "公升" : "毫升"}`); continue; }
    const rest = raw.replace(new RegExp(WEAR, "g"), "\n");
    rest.replace(DIMS, (x) => (isDims(x) ? "\n" : x)).split("\n").forEach(put);
  }
  return out;
}
/** 「肩帶 580~1100mm 可調」→「肩帶 58–110 公分，可調」 */
const partText = (x) => print(x.replace(re("N\\s*~\\s*N\\s*U", "gi"), (_, a, b, u) => `${cm(a * times(u))}–${cm(b * times(u))} 公分`)
  .replace(re("N\\s*U", "gi"), (_, a, u) => `${cm(a * times(u))} 公分`).replace(/約\s*/g, "約 ").replace(/公分\s*可調/, "公分，可調"));

/**
 * 規格表的每一列：[["尺寸", "約寬 8 × …"], ["材質", …], ["配件長度", …], ["包裝", …], ["說明", …]]，沒有的不會出現。
 * 衣服的尺寸另外排成表（chartOf），這裡不重複。
 */
export function specRows(item) {
  const p = pieces(item), join = (list) => [...new Set(list.filter(Boolean))].join("、");
  return [["尺寸", sizeText(sizeOf(item))], ["容量", join(p.vol)], ["材質", join([item?.material, ...p.material])], ["配件長度", join(p.part)], ["包裝", join(p.pack)], ["說明", join(p.more)]].filter((r) => r[1]);
}

/** 貼文用的尺寸，一個重點一行：衣服每個尺寸一行「S：衣長 60、胸圍 96 公分」，其他一行「尺寸：約寬 8 × …」 */
export function sizeLines(item) {
  const c = chartOf(item);
  if (c) return c.rows.map((r) => `${r.size === "F" ? "單一尺寸" : r.size}：${c.cols.map((k, i) => (r.v[i] ? `${k} ${r.v[i]}` : "")).filter(Boolean).join("、")} 公分`);
  const t = sizeText(sizeOf(item));
  return t ? [`尺寸：${t}`] : [];
}
