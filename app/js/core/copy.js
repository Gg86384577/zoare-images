// ZOARÉ app — 複製文字。一定要在點擊的當下直接呼叫；這台裝置不給複製（有些內嵌的瀏覽器），就把字選好讓他長按。
import { html } from "./dom.js";
import { openSheet, toast } from "./sheet.js";

/** 把一段字全部選起來（輸入框也可以） */
function pick(box) {
  try { if (typeof box.select === "function") box.select(); else getSelection().selectAllChildren(box); } catch { /* 選不了就算了 */ }
}
/** copyText("要複製的字", "複製好了", 畫面上那段字的元素（可以不給）) */
export function copyText(text, done = "複製好了", box) {
  const manual = () => {
    let pre;
    if (box) { pick(box); toast("幫你選好了，長按就能複製", { icon: "copy", ms: 3200 }); return; }
    openSheet({ title: "長按文字就能複製", body: html`<p class="copy-box" ref=${(x) => { pre = x; }}>${text}</p>` });
    setTimeout(() => pick(pre), 320);
  };
  try { navigator.clipboard.writeText(text).then(() => toast(done, { icon: "copy" }), manual); } catch { manual(); }
}
