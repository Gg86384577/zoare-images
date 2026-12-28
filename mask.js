// 對外資料遮蔽：客人看得到的商品資料不能出現廠商名、品番。後台、訂單、叫貨仍用原始資料。
// 還原：shop.js 拿掉 mask.js 的 import 與呼叫（或 git revert 這次 commit）。
export const VENDOR = /^309(?=\s)|(?<![A-Za-z])(?:Kamio|CRUX|T['’]s ?Factory|Nakajima|J['’]s ?Planning|NIC|Marimo ?Craft|Unic|OST|A ?Planning|Sun ?Arrow|Hatakeyama|K-company|RE-MENT|Bushiroad|Ensky|GPS|Dreams|F-?toys|PARADE|Tomantoys|FuRyu|Eikoh|SEGA)(?![A-Za-z])|萬代南夢宮|萬代|バンダイ|三英貿易|三英|畠山|森本產業|森本|中央煽賣|フリュー|リーメント/gi;
// 客服紅線用同一份廠商名單。每次新建，避免 /g 的 lastIndex 把下一次比對吃掉。
export const mentionsVendor = (s) => new RegExp(VENDOR.source, "i").test(String(s || ""));
const CODE = /\s*品番\S*(?:\s+[A-Z]{2,}\d+\S*)?/g; // 廠商自己的編號（「品番SSR181」）：跟 app 的 tidyName 同一套
export const scrub = (s) => String(s || "").replace(VENDOR, "").replace(CODE, "").replace(/（\s*）|\(\s*\)|【\s*】/g, "").replace(/\s{2,}/g, " ").trim();
function fnv(s, h) { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); }
const ID = new Map();
export function pubKey(k) {
  k = String(k || "");
  if (/^(MEMBER|PACK)\|/.test(k)) return k; // 會員方案代號前端寫死，本身沒有廠商資訊
  let v = ID.get(k);
  if (!v) { v = (k.startsWith("韓系女裝") ? "韓系女裝|" : "") + "p" + fnv(k, 2166136261) + fnv(k, 0x5bd1e995); ID.set(k, v); }
  return v;
}
const SG = "少量・";
// 湊單分組：同一廠商 → 同一個代號
export function pubGroup(m) {
  m = String(m || "");
  if (!m) return "";
  if (m.startsWith(SG)) return SG + scrub(m.slice(SG.length));
  if (m === "跳樓大拍賣") return m;
  return "湊單組 " + fnv("g|" + m, 2166136261).toUpperCase();
}
export const pubBrand = (b) => scrub(b).replace(/^[・\s]+/, "") || "角色雜貨";
// 圖檔路徑含廠商名時改走 /shop/i/ 混淆網址（不用讀商品清單就能解回）
const RAW = "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/";
const xor = (b) => b.map((c, i) => c ^ (0x5a + (i % 31)));
const hex = (s) => [...xor(new TextEncoder().encode(s))].map((c) => c.toString(16).padStart(2, "0")).join("");
export const pubImg = (url, base) => (url && url.startsWith(RAW) && scrub(url) !== url ? base + "/shop/i/" + hex(url.slice(RAW.length)) : url);
export function imgSource(id) {
  if (!/^(?:[0-9a-f]{2}){1,300}$/.test(id)) return "";
  const path = new TextDecoder().decode(xor(Uint8Array.from(id.match(/../g), (h) => parseInt(h, 16))));
  return /^[^?#\\]+$/.test(path) && !path.includes("..") ? RAW + path : "";
}
/** 少量叫貨那一組的代號是用原本的品名截的，遮掉廠商名之後長度會變：跟 app 自己組的不一樣時才另外給 */
function smallPool(x) {
  const id = x.su ? pubGroup(SG + String(x.n).slice(0, 24)) : "";
  return id && id !== (SG + scrub(x.n).slice(0, 24)).trim() ? { sp: id } : {};
}
export function pubItem(x, base = "") {
  if (x.mem) return x;
  return { ...x, img: pubImg(x.img, base), k: pubKey(x.k), n: scrub(x.n), b: pubBrand(x.b), s: scrub(x.s), pk: scrub(x.pk), jan: "", m: pubGroup(x.m),
    c: (x.c || []).filter((c) => scrub(c) === c), ...smallPool(x), ...(x.alt ? { alt: pubKey(x.alt) } : {}), ...(x.gi && x.gi.length ? { gi: x.gi.map((u) => pubImg(u, base)) } : {}) };
}
// 客人送回來的代號（新代號或舊 key）都找得到原商品
export function pubLookup(items) {
  const map = new Map();
  for (const x of items) {
    map.set(x.k, x);
    map.set(x.sg ? pubKey(x.base) + "|S" : pubKey(x.k), x);
  }
  return map;
}
