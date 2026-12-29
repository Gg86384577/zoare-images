// ZOARÉ app — 文字格式。金額對客人一律只顯示新台幣，寫成 NT$320。

const nf = new Intl.NumberFormat("en-US");

/** 1280 → "NT$1,280" */
export const nt = (n) => `NT$${nf.format(Math.round(Number(n) || 0))}`;
/** 1280 → "1,280" */
export const num = (n) => nf.format(Math.round(Number(n) || 0));
/** 0.724 → "72%" */
export const pct = (x) => `${Math.round((Number(x) || 0) * 100)}%`;

/** 中文和英文、數字之間留一個空格，黏在一起不好讀。把名字、時間、件數組進句子的時候用 */
export const sp = (text) => text.replace(/([\u4e00-\u9fff])(?=[A-Za-z0-9])/g, "$1 ").replace(/([A-Za-z0-9%])(?=[\u4e00-\u9fff])/g, "$1 ");

const pad = (n) => String(n).padStart(2, "0");
const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

/** 數字跟後面的單位不拆成兩行：「3 件」「2–3 週」 */
export const stick = (text) => String(text).replace(/(\d) (?=[\u4e00-\u9fff])/g, "$1\u00a0");

/** Date → "12/22" */
export const md = (d) => { d = new Date(d); return `${d.getMonth() + 1}/${d.getDate()}`; };
/** 店裡的日子（到期日、預計寄出、下單日）→ "12/22"。一律照台灣的日期：客人的手機在日本、韓國的時間，也不會差一天 */
export const mdTw = (t) => { const d = new Date(new Date(t).getTime() + 8 * 3600e3); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };
/** 店裡的時間（結單、下單、付款）→ "12/22 14:30"，一樣照台灣的 */
export const mdhmTw = (t) => { const d = new Date(new Date(t).getTime() + 8 * 3600e3); return `${mdTw(t)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
/** Date → "12/22（二）" */
export const mdw = (d) => { d = new Date(d); return `${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）`; };
/** Date → "14:30" */
export const hm = (d) => { d = new Date(d); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
/** Date → "12/22 14:30" */
export const mdhm = (d) => `${md(d)} ${hm(d)}`;

/** 相對現在：「剛剛」「5 分鐘前」「2 小時後」「明天 09:40」 */
export function rel(d, now = Date.now()) {
  const t = new Date(d).getTime();
  const diff = t - now;
  const a = Math.abs(diff);
  const tail = diff < 0 ? "前" : "後";
  if (a < 45e3) return "剛剛";
  if (a < 3600e3) return `${Math.round(a / 60e3)} 分鐘${tail}`;
  if (a < 6 * 3600e3) return `${Math.round(a / 3600e3)} 小時${tail}`;
  const day = (x) => { const y = new Date(x); y.setHours(0, 0, 0, 0); return y.getTime(); };
  const dd = Math.round((day(t) - day(now)) / 86400e3);
  if (dd === 0) return `今天 ${hm(t)}`;
  if (dd === 1) return `明天 ${hm(t)}`;
  if (dd === -1) return `昨天 ${hm(t)}`;
  return mdhm(t);
}

/** 毫秒 → "2 天 03:14:09"（結單倒數用） */
export function countdown(ms) {
  ms = Math.max(0, ms);
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${d > 0 ? `${d} 天 ` : ""}${pad(h)}:${pad(m)}:${pad(ss)}`;
}

/** 分鐘 → "約 20 分鐘"、"約 1.5 小時" */
export function dur(min) {
  if (min < 60) return `約 ${Math.max(1, Math.round(min))} 分鐘`;
  const h = Math.round((min / 60) * 2) / 2;
  return `約 ${h} 小時`;
}
