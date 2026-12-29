// 結帳頁。欄位的規則、購物金、到貨時間的說法都用網頁版 app/js/shop/checkout.js 那一份。
import { nt } from "../../../app/js/core/format.js";
import { session, checkCart, sendOrder, lastPickup, isLive } from "../../../app/js/data/session.js";
import { LINES, lineOf } from "../../../app/js/shop/parts.js";
import { FIELDS, NO_STORE, PAY_WAYS, creditOf, couponOf, whenOf, dgNotes, lineSay, lastWord } from "../../../app/js/shop/checkout.js";
import { shot } from "./card.js";

/** 小圖：商品的照片；會員方案、運費沒有圖，用一個字 */
export const thumb = (x) => (x.plan ? { shot: null, word: "會" } : x.fee && !x.img ? { shot: null, word: "運" } : { shot: shot(x), word: null });

// 正在送的那一張。單子成立的那一刻購物車就清空了，但是還要等伺服器的正式內容（最多幾秒）才換頁：
// 這段時間結帳頁照送出去的樣子留著，不能變成「這張單還不能送出」，不然他會以為沒成功、回去再下一張。
let going = null;
const AFTER = 1500;                       // 成立之後畫面會換到付款頁：等換好才放掉

export function checkout({ line: want = "", name, phone, store } = {}) {
  const line = LINES.some((l) => l.id === want) ? want : session.get().line;
  if (going?.line === line) return going;
  const check = checkCart(line);
  if (!check.ok) return { line, blocked: check.issues.length ? check.issues.map((i) => i.text) : ["購物車裡還沒有東西。"] };
  const lines = check.groups.flatMap((g) => g.lines), ships = check.qty > 0, last = lastPickup(), cut = creditOf(line, check), c = couponOf(), notes = dgNotes(line, lines), when = whenOf(check, ships), plans = check.total - check.goods;
  const had = { name: last.name || (isLive() ? "" : session.get().user.name) || "", phone: last.phone || "", store: last.store || "" }, now = { name, phone, store };
  return {
    line, blocked: null, ships,
    head: `${lineOf(line).name}　${lines.length} 樣${check.qty ? `・${check.qty} 件` : ""}`, thumbs: lines.map((l) => thumb(l.plan ? { plan: true } : l.item)),
    lines: lines.map((l) => ({ key: l.key, thumb: thumb(l.plan ? { plan: true } : l.item), name: l.plan ? l.plan.name : l.item.name, text: lineSay(l), n: l.sub })),
    money: [check.qty ? [`商品 ${check.qty} 件`, nt(check.goods)] : null, plans ? ["會員方案", nt(plans)] : null].filter(Boolean), total: check.total,
    fields: ["name", "phone", ...(ships ? ["store"] : [])].map((k) => { const f = FIELDS[k], v = now[k] ?? had[k]; return { id: k, label: f.label, place: f.place, max: f.max, value: had[k], hint: f.hint(ships), bad: f.bad(v) || null }; }),
    ways: PAY_WAYS,
    credit: ships && line !== "daigou" && cut.text ? { id: cut.use?.id || null, amt: cut.use?.amt || 0, title: cut.title || null, text: cut.gap ? `${cut.text}${cut.gap}。` : cut.text } : null,
    coupon: ships && line !== "daigou" && c.text ? c : null,
    notes: notes.list.length ? notes : null,
    when: when.rows.map((r) => ({ n: r.n || null, word: r.word || null, title: r.title, text: r.text, pools: r.pools || null })), whenNote: when.note, last: lastWord(line, check),
  };
}

export const checkoutActs = {
  /** 一格填得對不對、排整齊之後是什麼（離開那一格的時候問）；why 空的就是對了 */
  tidyField: ({ id, value = "" }) => ({ value: FIELDS[id].neat?.(value) || value.trim(), why: FIELDS[id].bad(value) || null }),
  /** 送出訂單。go＝接下來去哪一頁；reload＝注意事項剛改過，要重看一次 */
  sendOrder: async ({ line, pay = "linepay", credit, note = "", name = "", phone = "", store }) => {
    const check = checkCart(line), ships = check.qty > 0, f = (k, v) => FIELDS[k].neat?.(v) || String(v || "").trim();
    for (const [k, v] of [["name", name], ["phone", phone], ...(ships ? [["store", store || ""]] : [])]) { const why = FIELDS[k].bad(String(v)); if (why) throw new Error(why); }
    const pickup = { name: f("name", name), phone: f("phone", phone), store: ships ? f("store", store) : NO_STORE };
    if (ships) session.set({ pickup });                      // 就算沒送成，下次進來也不用重打
    const form = going = going?.line === line ? going : checkout({ line }), free = () => { if (going === form) { going = null; globalThis.ZO_CHANGED(); } };
    try {
      const { orders, error, notice } = await sendOrder({ line, pay, creditId: credit || undefined, note: note.trim(), pickup });
      setTimeout(free, AFTER);
      if (orders.length === 1 && !error) return { route: "paid", params: { id: orders[0].id, notice: notice || "" }, say: null, icon: null };
      return { route: "orders", params: { status: "pay", notice: [error, notice].filter(Boolean).join("\n"), left: !!error }, say: error ? `送出了 ${orders.length} 張，還有沒送出去的` : `送出了 ${orders.length} 張訂單，請分別付款`, icon: error ? "alert" : "check" };
    } catch (e) {
      free();
      if (e?.data?.reload) return { reload: e.message };
      throw e;
    }
  },
};
