// 商品卡第二行寫什麼：一次要買幾個，或現在該注意的事（倒數、剩幾個、代購怎麼收費）。
// 網頁版（shop/cards.js）和手機原生版（native/brain）用同一份。
//   { end: 什麼時候結單 } → 畫成會跳的倒數；{ text } → 照字面放
import { mdTw } from "../core/format.js";
import { famCount } from "./catalog.js";
import { dgState } from "./rules.js";
import { leftNow } from "./session.js";

const FAR = 3 * 86400000;
/** 收單時間：三天內倒數，更久的寫日期（台灣時間）。{ text } 照字面放｜{ at 倒數到什麼時候, lead 前面的字, tail 後面的字, done 到了之後寫什麼 } */
export const untilOf = (t, now = Date.now()) => (t - now > FAR ? { text: `${mdTw(t)} 收單` } : { at: t, lead: "剩 ", done: "已結單" });
/** 代購現在能不能買，寫在品名上面那一行。跟 untilOf 一樣的兩種 */
export function dgTime(item, now = Date.now()) {
  const s = dgState(item, now), { openAt, closeAt } = item.dg || {};
  if (s === "closed") return { text: "已結單" };
  if (s === "soon") return item.quote || !openAt ? { text: "價格公布後開放" } : openAt - now > FAR ? { text: `${mdTw(openAt)} 開放` } : { at: openAt, lead: "再 ", tail: " 開放", done: "開放了" };
  return closeAt ? untilOf(closeAt, now) : { text: "隨時可以買" };
}

export function cardLine(item, now = Date.now()) {
  if (item.deadline) return { end: item.deadline };
  if (item.line === "daigou") {
    const s = dgState(item), end = item.dg?.closeAt;
    if (s !== "open") return { text: s === "closed" ? "已結單" : item.quote ? "價格公布後開放" : "還沒開放" };
    if (end && end - now < 3 * 86400000) return { end };
    return { text: item.dg?.mode === "self" ? "商品款另付" : "含代買" };
  }
  const left = item.clr ? leftNow(item) : null;                    // 跳樓大拍賣：扣掉已經下單的，才是現在剩的
  if (left != null) return { text: left > 0 ? `剩 ${left} 個` : "賣完了" };
  if (item.line === "women") return { text: `每款 ${item.min || 2} 件起` };
  const pack = item.packText.replace(/，.*$/, "").replace(/・隨機出貨$/, ""), n = famCount(item);
  return { text: n > 1 ? `${pack}・共 ${n} 款` : pack };
}
