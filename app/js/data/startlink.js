// 開 app 的連結。貼在 LINE、社群上的網址後面可以帶這幾個字：
//   ?z=jp｜women｜daigou     直接到那一區（LINE 官方選單上面三顆按鈕用的就是這個）
//   ?p=<商品代號>            直接打開那個商品（要先登入；登入完會回到這個商品）
//   ?go=wish（可以再加 &z=）  直接打開許願
//   ?go=install              直接打開「裝到手機」；&b=1＝從 LINE 換到手機的瀏覽器，東西已經打包好了（live/bag.js）
//   ?go=me                   直接到「我的」（點了手機通知：付款、到貨、出貨）
//   ?go=app                  從主畫面的 app 去登入，登入完停在別的瀏覽器：告訴他怎麼把登入帶回去
//   ?m=<商城代號>&p=<代號>    VIP 自己的商城：客人不用登入，點開就是那個商品；沒帶 p 就是整家店
// 這一支只管「看懂」和「組出來」，不碰畫面和網址列，伺服器的測試也拿它來對（app-live.js 有一份同樣的規則）。

/** 三區的代號。左邊是連結上可以寫的字（LINE 選單、舊網址的叫法都收），右邊是 app 裡的代號 */
const ZONE = new Map(Object.entries({ jp: "jp", ip: "jp", shop: "jp", women: "women", w: "women", daigou: "daigou", dg: "daigou" }));
export const zoneOf = (v) => ZONE.get(String(v ?? "").trim().toLowerCase()) || "";      // 用 Map 查：連結上寫 constructor、__proto__ 這種字也只會是「沒有這一區」

/** 代號只收英文、數字、底線、減號，最多 40 個字（其他的一律當沒帶，不會拿去拼網址） */
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const idOf = (v) => (ID.test(String(v ?? "")) ? String(v) : "");

/** 連結上會用掉的字（登入代號 t 不歸這裡管） */
export const START_KEYS = ["z", "p", "go", "m", "b"];

/** 網址的 ?… → { z }｜{ p }｜{ go: "wish", z? }｜{ go: "install", b? }｜{ go: "app" }｜{ go: "me" }｜{ m, p? }；沒帶、或帶的東西不對，就是 null */
export function parseStart(search) {
  let q;
  try { q = new URLSearchParams(String(search ?? "")); } catch { return null; }
  const m = idOf(q.get("m")), p = idOf(q.get("p")), z = zoneOf(q.get("z")), go = q.get("go"), wish = go === "wish";
  if (m) return p ? { m, p } : { m };
  if (p) return { p };
  if (go === "install") return q.get("b") === "1" ? { go, b: "1" } : { go };
  if (go === "app" || go === "me") return { go };
  if (wish) return z ? { go: "wish", z } : { go: "wish" };
  return z ? { z } : null;
}

/** { z, p, go, m, b } → "?z=women"。順序固定，哪裡組出來的都一樣；沒東西就是空字串 */
export function startQuery(s) {
  const got = parseStart(new URLSearchParams(Object.entries(s || {}).filter(([k, v]) => START_KEYS.includes(k) && v)).toString());
  if (!got) return "";
  const q = new URLSearchParams();
  for (const k of ["m", "go", "z", "p", "b"]) if (got[k]) q.set(k, got[k]);
  return `?${q}`;
}

/** 一個商品自己的連結（客人版商品頁的「分享」用）。base 是網站的根；代號不對就回空字串 */
export const itemLink = (base, id) => { const q = startQuery({ p: id }); return q ? `${String(base || "").replace(/\/+$/, "")}/app/${q}` : ""; };
/** 分享出去的字：品名一行、連結一行。不寫價格（批發的價格看會員等級；代購大家同價，但價格會調） */
export const shareText = (name, url) => `${String(name ?? "").replace(/\s+/g, " ").trim()}\n${url}`;
/** 用 LINE 傳給朋友、群組（打開 LINE 讓他選要傳給誰） */
export const lineShareUrl = (text) => `https://line.me/R/share?text=${encodeURIComponent(text)}`;

/**
 * 還沒登入就點了連結：登入時把「要去哪」交給伺服器，登入完它帶回來（在別的瀏覽器登入完也回得來）。
 * 寫成一小段字：p-<代號>｜z-<區>｜wish-<區>｜wish-all（許願，沒指定哪一區）｜go-install｜go-app。VIP 商城的連結不用登入，不會走到這裡。
 * 沒指定區的許願連結（LINE 通知「打開 app 看」用的就是這個）不能硬塞一區：帶了區會直接開表單，客人要看的是我們的回覆。
 */
export function carryOf(s) {
  if (!s || s.m) return "";
  if (s.p) return idOf(s.p) ? `p-${s.p}` : "";
  if (s.go === "wish") return `wish-${zoneOf(s.z) || "all"}`;
  if (s.go === "install" || s.go === "app") return `go-${s.go}`;
  return zoneOf(s.z) ? `z-${zoneOf(s.z)}` : "";
}
/** 伺服器帶回來的那一小段字 → { p }｜{ z }｜{ go, z }｜{ go }；看不懂就是 null */
export function fromCarry(text) {
  const m = /^(p|z|wish|go)-([A-Za-z0-9_-]{1,40})$/.exec(String(text ?? ""));
  if (!m) return null;
  if (m[1] === "go") return m[2] === "install" || m[2] === "app" ? { go: m[2] } : null;
  if (m[1] === "p") return { p: m[2] };
  if (m[1] === "wish" && m[2] === "all") return { go: "wish" };
  const z = zoneOf(m[2]);
  return !z ? null : m[1] === "wish" ? { go: "wish", z } : { z };
}

/** 這個連結要去的地方，用一句話說（登入封面上寫給客人看） */
export function startSay(s, names = { jp: "IP批發", women: "女裝批發", daigou: "各國代購" }) {
  if (!s) return "";
  if (s.p) return "登入後直接帶你到那個商品";
  if (s.go === "wish") return "登入後就能許願想要的商品";
  if (s.go === "install") return "登入後就帶你裝到手機";
  return s.z ? `登入後直接到「${names[s.z]}」` : "";
}
