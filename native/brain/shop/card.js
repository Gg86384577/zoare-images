// 給 Swift 畫的小零件：商品卡、照片、價格、湊單進度。每一頁都從這裡拿，長相才會一樣。
// 這裡只決定「寫什麼」，規則（價格、門檻、交期）一律用網頁版那一份。
import { hasCut, shotSrc, shotRatio, pageOf } from "../../../app/js/core/shot.js";
import { cardLine, dgTime } from "../../../app/js/data/cardline.js";
import { clothDots } from "../../../app/js/data/cloth.js";
import { dgWhat, listName } from "../../../app/js/data/front.js";
import { priceOf, vipSave, badgeOf, poolView, feeOnly, dgState, dgLimitText } from "../../../app/js/data/rules.js";
import { sizeShort, sizesText } from "../../../app/js/data/size.js";
import { neat, soft, tight } from "../../../app/js/shop/cards.js";
import { stick } from "../../../app/js/core/format.js";
import { liveTier } from "../../../app/js/data/session.js";
import { isFav } from "../../../app/js/data/favs.js";
import { sells } from "../../../app/js/data/sells.js";
import { artSrc } from "../svg.js";

/** 商品要開哪一種商品頁 */
export const routeOf = (item) => (item.line === "daigou" ? "dproduct" : item.line === "women" ? "wproduct" : "product");

/* 手機裡存的照片（自己拍的商品、店的招牌）一張有十幾萬個字：先給 Swift 一個代號，真的要畫了再來拿 */
const held = new Map();
export function light(src) {
  if (!src.startsWith("data:image/") || src.length < 2000) return src;
  let h = 7;
  for (let i = 0; i < src.length; i += 53) h = (h * 31 + src.charCodeAt(i)) >>> 0;
  const ref = `pic:${src.length.toString(36)}-${h.toString(36)}`;
  held.set(ref, src);
  return ref;
}
/** 網址不能到處留的照片（後台的，裡面有老闆的鑰匙）：一樣只給代號 */
export const hide = (name, src) => { const ref = `pic:${name}`; held.set(ref, src); return ref; };
/** 不一定用得到的圖：先給代號，手機真的來拿才畫 */
export const later = (name, make) => { const ref = `pic:${name}`; if (!held.has(ref)) held.set(ref, make); return ref; };
export const picture = ({ ref }) => { const x = held.get(ref); return { src: (typeof x === "function" ? x() : x) || "" }; };

/** 照片：src 圖檔、cut 去了背（直接壓在底色上、有影子）、r 寬高比、pg 放在哪一頁的顏色最清楚 */
export const shot = (item) => ({ src: light(artSrc(shotSrc(item) || "")), cut: hasCut(item), r: Math.round(shotRatio(item) * 1000) / 1000, pg: pageOf(item) });
/** 訂單、購物車的一行只有圖檔（{ id, img }）也可以用 */
export const pic = (x) => (x ? shot(x) : { src: "", cut: false, r: 1, pg: "lemon" });

/** 價格：n 多少錢；沒有標價的寫 words。fee＝這個數字是代購費（不是商品的價錢）；vip＝旁邊提示的 VIP 價（自己就是 VIP、代購、拍賣、不賣方案的 app 不寫） */
export function price(item, { tier = liveTier(), small = false, hint = true } = {}) {
  if (item.quote) return { n: null, words: item.line === "daigou" ? "價格還沒公布" : "私訊報價", vip: null, fee: null };
  const save = !sells() || tier === "vip" || !hint || item.line === "daigou" ? 0 : vipSave(item, { small });
  return { n: priceOf(item, tier, { small }), words: null, vip: save ? priceOf(item, "vip", { small }) : null, fee: feeOnly(item) ? "代購費" : null };
}

/** 徽章：日本現貨／日本預購／韓國現貨／中國現貨／代購；跳樓大拍賣另外標 */
export const badge = (item) => (item.clr ? { k: "hot", t: "跳樓大拍賣" } : (({ kind, text }) => ({ k: kind, t: text }))(badgeOf(item)));

/** 衣服的照片：整張放、不去背也不裁（老闆：商品要全部出來） */
export const gown = (src) => ({ src: light(artSrc(src || "")), cut: false, r: 0.75, pg: "pink" });

/** 換行只換在詞跟詞中間（網頁是 word-break: keep-all）：字跟字之間塞「不要拆」的記號。一段太長的（most 個字以上）就不管，照平常那樣拆 */
const CJK = /[\u3400-\u9fff]/;
export const whole = (text, most = 9) => text.split("\u200b").map((s) => (s.replace(/[^\u3400-\u9fff]/g, "").length > most ? s : [...s].map((c, i, a) => (i && (CJK.test(c) || CJK.test(a[i - 1])) && /[\u3400-\u9fffA-Za-z\d]/.test(c) && /[\u3400-\u9fffA-Za-z\d]/.test(a[i - 1]) ? `\u2060${c}` : c)).join(""))).join("\u200b");
/** 一句話：只在標點、空格後面換行，數字跟單位不拆開（「2 件」不會剩一個「件」在下一行）。一段沒有標點又很長的，照平常那樣拆 */
export const phrase = (text, most = 14) => stick(text).replace(/[\u3400-\u9fffA-Za-z\d]+/g, (s) => whole(s, most)).replace(/(\d)–(?=\d)/g, "$1\u2060–\u2060");
/** 卡片上的品名：整理過、短一點的。完整的名字在 name（唸給看不到畫面的人聽的也是那個） */
const niceOf = (item) => (item.line === "women" ? whole(soft(listName(item))) : phrase(neat(listName(item)), 10));
/** 色點：一個色碼；上半身、袖子不同顏色的是兩個，中間空一格 */
export const dotOf = (css) => ((css || "").match(/#[0-9a-f]{6}/gi) || []).join(" ");

/**
 * 商品卡。女裝：dots 色點、more 還有幾色｜代購：time 現在能不能買（{ text } 或倒數 { at, lead, done }）、what 這是什麼錢、say 還有什麼錢要付、gone 已經結單
 */
export function card(item, { tier, hint = true } = {}) {
  const l = cardLine(item), women = item.line === "women", dg = item.line === "daigou", { dots, more } = women ? clothDots(item.colors) : { dots: [], more: 0 }, [what, note] = dg && !item.quote ? dgWhat(item) : [];
  return {
    id: item.id, route: routeOf(item), line: item.line, name: item.name, nice: niceOf(item), series: item.series || "", shot: women ? gown(item.img) : shot(item), price: price(item, { tier, hint }), badge: badge(item),
    meta: l.text ? tight(l.text) : null, end: l.end || null, size: (women ? sizesText(item.sizes) : sizeShort(item)) || null, fav: isFav(item.id),
    dots: dots.map(dotOf), more, time: dg ? dgTime(item) : null, what: what || null, say: note ? [note, dgLimitText(item)].filter(Boolean).map((s) => phrase(tight(s))).join("・") : null, gone: dg && dgState(item) === "closed",
  };
}

/** 一條湊單進度；沒有這一組就是 null */
export function pool(p) {
  const v = poolView(p);
  return v ? { id: v.id, label: v.label, code: v.label.replace(/^湊單組\s*/, ""), pct: v.pct, text: v.text, target: v.target } : null;
}

/** 一次要買幾個，短的說法：「3 個起」「整箱 48 個」「整盒 10 個」 */
export { unitShort } from "../../../app/js/data/front.js";
