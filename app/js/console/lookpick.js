// 調度台 — 換角色：50 種造型、5 種材質、18 色（或自己調），可以隨機，也可以放自己的圖（例如請 ChatGPT 畫的）
// 上面一塊淡色站著現在這隻，下面一格一格挑，選到的那格有黑框。
// bot 和調度員都用這一個面板；選的時候上面那隻馬上跟著變，按「就用這個」才存。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { openSheet, toast } from "../core/sheet.js";
import { retrigger } from "../core/motion.js";
import { ColorPicker } from "../core/colorpick.js";
import { LOOKS, FIG_KINDS, FIG_MATS, getLook, matName, isPic, PIC_SIDE } from "../data/figures.js";
import { BOT_COLORS, FEELS, botColor, customColor, colorName } from "../data/palette.js";
import { Figure, chiefFig } from "./botface.js";

export const TABS = [{ id: "look", name: "角色" }, { id: "mat", name: "材質" }, { id: "color", name: "顏色" }];
const ACTS = ["idle", "work", "wait", "done"];
const any = (xs) => xs[Math.floor(Math.random() * xs.length)];
export const FOLLOW = { id: "", name: "跟著主色" };
/** 現在選的叫什麼：角色的名字、材質・顏色 */
export const wearSay = (d) => (d.pic ? { name: "自己的圖", sub: "" } : { name: getLook(d.look).name, sub: `${matName(d.mat)}・${d.color ? colorName2(d.color) : FOLLOW.name}` });
export const OWN_PIC = { title: "放自己的圖", text: "例如請 ChatGPT 畫的，正方形、去背最好看" };
/** 色票：亮的、深的各印一半 */
const half = (fig) => `linear-gradient(135deg, ${fig[0]} 50%, ${fig[1]} 50%)`;
export const figFor = (color) => (color ? botColor(color).fig : chiefFig(""));

/** 隨機一個：造型盡量不跟別人一樣（avoid＝已經有人用的），顏色三次有一次是自己調的 */
export function randomLook(avoid = []) {
  const free = LOOKS.filter((l) => !avoid.includes(l.id));
  return { look: any(free.length ? free : LOOKS).id, mat: any(FIG_MATS).id, color: Math.random() < 0.34 ? customColor(Math.random() * 360, any(FEELS).id) : any(BOT_COLORS).id, pic: "" };
}

/** 選一張圖 → 切成正方形、縮小，變成可以存起來的字串 */
async function readPic(file) {
  const bmp = await createImageBitmap(file), side = Math.min(bmp.width, bmp.height), c = document.createElement("canvas");
  c.width = c.height = PIC_SIDE;
  const g = c.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, PIC_SIDE, PIC_SIDE);
  bmp.close?.();
  const px = g.getImageData(0, 0, PIC_SIDE, PIC_SIDE).data;
  let clear = false;
  for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { clear = true; break; }
  const webp = c.toDataURL("image/webp", 0.86);                    // iPhone 不會存 webp：改用 jpeg，去背的用 png
  const url = webp.startsWith("data:image/webp") ? webp : clear ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.86);
  if (!isPic(url)) throw new Error("這張圖太大了，換一張試試");
  return url;
}

/**
 * LookSheet({ name, value: { look, mat, color, pic }, follow, avoid, onPick(value) })
 * follow：給調度員用，顏色多一格「跟著主色」。avoid：隨機的時候避開的造型。
 */
export function LookSheet({ name = "bot", value, follow = false, avoid = [], onPick }) {
  const d = { look: value.look, mat: value.mat, color: value.color, pic: value.pic || "" };
  let tab = "look", act = 0, face, now, panel, seg, file, s;
  const cells = new Map();                                          // 造型代號 → 那一格
  const eye = new IntersectionObserver((xs) => { for (const x of xs) { x.target.dataset.near = x.isIntersecting ? "1" : ""; if (x.isIntersecting) fill(x.target); } }, { rootMargin: "160px 0px" });

  const drawFace = (pop = true) => {
    mount(face, Figure({ ...d, fig: figFor(d.color), id: "pick", state: ACTS[act], size: "" }));
    const w = wearSay(d);
    now.replaceChildren(html`<b>${w.name}</b>`, w.sub ? html`<span>${w.sub}</span>` : "");
    if (pop) retrigger(face.firstElementChild, "is-land");
  };
  const set = (patch) => { Object.assign(d, patch); drawFace(); mark(); };
  const mark = () => { for (const [id, b] of cells) { const on = !d.pic && id === d.look; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); } };

  /** 捲到附近的格子才畫；材質或顏色換過的，再次看到時重畫 */
  function fill(b) {
    const want = `${d.mat}/${d.color}`;
    if (b.dataset.wears === want) return;
    b.dataset.wears = want;
    b.firstElementChild.replaceWith(Figure({ look: b.dataset.look, mat: d.mat, fig: figFor(d.color), id: b.dataset.look, cls: "is-still", lazy: true }));
  }

  const Looks = () => {
    cells.clear(); eye.disconnect();
    const el = html`<div class="lk-looks">${FIG_KINDS.map((k) => html`<section class="lk-kind"><h3 class="t-heading">${k.name}<span class="num cx-n">${LOOKS.filter((l) => l.kind === k.id).length}</span></h3><div class="lk-grid">${LOOKS.filter((l) => l.kind === k.id).map((l) => {
      const b = html`<button class="lk-cell" type="button" data-look=${l.id} aria-label=${l.name} @click=${() => set({ look: l.id, pic: "" })}><span class="lk-hole"></span><span>${l.name}</span></button>`;
      cells.set(l.id, b);
      return b;
    })}</div></section>`)}
      <button class="list-row lk-own" type="button" @click=${() => file.click()}>${icon("image")}<span class="col grow"><b class="t-name">${OWN_PIC.title}</b><span class="t-caption t-2">${OWN_PIC.text}</span></span>${icon("chev-r", "ic-sm")}</button></div>`;
    for (const b of cells.values()) eye.observe(b);
    mark();
    return el;
  };
  const Mats = () => html`<div class="lk-mats">${FIG_MATS.map((m) => html`<button class="lk-mat ${!d.pic && d.mat === m.id ? "is-on" : ""}" type="button" aria-pressed=${String(!d.pic && d.mat === m.id)} @click=${() => { set({ mat: m.id, pic: "" }); show("mat"); }}>
    ${Figure({ look: d.look, mat: m.id, fig: figFor(d.color), id: m.id, size: "", cls: "is-still" })}<b class="t-name">${m.name}</b></button>`)}</div>`;
  const Colors = () => ColorPicker({
    label: "角色的顏色", mode: "dark", value: d.color,
    choices: [...(follow ? [{ ...FOLLOW, bg: half(figFor("")), ink: "#14142a" }] : []), ...BOT_COLORS.map((c) => ({ id: c.id, name: c.name, bg: half(c.fig), ink: "#14142a" }))],
    onPick: (id) => set({ color: id }),
  });
  function show(id) {
    const same = tab === id, top = panel.scrollTop;
    tab = id;
    seg.style.setProperty("--i", String(TABS.findIndex((t) => t.id === id)));
    for (const b of seg.querySelectorAll("button")) { const on = b.dataset.id === id; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
    mount(panel, id === "look" ? Looks() : id === "mat" ? Mats() : Colors());
    panel.scrollTop = same ? top : 0;
  }
  async function take(e) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try { set({ pic: await readPic(f) }); } catch (x) { toast(/太大/.test(x.message) ? x.message : "這張圖讀不到，換一張試試", { icon: "alert" }); }
  }

  s = openSheet({
    title: `「${name}」的角色`, className: "lk-sheet", onClose: () => eye.disconnect(),
    body: html`
      <div class="lk-stage pg-cover">
        <button class="lk-face" type="button" aria-label="看它做事的樣子" ref=${(x) => { face = x; }} @click=${() => { act = (act + 1) % ACTS.length; drawFace(false); }}></button>
        <div class="lk-side"><p class="lk-now" aria-live="polite" ref=${(x) => { now = x; }}></p>
          <button class="btn btn-soft lk-dice" type="button" @click=${() => { set(randomLook(avoid)); show(tab); }}>${icon("dice")}隨機</button></div>
      </div>
      <div class="seg" role="group" aria-label="要換什麼" style=${`--n:${TABS.length}`} ref=${(x) => { seg = x; }}><i class="seg-thumb"></i>${TABS.map((t) => html`<button type="button" data-id=${t.id} @click=${() => show(t.id)}>${t.name}</button>`)}</div>
      <div class="lk-panel" ref=${(x) => { panel = x; }}></div>
      <input type="file" accept="image/*" hidden ref=${(x) => { file = x; }} @change=${take}>`,
    foot: html`<button class="btn btn-soft" type="button" @click=${() => s.close()}>取消</button><button class="btn btn-primary" type="button" @click=${() => { s.close(); onPick({ ...d }); }}>就用這個</button>`,
  });
  show("look"); drawFace(false);
  return s;
}
const colorName2 = (id) => (BOT_COLORS.some((c) => c.id === id) ? botColor(id).name : colorName(id));
