// 原生 app 的「大腦」：讓網頁版的規則（app/js/data、app/js/live）在 iPhone 裡直接跑的地基。
//
// iPhone 給 app 用的 JavaScript 引擎（JavaScriptCore）只會算，沒有瀏覽器的東西：不能存、不能連網路、沒有計時器。
// 這一支把缺的補上，真的做事的是 Swift（native/ios/Shared/Brain.swift）給的 NATIVE：
//   load()                                     手機裡存的東西，一整包 JSON
//   save(key, value｜null)                     存一筆／刪一筆
//   timer(id, ms, again)、untimer(id)          計時；時間到 Swift 會叫 ZO_FIRE(id)
//   http(id, method, url, headers, body)、unhttp(id)   連網路、讀 app 裡的檔案；好了 Swift 會叫 ZO_HTTP(id, status, text, error, 回應的標頭 JSON)
//   random(n)                                  n 個 0–255 的亂數
//   sha256(數字陣列)                           算指紋，回傳數字陣列
//   log(level, text)                           寫到記錄
//   emit(name, json)                           跟畫面說一件事（資料變了、跳一句話、換頁）
//   conf()                                     設定：{ live: null｜"https://…", web: "https://…", plans: true｜false（false＝這個 app 不賣會員方案和素材包，app/js/data/sells.js）, phone: "droid"（安卓才有；沒寫就是 iPhone） }
// 這一支一定要最先跑（native/tools/build.mjs 會放在最前面）。

const N = globalThis.NATIVE;
const conf = JSON.parse(N.conf?.() || "{}");
globalThis.ZO_CONF = conf;

const line = (x) => (typeof x === "string" ? x : x instanceof Error ? `${x.name}: ${x.message}\n${x.stack || ""}` : (() => { try { return JSON.stringify(x); } catch { return String(x); } })());
const say = (level) => (...xs) => N.log(level, xs.map(line).join(" "));
globalThis.console = { log: say("info"), info: say("info"), debug: say("debug"), warn: say("warn"), error: say("error") };
globalThis.window = undefined;

/* ---------- 三位一個逗號 ---------- */
// 安卓的引擎（QuickJS）沒有 Intl。整個 app 只用它寫「1,234」，補這一樣就好
if (typeof Intl === "undefined") {
  const comma = (n) => { const [a, b] = String(Math.round(Math.abs(n) * 1000) / 1000).split("."); return (n < 0 ? "-" : "") + a.replace(/\B(?=(\d{3})+$)/g, ",") + (b ? `.${b}` : ""); };
  globalThis.Intl = { NumberFormat: class { format(n) { return comma(n); } } };
  Number.prototype.toLocaleString = function () { return comma(Number(this)); };
}

/* ---------- 存東西 ---------- */
const kept = new Map(Object.entries(JSON.parse(N.load() || "{}")));
globalThis.localStorage = {
  get length() { return kept.size; },
  key: (i) => [...kept.keys()][i] ?? null,
  getItem: (k) => kept.get(String(k)) ?? null,
  setItem(k, v) { k = String(k); v = String(v); if (kept.get(k) === v) return; kept.set(k, v); N.save(k, v); },
  removeItem(k) { k = String(k); if (kept.delete(k)) N.save(k, null); },
  clear() { for (const k of [...kept.keys()]) this.removeItem(k); },
};

/* ---------- 計時 ---------- */
let seq = 0;
const jobs = new Map();
const start = (fn, ms, again, args) => { const id = ++seq; jobs.set(id, { fn, args, again }); N.timer(id, Math.max(again ? 10 : 0, Number(ms) || 0), again); return id; };
globalThis.setTimeout = (fn, ms, ...args) => start(fn, ms, false, args);
globalThis.setInterval = (fn, ms, ...args) => start(fn, ms, true, args);
globalThis.clearTimeout = globalThis.clearInterval = (id) => { if (jobs.delete(id)) N.untimer(id); };
globalThis.requestAnimationFrame = (fn) => start(fn, 16, false, [Date.now()]);
globalThis.cancelAnimationFrame = globalThis.clearTimeout;
globalThis.ZO_FIRE = (id) => {
  const j = jobs.get(id);
  if (!j) return;
  if (!j.again) jobs.delete(id);
  try { j.fn(...j.args); } catch (e) { console.error(e); }
};
globalThis.queueMicrotask ??= (fn) => { Promise.resolve().then(fn); };
globalThis.performance ??= { now: () => Date.now() };

/* ---------- 事件、取消 ---------- */
class Events {
  #on = new Map();
  addEventListener(type, fn) { if (!this.#on.has(type)) this.#on.set(type, new Set()); this.#on.get(type).add(fn); }
  removeEventListener(type, fn) { this.#on.get(type)?.delete(fn); }
  dispatchEvent(e) { for (const fn of [...(this.#on.get(e.type) || [])]) { try { fn.call(this, e); } catch (err) { console.error(err); } } return true; }
}
globalThis.EventTarget ??= Events;
globalThis.AbortSignal ??= class extends Events { aborted = false; };
globalThis.AbortController ??= class {
  signal = new globalThis.AbortSignal();
  abort() { if (this.signal.aborted) return; this.signal.aborted = true; this.signal.dispatchEvent({ type: "abort" }); }
};

/* ---------- 連網路 ---------- */
const calls = new Map();
globalThis.fetch = (url, { method = "GET", headers = {}, body = null, signal } = {}) => new Promise((ok, no) => {
  const id = ++seq, stop = () => { if (calls.delete(id)) N.unhttp(id); no(Object.assign(new Error("取消了"), { name: "AbortError" })); };
  if (signal?.aborted) { stop(); return; }
  signal?.addEventListener("abort", stop);
  calls.set(id, { url: String(url), ok, no, done: () => signal?.removeEventListener("abort", stop) });
  N.http(id, method, String(url), JSON.stringify(headers), body == null ? null : String(body));
});
globalThis.ZO_HTTP = (id, status, text, error, heads) => {
  const c = calls.get(id);
  if (!c) return;
  calls.delete(id);
  c.done();
  if (error) { c.no(new TypeError(error)); return; }
  const list = new Map(Object.entries(JSON.parse(heads || "{}")).map(([k, v]) => [k.toLowerCase(), String(v)])), at = (k) => String(k).toLowerCase();
  c.ok({ ok: status >= 200 && status < 300, status, url: c.url, headers: { get: (k) => list.get(at(k)) ?? null, has: (k) => list.has(at(k)) }, text: async () => text, json: async () => JSON.parse(text) });
};

/* ---------- 亂數、指紋、文字編碼 ---------- */
globalThis.TextEncoder ??= class {
  encode(s) {
    const out = [];
    for (const ch of String(s ?? "")) {
      const c = ch.codePointAt(0);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return Uint8Array.from(out);
  }
};
globalThis.TextDecoder ??= class {
  decode(bytes) {
    const b = bytes ? new Uint8Array(bytes.buffer || bytes, bytes.byteOffset || 0, bytes.byteLength) : [];
    let s = "";
    for (let i = 0; i < b.length;) {
      const c = b[i], n = c < 0x80 ? 0 : c >= 0xf0 && c < 0xf5 ? 3 : c >= 0xe0 ? 2 : c >= 0xc2 ? 1 : -1;
      let v = n === 0 ? c : n < 0 || n === 2 && c > 0xef ? -1 : c & (0x3f >> n), k = 1;
      for (; v >= 0 && k <= n; k++) v = (b[i + k] & 0xc0) === 0x80 ? (v << 6) | (b[i + k] & 63) : -1;
      if (v < 0) { s += "\ufffd"; i += 1; } else { s += String.fromCodePoint(v); i += n + 1; }
    }
    return s;
  }
};
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
globalThis.btoa ??= (s) => {
  let out = "";
  for (let i = 0; i < s.length; i += 3) {
    const a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2), n = (a << 16) | ((b || 0) << 8) | (c || 0);
    out += B64[n >> 18] + B64[(n >> 12) & 63] + (i + 1 < s.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < s.length ? B64[n & 63] : "=");
  }
  return out;
};
globalThis.atob ??= (t) => {
  const s = String(t).replace(/[\s=]/g, "");
  let out = "", n = 0, bits = 0;
  for (const ch of s) {
    const v = B64.indexOf(ch);
    if (v < 0) throw new Error("不是 base64");
    n = (n << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; out += String.fromCharCode((n >> bits) & 255); }
  }
  return out;
};
globalThis.crypto ??= {
  getRandomValues(a) { const r = N.random(a.length * a.BYTES_PER_ELEMENT), v = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < v.length; i++) v[i] = r[i]; return a; },
  randomUUID() { const h = [...this.getRandomValues(new Uint8Array(16))].map((x, i) => (i === 6 ? (x & 15) | 64 : i === 8 ? (x & 63) | 128 : x).toString(16).padStart(2, "0")).join(""); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; },
  subtle: { digest: async (_, data) => Uint8Array.from(N.sha256([...new Uint8Array(data.buffer || data, data.byteOffset || 0, data.byteLength)])).buffer },
};

/* ---------- 網址 ---------- */
const plus = (s) => encodeURIComponent(s).replace(/%20/g, "+").replace(/[!'()~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const unplus = (s) => { try { return decodeURIComponent(s.replace(/\+/g, " ")); } catch { return s; } };
globalThis.URLSearchParams ??= class {
  constructor(init = "") {
    this.list = typeof init === "string" ? init.replace(/^\?/, "").split("&").filter(Boolean).map((kv) => { const i = kv.indexOf("="); return i < 0 ? [unplus(kv), ""] : [unplus(kv.slice(0, i)), unplus(kv.slice(i + 1))]; })
      : (init?.[Symbol.iterator] ? [...init] : Object.entries(init || {})).map(([k, v]) => [String(k), String(v)]);
  }
  get(k) { const x = this.list.find((e) => e[0] === k); return x ? x[1] : null; }
  getAll(k) { return this.list.filter((e) => e[0] === k).map((e) => e[1]); }
  has(k) { return this.list.some((e) => e[0] === k); }
  set(k, v) { const i = this.list.findIndex((e) => e[0] === k); if (i < 0) this.list.push([k, String(v)]); else { this.list[i] = [k, String(v)]; this.list = this.list.filter((e, j) => j <= i || e[0] !== k); } }
  append(k, v) { this.list.push([String(k), String(v)]); }
  delete(k) { this.list = this.list.filter((e) => e[0] !== k); }
  entries() { return this.list[Symbol.iterator](); }
  [Symbol.iterator]() { return this.entries(); }
  forEach(fn) { for (const [k, v] of this.list) fn(v, k, this); }
  toString() { return this.list.map(([k, v]) => `${plus(k)}=${plus(v)}`).join("&"); }
};
/** 夠用的 URL：只收「協定://主機」這種。中文網域、路徑交給 Swift 的 Foundation 整理（N.url），沒有的話照字面 */
globalThis.URL ??= class {
  constructor(text, base) {
    let s = String(text).trim();
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) {
      if (!base) throw new TypeError(`不是網址：${s}`);
      const b = new globalThis.URL(base);
      s = s.startsWith("//") ? b.protocol + s : s.startsWith("/") ? b.origin + s : s.startsWith("?") ? b.origin + b.pathname + s : b.origin + b.pathname.replace(/[^/]*$/, "") + s;
    }
    const m = /^([a-z][a-z0-9+.-]*:)\/\/(?:([^:@/?#]*)(?::([^@/?#]*))?@)?([^:/?#\\\s]+)(?::(\d*))?([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(s.replace(/\\/g, "/"));
    if (!m) throw new TypeError(`不是網址：${s}`);
    const enc = (x) => encodeURI(x || "").replace(/%25(?=[0-9a-f]{2})/gi, "%");
    this.protocol = m[1].toLowerCase(); this.username = m[2] || ""; this.password = m[3] || "";
    const host = m[4].toLowerCase();
    this.hostname = /[^\x00-\x7f]/.test(host) ? N.host?.(host) || host : host;
    if (!this.hostname || /[<>^|%"`{}]/.test(this.hostname)) throw new TypeError(`不是網址：${s}`);
    this.port = m[5] && m[5] !== { "http:": "80", "https:": "443" }[this.protocol] ? m[5] : "";
    const parts = [];
    for (const p of (m[6] || "/").split("/").slice(1)) { if (p === "..") parts.pop(); else if (p !== ".") parts.push(p); }
    this.pathname = `/${enc(parts.join("/"))}`;
    this.search = m[7] && m[7] !== "?" ? enc(m[7]) : ""; this.hash = m[8] && m[8] !== "#" ? enc(m[8]) : "";
    this.searchParams = new globalThis.URLSearchParams(this.search);
  }
  get host() { return this.hostname + (this.port ? `:${this.port}` : ""); }
  get origin() { return `${this.protocol}//${this.host}`; }
  get href() { return `${this.protocol}//${this.username ? `${this.username}${this.password ? `:${this.password}` : ""}@` : ""}${this.host}${this.pathname}${this.search}${this.hash}`; }
  toString() { return this.href; }
};

/* ---------- 瀏覽器的樣子：只留規則會讀到的那幾樣 ---------- */
const doc = new Events();
Object.assign(doc, { hidden: false, cookie: "", documentElement: { dataset: conf.live == null ? {} : { live: conf.live } }, getElementById: () => null, querySelector: () => null });
globalThis.document = doc;
globalThis.navigator = { userAgent: conf.phone === "droid" ? "ZOARE Android app" : "ZOARE iPhone app", onLine: true, maxTouchPoints: 5, language: "zh-TW" };
globalThis.location = { search: "", pathname: "/app/", hash: "", origin: conf.live || conf.web || "", href: "" };
const move = (state, _, url) => { globalThis.history.state = state; if (url != null) { const { pathname, search, hash } = new globalThis.URL(url, `https://app.local${globalThis.location.pathname}`); Object.assign(globalThis.location, { pathname, search, hash }); } };
globalThis.history = { state: null, replaceState: move, pushState: move };
/** app 到背後去、回到前面（Swift 會叫）：規則裡「回來就更新」「離開前先送出去」都看這個 */
globalThis.ZO_AWAKE = (on) => { if (doc.hidden === !on) return; doc.hidden = !on; doc.dispatchEvent({ type: "visibilitychange" }); };
globalThis.ZO_ONLINE = (on) => { globalThis.navigator.onLine = on; };
