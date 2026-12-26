// ZOARÉ app — 我的商城：裝潢能選什麼（純資料和檢查，不碰畫面）
// 小賣家選了什麼，存在 seller.js 的 look；畫面怎麼畫在 face.js，每種風格長怎樣在 css/store.css。
// 這裡的名字、說明都是給小賣家看的白話。

import { isColor } from "../data/palette.js";

/**
 * 整體的樣子：五種印刷品，不是只換顏色。
 *   head  門面怎麼排（face.js 的 HEAD）
 *   star  主打的第一款要不要當封面
 *   cut   去背的商品怎麼放：edge 沿著邊剪下來、留一圈白邊｜dots 壓一層網點影子｜空的＝直接放
 *   sign  招牌字用哪一套（他自己沒選的時候）
 *   group 商品照分類一段一段排
 */
export const STYLES = [
  { id: "cute", name: "小誌", note: "像自己印的小本子：滿版大字、剪下來的商品、+1 貼紙", head: "zine", star: true, cut: "edge", sign: "retro" },
  { id: "mag", name: "雜誌封面", note: "店名當刊頭，主打商品當封面人物", head: "cover", star: true, cut: "dots", sign: "ming" },
  { id: "market", name: "特賣傳單", note: "價格大大的，一格一格框起來", head: "flyer", cut: "", sign: "hei" },
  { id: "mini", name: "選物店", note: "上面一塊淡色，下面留白，商品自己說話", head: "plain", cut: "", sign: "ming" },
  { id: "menu", name: "黑板菜單", note: "粉筆字，品名和價錢用點點連起來", head: "board", cut: "edge", sign: "kai", group: true },
];

/** 招牌字：店名和標題用的字。w＝一個中文字佔幾個字寬（復古那套比較瘦） */
export const SIGNS = [
  { id: "auto", name: "照樣子配" },
  { id: "retro", name: "復古", w: 0.73 },
  { id: "round", name: "圓手寫", w: 1 },
  { id: "ming", name: "明體", w: 1 },
  { id: "kai", name: "楷書", w: 1 },
  { id: "hei", name: "粗黑", w: 1 },
];

/** 商品怎麼排 */
export const LAYOUTS = [
  { id: "two", name: "兩欄", note: "一次看最多" },
  { id: "one", name: "大圖", note: "一款一款慢慢看" },
  { id: "list", name: "清單", note: "品名價格最清楚" },
];

/** 沒有自己的招牌圖時，用店名的字做一個；外框形狀可以選 */
export const SHAPES = [
  { id: "circle", name: "圓形" },
  { id: "soft", name: "圓角" },
  { id: "flower", name: "花朵" },
  { id: "arch", name: "拱門" },
  { id: "burst", name: "星芒" },
  { id: "ticket", name: "票券" },
];

/** 封面圖案：平塗的，用他自己選的顏色畫 */
export const PATTERNS = [
  { id: "plain", name: "素面" },
  { id: "block", name: "色塊" },
  { id: "dots", name: "波點" },
  { id: "stripe", name: "斜條" },
  { id: "check", name: "格紋" },
  { id: "wave", name: "波浪" },
  { id: "ring", name: "圓圈" },
  { id: "confetti", name: "彩紙" },
];

/** 商品按鈕上的字 */
export const WORDS = [
  { id: "plus", name: "喊 +1", short: "+1", note: "開團最常用" },
  { id: "dm", name: "私訊下單", short: "私訊", note: "習慣一個一個聊" },
  { id: "want", name: "我要買", short: "買", note: "像一般網路商店" },
];

/** 店裡有哪幾段、照什麼順序。must＝一定會有，不能關掉 */
export const SECTIONS = [
  { id: "notice", name: "公告", note: "店裡的最新消息" },
  { id: "pick", name: "主打", note: "最想賣的放大給人看" },
  { id: "cats", name: "分類", note: "點一下只看一類" },
  { id: "all", name: "全部商品", note: "一定會有", must: true },
  { id: "how", name: "怎麼買", note: "三步驟，照你的取貨方式寫" },
  { id: "about", name: "關於我們", note: "介紹你的店" },
  { id: "line", name: "聯絡", note: "LINE ID，一鍵複製" },
];

/** 一鍵換風格：整套配好的起點。只換樣子，不動他寫的字和主打商品 */
export const PRESETS = [
  { id: "select", name: "安靜選物", note: "乾淨、有質感", style: "mini", color: "caramel", sign: "auto", pattern: "plain", shape: "circle", layout: "two", word: "want" },
  { id: "macaron", name: "粉紅小誌", note: "滿版大字、剪貼感", style: "cute", color: "sakura", sign: "auto", pattern: "plain", shape: "flower", layout: "two", word: "plus" },
  { id: "story", name: "封面人物", note: "商品上雜誌封面", style: "mag", color: "honey", sign: "auto", pattern: "plain", shape: "soft", layout: "two", word: "dm" },
  { id: "fair", name: "今日特賣", note: "熱鬧、價格最大", style: "market", color: "tomato", sign: "auto", pattern: "block", shape: "burst", layout: "two", word: "plus" },
  { id: "board", name: "巷口黑板", note: "小店門口的菜單", style: "menu", color: "forest", sign: "auto", pattern: "plain", shape: "circle", layout: "list", word: "plus" },
  { id: "soda", name: "藍色手帳", note: "方格紙、圓手寫字", style: "cute", color: "sky", sign: "round", pattern: "check", shape: "arch", layout: "two", word: "want" },
  { id: "library", name: "週末副刊", note: "沉穩、慢慢逛", style: "mag", color: "forest", sign: "auto", pattern: "stripe", shape: "arch", layout: "one", word: "dm" },
  { id: "honey", name: "牛皮紙小攤", note: "溫暖、手作感", style: "market", color: "caramel", sign: "kai", pattern: "ring", shape: "ticket", layout: "list", word: "plus" },
];

/** 字數、個數的上限 */
export const LOOK_LIMIT = { notice: 60, about: 160, featured: 4, mono: 2 };

/** 剛開店的樣子：最安靜的那一套（PRESETS 的第一個），想熱鬧一點再換 */
export const DEFAULT_LOOK = {
  style: "mini", color: "caramel", sign: "auto", layout: "two", word: "plus",
  logo: { mode: "mono", shape: "circle", text: "" },            // mode：mono 用字做｜photo 自己的圖（圖另外存）
  cover: { mode: "pattern", pattern: "plain" },                 // mode：pattern 圖案｜photo 自己的圖（圖另外存）
  sections: SECTIONS.map((s) => ({ id: s.id, on: s.id !== "about" })),
  notice: "", about: "",
  featured: [],                                                 // 主打的商品代號；沒選就自動放最新的幾款
};

const byId = (list, id) => list.find((x) => x.id === id);
export const styleOfLook = (id) => byId(STYLES, id) || STYLES[0];
/** 招牌字：他自己選的；沒選（auto）就照這個樣子配好的 */
export const signOfLook = (look) => byId(SIGNS, look.sign === "auto" || !byId(SIGNS, look.sign) ? styleOfLook(look.style).sign : look.sign);
export const sectionOf = (id) => byId(SECTIONS, id);
export const wordOf = (id) => byId(WORDS, id) || WORDS[0];

/** 照「看得到的字」數，不會把一個表情符號切成一半 */
export const cut = (s, n) => [...String(s ?? "")].slice(0, n).join("");

/** 把裝潢設定修成一定畫得出來的樣子：不認得的選項換回預設、七段一定都在而且各一個、字太長就截短 */
export function fixLook(x) {
  const o = x && typeof x === "object" && !Array.isArray(x) ? x : {}, D = DEFAULT_LOOK;
  const one = (list, id, fallback) => (byId(list, id) ? id : fallback);
  const text = (s, n) => (typeof s === "string" ? cut(s, n) : "");
  const seen = new Set();
  const kept = (Array.isArray(o.sections) ? o.sections : []).filter((s) => s && sectionOf(s.id) && !seen.has(s.id) && seen.add(s.id));
  const sections = [...kept, ...D.sections.filter((s) => !seen.has(s.id))].map((s) => ({ id: s.id, on: !!sectionOf(s.id).must || s.on !== false }));
  const logo = o.logo && typeof o.logo === "object" ? o.logo : {}, cover = o.cover && typeof o.cover === "object" ? o.cover : {};
  return {
    style: one(STYLES, o.style, D.style), color: isColor(o.color) ? o.color : D.color, sign: one(SIGNS, o.sign, D.sign), layout: one(LAYOUTS, o.layout, D.layout), word: one(WORDS, o.word, D.word),
    logo: { mode: logo.mode === "photo" ? "photo" : "mono", shape: one(SHAPES, logo.shape, D.logo.shape), text: text(logo.text, LOOK_LIMIT.mono).trim() },
    cover: { mode: cover.mode === "photo" ? "photo" : "pattern", pattern: one(PATTERNS, cover.pattern, D.cover.pattern) },
    sections, notice: text(o.notice, LOOK_LIMIT.notice), about: text(o.about, LOOK_LIMIT.about),
    featured: [...new Set((Array.isArray(o.featured) ? o.featured : []).filter((id) => typeof id === "string" && id))].slice(0, LOOK_LIMIT.featured),
  };
}

/** 把一段往上（-1）或往下（1）移一格；已經在最邊邊就不動 */
export function moveSection(sections, id, dir) {
  const i = sections.findIndex((s) => s.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= sections.length) return sections;
  const out = [...sections];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
/** 開或關一段；一定要有的那段關不掉 */
export const showSection = (sections, id, on) => sections.map((s) => (s.id === id && !sectionOf(id)?.must ? { ...s, on: !!on } : s));

/** 套一組「一鍵換風格」：只換樣子，寫好的字、主打、哪幾段要開都留著 */
export function withPreset(look, id) {
  const p = byId(PRESETS, id);
  if (!p) return look;
  return { ...look, style: p.style, color: p.color, sign: p.sign, layout: p.layout, word: p.word, logo: { ...look.logo, shape: p.shape }, cover: { ...look.cover, pattern: p.pattern } };
}
/** 現在的樣子剛好是哪一組（有自己調過就不是任何一組） */
export const presetOf = (look) => PRESETS.find((p) => p.style === look.style && p.color === look.color && p.sign === look.sign && p.layout === look.layout && p.shape === look.logo.shape && p.pattern === look.cover.pattern)?.id || "";

/** 招牌上的字：自己填的優先，沒填就用店名第一個字 */
export const monoText = (look, name) => look.logo.text || cut(String(name || "").trim(), 1) || "店";
