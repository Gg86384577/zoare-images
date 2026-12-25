// 客人是誰：代號，和登入路上用的「票」。這一支不靠別的程式，誰都可以拿去用。
//
// 代號　U…＝LINE 給的｜G…＝Google｜A…＝Apple。後兩種是從對方給的代號算出來的（sha256 的前 32 個字），看不出原本是誰。
//      老闆、後台、QBI bot 只認 LINE 的代號（isLine），另外兩種怎麼樣都進不去。
// 合在一起　idl:<G…或A…> 記著「這個帳號現在是誰」。手機裡存的還是舊的登入代號也沒關係，查一次就是合起來之後的那一個（whoNow）。
// 票　　去 LINE、Google、Apple 登入完，帶回 app 換登入用的：誰（u）、哪一種登入（w）、名字（n）、給哪一支手機用（c）。
//      c 是那支手機自己留著的密碼 v 算出來的一半（halfOf）。票會出現在網址上，可是沒有 v 換不到登入，被別人看到、拿走都沒用；五分鐘就過期。

export const isUid = (x) => typeof x === "string" && /^[UGA][0-9a-f]{32}$/.test(x);
export const isLine = (x) => typeof x === "string" && /^U[0-9a-f]{32}$/.test(x);
/** 三種登入的名字（順序就是畫面上的順序） */
export const WAYS = { line: "LINE", apple: "Apple", google: "Google" };
/** 這個代號是哪一種登入來的；不是客人的代號就是空字串 */
export const wayOf = (x) => (isUid(x) ? { U: "line", G: "google", A: "apple" }[x[0]] : "");
/** 這個帳號現在是誰（後來跟別的帳號合在一起的，回合起來之後的那一個）。LINE 的不用查。讀不到會丟錯誤 */
export async function whoNow(env, uid) {
  for (let i = 0; i < 4 && isUid(uid) && !isLine(uid); i++) {
    const to = await env.SESSIONS.get("idl:" + uid);
    if (!isUid(to) || to === uid) break;
    uid = to;
  }
  return uid;
}

const enc = (s) => new TextEncoder().encode(s);
export const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64 = (s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const sha256 = (s) => crypto.subtle.digest("SHA-256", enc(s));
/** 對方（Google、Apple）給的代號 → 我們的代號 */
export const uidOf = async (way, sub) => (way === "google" ? "G" : "A") + [...new Uint8Array(await sha256(`zoare:${way === "google" ? "g" : "a"}:${sub}`))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
/** 手機自己留著的密碼 v → 可以給別人看的那一半 c */
export const halfOf = async (v) => b64url(await sha256(v));
export const goodHalf = (c) => typeof c === "string" && /^[A-Za-z0-9_-]{43}$/.test(c);
export const goodKey = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{32,128}$/.test(v);

/* ------------------------------------------------------------------ 票：簽名、過期 */

const keyOf = (env, kind) => {
  if (!env.LINE_CHANNEL_SECRET) throw new Error("no secret");            // 沒有密碼就不簽：不然誰都做得出一樣的票
  return crypto.subtle.importKey("raw", enc(`${env.LINE_CHANNEL_SECRET}:who:${kind}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
};
/** 包起來、簽名，ms 之後過期。kind：state＝去登入的路上帶著的｜ticket＝登入完的票。兩種的密碼不一樣，不能混用 */
export async function seal(env, kind, data, ms, now = Date.now()) {
  const body = b64url(enc(JSON.stringify({ ...data, e: now + ms })));
  return `${body}.${b64url(await crypto.subtle.sign("HMAC", await keyOf(env, kind), enc(body)))}`;
}
/** 打開。改過、過期、不是這一種的，都回 null */
export async function unseal(env, kind, text, now = Date.now()) {
  const m = /^([A-Za-z0-9_-]{8,1600})\.([A-Za-z0-9_-]{43})$/.exec(typeof text === "string" ? text : "");
  if (!m) return null;
  try {
    if (!(await crypto.subtle.verify("HMAC", await keyOf(env, kind), unb64(m[2]), enc(m[1])))) return null;
    const x = JSON.parse(new TextDecoder().decode(unb64(m[1])));
    return x && x.e > now ? x : null;
  } catch (e) { return null; }
}

export const STATE_MS = 600e3, TICKET_MS = 300e3;
/** 登入完的票。who：{ u 誰, w 哪一種, n 名字 }；c＝只有這支手機能用 */
export const ticketFor = (env, who, c, ms = TICKET_MS) => seal(env, "ticket", { u: who.u, w: who.w, n: String(who.n || "").slice(0, 40), c }, ms);
/**
 * 登入完要回去的網址。st＝去的時候帶著的那一包（已經打開、驗過）：a＝從原生 app 來的，b＝回去之後要接著看什麼（shop.js 的 appBack 算好的）。
 * got：{ k: 票 }，或 { e: 原因 }（cancel 自己取消｜expired 太久了｜fail 沒通過｜off 還沒開放｜busy 現在連不上）。原因換成哪一句話，由 app 決定
 */
export const landing = (st, got, base = "") => {
  const q = new URLSearchParams(got).toString();
  return st && st.a ? `zoare://login?${q}` : `${base}/app/?${q}${(st && typeof st.b === "string" && st.b) || ""}`;
};
/** LINE 登入走「票」那條路的時候，state 前面多這兩個字（原本那條路的第一段是時間，不會跟它一樣） */
export const LINE_STATE = "w.";
