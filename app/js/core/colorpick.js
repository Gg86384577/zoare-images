// ZOARÉ app — 選顏色：像油墨的色票，17 個內建色加一格「自己調」（一條色相滑桿＋三種感覺）。
// 客人版、調度台、賣家的商城都用這一個，點了馬上換。不管選哪個，字都看得清楚（palette.js 會處理）。
import { html, mount } from "./dom.js";
import { icon } from "./icons.js";
import { FEELS, INK, parseCustom, customColor, colorName, swatchOf, inkOf, hueTrack } from "../data/palette.js";

/**
 * ColorPicker({ choices: [{ id, name, bg, ink }], value, mode, onPick(id), label })
 * 回傳的元素上有 .setValue(id)：從外面改了顏色時，讓選到的那一格跟著換。
 */
export function ColorPicker({ choices, value, mode = "light", onPick, label = "顏色" }) {
  let cur = value;
  let tune = parseCustom(cur) || { hue: 265, feel: "vivid" };
  const cells = new Map();
  let panel, nameEl;

  const pick = (id) => { cur = id; onPick?.(id); paint(); };
  const cell = (id, name, bg, ink, onTap) => {
    const b = html`<button class="cp-cell" type="button" aria-label=${name} @click=${onTap}><i style=${`background:${bg};color:${ink}`}>${icon("check", "ic-sm")}</i><span>${name}</span></button>`;
    cells.set(id, b);
    return b;
  };
  const el = html`<div class="cp">
    <p class="cp-now t-caption t-2">現在是 <b class="t-strong" ref=${(x) => { nameEl = x; }} aria-live="polite"></b></p>
    <div class="cp-grid" role="group" aria-label=${label}>
      ${choices.map((c) => cell(c.id, c.name, c.bg, c.ink, () => pick(c.id)))}
      ${cell("custom", "自己調", "linear-gradient(90deg, #ef3f23 0 20%, #ffdc0a 20% 40%, #27b35c 40% 60%, #6ec6f1 60% 80%, #ff94be 80%)", INK, () => pick(customColor(tune.hue, tune.feel)))}
    </div>
    <div class="cp-tune" ref=${(x) => { panel = x; }}></div>
  </div>`;

  /** 自己調：打開時才有這一塊 */
  function Tune() {
    const range = html`<input class="cp-range" type="range" min="0" max="359" step="1" value=${tune.hue} aria-label="顏色" style=${`--track:${hueTrack(tune.feel)}`}
      @input=${(e) => { tune = { ...tune, hue: Number(e.target.value) }; pick(customColor(tune.hue, tune.feel)); }}>`;
    return html`<div class="cp-box fx-rise">
      <div class="cp-slide">${range}</div>
      <div class="chips" role="group" aria-label="感覺">${FEELS.map((f) => html`<button class="chip ${tune.feel === f.id ? "is-on" : ""}" type="button" aria-pressed=${String(tune.feel === f.id)}
        @click=${() => { tune = { ...tune, feel: f.id }; pick(customColor(tune.hue, tune.feel)); mount(panel, Tune()); say(); }}>${f.name}</button>`)}</div>
      <p class="t-caption t-2">左右滑選顏色。太亮或太淡的，會自動調到字看得清楚。</p>
    </div>`;
  }
  const say = () => panel.querySelector(".cp-range")?.setAttribute("aria-valuetext", colorName(cur));

  function paint() {
    const own = parseCustom(cur);
    for (const [id, b] of cells) { const on = id === "custom" ? !!own : id === cur; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
    nameEl.textContent = own ? colorName(cur) : choices.find((c) => c.id === cur)?.name || "";
    if (own) { tune = own; const i = cells.get("custom").querySelector("i"); i.style.background = swatchOf(cur, mode); i.style.color = inkOf(cur, mode); }
    if (!!own !== panel.childElementCount > 0) mount(panel, own ? Tune() : null);
    say();
  }
  paint();
  el.setValue = (id) => { cur = id; paint(); };
  return el;
}
