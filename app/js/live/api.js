// ZOARÉ app — 跟伺服器講話（正式版才會用到）
// 連不上、等太久、伺服器壞掉，都換成看得懂的一句話；錯誤的 message 就是要給人看的那句。
import { LIVE } from "../config.js";
import { place } from "../core/place.js";

export const at = (path) => (LIVE?.base || "") + path;

/** login＝要重新登入（gone＝那個帳號已經刪掉了）；net＝沒收到回應，或伺服器做到一半出錯（500，不知道做了沒）。503 是伺服器清楚說現在不行，不算 */
const fail = (message, more) => Object.assign(new Error(message), { known: true }, more);

/** ask("/shop/app?t=…")；有給 body 就是送資料（method 沒寫就是 POST）。回傳伺服器給的 JSON；伺服器說不行（ok: false）會丟出錯誤 */
export async function ask(path, { body, headers, ms = 20000, method = "POST" } = {}) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
  let r, j = null;
  try {
    r = await fetch(at(path), { signal: ctl.signal, headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers }, ...(body ? { method, body: JSON.stringify(body) } : {}) });
    j = await r.json();
  } catch {
    if (!r || ctl.signal.aborted) throw fail(globalThis.navigator?.onLine === false ? "現在沒有網路，連上之後再試一次。" : "連不到伺服器，請再試一次。", { net: true });
  } finally { clearTimeout(timer); }
  if (r.status === 401 || (j?.ok === false && (j.login || j.link))) throw fail(j?.error || "登入過期了，請重新登入。", { login: true, gone: !!j?.gone });
  if (j == null) throw fail(`伺服器暫時沒有回應（${r.status}），請稍後再試。`, { net: r.status >= 500 });
  if (j.ok === false) throw fail(j.error || "沒有成功，請再試一次。", { data: j, net: r.status === 500 });
  return j;
}

/**
 * iPhone 主畫面的 app 跟瀏覽器各存各的，但是加過去的那一刻，會把這個網站的 cookie 帶進去（iOS 17.2 起）。
 * 所以在 iPhone 的瀏覽器登入時，登入代號另外放一份在 cookie；主畫面的 app 第一次打開就是登入好的，拿到之後就把那一份丟掉。
 * 安卓的瀏覽器和主畫面的 app 本來就共用，不用。path 寫清楚是哪一個 app 的，不會送到別的頁面去；放七天。
 */
function carrier({ name, path }, here) {
  if (LIVE?.base || here.os !== "ios" || here.packed || typeof document === "undefined") return null;
  const write = (v, age) => { try { document.cookie = `${name}=${v}; path=${path}; max-age=${age}; samesite=lax; secure`; } catch { /* 不給寫就算了，到時候再登入一次 */ } };
  return {
    home: here.home,
    put: (t) => write(t, 7 * 86400),
    get: () => { try { return new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(document.cookie)?.[1] || ""; } catch { return ""; } },
    drop: () => write("", 0),
  };
}

/** 登入代號長什麼樣子：U＝LINE 的｜G＝Google｜A＝Apple */
const LINE = /^U[0-9a-f]{32}\.[\w-]{16,64}$/, ANY = /^[UGA][0-9a-f]{32}\.[\w-]{16,64}$/;
/**
 * 登入代號：用 LINE 登入回來時在網址上（?t=…），收進這台裝置、把網址清乾淨，重新整理或把網址傳給別人都不會帶到。
 * 網址、貼上來的連結只收 LINE 的：Google、Apple 登入走的是「票」（live/who.js），網址上不會有登入代號，有的話就是別人做的。
 * carry：{ name, path } 見上面；desk＝這是調度台的鑰匙（不是商城的登入），只有 LINE 的才進得去
 */
export function tokenBox(key, carry = null, { desk = false } = {}) {
  let mine = "", other = false;
  const jar = () => (carry ? carrier(carry, place()) : null);
  const line = (t) => LINE.test(t || ""), good = desk ? line : (t) => ANY.test(t || "");
  /** 換成這一個，存到這台裝置；順便看上次登入的是不是別人 */
  const hold = (t) => { mine = t; try { const was = localStorage.getItem(key); other = good(was) && was.split(".")[0] !== t.split(".")[0]; localStorage.setItem(key, t); } catch { /* 存不了，這次開著的時候還是能用 */ } };
  return {
    take() {
      const q = new URLSearchParams(location.search), t = q.get("t");
      if (t != null) {
        q.delete("t");
        try { history.replaceState(history.state, "", `${location.pathname}${q.toString() ? `?${q}` : ""}${location.hash}`); } catch { /* 有的地方不給改網址 */ }
      }
      if (line(t)) hold(t);
      else if (!mine) { try { const kept = localStorage.getItem(key); if (good(kept)) mine = kept; } catch { /* 讀不到就當作沒登入 */ } }
      const j = jar();
      if (j?.home) {
        const came = mine ? "" : j.get();
        if (good(came)) { mine = came; try { localStorage.setItem(key, came); j.drop(); } catch { /* 存不了：cookie 那一份先留著，下次打開還有 */ } } else if (mine) j.drop();
      } else if (j && mine) j.put(mine);
      else if (j?.get()) j.drop();                     // 這裡沒登入，之前那個人的還留著（在原本的商城登出的）：丟掉，不然加到主畫面會登入成他
      return mine;
    },
    /**
     * 從貼上來的連結、登入碼裡拿（主畫面的 app 裡沒有登入、又是在別的瀏覽器登入的，要自己貼一次）；拿到了回傳 true。
     * 老闆的 LINE 回覆裡商城和調度台的連結都有：挑對的那一條；只有另一邊的連結就不收（收了也進不去）
     */
    put(text) {
      const links = [...String(text || "").matchAll(/(\S*)[?&]t=([^&#\s]+)/g)].map((m) => ({ desk: /\/(?:desk|admin)\b/.test(m[1]), t: m[2] }));      // 商家後台、代購後台、調度台是同一把鑰匙
      const t = links.length ? links.find((x) => x.desk === desk && line(x.t))?.t : String(text || "").trim();
      if (!good(t)) return false;
      hold(t);
      return true;
    },
    /** 伺服器換了一個新的給他（兩個帳號合在一起）。別的視窗已經登出、換人登入的，就不動存著的那一份 */
    renew(t) {
      if (!good(t)) return false;
      const was = mine;
      mine = t;
      try { if (localStorage.getItem(key) === was) localStorage.setItem(key, t); } catch { /* 存不了，這次開著的時候還是能用 */ }
      return true;
    },
    get value() { return mine; },
    /** 是誰（代號前面那一段）；沒登入是空字串 */
    get who() { return mine.split(".")[0]; },
    /** 這支手機上一次登入的是別人 */
    get other() { return other; },
    /** 忘掉。only＝伺服器不收的那一個：別的視窗已經換成新的，存著的新的要留下來（下次 take 就接得回去） */
    drop(only = "") {
      mine = "";
      try { if (only && good(localStorage.getItem(key)) && localStorage.getItem(key) !== only) return; localStorage.removeItem(key); } catch { /* 忽略 */ }
      jar()?.drop();
    },
    /** 別的地方（登入跳出去的那一頁）剛剛登入好，存到這台裝置了嗎：主畫面的 app 回到前面的時候看一下 */
    came() { if (mine) return false; try { if (good(localStorage.getItem(key))) return true; } catch { /* 讀不到就看 cookie */ } return good(jar()?.get()); },
  };
}
