// 客人在 VIP 的店裡送單：這一次送出的代號（rid）
//
// 送出去了、可是沒收到回應（網路斷掉、把頁面關掉），客人不知道到底有沒有成立，通常會再送一次。
// 所以送之前先把代號記在他的手機上：同一款 30 分鐘內再送，用的還是同一個代號，伺服器認得出來，店家只會收到一張。
// 送成功（伺服器說有）才忘掉，下一次就是新的一張。

const KEY = "zo/visit/send", KEEP = 30 * 60000, MAX = 10;
let list = null;                      // [[哪家店的哪一款, 代號, 什麼時候]]

/** 新的代號 */
export const newRid = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, "0")).join("");
function sent(now) {
  if (!list) { try { list = JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { list = []; } }
  list = (Array.isArray(list) ? list : []).filter((x) => Array.isArray(x) && typeof x[0] === "string" && /^[0-9a-f]{24}$/.test(x[1]) && x[2] <= now && now - x[2] < KEEP);
  return list;
}
function keep(next) {
  list = next.slice(-MAX);
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* 存不了：這一頁開著的時候還是記得 */ }
}
/** 這一款要用的代號：剛剛有送過、還不知道結果的就用那一個，沒有就給新的 */
export const ridFor = (key, now = Date.now()) => sent(now).find((x) => x[0] === key)?.[1] || newRid();
/** 要送出了：先記著 */
export const willSend = (key, rid, now = Date.now()) => keep([...sent(now).filter((x) => x[0] !== key), [key, rid, now]]);
/** 伺服器說收到了：忘掉，下次是新的一張 */
export const didSend = (key, now = Date.now()) => keep(sent(now).filter((x) => x[0] !== key));
/** 測試用：重新讀一次（等於把頁面關掉再打開） */
export const reopenSends = () => { list = null; };
