// ZOARÉ app — 我的商城：裝潢能選什麼（純資料和檢查，不碰畫面）
// 小賣家選了什麼，存在 seller.js 的 look；畫面怎麼畫在 face.js，每種風格長怎樣在 css/seller-mall.css。
// 這裡的名字、說明都是給小賣家看的白話。

import { isColor } from "../data/palette.js";

/**
 * 整體的樣子。每一種是一組「版型設定」，不是只換顏色：face.js 把每一欄變成一個 class（head-center、price-tag…），
 * 實際怎麼畫在 css/seller-mall.css。要多一種樣子，在這裡多一行、挑一組設定就好。
 *   mode  底色深淺（字的顏色照這個算，才看得清楚）
 *   head  門面：side 招牌在左、店名在右｜center 招牌置中壓在封面上｜title 大封面配大標題｜sign 遮雨棚掛木牌｜menu 像菜單的抬頭，只有字
 *   photo 商品照：square 正方｜round 圓形｜tall 直幅｜wide 橫幅｜thumb 小圖放旁邊
 *   price 標價：line 一行字｜pill 圓膠囊｜big 大數字放最前面｜tag 價格牌掛在照片上｜dots 品名用點點連到價錢
 *   type  字：thin 細黑體｜round 圓體｜serif 宋體｜heavy 粗黑體｜mono 數字等寬
 *   card  商品卡：open 不加框｜paper 圓角紙卡｜frame 粗框｜rule 細線隔開
 *   grid  排法：even 整齊｜stagger 一高一低｜group 照分類一段一段
 */
export const STYLES = [
  { id: "mini", name: "極簡", note: "留白多，商品自己說話", mode: "light", head: "side", photo: "square", price: "line", type: "thin", card: "open", grid: "even" },
  { id: "cute", name: "可愛", note: "圓圓的照片和標籤", mode: "light", head: "center", photo: "round", price: "pill", type: "round", card: "paper", grid: "even" },
  { id: "mag", name: "雜誌", note: "大標題、直幅照片", mode: "light", head: "title", photo: "tall", price: "big", type: "serif", card: "open", grid: "stagger" },
  { id: "market", name: "市集", note: "遮雨棚、木牌、價格牌", mode: "light", head: "sign", photo: "wide", price: "tag", type: "heavy", card: "frame", grid: "even" },
  { id: "menu", name: "菜單", note: "黑板菜單，一行一款", mode: "dark", head: "menu", photo: "thumb", price: "dots", type: "mono", card: "rule", grid: "group" },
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
  { id: "plus", name: "喊 +1", note: "開團最常用" },
  { id: "dm", name: "私訊下單", note: "習慣一個一個聊" },
  { id: "want", name: "我要買", note: "像一般網路商店" },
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
  { id: "select", name: "選物店", note: "乾淨、有質感", style: "mini", color: "ink", pattern: "plain", shape: "circle", layout: "two", word: "want" },
  { id: "macaron", name: "馬卡龍", note: "粉嫩、甜甜的", style: "cute", color: "sakura", pattern: "dots", shape: "flower", layout: "two", word: "plus" },
  { id: "story", name: "封面故事", note: "大器、像雜誌", style: "mag", color: "wine", pattern: "block", shape: "soft", layout: "one", word: "dm" },
  { id: "fair", name: "週末市集", note: "熱鬧、有人情味", style: "market", color: "tomato", pattern: "check", shape: "burst", layout: "two", word: "plus" },
  { id: "board", name: "巷口黑板", note: "像小店門口的菜單", style: "menu", color: "honey", pattern: "plain", shape: "circle", layout: "list", word: "plus" },
  { id: "soda", name: "薄荷蘇打", note: "清爽、夏天感", style: "cute", color: "mint", pattern: "wave", shape: "arch", layout: "two", word: "want" },
  { id: "library", name: "森林書店", note: "沉穩、慢慢逛", style: "mag", color: "forest", pattern: "stripe", shape: "arch", layout: "two", word: "dm" },
  { id: "honey", name: "蜂蜜攤車", note: "溫暖、手作感", style: "market", color: "honey", pattern: "ring", shape: "ticket", layout: "list", word: "plus" },
];

/** 字數、個數的上限 */
export const LOOK_LIMIT = { notice: 60, about: 160, featured: 4, mono: 2 };

export const DEFAULT_LOOK = {
  style: "mini", color: "ink", layout: "two", word: "plus",
  logo: { mode: "mono", shape: "circle", text: "" },            // mode：mono 用字做｜photo 自己的圖（圖另外存）
  cover: { mode: "pattern", pattern: "plain" },                 // mode：pattern 圖案｜photo 自己的圖（圖另外存）
  sections: SECTIONS.map((s) => ({ id: s.id, on: s.id !== "about" })),
  notice: "", about: "",
  featured: [],                                                 // 主打的商品代號；沒選就自動放最新的幾款
};

const byId = (list, id) => list.find((x) => x.id === id);
export const styleOfLook = (id) => byId(STYLES, id) || STYLES[0];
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
    style: one(STYLES, o.style, D.style), color: isColor(o.color) ? o.color : D.color, layout: one(LAYOUTS, o.layout, D.layout), word: one(WORDS, o.word, D.word),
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
  return { ...look, style: p.style, color: p.color, layout: p.layout, word: p.word, logo: { ...look.logo, shape: p.shape }, cover: { ...look.cover, pattern: p.pattern } };
}
/** 現在的樣子剛好是哪一組（有自己調過就不是任何一組） */
export const presetOf = (look) => PRESETS.find((p) => p.style === look.style && p.color === look.color && p.layout === look.layout && p.shape === look.logo.shape && p.pattern === look.cover.pattern)?.id || "";

/** 招牌上的字：自己填的優先，沒填就用店名第一個字 */
export const monoText = (look, name) => look.logo.text || cut(String(name || "").trim(), 1) || "店";
