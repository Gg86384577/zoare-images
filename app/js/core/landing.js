// ZOARÉ app — 從連結進來：讀網址帶的「要去哪」（看得懂的字在 data/startlink.js），兩個 app 都用這一支。
import { parseStart, START_KEYS } from "../data/startlink.js";

let seen = null;       // 讀過的那一串網址：不能改網址列的地方（預覽）也不會同一串讀兩次

/** 讀網址帶的字。讀完從網址列拿掉（重新整理不會再跳一次）；VIP 商城的連結留著，客人重新整理還是那家店。tried＝剛剛已經請 LINE 換到手機的瀏覽器了 */
export function takeStart() {
  let got = null;
  try {
    const search = location.search;
    if (search === seen) return null;
    seen = search;
    got = parseStart(search);
    if (got && !got.m) {
      const q = new URLSearchParams(search);
      if (got.go === "install" && q.has(OUT)) got.tried = true;
      for (const k of [...START_KEYS, OUT]) q.delete(k);
      const rest = q.toString() ? `?${q}` : "";
      history.replaceState(history.state, "", `${location.pathname}${rest}${location.hash}`);
      seen = rest;      // 網址列真的改掉了才記新的；改不了（預覽）就記原本那一串，同一串不會再跳一次
    }
  } catch { /* 不能讀、不能改網址的地方：就當沒帶 */ }
  return got;
}
/** LINE 看得懂的字：網址後面帶這個，LINE 會改用手機的瀏覽器打開 */
export const OUT = "openExternalBrowser";
