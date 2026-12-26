// 裝潢我的商城：上面兩個小店面是真的店（左邊看門面、右邊看正在改的那一段），點什麼、打什麼，馬上跟著變。
// 五頁：風格（一鍵換風格、整體的樣子）｜顏色｜門面（店名、招牌字、招牌、封面）｜商品（排法、按鈕、主打）｜內容（寫什麼、哪幾段要出現、順序）。
// 改了就存在這台裝置，不用按儲存；整套換掉和恢復原狀都可以復原。能選什麼在 looks.js，店面怎麼畫在 face.js。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { ColorPicker } from "../core/colorpick.js";
import { bump, flip, shake } from "../core/motion.js";
import { openSheet, toast } from "../core/sheet.js";
import { choicesOf as colorsOf } from "../data/prefs.js";
import { isLive } from "../data/session.js";
import { LIMIT, applyPreset, dropPic, listingsView, picOf, resetLook, savePic, seller, setLook, updateStore } from "../data/seller.js";
import { Cover, Mark, MiniFace, hiddenWhy, paintLook, shopNow } from "./face.js";
import { Loading, Seg, Thumb, lightOnly, ready, undoToast } from "./kit.js";
import { PresetRow } from "./lookpick.js";
import { LAYOUTS, LOOK_LIMIT, PATTERNS, PRESETS, SECTIONS, SHAPES, SIGNS, STYLES, WORDS, monoText, moveSection, sectionOf, showSection, signOfLook } from "./looks.js";
import { pickPhoto } from "./photo.js";

const TABS = [{ id: "style", name: "風格" }, { id: "color", name: "顏色" }, { id: "front", name: "門面" }, { id: "goods", name: "商品" }, { id: "text", name: "內容" }];
const LOOK_AT = { style: "all", color: "all", front: "all", goods: "all", text: "notice" };      // 換到哪一頁，右邊的小店面先看哪一段（門面左邊那個一直看得到）
const view = { tab: "style" };

export default function DecorateScreen({ params }) {
  if (!ready()) return Loading("裝潢我的商城");
  if (!seller.get().store.name) {
    return Screen({ title: "裝潢我的商城", back: true, className: "sl", body: html`<div class="section"><div class="empty">${icon("store")}<p class="t-title">還沒開店</p><p class="t-caption">先幫商城取個名字，再來裝潢。</p>
      <button class="btn btn-soft" type="button" @click=${() => nav.tab("mall")}>去開店</button></div></div>` });
  }
  if (TABS.some((t) => t.id === params.tab)) { view.tab = params.tab; delete params.tab; }
  const look = () => seller.get().look, store = () => seller.get().store;
  let stage, panel, left, right, at = LOOK_AT[view.tab], frame = 0, presetRow, picker;

  /* ---------- 上面兩個小店面 ---------- */

  const wide = document.getElementById("device")?.clientWidth || 390, k = Math.min(0.5, (wide - 52) / 2 / 390);
  function paintStage() {
    const shop = shopNow({ samples: true });
    left = MiniFace(shop, k); right = MiniFace(shop, k);
    mount(stage, [left, right]);
    requestAnimationFrame(() => { if (left.isConnected) { left.show("top"); right.show(at); } });
  }
  /** 打字、拉顏色的時候一秒會改很多次：同一格畫面只重畫一次 */
  const later = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; paintStage(); }); };
  const see = (id) => { if (id === "top") return; at = id; right?.show(id); };
  /** 改一個設定：存起來、重畫小店面、右邊捲到相關的那一段 */
  const change = (patch, id) => { setLook(patch); if (id && id !== "top") at = id; paintStage(); };
  /** 整套換掉之後，這一頁的選項也要跟著換；復原也是 */
  const swap = (text, before) => { paintStage(); paintPanel(); undoToast(text, () => { setLook(before); paintStage(); paintPanel(); }, { icon: "check" }); };

  /* ---------- 選一個：有小圖的格子 ---------- */
  const Tiles = (items, value, draw, onPick, label, cls = "") => html`<div class="sl-tiles ${cls}" role="group" aria-label=${label}>${items.map((x) => html`<button class="sl-tile ${x.id === value ? "is-on" : ""}" type="button" aria-pressed=${String(x.id === value)} @click=${(e) => { lightOnly(e.currentTarget); onPick(x.id); }}>
    <span class="sl-tile-pic">${draw(x)}</span><span class="t-name t-strong">${x.name}</span>${x.note ? html`<span class="t-micro t-2">${x.note}</span>` : null}</button>`)}</div>`;
  const Head = (title, note) => html`<div class="col g1"><h2 class="t-title">${title}</h2>${note ? html`<p class="t-caption t-2">${note}</p>` : null}</div>`;

  /* ---------- 風格 ---------- */
  function StylePanel() {
    presetRow = PresetRow({ look: look(), store: store(), onPick: (id) => { const before = applyPreset(id); swap(`換成「${PRESETS.find((p) => p.id === id).name}」`, before); } });
    return html`
      <section class="col g4">${Head("一鍵換風格", "整套換掉：樣子、顏色、封面、排法。你寫的字和主打商品都會留著。")}${presetRow}</section>
      <section class="col g4">${Head("只換整體的樣子", "顏色和其他設定不動。")}
        <div class="choices" role="radiogroup" aria-label="整體的樣子">${STYLES.map((s) => html`<button class="choice ${s.id === look().style ? "is-on" : ""}" type="button" role="radio" aria-checked=${String(s.id === look().style)} @click=${(e) => { lightOnly(e.currentTarget, "aria-checked"); change({ style: s.id }, "all"); presetRow.sync(look()); }}>
          <span class="t-name t-strong">${s.name}</span><span class="t-caption t-2">${s.note}</span></button>`)}</div></section>
      <button class="btn btn-plain sl-reset" type="button" @click=${() => swap("回到一開始的樣子了", resetLook())}>${icon("undo")}回到一開始的樣子</button>`;
  }

  /* ---------- 顏色 ---------- */
  function ColorPanel() {
    picker = ColorPicker({ choices: colorsOf("shop"), value: look().color, label: "商城的顏色", onPick: (id) => { setLook({ color: id }); paintLook(left.face, look()); paintLook(right.face, look()); } });
    return html`<section class="col g4">${Head("商城的顏色", "只換你的商城，不會動到這個 app。字的顏色會自動調到看得清楚。")}${picker}</section>`;
  }

  /* ---------- 門面：店名、招牌、封面 ---------- */

  /** 照片：選好馬上存；存不進去就說原因，原本的不動 */
  function PhotoPick(key, what) {
    let host;
    const paint = () => {
      const url = picOf(key);
      mount(host, html`${url ? html`<img class="sl-pic-now is-${key}" src=${url} alt=${`現在的${what}`}>` : null}
        <button class="btn btn-soft" type="button" @click=${(e) => {
          const b = e.currentTarget;
          pickPhoto(key, { busy: (on) => { b.disabled = on; }, fail: (why) => toast(why, { icon: "alert", ms: 3600 }), done: (img) => {
            const r = savePic(key, img);
            if (!r.ok) { toast(r.why, { icon: "alert", ms: 4200 }); return; }
            paint(); change((l) => ({ [key]: { ...l[key], mode: "photo" } }), "top");
          } });
        }}>${icon("camera")}${url ? "換一張" : `選${what}的照片`}</button>
        ${url ? html`<button class="btn btn-plain" type="button" @click=${() => { dropPic(key); paint(); paintStage(); undoToast("照片拿掉了", () => { savePic(key, url); if (host.isConnected) paint(); paintStage(); }, { icon: "trash" }); }}>拿掉</button>` : null}`);
    };
    const el = html`<div class="col g2"><div class="row g3 wrap" ref=${(x) => { host = x; }}></div><p class="t-caption t-2">照片會自動縮小${isLive() ? "，客人打開你的商城就看得到" : "，只存在這台裝置"}。還沒選照片時，先用${key === "logo" ? "店名的字" : "圖案"}。</p></div>`;
    paint();
    return el;
  }
  function FrontPanel() {
    let nameHint, nameField, logoHost, coverHost, shapes, signs;
    // 每一種招牌字都用他的店名寫一次；店名改了就重寫
    const Signs = () => (signs = Tiles(SIGNS, look().sign, (x) => html`<span class=${`sl-lettering sign-${signOfLook({ ...look(), sign: x.id }).id}`} aria-hidden="true">${[...store().name].slice(0, 4).join("")}</span>`, (id) => change({ sign: id }, "top"), "店名用什麼字", "is-3"));
    // 六種外框都用他自己的字畫出來，看了再選；字改了就重畫
    const Shapes = () => (shapes = Tiles(SHAPES, look().logo.shape, (x) => Mark(shopNow({ look: { ...look(), logo: { ...look().logo, shape: x.id } } })), (id) => change((l) => ({ logo: { ...l.logo, shape: id } }), "top"), "招牌的形狀", "is-3"));
    const Letters = () => html`<div class="field"><label for="dc-mono">招牌上的字</label><input id="dc-mono" class="input" maxlength="4" autocomplete="off" enterkeyhint="done" placeholder=${monoText({ logo: { text: "" } }, store().name)} value=${look().logo.text}
      @input=${(e) => { const text = e.target.value; setLook((l) => ({ logo: { ...l.logo, text } })); later(); shapes.replaceWith(Shapes()); }}><p class="field-hint">一到兩個字；不填就用店名第一個字。</p></div>`;
    const paintLogo = () => mount(logoHost, [look().logo.mode === "photo" ? PhotoPick("logo", "招牌") : Letters(), Shapes()]);
    const paintCover = () => mount(coverHost, look().cover.mode === "photo" ? PhotoPick("cover", "封面")
      : Tiles(PATTERNS, look().cover.pattern, (x) => { const box = html`<span class="store-swatch">${Cover(shopNow({ look: { ...look(), cover: { mode: "pattern", pattern: x.id } } }))}</span>`; paintLook(box, look()); return box; }, (id) => change((l) => ({ cover: { ...l.cover, pattern: id } }), "top"), "封面的圖案", "is-4"));
    const el = html`
      <section class="col g4">${Head("店名", "選一種字，像換一塊招牌。")}
        <div class="field" ref=${(x) => { nameField = x; }}><input class="input" aria-label="店名" maxlength=${LIMIT.name} autocomplete="off" enterkeyhint="done" value=${store().name}
          @input=${(e) => { const v = e.target.value.trim(); nameField.classList.toggle("is-error", !v); nameHint.textContent = v ? `最多 ${LIMIT.name} 個字` : "店名不能空白"; if (v) { updateStore({ name: v }); later(); signs.replaceWith(Signs()); } }}
          @change=${(e) => { if (!e.target.value.trim()) { e.target.value = store().name; nameField.classList.remove("is-error"); nameHint.textContent = "店名不能空白，已經放回原本的名字"; shake(nameField); } }}>
          <p class="field-hint" ref=${(x) => { nameHint = x; }}>最多 ${LIMIT.name} 個字</p></div>${Signs()}</section>
      <section class="col g4">${Head("招牌")}${Seg([{ id: "mono", name: "用字做一個" }, { id: "photo", name: "用自己的圖" }], look().logo.mode, (id) => { change((l) => ({ logo: { ...l.logo, mode: id } }), "top"); paintLogo(); }, "招牌要用什麼")}<div class="col g4" ref=${(x) => { logoHost = x; }}></div></section>
      <section class="col g4">${Head("封面")}${Seg([{ id: "pattern", name: "用圖案" }, { id: "photo", name: "用自己的照片" }], look().cover.mode, (id) => { change((l) => ({ cover: { ...l.cover, mode: id } }), "top"); paintCover(); }, "封面要用什麼")}<div class="col g4" ref=${(x) => { coverHost = x; }}></div></section>`;
    paintLogo(); paintCover();
    return el;
  }

  /* ---------- 商品：排法、按鈕、主打 ---------- */
  const diagram = (id) => html`<span class="sl-dia is-${id}" aria-hidden="true">${Array.from({ length: id === "two" ? 4 : id === "one" ? 1 : 3 }, () => html`<i></i>`)}</span>`;
  function GoodsPanel() {
    let picksHost;
    const paintPicks = () => {
      const views = listingsView(), on = look().featured.map((id) => views.find((v) => v.item.id === id)).filter(Boolean);
      mount(picksHost, html`${on.length ? html`<ul class="list">${on.map((v) => html`<li class="list-row">${Thumb(v.item, "thumb-sm")}<span class="col grow"><span class="t-name clamp-1">${v.item.name}</span><span class="t-caption t-2 num">${v.paused ? "暫停中，客人看不到" : !v.listing.on ? "先不賣，客人看不到" : v.room.left === 0 ? "賣完了，會排到後面" : nt(v.price)}</span></span>
          <button class="icon-btn is-plain" type="button" aria-label=${`不放「${v.item.name}」`} @click=${() => { change((l) => ({ featured: l.featured.filter((x) => x !== v.item.id) }), "pick"); paintPicks(); }}>${icon("x")}</button></li>`)}</ul>` : null}
        <button class="btn btn-soft" type="button" @click=${openPicks}>${icon("plus")}${on.length ? "換主打商品" : "自己挑主打商品"}</button>`);
    };
    function openPicks() {
      const views = listingsView({ onlyOn: true });
      if (!views.length) { toast("先上架商品，才能挑主打", { icon: "alert" }); return; }
      const chosen = new Set(look().featured.filter((id) => views.some((v) => v.item.id === id)));
      let note;
      const say = () => { note.textContent = `已經挑 ${chosen.size} 款，最多 ${LOOK_LIMIT.featured} 款`; };
      const s = openSheet({
        title: "挑主打商品",
        body: html`<p class="t-caption t-2" aria-live="polite" ref=${(x) => { note = x; }}></p><ul class="list">${views.map((v) => html`<li><button class="list-row sl-pick" type="button" aria-pressed=${String(chosen.has(v.item.id))} @click=${(e) => {
          const b = e.currentTarget, id = v.item.id;
          if (!chosen.has(id) && chosen.size >= LOOK_LIMIT.featured) { shake(b); toast(`最多 ${LOOK_LIMIT.featured} 款，先拿掉一款`, { icon: "alert" }); return; }
          if (chosen.has(id)) chosen.delete(id); else chosen.add(id);
          b.setAttribute("aria-pressed", String(chosen.has(id))); say();
        }}>${Thumb(v.item, "thumb-sm")}<span class="col grow"><span class="t-name clamp-1">${v.item.name}</span><span class="t-caption t-2 num">${nt(v.price)}</span></span><i class="sl-pick-box">${icon("check", "ic-xs")}</i></button></li>`)}</ul>`,
        foot: html`<button class="btn btn-dark" type="button" @click=${() => { s.close(); change({ featured: [...chosen] }, "pick"); paintPicks(); }}>選好了</button>`,
      });
      say();
    }
    const el = html`
      <section class="col g4">${Head("商品怎麼排")}${Tiles(LAYOUTS, look().layout, (x) => diagram(x.id), (id) => change({ layout: id }, "all"), "商品怎麼排", "is-3")}</section>
      <section class="col g4">${Head("按鈕上的字", "客人按了會做的事也跟著變。")}<div class="choices" role="radiogroup" aria-label="按鈕上的字">${WORDS.map((w) => html`<button class="choice ${w.id === look().word ? "is-on" : ""}" type="button" role="radio" aria-checked=${String(w.id === look().word)} @click=${(e) => { lightOnly(e.currentTarget, "aria-checked"); change({ word: w.id }, "all"); }}><span class="t-name t-strong">${w.name}</span><span class="t-caption t-2">${w.note}</span></button>`)}</div></section>
      <section class="col g4">${Head("主打商品", `最想賣的放大給人看，最多 ${LOOK_LIMIT.featured} 款。沒挑就自動放最新的三款。`)}<div class="col g3" ref=${(x) => { picksHost = x; }}></div></section>`;
    paintPicks();
    return el;
  }

  /* ---------- 內容：寫什麼、哪幾段要出現、什麼順序 ---------- */
  function TextPanel() {
    let rowsHost;
    const Field = (id, label, value, max, rows, placeholder, put, part) => {
      let n;
      const say = (v) => { n.textContent = `${[...v].length}／${max}`; };
      const box = html`<div class="field"><label for=${`dc-${id}`}>${label}</label>${rows > 1
        ? html`<textarea id=${`dc-${id}`} class="textarea" rows=${rows} maxlength=${max} placeholder=${placeholder} ref=${(x) => { x.value = value; }} @focus=${() => see(part)} @input=${(e) => { put(e.target.value); say(e.target.value); see(part); later(); paintRows(); }}></textarea>`
        : html`<input id=${`dc-${id}`} class="input" maxlength=${max} autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder=${placeholder} value=${value} @focus=${() => see(part)} @input=${(e) => { put(e.target.value); say(e.target.value); see(part); later(); paintRows(); }}>`}
        <p class="field-hint num" ref=${(x) => { n = x; }}></p></div>`;
      say(value);
      return box;
    };
    const Row = (s) => {
      const x = sectionOf(s.id), i = look().sections.findIndex((y) => y.id === s.id), last = SECTIONS.length - 1;
      const why = hiddenWhy(s.id, shopNow({ samples: true }));
      const move = (dir) => { change((l) => ({ sections: moveSection(l.sections, s.id, dir) }), s.id); flip([...rowsHost.children], () => paintRows()); rowsHost.querySelector(`[data-id="${s.id}"] button[data-dir="${dir}"]:not([disabled])`)?.focus({ preventScroll: true }); };
      return html`<li class="sl-part ${s.on ? "" : "is-off"}" data-id=${s.id}>
        <span class="col grow"><span class="t-name t-strong">${x.name}</span><span class="t-micro ${s.on && why ? "t-need" : "t-2"}">${s.on && why ? why : x.note}</span></span>
        <button class="icon-btn is-plain" type="button" data-dir="-1" aria-label=${`${x.name}往上移`} disabled=${i === 0} @click=${() => move(-1)}>${icon("chev-u")}</button>
        <button class="icon-btn is-plain" type="button" data-dir="1" aria-label=${`${x.name}往下移`} disabled=${i === last} @click=${() => move(1)}>${icon("chev-d")}</button>
        ${x.must ? html`<span class="sl-part-must t-micro t-2">一定有</span>` : html`<label class="switch"><input type="checkbox" checked=${s.on} aria-label=${`放「${x.name}」這一段`} @change=${(e) => { const on = e.target.checked; change((l) => ({ sections: showSection(l.sections, s.id, on) }), on ? s.id : "all"); paintRows(); }}><i></i></label>`}
      </li>`;
    };
    const paintRows = () => { const keep = new Map([...rowsHost.children].map((li) => [li.dataset.id, li])); mount(rowsHost, look().sections.map((s) => { const li = Row(s), old = keep.get(s.id); if (!old) return li; old.className = li.className; old.replaceChildren(...li.childNodes); return old; })); };
    const el = html`
      <section class="col g4">${Head("寫給客人看的")}
        ${Field("intro", "一句話介紹", store().intro, LIMIT.intro, 2, "例：日本正版小物，每週開團。", (v) => updateStore({ intro: v }), "top")}
        ${Field("notice", "公告", look().notice, LOOK_LIMIT.notice, 2, "例：週日晚上結單。", (v) => setLook({ notice: v }), "notice")}
        ${Field("about", "關於我們", look().about, LOOK_LIMIT.about, 4, "例：我是小美，專門挑自己也想帶回家的。", (v) => setLook({ about: v }), "about")}
        ${Field("lineId", "LINE ID", store().lineId, LIMIT.lineId, 1, "例：@mei123", (v) => updateStore({ lineId: v.trim() }), "line")}</section>
      <section class="col g4">${Head("哪幾段要出現、照什麼順序", "關掉的客人看不到。按箭頭換順序。")}<ul class="sl-parts" ref=${(x) => { rowsHost = x; }}></ul></section>`;
    paintRows();
    return el;
  }

  /* ---------- 整頁 ---------- */

  const PANEL = { style: StylePanel, color: ColorPanel, front: FrontPanel, goods: GoodsPanel, text: TextPanel };
  /** 重畫這一頁的選項；「一鍵換風格」那排停在原本滑到的地方 */
  const paintPanel = () => { const x = presetRow?.isConnected ? presetRow.scrollLeft : 0; mount(panel, PANEL[view.tab]()); if (x) presetRow.scrollLeft = x; };
  const body = html`
    <div class="sl-deco-top">
      <div class="sl-stage" ref=${(x) => { stage = x; }}></div>
      ${Seg(TABS, view.tab, (id) => { view.tab = id; at = LOOK_AT[id]; right.show(at); paintPanel(); el.scrollEl.scrollTo({ top: 0 }); bump(stage.lastElementChild); }, "裝潢哪裡", "sl-deco-tabs")}
    </div>
    <div class="section sl-deco-panel" ref=${(x) => { panel = x; }}></div>`;
  const el = Screen({ title: "裝潢我的商城", back: true, mast: false, className: "sl sl-deco", body, cta: html`<button class="btn btn-primary btn-lg" type="button" @click=${() => nav.push("storefront")}>${icon("eye")}看客人的畫面</button>` });
  paintStage(); paintPanel();
  return el;
}
