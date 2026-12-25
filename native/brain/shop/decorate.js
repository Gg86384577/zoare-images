// 裝潢我的商城：上面兩個小店面是真的店（左邊看門面、右邊看正在改的那一段），下面五頁：風格｜顏色｜門面｜商品｜內容。
// 能選什麼在 app/js/seller/looks.js，店面怎麼畫在 face.js。改了就存；整套換掉、拿掉照片都可以復原。
import { nt } from "../../../app/js/core/format.js";
import { toast } from "../../../app/js/core/sheet.js";
import { choicesOf } from "../../../app/js/data/prefs.js";
import { isLive } from "../../../app/js/data/session.js";
import { LIMIT, applyPreset, dropPic, listingsView, picOf, resetLook, savePic, seller, setLook, updateStore } from "../../../app/js/data/seller.js";
import { hiddenWhy, shopNow } from "../../../app/js/seller/face.js";
import { LAYOUTS, LOOK_LIMIT, PATTERNS, PRESETS, SECTIONS, SHAPES, SIGNS, STYLES, WORDS, monoText, moveSection, sectionOf, showSection, signOfLook } from "../../../app/js/seller/looks.js";
import { artFor, face, inkOf, markOf } from "./face.js";
import { light } from "./card.js";
import { thing } from "./mallkit.js";

const TABS = [["style", "風格"], ["color", "顏色"], ["front", "門面"], ["goods", "商品"], ["text", "內容"]].map(([id, name]) => ({ id, name }));
const AT = { text: "notice" };                                     // 換到哪一頁，右邊的小店面先看哪一段（沒寫的看商品）
const picNote = (key) => `照片會自動縮小${isLive() ? "，客人打開你的商城就看得到" : "，只存在這台裝置"}。還沒選照片時，先用${key === "logo" ? "店名的字" : "圖案"}。`;
const photoOf = (key) => { const url = picOf(key); return url ? light(url) : null; };

const opt = ({ id, name, note }) => ({ id, name, text: note });
/** 這款現在客人看得到嗎；看得到就寫價格 */
const pickSay = (v) => (v.paused ? "暫停中，客人看不到" : !v.listing.on ? "先不賣，客人看不到" : v.room.left === 0 ? "賣完了，會排到後面" : nt(v.price));

const PAGE = {
  style: (look) => ({ style: { at: look.style, list: STYLES.map(opt) } }),
  color: (look) => ({ color: { at: look.color, list: choicesOf("shop") } }),
  front: (look, store) => ({ front: {
    name: store.name, max: LIMIT.name, letters: [...store.name].slice(0, 4).join(""), sign: look.sign, signs: SIGNS.map((x) => ({ id: x.id, name: x.name, cut: signOfLook({ ...look, sign: x.id }).id })),
    logo: { mode: look.logo.mode, pic: photoOf("logo"), note: picNote("logo") }, mono: look.logo.text, monoMax: LOOK_LIMIT.mono, monoPlace: monoText({ logo: { text: "" } }, store.name), shape: look.logo.shape,
    shapes: SHAPES.map((x) => ({ id: x.id, name: x.name, mark: markOf(shopNow({ look: { ...look, logo: { ...look.logo, shape: x.id } } })) })),
    cover: { mode: look.cover.mode, pic: photoOf("cover"), note: picNote("cover") }, pattern: look.cover.pattern, paper: inkOf(look.color).c, rays: look.style === "market" ? inkOf(look.color).cT : null,
    patterns: PATTERNS.map((x) => ({ id: x.id, name: x.name, art: artFor(x.id, look.style, look.color) })),
  } }),
  goods: (look) => {
    const views = listingsView(), on = look.featured.map((id) => views.find((v) => v.item.id === id)).filter(Boolean), can = listingsView({ onlyOn: true });
    return { goods: {
      layout: look.layout, layouts: LAYOUTS.map(opt), word: look.word, words: WORDS.map(opt), most: LOOK_LIMIT.featured,
      picks: on.map((v) => ({ ...thing(v.item), say: pickSay(v) })), can: can.map((v) => ({ ...thing(v.item), say: nt(v.price) })),
    } };
  },
  text: (look, store) => {
    const shop = shopNow({ samples: true });
    return { text: {
      intro: store.intro || "", notice: look.notice, about: look.about, lineId: store.lineId || "", max: { intro: LIMIT.intro, notice: LOOK_LIMIT.notice, about: LOOK_LIMIT.about, lineId: LIMIT.lineId },
      parts: look.sections.map((s, i) => { const x = sectionOf(s.id), why = s.on ? hiddenWhy(s.id, shop) : ""; return { id: s.id, name: x.name, note: why || x.note, warn: !!why, on: s.on, must: !!x.must, first: i === 0, last: i === SECTIONS.length - 1 }; }),
    } };
  },
};

/** 小店面。most：縮圖看不到那麼下面，商品放幾款就好 */
export const decoFace = () => ({ face: seller.get().store.name ? face({ samples: true, most: 6 }) : null });
export function decorate({ tab = "style" } = {}) {
  const { store, look } = seller.get(), at = PAGE[tab] ? tab : "style", none = { style: null, color: null, front: null, goods: null, text: null };
  return store.name ? { has: true, tabs: TABS, at, see: AT[at] || "all", ...none, ...PAGE[at](look, store) } : { has: false, tabs: TABS, at, see: "all", ...none };
}

const undo = (text, icon, run) => toast(text, { icon, action: "復原", onAction: run, ms: 5200 });
const swap = (text, before) => { undo(text, "check", () => setLook(before)); return null; };
/** 選一個就換的那些：代號 → 要改 look 的哪裡 */
const SET = {
  style: (v) => ({ style: v }), color: (v) => ({ color: v }), sign: (v) => ({ sign: v }), layout: (v) => ({ layout: v }), word: (v) => ({ word: v }),
  logoMode: (v) => (l) => ({ logo: { ...l.logo, mode: v } }), shape: (v) => (l) => ({ logo: { ...l.logo, shape: v } }), mono: (v) => (l) => ({ logo: { ...l.logo, text: v } }),
  coverMode: (v) => (l) => ({ cover: { ...l.cover, mode: v } }), pattern: (v) => (l) => ({ cover: { ...l.cover, pattern: v } }), notice: (v) => ({ notice: v }), about: (v) => ({ about: v }),
};
export const decorateActs = {
  /** 一鍵換風格；回到一開始的樣子 */
  lookPreset: ({ id }) => { const p = PRESETS.find((x) => x.id === id); return p ? swap(`換成「${p.name}」`, applyPreset(id)) : null; },
  lookReset: () => swap("回到一開始的樣子了", resetLook()),
  lookSet: ({ key, value }) => { if (Object.hasOwn(SET, key)) setLook(SET[key](String(value ?? ""))); return null; },
  /** 店名、一句話介紹、LINE ID：邊打邊存。店名空的先不存，等他打完 */
  lookStore: ({ key, text = "" }) => {
    const v = key === "intro" ? text : text.trim();
    if (!["name", "intro", "lineId"].includes(key) || (key === "name" && !v)) return { ok: false };
    if (v !== (seller.get().store[key] || "")) updateStore({ [key]: v });
    return { ok: true };
  },
  lookPart: ({ id, on }) => { setLook((l) => ({ sections: showSection(l.sections, id, !!on) })); return null; },
  lookMove: ({ id, dir }) => { setLook((l) => ({ sections: moveSection(l.sections, id, dir < 0 ? -1 : 1) })); return null; },
  lookPicks: ({ ids = [] }) => { setLook({ featured: ids }); return null; },
  /** 招牌、封面的照片：存得進去才換；拿掉可以復原 */
  lookPic: ({ key, url }) => {
    if (key !== "logo" && key !== "cover") return { ok: false, text: "" };
    const r = savePic(key, url);
    if (!r.ok) return { ok: false, text: r.why };
    setLook((l) => ({ [key]: { ...l[key], mode: "photo" } }));
    return { ok: true, text: "" };
  },
  lookPicOff: ({ key }) => { const old = picOf(key); if (old && (key === "logo" || key === "cover")) { dropPic(key); undo("照片拿掉了", "trash", () => savePic(key, old)); } return null; },
};
