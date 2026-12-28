// ZOARÉ app — 數字格子：把打進來、貼進來的字，讀成一個數字。尺寸、售價、成本、庫存、月費、手機、後五碼都用這一份。
//
//   「約 12.5 公分」→ 12.5　「NT$1,290」→ 1290　「１２．５」→ 12.5　「售價 1290 元」→ 1290　「12 x 5 x 3」→ 12（第一個數字）
//
// 這種格子不要寫 maxlength：貼上的字會先被切短、才輪到這裡讀，「約 12.5 公分」就變成 12，「NT$1,290」就變成 1。多長算太長，這裡管。

// 剛開始打「.5」的時候，前面沒有數字；其他時候，第一個數字一定從數字開始（「No.12」是 12，不是 .12）
const FIRST = /^\.\d*|\d[\d,]*(?:\.\d*)?/;

/**
 * 讀出第一個數字，回傳要放回格子裡的字；沒有數字回空字串。打到一半的「12.」會留著，才接得下去。
 * places＝小數留幾位（0＝只收整數）；max＝最多幾個字（小數點也算一個字）；last＝格子原本的字。
 * 太長的不會切掉一半變成別的數字：照原本的字不動。
 */
export function numberIn(text, { places = 0, max = 5, last = "" } = {}) {
  const s = String(text ?? "").normalize("NFKC").trim();
  // 一個字一個字打：打了不能打的字，就當沒打進去（「12a90」還是 1290，後面的不會不見）
  if (s.length === last.length + 1) {
    let i = 0;
    while (i < last.length && last[i] === s[i]) i++;
    if (s.slice(i + 1) === last.slice(i) && !(places && !last.includes(".") ? /[\d.,]/ : /\d/).test(s[i])) return last;
  }
  const m = FIRST.exec(s);
  if (!m) return "";
  let [int, dec] = m[0].split(".");
  const cut = int.split(",");
  if (cut.length > 1) {
    // 「1,290」的逗號是千分位。收小數的格子裡，不是三個一組的逗號（「12,5」「12,」）是小數點：有些手機的數字鍵盤只有逗號
    const thousands = cut.slice(1).every((x) => x.length === 3);
    if (places && !thousands) { int = cut[0]; dec ??= cut[1]; } else int = cut.join("");
  }
  int = int.replace(/^0+(?=\d)/, "");
  const typing = m.index + m[0].length === s.length;                // 後面還有別的字，就不是正在打
  const out = places && dec !== undefined && (dec || typing) ? `${int}.${dec.slice(0, places)}` : int;
  return out.length > max ? last : out;
}

/** 接在格子的 @input 上：把格子裡的字換成讀出來的數字（游標留在原來的地方），回傳那個數字 */
export function tidy(input, opts) {
  const was = input.value, v = numberIn(was, opts);
  if (v !== was) {
    const after = was.length - (input.selectionEnd ?? was.length);         // 游標後面還有幾個字
    input.value = v;
    const at = Math.max(0, v.length - after);
    try { input.setSelectionRange(at, at); } catch { /* 有些種類的格子不給動游標 */ }
  }
  return v;
}

const digits = (text) => String(text ?? "").normalize("NFKC").replace(/\D/g, "");

/**
 * 付款回報的後五碼（交易號碼、匯款帳號的最後五個數字）。last＝格子原本的字。
 * 整個帳號貼進來 → 拿最後五個（不是最前面五個）；五個填滿了又多打一個 → 不理它
 */
export function lastFive(text, last = "") {
  const d = digits(text);
  return d.length <= 5 ? d : d.length === 6 && last.length === 5 ? last : d.slice(-5);
}

/** 台灣手機 → 「0912-345-678」。空格、-、全形、手機自動填的「+886 912 345 678」都收；不是台灣手機就回空字串 */
export function mobileOf(text) {
  const d = digits(text).replace(/^(?:00)?8860?(?=9\d{8}$)/, "0");
  return /^09\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 7)}-${d.slice(7)}` : "";
}
