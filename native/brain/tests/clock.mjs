// 測試的時鐘。有些規則看幾點（晚上不發文、每天幾點到幾點做），測試不能因為幾點跑就過或不過。
//   clock("14:00")        這個檔案的測試都從今天台灣時間 14:00 開始走（伺服器和假的 iPhone 一起）
//   AT=03:30 npm test     把沒有自己定時間的測試撥到半夜三點半，看看會不會不過
const Real = globalThis.Date;
let shift = 0;
/** 換一個環境裡的 Date：一樣會走，只是差 shift 毫秒 */
const swap = `(shift) => { const R = Date; globalThis.Date = class Date extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + shift()); } static now() { return R.now() + shift(); } }; }`;
(0, eval)(swap)(() => shift);
export function clock(text) {
  const [h, m] = text.split(":").map(Number), day = 864e5, zone = 8 * 36e5, now = Real.now() + zone;
  shift = now - (now % day) + (h * 60 + m) * 6e4 - now;
}
/** 假的 iPhone 裡面的時間跟著一起撥 */
export const winds = (run) => run(swap)(() => shift);
if (/^\d{1,2}:\d{2}$/.test(process.env.AT || "")) clock(process.env.AT);
