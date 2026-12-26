// 商品檔裡不公開的欄位：鎖起來放在 catalog.lock，只有網站打得開
//
// 商品檔（catalog.json）誰都下載得到，所以不公開的欄位（pb、c0）放在旁邊的 catalog.lock，一包一包上鎖。
// 鎖分兩半：
//   上鎖的那一半是公開的（寫在 catalog.lock 裡）：維護商品的人和 AI 不用任何密碼，就能把新的一包鎖進去。
//   開鎖的那一半只在網站自己的資料庫（KV 的 catkey），從來不離開那裡，也不寫進記錄。
// 上鎖用 tools/lock-catalog.mjs，跟網站用的是同一支程式（就是這支）。
//
// catalog.lock 的樣子：{ "v": 1, "key": "上鎖的那一半", "box": [ ["一次性的公鑰", "iv", "鎖好的內容"], … ] }
// 每一包打開是 { base: { 貨源: { 品番: 欄位 或 null } }, rules, notes }；後面的蓋掉前面的，null＝這款拿掉。

const enc = new TextEncoder(), dec = new TextDecoder();
const CURVE = { name: "ECDH", namedCurve: "P-256" }, INFO = enc.encode("zoare catalog lock v1");
const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const raw = (s) => { const t = atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
const pipe = async (data, step) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(step)).arrayBuffer());
export const digest = async (text) => b64(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text))));

const pubKey = (u8) => crypto.subtle.importKey("raw", u8, CURVE, false, []);
async function boxKey(priv, pub, salt) {
  const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, priv, 256);
  const hk = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: INFO }, hk, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export const newPair = async () => {
  const k = await crypto.subtle.generateKey(CURVE, true, ["deriveBits"]);
  return { pub: b64(new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey))), jwk: await crypto.subtle.exportKey("jwk", k.privateKey) };
};
// 鎖一包：只要公開的那一半
export async function seal(key, data) {
  const pub = raw(key), eph = await crypto.subtle.generateKey(CURVE, true, ["deriveBits"]);
  const epk = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey)), iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await boxKey(eph.privateKey, await pubKey(pub), epk);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: pub }, k, await pipe(enc.encode(JSON.stringify(data)), new CompressionStream("gzip")));
  return [b64(epk), b64(iv), b64(new Uint8Array(ct))];
}
// 開一包：要資料庫裡的那一半。被改過、不是鎖給這把鑰匙的，會直接丟錯
export async function open(pair, [epk, iv, ct]) {
  const priv = await crypto.subtle.importKey("jwk", pair.jwk, CURVE, false, ["deriveBits"]), e = raw(epk);
  const k = await boxKey(priv, await pubKey(e), e);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw(iv), additionalData: raw(pair.pub) }, k, raw(ct));
  return JSON.parse(dec.decode(await pipe(new Uint8Array(plain), new DecompressionStream("gzip"))));
}

// ---------- 商品 ⇄ 不公開的欄位 ----------
const brand = (it) => String(it.b || ""), code = (it) => String(it.code || it.jan || it.n || ""); // 跟 shop.js 的 keyOf 同一套
const own = (o, k) => (o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
const put = (o, k, v) => Object.defineProperty(o, k, { value: v, writable: true, enumerable: true, configurable: true });
export const hasFields = (it) => "pb" in it || "c0" in it;
// 把一款的欄位拿出來（商品上就沒有了）。寫 "pb": null 的意思是「這款以後不用 pb 計價」
export function takeOut(it, base) {
  if (!hasFields(it)) return false;
  const pb = it.pb, c0 = it.c0, v = { ...(pb && typeof pb === "object" ? pb : {}), ...(c0 != null ? { c0 } : {}) };
  if (pb && pb.c === "CNY" && !it.org) it.org = "cn"; // 出貨國本來是看 pb 認的：pb 收走以後要寫明
  delete it.pb; delete it.c0;
  const b = brand(it); if (!own(base, b)) put(base, b, {});
  put(own(base, b), code(it), Object.keys(v).length ? v : null);
  return true;
}
// 放回去：商品上本來就有的以商品上的為準
export function putBack(items, book) {
  let n = 0;
  for (const it of items) {
    if (hasFields(it)) continue;
    const e = own(own(book && book.base, brand(it)), code(it)); if (!e) continue;
    if (e.c) it.pb = e;
    if (e.c0 != null) it.c0 = e.c0;
    n++;
  }
  return n;
}
export function addBox(book, box) {
  for (const b of Object.keys(box.base || {})) {
    if (!own(book.base, b)) put(book.base, b, {});
    const to = own(book.base, b), from = box.base[b];
    for (const c of Object.keys(from)) { if (from[c]) put(to, c, from[c]); else delete to[c]; }
  }
  if (box.rules) book.rules = { ...(book.rules || {}), ...box.rules };
  if (box.notes != null) book.notes = box.notes;
  return book;
}

// ---------- 網站這邊 ----------
let PAIR = null, BOOK = null, BOOK_ID = "";
async function thePair(env) {
  if (!PAIR && env.SESSIONS) PAIR = JSON.parse((await env.SESSIONS.get("catkey")) || "null");
  return PAIR;
}
export const lockKey = async (env) => { const p = await thePair(env); return p ? { key: p.pub, at: p.at || "" } : null; };
// 還沒有鑰匙就做一把（只在排程裡做，一次只有一個在跑）。有了就永遠不換：換了，以前鎖的就打不開
export async function ensureKey(env) {
  if (!env.SESSIONS || (await thePair(env))) return false;
  const p = { ...(await newPair()), at: new Date().toISOString() };
  if (await env.SESSIONS.get("catkey")) return false;
  await env.SESSIONS.put("catkey", JSON.stringify(p));
  return true;
}
// 打開整個 catalog.lock。包數多了以後，開過的存在資料庫裡，下次只開新加的那幾包
const FEW = 8;
export async function openLock(env, text) {
  const id = await digest(text); if (BOOK && BOOK_ID === id) return BOOK;
  const lock = JSON.parse(text), pair = await thePair(env), n = (lock.box || []).length;
  if (!pair) throw new Error("沒有開鎖的那一半");
  if (lock.key !== pair.pub) throw new Error("不是鎖給這個網站的");
  let book = { base: {} }, from = 0, kept = null;
  const many = n > FEW, mark = (k) => digest(JSON.stringify(lock.box.slice(0, k)));
  if (many) {
    try { kept = JSON.parse((await env.SESSIONS.get("catbook")) || "null"); } catch (e) { kept = null; }
    if (kept && kept.n <= n && kept.of === (await mark(kept.n))) { book = kept.book; from = kept.n; }
  }
  for (const box of await Promise.all(lock.box.slice(from).map((b) => open(pair, b)))) addBox(book, box);
  if (many && from < n && !(kept && kept.n > n)) await env.SESSIONS.put("catbook", JSON.stringify({ n, of: await mark(n), book })).catch(() => {});
  BOOK = book; BOOK_ID = id;
  return book;
}
export const bookNotes = () => (BOOK && BOOK.notes) || "";
// 測試用：當成剛開機
export const forget = () => { PAIR = null; BOOK = null; BOOK_ID = ""; };

// ---------- 計價規則 ----------
// 數字以鎖裡的為準；沒有鎖的時候用這裡的
export const PRICE = { tax: 1.1, g: [0.3, 25, 80], v: [0.18, 15, 50], real: 0.55 / 0.65, few: (30000 * 0.65) / 0.55 };
export function usePrice(r) {
  if (!r) return;
  const num = (x) => typeof x === "number" && x > 0, three = (x) => Array.isArray(x) && x.length === 3 && x.every(num);
  if (num(r.tax)) PRICE.tax = r.tax; if (num(r.real)) PRICE.real = r.real; if (num(r.few)) PRICE.few = r.few;
  if (three(r.g)) PRICE.g = r.g; if (three(r.v)) PRICE.v = r.v;
}
