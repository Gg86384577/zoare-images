// 換掉網頁版的 core/sheet.js：跳一句話、確認框都請 Swift 畫。
const acts = new Map();
let seq = 0;

export function toast(text, { icon = "check", action, onAction, ms = action ? 6000 : 2200 } = {}) {
  const id = ++seq;
  if (action) { acts.set(id, onAction); if (acts.size > 20) acts.delete(acts.keys().next().value); }
  globalThis.NATIVE.emit("toast", JSON.stringify({ id, text, icon, action: action || null, ms }));
  return { remove() {}, classList: { add() {} }, append() {} };
}
/** 客人按了那句話上面的按鈕 */
export const toastTap = (id) => { const fn = acts.get(id); acts.delete(id); fn?.(); };
const none = () => { throw new Error("原生版的面板由 Swift 畫"); };
export const openSheet = none, confirmSheet = none;
export const closeAllSheets = () => {}, closeTopSheet = () => {}, sheetCount = () => 0, onSheet = () => () => {};
