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

/** 全形、各種乘號、波浪號都換成同一種，比較好讀；「23-25cm」「23cm~25cm」這種範圍也換成「23~25cm」 */
const plain = (s) => String(s || "").normalize("NFKC").replace(/[×✕✖╳*]/g, "x").replace(/[〜∼]/g, "~").replace(/直径/g, "直徑").replace(/公釐/g, "mm").replace(/公分/g, "cm")
  .replace(/(\d),(\d{3})(?!\d)/g, "$1$2")                                                                              // 1,200mm → 1200mm
  .replace(/(^|[^A-Za-z0-9.])((?:[HWD]\s*)?\d+(?:\.\d+)?)\s*(?:cm|mm)?\s*[-–—~]\s*(\d+(?:\.\d+)?\s*(?:cm|mm))/gi, "$1$2~$3")       // 23-25cm、23cm~25cm → 23~25cm
  .replace(/([HWD]\s*\d+(?:\.\d+)?)\s*\/\s*(?=[HWD]\s*\d)/gi, "$1x")                                                   // H12.5/W10/D5cm → H12.5xW10xD5cm
  .replace(/\s+/g, " ").trim();
/** 印出來的字：括號、加號用全形，範圍用「–」 */
const print = (s) => s.replace(/\(/g, "（").replace(/\)/g, "）").replace(/\+/g, "＋").replace(/(\d)\s*~\s*(\d)/g, "$1–$2").replace(/\s+/g, " ").trim();
/** 公分，最多一位小數；整數就不寫 .0 */
const cm = (n) => Math.round(n * 10) / 10;
/** 小賣家自己填的尺寸最多到幾公分：side＝寬深高，wear＝衣服的尺寸表。超過的當作打錯、不收（表單在格子旁邊講，seller/sizeform.js） */
export const SIZE_MAX = { side: 400, wear: 300 };
/** 填進來的數字：只收真的數字（「12」「12.5」「.5」），「1e2」「0x10」、true 這種不算 */
const numOf = (v) => (typeof v === "number" ? v : typeof v === "string" && /^\s*(?:\d+(?:\.\d*)?|\.\d+)\s*$/.test(v.normalize("NFKC")) ? +v.normalize("NFKC") : NaN);

const N = "(\\d+(?:\\.\\d+)?|\\.\\d+)\\.?", U = "(mm|cm)";
const L1 = "(?:(?:^|[^A-Za-z0-9])([HWD])\\s*)?";      // 最前面的 H／W／D：前面不能黏著英文字或數字（LED、3D、iPad 的 D 不是「深」）
const LX = "(?:([HWD])\\s*)?";                         // 乘號後面的 H／W／D
const UX = `(?:${U}\\s*)?`;                            // 每個數字後面自己帶單位也行（10cm x 5cm x 3cm）
const re = (src, flags = "i") => new RegExp(src, flags);

/** 這一段講的是配件（提把、肩帶、伸縮繩）有多長，不是商品本身多大 */
const PART = /提把|肩帶|背帶|伸縮繩|繩長|鍊長|鏈長/;
/** 尺寸量的是什麼狀態：廠商寫在尺寸後面的括號裡 */
const STATES = [[/パッケージ|含包裝|包裝尺寸/, "含包裝"], [/収納時|收納時/, "收起來的時候"], [/平たい|攤平/, "攤平的時候"], [/帽子込/, "含帽子"], [/セット|整組/, "整組"], [/\d+段階調節|可調/, "可調"]];
/** 只看括號裡的字（「個別包裝」「OPP 袋包裝」是怎麼包、「不含包裝」是沒算包裝，都不是「含包裝的尺寸」）；最前面直接標「包裝」「外盒」的那一組也算 */
function stateOf(part) {
  const notes = [...part.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]).filter((t) => !/不含|不包含|除く/.test(t));
  if (/^\s*(?:包裝|外盒|パッケージ)/.test(part)) notes.push("パッケージ");
  return STATES.find(([k]) => notes.some((t) => k.test(t)))?.[1] || "";
}

const ROUND_H = re(`H\\s*${N}\\s*cm\\s*x\\s*直徑\\s*${N}\\s*cm`);
const SIDES3 = re(`${L1}${N}\\s*${UX}x\\s*${LX}${N}\\s*${UX}x\\s*${LX}${N}\\s*${U}`);
const SIDES2 = re(`${L1}${N}\\s*${UX}x\\s*${LX}${N}\\s*${U}`);
const ROUND = re(`(?:φ|直徑)\\s*${N}\\s*(?:x\\s*([HD])\\s*${N}\\s*)?${U}`);
const SPAN = re(`${N}\\s*~\\s*${N}\\s*${U}`);
const TALL = re(`(?:^|[^A-Za-z0-9])([HWD])\\s*${N}\\s*${U}`);
const ONE_ALL = re(`${N}\\s*${U}`, "gi");
// 「12.0x 4.0x 15.0cm」：三個數字都有一位小數、x 後面空一格。這家型錄固定是「寬 x 深 x 高」（手提包 34 x 12 x 19、毛毯 95 x 1 x 160 對得起來）
const WDH = /^\s*\d+\.\d+x \d+\.\d+x \d+\.\d+cm/;
// 同一家的格式，但第一個數字前面被切掉了（「.3x 0.5x 14.9cm」「2x 0.5x 14.7cm」）：不知道原本是多少，不讀
const CUT = /^\s*(?:\.\d+|\d+)x \d+\.\d+x \d+\.\d+cm/;
/** 範圍前面有寫「長」「全長」的才是長度；什麼都沒寫的（襪子的 22~24）只照抄範圍，不說它是長 */
const lengthy = (part) => /長|丈|高さ/.test(part.replace(/身長|身高/g, ""));
/** 規格自己就寫了「腳長」的 */
const FOOT_SPEC = /腳長|足長|腳掌長/;

const real = (...n) => n.every((x) => x > 0 && x <= 400);          // 0 是沒填；超過 4 公尺一定是讀錯
const times = (u) => (/mm/i.test(u) ? 0.1 : 1);

/** 一段文字裡的尺寸。讀不到回 null；一組好幾件、每件不一樣大的，第二件以後放在 also */
export function parseSize(text) {
  if (typeof text !== "string") return null;
  const all = plain(text);
  if (!/\d/.test(all)) return null;
  // 「・」「｜」隔開的一段一段看，第一段讀得到的就是；講提把、肩帶的跳過
  for (const part of all.split(/[・|]/)) {
    if (PART.test(part)) continue;
    const got = part.replace(/(cm|\))[\s/]+(?=(?:包裝|外盒|パッケージ|本體|本体|商品)?\s*H\s*\d)/gi, "$1\n").split("\n").map(readOne).filter(Boolean);
    if (got.length) return got.length > 1 ? { ...got[0], also: got.slice(1) } : got[0];
  }
  return null;
}

function readOne(part) {
  if (CUT.test(part) && !WDH.test(part)) return null;
  const about = /約/.test(part), state = stateOf(part);
  // 四捨五入後是 0 的那一邊（0.4mm 厚）不寫；主要的數字沒了就整組不算
  const done = (x) => {
    const out = {};
    for (const [k, v] of Object.entries(x)) {
      if (typeof v === "number") { if (cm(v) > 0) out[k] = cm(v); }
      else if (Array.isArray(v)) { if (v.some((n) => !(cm(n) > 0))) return null; out[k] = v.map(cm); }
      else out[k] = v;
    }
    const ok = "dia" in x ? out.dia : "lo" in x ? out.lo && out.hi > out.lo : "len" in x ? out.len : out.box || out.w || out.d || out.h;
    return ok ? { ...out, ...(about ? { about } : {}), ...(state ? { state } : {}) } : null;
  };
  let m = ROUND_H.exec(part);
  if (m) return real(+m[1], +m[2]) ? done({ dia: +m[2], h: +m[1] }) : null;
  m = SIDES3.exec(part);
  if (m) {
    const v = [[m[2], m[3]], [m[5], m[6]], [m[8], m[9]]].map(([n, u]) => +n * times(u || m[9])), letters = [m[1], m[4], m[7]];
    if (WDH.test(part)) return real(v[0], v[2]) ? done({ w: v[0], d: v[1], h: v[2] }) : null;      // 厚度 0＝平的東西（貼紙），done 會把 0 拿掉
    return real(...v) ? sides(letters, v, ["w", "d", "h"], done) : null;
  }
  m = ROUND.exec(part);
  if (m) {
    const k = times(m[4]), dia = +m[1] * k, t = m[3] ? +m[3] * k : 0;
    return real(dia) ? done(t ? { dia, [m[2].toLowerCase()]: t } : { dia }) : null;
  }
  m = SIDES2.exec(part);
  if (m) { const v = [+m[2] * times(m[3] || m[6]), +m[5] * times(m[6])]; return real(...v) ? sides([m[1], m[4]], v, ["h", "w", "d"], done) : null; }
  const sit = /座高|坐高/.test(part);
  m = SPAN.exec(part);
  if (m) {
    const k = times(m[3]), lo = +m[1] * k, hi = +m[2] * k, foot = FOOT_SPEC.test(part);
    if (!real(lo, hi) || hi <= lo) return null;                              // 「24~22」寫反了、超過 4 公尺：不讀
    return done({ lo, hi, ...(sit ? { sit } : foot ? { foot } : !state && !lengthy(part) ? { fit: true } : {}) });
  }
  m = TALL.exec(part);
  if (m) return real(+m[2] * times(m[3])) ? done({ [m[1].toLowerCase()]: +m[2] * times(m[3]) }) : null;
  for (m of part.matchAll(ONE_ALL)) {
    const before = part.slice(0, m.index), len = +m[1] * times(m[2]);
    if (/\d,$/.test(before)) return null;                                  // 「12,5cm」：分不出是 12.5 還是「12 和 5」，不讀
    if (/[A-Za-z]\d*-\s*$/.test(before)) continue;                         // 「KT-25cm」：黏在型號後面的，不是尺寸
    if (!real(len) || len < 0.3) continue;                                  // 0.5mm、2mm：筆芯、線的粗細，不是商品多大
    return done(sit ? { h: len, sit } : { len });
  }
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
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const out = {};
  for (const k of ["w", "d", "h"]) { const n = numOf(x[k]); if (n > 0 && n <= SIZE_MAX.side && cm(n) > 0) out[k] = cm(n); }
  return Object.keys(out).length ? out : null;
}

const FOOT = /襪|鞋/;
/** 名字裡有「襪」「鞋」，但其實是襪子造型的吊飾、鞋帶、鞋盒：那個範圍不是腳長 */
const NOT_FOOT = /造型|吊飾|掛飾|掛件|鑰匙圈|收納|鞋帶|鞋盒|鞋拔|鞋架|鞋櫃|鞋刷|襪夾/;
/** 品名裡的數字是在講「給多大的東西用」，不是商品自己多大（「娃衣 20cm 娃娃用」「適用 15~20cm」） */
const FOR_OTHER = /(?:適用|適合|對應|対応)[^,，、]{0,8}\d|\d\s*(?:cm|mm)\s*(?:的)?(?:娃|公仔用|玩偶用|專用|対応|對應)/i;
const most = (s) => Math.max(0, ...[s.w, s.d, s.h, s.len, s.dia, s.hi, ...(s.box || [])].filter(Boolean));

function readItem(item) {
  let s = parseSize(item.spec);
  // 規格沒寫才看品名。小賣家自己的商品不看品名（他有自己的尺寸欄可以填）；品名裡太小的數字是筆芯粗細、方格大小（0.5mm、5MM），不算
  if (!s && !item.own && typeof item.name === "string" && !FOR_OTHER.test(plain(item.name))) { s = parseSize(item.name); if (s && most(s) < 1.5) s = null; }
  if (s && s.fit && FOOT.test(item.name || "") && !NOT_FOOT.test(item.name || "") && s.lo >= 5 && s.hi <= 32 && s.hi - s.lo <= 8) { s = { ...s, foot: true }; delete s.fit; }      // 襪子、鞋子寫的範圍是「適合腳長」
  return s;
}

const cache = new WeakMap();
/** 商品多大（公分）。先看填好的、再看規格、最後看品名有沒有寫；衣服看尺寸表，不看這個 */
export function sizeOf(item) {
  if (!item) return null;
  if (item.dim) return item.dim;                 // 客人點連結看到的店：尺寸是店家那邊讀好、整理過才送來的（data/malldoc.js 的 fixDim）
  if (item.size) return fixSize(item.size);
  if (item.line === "women") return null;
  const had = cache.get(item);
  if (had && had.spec === item.spec && had.name === item.name) return had.s;      // 同一個商品後來改了規格或品名，要重讀
  const s = readItem(item);
  cache.set(item, { spec: item.spec, name: item.name, s });
  return s;
}

/** 平的東西（貼紙、徽章、毛毯）：深度很小，叫「厚」比較對 */
const thin = (s) => s.d && s.w && s.h && s.d <= 1.5 && s.d * 4 <= Math.min(s.w, s.h);

/** 一個尺寸拆成一格一格的數字：[["寬", 8], ["深", 5], ["高", 12]]；一條長度就只有一格 */
export function sizeParts(s) {
  if (!s) return [];
  if (s.lo) return s.hi ? [[s.foot ? "腳長" : s.sit ? "坐高" : s.fit ? "" : "長", `${s.lo}–${s.hi}`]] : [];
  if (s.dia) return [["直徑", s.dia], ...(s.h ? [["高", s.h]] : []), ...(s.d ? [["厚", s.d]] : [])];
  if (s.len) return [["長", s.len]];
  if (s.box) return s.box.filter(Boolean).map((n) => ["", n]);
  const long = thin(s) && s.h >= 40;                                    // 毛毯、浴巾：寫「長」，不寫「高」
  return [["寬", s.w], [thin(s) ? "厚" : "深", s.d], [s.sit ? "坐高" : long ? "長" : "高", s.h]].filter(([, n]) => n);
}

/** 「約寬 8 × 深 5 × 高 12 公分」「約 18 公分」「坐高約 27 公分」；一個數字都沒有就是空的，不會印出「約 公分」 */
export function sizeText(s) {
  if (!s) return "";
  const one = (x) => {
    const p = sizeParts(x), tail = x.state ? `（${x.state}）` : "";
    if (!p.length) return "";
    if (x.foot) return `適合腳長 ${p[0][1]} 公分`;
    if (x.fit) return `${p[0][1]} 公分`;                                    // 廠商只寫了範圍、沒寫量哪裡：照抄，不說它是長
    if (x.lo) return `${p[0][0]}約 ${p[0][1]} 公分${tail}`;
    if (p.length === 1) return `${p[0][0] === "長" ? "" : p[0][0]}約 ${p[0][1]} 公分${tail}`;
    return `約${p.map(([k, n]) => (k ? `${k} ${n}` : ` ${n}`)).join(" ×")} 公分${tail}`.replace(/ ×(?! )/g, " × ");
  };
  return [s, ...(s.also || [])].map(one).filter(Boolean).join("；");
}

/** 最長的那一邊幾公分：分大小、比大小都看這個 */
export const longest = (s) => (s && !s.foot && !s.fit ? most(s) : 0);

/**
 * 正面看過去多寬、多高（公分），畫在方格紙上用。ratio＝照片的寬高比：只知道一個長度時，另一邊照照片的比例算。
 * 回傳 { w, h, show: "wh"｜"w"｜"h"｜"" }：show 是「真的量過、可以標數字」的那幾邊
 */
export function faceOf(s, ratio = 1) {
  if (!s || s.foot || s.fit) return null;
  if (!(Number.isFinite(ratio) && ratio >= 0.1 && ratio <= 10)) ratio = 1;      // 照片還沒載好、或比例怪怪的：當成正方形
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
  // 挑最顯眼的那一邊（寬、高一樣就寫高）；毛毯寫「長」；只量了深的就寫深
  const p = sizeParts(s), face = p.filter(([k]) => k !== "深" && k !== "厚").sort((a, b) => b[1] - a[1] || (a[0] === "寬" ? 1 : -1))[0] || p[0];
  return face ? `${face[0]} ${face[1]} cm` : "";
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
/** 量「一圈」或寬度的地方：廠商常寫範圍（腰圍 64~80，鬆緊腰）。表上放小的那個數字，下面照抄整個範圍；衣長、袖長寫範圍就不知道是哪個了，不讀 */
const AROUND = /圍|寬|下擺|褲口/;
const WEAR = `(${PLACES.join("|")})\\s*:?\\s*約?\\s*(\\d+(?:\\.\\d+)?)\\s*(?:cm)?(?:\\s*[-~]\\s*(\\d+(?:\\.\\d+)?)\\s*(?:cm)?)?(?:\\s*\\(彈性至\\s*(\\d+(?:\\.\\d+)?)\\))?`;
const NO_WEAR = { got: [], spans: [] };

/**
 * 規格文字裡「衣長74 胸圍146」這種：讀得準的收進 got（{ k 量哪裡, n 幾公分, to 範圍寫到幾, up 可以撐到幾 }），spans 是它們在字裡的位置（規格表要把這幾段拿掉）。
 * 讀不準的不收、原文留著給客人自己看：單位是吋或尺的、「80/85」兩個數字的、衣長寫範圍的、超過 3 公尺的。
 * 同一個地方出現兩次（兩件一套、或一行寫了好幾個尺寸）排不成一列，整組都不收。
 */
function wearOf(text) {
  const got = [], spans = [];
  for (const m of text.matchAll(new RegExp(WEAR, "g"))) {
    const [all, k, n, hi, up] = m, end = m.index + all.length, v = +n;
    if (/^\s*(?:吋|英吋|inch|in\b|"|尺|寸|\/\s*\d)/i.test(text.slice(end, end + 8))) continue;
    if (hi && !(AROUND.test(k) && +hi > v && +hi <= 300)) continue;
    if (v > 300) continue;
    spans.push([m.index, end]);
    if (v > 0) got.push({ k, n: cm(v), to: hi ? cm(+hi) : 0, up: up ? cm(+up) : 0 });      // 0 是廠商沒填：不收，也不留在說明裡
  }
  return new Set(got.map((x) => x.k)).size === got.length ? { got, spans } : NO_WEAR;
}
/** 只有女裝的規格文字會寫成這樣；別的商品（娃衣的「衣長 12cm」）不當成衣服的尺寸表 */
const wearFor = (item, text) => (item?.line === "women" && typeof text === "string" ? wearOf(text) : NO_WEAR);

/** 存好的尺寸表 → 整理過的；一格數字都沒有就回 null。欄名、尺寸名不是字的、重複的都拿掉 */
export function fixChart(c, sizes) {
  if (!c || !Array.isArray(c.cols) || !Array.isArray(c.rows)) return null;
  const cols = [], at = [];                                                 // at＝留下來的欄是原本的第幾欄
  c.cols.forEach((x, i) => { const t = typeof x === "string" ? x.trim().slice(0, 6) : ""; if (t && !cols.includes(t) && cols.length < 6) { cols.push(t); at.push(i); } });
  const seen = new Set();
  const sold = Array.isArray(sizes) && sizes.length ? sizes.map((x) => String(x).trim()) : null;
  const rows = c.rows.filter((r) => r && (typeof r.size === "string" || typeof r.size === "number") && String(r.size).trim() && (!sold || sold.includes(String(r.size).trim())))
    .map((r) => ({ size: String(r.size).trim().slice(0, 12), v: at.map((i) => { const n = numOf(r.v?.[i]); return n > 0 && n <= SIZE_MAX.wear && cm(n) > 0 ? cm(n) : null; }) }))
    .filter((r) => r.v.some(Boolean) && !seen.has(r.size) && seen.add(r.size));
  const keep = cols.map((_, i) => rows.some((r) => r.v[i]));
  const to = Array.isArray(c.to) ? at.map((i) => { const n = numOf(c.to[i]); return n > 0 && n <= SIZE_MAX.wear ? cm(n) : 0; }).filter((_, i) => keep[i]) : [];      // 廠商寫範圍的那幾欄（chartOf 讀出來的）跟著留
  return rows.length ? { cols: cols.filter((_, i) => keep[i]), rows: rows.map((r) => ({ ...r, v: r.v.filter((_, i) => keep[i]) })), ...(to.some(Boolean) ? { to } : {}) } : null;
}

/** 這件衣服的尺寸表：有存好的表就用表；規格裡寫「衣長74 胸圍146」的讀成一列 */
export function chartOf(item) {
  if (!item) return null;
  if (item.chart) return fixChart(item.chart, item.sizes);
  const got = [...wearFor(item, plain(item.spec)).got];
  if (!got.length || item.sizes?.length > 1) return null;                 // 有好幾個尺寸卻只有一組數字：不知道是哪一號的，不能亂套
  got.sort((a, b) => PLACES.indexOf(a.k) - PLACES.indexOf(b.k));
  const note = [...got.filter((x) => x.up).map((x) => `${x.k}可以撐到 ${x.up} 公分`), ...got.filter((x) => x.to).map((x) => `${x.k}廠商寫 ${x.n}–${x.to} 公分`)];
  return { cols: got.map((x) => x.k), rows: [{ size: item.sizes?.[0] || "F", v: got.map((x) => x.n) }],
    ...(got.some((x) => x.to) ? { to: got.map((x) => x.to) } : {}), ...(note.length ? { note: note.join("、") } : {}) };
}

/* ---------- 規格表 ---------- */

// 批發條件、備貨天數寫在別的地方了，規格表不要再出現（「盲盒不保證整盒齊款」「隨機出貨」客人要知道，會留著）
const NOISE = /批發|叫貨|整箱|一箱|專區|拍賣|售完為止|滿\s*\d+\s*[件個]|\d\s*[件個]起|起訂|起批|最低訂購|拆賣|混搭|湊|進貨|廠商|會員價|VIP|在庫|備貨|到台|\d\s*月出貨|單品條碼/i;
const STUFF = "聚酯纖維|壓克力纖維|彈性纖維|中空纖維|壓克力|PVC|PU|PP|PET|EVA|ABS|矽膠|合成皮革|皮革|燈芯絨|馬口鐵|尼龍|鴨絨|羽絨|羊毛|磁鐵|鐵|金屬|棉|紙|面料|塑膠|玻璃|陶瓷|不鏽鋼";
const MATERIAL = new RegExp(`^(透明|果凍感|亮面|仿|\\d+)*\\s*(${STUFF})|(${STUFF})(面料|\\s*\\d|$)|(面料|纖維|覆膜)`);
const PACK = /紙卡|盒裝|吊卡|袋裝|個別包裝|OPP\s*袋|[袋盒]包裝/;
// 一段字裡的尺寸（要整段拿掉，因為已經讀過、另外排好了）
const DIMS = new RegExp("(?:カップ口)?(?:本體|本体|全長|座高|坐高|長さ|高さ)?\\s*約?\\s*(?:[HWD]|φ|直徑)?\\s*(?:\\d+(?:\\.\\d+)?|\\.\\d+)\\.?\\s*(?:cm|mm)?(?:\\s*[x~]\\s*(?:[HWD]|直徑)?\\s*(?:\\d+(?:\\.\\d+)?|\\.\\d+)\\.?\\s*(?:cm|mm)?)*(?:\\s*\\([^)]*\\))?", "gi");
const isDims = (x) => /(mm|cm)/i.test(x);
/** 把尺寸那幾個字拿掉。「LED 5cm」的 D 是品名的一部分，要留著 */
const cutDims = (text) => text.replace(DIMS, (x, at, whole) => (!isDims(x) ? x : /^[HWD]/i.test(x) && /[A-Za-z0-9]/.test(whole[at - 1] || "") ? `${x[0]}\n` : "\n"));
/** 拿掉尺寸以後剩下的空殼（「本體」「（）」「x」）：不用印 */
const HUSK = new RegExp(`^(?:尺寸|サイズ|大小|規格|商品|本體|本体|包裝尺寸|包裝|外盒|パッケージ|全長|高さ?|寬|長さ?|深|厚|幅|奥行|腳長|足長|腳掌長|${PLACES.join("|")}|x|[/()（）:：~–-]|\\s)+$`, "i");
/** 廠商沒填、填錯的尺寸（全部是 0、前面被切掉、超過 4 公尺）：不是給客人看的資料，直接拿掉 */
function junk(raw) {
  if (!/\d\s*(?:cm|mm)/i.test(raw)) return false;
  const n = (raw.match(/\d+(?:\.\d+)?|\.\d+/g) || []).map(Number);
  return CUT.test(raw) || n.every((x) => x === 0) || n.some((x) => x > 4000) || (n.some((x) => x > 400) && !/mm/i.test(raw));
}

/** 規格文字拆成一段一段：拿掉已經讀成尺寸的那一段和批發條件，剩下的分成材質、配件長度、包裝、說明。讀不懂的尺寸照廠商原文留在說明，不會只留半截 */
function pieces(item) {
  const out = { material: [], part: [], pack: [], more: [], vol: [] };
  const put = (x) => {
    const t = print(x.replace(/^[\s,，、/;；]+|[\s,，、/;；]+$/g, "")).replace(/^（([^（）]+)）$/, "$1");      // 整段只剩一個括號：括號不用留
    if (!t || NOISE.test(t) || HUSK.test(t)) return;
    const two = /^(\S+)\s+(.+)$/.exec(t);                               // 「矽膠 紙卡」「ABS 紙盒裝」：前面是材質、後面是包裝
    if (two && PACK.test(two[2]) && !PACK.test(two[1])) { put(two[1]); out.pack.push(two[2]); return; }
    if (PACK.test(t) && !/^附/.test(t)) out.pack.push(t.replace(/^包裝\s*[:：]\s*/, "")); else if (MATERIAL.test(t) && !/^附|貼紙|小包|吊牌|[＋]/.test(t)) out.material.push(t); else out.more.push(t);
  };
  const all = typeof item?.spec === "string" ? plain(item.spec) : "";
  const wear = wearFor(item, all);
  if (wear.got.length && item.sizes?.length > 1 && !item.chart) out.more.push(`${wear.got.map((x) => `${x.k} ${x.n}`).join("、")} 公分（廠商沒寫是哪個尺寸量的）`);      // 排不成表，至少寫出來
  let shown = !item?.size && item?.line !== "women" && !!parseSize(all);      // 「尺寸」那一列是不是從規格讀來的：是的話，讀到的那一段要拿掉，免得寫兩次
  for (const raw of all.split(/[・|]/)) {
    if (!raw.trim() || NOISE.test(raw)) continue;
    if (PART.test(raw) && /\d/.test(raw)) { out.part.push(partText(raw)); continue; }
    const vol = /^\s*(?:容量\s*)?約?\s*(\d+(?:\.\d+)?)\s*(ml|毫升|l|公升)\s*$/i.exec(raw);
    if (vol) { out.vol.push(`${vol[1]} ${/^(l|公升)$/i.test(vol[2]) ? "公升" : "毫升"}`); continue; }
    let rest = raw;
    if (wear.spans.length) for (const [a, b] of [...wearOf(raw).spans].reverse()) rest = `${rest.slice(0, a)}\n${rest.slice(b)}`;      // 整段讀不成表的（同一個地方寫兩次），原文留著
    if (shown && parseSize(raw)) { shown = false; rest = cutDims(rest); } else if (junk(raw)) rest = cutDims(rest);
    rest.split("\n").forEach(put);
  }
  return out;
}
/** 「肩帶 580~1100mm 可調」→「肩帶 58–110 公分，可調」 */
const partText = (x) => print(x.replace(re(`${N}\\s*~\\s*${N}\\s*${U}`, "gi"), (_, a, b, u) => `${cm(a * times(u))}–${cm(b * times(u))} 公分`)
  .replace(re(`${N}\\s*${U}`, "gi"), (_, a, u) => `${cm(a * times(u))} 公分`).replace(/約\s*/g, "約 ").replace(/公分\s*可調/, "公分，可調"));

/**
 * 規格表的每一列：[["尺寸", "約寬 8 × …"], ["材質", …], ["配件長度", …], ["包裝", …], ["說明", …]]，沒有的不會出現。
 * 衣服的尺寸另外排成表（chartOf），這裡不重複。
 */
export function specRows(item) {
  const p = pieces(item), join = (list) => [...new Set(list.filter(Boolean))].join("、");
  return [["尺寸", sizeText(sizeOf(item))], ["容量", join(p.vol)], ["材質", join([item?.material, ...p.material])], ["配件長度", join(p.part)], ["包裝", join(p.pack)], ["說明", join(p.more)]].filter((r) => r[1]);
}

/** 貼文用的尺寸，一個重點一行：衣服每個尺寸一行「S：衣長 60、胸圍 96 公分」，其他一行「尺寸：約寬 8 × …」（有尺寸可選的寫「大小：…」） */
export function sizeLines(item) {
  const c = chartOf(item);
  if (c) return c.rows.map((r) => `${r.size === "F" ? "單一尺寸" : r.size}：${c.cols.map((k, i) => (r.v[i] ? `${k} ${r.v[i]}${c.to?.[i] ? `–${c.to[i]}` : ""}` : "")).filter(Boolean).join("、")} 公分`);
  const t = sizeText(sizeOf(item));
  return t ? [`${item.sizes?.length ? "大小" : "尺寸"}：${t}`] : [];                // 有「尺寸：S、M」可以選的商品，量出來的大小叫「大小」，兩行才不會撞名
}
