// ZOARÉ app — 跟伺服器講話（正式版才會用到）
// 連不上、等太久、伺服器壞掉，都換成看得懂的一句話；錯誤的 message 就是要給人看的那句。
import { LIVE } from "../config.js";

export const at = (path) => (LIVE?.base || "") + path;

/** login＝要重新登入；net＝沒收到回應，或伺服器做到一半出錯（500，不知道做了沒）。503 是伺服器清楚說現在不行，不算 */
const fail = (message, more) => Object.assign(new Error(message), { known: true }, more);

/** ask("/shop/app?t=…")；有給 body 就是送資料。回傳伺服器給的 JSON；伺服器說不行（ok: false）會丟出錯誤 */
export async function ask(path, { body, headers, ms = 20000 } = {}) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
  let r, j = null;
  try {
    r = await fetch(at(path), { signal: ctl.signal, headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers }, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) });
    j = await r.json();
  } catch {
    if (!r || ctl.signal.aborted) throw fail(globalThis.navigator?.onLine === false ? "現在沒有網路，連上之後再試一次。" : "連不到伺服器，請再試一次。", { net: true });
  } finally { clearTimeout(timer); }
  if (r.status === 401 || (j?.ok === false && (j.login || j.link))) throw fail(j?.error || "登入過期了，請重新登入。", { login: true });
  if (j == null) throw fail(`伺服器暫時沒有回應（${r.status}），請稍後再試。`, { net: r.status >= 500 });
  if (j.ok === false) throw fail(j.error || "沒有成功，請再試一次。", { data: j, net: r.status === 500 });
  return j;
}

/** 登入代號：登入回來時在網址上（?t=…），收進這台裝置、把網址清乾淨，重新整理或把網址傳給別人都不會帶到 */
export function tokenBox(key) {
  let mine = "", other = false;
  const good = (t) => /^U[0-9a-f]{32}\.[\w-]{16,64}$/.test(t || "");
  return {
    take() {
      const q = new URLSearchParams(location.search), t = q.get("t");
      if (t != null) {
        q.delete("t");
        try { history.replaceState(history.state, "", `${location.pathname}${q.toString() ? `?${q}` : ""}${location.hash}`); } catch { /* 有的地方不給改網址 */ }
      }
      if (good(t)) { mine = t; try { const was = localStorage.getItem(key); other = good(was) && was.split(".")[0] !== t.split(".")[0]; localStorage.setItem(key, t); } catch { /* 存不了，這次開著的時候還是能用 */ } }
      else if (!mine) { try { const kept = localStorage.getItem(key); if (good(kept)) mine = kept; } catch { /* 讀不到就當作沒登入 */ } }
      return mine;
    },
    /** 從貼上來的連結裡拿（安裝版、加到主畫面的 app 跟瀏覽器不共用，要自己貼一次）；拿到了回傳 true */
    put(text) {
      const t = /[?&]t=([^&#\s]+)/.exec(String(text || ""))?.[1] || String(text || "").trim();
      if (!good(t)) return false;
      mine = t;
      try { localStorage.setItem(key, t); } catch { /* 存不了，這次開著的時候還是能用 */ }
      return true;
    },
    get value() { return mine; },
    /** 是誰（代號前面那一段）；沒登入是空字串 */
    get who() { return mine.split(".")[0]; },
    /** 這支手機上一次登入的是別人 */
    get other() { return other; },
    drop() { mine = ""; try { localStorage.removeItem(key); } catch { /* 忽略 */ } },
  };
}
