// 我的商城 — 「一鍵換風格」那一排小店面：開店第 2 步和裝潢頁都用這一個。
// 每一格都是真的店面縮小（同一家店、同一批商品），所以看到什麼，換了就是什麼。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { MiniFace, paintLook, shopNow } from "./face.js";
import { PRESETS, presetOf, withPreset } from "./looks.js";

/**
 * PresetRow({ look, store, onPick(id) })：左右滑，點一格就整套換掉。
 * 回傳的元素上有 .sync(look)：打勾照現在的樣子放；剛好是那一套、只換了顏色時，那一格的顏色也跟著換
 */
export function PresetRow({ look, store, onPick }) {
  const cells = new Map();
  let last = presetOf(look);
  const el = html`<div class="sl-looks" role="group" aria-label="一鍵換風格">${PRESETS.map((p) => {
    const mini = MiniFace(shopNow({ look: withPreset(look, p.id), store, samples: true }), 0.29, { peek: true });
    const b = html`<button class="sl-look" type="button" @click=${() => { last = p.id; onPick(p.id); }}>${mini}<span class="sl-look-name"><b>${p.name}</b>${icon("check", "ic-xs")}</span><span class="sl-look-note">${p.note}</span></button>`;
    cells.set(p.id, { b, face: mini.face, color: p.color, style: p.style });
    return b;
  })}</div>`;
  el.sync = (now) => {
    const on = presetOf(now) || (cells.get(last)?.style === now.style ? last : "");
    for (const [id, c] of cells) {
      c.b.classList.toggle("is-on", id === on);
      c.b.setAttribute("aria-pressed", String(id === on));
      paintLook(c.face, { style: c.style, color: id === on ? now.color : c.color });
    }
  };
  el.sync(look);
  return el;
}
