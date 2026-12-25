// 商品卡第二行寫什麼：一次要買幾個，或現在該注意的事（倒數、剩幾個、代購怎麼收費）。
// 網頁版（shop/parts.js 的 lineTwo）和手機原生版（native/brain）用同一份。
//   { end: 什麼時候結單 } → 畫成會跳的倒數；{ text } → 照字面放
import { famCount } from "./catalog.js";
import { dgState } from "./rules.js";
import { leftNow } from "./session.js";

export function cardLine(item, now = Date.now()) {
  if (item.deadline) return { end: item.deadline };
  if (item.line === "daigou") {
    const s = dgState(item), end = item.dg?.closeAt;
    if (s !== "open") return { text: s === "closed" ? "已結單" : item.quote ? "價格公布後開放" : "還沒開放" };
    if (end && end - now < 3 * 86400000) return { end };
    return { text: item.dg?.mode === "self" ? "代購費／個" : "含代買" };
  }
  const left = item.clr ? leftNow(item) : null;                    // 跳樓大拍賣：扣掉已經下單的，才是現在剩的
  if (left != null) return { text: left > 0 ? `剩 ${left} 個` : "賣完了" };
  if (item.line === "women") return { text: `每款 ${item.min || 2} 件起` };
  const pack = item.packText.replace(/，.*$/, "").replace(/・隨機出貨$/, ""), n = famCount(item);
  return { text: n > 1 ? `${pack}・共 ${n} 款` : pack };
}
