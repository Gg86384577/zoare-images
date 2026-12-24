// 許願的規則：客人的 app（填）和老闆的 app（回）都用這一份；跟伺服器的 app-wish.js 是同一套，測試會對。
// 這一支只有規則和字，不碰畫面、不碰儲存。

/** 三區，跟 LINE 選單、首頁上面那三顆一樣 */
export const WISH_ZONES = [["jp", "IP批發"], ["women", "女裝批發"], ["daigou", "各國代購"]];
/** 代購想從哪一國買 */
export const WISH_FROM = [["jp", "日本"], ["kr", "韓國"], ["other", "其他國家"]];
/** 預計什麼時候訂（老闆 12/24：許願要先問大概想批幾個、預計什麼時候訂） */
export const WISH_WHEN = [["now", "找到就訂"], ["week", "一週內"], ["month", "這個月內"], ["later", "下個月以後"], ["unsure", "還不確定"]];
export const WISH_LIMIT = { text: 200, link: 1500, linkRaw: 2000, qty: 9999, reply: 200, perDay: 5, open: 10, kept: 30, pic: 170000 };
/** 「大概幾個」下面那排可以直接點的數字 */
export const WISH_QUICK = { jp: [6, 12, 30, 60, 100], women: [2, 6, 10, 20, 50], daigou: [1, 2, 5, 10, 20] };
/** 狀態。new、look＝還在等回覆；good＝有好消息（畫面上亮起來） */
export const WISH_STATE = {
  new: { label: "已送出", say: "收到了。有消息會用 LINE 通知你。" },
  look: { label: "在找了", say: "正在幫你問。有消息會用 LINE 通知你。" },
  found: { label: "找到了", good: true },
  listed: { label: "上架了", good: true },
  none: { label: "找不到" },
};
const nameIn = (pairs, id) => (pairs.find((p) => p[0] === id) || [])[1] || "";
export const zoneName = (id) => nameIn(WISH_ZONES, id);
export const fromName = (id) => nameIn(WISH_FROM, id);
export const whenName = (id) => nameIn(WISH_WHEN, id);
export const stateOf = (w) => WISH_STATE[w && w.st] || WISH_STATE.new;
export const isOpen = (w) => !!w && (w.st === "new" || w.st === "look");

/** 批發問「想批幾個」，代購問「想買幾個」 */
export const qtyAsk = (zone) => (zone === "daigou" ? "大概想買幾個？" : "大概想批幾個？");
/** 哪一區（代購加哪一國）：各國代購・韓國 */
export const whereText = (w) => [zoneName(w.zone), w.zone === "daigou" ? fromName(w.from) : ""].filter(Boolean).join("・");
/** 一句話說完數量和時間：大概 30 個・一週內訂 */
export function planText(w) {
  const when = w.when === "now" ? "找到就訂" : w.when === "unsure" ? "還不確定什麼時候訂" : w.when ? `${whenName(w.when)}訂` : "";
  return [w.qty > 0 ? `大概 ${w.qty} 個` : "", when].filter(Boolean).join("・");
}

/** 一段字：看不到的控制字元拿掉、連續空行收成一行、頭尾空白拿掉 */
export const cleanText = (x) => (typeof x === "string" || typeof x === "number" ? String(x) : "")
  .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\n{2,}/g, "\n").trim();

/** 網域要像網域：中間有點、最後一段是英文字（或 xn-- 開頭的中文網域）。「5」「localhost」「192.168.1.1」都不算 */
const HOST = /^[^.\s]+(\.[^.\s]+)*\.(?:[a-z]{2,}|xn--[a-z0-9-]+)$/i;
const linkText = (x) => cleanText(x).replace(/\s+/g, "");
const asUrl = (s) => new URL(/^https?:\/\//i.test(s) ? s : "https://" + s);
/**
 * 客人貼的連結：只收 http、https 的網址。沒填回 ""；不對、太長回 null。
 * 長度看兩個：貼上來的最多 linkRaw 個字，整理成標準寫法之後（中文會變成 %E5… 一個字九個字元）最多 link 個字。
 * 蝦皮、淘寶那種帶中文品名的網址很長，所以放寬到這麼多。伺服器（app-wish.js 的 linkOf）是同一套。
 */
export function fixLink(x) {
  const s = linkText(x);
  if (!s) return "";
  if (s.length > WISH_LIMIT.linkRaw) return null;
  let u;
  try { u = asUrl(s); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || !HOST.test(u.hostname)) return null;
  return u.href.length > WISH_LIMIT.link ? null : u.href;
}
/** 這個連結是「太長」才不收的嗎（跟「看起來不對」分開講，客人才知道要怎麼改） */
export function linkLong(x) {
  const s = linkText(x);
  if (s.length > WISH_LIMIT.linkRaw) return true;
  try { return asUrl(s).href.length > WISH_LIMIT.link; } catch { return false; }
}
/** 連結只給人看網域（example.com） */
export const hostOf = (link) => { try { return new URL(link).hostname.replace(/^www\./, ""); } catch { return ""; } };

/**
 * 送出前檢查。可以送：{ ok: true, wish: { zone, from, text, qty, when, link } }
 * 不行：{ ok: false, field: 哪一格（zone｜qty｜when｜text｜link）, error: 給客人看的話 }——照畫面由上到下的順序，先說第一個沒填好的：
 * 先問數量和時間（老闆 12/24），再問想要什麼
 */
export function checkWish(d = {}) {
  const zone = WISH_ZONES.some((z) => z[0] === d.zone) ? d.zone : "";
  if (!zone) return { ok: false, field: "zone", error: "請選要許願哪一區的商品" };
  const from = zone === "daigou" && WISH_FROM.some((f) => f[0] === d.from) ? d.from : "";
  const n = typeof d.qty === "number" ? d.qty : /^\d+$/.test(String(d.qty ?? "").trim()) ? Number(String(d.qty).trim()) : NaN;
  if (!(Number.isInteger(n) && n >= 1 && n <= WISH_LIMIT.qty)) return { ok: false, field: "qty", error: zone === "daigou" ? "請填大概想買幾個" : "請填大概想批幾個" };
  const when = WISH_WHEN.some((x) => x[0] === d.when) ? d.when : "";
  if (!when) return { ok: false, field: "when", error: "請選預計什麼時候訂" };
  const text = typeof d.text === "string" ? cleanText(d.text) : "";
  if (text.replace(/\s/g, "").length < 2) return { ok: false, field: "text", error: "請寫想要的商品（品名、角色、款式都可以）" };
  if (text.length > WISH_LIMIT.text) return { ok: false, field: "text", error: `最多 ${WISH_LIMIT.text} 個字` };
  const link = fixLink(d.link);
  if (link === null) return { ok: false, field: "link", error: linkLong(d.link) ? "連結太長了，請貼短一點的網址（或先不填）" : "連結看起來不對，請貼完整的網址（或先不填）" };
  return { ok: true, wish: { zone, from, text, qty: n, when, link } };
}

/** 老闆回覆前檢查。可以送：{ ok: true, reply: { st, reply, pid } } */
export function checkReply(d = {}) {
  const st = ["look", "found", "listed", "none"].includes(d.st) ? d.st : "";
  if (!st) return { ok: false, field: "st", error: "請選一個結果" };
  const reply = cleanText(d.reply);
  if (reply.length > WISH_LIMIT.reply) return { ok: false, field: "reply", error: `回覆最多 ${WISH_LIMIT.reply} 個字` };
  const pid = pidIn(d.pid);
  if (pid === null) return { ok: false, field: "pid", error: "商品代號看起來不對，貼那個商品的連結就可以" };
  if (st === "listed" && !pid) return { ok: false, field: "pid", error: "上架了要貼是哪一個商品，客人才點得到" };
  return { ok: true, reply: { st, reply, pid: st === "none" ? "" : pid } };
}
/**
 * 老闆貼商品連結（…/app/?p=代號，連品名一起貼也可以）或直接打代號 → 代號。沒填回 ""；不對回 null。
 * 只收商城自己的商品連結：VIP 自己商城的連結（有 m=，那個 p 是別人店裡的上架代號）、別的網站的網址（剛好也有 p=）都不收，
 * 不然客人收到「上架了」點進去是找不到的商品。
 */
export function pidIn(x) {
  const text = cleanText(x), s = text.replace(/\s+/g, "");
  if (!s) return "";
  const PID = /^[A-Za-z0-9_-]{1,40}$/;
  if (PID.test(s)) return s;
  // 有寫 https:// 的照那個網址；沒寫的（?p=代號、/app/?p=代號、shop.tw/app/?p=代號）接在一個假的網域後面看
  const hit = /https?:\/\/[^\s]+/i.exec(text);
  const word = text.split(/\s+/).find((w) => /[?&]p=/.test(w)) || s;              // 後面接著品名、價格的，只看連結那一段
  let u;
  try { u = hit ? new URL(hit[0]) : new URL(word, "https://app.invalid/app/"); } catch { return null; }
  if (!/\/app\/(?:index\.html)?$/.test(u.pathname) || u.searchParams.has("m")) return null;
  const p = u.searchParams.get("p") || "";
  return PID.test(p) ? p : null;
}
