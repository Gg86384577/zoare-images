// 調度台 — 「這一種事直接做，還是先問你」的一列開關。設定頁、每個功能的那一頁都用這個：按了馬上算數，提示上可以復原。

import { html } from "../core/dom.js";
import { desk, setAsk } from "../data/console.js";
import { ASKS, askStateOf, kindStateOf, autoRule } from "../data/dispatch.js";
import { undoable } from "./view.js";
import { setText } from "./inbox.js";

/** 一列開關：左邊是什麼、現在怎樣，右邊開關，整列都按得到。只改字和開關、不重畫，開關的動畫才不會斷 */
export function Toggle(title, say, onChange, cls = "") {
  let note, input;
  const el = html`<label class="list-row cs-rule ${cls}"><span class="col grow"><b class="t-title">${title}</b><span class="t-caption" ref=${(x) => { note = x; }}></span></span>
    <span class="switch"><input type="checkbox" aria-label=${say} ref=${(x) => { input = x; }} @change=${(e) => onChange(e.currentTarget.checked)}><i></i></span></label>`;
  return { el, set(on, text, lock = false) { if (input.checked !== on) input.checked = on; input.disabled = lock; setText(note, text); } };
}

/** 這一種事現在怎樣、照哪一條、有什麼例外。「自動執行」開著就是因為它，不用再講別的技能 */
function askSay(a, st, when, auto) {
  const by = auto && st.auto ? (when ? "（自動執行開著）" : "") : st.skill && !/^(?:auto$|kind-)/.test(st.skill.id) ? `（照技能「${st.skill.name}」）` : "";
  const odd = st.except.map((x) => `${x.label}${/[\w]$/.test(x.label) ? " " : ""}${x.auto ? "直接做" : "先問你"}`).join("，");      // 「有宣傳圖的先問你」
  return `${when ? `${when}，` : ""}${st.auto ? "直接做" : "先問你"}${by}${odd ? `；${odd}` : ""}${a.hard && !st.auto ? "。做了收不回來" : ""}`;
}

/** 一種事（dispatch.js 的 ASKS）現在的樣子。module＝只看這個功能會怎麼做；when＝什麼情況才會碰到 */
export function askOf(a, { module = "", when = "" } = {}, skills = desk.get().skills) {
  const st = module ? askStateOf(skills, module, a.id) : kindStateOf(skills, a.id);
  return { id: a.id, name: a.text, text: askSay(a, st, when, !!autoRule(skills)), on: st.auto };
}
/** 這一種事改成直接做／先問你：按了馬上算數，提示上可以復原 */
export function flipAsk(id, on) {
  const a = ASKS.find((x) => x.id === id);
  if (!a) return;
  const back = setAsk(id, on), n = on ? back.steps.length : 0;
  undoable(on ? `「${a.text}」以後直接做${n ? `，等你的 ${n} 件也開始了` : ""}` : `「${a.text}」以後先問你${back.stopped ? `，${back.stopped} 件停下來再等你` : ""}`, back);
}
/** 一列。sync(技能) 對齊現在的樣子 */
export function AskRow(a, opt = {}) {
  const row = Toggle(a.text, `${a.text}：直接做，不問我`, (on) => flipAsk(a.id, on));
  return { a, el: row.el, sync(skills) { const x = askOf(a, opt, skills); row.set(x.on, x.text); } };
}
