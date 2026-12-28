import { brandLogo, brandMotion } from "./brand-visuals.js";
import { scrub, pubKey, pubGroup, pubBrand, pubImg, imgSource, pubItem, pubLookup } from "./mask.js";
import { readMany } from "./kv-read.js";
import { PRICE } from "./catalog-lock.js";
import { outPage } from "./app-invite.js";
import { isUid, isLine, whoNow, unseal, ticketFor, landing, LINE_STATE } from "./who-id.js";
// ZOARÉ 線上訂購網站：客人在 LINE 裡點個人連結 → 瀏覽商品、加入購物車、送出訂單
// 價格一律由伺服器依目錄與會員等級重新計算，客人改網頁也改不了價格。

export const COMMUNITY_URL = "https://line.me/ti/g2/QObEHrBRTIFBep2NM-XNcM5bgyzH_uFH0afUgg?utm_source=invitation&utm_medium=QR_code&utm_campaign=default";
export const COMMUNITY_QR = "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/community_qr.jpg";
export function communityCard() {
  return { type: "flex", altText: "加入 ZOARÉ LINE 社群", contents: { type: "bubble", size: "kilo",
    hero: { type: "image", url: COMMUNITY_QR, size: "full", aspectRatio: "1:1", aspectMode: "fit", backgroundColor: "#FFFFFF", action: { type: "uri", label: "加入社群", uri: COMMUNITY_URL } },
    body: { type: "box", layout: "vertical", spacing: "sm", contents: [
      { type: "text", text: "📣 加入 ZOARÉ LINE 社群", weight: "bold", size: "md" },
      { type: "text", text: "新品、開團、結單倒數第一時間看到，還有社群限定消息", wrap: true, size: "sm", color: "#6E655B" } ] },
    footer: { type: "box", layout: "vertical", contents: [{ type: "button", style: "primary", color: "#2A2826", height: "sm", action: { type: "uri", label: "掃碼或點這裡加入", uri: COMMUNITY_URL } }] } } };
}
export const SHOP_BASE = "https://shiny-mud-319f.ojason90816-a70.workers.dev"
// LIFF 登入入口（LINE Developers → 佐阿雷 LINE登入 channel → LIFF「ZOARE 批發商城登入」）；channel ID 是前面那段數字
const LIFF_ID = (env) => env.LIFF_ID || "2011841725-ejQRrbeQ";;
const TIER_NAME = { vip: "VIP 會員", member: "一般會員", none: "非會員" };

// ---------- 個人連結簽章（用 LINE Channel Secret 簽，別人猜不到） ----------
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function sign(env, uid) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.LINE_CHANNEL_SECRET + ":shop"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(uid));
  return b64url(sig).slice(0, 22);
}
// 登入代號＝誰.簽名，後面可能接著第幾版（之前發出去的都沒有版次，照樣能用）。
// 拿掉一種登入、刪除帳號的時候換一版（kickOut），之前發出去的就都不能用了：別支手機要重新登入。
// tv:<…> 記著現在是哪一版（換的那個時間）。名字是算出來的，看不出是誰，所以刪除帳號之後也可以留著
const CUT = 22, verOf36 = (x) => (/^[0-9a-z]{1,10}$/.test(x || "") ? parseInt(x, 36) : 0);
const codeWith = async (env, uid, ver) => `${uid}.${await sign(env, ver ? `${uid}#${ver}` : uid)}${ver ? ver.toString(36) : ""}`;
const verKey = async (env, uid) => "tv:" + (await sign(env, "tv:" + uid));
const verNow = async (env, uid) => (env.SESSIONS ? verOf36(await env.SESSIONS.get(await verKey(env, uid))) : 0);
/** 這個人現在的登入代號 */
export const loginCode = async (env, uid) => codeWith(env, uid, await verNow(env, uid));
/** 之前發給這幾個帳號的登入代號都不能用了。put＝寫一筆；gone＝因為帳號刪掉了。回傳 (uid) => 新的代號（不用再讀資料庫：剛寫的不一定馬上看得到） */
export async function kickOut(env, uids, put, { now = Date.now(), gone = false } = {}) {
  for (const uid of uids) await put(await verKey(env, uid), now.toString(36), { expirationTtl: 400 * 86400, ...(gone ? { metadata: { gone: 1 } } : {}) });
  return (uid) => codeWith(env, uid, now);
}
/** 這個登入代號不能用，是不是因為那個帳號已經刪掉了：打開 app 的時候說清楚，不要只說「登入過期」 */
export async function goneCode(env, t) {
  const [uid, code] = String(t || "").split("."), ver = verOf36((code || "").slice(CUT));
  if (!isUid(uid) || !code || (await codeWith(env, uid, ver)) !== `${uid}.${code}`) return false;
  const { value, metadata } = await env.SESSIONS.getWithMetadata(await verKey(env, uid));
  return !!(metadata && metadata.gone) && ver < verOf36(value);
}
export async function shopLink(env, uid) {
  return `${SHOP_BASE}/shop?t=${await loginCode(env, uid)}`;
}
/** 條碼、編號 → 那一款（藏起來的重複款，換成看得到的那一款） */
const byCode = (items, key) => { const it = items.find((x) => x.jan === key || x.code === key); return it && it.hid && it._alt ? it._alt : it; };
/**
 * 自動回覆裡「下單」那一行的連結。帶的是條碼或編號，可是網站的清單不放這兩樣，照它搜會一款都找不到：換成清單上的品名；女裝有自己的網站。
 * 不是條碼、編號的（角色名…）照原樣搜。以前發出去的連結，打開的時候在 handleShop 換過來。
 */
export function buyLink(items, link, key) {
  const k = String(key || "").trim(), it = k && byCode(items, k);
  return it && isWomenLine(it) ? link.replace("/shop?", "/women?") : link + "&q=" + encodeURIComponent((it && scrub(it.n).slice(0, 30)) || k);
}
/** 登入代號 → 是誰（LINE、Google、Apple 登入的都收，見 who-id.js）。後來跟別的帳號合在一起的，回合起來之後的那一個，手機裡存的舊代號不用重新登入 */
async function verifyToken(env, t) {
  const [uid, code] = String(t || "").split(".");
  if (!isUid(uid) || !code) return null;
  const ver = verOf36(code.slice(CUT));
  if ((await codeWith(env, uid, ver)) !== `${uid}.${code}`) return null;
  const [now, who] = await Promise.all([verNow(env, uid), whoNow(env, uid)]);
  return ver >= now ? who : null;                      // 比資料庫看到的還新：剛剛才換的，那個機房還沒看到，一樣收
}
export async function getTier(env, uid) {
  if (!env.SESSIONS) return "none";
  const t = (await env.SESSIONS.get("tier:" + uid)) || "none";
  if (t === "none") return t;
  const until = Number(await env.SESSIONS.get("tx:" + uid)) || 0;
  if (until && until < Date.now()) return "none"; // 到期就停止
  return t;
}
// ---------- 會員期限 ----------
// 期限算到到期日當天 23:59（台灣時間）；預設 1 個月
const TW = 8 * 3600e3;
export function fmtDay(ms) { const d = new Date(ms + TW); return `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}`; }
function addPeriod(fromMs, { months = 0, days = 0 }) {
  const d = new Date(fromMs + TW);
  const day = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last) + days);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59) - TW;
}
export async function memberInfo(env, uid) {
  const tier = await getTier(env, uid);
  const until = tier === "none" ? 0 : Number(await env.SESSIONS.get("tx:" + uid)) || 0;
  return { tier, until, days: until ? Math.max(0, Math.ceil((until - Date.now()) / 86400e3)) : null };
}
// 設定會員：period = {months, days} 或 {until: ms}；extend=true 時同等級還沒到期就從原到期日往後加
export async function setMembership(env, uid, tier, period = { months: 1 }, extend = true) {
  if (!extend) await env.SESSIONS.put("txh:" + uid, String(Date.now()), { expirationTtl: 60 * 86400 }); // 老闆手動設的（extend=false）：之後收回沒付款的會員單，不會動到他設的
  if (tier !== "vip" && tier !== "member") { await env.SESSIONS.delete("tier:" + uid); await env.SESSIONS.delete("tx:" + uid); return { tier: "none", until: 0 }; }
  const cur = await memberInfo(env, uid);
  let until;
  if (period.until) until = period.until;
  else {
    const base = extend && cur.tier === tier && cur.until > Date.now() ? cur.until : Date.now();
    until = addPeriod(base, period);
  }
  const ttl = Math.max(120, Math.ceil((until - Date.now()) / 1000) + 7 * 86400);
  await env.SESSIONS.put("tier:" + uid, tier, { expirationTtl: ttl });
  await env.SESSIONS.put("tx:" + uid, String(until), { expirationTtl: ttl });
  await env.SESSIONS.delete("txr:" + uid);
  return { tier, until };
}
// ---------- 會員單 ----------
// 下單會員方案，當下就先給會員（還沒付款也給）；取消、或 3 天沒付就收回。
// 每一張會員單自己記著給了什麼：memAt 什麼時候給的、prevTier／prevUntil 給之前的樣子、memUntil 給了之後到哪一天。
const memOf = (o) => (["vip", "member"].find((t) => (o.lines || []).some((l) => l.mem === t)) || "");
const memMonths = (o, mem) => Math.min(12, Math.max(1, ...(o.lines || []).filter((l) => l.mem === mem).map((l) => Math.floor(Number(l.q)) || 1))); // 買幾個月就給幾個月
const memTime = (o) => o.memAt || Date.parse(String(o.at).replace(" ", "T") + ":00+08:00") || 0;
// 收到錢了：下單時給的還在就不用再給；被收回過、或等級不一樣了，從現在重新給。已經是 VIP 的不會因為買一般會員被降級
async function payMem(env, o) {
  const mem = memOf(o);
  if (!mem) return null;
  const now = await memberInfo(env, o.uid);
  if (o.memUntil && !o.memReverted && now.tier === mem) return { tier: mem, until: o.memUntil };
  if (mem === "member" && now.tier === "vip") return now;
  const r = await setMembership(env, o.uid, mem, { months: memMonths(o, mem) });
  Object.assign(o, { memGranted: mem, memReverted: false, memAt: Date.now(), prevTier: now.tier, prevUntil: now.until, memUntil: r.until });
  return r;
}
// 會員單取消、刪除、太久沒付：只收回這一張給的。它後面還有別張會員單，就從「買這張之前的樣子」照順序重算，別張付過的錢不會跟著不見。
// 回傳收回之後的會員狀態；不用收回的（付過錢、已經收回過）回傳 null
async function revertMem(env, o) {
  if (!o || !o.memGranted || o.memReverted || o.paidAt || ["已付款", "已出貨"].includes(o.statusBefore || "")) return null;
  o.memReverted = true;
  const now = await memberInfo(env, o.uid), at = memTime(o);
  if (!o.memUntil || now.tier === "none" || Number(await env.SESSIONS.get("txh:" + o.uid)) > at) return now; // 這張沒有真的給、已經到期、或之後老闆手動設過
  const mine = JSON.parse((await env.SESSIONS.get("ou:" + o.uid)) || "[]").slice().reverse();
  const all = (await readMany(env, mine.map((x) => "o:" + x))).filter((x) => x.id === o.id || (x.memGranted && !x.memReverted && x.status !== "已取消"));
  all.sort((a, b) => memTime(a) - memTime(b));
  const later = all.slice(all.findIndex((x) => x.id === o.id) + 1), last = later.filter((x) => x.memUntil).pop() || o;
  if (now.until !== last.memUntil) return now; // 現在的期限不是會員單給的，不動
  let s = { tier: o.prevTier || "none", until: o.prevUntil || 0 };
  for (const x of later) {
    const t = memTime(x), was = JSON.stringify(x);
    if (s.until && s.until < t) s = { tier: "none", until: 0 };
    Object.assign(x, { prevTier: s.tier, prevUntil: s.until });
    if (x.memGranted === "vip" || s.tier !== "vip") s = { tier: x.memGranted, until: x.memUntil = addPeriod(s.tier === x.memGranted && s.until > t ? s.until : t, { months: memMonths(x, x.memGranted) }) };
    else delete x.memUntil;
    if (JSON.stringify(x) !== was) await saveOrder(env, x);
  }
  if (s.tier === "none" || (s.until && s.until < Date.now())) return await setMembership(env, o.uid, "none");
  return await setMembership(env, o.uid, s.tier, s.until ? { until: s.until } : { months: 1 });
}
export function parsePeriod(str) {
  const s = String(str || "");
  let m = s.match(/(\d+)\s*(?:個)?(?:多)?月/); if (m) return { months: +m[1] };
  m = s.match(/(\d+)\s*(?:天|日)/); if (m) return { days: +m[1] };
  m = s.match(/(\d+)\s*(?:週|周|星期)/); if (m) return { days: 7 * +m[1] };
  m = s.match(/(\d+)\s*年/); if (m) return { months: 12 * +m[1] };
  m = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})|(\d{1,2})[-/.](\d{1,2})/);
  if (m) { const y = m[1] ? +m[1] : new Date(Date.now() + TW).getUTCFullYear(); const mo = +(m[2] || m[4]), d = +(m[3] || m[5]);
    let until = Date.UTC(y, mo - 1, d, 23, 59, 59) - TW; if (!m[1] && until < Date.now()) until = Date.UTC(y + 1, mo - 1, d, 23, 59, 59) - TW; return { until }; }
  return null;
}

// ---------- 目錄（精簡版給網頁） ----------
const keyOf = (it) => (it.b || "") + "|" + (it.code || it.jan || it.n);
// 起批數：型錄的最低訂購量；沒寫的話用入數（例如「入数(インナー) 36 (2)」→ 36，取前面的數字）
function moqOf(it) {
  if (Number(it.moq)) return Number(it.moq);
  const m = /盲盒/.test(it.pack || "") ? null : (it.pack || "").match(/(\d+)/);
  return m ? Number(m[1]) : 0;
}
function packN(it) {
  const m = (it.pack || "").match(/(?:整盒|整箱)\s*(\d+)\s*個/);
  return m ? Number(m[1]) : 0;
}
let SLIM = null, SLIM_SRC = null, SLIM_TXT = null, SLIM_TXT_KEY = "";
function hashStr(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + s.length.toString(36); }
// 女裝官網（/women）的商品：品牌「韓系女裝 …」，跟日本批發分開下單（老闆 2026-11-26）
export const isWomenLine = (l) => /^韓系女裝/.test((l && l.b) || "");
export const platOf = (o) => o.plat || ((o.lines || []).some(isWomenLine) ? "women" : "jp");
const MEMBER_ITEMS = [
  { k: "MEMBER|VIP", n: "VIP 會員（月費）每月 10 張國內＋10 張國際運費券・VIP 專屬價", b: "ZOARÉ 會員方案", s: "", g: 1000, v: 1000, img: "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/member_vip.jpg?v=2", moq: 0, box: 0, pk: "", st: "", sh: "", dl: "", jan: "", ad: "", c: ["會員方案"], mem: "vip" },
  { k: "PACK|WEEK", n: "開團素材包・單週（10 款新品宣傳圖＋FB/IG/Threads 文案）VIP 免費，傳「素材包」領", b: "ZOARÉ 開團素材包", s: "", g: 149, v: 149, img: "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/pack_cover.jpg", moq: 0, box: 0, pk: "", pd: 7, st: "", sh: "", dl: "", jan: "", ad: "", c: ["會員方案"], mem: "pack" },
  { k: "PACK|MONTH", n: "開團素材包・包月 4 週（每週 10 款新品宣傳圖＋文案）VIP 免費", b: "ZOARÉ 開團素材包", s: "", g: 399, v: 399, img: "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/pack_cover.jpg", moq: 0, box: 0, pk: "", pd: 28, st: "", sh: "", dl: "", jan: "", ad: "", c: ["會員方案"], mem: "pack" },
  { k: "MEMBER|GEN", n: "一般會員（月費）每月 5 張國內運費券", b: "ZOARÉ 會員方案", s: "", g: 100, v: 100, img: "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/member_gen.jpg?v=2", moq: 0, box: 0, pk: "", st: "", sh: "", dl: "", jan: "", ad: "", c: ["會員方案"], mem: "member" },
];
// 網站多加的分類（LINE 選單按鈕有上限，不放這些）
const WEB_CATS = [
  { k: "蠟筆小新", w: ["蠟筆小新", "小新", "クレヨンしんちゃん"] }, { k: "Pickles 小青蛙", w: ["pickle", "ピクルス"] },
  { k: "夢奇奇", w: ["夢奇奇", "蒙奇奇", "モンチッチ", "monchhichi"] }, { k: "Smiski", w: ["smiski", "スミスキー"] },
  { k: "好奇猴喬治", w: ["喬治", "おさるのジョージ"] }, { k: "好餓的毛毛蟲", w: ["毛毛蟲", "はらぺこあおむし"] },
  { k: "彼得兔", w: ["彼得兔", "ピーターラビット"] }, { k: "什麼都是生物", w: ["什麼都是生物"] },
  { k: "迪士尼", w: ["迪士尼", "ディズニー", "disney", "史迪奇", "小熊維尼", "玩具總動員", "動物方城市"] },
  { k: "湯姆貓與傑利鼠", w: ["湯姆貓", "傑利鼠", "貓和老鼠", "トムとジェリー", "とむとじぇりー", "tom and jerry"] },
  { k: "飛天小女警", w: ["飛天小女警", "パワーパフ", "パワパフ", "powerpuff"] },
  { k: "玩偶小狗斯斯", w: ["斯斯", "スンスン", "パペットスンスン", "sunsun", "puppet sunsun"] },
  { k: "米飛兔", w: ["米飛兔", "米菲", "ミッフィー", "miffy"] },
  { k: "星之卡比", w: ["卡比", "カービィ", "kirby"] },
  { k: "麵包小偷", w: ["麵包小偷", "パンどろぼう"] },
  { k: "海綿寶寶", w: ["海綿寶寶", "スポンジ・ボブ", "スポンジボブ", "spongebob"] },
  { k: "粉紅兔兔", w: ["粉紅兔兔", "胖次兔", "おぱんちゅうさぎ"] },
  { k: "彩虹熊", w: ["彩虹熊", "ケアベア", "care bears"] },
  { k: "艾斯特兔", w: ["艾斯特兔", "愛絲兔", "esther bunny", "エスターバニー"] },
  { k: "憂傷熊", w: ["憂傷熊", "グルーミー"] },
  { k: "Suzy's Zoo", w: ["suzy's zoo", "スージー・ズー"] },
  { k: "Studio UG", w: ["studio ug", "スタジオｕｇ"] },
  { k: "小海豹", w: ["小海豹", "ゴマちゃん", "アシベ"] },
  { k: "企鵝家族", w: ["企鵝家族", "ピングー", "pingu"] },
  { k: "貓咪大戰爭", w: ["貓咪大戰爭", "にゃんこ大戦争"] },
  { k: "小矮人圖鑑", w: ["小矮人圖鑑", "小人圖鑑", "こびとづかん"] },
  { k: "卡娜赫拉的小動物", w: ["卡娜赫拉", "カナヘイ", "p助"] },
  { k: "麵包超人", w: ["麵包超人", "アンパンマン"] },
  { k: "超級瑪利歐", w: ["瑪利歐", "馬力歐", "マリオ", "耀西"] },
  { k: "RE-MENT 盒玩", w: ["re-ment", "リーメント", "盒玩"] },
  { k: "平成懷舊", w: ["平成懷舊", "魔法莓莓", "まじかるベリーベリー"] },
  { k: "銀喉長尾山雀", w: ["銀喉長尾山雀", "シマエナガ"] },
  { k: "麻糬熊貓", w: ["麻糬熊貓", "糯米熊貓", "もちもちぱんだ", "もちぱん"] },
  { k: "小熊學校", w: ["小熊學校", "がんばれ!ルルロロ", "the bear's school", "くまのがっこう"] },
  { k: "小小兵", w: ["小小兵", "ミニオン"] },
  { k: "Lovely MongMong", w: ["mongmong"] },
  { k: "多摩君", w: ["多摩君", "タマ&フレンズ"] },
  { k: "汎用兔", w: ["汎用兔", "汎用うさぎ"] },
  { k: "小幽靈 Obakenu", w: ["obakenu", "小幽靈", "おばけーぬ", "オバケーヌ"] },
  { k: "mojojojo", w: ["mojojojo"] },
  { k: "小羊肖恩", w: ["小羊肖恩", "掌門狗", "ひつじのショーン", "shaun"] },
  { k: "哥斯拉", w: ["哥斯拉", "ゴジラ", "godzilla"] },
  { k: "櫻桃小丸子", w: ["櫻桃小丸子", "小丸子", "まる子", "ちびまる子"] },
  { k: "雨傘雨具", w: ["雨傘", "摺疊傘", "長柄傘", "兒童傘", "透明傘", "雨衣", "雨披"] },
  { k: "襪子", w: ["短襪", "居家襪", "保暖襪", "圖案襪", "角色襪", "兒童襪", "半襪", "浮紋襪", "後跟襪"] },
  { k: "包袋收納", w: ["束口袋", "托特包", "環保購物袋", "環保袋", "收納包", "便當袋", "手提袋", "後背袋", "收納包", "零錢包", "斜背包", "票卡夾", "收納盒", "筆袋"] },
  { k: "居家保暖", w: ["毛毯", "半身毯", "圍巾", "耳罩", "手套", "室內鞋", "拖鞋"] },
  { k: "零食包裝系列", w: ["零食"] },
  { k: "J's Planning", w: ["j's planning"] },
  { k: "幽遊白書", w: ["幽遊白書", "幽☆遊☆白書", "幽助", "飛影", "藏馬", "蔵馬", "桑原"] },
];
let CAT_LC = null;
function catsOf(it) {
  if (!CAT_LC) CAT_LC = CATS.concat(WEB_CATS).map((c) => [c.k, c.w.map((w) => w.toLowerCase())]);
  const h = ((it.n || "") + " " + (it.ja || "") + " " + (it.b || "") + " " + (it.s || "")).toLowerCase();
  const out = [];
  for (const [k, ws] of CAT_LC) for (const w of ws) if (h.includes(w)) { out.push(k); break; }
  return out.length ? out : ["其他"];
}
// 到貨／發售時間：把各家型錄寫法統一成客人看得懂的一句（看不出來就不顯示）
export function shipLabel(it) {
  const sh = String(it.ship || "").trim(), st = String(it.st || "");
  const now = new Date(Date.now() + 8 * 3600e3), ym = now.getUTCFullYear() * 100 + now.getUTCMonth() + 1;
  if (/^現貨$|好評発売中|発売中|常規商品/.test(sh) || /^現貨/.test(st)) return "現貨";
  let m = sh.match(/(\d{4})年(\d{1,2})月(上旬|中旬|下旬)?/);
  if (m) { const v = +m[1] * 100 + +m[2]; return v < ym || (v === ym && /新品|再販/.test(sh)) ? "現貨" : `預計 ${+m[2]}月${m[3] || ""}到貨`; }
  m = sh.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (m) { const v = +m[1] * 100 + +m[2]; return v < ym ? "現貨" : `預計 ${+m[2]}/${+m[3]} 發售`; }
  m = sh.match(/次回入荷\s*(\d{1,2})月/);
  if (m) return `下一批 ${+m[1]}月到貨`;
  m = sh.match(/(\d{1,2})月[～~〜-](\d{1,2})月/);
  if (m) return `預計 ${+m[1]}～${+m[2]}月到貨`;
  return "";
}
// 結單日顯示：有日期 → 「結單 10/31 23:59」；文字規則（每週日…）照寫；都沒有 → 長期接單
export function dlLabel(it) {
  const d = it.dlx || it.dl || "";
  const m = d.match(/(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}:\d{2}))?/);
  if (m) {
    const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
    const ds = `${m[1]}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
    const tm = m[4] || "23:59";
    const tmr = new Date(Date.now() + 32 * 3600e3).toISOString().slice(0, 10);
    // 結單倒數：3 天內開始倒數，給客人緊急感
    const [hh, mm] = tm.split(":").map(Number);
    const left = Date.UTC(+m[1], +m[2] - 1, +m[3], hh, mm) - 8 * 3600e3 - Date.now();
    if (left > 0 && left <= 3600e3) return `🚨 最後 ${Math.max(1, Math.ceil(left / 60e3))} 分鐘結單！`;
    if (left > 0 && left <= 24 * 3600e3) return `🔥 倒數 ${Math.ceil(left / 3600e3)} 小時結單（${ds === today ? "今天" : "明天"} ${tm}）`;
    if (ds === today) return `今天 ${tm} 結單！要訂請把握`;
    if (ds === tmr) return `明天 ${tm} 結單`;
    if (left > 0 && left <= 3 * 86400e3) return `⏳ 倒數 ${Math.ceil(left / 86400e3)} 天結單（${+m[2]}/${+m[3]}）`;
    return `結單日 ${+m[2]}/${+m[3]}${m[4] && m[4] !== "23:59" ? " " + m[4] : ""}`;
  }
  if (d) return "結單日 " + d.split("（")[0];
  return "結單日 長期接單";
}
// ---------- 少量叫貨（第二貨源，可小量；每款單獨湊單） ----------
// 客人在商品頁可選「整箱」（原貨源，同廠商一起湊）或「少量」（貴 5%、小單位、只算這一款）。
// 少量在系統裡是一個虛擬商品：key＝原 key＋"|S"，廠商欄＝"少量・品名"（每款自己一個湊單池）。
export const SG_RATE = 1.05; // 少量價＝整箱價 × 1.05（無條件進位）
export const SG_SHOW = "約 NT$10,000"; // 對客人說的門檻
export const SG_PRE = "少量・";
const SG_MFR = /^(309 |Nakajima|Kamio|CRUX|T's Factory|J's Planning|NIC|森本|Hatakeyama|(三麗鷗|拉拉熊|小矮人圖鑑|角落生物) 生活雜貨$|日本角色雜貨$|A Planning|OST|三麗鷗 (出門毛茸茸風|黑色螢光系列|黑白單色系列))/;
export const isSg = (m) => String(m || "").startsWith(SG_PRE);
function sgUnit(it) {
  if (!it || !it.g || it.mem || it.alt || it.hid || it.org || !it.pb || it.pb.c !== "JPY" || !SG_MFR.test(it.b || "")) return 0;
  if (packN(it) || /盲盒/.test(it.pack || "") || /^現貨/.test(it.st || "")) return 0;
  const m = String(it.pack || "").match(/[（(]\s*(\d+)\s*[)）]\s*$/);
  return (m && +m[1]) || moqOf(it) || 0;
}
export function sgItem(x) { // x＝slim 後的商品
  return { ...x, k: x.k + "|S", base: x.k, sg: 1, hid: 1, g: Math.ceil(x.g * SG_RATE), v: Math.ceil(x.v * SG_RATE), c0: costOf(x), moq: x.su, box: 0, m: SG_PRE + String(x.n).slice(0, 24) };
}
let SLIMA = null, SLIMA_SRC = null;
function slimAll(items, isExpired) { // 下單、購物車用：含少量的虛擬商品
  const L = slim(items, isExpired);
  if (SLIMA && SLIMA_SRC === L) return SLIMA;
  SLIMA = L.concat(L.filter((x) => x.su).map(sgItem)); SLIMA_SRC = L;
  return SLIMA;
}
// 少量叫貨的門檻（日幣，換算成商品檔記的那一種價格）
export const sgNeed = (jpy) => Math.ceil(PRICE.few * (jpy || 0.21));
// 成本只記在伺服器端（WeakMap），不會跟著 slim 清單送到客人瀏覽器
const COST = new WeakMap();
const costOf = (x) => (COST.has(x) ? COST.get(x) : x.g - 80);
// 款式額外圖（選填欄位 gi：這個款式的更多商品圖）。沒填就是空陣列，舊資料完全不受影響。
export const giOf = (it) => (Array.isArray(it && it.gi) ? it.gi.map((u) => String(u || "").trim()).filter((u) => /^https:\/\/\S+$/.test(u)).slice(0, 5) : []);
const SPEC_TRADE = /叫貨|週到|天到|到貨|湊|在庫|庫存|寄出|售完|批發|專區|限量款|廠商|入數|個起|整箱|不保證|洽詢|現貨|預購|出貨|品番|JAN|進價|成本|日幣|人民幣/;
export const specText = (it) => { const t = it.spec ? scrub(String(it.spec).split("・").map((x) => x.trim()).filter((x) => x && !SPEC_TRADE.test(x)).join("・")) : ""; return t && !String(it.n || "").includes(t) ? t.slice(0, 160) : ""; };
function slim(items, isExpired) {
  if (SLIM && SLIM_SRC === items) return SLIM;
  const out = [];
  for (const it of items) {
    const iq = isInq(it);
    if ((!it.g && !iq) || isExpired(it)) continue;
    if (it.st && /缺貨|停售/.test(it.st)) continue;
    const o = { k: keyOf(it), n: it.n, b: it.b || "其他", s: it.s || "", g: iq ? 0 : it.g, v: iq ? 0 : it.v || it.g, ...(iq ? { inq: 1 } : {}), img: it.img || "",
      moq: moqOf(it), box: packN(it), ...(!iq && sgUnit(it) ? { su: sgUnit(it) } : {}), pk: it.pack || "", st: it.st || "", o: it.org || (it.pb && it.pb.c === "CNY" ? "cn" : "jp"), sh: shipLabel(it), dl: it.dlx || it.dl || "", jan: it.jan || it.code || "", ad: it.ad || "", c: it.clr ? [CLR_CAT, ...catsOf(it).filter((c) => c !== "其他")] : catsOf(it), m: mfrOf(it.b), ...(it.clr ? { clr: 1, stk: Number(it.stk) || 0 } : {}), ...(it.alt ? { alt: it.alt } : {}), ...(it.hid ? { hid: 1 } : {}), ...(giOf(it).length ? { gi: giOf(it) } : {}) };
    if (it.c0 != null && !iq) COST.set(o, it.c0);
    out.push(o);
  }
  out.push(...MEMBER_ITEMS);
  SLIM = out; SLIM_SRC = items;
  return out;
}

// 私訊詢價：型錄商品標 inq: true（沒有確認的台幣售價）→ 商城照常展示，但不顯示價格、不能加入購物車或下單
// 價格欄在對外清單一律是 0，前端看到 inq 就顯示「私訊詢價」，導流官方 LINE。
export const isInq = (it) => !!(it && (it.inq === true || it.inq === 1 || it.inq === "1"));
export const INQ_LINE = "@475fizio";
export const inqMsg = (n) => `「${String(n || "").slice(0, 40)}」是私訊詢價商品，網站不能直接下單，請先從購物車移除，再私訊官方 LINE ${INQ_LINE} 詢價`;

// ---------- 訂購規則（只提醒，不擋） ----------
// 起批規則（老闆 2026-11-19 改）：非會員＝每款照起批數、整張訂單滿 NT$3,000；一般會員＝每款照起批數、整張訂單混批合計 21 件；VIP＝每款照起批數、不限總件數。
export const NON_MIN = 3000;
// 三種方案都一樣：已付款訂單依廠商累積滿 NT$20,000（＝人民幣 4,000 元，匯率高時跟著調高，對客人一律只寫台幣）才向日本叫貨，先付款先寄。
export function minQty(x, tier) {
  if (x.mem) return 1;
  const u = Number(x.box) || Number(x.moq) || 3;
  return u;
}
// 每款數量規則（強制）：要 ≥ 起批數，而且是單位（入數／整盒數）的倍數
export function qtyUnit(x) { return x.mem ? 1 : Number(x.box) || Number(x.moq) || 3; }
export function fixQty(x, tier, q) { q = Math.floor(Number(q) || 0); if (q <= 0) return 0; const u = qtyUnit(x), m = minQty(x, tier); return Math.max(m, Math.ceil(q / u) * u); }
// ---------- 跳樓大拍賣專區（老闆 2026-12-15）：限量、售完為止；專區商品隨意搭配合計滿 20 件就能批發，沒有其他規則（不用會員、不用湊單、不限金額） ----------
export const CLR_CAT = "跳樓大拍賣", CLR_MIN = 20, CLR_MFR = "跳樓大拍賣";
// 已賣出件數：從訂單算（取消的不算），快取 2 分鐘；下單時強制重算
export async function clrSold(env, force = false) {
  if (!force) { try { const c = JSON.parse((await env.SESSIONS.get("clrsold")) || "null"); if (c && Date.now() - c.at < 120e3) return c.m; } catch (e) {} }
  const m = {};
  for (const o of await allOrders(env, 500)) { if (o.status === "已取消") continue; for (const l of o.lines || []) if (l.clr) m[l.k] = (m[l.k] || 0) + l.q; }
  await env.SESSIONS.put("clrsold", JSON.stringify({ at: Date.now(), m }));
  return m;
}
export function ruleNotes(lines, tier) {
  const notes = [];
  const cq = lines.filter((l) => l.clr).reduce((a, l) => a + l.q, 0);
  if (cq) notes.push(`🔥 跳樓大拍賣：專區商品隨意搭配滿 ${CLR_MIN} 件就能批發（目前 ${cq} 件），限量售完為止`);
  lines = lines.filter((l) => !l.clr);
  const total = lines.filter((l) => !l.mem).reduce((a, l) => a + l.q, 0);
  for (const l of lines) {
    if (l.mem) continue;
    const mq = minQty(l, tier);
    if (l.box && l.q % l.box) notes.push(`${l.n}：盲盒／整箱商品請以 ${l.box} 的倍數訂購`);
    else if (l.q < mq) notes.push(`${l.n}：${tier === "vip" ? "VIP 會員" : tier === "none" ? "非會員" : "一般會員"}這款 ${mq} 件起`);
  }
  if (tier === "member" && total > 0 && total < 21) notes.push(`一般會員整張訂單混批合計需 21 件（目前 ${total} 件）`);
  if (tier === "none") { const amt = lines.filter((l) => !l.mem).reduce((a, l) => a + (l.price || 0) * l.q, 0); if (amt > 0 && amt < NON_MIN) notes.push(`非會員整張訂單需滿 NT$${NON_MIN.toLocaleString()}（目前 NT$${amt.toLocaleString()}）`); }
  if (total > 0) notes.push(`依廠商湊單：同一廠商的已付款訂單湊滿${POOL_SHOW} 就向日本叫貨，先付款先寄`);
  return notes;
}

// ---------- 商品動態 ----------
const dlTime = (dl) => { const m = (dl || "").match(/(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], (m[4] ? +m[4] : 23) - 8, m[5] ? +m[5] : 59) : 0; };
export async function buildNews(env, items) {
  const now = Date.now();
  const ann = JSON.parse((await env.SESSIONS.get("news")) || "[]");
  const deadlines = items.filter((x) => x.dl && dlTime(x.dl) > now && dlTime(x.dl) - now < 21 * 86400e3).sort((a, b) => dlTime(a.dl) - dlTime(b.dl));
  const dlGroups = [];
  for (const x of deadlines) {
    const key = x.b + "|" + x.dl;
    let g = dlGroups.find((g) => g.key === key);
    if (!g) dlGroups.push((g = { key, b: x.b, dl: x.dl, at: dlTime(x.dl), items: [] }));
    g.items.push(x);
  }
  const cutoff = new Date(now - 30 * 86400e3 + 8 * 3600e3).toISOString().slice(0, 10);
  const fresh = items.filter((x) => x.ad && x.ad >= cutoff);
  const newGroups = [];
  for (const x of fresh) {
    const key = x.ad + "|" + x.b;
    let g = newGroups.find((g) => g.key === key);
    if (!g) newGroups.push((g = { key, b: x.b, ad: x.ad, items: [] }));
    g.items.push(x);
  }
  newGroups.sort((a, b) => (a.ad < b.ad ? 1 : -1));
  const restock = items.filter((x) => /再販/.test(x.st) || /再販/.test(x.sh));
  return { ann, dlGroups, newGroups, restockCount: restock.length };
}
export async function newsText(env, items, link) {
  const n = await buildNews(env, items);
  const parts = [], many = (gs, day) => { const m = new Map(); for (const g of gs) { const k = day(g) + pubBrand(g.b); m.set(k, { ...g, b: pubBrand(g.b), n: (m.get(k)?.n || 0) + g.items.length }); } return [...m.values()]; }; // 系列名遮掉廠商名之後一樣的，合成一行
  if (n.ann.length) parts.push("📢 最新公告\n" + n.ann.slice(0, 3).map((a) => `・${a.d}　${scrub(a.t)}`).join("\n"));
  if (n.dlGroups.length) parts.push("⏰ 即將結單\n" + many(n.dlGroups, (g) => g.dl).slice(0, 5).map((g) => `・${g.b}（${g.n} 款）結單日 ${g.dl.split("（")[0]}`).join("\n"));
  if (n.newGroups.length) parts.push("🆕 最新上架\n" + many(n.newGroups, (g) => g.ad).slice(0, 6).map((g) => `・${g.ad.slice(5).replace("-", "/")}　${g.b}　${g.n} 款`).join("\n"));
  if (n.restockCount) parts.push(`🔁 再販商品 ${n.restockCount} 款`);
  if (!parts.length) parts.push("目前沒有新上線的商品喔～");
  return parts.join("\n\n") + `\n\n👉 看完整動態與商品：\n${link}&v=news`;
}

export async function newsReply(env, deps, link) {
  return newsText(env, slim(await deps.loadCatalog(env), deps.isExpired), link);
}
// ---------- 主處理 ----------
// 新 app 的連結（/app/?p=商品｜?z=哪一區｜?go=wish 許願）：還沒登入的人，登入時把要去哪帶著（to），登入完接回 /app/ 的網址後面。
// 規則跟 app/js/data/startlink.js 的 carryOf 一樣：p-<代號>｜z-<區>｜wish-<區>｜wish-all（許願，沒指定區）｜go-install（裝到手機）｜go-app（從主畫面的 app 來登入的）。其他的字一律不收，不會被拿去組網址。
const APP_TO = /^(?:(p|z|wish)-([A-Za-z0-9_-]{1,40})|(go)-(install|app))$/;
export const appTo = (v) => (APP_TO.test(String(v || "")) ? String(v) : "");
export function appBack(to) {
  const m = APP_TO.exec(String(to || ""));
  return !m ? "" : m[3] ? `&go=${m[4]}` : m[1] === "p" ? `&p=${m[2]}` : m[1] === "z" ? `&z=${m[2]}` : m[2] === "all" ? "&go=wish" : `&go=wish&z=${m[2]}`;
}

/** LINE 給的 access token（at）、ID token（id）→ 是誰：{ uid, name, why 沒通過的原因 }；順便記住他的名字。只收我們自己那個登入頻道發的 */
export async function lineWho(env, { at, id } = {}) {
  const cid = String(LIFF_ID(env)).split("-")[0];
  const J = (r) => r && r.json ? r.json().catch(() => ({})) : {};
  let uid = "", name = "", why = "";
  // 1) Access token：確認是這個登入頻道發的，再拿 userId（最穩，LINE App 內外都有）
  if (at) {
    const v = await J(await fetch("https://api.line.me/oauth2/v2.1/verify?access_token=" + encodeURIComponent(String(at))).catch(() => null));
    if (String(v.client_id) === cid) {
      const pr = await J(await fetch("https://api.line.me/v2/profile", { headers: { authorization: "Bearer " + at } }).catch(() => null));
      if (pr.userId) { uid = pr.userId; name = pr.displayName || ""; } else why = "profile " + (pr.message || "");
    } else why = "at " + (v.error_description || v.error || v.client_id || "");
  }
  // 2) 退而求其次：ID Token
  if (!uid && id) {
    const v = await J(await fetch("https://api.line.me/oauth2/v2.1/verify", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ id_token: String(id), client_id: cid }) }).catch(() => null));
    if (String(v.aud) === cid && v.sub) { uid = v.sub; name = v.name || ""; } else why += " / id " + (v.error_description || v.error || "");
  }
  if (!isLine(uid)) { console.log("liff-auth fail", why); return { uid: "", name: "", why }; }
  if (env.SESSIONS && name) await env.SESSIONS.put("wn:" + uid, String(name).slice(0, 40), { expirationTtl: 400 * 86400 }).catch(() => {});
  return { uid, name, why: "" };
}

export async function handleShop(request, env, ctx, deps) {
  const url = new URL(request.url);
  const p = url.pathname;
  if (p === "/shop" || p === "/shop/") {
    const mf = url.searchParams.get("mf") || "", group = groupOf(mf);
    if (group !== mf) { url.searchParams.set("mf", group); return Response.redirect(url.href, 302); }
    const q = (url.searchParams.get("q") || "").trim(), it = /^[\x21-\x7e]{5,60}$/.test(q) && byCode(await deps.loadCatalog(env).catch(() => []), q), name = it ? scrub(it.n).slice(0, 30) : ""; // 條碼、編號
    if (it && isWomenLine(it)) { url.pathname = "/women"; url.searchParams.delete("q"); return Response.redirect(url.href, 302); }
    if (name && name !== q) { url.searchParams.set("q", name); return Response.redirect(url.href, 302); }
    // 目錄版本放進網址：每次更新目錄，客人手機就一定抓新的商品清單（不會被快取卡住）
    return new Response(PAGE.replaceAll("__CV__", encodeURIComponent(deps.ver || "")), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  }
  // ---------- 網頁版用 LINE 登入（LINE Login channel：env LINE_LOGIN_ID / LINE_LOGIN_SECRET） ----------
  if (p === "/shop/login") {
    const cid = env.LINE_LOGIN_ID, g = String(url.searchParams.get("g") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    const to = g === "APP" ? appTo(url.searchParams.get("to")) : "";
    if (!cid || !env.LINE_LOGIN_SECRET) {
      // 沒設 LINE Login 密鑰：改走 LIFF 登入（只用 ID Token 驗證，不需要 channel secret）
      return Response.redirect(`https://liff.line.me/${LIFF_ID(env)}${g ? "?g=" + g : ""}${to ? "&to=" + to : ""}`, 302);
    }
    // to 有帶才多一段（也一起簽進去，改不了）；沒帶的時候 state 跟以前一模一樣
    const ts = Date.now().toString(36), st = `${ts}.${g || "-"}.${await sign(env, "ll:" + ts + "." + g + (to ? "." + to : ""))}${to ? "." + to : ""}`;
    const q = new URLSearchParams({ response_type: "code", client_id: cid, redirect_uri: SHOP_BASE + "/shop/callback", state: st, scope: "profile openid", bot_prompt: "aggressive" });
    return Response.redirect("https://access.line.me/oauth2/v2.1/authorize?" + q, 302);
  }
  // ---------- LIFF 登入：LINE 內直接授權，外部瀏覽器會先跳 LINE 登入 ----------
  if (p === "/shop/liff" && url.searchParams.has("ext")) return outPage(LIFF_ID(env));       // 已經登入、要換到手機的瀏覽器（裝到手機用）
  if (p === "/shop/liff") {
    // w＝從「票」那條路來的（app-who.js）：登入完把票帶回他原本的瀏覽器或 app。LINE 轉來轉去的時候會把 w 包在別的參數裡（liff.state、liffRedirectUri），所以每一個都看
    const lid = LIFF_ID(env), w = url.searchParams.has("w") || [...url.searchParams.values()].some((v) => /[?&]w=/.test(v));
    return new Response(`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ZOARÉ 登入中…</title><style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#F6F5F2;color:#151515;font:15px/1.7 "Songti TC","Noto Serif TC",serif;text-align:center;padding:24px;box-sizing:border-box}img{width:180px;margin-bottom:18px}a{color:#151515}</style></head><body><img class="zoare-cat-logo" src="${brandLogo}" alt="ZOARÉ"><div id="m">正在用 LINE 登入…</div>
<script src="https://static.line-scdn.net/liff/edge/2/sdk.js"></script><script>
(async()=>{const m=document.getElementById("m");const fail=t=>{m.innerHTML=t+'<br><br>${w ? "回到剛剛的畫面，再按一次" : `<a href="/shop/login">再試一次</a>`}'};
try{await liff.init({liffId:${JSON.stringify(lid)}});
if(!liff.isLoggedIn()){liff.login({redirectUri:location.href});return}
const q=new URLSearchParams(location.search),g=(q.get("g")||""),to=(q.get("to")||"")${w ? `,w=(q.get("w")||"")` : ""};
const r=await fetch("/shop/liff-auth",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id:liff.getIDToken(),at:liff.getAccessToken(),g,to${w ? ",w" : ""}})}).then(r=>r.json());
${w ? `if(r&&r.url&&r.out&&liff.isInClient()){liff.openWindow({url:r.url,external:true});m.textContent="登入好了，回到剛剛的瀏覽器繼續"}
else ` : ""}if(r&&r.url){location.replace(r.url)}else fail("登入失敗"+(r&&r.error?"："+r.error:""))}catch(e){fail("登入失敗："+(e&&e.message||e))}})();
</script></body></html>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  }
  if (p === "/shop/liff-auth" && request.method === "POST") {
    const b = await request.json().catch(() => ({}));
    const g = String(b.g || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    const { uid, name, why } = await lineWho(env, b);
    if (!uid) return Response.json({ ok: false, error: "LINE 身分驗證沒通過（" + why.trim().slice(0, 80) + "）" }, { status: 401 });
    // 從「票」那條路來的（app-who.js）：不直接給登入代號，給一張只有那支手機能用的票。out＝是從手機的瀏覽器按的，票要帶回那個瀏覽器，不能停在 LINE 裡面
    if (b.w) {
      const st = await unseal(env, "state", b.w);
      if (!st || st.w !== "line") return Response.json({ ok: false, error: "登入的時間太久了" }, { status: 400 });
      return Response.json({ ok: true, url: landing(st, { k: await ticketFor(env, { u: uid, w: "line", n: name }, st.c) }, SHOP_BASE), ...(st.a || st.i ? {} : { out: true }) });
    }
    if (g === "APP") return Response.json({ ok: true, url: `${SHOP_BASE}/app/?t=${await loginCode(env, uid)}${appBack(appTo(b.to))}` });
    if (g.startsWith("DG")) return Response.json({ ok: true, url: `${SHOP_BASE}/daigou${g.length > 2 ? "/p/" + g.slice(2) : ""}?t=${await loginCode(env, uid)}` });
    if (g.startsWith("WM")) return Response.json({ ok: true, url: `${SHOP_BASE}/women?t=${await loginCode(env, uid)}${g.length > 2 ? "&cart=" + g.slice(2) : ""}` });
    return Response.json({ ok: true, url: `${SHOP_BASE}/shop?t=${await loginCode(env, uid)}${g ? "&cart=" + g : ""}` });
  }
  if (p === "/shop/callback") {
    // 從「票」那條路來的（app-who.js）：成功、取消、過期都回到 app，不停在這一頁
    const raw = String(url.searchParams.get("state") || ""), way = raw.startsWith(LINE_STATE), st = way ? await unseal(env, "state", raw.slice(LINE_STATE.length)) : null;
    const back = (got) => new Response(null, { status: 302, headers: { location: landing(st, got), "cache-control": "no-store", "referrer-policy": "no-referrer" } });
    const bad = (m, e = "fail") => way ? back({ e }) : new Response(`<meta charset=utf-8><meta name=viewport content="width=device-width"><div style="font:16px sans-serif;padding:24px;line-height:1.7">${m}<br><br><a href="/shop/login">重新用 LINE 登入</a>｜<a href="/shop">先逛逛</a></div>`, { status: 400, headers: { "content-type": "text/html; charset=utf-8" } });
    if (url.searchParams.get("error")) return bad("LINE 登入取消了", "cancel");
    const [ts, g0, sg, to0] = raw.split("."), g = g0 === "-" ? "" : g0, to = g === "APP" ? appTo(to0) : "";
    if (way ? !st || st.w !== "line" : !ts || !sg || Date.now() - parseInt(ts, 36) > 1800e3 || sg !== (await sign(env, "ll:" + ts + "." + g + (to ? "." + to : "")))) return bad("登入連結過期了", "expired");
    const line = (path, body) => { const r = fetch("https://api.line.me/oauth2/v2.1/" + path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body) }); return way ? r.catch(() => null) : r; };
    const tr = await line("token", { grant_type: "authorization_code", code: url.searchParams.get("code") || "", redirect_uri: SHOP_BASE + "/shop/callback", client_id: env.LINE_LOGIN_ID, client_secret: env.LINE_LOGIN_SECRET });
    if (!tr) return back({ e: "busy" });
    const tk = await tr.json().catch(() => ({}));
    if (!tk.id_token) return bad("LINE 登入失敗，請再試一次");
    const vr = await line("verify", { id_token: tk.id_token, client_id: env.LINE_LOGIN_ID });
    if (!vr) return back({ e: "busy" });
    const id = await vr.json().catch(() => ({}));
    const uid = id.sub;
    if (!isLine(uid)) return bad("LINE 登入失敗，請再試一次");
    if (env.SESSIONS && id.name) await env.SESSIONS.put("wn:" + uid, String(id.name).slice(0, 40), { expirationTtl: 400 * 86400 }).catch(() => {});
    if (way) return back({ k: await ticketFor(env, { u: uid, w: "line", n: id.name }, st.c) });
    if (g === "APP") return Response.redirect(`${SHOP_BASE}/app/?t=${await loginCode(env, uid)}${appBack(to)}`, 302);
    if (g.startsWith("DG")) return Response.redirect(`${SHOP_BASE}/daigou${g.length > 2 ? "/p/" + g.slice(2) : ""}?t=${await loginCode(env, uid)}`, 302);
    if (g.startsWith("WM")) return Response.redirect(`${SHOP_BASE}/women?t=${await loginCode(env, uid)}${g.length > 2 ? "&cart=" + g.slice(2) : ""}`, 302);
    return Response.redirect(`${SHOP_BASE}/shop?t=${await loginCode(env, uid)}${g ? "&cart=" + g : ""}`, 302);
  }
  if (p === "/shop/catalog") {
    // 商品清單很大：算好的結果存成文字（記憶體＋KV），同一版本／匯率／結單規則只算一次，避免每台伺服器都重算而逾時
    const hdr = { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300" };
    let key = "";
    try { if (deps.catStamp) key = "slimc5:" + hashStr(await deps.catStamp(env)); } catch (e) {}
    if (key && SLIM_TXT && SLIM_TXT_KEY === key) return new Response(SLIM_TXT, { headers: hdr });
    let txt = null;
    if (key && env.SESSIONS) { try { txt = await env.SESSIONS.get(key); } catch (e) {} }
    let soft = false; // 價格是備用的（worker.js 的 catSoft）：這一份不存，下次重算
    if (!txt) {
      const all = await deps.loadCatalog(env); soft = !!(deps.catSoft && deps.catSoft());
      txt = JSON.stringify(slim(all, deps.isExpired).map((x) => pubItem(x, SHOP_BASE)));
      if (soft) hdr["cache-control"] = "public, max-age=30";
      else if (key && env.SESSIONS) { const put = env.SESSIONS.put(key, txt, { expirationTtl: 7200 }).catch(() => {}); if (ctx && ctx.waitUntil) ctx.waitUntil(put); }
    }
    if (key && !soft) { SLIM_TXT = txt; SLIM_TXT_KEY = key; }
    return new Response(txt, { headers: hdr });
  }
  // 尺寸規格（新版 app 用）：商品清單不帶這一欄，另外拿。只留尺寸、材質；交期、庫存、批發條件那幾段不放
  if (p === "/shop/specs") {
    const hdr = { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=1800" };
    let key = "", txt = null;
    try { if (deps.catStamp) key = "specs1:" + hashStr(await deps.catStamp(env)); if (key) txt = await env.SESSIONS.get(key); } catch (e) {}
    if (!txt) {
      const out = {};
      for (const it of await deps.loadCatalog(env)) { const t = specText(it); if (t && !deps.isExpired(it)) out[pubKey(keyOf(it))] = t; }
      txt = JSON.stringify(out);
      if (key && ctx && ctx.waitUntil) ctx.waitUntil(env.SESSIONS.put(key, txt, { expirationTtl: 7200 }).catch(() => {}));
    }
    return new Response(txt, { headers: hdr });
  }
  if (p.startsWith("/shop/i/")) {
    const src = imgSource(p.slice(8));
    if (!src) return new Response("not found", { status: 404 });
    const r = await fetch(src, { cf: { cacheEverything: true, cacheTtl: 86400 } });
    return new Response(r.body, { status: r.status, headers: { "content-type": r.headers.get("content-type") || "image/jpeg", "cache-control": "public, max-age=86400", "access-control-allow-origin": "*" } });
  }
  if (p === "/shop/hot") {
    const all = await deps.loadCatalog(env);
    const hot = await hotPicks(env, all, deps.isExpired, 40);
    return Response.json(hot.map((x) => pubKey(keyOf(x))), { headers: { "cache-control": "public, max-age=600" } });
  }
  if (p === "/shop/news") {
    const n = await buildNews(env, slim(await deps.loadCatalog(env), deps.isExpired));
    const pick = (arr) => arr.slice(0, 8).map((x) => pubKey(x.k));
    return Response.json({ ann: JSON.parse(JSON.stringify(n.ann.slice(0, 5), (key, v) => (typeof v === "string" && !/^https?:/.test(v) ? scrub(v) : v))), restockCount: n.restockCount,
      dl: n.dlGroups.slice(0, 10).map((g) => ({ b: pubBrand(g.b), dl: g.dl, n: g.items.length, ks: pick(g.items) })),
      fresh: n.newGroups.slice(0, 12).map((g) => ({ b: pubBrand(g.b), ad: g.ad, n: g.items.length, ks: pick(g.items) })) });
  }
  // 訪客購物車暫存：公開賣場選好商品 → 存一個代碼 → 透過 LINE 換成客人自己的下單頁
  if (p === "/shop/guestcart") {
    if (request.method === "POST") {
      let b; try { b = await request.json(); } catch (e) { return Response.json({ ok: false, error: "資料格式錯誤" }, { status: 400 }); }
      const c = {}, src = (b && b.cart) || {};
      for (const k of Object.keys(src).slice(0, 80)) { const q = Math.floor(Number(src[k])); if (typeof k === "string" && k.length < 200 && q > 0 && q < 100000) c[k] = q; }
      if (!Object.keys(c).length) return Response.json({ ok: false, error: "購物車是空的" }, { status: 400 });
      const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let id = "";
      const rnd = crypto.getRandomValues(new Uint8Array(6)); for (const x of rnd) id += A[x % A.length];
      await env.SESSIONS.put("gc:" + id, JSON.stringify(c), { expirationTtl: 3 * 86400 });
      return Response.json({ ok: true, id });
    }
    const id = String(url.searchParams.get("id") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    const v = id ? await env.SESSIONS.get("gc:" + id) : null;
    return Response.json(v ? { ok: true, cart: JSON.parse(v) } : { ok: false });
  }
  // 購物車追蹤（只記會員專屬連結的客人；加入、修改、清空都會同步）
  if (p === "/shop/pack") {
    const uid = await verifyToken(env, url.searchParams.get("t"));
    const html = (s) => new Response(s, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    if (!uid) return html("<meta charset=utf-8><p style=\"font:16px sans-serif;padding:20px\">連結無效，請在 LINE 傳「素材包」重新取得連結</p>");
    const a = await packAccess(env, uid), pk = await loadPack();
    if (!pk) return html("<meta charset=utf-8><p style=\"font:16px sans-serif;padding:20px\">這週的素材包還在準備中～</p>");
    return html(packPage(pk, a, await shopLink(env, uid), url.searchParams.get("t")));
  }
  // 付費／VIP 才拿得到：全部上架商品的素材（商品圖＋自動文案在前端產生）
  if (p === "/shop/pack/all") {
    const uid = await verifyToken(env, url.searchParams.get("t"));
    const a = uid ? await packAccess(env, uid) : { full: false };
    if (!a.full) return Response.json({ ok: false }, { status: 403 });
    const L = slim(await deps.loadCatalog(env), deps.isExpired).filter((x) => x.img && !x.hid && !x.mem).map((x) => pubItem(x, SHOP_BASE)).map((x) => ({ n: x.n, b: x.b, img: x.img, c: (x.c || [])[0] || "" }));
    return Response.json({ ok: true, items: L }, { headers: { "cache-control": "private, max-age=600" } });
  }
  if (p === "/shop/cart" && request.method === "POST") {
    let body; try { body = await request.json(); } catch (e) { return Response.json({ ok: false }, { status: 400 }); }
    const uid = await verifyToken(env, body.t);
    if (!uid) return Response.json({ ok: false }, { status: 401 });
    const map = pubLookup(slimAll(await deps.loadCatalog(env), deps.isExpired));
    const tier = await getTier(env, uid);
    const lines = [];
    for (const [k, q0] of Object.entries(body.cart || {}).slice(0, 300)) { const it = map.get(k), q = Math.floor(Number(q0)); if (it && !it.inq && q > 0 && q <= 100000) lines.push({ k: it.k, n: it.n, b: it.b, q, price: tier === "vip" ? it.v : it.g }); }
    await saveCartTrack(env, uid, lines, await deps.displayName(env, uid), tier);
    return Response.json({ ok: true });
  }
  if (p === "/shop/clr") {
    const items = slim(await deps.loadCatalog(env), deps.isExpired).filter((x) => x.clr), sold = await clrSold(env), out = {};
    for (const x of items) out[pubKey(x.k)] = Math.max(0, x.stk - (sold[x.k] || 0));
    return Response.json({ ok: true, left: out, min: CLR_MIN }, { headers: { "cache-control": "public, max-age=60" } });
  }
  if (p === "/shop/pools") {
    const P = await getPools(env), o = {};
    const c = {};
    for (const m in P.pools) { o[pubGroup(m)] = P.pools[m].pct; c[m] = P.pools[m].nt || 0; }
    return Response.json({ ok: true, pct: o }, { headers: { "cache-control": "public, max-age=120" } });
  }
  if (p === "/shop/me") {
    const uid = await verifyToken(env, url.searchParams.get("t"));
    if (!uid) return Response.json({ ok: false, error: "連結無效，請回到 LINE 重新點訂購連結" }, { status: 401 });
    const tier = await getTier(env, uid);
    const mi = await memberInfo(env, uid);
    return Response.json({ ok: true, name: await deps.displayName(env, uid), tier, tierName: TIER_NAME[tier], until: mi.until ? fmtDay(mi.until) : "", days: mi.days, coupons: await couponView(env, uid), camp: activeCampaign(), sc: await shipCoupons(env, uid), shipRule: SHIP_RULE });
  }
  if (p === "/shop/orders") {
    const uid = await verifyToken(env, url.searchParams.get("t"));
    if (!uid) return Response.json({ ok: false, error: "連結無效" }, { status: 401 });
    const list = await myOrders(env, uid, 20);
    await Promise.all(list.map(async (o) => { o._mst = await orderMfrStatus(env, o); }));
    await fillLineImgs(env, deps, list);
    return Response.json({ ok: true, orders: list.map((o) => ({ id: o.id, at: o.at, status: o.status, paid5: o.paid5 || "", track: o.track || "", pay: o.form.pay || "轉帳",
      mst: (o._mst || []).map((z) => ({ ...z, m: pubGroup(z.m), s: scrub(z.s) })), total: o.total, qty: o.qty, tier: TIER_NAME[o.tier], discount: o.coupon ? o.coupon.amt : 0, earned: o.earned ? o.earned.amt : 0, lines: o.lines.map((l) => ({ n: scrub(l.n), q: l.q, price: l.price, sub: l.sub, img: pubImg(l.img || "", SHOP_BASE), sh: !!shippedMark(o, l) })), form: o.form })),
      bank: await payInfo(env, "轉帳"), linepay: await payInfo(env, PAY_NOW) });
  }
  if (p === "/shop/order" && request.method === "POST") {
    let body;
    try { body = await request.json(); } catch (e) { return Response.json({ ok: false, error: "資料格式錯誤" }, { status: 400 }); }
    const uid = await verifyToken(env, body.t);
    if (!uid) return Response.json({ ok: false, error: "連結無效，請回到 LINE 重新點訂購連結" }, { status: 401 });
    const rid = ridOf(body.rid), was = rid && (await myOrders(env, uid, 10)).find((o) => o.rid === rid && o.status !== "已取消");
    if (was) return Response.json({ ok: true, again: true, id: was.id, total: was.total, qty: was.qty, notes: (was.notes || []).map(scrub), bank: await payInfo(env, was.form.pay), tierName: TIER_NAME[was.tier], upgraded: false, discount: was.coupon ? was.coupon.amt : 0, earned: was.earned ? was.earned.amt : 0 });
    const prevTier = await getTier(env, uid);
    // 購物車有會員方案 → 下單當下自動升級（只升不降），這張訂單直接用新等級的價格
    const its = body.items || [];
    const wantMem = its.some((r) => r.k === "MEMBER|VIP" && r.q > 0) ? "vip" : its.some((r) => r.k === "MEMBER|GEN" && r.q > 0) ? "member" : "";
    const tier = wantMem === "vip" || (wantMem === "member" && prevTier === "none") ? wantMem : prevTier;
    const map = pubLookup(slimAll(await deps.loadCatalog(env), deps.isExpired));
    const lines = [];
    for (const r of (body.items || []).slice(0, 300)) {
      const it = map.get(r.k);
      const q = Math.floor(Number(r.q));
      if (!it || !(q > 0) || q > 100000) continue;
      if (it.inq) return Response.json({ ok: false, error: inqMsg(it.n) }, { status: 400 });
      const price = tier === "vip" ? it.v : it.g;
      if (!it.mem && !(price > 0)) return Response.json({ ok: false, error: inqMsg(it.n) }, { status: 400 });
      const rw = RAWK(await deps.loadCatalog(env)).get(it.base || it.k), rp = rw && rw.pb, c0 = it.sg ? it.c0 : costOf(it);
      const sz = isWomenLine(it) ? String(r.v || "").replace(/[^\w\u4e00-\u9fff ./-]/g, "").trim().slice(0, 12) : "", eta = it.sh && it.sh !== "現貨" ? it.sh : /預購/.test(it.st || "") && it.sh !== "現貨" ? "預購" : "";
      lines.push({ k: it.k, n: it.sg ? it.n + "（少量）" : sz ? `${it.n}・尺寸 ${sz}` : it.n, ...(sz ? { sz } : {}), ...(it.o && !it.mem ? { org: it.o } : {}), ...(eta && !it.mem ? { eta } : {}), b: it.b, jan: it.jan, img: it.img || "", q, price, cost: it.mem ? 0 : c0, ...(it.sg ? { sg: 1 } : {}), ...(it.clr ? { clr: 1 } : {}), ...(rp && rp.cd && rp.d && !it.mem ? { rc: Math.round((c0 * rp.cd) / rp.d) } : {}), sub: price * q, box: it.box, moq: it.moq, mem: it.mem || "", ...(it.pd ? { pd: it.pd } : {}), cs: caseN(it), c: it.c || [], m: it.m || mfrOf(it.b) });
    }
    if (!lines.length) return Response.json({ ok: false, error: "購物車是空的，或商品已下架" }, { status: 400 });
    const plat = body.plat === "women" ? "women" : "jp";
    if (plat === "women" && lines.some((l) => !l.mem && !isWomenLine(l))) return Response.json({ ok: false, error: "女裝官網只能下女裝商品，日本角色商品請到批發商城下單" }, { status: 400 });
    if (plat === "jp" && lines.some(isWomenLine)) return Response.json({ ok: false, error: "女裝請到女裝官網下單（和日本批發分開結帳）" }, { status: 400 });
    if (plat === "women") { const st = {}; for (const l of lines) if (!l.mem) { const k = String(l.jan || l.k).split("-")[1] || l.k; st[k] = (st[k] || 0) + l.q; } const sh = Object.keys(st).filter((k) => st[k] < 2); if (sh.length) return Response.json({ ok: false, error: `女裝每款要 2 件起（可混色），這幾款還不夠：${sh.join("、")}` }, { status: 400 }); }
    if (plat === "jp" && lines.some((l) => l.clr)) {
      const cq = lines.filter((l) => l.clr).reduce((x, l) => x + l.q, 0);
      if (cq < CLR_MIN) return Response.json({ ok: false, error: `跳樓大拍賣專區商品要隨意搭配滿 ${CLR_MIN} 件才能下單（目前 ${cq} 件），請再加 ${CLR_MIN - cq} 件` }, { status: 400 });
      const sold = await clrSold(env, true), raw = RAWK(await deps.loadCatalog(env)), over = [];
      for (const l of lines.filter((l) => l.clr)) { const it = raw.get(l.k), left = Math.max(0, (Number(it && it.stk) || 0) - (sold[l.k] || 0)); if (l.q > left) over.push(`・${scrub(l.n)}：${left ? "只剩 " + left + " 件" : "已售完"}`); }
      if (over.length) return Response.json({ ok: false, error: "跳樓大拍賣數量有限，下列商品數量不夠，請調整後再送出：\n" + over.join("\n") }, { status: 400 });
    }
    if (tier === "member" && plat === "jp") { const pcs = lines.filter((l) => !l.mem && !l.clr).reduce((x, l) => x + l.q, 0); if (pcs > 0 && pcs < 21) return Response.json({ ok: false, error: `一般會員整張訂單混批合計要 21 件以上（目前 ${pcs} 件），請再加 ${21 - pcs} 件以上\n\n加入 VIP 會員就沒有總件數限制，可以真正少量叫貨` }, { status: 400 }); }
    if (tier === "none" && plat === "jp") { const amt = lines.filter((l) => !l.mem && !l.clr).reduce((x, l) => x + l.price * l.q, 0); if (amt > 0 && amt < NON_MIN) return Response.json({ ok: false, error: `非會員整張訂單要滿 NT$${NON_MIN.toLocaleString()}（目前 NT$${amt.toLocaleString()}），請再加 NT$${(NON_MIN - amt).toLocaleString()} 以上\n\n加入會員就沒有金額門檻：一般會員 NT$100／月混批 21 件，VIP 不限總件數` }, { status: 400 }); }
    const badQ = lines.filter((l) => !l.mem && fixQty(l, tier, l.q) !== l.q);
    if (badQ.length) return Response.json({ ok: false, error: "下列商品數量需為起批數或起批數的倍數，請調整後再送出：\n" + badQ.slice(0, 8).map((l) => `・${scrub(l.n)}：${l.q} 件 → 請改成 ${fixQty(l, tier, l.q)} 件`).join("\n") }, { status: 400 });
    const f = body.form || {};
    const clean = (s, n = 100) => String(s || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
    const form = { name: clean(f.name, 40), phone: clean(f.phone, 20), ship: "7-11 賣貨便", addr: clean(f.addr, 150), note: clean(f.note, 300), pay: PAY_NOW };
    if (lines.every((l) => l.mem)) { form.name = form.name || "會員方案"; form.phone = form.phone || "-"; form.ship = "免寄送"; form.addr = form.addr || "-"; }
    if (!form.name || !form.phone || !form.ship || !form.addr) return Response.json({ ok: false, error: "請填寫收件人、電話與 7-11 取貨門市" }, { status: 400 });
    const sumAll = lines.reduce((a, l) => a + l.sub, 0);
    const qty = lines.reduce((a, l) => a + l.q, 0);
    const d = new Date(Date.now() + 8 * 3600e3);
    const id = (plat === "women" ? "ZW" : "ZO") + d.toISOString().slice(2, 10).replace(/-/g, "") + Math.random().toString(36).slice(2, 6).toUpperCase();
    // 使用折抵券
    let total = sumAll, coupon = null, cps = null;
    if (body.coupon) {
      const view = await couponView(env, uid), c = view.find((x) => x.id === body.coupon);
      if (!c || c.status !== "可使用") return Response.json({ ok: false, error: "這張折抵券目前不能使用（可能已使用、過期或來源訂單還沒付款）" }, { status: 400 });
      if (sumAll < c.min) return Response.json({ ok: false, error: `這張折抵券要訂單滿 NT$${c.min.toLocaleString()} 才能使用` }, { status: 400 });
      coupon = { id: c.id, amt: c.amt }; total = sumAll - c.amt;
      cps = await getCoupons(env, uid); const cc = cps.find((x) => x.id === c.id); if (cc) cc.used = id;
    }
    // 活動送折抵券（付款後生效）
    const camp = activeCampaign(), earn = campaignEarn(lines, camp);
    const notes = plat === "women" ? ["女裝每款 2 件起（可混色），付款後我們會跟你確認出貨時間"] : ruleNotes(lines, tier);
    const lineName = await deps.displayName(env, uid);
    const order = { id, uid, lineName, tier, lines, total, qty, form, notes, plat, status: "待付款", at: d.toISOString().slice(0, 16).replace("T", " "), ...(rid ? { rid } : {}) };
    if (coupon) { order.coupon = coupon; order.subtotal = sumAll; }
    if (earn.amt) {
      cps = cps || (await getCoupons(env, uid));
      const today = twDay(), cid = "CP" + Math.random().toString(36).slice(2, 8).toUpperCase();
      cps.unshift({ id: cid, amt: earn.amt, min: earn.amt * camp.minX, name: camp.name, src: id, at: today, exp: addDays(today, camp.days), used: "" });
      order.earned = { id: cid, amt: earn.amt, base: earn.base, camp: camp.name };
    }
    // VIP 購物金（老闆 2026-11-19）：每買 1 個月 VIP 送 5 張 NT$200 券，每筆限用 1 張、訂單滿 NT$3,000 才能用，30 天內有效；付款後生效、訂單取消就失效
    if (wantMem === "vip") {
      cps = cps || (await getCoupons(env, uid));
      const months = Math.min(12, Math.max(1, ...its.filter((r) => r.k === "MEMBER|VIP").map((r) => Math.floor(Number(r.q)) || 1))), today = twDay();
      for (let m = 0; m < months; m++) for (let i = 0; i < VIP_CREDIT.n; i++) cps.unshift({ id: "CP" + Math.random().toString(36).slice(2, 8).toUpperCase(), amt: VIP_CREDIT.amt, min: VIP_CREDIT.min, name: "VIP 購物金", src: id, at: today, exp: addDays(today, 30 * (m + 1)), used: "" });
      order.vipCredit = months * VIP_CREDIT.n;
    }
    if (cps) await saveCoupons(env, uid, cps);
    if (wantMem) {
      const pi = await memberInfo(env, uid);
      order.memGranted = wantMem; order.prevTier = prevTier; order.prevUntil = pi.until;
      if (wantMem === tier) { const r = await setMembership(env, uid, tier, { months: memMonths(order, tier) }); order.memUntil = r.until; order.memAt = Date.now(); }
    }
    const bank = await payInfo(env, form.pay);
    await env.SESSIONS.put("o:" + id, JSON.stringify(order), { expirationTtl: 180 * 86400 });
    await env.SESSIONS.put("ol:" + uid, id, { expirationTtl: 30 * 86400 });
    const mine = JSON.parse((await env.SESSIONS.get("ou:" + uid)) || "[]");
    mine.unshift(id); await env.SESSIONS.put("ou:" + uid, JSON.stringify(mine.slice(0, 50)));
    // 訂單索引（老闆查「訂單」用）
    await addToIndex(env, id);
    if (lines.some((l) => l.clr)) await clrSold(env, true).catch(() => {});
    ctx.waitUntil(notifyOrder(env, deps, order, bank));
    ctx.waitUntil(saveCartTrack(env, uid, [], "", tier).catch(() => {}));
    return Response.json({ ok: true, id, total, qty, notes: notes.map(scrub), bank, tierName: TIER_NAME[tier], upgraded: tier !== prevTier, discount: coupon ? coupon.amt : 0, earned: order.earned ? order.earned.amt : 0 });
  }
  return new Response("Not found", { status: 404 });
}

// ---------- 折抵券（下次訂購使用） ----------
// 活動：期間內「指定系列」商品的訂單金額（不用整箱）達標，就送折抵券；付款後生效，30 天內使用，下次訂單滿券面 5 倍可折抵
export const CAMPAIGNS = [
  { id: "SR1025", name: "三麗鷗・吉伊卡哇滿額回饋", from: "2026-10-22", to: "2026-10-25", cat: ["三麗鷗", "吉伊卡哇"], tiers: [[30000, 1000], [20000, 600], [10000, 300], [3000, 100]], days: 30, minX: 5 },
];
const twDay = (ms = Date.now()) => new Date(ms + 8 * 3600e3).toISOString().slice(0, 10);
const addDays = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
export function caseN(it) { const m = String((it && (it.pk || it.pack)) || "").match(/(?:入数|入數|装箱数|裝箱數)\s*(\d+)/); return m ? +m[1] : 0; }
export function activeCampaign(day = twDay()) { return CAMPAIGNS.find((c) => day >= c.from && day <= c.to) || null; }
// 這張訂單符合活動的金額（只算指定系列的品項）→ 可以拿到多少折抵券
export function campaignEarn(lines, camp) {
  if (!camp) return { amt: 0, base: 0 };
  let base = 0;
  for (const l of lines) { if (!l.mem && (l.c || []).some((c) => [].concat(camp.cat).includes(c))) base += l.sub; }
  const t = camp.tiers.find(([min]) => base >= min);
  return { amt: t ? t[1] : 0, base, next: camp.tiers.slice().reverse().find(([min]) => base < min) || null };
}
export const VIP_CREDIT = { n: 5, amt: 200, min: 3000 };
// ---------- 開團素材包（數位商品，老闆 2026-11-19）----------
// 內容放 repo post/pack.json：{ id, title, free, items:[{ name, img, retail, fb, ig, th }] }
// 單週 NT$149（7 天）／包月 NT$399（28 天）；VIP 免費；pack.free=true 時所有人都能領（第一週免費）
async function loadPack() {
  try { const r = await fetch("https://raw.githubusercontent.com/Gg86384577/zoare-images/main/post/pack.json?t=" + Math.floor(Date.now() / 300000), { cf: { cacheTtl: 0 } }); return r.ok ? await r.json() : null; } catch (e) { return null; }
}
// 免費：每週前 PACK_FREE_N 款；付費（單週／包月）或 VIP：本週全部＋全部商品素材庫
export const PACK_FREE_N = 2;
export async function packId() { const p = await loadPack(); return p ? p.id || "" : ""; }
export async function packAccess(env, uid) {
  const until = Number((await env.SESSIONS.get("pk:" + uid)) || 0);
  if (until > Date.now()) return { ok: true, full: true, why: "buy", until };
  if ((await getTier(env, uid)) === "vip") return { ok: true, full: true, why: "vip" };
  return { ok: true, full: false, why: "free" };
}
export async function packLink(env, uid) { return `${SHOP_BASE}/shop/pack?t=${await loginCode(env, uid)}`; }
// 付款後開通：回傳要附在付款通知後面的文字
async function grantPack(env, o) {
  const days = (o.lines || []).filter((l) => l.mem === "pack").reduce((a, l) => a + (l.pd || 7) * (l.q || 1), 0);
  if (!days || o.packUntil) return "";
  const cur = Number((await env.SESSIONS.get("pk:" + o.uid)) || 0), until = Math.max(cur, Date.now()) + days * 86400e3;
  await env.SESSIONS.put("pk:" + o.uid, String(until), { expirationTtl: Math.ceil((until - Date.now()) / 1000) + 86400 });
  o.packUntil = until;
  return `\n\n📦 開團素材包已開通，可以看到 ${fmtDay(until)}\n👉 ${await packLink(env, o.uid)}\n之後想再拿連結，傳「素材包」就可以～`;
}
export async function packReply(env, uid) {
  const a = await packAccess(env, uid), p = await loadPack();
  if (!p) return "這週的開團素材包還在準備中，好了會通知您～";
  if (a.full) return `📦 ${p.title || "本週開團素材包"}\n本週新品＋全部商品素材庫，每款都有圖和 FB／IG／Threads 文案，圖上自動印你的團名👇\n${await packLink(env, uid)}${a.why === "vip" ? "\n\n👑 VIP 會員免費" : ""}`;
  if (a.ok) return `📦 免費試用：本週 ${PACK_FREE_N} 款開團素材（宣傳圖＋三平台文案＋建議售價），圖上自動印你的團名👇\n${await packLink(env, uid)}\n\n🔓 付費後可以拿到全部商品的素材：單週 NT$149／包月 NT$399（VIP 會員免費）\n👉 ${await shopLink(env, uid)}&q=${encodeURIComponent("素材包")}`;
  return `📦 開團素材包：每週新品宣傳圖＋FB／IG／Threads 開團文案＋建議售價，拿了就能直接開團\n\n👑 VIP 會員免費\n其他人：單週 NT$149／包月 NT$399\n👉 ${await shopLink(env, uid)}&q=${encodeURIComponent("素材包")}`;
}
function packPage(p, a, shop, tok) {
  const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const all = p.items || [], list = a.full ? all : all.slice(0, PACK_FREE_N), locked = a.full ? [] : all.slice(PACK_FREE_N);
  const buy = shop ? `${shop}&q=${encodeURIComponent("素材包")}` : "";
  const shopQ = (n) => (shop ? `${shop}&q=${encodeURIComponent(n)}` : "");
  // 群組公告：把本週每款的名稱＋建議售價整理成一則，結單日可在上方輸入後自動帶入
  const notice = `📣 本週開團（${list.length} 款）\n\n${list.map((it, i) => `${i + 1}. ${it.name}${it.retail ? "｜" + it.retail : ""}`).join("\n")}\n\n📅 結單日：__/__\n📦 日本正版，到貨約 2～3 週\n👉 留言「+1＋品項」或私訊喊單`;
  const items = list.map((it, i) => `<section class="it"><div class="ph"><img class="pic" data-src="${esc(it.img)}" data-bar="${Number(it.bar) || 0.85}" src="${esc(it.img)}" alt="${esc(it.name)}"></div><div class="b"><h2><span>${String(i + 1).padStart(2, "0")}</span>${esc(it.name)}</h2>${it.retail ? `<p class="r">建議售價 ${esc(it.retail)}</p>` : ""}<div class="act"><button class="dl" onclick="dl(${i})">下載圖片</button>${shop ? `<a class="go" href="${esc(shopQ(it.name))}" target="_blank">到商城訂這款</a>` : ""}</div>${[["FB 社團", it.fb], ["IG", it.ig], ["Threads", it.th]].filter((x) => x[1]).map(([t, c]) => `<div class="cp"><div class="ch"><b>${t}</b><button onclick="cp(this)">複製</button></div><pre class="tx" data-raw="${esc(c)}">${esc(c)}</pre></div>`).join("")}</div></section>`).join("");
  const lockHtml = locked.length ? `<section class="up"><h3>🔓 付費後可以拿到全部商品的素材</h3><div class="lk">${locked.map((it) => `<div><img src="${esc(it.img)}" alt="" loading="lazy"><span>${esc(it.name)}</span></div>`).join("")}</div><ul><li>本週全部新品的宣傳圖＋三平台文案</li><li>全部上架商品的素材庫，可以搜尋，每款都能印團名、複製文案</li><li>群組公告、結單日自動帶入</li></ul><p class="pr">單週 NT$149／包月 NT$399　👑 VIP 會員免費</p>${buy ? `<a class="all" href="${esc(buy)}" target="_blank">購買素材包</a>` : ""}</section>` : "";
  const libHtml = a.full ? `<h3>🗂 全部商品素材庫</h3><div class="set"><input id="q" placeholder="搜尋角色或商品，例：吉伊卡哇、大耳狗" oninput="lib(1)"><div id="cats" class="cats"></div></div><div id="lib" class="lib"></div><button id="more" class="more" onclick="lib()">載入更多</button>` : "";
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ZOARÉ 開團素材包</title><style>
:root{--bg:#fdf6ee;--pk:#f7dcc8;--rs:#a9502a;--ink:#3a2a22;--mu:#8a6f60;--ln:#efdccd}
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,"PingFang TC","Noto Sans TC",sans-serif;background:var(--bg);color:var(--ink)}
.wrap{max-width:640px;margin:0 auto;padding:0 14px 30px}
header{text-align:center;padding:26px 16px 18px;background:var(--pk);border-radius:0 0 26px 26px}
.logo{font-family:Georgia,serif;letter-spacing:.35em;font-size:22px;color:var(--rs);margin:0}
h1{margin:8px 0 0;font-size:21px}header p{margin:6px 0 0;font-size:13px;color:var(--mu)}
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:16px 0}
.st{background:#fff;border:1.5px dashed var(--ln);border-radius:14px;padding:10px 8px;text-align:center;font-size:12.5px;line-height:1.5}
.st b{display:block;color:var(--rs);font-size:18px}
.set{background:#fff;border-radius:16px;padding:14px;box-shadow:0 1px 4px #0001}
.set label{display:block;font-size:13px;font-weight:700;margin:2px 0 6px}
.set input{width:100%;font-size:16px;padding:10px 12px;border:1.5px solid var(--ln);border-radius:10px;background:var(--bg);margin-bottom:10px}
.set small{color:var(--mu);font-size:12px}
.all{display:block;width:100%;margin-top:6px;border:0;border-radius:999px;background:var(--rs);color:#fff;font-size:15px;font-weight:700;padding:11px}
.it{background:#fff;margin:16px 0;border-radius:18px;overflow:hidden;box-shadow:0 1px 4px #0001}
.ph{background:#fff}.pic{width:100%;display:block}
.b{padding:12px 14px 14px}h2{font-size:17px;margin:0 0 4px;display:flex;gap:8px;align-items:center}
h2 span{font:700 13px Georgia,serif;color:#fff;background:var(--rs);border-radius:999px;padding:2px 8px}
.r{margin:0 0 10px;color:var(--rs);font-weight:700}
.act{display:flex;gap:8px;margin-bottom:6px}
.dl,.go{flex:1;text-align:center;border-radius:999px;padding:8px 10px;font-size:14px;font-weight:700;text-decoration:none;cursor:pointer}
.dl{border:1.5px solid var(--rs);background:#fff;color:var(--rs)}.go{background:var(--pk);color:var(--rs);border:0}
.cp{border:1px solid var(--ln);border-radius:12px;margin-top:8px}
.ch{display:flex;justify-content:space-between;align-items:center;padding:6px 10px;background:#fff6ef;border-radius:12px 12px 0 0}
.ch button{border:0;background:var(--rs);color:#fff;border-radius:999px;padding:4px 14px;font-size:13px}
pre{white-space:pre-wrap;margin:0;padding:10px;font-family:inherit;font-size:14px;line-height:1.65}
h3{font-size:16px;margin:22px 0 8px}
footer{text-align:center;font-size:12px;color:var(--mu);padding:20px}
.up{background:#fff;border:2px dashed var(--rs);border-radius:18px;padding:14px;margin:18px 0}.up h3{margin:0 0 10px}
.lk{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.lk div{position:relative;aspect-ratio:4/5;border-radius:12px;overflow:hidden}
.lk img{width:100%;height:100%;object-fit:cover;filter:blur(6px);transform:scale(1.1)}.lk span{position:absolute;inset:auto 0 0;background:#0007;color:#fff;font-size:11.5px;padding:4px;text-align:center}
.up ul{margin:12px 0 6px;padding-left:20px;font-size:14px;line-height:1.8}.pr{font-weight:800;color:var(--rs);margin:6px 0}
.cats{display:flex;gap:6px;overflow-x:auto}.cats button{flex:none;border:1.5px solid var(--ln);background:#fff;border-radius:999px;padding:5px 12px;font-size:13px}.cats button.on{background:var(--rs);color:#fff;border-color:var(--rs)}
.lib{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}.lc{background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 1px 4px #0001;font-size:13px}
.lc img{width:100%;display:block;aspect-ratio:1/1.18;object-fit:cover;background:#fff}.lc .n{padding:6px 8px;line-height:1.4;height:3.4em;overflow:hidden}.lc .a{display:flex;gap:4px;padding:0 8px 8px}.lc .a button{flex:1;border:1.5px solid var(--rs);background:#fff;color:var(--rs);border-radius:999px;padding:5px 0;font-size:12.5px;font-weight:700}
.more{display:block;margin:14px auto;border:1.5px solid var(--rs);background:#fff;color:var(--rs);border-radius:999px;padding:9px 24px;font-weight:700}
</style></head><body><header><p class="logo">ZOARÉ</p><h1>📦 ${esc(p.title || "開團素材包")}</h1><p>${a.full ? `本週 ${all.length} 款＋全部商品素材庫` : `免費試用 ${list.length} 款`}｜宣傳圖＋FB／IG／Threads 文案${a.until ? "｜可看到 " + esc(fmtDay(a.until)) : a.why === "vip" ? "｜👑 VIP" : ""}</p></header>
<div class="wrap">
<div class="steps"><div class="st"><b>1</b>填團名、結單日</div><div class="st"><b>2</b>下載已加團名的圖</div><div class="st"><b>3</b>複製文案貼文</div></div>
<div class="set"><label>你的團名／LINE ID（會自動印在每張圖下方白框）</label><input id="nm" maxlength="24" placeholder="例：小美日貨團｜LINE @xxxx" oninput="go()">
<label>結單日（會自動帶入所有文案）</label><input id="dd" maxlength="10" placeholder="例：11/28" oninput="go()">
<small>只存在你這支手機，下次打開還在。</small><button class="all" onclick="dlAll()">全部圖片一次下載</button></div>
<h3>📣 群組公告（一次介紹本週全部商品）</h3><div class="cp"><div class="ch"><b>LINE 群／FB 社團置頂</b><button onclick="cp(this)">複製</button></div><pre class="tx" data-raw="${esc(notice)}">${esc(notice)}</pre></div>
${items}
${lockHtml}${libHtml}
<footer>價格請依你的團調整｜ZOARÉ 開團素材包・請勿轉傳</footer></div>
<script>
const $=s=>[...document.querySelectorAll(s)],K="zpk";let S={};try{S=JSON.parse(localStorage.getItem(K)||"{}")}catch(e){}
nm.value=S.nm||"";dd.value=S.dd||"";
const cache={};function load(u){return cache[u]||(cache[u]=new Promise((ok,no)=>{const i=new Image();i.crossOrigin="anonymous";i.onload=()=>ok(i);i.onerror=no;i.src=u}))}
function rr(c,x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath()}
async function paint(el){const t=nm.value.trim();if(!t){el.src=el.dataset.src;return}
 try{const im=await load(el.dataset.src),W=im.naturalWidth,H=im.naturalHeight,cv=document.createElement("canvas");cv.width=W;cv.height=H;const c=cv.getContext("2d");c.drawImage(im,0,0);
 const y0=Math.round(H*(+el.dataset.bar||.85)),bh=H-y0;c.fillStyle="#fff";c.fillRect(0,y0,W,bh);
 const pw=W*.86,ph=bh*.62,px=(W-pw)/2,py=y0+(bh-ph)/2;rr(c,px,py,pw,ph,ph/2);c.fillStyle="#fdf6ee";c.fill();c.lineWidth=Math.max(3,W/300);c.strokeStyle="#a9502a";c.stroke();
 let fs=ph*.5;c.font="900 "+fs+"px 'PingFang TC','Noto Sans TC',sans-serif";while(c.measureText(t).width>pw*.88&&fs>10){fs-=2;c.font="900 "+fs+"px 'PingFang TC','Noto Sans TC',sans-serif"}
 c.fillStyle="#a9502a";c.textAlign="center";c.textBaseline="middle";c.fillText(t,W/2,py+ph/2+fs*.04);el.src=cv.toDataURL("image/jpeg",.92)}catch(e){el.src=el.dataset.src}}
function txt(){const d=dd.value.trim();$(".tx").forEach(p=>{p.textContent=d?p.dataset.raw.replace(/__\\/__/g,d):p.dataset.raw})}
let tm;function go(){S={nm:nm.value,dd:dd.value};try{localStorage.setItem(K,JSON.stringify(S))}catch(e){}txt();clearTimeout(tm);tm=setTimeout(()=>$(".pic").forEach(paint),250)}
function dl(i){const el=$(".pic")[i],a=document.createElement("a");a.href=el.src;a.download="ZOARE-"+String(i+1).padStart(2,"0")+".jpg";a.target="_blank";document.body.appendChild(a);a.click();a.remove()}
async function dlAll(){const n=$(".pic").length;for(let i=0;i<n;i++){dl(i);await new Promise(r=>setTimeout(r,700))}}
function cp(b){const t=b.closest(".cp").querySelector("pre").innerText;navigator.clipboard.writeText(t).then(()=>{b.textContent="已複製";setTimeout(()=>b.textContent="複製",1500)})}
txt();if(nm.value)$(".pic").forEach(paint);
${a.full ? `const TOK=${JSON.stringify(String(tok || ""))},SHOP=${JSON.stringify(shop || "")};let ALL=[],F=[],shown=0,cat="";
fetch("/shop/pack/all?t="+encodeURIComponent(TOK)).then(r=>r.json()).then(d=>{if(!d.ok)return;ALL=d.items;const cs=[...new Set(ALL.map(x=>x.c).filter(Boolean))].slice(0,14);cats.innerHTML=["全部",...cs].map((c,i)=>'<button class="'+(i?"":"on")+'" data-c="'+(i?c:"")+'">'+c+'</button>').join("");cats.onclick=e=>{const b=e.target.closest("button");if(!b)return;cat=b.dataset.c;$(".cats button").forEach(x=>x.classList.toggle("on",x===b));lib(1)};lib(1)});
const E=s=>String(s||"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[c]);
function cap(x){const d=dd.value.trim()||"__/__";return x.n+" 開團啦✨\\n日本正版 "+x.b+"\\n\\n💰 售價 $___\\n📅 結單日："+d+"\\n📦 到貨約 2～3 週\\n\\n留言「+1」或私訊我喊單"}
function lib(reset){if(reset){const q=(document.getElementById("q").value||"").trim().toLowerCase();F=ALL.filter(x=>(!cat||x.c===cat)&&(!q||(x.n+" "+x.b).toLowerCase().includes(q)));shown=0;document.getElementById("lib").innerHTML=""}
 const part=F.slice(shown,shown+24);shown+=part.length;document.getElementById("lib").insertAdjacentHTML("beforeend",part.map((x,i)=>'<div class="lc"><img loading="lazy" src="'+E(x.img)+'" alt=""><div class="n">'+E(x.n)+'</div><div class="a"><button onclick="ld(this)" data-i="'+ALL.indexOf(x)+'">印團名下載</button><button onclick="lc(this)" data-i="'+ALL.indexOf(x)+'">複製文案</button></div></div>').join(""));
 more.style.display=shown<F.length?"block":"none"}
function lc(b){navigator.clipboard.writeText(cap(ALL[+b.dataset.i])).then(()=>{b.textContent="已複製";setTimeout(()=>b.textContent="複製文案",1500)})}
async function ld(b){const x=ALL[+b.dataset.i],t=nm.value.trim();try{const im=await load(x.img),W=im.naturalWidth,H0=im.naturalHeight,bh=Math.round(H0*.18),cv=document.createElement("canvas");cv.width=W;cv.height=H0+bh;const c=cv.getContext("2d");c.fillStyle="#fff";c.fillRect(0,0,W,H0+bh);c.drawImage(im,0,0);
 if(t){const pw=W*.86,ph=bh*.62,px=(W-pw)/2,py=H0+(bh-ph)/2;rr(c,px,py,pw,ph,ph/2);c.fillStyle="#fdf6ee";c.fill();c.lineWidth=Math.max(3,W/300);c.strokeStyle="#a9502a";c.stroke();let fs=ph*.5;c.font="900 "+fs+"px sans-serif";while(c.measureText(t).width>pw*.88&&fs>10){fs-=2;c.font="900 "+fs+"px sans-serif"}c.fillStyle="#a9502a";c.textAlign="center";c.textBaseline="middle";c.fillText(t,W/2,py+ph/2)}
 const a=document.createElement("a");a.href=cv.toDataURL("image/jpeg",.92);a.download="ZOARE-"+x.n.slice(0,20)+".jpg";document.body.appendChild(a);a.click();a.remove()}catch(e){window.open(x.img,"_blank")}}` : ""}
</script></body></html>`;
}
async function getCoupons(env, uid) { try { return JSON.parse((await env.SESSIONS.get("cp:" + uid)) || "[]"); } catch (e) { return []; } }
async function saveCoupons(env, uid, list) { await env.SESSIONS.put("cp:" + uid, JSON.stringify(list.slice(0, 60))); }
// 每張券的狀態：付款後生效／可使用／已使用／已過期／已失效（來源訂單取消）
// known：叫這支的人已經讀過的訂單（編號 → 訂單），就不用再讀一次
export async function couponView(env, uid, known) {
  const list = await getCoupons(env, uid), today = twDay();
  const src = await Promise.all(list.map(async (c) => (known && known.get(c.src)) || JSON.parse((await env.SESSIONS.get("o:" + c.src)) || "null")));
  return list.map((c, i) => {
    const o = src[i], st = o ? o.status : "";
    const status = c.used ? "已使用" : st === "已取消" ? "已失效" : c.exp < today ? "已過期" : ["已付款", "已出貨"].includes(st) ? "可使用" : "付款後生效";
    return { id: c.id, amt: c.amt, min: c.min, name: c.name, exp: c.exp, at: c.at, src: c.src, used: c.used || "", status };
  });
}
export async function couponText(env, uid, link) {
  const v = await couponView(env, uid), camp = activeCampaign();
  const ok = v.filter((c) => c.status === "可使用"), wait = v.filter((c) => c.status === "付款後生效");
  const sc = await shipCoupons(env, uid);
  let t = shipCouponLine(sc) + "\n" + SHIP_RULE + "\n\n" + (ok.length || wait.length ? "🎟 您的折抵券\n\n" + [...ok, ...wait].map((c) => `・NT$${c.amt} 折抵券（${c.name}）\n　${c.status === "可使用" ? "✅ 可使用" : "⏳ 付款後生效"}・訂單滿 NT$${c.min.toLocaleString()} 可用・有效到 ${c.exp.slice(5).replace("-", "/")}`).join("\n") : "目前沒有可使用的折抵券喔");
  if (camp) t += `\n\n🎀 ${camp.name}進行中（${camp.from.slice(5).replace("-", "/")}～${camp.to.slice(5).replace("-", "/")}）\n${[].concat(camp.cat).join("、")}商品訂單滿額：${camp.tiers.slice().reverse().map(([a, b]) => `滿 $${a.toLocaleString()} 送 $${b.toLocaleString()}`).join("、")}`;
  return t + `\n\n下單時在購物車選擇折抵券就會自動扣除👇\n${link}`;
}
/** 這位客人的購物車紀錄；沒有、或這個名字底下放的不是購物車（以前機器人把「批發／代購」也記在 ct:），都回 null */
export async function cartTrack(env, uid) {
  try { const c = JSON.parse((await env.SESSIONS.get("ct:" + uid)) || "null"); return c && typeof c === "object" && Array.isArray(c.lines) ? c : null; } catch (e) { return null; }
}
async function saveCartTrack(env, uid, lines, name, tier) {
  const idx = JSON.parse((await env.SESSIONS.get("carts")) || "[]").filter((u) => u !== uid);
  if (!lines.length) { await env.SESSIONS.delete("ct:" + uid); await env.SESSIONS.put("carts", JSON.stringify(idx)); return; }
  const prev = await cartTrack(env, uid);
  const now = Date.now();
  await env.SESSIONS.put("ct:" + uid, JSON.stringify({ uid, name: name || "", tier, lines, total: lines.reduce((a, l) => a + l.price * l.q, 0), qty: lines.reduce((a, l) => a + l.q, 0), at: now, since: prev ? prev.since : now, reminded: prev && prev.reminded && prev.sig === sigOf(lines) ? prev.reminded : 0, sig: sigOf(lines) }), { expirationTtl: 30 * 86400 });
  idx.unshift(uid); await env.SESSIONS.put("carts", JSON.stringify(idx.slice(0, 300)));
}
const sigOf = (lines) => lines.map((l) => l.k + ":" + l.q).sort().join(",");
export async function cartList(env) {
  const idx = JSON.parse((await env.SESSIONS.get("carts")) || "[]");
  return (await readMany(env, idx.map((u) => "ct:" + u))).sort((a, b) => b.at - a.at);
}
const agoTxt = (ms) => { const m = Math.floor((Date.now() - ms) / 60000); return m < 60 ? `${m} 分鐘前` : m < 1440 ? `${Math.floor(m / 60)} 小時前` : `${Math.floor(m / 1440)} 天前`; };
export async function cartReport(env) {
  const L = await cartList(env);
  if (!L.length) return "🛒 目前沒有客人的購物車有東西\n（只記錄用專屬連結進商城的客人；訪客的購物車只存在他自己手機）";
  return `🛒 購物車還沒結帳的客人（${L.length} 位）\n\n` + L.slice(0, 20).map((c) => `👤 ${c.name || "（未知）"}｜${TIER_NAME[c.tier] || ""}｜${agoTxt(c.at)}更新${c.reminded ? "｜已提醒" : ""}\n` + c.lines.slice(0, 8).map((l) => `・${l.n} ×${l.q}`).join("\n") + (c.lines.length > 8 ? `\n…還有 ${c.lines.length - 8} 款` : "") + `\n共 ${c.lines.length} 款 ${c.qty} 件・NT$${c.total.toLocaleString()}`).join("\n\n") + (L.length > 20 ? `\n\n…還有 ${L.length - 20} 位，請看後台「購物車」` : "");
}
// 放了 6 小時以上沒結帳 → 提醒一次（11:00～21:00 才傳；內容改了會重新計時）
export async function runCartReminders(env, deps, opt = {}) {
  const h = new Date(Date.now() + 8 * 3600e3).getUTCHours();
  if (!opt.force && (h < 11 || h >= 21 || (await env.SESSIONS.get("cartremind")) === "off")) return 0;
  let n = 0;
  for (const c of await cartList(env)) {
    if (opt.uid && c.uid !== opt.uid) continue;
    if (!opt.force && (c.reminded || Date.now() - c.at < 6 * 3600e3)) continue;
    const link = await shopLink(env, c.uid);
    const text = `${c.name ? c.name + " " : ""}您好～您的購物車裡還有 ${c.lines.length} 款商品（${c.qty} 件）還沒結帳喔🛒\n\n${c.lines.slice(0, 5).map((l) => "・" + scrub(l.n) + " ×" + l.q).join("\n")}${c.lines.length > 5 ? "\n…" : ""}\n\n部分商品有結單日或數量限制，要下單的話點這裡繼續👇\n${link}\n有任何問題直接跟我們說～`;
    const r = await deps.lineApi(env, "/v2/bot/message/push", { to: c.uid, messages: [{ type: "text", text }] }).catch(() => null);
    // 自動提醒不管有沒有傳到都只試一次（不然每 5 分鐘試一次）；老闆自己按的，沒傳到就不標記，他還可以再按
    if ((r && r.ok) || !opt.force) { c.reminded = Date.now(); await env.SESSIONS.put("ct:" + c.uid, JSON.stringify(c), { expirationTtl: 30 * 86400 }); }
    if (r && r.ok) n++; else { console.log("cart remind failed", c.uid); if (opt.miss) opt.miss.push(c.name || "客人"); }
  }
  return n;
}
// ---------- 湊單邀請：還沒湊滿的廠商，LINE 提醒全部買家一起湊（一則訊息最多列 3 家廠商）----------
// 每家廠商最多 3 天發一次、每位客人最多 1 天收一則；11:00～21:00 才發；LINE 傳「湊單提醒 關」可關掉
// 連結帶的是給客人看的代號（商品清單上的分組寫的就是它，帶廠商名會一款都找不到）。以前發出去的連結帶的是廠商名，打開的時候在 handleShop 換過來
const groupOf = (m) => (/^湊單組 [0-9A-Z]+$/.test(m) ? m : pubGroup(m));
export async function mfrLink(env, uid, m) { return (await shopLink(env, uid)) + "&mf=" + encodeURIComponent(groupOf(m)); }
export async function runPoolReminders(env, deps, opt = {}) {
  const h = new Date(Date.now() + 8 * 3600e3).getUTCHours();
  if (!opt.force && (h < 11 || h >= 21 || (await env.SESSIONS.get("poolremind")) === "off")) return { sent: 0, done: [] };
  const P = await getPools(env), need = P.need || POOL_NT, owner = await env.SESSIONS.get("owner");
  const ms = [];
  for (const [m, p] of Object.entries(P.pools || {}).sort((a, b) => b[1].pct - a[1].pct)) {
    if (opt.only && m !== opt.only) continue;
    if (isSg(m)) continue; // 少量是單款的池子，不發全體湊單邀請
    if (p.nt >= need || (!opt.force && p.pct < 20)) continue;
    if (!opt.force && Date.now() - Number((await env.SESSIONS.get("pr:m:" + m)) || 0) < 3 * 86400e3) continue;
    ms.push([m, p]);
  }
  if (!ms.length) return { sent: 0, done: [] };
  // 全部買家：下過單的＋傳過訊息的＋有購物車的
  const orders = await allOrders(env, 500), uids = new Set();
  for (const o of orders) uids.add(o.uid);
  try { for (const c of await cartList(env)) uids.add(c.uid); } catch (e) {}
  try { const ks = await env.SESSIONS.list({ prefix: "n:" }); const v = await Promise.all(ks.keys.slice(0, 1000).map((k) => env.SESSIONS.get(k.name))); v.forEach((u) => u && uids.add(u)); } catch (e) {}
  uids.delete(owner); uids.delete(null); uids.delete(undefined);
  const top = ms.slice(0, 3); let sent = 0; const RT = await mfrRatios(env, deps);
  for (const uid of uids) {
    if (!isLine(uid)) continue;                  // LINE 的邀請（寫的是廠商、給的是原本商城的連結）；用 Google、Apple 登入的，app 裡本來就看得到湊到幾成
    if (!opt.force && Date.now() - Number((await env.SESSIONS.get("pr:u:" + uid)) || 0) < 86400e3) continue;
    const mine = new Set(orders.filter((o) => o.uid === uid && o.status === "已付款").map((o) => o.id)), ut = await getTier(env, uid);
    const parts = [];
    for (const [m, p] of top) parts.push(`📦 ${m}：已湊 ${p.pct}%，還差 ${Math.max(0, 100 - p.pct)}%${p.orders.some((id) => mine.has(id)) ? "（您的訂單也在這批）" : ""}\n👉 ${await mfrLink(env, uid, m)}`);
    const text = `這幾家廠商正在湊單，一起湊就能早點向日本叫貨🙌（每家湊滿${POOL_SHOW} 就叫貨）\n同一家廠商的商品都能一起湊（不同角色、系列都可以），湊滿後約 2～3 週到貨。\n\n${parts.join("\n\n")}\n\n點連結就會直接列出那家廠商的所有商品～`;
    const r = deps.lineApi ? await deps.lineApi(env, "/v2/bot/message/push", { to: uid, messages: [{ type: "text", text }] }).catch(() => null) : null;
    await env.SESSIONS.put("pr:u:" + uid, String(Date.now()), { expirationTtl: 3 * 86400 });
    if (r && r.ok !== false) sent++;
  }
  for (const [m] of top) await env.SESSIONS.put("pr:m:" + m, String(Date.now()), { expirationTtl: 30 * 86400 });
  const done = top.map(([m, p]) => `${m}（${p.pct}%）`);
  if (sent && owner && deps.lineApi && !opt.quiet) await deps.lineApi(env, "/v2/bot/message/push", { to: owner, messages: [{ type: "text", text: `📣 已發湊單邀請給全部買家 ${sent} 位：\n${done.join("、")}` }] }).catch(() => {});
  return { sent, done };
}
// ---------- 製造商湊單（同一家製造商累積滿人民幣 4,000 元才能向日本叫貨） ----------
export const POOL_MIN = 4000; // 人民幣（廠商規定）
export const ASK_AT_POOL = false; // 改成到貨時才問客人要不要先寄
export const POOL_SHOW = "約 NT$30,000"; // 對客人說的門檻（實際叫貨仍以進價判斷，不對外說明）
export const POOL_NT = 20000; // 對客人顯示的台幣門檻；人民幣 4,000 × 當天匯率超過 2 萬就跟著調高
export const poolNeed = (rate) => Math.max(POOL_NT, Math.ceil(POOL_MIN * (rate || 0)));
const MFR = [[/^309 /, "三麗鷗 309"], [/^CRUX/, "CRUX"], [/^Nakajima/, "Nakajima"], [/^T's Factory/, "T's Factory"], [/^Kamio/, "Kamio"], [/^J's Planning/, "J's Planning"],
  [/^萬代/, "萬代南夢宮"], [/^角色雜貨・背包|^企鵝家族/, "Unic"], [/^OST/, "OST"], [/^A Planning/, "A Planning"], [/^Sun Arrow/, "Sun Arrow"], [/^Hatakeyama|^(三麗鷗|拉拉熊|小矮人圖鑑|角落生物) 生活雜貨$|^日本角色雜貨$/, "畠山"], [/^三英貿易|^(寶可夢 |日本)絨毛娃娃$/, "三英貿易"],
  [/^森本/, "森本產業"], [/^日本現貨/, "中央煽賣"], [/^RE-MENT/, "RE-MENT"], [/^三麗鷗 韓國現貨/, "韓國三麗鷗"], [/^吉伊卡哇 韓國現貨/, "韓國吉伊卡哇"], [/^三麗鷗 (出門毛茸茸風|黑色螢光系列|黑白單色系列)|^幽遊白書/, "K-company"], [/^Marimo/, "Marimo Craft"],
  [/^San-X/, "San-X"], [/^Ensky/, "Ensky"], [/^GPS/, "GPS"], [/^PARADE/, "PARADE"], [/^NIC/, "NIC"], [/^Smiski/, "Dreams"], [/^Tomantoys/, "Tomantoys"], [/^景品 FuRyu/, "FuRyu 景品"], [/^景品 SEGA/, "SEGA 景品"], [/^景品 Eikoh/, "Eikoh 景品"]];
export function mfrOf(b) { b = String(b || ""); for (const [r, n] of MFR) if (r.test(b)) return n; return b.split(" ")[0] || "其他"; }
async function jpyRate(env) { try { const r = JSON.parse((await env.SESSIONS.get("rates")) || "null"); if (r && r.JPY) return r.JPY; } catch (e) {} return 0.21; }
async function cnyRate(env) { try { const r = JSON.parse((await env.SESSIONS.get("rates")) || "null"); if (r && r.CNY) return r.CNY; } catch (e) {} return 4.9; }
const lineCostNT = (o, l) => (l.mem ? 0 : (l.cost != null ? l.cost : l.price - (o.tier === "vip" ? 50 : 80))) * l.q;
// 已付款、還沒叫貨的部分 → 依製造商加總（人民幣），湊滿就通知老闆
// deps.orders：叫這支的人已經讀過訂單，就直接用那一份，不要再讀一次
export async function computePools(env, deps = {}) {
  const rate = await cnyRate(env), need = poolNeed(rate), needS = sgNeed(await jpyRate(env)), orders = deps.orders || (await allOrders(env, 500));
  const pools = {};
  for (const o of orders) {
    if (o.status !== "已付款") continue;
    for (const l of o.lines || []) {
      if (l.mem || isWomenLine(l)) continue;
      const m = l.m || mfrOf(l.b);
      if ((o.po && o.po[m]) || (o.sh && o.sh[m]) || (o.defer && o.defer[m])) continue;
      const p = (pools[m] = pools[m] || { nt: 0, orders: [], since: o.paidAt || o.at });
      p.nt += lineCostNT(o, l);
      if (!p.orders.includes(o.id)) p.orders.push(o.id);
      if ((o.paidAt || o.at) < p.since) p.since = o.paidAt || o.at;
    }
  }
  const tAt = new Map(orders.map((o) => [o.id, o.paidAt || o.at]));
  for (const m in pools) { pools[m].orders.sort((a, b) => String(tAt.get(a)).localeCompare(String(tAt.get(b)))); pools[m].nt = Math.round(pools[m].nt); if (isSg(m)) pools[m].need = needS; if (m === CLR_MFR) pools[m].need = 1; pools[m].pct = Math.min(100, Math.floor((pools[m].nt / (pools[m].need || need)) * 100)); }
  const prev = JSON.parse((await env.SESSIONS.get("pools")) || "{}"), notified = prev.notified || {};
  const owner = await env.SESSIONS.get("owner");
  for (const m in pools) {
    const p = pools[m], sig = p.orders.slice().sort().join(",");
    const nd = p.need || need;
    if (p.nt >= nd && notified[m] !== sig && owner && deps.lineApi) {
      const who = m === CLR_MFR ? "👉 跳樓大拍賣有新的已付款訂單，跟分貨廠商調貨（不用等湊單）。" : isSg(m) ? "👉 這筆跟【北倉茂】叫（少量）。北倉茂週一、週四上午收單，要先付 20% 訂金。" : "👉 這筆跟【原本的貨源】叫（整箱）。";
      await deps.lineApi(env, "/v2/bot/message/push", { to: owner, messages: [{ type: "text", text: `${isSg(m) ? "✨" : "📦"} ${m} 已湊滿叫貨金額！\n${who}\n已付款待叫貨：NT$${p.nt.toLocaleString()}（門檻 NT$${nd.toLocaleString()}）\n訂單 ${p.orders.length} 筆：${p.orders.join("、")}\n\n請到後台「叫貨」查看要叫的商品，叫完傳「叫貨 ${m} 完成」` }] }).catch(() => {});
      notified[m] = sig;
    }
    if (ASK_AT_POOL && p.nt >= nd && deps.lineApi) {
      const now = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
      for (const id of p.orders) {
        const o = orders.find((x) => x.id === id);
        if (!o || (o.ask && o.ask[m])) continue;
        o.ask = o.ask || {}; o.ask[m] = { at: now, ans: "" };
        await saveOrder(env, o);
        const its = o.lines.filter((l) => !l.mem && (l.m || mfrOf(l.b)) === m);
        if (!isLine(o.uid)) await pushTo(deps, env, o.uid, `您的訂單 ${id} 湊滿了，這批會去叫貨，約 2–3 週到\n${its.slice(0, 8).map((l) => `・${scrub(l.n)} ×${l.q}`).join("\n")}${its.length > 8 ? `\n…共 ${its.length} 款` : ""}\n想等下一批一起寄，用 LINE 跟我們說`);
        else await deps.lineApi(env, "/v2/bot/message/push", { to: o.uid, messages: [{ type: "text", text: `🎉 ${m} 已經湊滿發貨金額囉！\n您的訂單 ${id} 裡這家的商品：\n${its.slice(0, 8).map((l) => `・${scrub(l.n)} ×${l.q}`).join("\n")}${its.length > 8 ? `\n…共 ${its.length} 款` : ""}\n\n要這批一起向日本叫貨、到貨就寄出嗎？\n${SHIP_RULE}\n\n想等其他廠商一起寄可以選「順延」，這批會先讓排下一位的客人出貨，下一批湊滿再問您～`, quickReply: { items: [{ type: "action", action: { type: "message", label: "✅ 這次出貨", text: `這次出貨 ${id} ${m}` } }, { type: "action", action: { type: "message", label: "⏸ 順延下一批", text: `順延 ${id} ${m}` } }] } }] }).catch(() => {});
      }
    }
  }
  const out = { at: Date.now(), rate, need, pools, notified };
  await env.SESSIONS.put("pools", JSON.stringify(out));
  return out;
}
// ---------- 運費券（每月發放，取代原本的會員免運） ----------
export const SHIP_DOM = 38, SHIP_KG = 300, SHIP_KG_SMALL = 100; // 老闆 2026-12-15：國際運費每公斤 300，總重未滿 5 公斤每公斤加 100
export const intlFee = (kg) => { const k = Math.max(1, Math.ceil(Number(kg) || 0)); return k * (SHIP_KG + (k < 5 ? SHIP_KG_SMALL : 0)); };
export const SC_QUOTA = { vip: { dom: 10, intl: 10 }, member: { dom: 5, intl: 0 }, none: { dom: 0, intl: 0 } };
const ymTW = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 7);
export async function shipCoupons(env, uid) {
  const tier = await getTier(env, uid), q = SC_QUOTA[tier] || SC_QUOTA.none, ym = ymTW();
  const used = JSON.parse((await env.SESSIONS.get(`sc:${uid}:${ym}`)) || '{"dom":0,"intl":0}');
  return { tier, ym, quota: q, used, dom: Math.max(0, q.dom - used.dom), intl: Math.max(0, q.intl - used.intl) };
}
async function useShipCoupon(env, uid, kind) {
  const c = await shipCoupons(env, uid);
  if (!(c[kind] > 0)) return false;
  c.used[kind] = (c.used[kind] || 0) + 1;
  await env.SESSIONS.put(`sc:${uid}:${c.ym}`, JSON.stringify(c.used), { expirationTtl: 70 * 86400 });
  return true;
}
export function shipCouponLine(c) {
  if (!c || (!c.quota.dom && !c.quota.intl)) return "🚚 運費券：加入會員每月送（一般會員 5 張國內、VIP 10 張國內＋10 張國際）";
  return `🚚 本月運費券：國內 ${c.dom}/${c.quota.dom} 張${c.quota.intl ? `、國際 ${c.intl}/${c.quota.intl} 張` : ""}（每月 1 號重新發放）`;
}
export const SHIP_RULE = `每次出貨國內運費 NT$${SHIP_DOM}，國際運費每公斤 NT$${SHIP_KG}（未滿 1 公斤以 1 公斤計；總重未滿 5 公斤每公斤加 NT$${SHIP_KG_SMALL}）；會員出貨時自動用運費券折抵`;
// 客人回覆「這次出貨／順延」
export async function customerShipReply(env, uid, text, deps = {}) {
  const m0 = String(text || "").match(/^(這次出貨|順延)\s+(Z[OW]\w{10})\s+(.+)$/i);
  if (!m0) return null;
  const id = m0[2].toUpperCase(), m = m0[3].trim(), o = JSON.parse((await env.SESSIONS.get("o:" + id)) || "null");
  if (!o || o.uid !== uid) return "找不到這張訂單，可以傳「我的訂單」查看～";
  if (!orderMfrs(o).includes(m)) return `訂單 ${id} 裡沒有「${m}」的商品喔`;
  if (o.po && o.po[m]) return `訂單 ${id} 的 ${m} 商品已經向日本叫貨囉，到貨就會寄出～`;
  const now = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
  o.ask = o.ask || {}; o.ask[m] = Object.assign(o.ask[m] || {}, { ans: m0[1] === "順延" ? "順延" : "出貨", ansAt: now });
  o.defer = o.defer || {};
  if (m0[1] === "順延") o.defer[m] = { at: now }; else delete o.defer[m];
  await saveOrder(env, o);
  try { await computePools(env, deps); } catch (e) {}
  const owner = await env.SESSIONS.get("owner");
  if (owner && deps.lineApi) await deps.lineApi(env, "/v2/bot/message/push", { to: owner, messages: [{ type: "text", text: `${m0[1] === "順延" ? "⏸" : "✅"} ${o.lineName || "客人"}（${id}）${m}：${m0[1] === "順延" ? "選擇順延到下一批" : "確認這次出貨"}` }] }).catch(() => {});
  return m0[1] === "順延" ? `好的👌 訂單 ${id} 的 ${m} 商品順延到下一批\n這批會先讓排下一位的客人出貨，下一批湊滿時會再問您～` : `好的👌 訂單 ${id} 的 ${m} 商品會在這批一起向日本叫貨，到貨就寄出～\n${SHIP_RULE}`;
}
// 每家廠商「售價／進價」平均比例（一般價、VIP 價），把進價門檻換成客人看得懂的會員價金額
export async function mfrRatios(env, deps) {
  try { const r = JSON.parse((await env.SESSIONS.get("mratio")) || "null"); if (r && Date.now() - r.at < 12 * 3600e3) return r.r; } catch (e) {}
  if (!deps || !deps.loadCatalog) { try { return (JSON.parse((await env.SESSIONS.get("mratio")) || "null") || {}).r || {}; } catch (e) { return {}; } }
  const acc = {}; let known = 0;
  for (const x of await deps.loadCatalog(env)) { if (x.hid || !(x.g > 80)) continue; if (x.c0 != null) known++; const m = mfrOf(x.b), a = (acc[m] = acc[m] || [0, 0, 0]); a[0] += x.c0 != null ? x.c0 : x.g - 80; a[1] += x.g; a[2] += x.v || x.g - 30; }
  const r = {}; for (const m in acc) r[m] = { g: +(acc[m][1] / acc[m][0]).toFixed(3), v: +(acc[m][2] / acc[m][0]).toFixed(3) };
  if (known) await env.SESSIONS.put("mratio", JSON.stringify({ at: Date.now(), r })); // 成本都讀不到的時候算出來的不準，不存
  return r;
}
export const tierRatio = (R, m, tier) => { const x = R && R[m]; return x ? (tier === "vip" ? x.v : x.g) : 1; };
const r100 = (n) => Math.ceil(n / 100) * 100;
export async function getPools(env) { return JSON.parse((await env.SESSIONS.get("pools")) || "null") || { pools: {}, need: poolNeed(await cnyRate(env)), rate: await cnyRate(env) }; }
// 一張訂單裡每家製造商目前的狀態（給客人看）
export const orderMfrs = (o) => [...new Set((o.lines || []).filter((l) => !l.mem).map((l) => l.m || mfrOf(l.b)))];
const mmdd = (t) => (t ? String(t).slice(5, 10).replace("-", "/") : "");
export function mfrStatusSync(o, P, need, RT) {
  need = need || POOL_NT;
  const out = [], gap = (p) => { const pc = p ? p.pct : 0; return pc < 100 ? `・還差 ${100 - pc}%` : ""; };
  for (const m of orderMfrs(o)) {
    const sh = o.sh && o.sh[m];
    if (sh) out.push({ m, s: "已出貨（" + mmdd(sh.at) + "）" + (sh.track ? "・物流單號 " + sh.track : ""), k: "sh" });
    else if (o.status === "已出貨") out.push({ m, s: "已出貨", k: "sh" });
    else if (o.status === "已取消") out.push({ m, s: "已取消", k: "x" });
    else if (/^韓系女裝/.test(m)) out.push({ m, s: o.status === "已付款" ? "女裝現貨，準備出貨" : "付款後安排出貨", k: o.status === "已付款" ? "pool" : "wait" });
    else if (m === CLR_MFR && !(o.arr && o.arr[m]) && !(o.po && o.po[m])) out.push({ m, s: o.status === "已付款" ? "跳樓大拍賣限量商品，不用湊單，已安排調貨" : "跳樓大拍賣限量商品，付款後直接安排調貨（不用湊單）", k: o.status === "已付款" ? "pool" : "wait" });
    else if (o.arr && o.arr[m]) { const w = orderMfrs(o).filter((x) => !(o.sh && o.sh[x]) && !(o.arr && o.arr[x])); out.push({ m, s: "已到貨（" + mmdd(o.arr[m].at) + "）" + (!w.length || o.early === "先寄" ? "，準備出貨" : o.early === "等齊" ? "，幫您留著等其他商品一起寄" : "，等您回覆要不要先寄"), k: "arr" }); }
    else if (o.po && o.po[m]) out.push({ m, s: "已向日本叫貨（" + mmdd(o.po[m].at) + "），約 2～3 週到貨，到貨就先寄這家的商品", k: "po" });
    else if (o.status === "已付款" && o.defer && o.defer[m]) out.push({ m, s: "已順延到下一批（下一批湊滿會再問您）", k: "defer" });
    else if (o.status !== "已付款") { const p = P[m]; out.push({ m, s: `付款後開始湊單（這家目前 ${p ? p.pct : 0}%，湊滿${POOL_SHOW} 叫貨）`, k: "wait" }); }
    else { const p = P[m], qi = p ? p.orders.indexOf(o.id) + 1 : 0, qn = qi > 0 ? `・排第 ${qi} 位（先付款先寄）` : ""; out.push({ m, s: (p && p.nt >= need ? "已湊滿，準備向日本叫貨" : `湊單中 ${p ? p.pct : 0}%${gap(p)}（湊滿${POOL_SHOW} 叫貨）`) + qn, k: "pool" }); }
  }
  return out;
}
export async function orderMfrStatus(env, o) { const G = await getPools(env); return mfrStatusSync(o, G.pools, G.need || poolNeed(G.rate), await mfrRatios(env)); }
/** app 每一次送單自己編的號碼：沒收到回應又送一次、重新整理再送，回原本那一張，不會成立兩張 */
export const ridOf = (s) => (/^[\w-]{8,40}$/.test(String(s || "")) ? String(s) : "");
async function myOrders(env, uid, n = 5) {
  const ids = JSON.parse((await env.SESSIONS.get("ou:" + uid)) || "[]").slice(0, n);
  const out = [];
  for (const r of await Promise.all(ids.map((id) => env.SESSIONS.get("o:" + id)))) { const o = JSON.parse(r || "null"); if (o) out.push(o); }
  return out;
}
// 客人在 LINE 查訂單
export async function customerOrders(env, uid, link) {
  const list = await myOrders(env, uid, 5);
  const lemai = "";
  if (!list.length) return `目前沒有線上訂購網站的訂單紀錄喔${lemai}\n\n🛒 線上訂購：${link}`;
  const mst = await Promise.all(list.map((o) => orderMfrStatus(env, o)));
  const rows = list.map((o, i) => `📦 ${o.id}（${o.at.slice(0, 10)}）\n${o.qty} 件　NT$${o.total.toLocaleString()}　${o.form.pay || "轉帳"}　狀態：${o.status}${o.track ? "\n物流單號：" + o.track : ""}${mst[i].length > 1 && o.status !== "已取消" || (mst[i].length && !["已出貨", "已取消"].includes(o.status)) ? "\n" + mst[i].map((x) => `　・${x.m}：${x.s}`).join("\n") : ""}`);
  return `您最近的訂單：\n\n${rows.map((r, i) => (platOf(list[i]) === "women" ? "👗 女裝 " : "") + r).join("\n\n")}\n\n要看完整明細，請點：\n${link}&v=orders\n（或傳訂單編號給我）${lemai}`;
}
const strike = (t) => [...String(t)].map((c) => c + "\u0336").join("");
function shippedMark(o, l) { const m = l.m || mfrOf(l.b); return o.sh && o.sh[m] ? "✅已出貨 " : ""; }
export async function customerOrderDetail(env, uid, id) {
  const o = JSON.parse((await env.SESSIONS.get("o:" + id)) || "null");
  if (!o || o.uid !== uid) return null;
  const mst = await orderMfrStatus(env, o);
  return `訂單 ${o.id}（${o.at}）\n狀態：${o.status}${(mst.length > 1 && o.status !== "已取消") || (mst.length && !["已出貨", "已取消"].includes(o.status)) ? "\n" + mst.map((x) => `・${x.m}：${x.s}`).join("\n") : ""}${o.paid5 ? "　後五碼 " + o.paid5 : ""}${o.track ? "\n物流單號：" + o.track : ""}\n\n${orderText(o, false)}\n\n收件人：${o.form.name}\n寄送：${o.form.ship}　${o.form.addr}`;
}
// 收款只用 LINE Pay（老闆 12/28）：新訂單一律是它。以前選轉帳、還沒付完的訂單，照當時給他的帳號付。
// PAY_LINK 是老闆的 LINE Pay 收款碼（img/linepay_qr.png 就是這一個）；後台「設定」有填就用那一段（payText）
export const PAY_NOW = "LINE Pay", PAY_LINK = "付款連結：https://qrcodepay.line.me/qr/payment/rHs9Yxj5XN9jBZrdi4%252BD%252Fm4AD2dB8fQw8TffHX%252FXnf8%252FYysgcRW%252BSYL5D7dqVJoh";
/** 後台「LINE Pay」那一格要給客人看的樣子：老闆只寫了收款人、沒有連結，就把收款碼的連結接在後面，客人才找得到付款的地方 */
export const payText = (saved) => { const t = String(saved || "").trim(); return /https?:\/\/\S/i.test(t) ? t : [t, PAY_LINK].filter(Boolean).join("\n"); };
export async function payInfo(env, pay) {
  return pay === PAY_NOW ? payText(await env.SESSIONS.get("linepay")) : (await env.SESSIONS.get("bank")) || "";
}
const payHow = (pay) => pay === "LINE Pay" ? "付款後請回到 LINE 傳「付款截圖」給我們" : "轉帳後請回到 LINE 傳「後五碼」和「轉帳截圖」給我們";
// withRules＝給老闆看的（原本的品名、訂購規則提醒）；給客人的品名跟網站清單一樣遮好（mask.js）
function orderText(o, withRules = true) {
  const name = (l) => (withRules ? l.n : scrub(l.n)), items = o.lines.map((l) => shippedMark(o, l) ? `・✅已出貨 ${strike(name(l) + " ×" + l.q)}` : `・${name(l)} ×${l.q}　NT$${l.sub.toLocaleString()}`).join("\n");
  return `訂單編號：${o.id}\n${items}\n\n共 ${o.qty} 件　${o.coupon ? `小計 NT$${(o.subtotal || o.total + o.coupon.amt).toLocaleString()}\n🎟 折抵券 −NT$${o.coupon.amt}\n` : ""}合計 NT$${o.total.toLocaleString()}（${TIER_NAME[o.tier]}價）${o.earned ? `\n🎁 ${o.earned.camp}：付款後送 NT$${o.earned.amt} 折抵券（下次使用）` : ""}\n運費：依廠商分批寄出，每次出貨國內 NT$${SHIP_DOM}，國際每公斤 NT$${SHIP_KG}（總重未滿 5 公斤每公斤加 NT$${SHIP_KG_SMALL}），會員用運費券折抵${o.shipDue ? `\n已出貨運費：NT$${o.shipDue.toLocaleString()}` : ""}` +
    `\n付款方式：${o.form.pay || "轉帳"}` +
    (withRules && o.notes.length ? `\n\n⚠️ 訂購規則提醒：\n${o.notes.slice(0, 8).map((n) => "・" + n).join("\n")}` : "");
}
// 訂單品項照片：新訂單直接存 img；舊訂單用目錄補
let IMGMAP = null, IMGMAP_AT = 0;
export async function fillLineImgs(env, deps, orders) {
  const need = orders.some((o) => (o.lines || []).some((l) => !l.mem && !l.img));
  if (!need || !deps || !deps.loadCatalog) return;
  if (!IMGMAP || Date.now() - IMGMAP_AT > 3600e3) {
    try { const all = await deps.loadCatalog(env); IMGMAP = new Map(); for (const x of all) { if (!x.img) continue; IMGMAP.set(keyOf(x), x.img); if (x.jan) IMGMAP.set("j:" + x.jan, x.img); } IMGMAP_AT = Date.now(); } catch (e) { return; }
  }
  for (const o of orders) for (const l of o.lines || []) if (!l.mem && !l.img) l.img = IMGMAP.get(l.k) || (l.jan ? IMGMAP.get("j:" + l.jan) : "") || "";
}
// 訂單商品卡片（附照片），一張卡最多 12 款
function orderCards(o, title, name = scrub) {
  const L = (o.lines || []).filter((l) => !l.mem && l.img).slice(0, 12);
  if (!L.length) return null;
  return { type: "flex", altText: (title + " " + o.id).slice(0, 300), contents: { type: "carousel", contents: L.map((l) => ({ type: "bubble", size: "micro",
    hero: { type: "image", url: l.img, size: "full", aspectRatio: "1:1", aspectMode: "cover" },
    body: { type: "box", layout: "vertical", spacing: "xs", paddingAll: "10px", contents: [
      { type: "text", text: name(l.n) || "日本角色商品", size: "xs", wrap: true, maxLines: 3, weight: "bold" },
      { type: "text", text: `×${l.q}　NT$${(l.sub || l.price * l.q).toLocaleString()}`, size: "xs", color: "#9E1B1B", weight: "bold" } ] } })) } };
}
async function notifyOrder(env, deps, o, bank) {
  try {
    const owner = await env.SESSIONS.get("owner");
    if (owner) {
      const oc = orderCards(o, "新訂單商品", String);
      await deps.lineApi(env, "/v2/bot/message/push", { to: owner, messages: [...(oc ? [oc] : []), { type: "text", text:
        `${platOf(o) === "women" ? "👗 女裝官網新訂單！" : "🛒 日本批發新訂單！"}\n客人：${o.lineName}（${TIER_NAME[o.tier]}${o.memGranted && o.prevTier !== o.tier ? `，下單會員方案已自動從${TIER_NAME[o.prevTier]}升級` : ""}）\n${orderText(o)}\n\n收件人：${o.form.name}\n電話：${o.form.phone}\n寄送：${o.form.ship}　${o.form.addr}` +
        (o.form.note ? `\n備註：${o.form.note}` : "") }] });
    }
    const cardsMsg = orderCards(o, "訂購商品");
    await deps.lineApi(env, "/v2/bot/message/push", { to: o.uid, messages: [...(cardsMsg ? [cardsMsg] : []), { type: "text", text:
      `謝謝您的訂購🙏 我們已收到${platOf(o) === "women" ? "女裝" : ""}訂單囉\n\n${orderText(o, false)}\n\n` +
      (o.memGranted && o.prevTier !== o.tier ? `🎉 您已升級為${TIER_NAME[o.tier]}！這張訂單已套用會員價，之後下單也會自動用會員價（請在 3 天內完成付款，取消訂單會恢復原本等級）\n\n` : "") +
      (bank ? `💳 ${o.form.pay === "LINE Pay" ? "LINE Pay 付款資料" : "轉帳資料"}：\n${bank}\n\n${payHow(o.form.pay)}，系統會自動幫您對帳喔～` : "我們確認庫存後會再傳付款資料給您～") }] });
  } catch (e) { console.log("order notify failed", e); }
}

// 客人回報匯款後五碼
export async function handlePayment(env, deps, uid, text) {
  const m = text.match(/^(?:後五碼|末五碼|帳號後五碼)?\s*[:：]?\s*(\d{5})$/);
  if (!m) return null;
  const o = await pendingOrder(env, uid); // 最近一張還沒付款的（跟付款截圖同一種找法）：最新那張取消了，會找到前一張
  if (!o) return null;
  if (o.status === "待付款") o.status = "已回報匯款";
  o.paid5 = m[1]; o.paid5At = nowMin();
  await env.SESSIONS.put("o:" + o.id, JSON.stringify(o), { expirationTtl: 180 * 86400 }); // 要存回這一張自己的編號：代購單存到批發單的編號，會把批發單整張蓋掉
  return `收到後五碼 ${m[1]}👌（訂單 ${o.id}）\n${o.payShot ? "截圖也收到了，我們核對後會通知您～" : o.form && o.form.pay === PAY_NOW ? "請再傳「付款截圖」給我，系統核對後就完成囉～" : "請再傳「轉帳截圖」給我，系統核對金額和帳號後就完成囉～"}`;
}

// ---------- 付款截圖自動對帳 ----------
const digits = (s) => String(s || "").replace(/[^0-9]/g, "");
const UNPAID_ST = ["待付款", "已回報匯款", "待確認"];
// 代購訂單（/daigou，o:ZD…）：只在客人有未付款的代購單時參與對帳，不影響批發訂單
async function dgPending(env, uid) {
  const ids = JSON.parse((await env.SESSIONS.get("dgu:" + uid)) || "[]").slice(0, 5);
  for (const id of ids) {
    const o = JSON.parse((await env.SESSIONS.get("o:" + id)) || "null");
    if (o && ["待付款", "已回報匯款", "待確認"].includes(o.status)) return o;
  }
  return null;
}
async function pendingOrder(env, uid) {
  const ids = JSON.parse((await env.SESSIONS.get("ou:" + uid)) || "[]").slice(0, 5);
  let found = null;
  for (const id of ids) {
    const o = JSON.parse((await env.SESSIONS.get("o:" + id)) || "null");
    if (o && ["待付款", "已回報匯款", "待確認"].includes(o.status)) { found = o; break; }
  }
  const dg = await dgPending(env, uid);
  return dg && (!found || dg.at >= found.at) ? dg : found;
}
export async function verifyPaymentImage(env, deps, uid, img) {
  let o = await pendingOrder(env, uid);
  if (!o) return null;
  const out = await deps.claude(env,
    "你是付款截圖辨識助手。判斷圖片是不是銀行轉帳／ATM／網銀／LINE Pay 的付款成功截圖。只輸出 JSON：" +
    '{"is_payment":true/false,"method":"bank 或 linepay","amount":轉出金額數字(新台幣，沒有就0),"to_account":"轉入帳號（照圖片寫，含*號）","to_bank":"轉入銀行","to_name":"收款人名稱或 LINE Pay 對象","from_last5":"轉出帳號後五碼（看得到才填）","time":"交易時間","success":true/false}',
    [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: img.type, data: img.data } }, { type: "text", text: "請辨識這張圖" }] }], 400);
  let r; try { r = JSON.parse(out.match(/\{[\s\S]*\}/)[0]); } catch (e) { return null; }
  if (!r.is_payment) return null;
  // 看圖要好幾秒，這中間客人可能取消了、回報了後五碼，老闆可能確認了：重讀一次，不拿舊的蓋回去
  const old = o; o = JSON.parse((await env.SESSIONS.get("o:" + old.id)) || "null") || { ...old, status: "已刪除" };
  if (["已付款", "已出貨"].includes(o.status)) return `收到您的付款截圖了👌（訂單 ${o.id}）\n這張已經確認收款囉，謝謝您🙏`;
  if (!UNPAID_ST.includes(o.status)) {
    const own = await env.SESSIONS.get("owner");
    if (own) await pushTo(deps, env, own, `⚠️ 收到付款截圖，但這張訂單是「${o.status}」，請人工確認\n客人：${o.lineName}\n訂單：${o.id}　截圖上的金額 NT$${Number(r.amount || 0).toLocaleString()}`);
    return `收到您的付款截圖了👌（訂單 ${o.id}）\n這張訂單目前是「${o.status}」，已經請專人確認，會再跟您聯絡～`;
  }
  const bank = (await env.SESSIONS.get("bank")) || "", lp = (await env.SESSIONS.get("linepay")) || "";
  const amountOk = Number(r.amount) === o.total;
  let toOk = false, why = [];
  if (r.method === "linepay") {
    const nm = String(r.to_name || "").replace(/\s/g, "");
    // 收款人名字可以用 O／○／＊ 遮字，例如「張O森」可以對到「張晉森」
    const cands = lp.split("\n").filter((ln) => !/https?:|連結|ID/i.test(ln)).join("、").split(/[／、,，|｜]+/).map((x) => x.replace(/^.*[:：]/, "").replace(/\s/g, "")).filter((x) => x.length >= 2);
    toOk = !!nm && cands.some((c) => { const re = new RegExp("^" + c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\\*|[O○〇＊xX]/g, ".") + "$"); return re.test(nm) || nm.includes(c) || c.includes(nm); });
    if (!toOk) why.push(`收款對象「${r.to_name || "看不到"}」跟你的 LINE Pay 資料對不起來`);
  } else {
    const acct = (bank.match(/[0-9][0-9\-\s]{7,}[0-9]/g) || []).map(digits).sort((a, b) => b.length - a.length)[0] || "";
    const vis = digits(String(r.to_account || "").split(/[*＊xX•●]+/).pop());
    toOk = !!acct && vis.length >= 3 && acct.endsWith(vis);
    if (!toOk) why.push(`轉入帳號「${r.to_account || "看不到"}」跟你的帳號對不起來`);
  }
  if (r.success === false) why.push("截圖看起來不是交易成功畫面");
  if (!amountOk) why.push(`金額 NT$${Number(r.amount || 0).toLocaleString()} 跟訂單 NT$${o.total.toLocaleString()} 不一樣`);
  const ok = amountOk && toOk && r.success !== false;
  o.payShot = true;
  o.payInfo = { method: r.method === "linepay" ? "LINE Pay" : "轉帳", amount: Number(r.amount) || 0, to: r.to_account || r.to_name || "", from5: r.from_last5 || o.paid5 || "", time: r.time || "" };
  if (r.from_last5 && !o.paid5) o.paid5 = digits(r.from_last5).slice(-5);
  const now = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
  if (ok) { o.status = "已付款"; o.paidAt = now; } else o.status = "待確認";
  await env.SESSIONS.put("o:" + o.id, JSON.stringify(o), { expirationTtl: 180 * 86400 });
  if (ok && o.plat !== "daigou") { try { await computePools(env, deps); } catch (e) {} }
  let dgReply = "";
  if (ok && o.plat === "daigou") { try { dgReply = await (await import("./daigou.js")).dgAfterPaid(env, deps, o); } catch (e) { console.log("dgAfterPaid", e); } }
  // 有買會員方案 → 自動開通（35 天，下個月沒續繳就自動失效）
  let memMsg = "";
  if (ok) {
    const info = await payMem(env, o);
    if (info) {
      await env.SESSIONS.put("o:" + o.id, JSON.stringify(o), { expirationTtl: 180 * 86400 });
      memMsg = `\n🎉 ${TIER_NAME[info.tier]}已開通，有效到 ${fmtDay(info.until)}，訂購網站會自動套用會員價～`;
    }
    const pm = await grantPack(env, o);
    if (pm) { memMsg += pm; await env.SESSIONS.put("o:" + o.id, JSON.stringify(o), { expirationTtl: 180 * 86400 }); }
  }
  const owner = await env.SESSIONS.get("owner");
  if (owner) await deps.lineApi(env, "/v2/bot/message/push", { to: owner, messages: [{ type: "text", text: ok
    ? `✅ 自動對帳成功\n客人：${o.lineName}\n訂單：${o.id}　NT$${o.total.toLocaleString()}\n${o.payInfo.method}　${o.payInfo.to}${o.paid5 ? "\n後五碼：" + o.paid5 : ""}\n已自動改成「已付款」${memMsg ? "\n（會員已自動開通）" : ""}`
    : `⚠️ 付款截圖對不上，請人工確認\n客人：${o.lineName}\n訂單：${o.id}　NT$${o.total.toLocaleString()}\n${why.join("\n")}\n\n確認沒問題請傳「${o.id} 已付款」` }] });
  return ok
    ? dgReply || `✅ 付款確認成功！謝謝您🙏\n訂單 ${o.id}　NT$${o.total.toLocaleString()}\n我們會盡快幫您安排出貨～${memMsg}`
    : `收到您的付款截圖了👌（訂單 ${o.id}）\n系統自動核對時有些地方對不上，已經請專人確認，確認後會馬上通知您～`;
}

// ---------- 收款統計 ----------
async function payStats(env) {
  const ids = JSON.parse((await env.SESSIONS.get("orders")) || "[]");
  const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10), month = today.slice(0, 7);
  const S = () => ({ n: 0, amt: 0 });
  const st = { today: { 轉帳: S(), "LINE Pay": S() }, month: { 轉帳: S(), "LINE Pay": S() }, wait: S(), check: S(), ship: S() };
  for (const id of ids) {
    const o = JSON.parse((await env.SESSIONS.get("o:" + id)) || "null");
    if (!o) continue;
    const m = (o.payInfo && o.payInfo.method) || o.form.pay || "轉帳";
    if (o.status === "已付款" || o.status === "已出貨") {
      const d = o.paidAt || o.at;
      if (d.startsWith(month)) { st.month[m].n++; st.month[m].amt += o.total; }
      if (d.startsWith(today)) { st.today[m].n++; st.today[m].amt += o.total; }
      if (o.status === "已付款") { st.ship.n++; st.ship.amt += o.total; }
    } else if (o.status === "待付款" || o.status === "已回報匯款") { st.wait.n++; st.wait.amt += o.total; }
    else if (o.status === "待確認") { st.check.n++; st.check.amt += o.total; }
  }
  const f = (x) => `${x.n} 筆　NT$${x.amt.toLocaleString()}`;
  const sum = (o) => ({ n: o["轉帳"].n + o["LINE Pay"].n, amt: o["轉帳"].amt + o["LINE Pay"].amt });
  return `📊 收款統計\n\n【今天 ${today.slice(5).replace("-", "/")}】\n轉帳：${f(st.today["轉帳"])}\nLINE Pay：${f(st.today["LINE Pay"])}\n合計：${f(sum(st.today))}\n\n【本月 ${month.slice(5)} 月】\n轉帳：${f(st.month["轉帳"])}\nLINE Pay：${f(st.month["LINE Pay"])}\n合計：${f(sum(st.month))}\n\n⏳ 等待付款：${f(st.wait)}\n⚠️ 截圖待人工確認：${f(st.check)}\n📦 已付款待出貨：${f(st.ship)}`;
}

// 老闆指令：訂單列表／單筆查詢／匯款資料
// ---------- 批次到貨（每批＝同一廠商湊滿 NT$20,000 叫的一次貨） ----------
export async function listBatches(env, n = 60) {
  const ids = JSON.parse((await env.SESSIONS.get("batches")) || "[]").slice(0, n);
  return readMany(env, ids.map((id) => "batch:" + id));
}
// 實際進價：叫貨後填實際付給廠商的日圓＋運費，報表的成本照實際比例調整（售價不受影響）
export async function costFactors(env, batches) {
  const F = new Map();
  for (const b of batches || (await listBatches(env, 200))) if (b.cost && b.cost.est > 0) { const f = b.cost.nt / b.cost.est; for (const id of b.orders) F.set(id + "|" + b.m, f); }
  return F;
}
// 這幾個系列報表的淨利要另外算（PRICE.real）；不影響售價和湊單進度
const COST_RULE = { re: /三麗鷗|Sanrio|Hello Kitty|美樂蒂|酷洛米|大耳狗|布丁狗|帕恰狗|人魚漢頓|雙子星|山姆企鵝|大眼蛙|酷企鵝|可樂鈴|巧克力貓|優莎娜|栗子兔/, skip: /^(景品|日本現貨|萬代|RE-MENT|GPS)/ };
let RAWK_SRC = null, RAWK_MAP = null;
function RAWK(items) { if (RAWK_SRC !== items) { RAWK_SRC = items; RAWK_MAP = new Map(items.map((x) => [keyOf(x), x])); } return RAWK_MAP; }
export const lineCostReal = (o, l, F) => {
  const c = lineCost(o, l); if (l.mem) return c;
  const f = F && F.get(o.id + "|" + (l.m || mfrOf(l.b))); if (f) return c * f;
  if (l.rc != null) return l.rc;
  if (l.cost != null && COST_RULE.re.test((l.b || "") + (l.n || "")) && !COST_RULE.skip.test(l.b || "")) return c * PRICE.real;
  return c;
};
async function setBatchCost(env, key, rest) {
  const bs = await listBatches(env, 200);
  const b = bs.find((x) => x.id.toUpperCase() === key.toUpperCase()) || bs.find((x) => x.m === key);
  if (!b) return `找不到批次「${key}」。傳「批次」看編號，或用廠商名，例如：進價 K-company ¥93291 運費1100`;
  const jm = rest.match(/[¥￥]?\s*([\d,]+)\s*(?:円|日圓|日幣)?/), rm = rest.match(/匯率\s*([\d.]+)/), sm = rest.match(/運費\s*\$?\s*([\d,]+)/), fm = rest.match(/(?:手續費|其他)\s*\$?\s*([\d,]+)/);
  const clean = rest.replace(/匯率\s*[\d.]+|運費\s*\$?\s*[\d,]+|(?:手續費|其他)\s*\$?\s*[\d,]+/g, "");
  const jm2 = clean.match(/[¥￥]?\s*([\d,]+)/);
  if (!jm2) return `請輸入實際付給廠商的日圓，例如：進價 ${b.id} ¥93291 運費1100（匯率不填就用今天的牌告）`;
  const jpy = Number(jm2[1].replace(/,/g, ""));
  let rate = rm ? Number(rm[1]) : null;
  if (!rate) { const r = JSON.parse((await env.SESSIONS.get("rates")) || "null"); rate = (r && r.JPY) || 0.21; }
  const ship = sm ? Number(sm[1].replace(/,/g, "")) : 0, fee = fm ? Number(fm[1].replace(/,/g, "")) : 0;
  let est = 0;
  for (const id of b.orders) { const o = JSON.parse((await env.SESSIONS.get("o:" + id)) || "null"); if (!o || o.status === "已取消") continue; for (const l of o.lines) if (!l.mem && (l.m || mfrOf(l.b)) === b.m) est += lineCost(o, l) * l.q; }
  const nt = Math.round(jpy * rate + ship + fee);
  b.cost = { jpy, rate, ship, fee, nt, est: Math.round(est), at: nowMin() };
  await env.SESSIONS.put("batch:" + b.id, JSON.stringify(b));
  const d = Math.round(est) - nt;
  return `好👌 ${b.id}（${b.m}）實際進價已記錄\n日圓 ¥${jpy.toLocaleString()} × ${rate}${ship ? ` ＋運費 $${ship.toLocaleString()}` : ""}${fee ? ` ＋其他 $${fee.toLocaleString()}` : ""}\n＝實際成本 NT$${nt.toLocaleString()}（原本估 NT$${Math.round(est).toLocaleString()}，${d >= 0 ? "省了" : "多花"} NT$${Math.abs(d).toLocaleString()}）\n銷售報表的淨利會照實際成本計算，商城售價不變`;
}
// 訂單裡已到貨、還沒寄的廠商；還沒到貨的廠商
export function arrivalState(o) {
  const ms = orderMfrs(o).filter((m) => !(o.sh && o.sh[m]));
  const arrived = ms.filter((m) => o.arr && o.arr[m]), waiting = ms.filter((m) => !(o.arr && o.arr[m]));
  const choice = o.early || "";
  const ready = arrived.length && (!waiting.length || choice === "先寄");
  return { arrived, waiting, ready: !!ready, choice };
}
async function batchArrived(env, deps, key) {
  const bs = await listBatches(env, 300);
  let b = bs.find((x) => x.id.toUpperCase() === key.toUpperCase()) || bs.find((x) => x.m === key && x.status === "已叫貨");
  if (!b) return `找不到批次「${key}」。傳「批次」可以看所有批次`;
  if (b.status === "已到貨") return `批次 ${b.id}（${b.m}）已經標記到貨過了`;
  const now = nowMin(); b.status = "已到貨"; b.arrAt = now;
  await env.SESSIONS.put("batch:" + b.id, JSON.stringify(b));
  let ready = 0, asked = 0; const quiet = [];
  for (const id of b.orders) {
    const o = JSON.parse((await env.SESSIONS.get("o:" + id)) || "null");
    if (!o || o.status === "已取消" || (o.sh && o.sh[b.m])) continue;
    o.arr = o.arr || {}; o.arr[b.m] = { at: now, bid: b.id };
    const st = arrivalState(o);
    if (st.waiting.length && !o.early) {
      o.early = ""; o.earlyAsk = now;
      const its = o.lines.filter((l) => !l.mem && st.arrived.includes(l.m || mfrOf(l.b)));
      const r = !isLine(o.uid) ? { ok: await pushTo(deps, env, o.uid, `您的訂單 ${id} 有商品到貨了\n${its.slice(0, 10).map((l) => `・${scrub(l.n)} ×${l.q}`).join("\n")}${its.length > 10 ? `\n…共 ${its.length} 款` : ""}\n要先寄，還是等到齊一起寄？打開訂單就可以選`) }
        : await deps.lineApi?.(env, "/v2/bot/message/push", { to: o.uid, messages: [{ type: "text", text: `📦 您的訂單 ${id} 有商品到貨囉！\n已到貨（${st.arrived.join("、")}）：\n${its.slice(0, 10).map((l) => `・${scrub(l.n)} ×${l.q}`).join("\n")}${its.length > 10 ? `\n…共 ${its.length} 款` : ""}\n\n還在等：${st.waiting.join("、")}\n\n要先寄已到貨的商品嗎？\n・先寄：這次出貨運費 NT$${SHIP_DOM}（會員可用運費券折抵），國際運費另計\n・等齊再寄：先幫您留著，其他商品到了再一起寄，只算一次運費`, quickReply: { items: [{ type: "action", action: { type: "message", label: "🚚 先寄", text: `先寄 ${id}` } }, { type: "action", action: { type: "message", label: "⏳ 等齊再寄", text: `等齊再寄 ${id}` } }] } }] }).catch(() => null);
      if (r && r.ok) asked++; else quiet.push(`${o.lineName || "客人"} ${id}`);
    } else ready++;
    await saveOrder(env, o);
  }
  return `好👌 批次 ${b.id}（${b.m}）已標記到貨\n・可以直接出貨：${ready} 筆\n・還有其他廠商沒到、已 LINE 問客人要不要先寄：${asked} 筆${quiet.length ? `\n・LINE 沒有傳到，要自己問：${quiet.join("、")}` : ""}\n\n後台「叫貨」→「待出貨」會列出要寄的訂單`;
}
export async function earlyShipReply(env, uid, text, deps = {}) {
  const m0 = String(text || "").match(/^(先寄|等齊再寄)\s+(Z[OW]\w{10})$/i);
  if (!m0) return null;
  const id = m0[2].toUpperCase(), o = JSON.parse((await env.SESSIONS.get("o:" + id)) || "null");
  if (!o || o.uid !== uid) return "找不到這張訂單，可以傳「我的訂單」查看～";
  const st = arrivalState(o);
  if (!st.arrived.length) return `訂單 ${id} 目前沒有已到貨、還沒寄的商品喔`;
  o.early = m0[1] === "先寄" ? "先寄" : "等齊"; o.earlyAt = nowMin();
  await saveOrder(env, o);
  const owner = await env.SESSIONS.get("owner");
  if (owner) await pushTo(deps, env, owner, `${o.early === "先寄" ? "🚚" : "⏳"} ${o.lineName || "客人"}（${id}）：${o.early === "先寄" ? "已到貨的商品要先寄（" + st.arrived.join("、") + "）" : "等其他商品到齊再一起寄"}`);
  return o.early === "先寄" ? `好的👌 訂單 ${id} 已到貨的商品（${st.arrived.join("、")}）會先寄出\n這次運費國內 NT$${SHIP_DOM}（會員會先用運費券折抵），出貨時會再通知您～` : `好的👌 先幫您留著，等 ${st.waiting.join("、")} 到貨後一起寄，只算一次運費～`;
}
// 依廠商出貨：國內運費每次 NT$38、國際運費出貨時問老闆金額；會員先用運費券
const nowMin = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
/** 客人自己取消還沒付款的訂單（在 app 按取消、刪除帳號）：做的事跟老闆在後台按取消一樣。湊單進度、通知老闆由叫的人做 */
export async function guestCancel(env, o) {
  const dg = o.plat === "daigou";
  if (o.status !== "已取消") { o.statusBefore = o.status; o.status = "已取消"; o.cancelBy = "客人"; o.cancelAt = nowMin(); }
  if (!dg) {
    await revertMem(env, o);
    if (o.coupon) { const cps = await getCoupons(env, o.uid), c = cps.find((x) => x.id === o.coupon.id && x.used === o.id); if (c) { c.used = ""; await saveCoupons(env, o.uid, cps); } }
  }
  await env.SESSIONS.put("o:" + o.id, JSON.stringify(o), { expirationTtl: (dg ? 400 : 180) * 86400 });
}
async function pushTo(deps, env, to, text) { if (!deps.lineApi) return false; const r = await deps.lineApi(env, "/v2/bot/message/push", { to, messages: [{ type: "text", text }] }).catch(() => null); return !!(r && r.ok); }
async function shipPart(env, deps, id, rest) {
  const o = JSON.parse((await env.SESSIONS.get("o:" + id)) || "null");
  if (!o) return `找不到訂單 ${id}`;
  if (!["已付款", "已出貨"].includes(o.status)) return `訂單 ${id} 目前是「${o.status}」，付款後才能出貨`;
  const ms = orderMfrs(o), todo = ms.filter((x) => !(o.sh && o.sh[x]));
  if (!ms.length) { if (o.status === "已出貨") return `訂單 ${id} 已經是完成狀態了`; o.status = "已出貨"; o.doneAt = nowMin(); await saveOrder(env, o); return `好👌 ${id} 是會員費訂單（沒有實體商品），已標記完成`; }
  let group, tail;
  if (/^全部(\s|$)/.test(rest)) { group = todo; tail = rest.slice(2); }
  else if (/^已到貨(\s|$)/.test(rest)) { group = arrivalState(o).arrived; tail = rest.slice(3); }
  else { const m = ms.slice().sort((a, b) => b.length - a.length).find((x) => { const t = x.trim(); return rest === t || rest.startsWith(t + " ") || rest.startsWith(t + "/"); }); if (!m) return `訂單 ${id} 裡沒有這家廠商。這張訂單的廠商：${ms.join("、")}\n格式：${id} 分批出貨 廠商名 物流單號 國際運費金額\n（整張一起寄：${id} 分批出貨 全部 物流單號 國際運費金額）`; group = [m]; tail = rest.slice(m.trim().length); }
  if (!group.length) return `訂單 ${id} 的商品都已經出貨了`;
  if (group.some((x) => o.sh && o.sh[x])) return `訂單 ${id} 的 ${group.join("、")} 已經標記出貨過了`;
  let track = tail.replace(/^[\s/]+/, "").trim(), intlAmt = null;
  const am = track.match(/(?:國際(?:運費)?\s*\$?\s*|\$\s*)(\d+)/), kgm = track.match(/(\d+(?:\.\d+)?)\s*(?:kg|公斤)/i);
  if (am) { intlAmt = Number(am[1]); track = track.replace(am[0], "").trim(); }
  else if (kgm) { intlAmt = intlFee(kgm[1]); track = track.replace(kgm[0], "").trim(); }
  track = track.slice(0, 60);
  const domCp = await useShipCoupon(env, o.uid, "dom"), intlCp = await useShipCoupon(env, o.uid, "intl");
  const fee = { dom: domCp ? 0 : SHIP_DOM, domCp, intlCp, intl: intlCp ? 0 : intlAmt };
  const due = fee.dom + (fee.intl || 0), now = nowMin();
  o.shipDue = (o.shipDue || 0) + due;
  o.sh = o.sh || {};
  const key = group.join("＋");
  for (const x of group) o.sh[x] = { at: now, track, fee: x === group[0] ? fee : { same: group[0] }, batch: key };
  const left = ms.filter((x) => !o.sh[x]);
  o.early = "";
  if (!left.length) { o.statusBefore = o.status; o.status = "已出貨"; if (track) o.track = track; }
  await env.SESSIONS.put("o:" + id, JSON.stringify(o), { expirationTtl: 180 * 86400 });
  const sc = await shipCoupons(env, o.uid);
  const items = o.lines.filter((l) => !l.mem && group.includes(l.m || mfrOf(l.b)));
  const pend = fee.intl === null;
  const msg = `🚚 您的訂單 ${id} ${left.length ? "有商品先出貨囉！" : ms.length > group.length ? "最後一批商品出貨囉！" : "出貨囉！"}\n${ms.length > 1 && isLine(o.uid) ? "廠商：" + group.join("、") + "\n" : ""}${items.slice(0, 15).map((l) => `・${scrub(l.n)} ×${l.q}`).join("\n")}${items.length > 15 ? `\n…共 ${items.length} 款` : ""}${track ? `\n\n📮 7-11 賣貨便寄件代碼：${track}\n🏪 取貨門市：${o.form.addr}\n到店後會收到簡訊，請帶證件 7 天內取貨` : ""}\n\n本次運費\n・國內：${domCp ? "已用國內運費券折抵 ✅" : "NT$" + SHIP_DOM}\n・國際：${intlCp ? "已用國際運費券折抵 ✅" : pend ? "依物流公司報價，確定後另外通知您" : "NT$" + fee.intl.toLocaleString()}${due ? `\n本次運費${pend ? "（目前）" : ""}合計 NT$${due.toLocaleString()}，客服會跟您確認付款～` : ""}\n${shipCouponLine(sc)}${left.length ? `\n\n其他廠商的商品${isLine(o.uid) ? `（${left.join("、")}）` : ""}到貨後會再寄出，可以傳「我的訂單」查看進度～` : ""}`;
  const sent = await pushTo(deps, env, o.uid, msg);
  return `好👌 ${id}「${group.join("、")}」已標記出貨${track ? "（賣貨便寄件代碼 " + track + "）" : ""}\n運費：國內 ${domCp ? "用券" : "NT$" + SHIP_DOM}・國際 ${intlCp ? "用券" : pend ? "❓待填" : "NT$" + fee.intl}${due ? `，目前要跟客人收 NT$${due}` : ""}${left.length ? "\n還沒出貨：" + left.join("、") : "\n整張訂單都出貨了，狀態改成「已出貨」"}${sent ? "\n已通知客人" : ""}${pend ? `\n\n❓ 這次國際運費要收多少？請回覆：\n${id} 國際運費 金額\n例如：${id} 國際運費 440` : ""}`;
}
async function setIntlFee(env, deps, id, amt, mName) {
  const o = JSON.parse((await env.SESSIONS.get("o:" + id)) || "null");
  if (!o) return `找不到訂單 ${id}`;
  const ent = Object.entries(o.sh || {}).filter(([m, v]) => v.fee && !v.fee.same && (!mName || m === mName || (v.batch || "").includes(mName)));
  const tgt = ent.find(([, v]) => v.fee.intl === null) || (mName ? ent[0] : null);
  if (!tgt) return `訂單 ${id} 沒有待填國際運費的出貨紀錄${ent.length ? "（要改已填的金額請加廠商名：" + id + " 國際運費 金額 廠商名）" : ""}`;
  const f = tgt[1].fee, old = f.intl || 0;
  if (f.intlCp) return `訂單 ${id} 這次出貨已用國際運費券折抵，不用收國際運費`;
  f.intl = amt; o.shipDue = (o.shipDue || 0) - old + amt;
  await env.SESSIONS.put("o:" + id, JSON.stringify(o), { expirationTtl: 180 * 86400 });
  const sent = await pushTo(deps, env, o.uid, `📦 訂單 ${id}${isLine(o.uid) ? `（${tgt[1].batch || tgt[0]}）` : " "}的國際運費：NT$${amt.toLocaleString()}\n這次出貨運費合計 NT$${(f.dom + amt).toLocaleString()}（國內 ${f.domCp ? "用券" : "NT$" + f.dom}）\n客服會跟您確認付款，謝謝🙏`);
  return `好👌 ${id} 國際運費 NT$${amt}，這次出貨要跟客人收 NT$${f.dom + amt}${sent ? "\n已通知客人" : ""}`;
}
export async function shopOwnerCommand(env, text, deps = {}) {
  if (/^(叫貨|叫貨進度|湊單)$/.test(text)) { const P = await computePools(env, deps); const L = Object.entries(P.pools).sort((a, b) => b[1].nt - a[1].nt); return L.length ? "📦 製造商湊單進度（已付款、還沒叫貨，門檻 NT$" + P.need.toLocaleString() + "）\n\n" + L.map(([m, p]) => `${p.nt >= (p.need || P.need) ? "✅" : "⏳"} ${m}：NT$${p.nt.toLocaleString()}（${p.pct}%）・${p.orders.length} 筆訂單・${isSg(m) ? "跟北倉茂叫" : "跟原貨源叫"}${p.nt >= (p.need || P.need) ? "・可以叫貨" : ""}`).join("\n") + "\n\n叫完貨傳「叫貨 廠商名 完成」，例如：叫貨 森本產業 完成" : "目前沒有已付款、待叫貨的訂單"; }
  const pm = text.match(/^叫貨\s+(.+?)\s*(完成|已叫)$/);
  if (pm) {
    const now = nowMin(), orders = await allOrders(env, 500), nameOf = (l) => l.m || mfrOf(l.b); let n = 0, nt = 0;
    // 少量的名字是品名的前 24 個字，剛好切在空白上的，名字後面會多一個空白，指令送過來就不見了：用訂單上存的那個名字
    const typed = pm[1].trim(), m = orders.flatMap((o) => (o.lines || []).filter((l) => !l.mem).map(nameOf)).find((x) => String(x).trim() === typed) || typed;
    const want = deps.expect && deps.expect.pool, inIt = (o) => o.status === "已付款" && (o.lines || []).some((l) => !l.mem && nameOf(l) === m) && !(o.po && o.po[m]) && !(o.sh && o.sh[m]);
    if (want) { const cur = orders.filter((o) => inIt(o) && !(o.defer && o.defer[m])).map((o) => o.id); if (cur.length !== want.length || cur.some((x) => !want.includes(x))) throw stale("這一家的訂單剛剛變了，要叫的貨不一樣了。先看一下現在的清單，再決定。"); }
    const bid = "B" + now.slice(5, 10).replace("-", "") + "-" + Date.now().toString(36).slice(-3).toUpperCase(), ids = [];
    for (const o of orders.slice().sort((a, b) => String(a.paidAt || a.at).localeCompare(String(b.paidAt || b.at)))) {
      if (!inIt(o)) continue;
      if (o.defer && o.defer[m]) { delete o.defer[m]; if (o.ask) delete o.ask[m]; await saveOrder(env, o); continue; } // 順延的客人回到下一批
      o.po = o.po || {}; o.po[m] = { at: now, bid }; await saveOrder(env, o); n++; ids.push(o.id);
      for (const l of o.lines) if (!l.mem && (l.m || mfrOf(l.b)) === m) nt += lineCostNT(o, l);
    }
    if (n) { await env.SESSIONS.put("batch:" + bid, JSON.stringify({ id: bid, m, at: now, orders: ids, nt: Math.round(nt), status: "已叫貨" })); const bi = JSON.parse((await env.SESSIONS.get("batches")) || "[]"); bi.unshift(bid); await env.SESSIONS.put("batches", JSON.stringify(bi.slice(0, 300))); }
    await computePools(env, deps);
    return n ? `好👌 ${m} 已標記叫貨，批次 ${bid}，共 ${n} 筆訂單\n貨備好／到貨時按後台「這批到貨了」，或傳「到貨 ${bid}」` : `找不到「${m}」已付款、待叫貨的訂單（廠商名稱要跟「叫貨」清單上的一樣）`;
  }
  if (/^(購物車|客人購物車|誰加購物車)$/.test(text)) return await cartReport(env);
  const crm = text.match(/^購物車提醒\s*(全部|[UGA][0-9a-f]{32})$/);
  if (crm) {
    const miss = [], n = await runCartReminders(env, deps, { force: true, uid: crm[1] === "全部" ? "" : crm[1], miss }), no = miss.length ? `LINE 沒有傳到：${miss.join("、")}（這個月的則數用完了，或客人封鎖了）` : "";
    return n ? `好👌 已發購物車結帳提醒給 ${n} 位客人${no && "\n" + no}` : no || "目前沒有可以提醒的購物車";
  }
  if (/^購物車提醒\s*(開|關|開啟|關閉)$/.test(text)) { const off = /關/.test(text); await env.SESSIONS.put("cartremind", off ? "off" : "on"); return off ? "好👌 已關閉購物車提醒" : "好👌 已開啟購物車提醒：客人放了 6 小時沒結帳，會在 11:00～21:00 傳一則提醒（每次只提醒一次）"; }
  // 批次出貨：一行一張「ZO訂單編號 賣貨便寄件代碼 [國際N]」，已到貨的商品一起寄。
  // 整張都還沒寄過、也沒按過到貨的，當作一次全部寄。寄過一批的，另外幾家到貨了才寄：同一份清單再送一次，不會把還在路上的也標成寄出
  if (/^批次出貨/.test(text.trim())) {
    const rows = text.trim().replace(/^批次出貨[：:]?\s*/, "").split(/\n+/).map((x) => x.trim()).filter(Boolean).slice(0, 80);
    if (!rows.length) return "格式：\n批次出貨\nZO261030ABCD E63045678901\nZO261030EFGH E63045678902 國際220\n（一行一張訂單：訂單編號、7-11 賣貨便寄件代碼，要收國際運費就加「國際金額」）";
    const ok = [], bad = [];
    for (const r of rows) {
      const m = r.match(/^(Z[OW]\w{10})[\s,，、]+(.*)$/i);
      if (!m) { bad.push(r.slice(0, 30) + "：看不懂格式"); continue; }
      const id = m[1].toUpperCase(), o = await env.SESSIONS.get("o:" + id, "json");
      if (!o) { bad.push(id + "：找不到訂單"); continue; }
      const { arrived: arr, waiting } = arrivalState(o), sent = Object.values(o.sh || {}), code = (m[2].trim().split(/[\s,，、]+/)[0] || "").toUpperCase();
      if (code && sent.some((x) => String(x.track || "").toUpperCase().split(/[\s,，、]+/).includes(code))) { bad.push(`${id}：${code} 已經登記過了，沒有再登記一次`); continue; }
      if (sent.length && !arr.length && waiting.length) { bad.push(`${id}：前一批寄過了，${waiting.join("、")} 還沒到貨`); continue; }
      const res = await shipPart(env, deps, id, (arr.length ? "已到貨" : "全部") + " " + m[2].trim());
      (/^好👌/.test(res) ? ok : bad).push(/^好👌/.test(res) ? id + (/已通知客人/.test(res) ? " ✅已通知" : " ⚠️客人沒收到通知（可請他在 LINE 查訂單）") + (/待填/.test(res) ? "・國際運費待填" : "") : id + "：" + res.split("\n")[0].replace(/^好👌\s*/, ""));
    }
    return `🚚 批次出貨完成：${ok.length} 筆${bad.length ? `，${bad.length} 筆沒處理` : ""}\n${ok.map((x) => "・" + x).join("\n")}${bad.length ? "\n\n沒處理：\n" + bad.map((x) => "・" + x).join("\n") : ""}`;
  }
  const t = text.trim();
  const dm = t.match(/^(Z[OW]\w{10})\s*差額已處理$/i);
  if (dm) {
    const id = dm[1].toUpperCase(), o = await env.SESSIONS.get("o:" + id, "json");
    if (!o) return `找不到訂單 ${id}`;
    const d = payDiff(o).trim();
    if (!d) return `${id} 目前沒有差額要處理`;
    o.diffDone = o.total; o.diffLog = (o.diffLog || []).concat({ at: new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace("T", " "), note: d.replace(/^⚠️\s*/, "") });
    await saveOrder(env, o);
    return `好👌 ${id} 差額已標記處理（${d.replace(/^⚠️\s*/, "")}）`;
  }
  const cm = t.match(/^進價\s+(\S+)\s+([\s\S]+)$/);
  if (cm) return await setBatchCost(env, cm[1], cm[2]);
  const om2 = await ownerOrders(env, t, deps);
  if (om2) return om2;
  if (/^(收款統計|統計|營收|收款)$/.test(t)) return await payStats(env);
  const lpm = t.match(/^(?:LINE\s?Pay|linepay|LinePay)資料[\s:：]*([\s\S]*)$/i);
  if (lpm) {
    if (!lpm[1].trim()) { const cur = await env.SESSIONS.get("linepay"); return cur ? `目前的 LINE Pay 資料：\n${cur}` : "還沒設定 LINE Pay 資料喔\n請傳：\nLINE Pay資料\n收款人：○○○（要跟付款截圖上顯示的名字一樣）\nLINE ID 或收款連結：○○○"; }
    await env.SESSIONS.put("linepay", lpm[1].trim().slice(0, 500));
    return `好👌 LINE Pay 資料已更新，客人付款時會看到：\n${lpm[1].trim()}\n\n⚠️ 自動對帳會比對截圖上的「收款人名稱」，請確認上面有寫收款人名字`;
  }
  const bm = t.match(/^(?:匯款資料|轉帳資料)[\s:：]*([\s\S]*)$/);
  if (bm) {
    if (!bm[1].trim()) {
      const cur = await env.SESSIONS.get("bank");
      return cur ? `目前的匯款資料：\n${cur}\n\n要修改請傳「匯款資料」加上新內容` : "還沒設定匯款資料喔\n請傳：\n匯款資料\n銀行：○○銀行（代碼 ○○○）\n帳號：○○○○\n戶名：○○○";
    }
    await env.SESSIONS.put("bank", bm[1].trim().slice(0, 500));
    return `好👌 轉帳資料已更新。新訂單只收 LINE Pay，以前選轉帳、還沒付完的客人會看到：\n${bm[1].trim()}\n\n⚠️ 自動對帳會比對截圖上的「轉入帳號」，請確認上面有完整帳號`;
  }
  const an = t.match(/^公告[\s:：]*([\s\S]*)$/);
  if (an) {
    const list = JSON.parse((await env.SESSIONS.get("news")) || "[]");
    if (!an[1].trim()) return list.length ? "目前的公告：\n" + list.map((a, i) => `${i + 1}. ${a.d} ${a.t}`).join("\n") + "\n\n傳「刪除公告 1」可以刪掉第 1 則" : "目前沒有公告\n傳「公告 內容」就可以新增，客人點「商品動態」會看到";
    const d = new Date(Date.now() + 8 * 3600e3).toISOString().slice(5, 10).replace("-", "/");
    list.unshift({ d, t: an[1].trim().slice(0, 300) });
    await env.SESSIONS.put("news", JSON.stringify(list.slice(0, 10)));
    return `好👌 已新增公告，客人點「新品上線」就會看到：\n${d} ${an[1].trim()}`;
  }
  const dn = t.match(/^刪除公告\s*(\d+)$/);
  if (dn) {
    const list = JSON.parse((await env.SESSIONS.get("news")) || "[]");
    const i = Number(dn[1]) - 1;
    if (deps.expect && deps.expect.news != null && (!list[i] || list[i].t !== deps.expect.news)) throw stale("公告剛剛變了，先看一下現在有哪幾則。");
    if (!list[i]) return "找不到這則公告，傳「公告」可以看編號";
    const [x] = list.splice(i, 1); await env.SESSIONS.put("news", JSON.stringify(list));
    return `好👌 已刪除公告：${x.t}`;
  }
  if (/^(訂單|訂單列表|最新訂單)$/.test(t)) {
    const idx = JSON.parse((await env.SESSIONS.get("orders")) || "[]").slice(0, 10);
    if (!idx.length) return "目前還沒有線上訂單喔";
    const rows = [];
    for (const id of idx) {
      const o = JSON.parse((await env.SESSIONS.get("o:" + id)) || "null");
      if (o) rows.push(`${o.id}｜${o.lineName}｜NT$${o.total.toLocaleString()}｜${o.form.pay || "轉帳"}｜${o.status}${o.paid5 ? "（" + o.paid5 + "）" : ""}`);
    }
    return "最近 10 筆訂單：\n" + rows.join("\n") + "\n\n傳訂單編號可以看明細，傳「ZO… 已付款」「ZO… 已出貨 物流單號」可以改狀態並通知客人";
  }
  const prm = t.match(/^湊單提醒\s*(開|關|.+)?$/);
  if (prm) {
    const a = (prm[1] || "").trim();
    if (a === "開" || a === "關") { await env.SESSIONS.put("poolremind", a === "關" ? "off" : "on"); return `好👌 湊單邀請已${a === "關" ? "關閉" : "開啟"}`; }
    const r = await runPoolReminders(env, deps, { force: true, only: a || undefined, quiet: true });
    return r.sent ? `好👌 已發湊單邀請給全部買家，共 ${r.sent} 位\n廠商：${r.done.join("、")}` : `目前沒有可以發的對象${a ? "（廠商名稱要跟「叫貨」清單上的一樣，且還沒湊滿）" : ""}`;
  }
  const mg = t.match(/^合併\s+((?:Z[OW]\w{10}[\s,，、]*){2,})$/i);
  if (mg) return await mergeOrders(env, deps, [...new Set(mg[1].toUpperCase().match(/Z[OW]\w{10}/g))]);
  const am2 = t.match(/^(?:到貨|備好貨|已到貨)\s+(.+)$/);
  if (am2) return await batchArrived(env, deps, am2[1].trim());
  if (/^批次$/.test(t)) { const bs = await listBatches(env, 20); return bs.length ? "📦 最近批次（每批＝同廠商湊滿 NT$20,000 叫的一次貨）\n\n" + bs.map((b) => `${b.status === "已到貨" ? "✅" : "⏳"} ${b.id}｜${b.m}｜NT$${(b.nt || 0).toLocaleString()}｜${b.orders.length} 筆｜${b.status}`).join("\n") + "\n\n貨到了傳「到貨 批次編號」" : "目前還沒有批次"; }
  const sm = t.match(/^(Z[OW]\w{10})\s+分批出貨\s+([\s\S]+)$/i);
  if (sm) return await shipPart(env, deps, sm[1].toUpperCase(), sm[2].trim());
  const im = t.match(/^(Z[OW]\w{10})\s+國際運費\s+\$?\s*(\d+)\s*(.*)$/i);
  if (im) return await setIntlFee(env, deps, im[1].toUpperCase(), Number(im[2]), im[3].trim());
  const om = t.match(/^(Z[OW]\w{10})(?:\s*(已付款|已出貨|取消)(?:\s+(.+))?)?$/i);
  if (om) {
    const id = om[1].toUpperCase();
    const o = JSON.parse((await env.SESSIONS.get("o:" + id)) || "null");
    if (!o) return `找不到訂單 ${id}`;
    if (om[2] === "已出貨" && orderMfrs(o).some((x) => !(o.sh && o.sh[x]))) return await shipPart(env, deps, id, ("全部 " + (om[3] || "")).trim());
    if (om[2]) {
      o.statusBefore = o.status;
      o.status = om[2] === "取消" ? "已取消" : om[2];
      if (o.status === "已取消") { await revertMem(env, o); if (o.coupon) { const cps = await getCoupons(env, o.uid); const cc = cps.find((x) => x.id === o.coupon.id && x.used === o.id); if (cc) { cc.used = ""; await saveCoupons(env, o.uid, cps); } } }
      if (om[3]) o.track = om[3].trim().slice(0, 60);
      if (o.status === "已付款") {
        if (o.statusBefore !== "已付款" || !o.paidAt) o.paidAt = nowMin(); // 同一張按兩次，付款時間留第一次的：先付款的先寄，不能因為再按一次就排到後面
        o.payInfo = Object.assign({ method: o.form.pay || "轉帳", amount: o.total }, o.payInfo || {});
        await payMem(env, o);
        o._pm = await grantPack(env, o);
      }
      await env.SESSIONS.put("o:" + id, JSON.stringify(o), { expirationTtl: 180 * 86400 });
      try { await computePools(env, deps); } catch (e) {}
      const pmTxt = o._pm || ""; delete o._pm; if (pmTxt) await env.SESSIONS.put("o:" + id, JSON.stringify(o), { expirationTtl: 180 * 86400 });
      const msg = { 已付款: `💰 已收到您的款項囉 謝謝🙏\n訂單 ${id} 我們會盡快安排出貨～${pmTxt}`,
        已出貨: `🚚 您的訂單 ${id} 已出貨囉！${o.track ? "\n物流單號：" + o.track : ""}\n收到貨有任何問題都可以跟我們說～`,
        已取消: `您的訂單 ${id} 已取消，有問題可以直接跟我們說喔～` }[o.status];
      const sent = msg ? await pushTo(deps, env, o.uid, msg) : false;
      return `好👌 ${id} 已改成「${o.status}」${o.track ? "（物流單號 " + o.track + "）" : ""}${sent ? "\n已通知客人" : "\nLINE 沒有傳到客人，請自己跟他說"}`;
    }
    return `客人：${o.lineName}（${o.at}）\n狀態：${o.status}${o.paid5 ? "　後五碼 " + o.paid5 : ""}\n${orderText(o)}\n\n收件人：${o.form.name}　${o.form.phone}\n寄送：${o.form.ship}　${o.form.addr}${o.form.note ? "\n備註：" + o.form.note : ""}`;
  }
  return null;
}

// ---------- 網頁 ----------
const PAGE = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Chiron+Sung+HK:wght@500;700&family=M+PLUS+Rounded+1c:wght@700;800&display=swap">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>ZOARÉ 批發商城</title>
<style>
:root{--bg:#eceef0;--card:#fff;--ink:#161616;--sub:#6b6f75;--line:#dcdfe3;--red:#9e1b1b;--silver:#c9ccd0}
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
[hidden]{display:none!important}
body{font-family:-apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;background:var(--bg);color:var(--ink);padding-bottom:90px}
header{position:sticky;top:0;z-index:5;background:#161616;color:#fff;padding:12px 16px 10px}
.brand{display:flex;align-items:center;justify-content:space-between}
.logo{font-family:Georgia,"Times New Roman",serif;letter-spacing:5px;font-size:22px;color:#d5d8dc}
.who{font-size:12px;color:#b8bbc0;text-align:right;line-height:1.4}.who b{color:#fff}
.tier{display:inline-block;background:#3a3c40;color:#fff;border-radius:10px;padding:1px 8px;font-size:11px;margin-left:4px}.tier.vip{background:var(--red)}
.search{margin-top:10px;display:flex;gap:8px}
.search input{flex:1;border:0;border-radius:10px;padding:10px 12px;font-size:16px;background:#2a2c30;color:#fff}
.search input::placeholder{color:#8d9096}
.chips{display:flex;gap:6px;overflow-x:auto;padding:10px 16px;background:#fff;border-bottom:1px solid var(--line);scrollbar-width:none}
.chips::-webkit-scrollbar{display:none}
.chip{flex:none;border:1px solid var(--line);background:#fff;border-radius:16px;padding:6px 12px;font-size:13px;color:#333}
.chip.on{background:var(--ink);color:#fff;border-color:var(--ink)}
.chip.news{background:var(--red);color:#fff;border-color:var(--red)}
.nsec{margin-top:14px}.nsec h3{font-size:15px;margin-bottom:6px}
.ann{background:#fff;border-radius:12px;padding:10px 12px;margin-top:6px;font-size:13.5px;line-height:1.6}.ann small{color:var(--sub);margin-right:6px}
.ng{background:#fff;border-radius:12px;padding:10px 12px;margin-top:8px}
.ng .t{display:flex;justify-content:space-between;align-items:center;font-size:14px;font-weight:700}.ng .t small{font-weight:400;color:var(--sub);font-size:12px}
.ng .th{display:flex;gap:6px;overflow-x:auto;margin-top:8px;scrollbar-width:none}.ng .th img{width:64px;height:64px;object-fit:contain;background:#f6f6f7;border-radius:8px;flex:none}
.ng button{margin-top:8px;border:0;background:var(--ink);color:#fff;border-radius:10px;padding:8px 12px;font-size:13px;width:100%}
.cd{color:var(--red);font-weight:700}
.info{font-size:12px;color:var(--sub);padding:10px 16px 0}
.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;padding:10px 12px}
@media(min-width:640px){.grid{grid-template-columns:repeat(3,1fr)}}@media(min-width:960px){.grid{grid-template-columns:repeat(4,1fr)}}
.card{background:var(--card);border-radius:14px;overflow:hidden;display:flex;flex-direction:column}
.ph{aspect-ratio:1;background:#f6f6f7;display:flex;align-items:center;justify-content:center;position:relative}.pz{position:absolute;left:6px;top:6px;z-index:2;font-size:11px;font-weight:800;padding:3px 8px;border-radius:999px;color:#fff;box-shadow:0 2px 6px rgba(0,0,0,.15);pointer-events:none}.pz.pre{background:#7b5cd6}.pz.now{background:#1f9d63}.pz.clr{background:#e0362c!important;color:#fff!important}.clrt{background:#fde8e6!important;color:#c62828!important;font-weight:800}.chip.clrc{background:#e0362c!important;color:#fff!important;border-color:#e0362c!important;font-weight:800}.clrb{display:block;margin:10px 12px;padding:12px 14px;border-radius:16px;background:linear-gradient(135deg,#e0362c,#ff7a45);color:#fff;cursor:pointer;box-shadow:0 6px 16px rgba(224,54,44,.25)}.clrb b{display:block;font-size:16px}.clrb span{display:block;font-size:13px;margin-top:3px}.clrb small{display:block;font-size:12px;margin-top:4px;opacity:.9;font-weight:700}.pzd{display:inline-block;font-size:12px;font-weight:800;padding:2px 9px;border-radius:999px;color:#fff;margin:4px 0}
.ph img{width:100%;height:100%;object-fit:contain}
.bd{padding:8px 10px 10px;display:flex;flex-direction:column;gap:3px;flex:1}
.bn{font-size:11px;color:var(--sub)}
.nm{font-size:13px;font-weight:600;line-height:1.35;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.tag{font-size:11px;color:var(--red)}
.pr{margin-top:auto;display:flex;align-items:baseline;gap:6px;padding-top:4px}
.pr b{font-size:17px}.pr s{font-size:12px;color:#999}
.qty{display:flex;align-items:center;justify-content:space-between;margin-top:6px;border:1px solid var(--line);border-radius:10px;overflow:hidden}
.qty button{width:38px;height:34px;border:0;background:#f2f3f4;font-size:18px;color:var(--ink)}
.qty input{width:100%;text-align:center;border:0;font-size:15px;height:34px;background:#fff;color:var(--ink)}
.dsep{grid-column:1/-1;font-weight:800;font-size:14px;padding:6px 2px 0;color:var(--ink)}.vsub{font-size:12px;color:#6b6f75;margin:-2px 0 4px}.vg{background:#fff;border-radius:12px;padding:10px;margin-top:8px}.vh{display:flex;gap:10px;align-items:center}.vrow img,.vh img{width:72px!important;height:72px!important;}.vh img{width:56px;height:56px;object-fit:contain;background:#f6f6f7;border-radius:8px}.vrow .t small{color:#6b6f75}.add.sel{background:#9e1b1b}.cp{display:flex;gap:12px;align-items:center;background:#fff;border-radius:14px;padding:12px;margin-top:8px;border:2px dashed #ff8fb0}.cp.off{opacity:.55;border-color:#ccc}.cpa{font-weight:900;font-size:22px;color:#e0507d;min-width:96px;text-align:center}.cpt small{color:#6b6f75}.camp{background:#fff0f5;border-radius:12px;padding:10px 12px;margin-top:10px;font-size:13px;line-height:1.6;color:#5a3442}.camp small{color:#8a6070}.cpb{background:#fff;border-radius:12px;padding:10px 12px;margin-top:10px;font-size:14px}.cpo{display:block;margin-top:6px}.cpo small{color:#6b6f75}.cpo.dis{color:#aaa}.opts{margin-top:6px}.oh{font-size:11px;color:#9e1b1b;font-weight:700;margin-bottom:2px}.op{display:grid;grid-template-columns:1fr auto;gap:0 6px;align-items:center;border:1px solid var(--line);border-radius:10px;padding:6px 7px;margin-top:6px}.op .ol b{display:block;font-size:12px}.op .ol small{display:block;font-size:10px;color:#6b6f75}.op .opr{font-weight:800;font-size:15px}.op .qty,.op .add{grid-column:1/3}
.add{margin-top:6px;border:0;border-radius:10px;background:var(--ink);color:#fff;height:36px;font-size:14px}
.more{display:block;margin:6px auto 20px;border:1px solid var(--line);background:#fff;border-radius:20px;padding:10px 24px;font-size:14px}
.bar{position:fixed;left:0;right:0;bottom:0;z-index:6;background:#161616;color:#fff;display:flex;align-items:center;gap:12px;padding:12px 16px calc(12px + env(safe-area-inset-bottom))}
.bar .sum{flex:1;font-size:13px;color:#cfd2d6}.bar .sum b{font-size:18px;color:#fff}
.bar button{border:0;border-radius:12px;background:#fff;color:var(--ink);font-weight:700;padding:11px 16px;font-size:15px}
.bar .ghost{background:#2a2c30;color:#fff;font-weight:500;padding:11px 12px;font-size:13px}
.ord{background:#fff;border-radius:12px;padding:12px;margin-top:10px;font-size:13.5px;line-height:1.6}
.ord .hd{display:flex;justify-content:space-between;align-items:center;font-weight:700}
.st{border-radius:10px;padding:1px 9px;font-size:12px;background:#eceef0;font-weight:600}
.st.s1{background:#fff1d6;color:#8a5a00}.st.s2{background:#e3effc;color:#1d4f8f}.st.s3{background:#e2f4e6;color:#1f6b33}.st.s4{background:#eee;color:#888}
.ord details{margin-top:6px}.ord summary{color:var(--sub);font-size:12.5px}
.ord ul{list-style:none;margin-top:6px;border-top:1px dashed var(--line);padding-top:6px}.ord li{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px;padding:3px 0}.oim{width:46px;height:46px;object-fit:cover;border-radius:8px;flex:none;background:#f2f2f2}
.panel.vmode{padding:0;background:#fff}.vtop{position:sticky;top:0;z-index:3;height:0;display:flex;justify-content:flex-end}.vx{margin:10px 12px 0 0;border:0;background:rgba(255,255,255,.92);border-radius:50%;width:38px;height:38px;font-size:24px;line-height:1;box-shadow:0 2px 8px rgba(0,0,0,.18)}
.vhero{position:relative;background:linear-gradient(180deg,#f7f7f8,#efeff1);height:min(46vh,380px);display:flex;align-items:center;justify-content:center;border-radius:18px 18px 0 0}.vhero img{max-width:88%;max-height:90%;object-fit:contain}.vz{position:absolute;right:12px;bottom:12px;background:rgba(22,22,22,.72);color:#fff;font-size:12px;border-radius:999px;padding:5px 11px;pointer-events:none}
.vinfo{padding:14px 16px 2px}.vb{font-size:12px;color:var(--sub)}.vtt{font-size:19px;font-weight:800;margin:3px 0 4px;line-height:1.3}.vpr{font-size:22px;font-weight:800;color:var(--red)}
.vsec{padding:12px 16px 0}.vh2{font-weight:800;font-size:15px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:baseline}.vh2 span{color:var(--sub);font-weight:400;font-size:12px}
.vgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.vt{border:1.5px solid var(--line);border-radius:12px;padding:5px 5px 6px;text-align:center;background:#fff;cursor:pointer}.vt.on{border-color:var(--ink);box-shadow:0 0 0 1.5px var(--ink) inset}
.vti{position:relative;aspect-ratio:1/1;background:#f6f6f7;border-radius:8px;display:flex;align-items:center;justify-content:center;overflow:hidden}.vti img{max-width:100%;max-height:100%;object-fit:contain}.vti b{position:absolute;top:3px;right:3px;background:var(--red);color:#fff;font-size:11px;border-radius:999px;padding:1px 7px}.vti i{position:absolute;left:3px;top:3px;font-style:normal;background:#1f6b33;color:#fff;font-size:10px;border-radius:6px;padding:1px 5px}
.vtn{font-size:12px;font-weight:700;margin-top:5px;line-height:1.25;height:2.5em;overflow:hidden}.vtp{font-size:12px;color:var(--sub)}
.vdet{margin:16px 16px 0;background:var(--bg);border-radius:16px;padding:14px}.vdn{font-weight:800;font-size:17px}.vdm{font-size:12px;color:var(--sub);margin:3px 0 2px}.vdet .op{background:#fff;border:0}
.vbar{position:sticky;bottom:0;z-index:3;background:#fff;border-top:1px solid var(--line);padding:10px 16px calc(10px + env(safe-area-inset-bottom));display:flex;align-items:center;gap:12px;margin-top:16px}.vbar #vsum{flex:1;font-size:14px;line-height:1.3}.vbar #vsum small{color:var(--sub)}.vbar .go{margin:0;padding:0 28px}
@media(min-width:640px){.vgrid{grid-template-columns:repeat(6,minmax(0,1fr))}}
.mg{font-size:10.5px;color:#9e1b1b;margin:0 0 2px}.vinfo .mg{font-size:12px}.ms{display:none}.card .ml{display:none}.card .ms{display:inline}.mg2{margin:8px 0 2px;padding:9px 11px;border-radius:10px;background:#f7f3ea;border:1px solid #e6dcc4;font-size:12.5px;line-height:1.6;color:#4a4a4a}.mg2 b{color:#161616}.mf{display:flex;align-items:center;gap:5px;font-size:11px;color:#6b6f75;margin:2px 0 1px;cursor:pointer}.mf b{color:#161616}.pb{flex:1;height:5px;background:#e6e7ea;border-radius:9px;overflow:hidden;min-width:28px}.pb i{display:block;height:100%;background:linear-gradient(90deg,#c9a45c,#9e1b1b)}.pp{font-size:10px}.mst{font-size:12.5px;background:#f6f6f7;border-radius:10px;padding:6px 10px;margin-top:6px;line-height:1.6}
.toast{position:fixed;left:50%;bottom:110px;transform:translateX(-50%);background:rgba(22,22,22,.92);color:#fff;font-size:14px;border-radius:12px;padding:10px 16px;z-index:60;opacity:0;pointer-events:none;transition:opacity .2s;max-width:86vw;text-align:center}.toast.on{opacity:1}
img{-webkit-touch-callout:none;-webkit-user-drag:none;user-select:none}.lb{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.9);display:none;flex-direction:column;align-items:center;justify-content:center;padding:16px;color:#fff}.lb.on{display:flex}.lb img{max-width:100%;max-height:68vh;object-fit:contain;background:#fff;border-radius:12px}.lbt{margin-top:10px;font-size:15px;font-weight:700;text-align:center}.lbb{display:flex;gap:10px;margin-top:12px;align-items:center}.lbb button{border:0;border-radius:12px;height:44px;min-width:44px;font-size:22px;background:#333;color:#fff}.lbb .lbs{background:#fff;color:#161616;font-size:16px;font-weight:700;padding:0 20px}.lb small{margin-top:10px;color:#bbb;font-size:12px}.lbc{position:absolute;top:12px;right:14px;border:0;background:none;color:#fff;font-size:34px}.zm{cursor:zoom-in}
.sheet{position:fixed;inset:0;z-index:10;background:rgba(0,0,0,.45);display:none}
.sheet.on{display:block}
.panel{position:absolute;left:0;right:0;bottom:0;max-height:92vh;overflow:auto;background:var(--bg);border-radius:18px 18px 0 0;padding:16px 16px calc(24px + env(safe-area-inset-bottom))}
.panel h2{font-size:18px;display:flex;justify-content:space-between;align-items:center}
.x{border:0;background:none;font-size:26px;color:var(--sub)}
.row{display:flex;gap:10px;background:#fff;border-radius:12px;padding:10px;margin-top:8px;align-items:center}
.row img{width:56px;height:56px;object-fit:contain;background:#f6f6f7;border-radius:8px;flex:none}
.row .t{flex:1;font-size:13px;line-height:1.35}.row .t small{color:var(--sub)}
.row .qty{width:116px;margin:0;flex:none}
.warn{background:#fff4f2;border:1px solid #f1c9c3;color:#8c2a1f;border-radius:12px;padding:10px 12px;margin-top:10px;font-size:12.5px;line-height:1.6}
.tot{background:#fff;border-radius:12px;padding:12px;margin-top:10px;font-size:14px;line-height:1.8}
.tot b{font-size:20px}
form{margin-top:12px;display:grid;gap:8px}
label{font-size:12.5px;color:var(--sub)}
input.f,select.f,textarea.f{width:100%;border:1px solid var(--line);border-radius:10px;padding:10px;font-size:16px;background:#fff;color:var(--ink);font-family:inherit}
.pays{display:flex;gap:8px}.pay{flex:1}.pay input{display:none}.pay span{display:block;text-align:center;border:1.5px solid var(--line);border-radius:10px;padding:11px;background:#fff;font-size:15px;color:var(--ink)}
.pay input:checked+span{border-color:var(--ink);background:var(--ink);color:#fff}
.go{border:0;border-radius:12px;background:var(--ink);color:#fff;font-weight:700;height:48px;font-size:16px;margin-top:6px}
.go:disabled{opacity:.5}
.lpbtn{display:block;margin:10px 0;background:#06c755;color:#fff;text-decoration:none;font-weight:700;border-radius:12px;padding:12px;text-align:center;font-size:16px}
.lpqr{display:block;width:180px;margin:6px auto;border-radius:8px}
.done pre:empty{display:none}
.done{text-align:center;padding:10px 4px}.done h3{font-size:20px;margin:8px 0}.done pre{white-space:pre-wrap;text-align:left;background:#fff;border-radius:12px;padding:12px;font-family:inherit;font-size:14px;line-height:1.7;margin-top:10px}
.err{padding:40px 20px;text-align:center;color:var(--sub);line-height:1.8}
.empty{padding:30px;text-align:center;color:var(--sub);grid-column:1/-1}

/* ===== 主題（IP 粉彩）：換賣場只要改這一段變數 ===== */
:root{--bg:#FFF9F4;--card:#fff;--ink:#3A3336;--sub:#8d8386;--line:#F1E7E1;--red:#FF7F6B;--acc:#FF7F6B;--acc2:#FF6A54;--accbg:#FFF5F1;--accsoft:#FFE9E2;--hd:linear-gradient(120deg,#FFD9CC,#FFE9B8 55%,#D9EEFF);--p1:#FFF1EC;--p2:#FFF6DA;--p3:#EAF6F1;--p4:#F0ECFB;--p5:#E8F3FF}
header{background:var(--hd);color:var(--ink);padding:12px 14px 8px}
.search{margin-top:0;align-items:center}.search input{background:#fff;color:var(--ink);border-radius:999px;padding:10px 16px;font-size:15px}.search input::placeholder{color:#A69C9F}
.hcart{flex:none;position:relative;width:40px;height:40px;border-radius:50%;border:0;background:#fff;font-size:18px}.hcart b{position:absolute;right:-3px;top:-3px;background:var(--acc);color:#fff;font-size:10px;border-radius:999px;min-width:17px;height:17px;line-height:17px;padding:0 4px}
.brand{margin-top:8px}.logo{font-size:15px;letter-spacing:4px;color:var(--ink)}.who{font-size:11px;color:#6f6568}.who b{color:var(--ink)}.who br{display:none}.who{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:72%}.who small{color:#6f6568!important}
.tier{background:#fff;color:var(--ink)}.tier.vip{background:var(--acc);color:#fff}
.cats{display:flex;gap:4px;overflow-x:auto;padding:12px 8px 4px;scrollbar-width:none;background:var(--bg)}.cats::-webkit-scrollbar{display:none}
.cat{flex:none;width:66px;border:0;background:none;text-align:center;font:inherit;color:#5a5154;font-size:11px;padding:0}
.ci{display:block;width:50px;height:50px;border-radius:50%;margin:0 auto 5px;overflow:hidden;background:var(--p1);border:2px solid #fff;box-shadow:0 1px 4px rgba(120,80,60,.12)}.ci img{width:100%;height:100%;object-fit:cover}
.cat:nth-child(5n+2) .ci{background:var(--p5)}.cat:nth-child(5n+3) .ci{background:var(--p2)}.cat:nth-child(5n+4) .ci{background:var(--p3)}.cat:nth-child(5n+5) .ci{background:var(--p4)}
.cn{display:block;line-height:1.25;height:2.5em;overflow:hidden}.cat.on .ci{border-color:var(--acc)}.cat.on .cn{color:var(--acc2);font-weight:700}
.chips{background:var(--bg);border-bottom:0;padding:6px 12px 4px}
.chip{border-color:var(--line);color:#5a5154}.chip.on{background:var(--acc);border-color:var(--acc);color:#fff}.chip.news{background:#fff;color:var(--acc2);border-color:#FFD2C8}.chip.news.on{background:var(--acc);color:#fff;border-color:var(--acc)}
.pl{display:flex;align-items:center;gap:8px;margin:8px 10px 0;background:#fff;border-radius:12px;padding:7px 10px;box-shadow:0 1px 4px rgba(120,80,60,.07)}.pl>b{font-size:12px;color:var(--acc2);white-space:nowrap}
.ps{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none}.ps::-webkit-scrollbar{display:none}.ps span{flex:none;display:flex;align-items:center;gap:5px;font-size:11.5px;white-space:nowrap;background:var(--accbg);border-radius:999px;padding:3px 9px 3px 3px;cursor:pointer}.ps img{width:22px;height:22px;border-radius:50%;object-fit:cover;background:#fff}.ps em{font-style:normal;color:var(--acc2);font-weight:700}
.info{padding:8px 14px 0}.info a{color:var(--acc2)!important}
.grid{gap:8px;padding:8px 10px}
.card{border-radius:12px;box-shadow:0 1px 4px rgba(120,80,60,.07)}
.nc{cursor:pointer}.nc .ph{background:var(--p1);padding:10%}.nc .ph img{border-radius:10px;mix-blend-mode:multiply}
.grid>.nc:nth-of-type(4n+2) .ph{background:var(--p2)}.grid>.nc:nth-of-type(4n+3) .ph{background:var(--p3)}.grid>.nc:nth-of-type(4n+4) .ph{background:var(--p4)}
.selb{position:absolute;right:6px;bottom:6px;background:var(--acc);color:#fff;font-size:11px;font-weight:700;border-radius:999px;padding:2px 8px}
.nc .bd{padding:8px 10px 10px;gap:5px}.nc .nm{font-weight:500;-webkit-line-clamp:2;min-height:2.7em}
.tgs{display:flex;gap:4px;flex-wrap:wrap}.tgs span{font-size:10px;color:var(--acc);border:1px solid #FFB8AA;border-radius:4px;padding:0 4px;line-height:1.6}
.nc .pr{padding-top:0}.nc .pr b{font-size:18px;font-weight:800;color:var(--acc)}.nc .pr b small{font-size:11px}.qi{font-size:11px;color:var(--acc);font-weight:700}
.pz{font-size:10px;padding:2px 7px;box-shadow:none}.pz.pre{background:#A996E6}.pz.now{background:#5DBB95}
.add,.go,.ng button{background:var(--acc)}.add.sel{background:var(--acc2)}
.more{border-color:var(--line);color:var(--ink)}
.bar{background:#fff;color:var(--ink);border-top:1px solid var(--line)}.bar .sum{color:var(--sub)}.bar .sum b{color:var(--acc)}.bar button{background:var(--acc);color:#fff;border-radius:999px}.bar .ghost{background:var(--accsoft);color:var(--acc2)}
.vhero{background:var(--p1);border-radius:18px 18px 0 0;height:min(36vh,300px)}.vhero img{border-radius:16px;mix-blend-mode:multiply}
.vinfo{padding:14px 16px 2px}.vpr{font-size:26px;font-weight:800;color:var(--acc)}.vpr small{font-size:14px}.vpr span{font-size:12px;color:var(--sub);font-weight:500;margin-left:8px}.vtt{font-size:16px;font-weight:600;margin:4px 0 2px}.vb{font-size:11px}
.vh2{font-size:13px;font-weight:500;color:var(--sub)}.vt{border-color:var(--line)}.vt.on{border-color:var(--acc);box-shadow:none;background:var(--accbg)}.vt.on .vtn{color:var(--acc2)}.vti{background:#fff}.vti b{background:var(--acc)}
.vdet{background:#fff;margin:14px 16px 0;padding:0}.vdn{font-size:15px}.vh3{font-size:13px;color:var(--sub);margin:10px 0 8px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.oc{border:1.5px solid var(--line);border-radius:12px;padding:12px;cursor:pointer;background:#fff}.oc.on{border-color:var(--acc);background:var(--accbg)}
.o1{font-size:13px;font-weight:700}.o2{font-size:19px;font-weight:800;margin-top:4px}.oc.on .o2{color:var(--acc)}.o3{font-size:12px;color:var(--sub);margin-bottom:10px}
.pb2{height:4px;background:#FCEDE6;border-radius:9px;overflow:hidden}.pb2 i{display:block;height:100%;background:linear-gradient(90deg,#FFC2A8,var(--acc))}.o4{font-size:11.5px;color:var(--sub);margin-top:6px}
.oq1{display:block;border:0;padding:0;margin-top:12px}.oq1 .add{height:44px;border-radius:999px;width:100%;font-weight:700}.oq1 .qty{height:44px;border-radius:999px}.oq1 .qty button,.oq1 .qty input{height:44px}.oq1 .qty button{width:56px;background:var(--accsoft);color:var(--acc2)}
.vdet .op{border:1px solid var(--line)}.vdet .oq1{border:0}
.vbar .go{border-radius:999px}.pb i{background:linear-gradient(90deg,#FFC2A8,var(--acc))}.mg,.oh,.tag,.cd{color:var(--acc2)}.mf b{color:var(--ink)}
.pay input:checked+span{border-color:var(--acc);background:var(--acc)}.qty button{background:var(--accsoft);color:var(--acc2)}
.vz{background:rgba(58,51,54,.55)}
.grid>.nc .ph,.nc .ph{background:#fff!important;padding:0}.nc .ph img{border-radius:0;mix-blend-mode:normal;object-fit:contain}
.nc.hasai .ph{padding:0}.nc.hasai .ph img{border-radius:0;mix-blend-mode:normal;object-fit:cover}
.vhero.hasai img{max-width:100%;max-height:100%;height:100%;width:100%;object-fit:contain;border-radius:18px 18px 0 0;mix-blend-mode:normal}
.vps{position:absolute;left:12px;bottom:10px;display:flex;gap:6px}.vps button{position:relative;width:44px;height:44px;border-radius:10px;border:2px solid #fff;padding:0;overflow:hidden;background:#fff;box-shadow:0 1px 5px rgba(0,0,0,.18)}.vps button.on{border-color:var(--acc)}.vps img{width:100%;height:100%;object-fit:cover;max-width:none;max-height:none;border-radius:0;mix-blend-mode:normal}.vps i{position:absolute;left:0;right:0;bottom:0;font-style:normal;font-size:9px;color:#fff;background:rgba(0,0,0,.5);line-height:1.5}
.cat.hasai .ci img{object-fit:cover}
details.leg{display:inline}details.leg summary{display:inline;cursor:pointer;color:var(--acc);font-size:12px;margin-left:6px;list-style:none}details.leg summary::-webkit-details-marker{display:none}details.leg[open]{display:block}details.leg[open] summary{margin-left:0}
/* ===== 新版外觀＋動態（2026-11 學 janm_ux）：手機優先、LINE 內建瀏覽器也順；系統設定「減少動態」時全部關掉 ===== */
.logo img{height:16px;display:block}
.add,.go,.bar button:not(.ghost),.chip.on,.chip.news.on,.selb,.tier.vip,.hcart b,.vti b,.pay input:checked+span{color:#fff!important}
.add,.go,.bar button,.chip,.cat,.hcart,.vt,.oc,.more,.qty button{transition:transform .22s cubic-bezier(.3,1.6,.5,1),background-color .2s,border-color .2s}
.add:active,.go:active,.bar button:active,.chip:active,.cat:active,.hcart:active,.vt:active,.oc:active,.more:active,.qty button:active{transform:scale(.93)}
.card{transition:transform .35s cubic-bezier(.2,.8,.2,1),box-shadow .35s}
.card.rv{opacity:0;transform:translateY(26px)}.card.rv .ph img{transform:scale(.82) rotate(-5deg)}.card .ph img{transition:transform .8s cubic-bezier(.2,.8,.2,1)}
.card.rv.in .ph img{transform:none}.card.rv.in{opacity:1;transform:none;transition:opacity .5s ease,transform .6s cubic-bezier(.2,.8,.2,1)}
.sk{background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 4px rgba(120,80,60,.07)}
.sk i,.sk b{display:block;background:linear-gradient(100deg,#F7EEE9 30%,#FFF9F4 50%,#F7EEE9 70%);background-size:300% 100%;animation:shim 1.3s linear infinite}
.sk i{aspect-ratio:1}.sk b{height:12px;margin:10px;border-radius:6px}.sk b+b{width:45%;height:16px}
@keyframes shim{from{background-position:100% 0}to{background-position:0 0}}
.sheet.on{animation:fadeIn .22s ease}.sheet.on .panel{animation:sheetUp .42s cubic-bezier(.2,.9,.25,1)}
@keyframes fadeIn{from{opacity:0}}@keyframes sheetUp{from{transform:translateY(40px);opacity:.4}}
body.intro .pb i,body.intro .pb2 i,.panel.fresh .pb i,.panel.fresh .pb2 i{animation:grow 1.1s cubic-bezier(.2,.8,.2,1) both}
@keyframes grow{from{width:0}}
.hcart.bump{animation:bump .5s cubic-bezier(.3,1.8,.5,1)}#sum b.bump{display:inline-block;animation:bump .45s cubic-bezier(.3,1.8,.5,1)}
@keyframes bump{30%{transform:scale(1.25)}}
.fly{position:fixed;z-index:80;border-radius:50%;object-fit:cover;background:#fff;box-shadow:0 4px 14px rgba(120,80,60,.25);pointer-events:none}
@media(hover:hover) and (pointer:fine){.nc{transform-style:preserve-3d;will-change:transform}.nc:hover{box-shadow:0 10px 24px rgba(120,80,60,.14)}.nc .ph::after{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at var(--mx,50%) var(--my,0%),rgba(255,255,255,.45),transparent 55%);opacity:0;transition:opacity .3s}.nc:hover .ph::after{opacity:1}}
/* ===== 中性低彩度主題：介面退後，讓商品本身的顏色跳出來 ===== */
:root{--bg:#F6F4F1;--card:#fff;--ink:#2A2826;--sub:#6B6F75;--line:#E7E3DE;--red:#2A2826;--acc:#2A2826;--acc2:#2A2826;--accbg:#F1EEEA;--accsoft:#ECE8E3;--hd:rgba(246,244,241,.86);--p1:#F2F0ED;--p2:#F0EFEC;--p3:#EFF0EE;--p4:#F1EFEE;--p5:#EEF0F1;--gold:#B8955A}
body{background:var(--bg)}
header{background:var(--hd)!important;-webkit-backdrop-filter:saturate(1.4) blur(14px);backdrop-filter:saturate(1.4) blur(14px);border-bottom:1px solid rgba(42,40,38,.06)}
.search input{background:#fff;border:1px solid var(--line)}.hcart{background:#fff;border:1px solid var(--line)}
.chip{background:#fff;color:var(--ink)}.chip.news{background:#fff;color:var(--ink);border-color:var(--line)}
.nc .pr b,.vpr,.oc.on .o2{color:var(--ink)!important}.tgs span{color:var(--sub);border-color:var(--line)}.qi,.mg,.oh,.tag,.cd,.info a{color:var(--ink)!important}
.pb i,.pb2 i,.bar i{background:var(--ink)!important}.pb2,.pb{background:#E7E3DE}
.vt.on,.oc.on{border-color:var(--ink);background:#fff}.vt.on .vtn{color:var(--ink)}
.tier{background:#fff;border:1px solid var(--line)}.tier.vip{background:var(--gold);border-color:var(--gold)}
.bar{background:rgba(255,255,255,.92);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}.bar .ghost{background:var(--accbg);color:var(--ink)}
.cat .ci{background:#fff!important;border-color:#fff}.cat.on .ci{border-color:var(--ink)}.cat.on .cn{color:var(--ink)}
.nc .ph,.grid>.nc .ph{background:#fff!important}
/* 首頁大標：往下滑時字橫向滑過、商品轉動放大 */
.hero{position:relative;height:150vh;margin-top:-1px}
.hero[hidden]{display:none}
.hs{position:sticky;top:0;height:100vh;height:100svh;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-start;padding:22px 0 90px}
.hk{font-size:11px;letter-spacing:4px;color:var(--sub);text-align:center}
.ht{font-size:clamp(32px,10vw,92px);font-weight:900;line-height:1.02;letter-spacing:-1px;white-space:nowrap;will-change:transform}
.ht.l1{transform:translateX(calc(6vw - var(--p,0) * 70vw))}.ht.l2{transform:translateX(calc(-30vw + var(--p,0) * 50vw));color:transparent;-webkit-text-stroke:1.5px var(--ink)}
.hstage{position:relative;height:min(30vh,260px);margin:4px 0}
.hp{position:absolute;left:50%;top:50%;width:min(38vw,200px);aspect-ratio:1;background:#fff;border-radius:18px;box-shadow:0 18px 40px rgba(42,40,38,.12);display:flex;align-items:center;justify-content:center;overflow:hidden;will-change:transform}
.hp img{width:86%;height:86%;object-fit:contain}
.hp.a{transform:translate(-50%,-50%) translateX(calc(-30vw * (1 - var(--p,0) * 1.4))) rotate(calc(-14deg + var(--p,0) * 40deg)) scale(calc(.78 + var(--p,0) * .1));z-index:1}
.hp.b{transform:translate(-50%,-50%) rotate(calc(var(--p,0) * -12deg)) scale(calc(1 + var(--p,0) * .32));z-index:3}
.hp.c{transform:translate(-50%,-50%) translateX(calc(30vw * (1 - var(--p,0) * 1.4))) rotate(calc(14deg - var(--p,0) * 40deg)) scale(calc(.78 + var(--p,0) * .1));z-index:2}
.hcta{padding:8px 16px 0;text-align:center;opacity:calc(1 - var(--p,0) * 2.2)}
.hcta p{font-size:13px;line-height:1.6;margin-bottom:10px}
.hline{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:48px;padding:0 26px;border-radius:999px;background:#06C755;color:#fff;font-weight:700;font-size:15px;text-decoration:none}
.hcta small{display:block;font-size:12px;color:var(--sub);margin-top:6px}
.hscroll{position:absolute;left:50%;bottom:76px;transform:translateX(-50%);font-size:11px;color:var(--sub);letter-spacing:2px;animation:hb 1.6s ease-in-out infinite}
@keyframes hb{50%{transform:translate(-50%,6px)}}
/* 分類大小格 */
.bento{display:grid;grid-template-columns:repeat(4,1fr);grid-auto-rows:84px;gap:8px;padding:8px 10px 4px}
.bento[hidden]{display:none}
.bt{position:relative;border:0;border-radius:16px;background:#fff;overflow:hidden;text-align:left;font:inherit;color:var(--ink);padding:10px;box-shadow:0 1px 4px rgba(42,40,38,.06)}
.bt img{position:absolute;right:-6%;bottom:-6%;width:72%;height:86%;object-fit:contain;transition:transform .6s cubic-bezier(.2,.8,.2,1)}
.bt b{position:relative;z-index:1;font-size:14px;font-weight:800}.bt small{position:relative;z-index:1;display:block;font-size:11px;color:var(--sub);margin-top:2px}
.bt.x{grid-column:span 2;grid-row:span 2}.bt.x b{font-size:20px}.bt.w{grid-column:span 2}.bt.w img{width:50%}
.bt.in img{animation:bfl 5s ease-in-out infinite}.bt:nth-child(2n).in img{animation-delay:-2.5s}
@keyframes bfl{50%{transform:translateY(-6px) rotate(-3deg)}}
.bt:active img{transform:scale(1.08)}
.sh2{display:flex;justify-content:space-between;align-items:baseline;padding:18px 14px 4px}.sh2 b{font-size:20px;font-weight:900;letter-spacing:-.3px}.sh2 small{font-size:11px;letter-spacing:3px;color:var(--sub)}
/* 下單三步驟：卡片一張疊一張 */
.steps{padding:4px 12px 10px}.steps[hidden]{display:none}
.stp{position:sticky;top:76px;background:#fff;border-radius:18px;padding:18px 16px;margin-bottom:12px;box-shadow:0 8px 24px rgba(42,40,38,.08);min-height:120px;display:flex;gap:14px;align-items:center}
.stp:nth-child(2){top:88px}.stp:nth-child(3){top:100px}
.stp i{font-style:normal;font-size:34px;font-weight:900;color:var(--gold);min-width:48px}
.stp b{font-size:16px}.stp p{font-size:13px;line-height:1.6;color:var(--sub);margin-top:2px}
@media(min-width:760px){.bento{grid-template-columns:repeat(6,1fr);grid-auto-rows:110px}.ht{font-size:110px}}
/* ===== v3：照 ChatGPT UI 建議微調（日系編輯風、商品是主角） ===== */
:root{--bg:#F7F6F2;--ink:#242424;--sub:#77736D;--line:#EAE8E2;--gold:#A68B59;--blk:#EAE8E2;--acc:#242424;--acc2:#242424;--red:#242424}
header{padding:10px 20px 10px;transition:padding .25s}
header .brand{order:-1;margin:0 0 8px;display:flex;align-items:center;gap:8px;max-height:40px;transition:max-height .25s,opacity .2s,margin .25s;overflow:hidden}
header{display:flex;flex-direction:column}
header.mini .brand{max-height:0;opacity:0;margin:0}
.brand .who{flex:1;font-size:12px;color:var(--ink);max-width:none;text-align:right}.who .tier{font-size:11px}
.brand .hcart,.brand .hord{width:36px;height:36px;font-size:16px}
.search input{height:44px;border-radius:12px;font-size:15px}
.hero{height:140vh}
.hs{padding:18px 0 92px}
.hk{font-size:10px;letter-spacing:3px;text-align:left;padding:0 20px}
.ht.l1{font-size:clamp(34px,10vw,40px);font-weight:800;line-height:1.2;letter-spacing:0;padding:0 20px;white-space:normal;transform:none;margin-top:6px}
.hstage{margin:8px 0 0;height:min(24vh,200px)}
.hp{border-radius:6px;padding:8px 8px 26px;box-shadow:0 12px 30px rgba(36,36,36,.12)}
.hp img{width:100%;height:100%;object-fit:cover;border-radius:2px}
.hp.a{transform:translate(-50%,-50%) translateX(calc(-26vw - var(--p,0) * 8vw)) rotate(calc(-8deg + var(--p,0) * 6deg))}
.hp.b{transform:translate(-50%,-50%) scale(calc(1 + var(--p,0) * .06))}
.hp.c{transform:translate(-50%,-50%) translateX(calc(26vw + var(--p,0) * 8vw)) rotate(calc(8deg - var(--p,0) * 6deg))}
.ht.l2{font-size:46px;-webkit-text-stroke:1px var(--ink);margin:10px 0 4px;transform:translateX(calc(-10vw - var(--p,0) * 70vw))}
.hcta{text-align:left;padding:8px 20px 0}
.sh2{padding:22px 20px 8px}.sh2 b{font-size:20px}
.bento{grid-template-columns:repeat(2,1fr);grid-auto-rows:132px;gap:8px;padding:0 20px}
.bt{border-radius:16px;padding:12px}.bt b{font-size:17px}.bt small{color:#77736D}
.bt img{width:60%;height:70%;right:0;bottom:0}
.bt.x{grid-column:span 2;grid-row:span 1}.bt.x b{font-size:20px}.bt.x img{width:55%;height:100%;right:4%;bottom:0}
.bt.w{grid-column:span 1}.bt.w img{width:60%}
.bt:active{transform:scale(.98)}
.steps{display:flex;gap:8px;overflow-x:auto;scroll-snap-type:x mandatory;padding:4px 20px 6px;scrollbar-width:none}.steps::-webkit-scrollbar{display:none}
.stp{position:relative;top:auto!important;flex:0 0 72%;scroll-snap-align:start;min-height:108px;margin:0;padding:14px;box-shadow:0 1px 4px rgba(36,36,36,.06);flex-direction:column;align-items:flex-start;gap:4px}
.stp i{font-size:30px;line-height:1}.stp b{font-size:15px}.stp p{font-size:12px}
.grid{gap:10px;padding:8px 20px}
.card{border-radius:14px}
.nc .ph,.grid>.nc .ph{background:#F3F2EE!important}.nc .ph img{mix-blend-mode:multiply}
.nc .nm{font-size:13px}.nc .pr b{font-size:18px;font-weight:700;color:#242424!important}.tgs span{font-size:11px;color:#9A958E;border:0;padding:0}
.pz.now{background:#E6EEE8!important;color:#486B58!important}.pz.pre{background:#ECE9F3!important;color:#5D5277!important}
.card.rv .ph img{transform:none}.card.rv{transform:translateY(12px)}
.pb i,.pb2 i{background:var(--gold)!important}
.bar{min-height:64px;padding:10px 20px calc(10px + env(safe-area-inset-bottom));border-top:1px solid #EAE8E2}
.bar .ghost{display:none}.bar button{height:44px;padding:0 22px}
.bar .sum{font-size:13px;color:var(--ink)}
/* ===== v4：採用 ChatGPT 模擬圖的做法：襯線大標、置中排版、斜體跑馬燈、特色列、三步驟並排 ===== */
.hk{text-align:center;padding:0 20px}
.ht.l1{font-family:"Noto Serif TC","Songti TC","PMingLiU",Georgia,serif;font-weight:900;text-align:center;font-size:clamp(32px,9.4vw,40px);letter-spacing:1px;margin-top:8px}
.hsub{display:flex;align-items:center;justify-content:center;gap:10px;font-size:13px;color:var(--ink);margin-top:6px}.hsub:before,.hsub:after{content:"";width:22px;height:1px;background:var(--gold)}
.ht.l2{font-family:Georgia,"Times New Roman",serif;font-style:italic;font-weight:400;font-size:34px;color:#BDB4A6;-webkit-text-stroke:0;letter-spacing:2px;margin:6px 0 2px}
.hcta{text-align:center;padding:6px 20px 0}.hcta p{display:none}
.hfeat{display:grid;grid-template-columns:repeat(4,1fr);margin:10px 20px 0;padding-top:10px;border-top:1px solid var(--line)}
.hfeat span{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;color:var(--ink);border-left:1px solid var(--line)}.hfeat span:first-child{border-left:0}
.hfeat svg{width:20px;height:20px;stroke:var(--ink);fill:none;stroke-width:1.5}
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;overflow:visible}
.stp{flex:none;min-height:0;padding:12px 10px}.stp i{font-family:Georgia,serif;font-style:italic;font-weight:400;font-size:28px}.stp b{font-size:14px}.stp p{font-size:11px;line-height:1.5}
.sh2 b{font-family:"Noto Serif TC","Songti TC",Georgia,serif;font-weight:900}
/* 封面：熱賣商品實拍，不用拍立得貼紙框 */
.hp{padding:0!important;border-radius:16px!important;background:#fff;cursor:pointer;box-shadow:0 14px 34px rgba(36,36,36,.12)!important}.hp img{object-fit:contain!important;width:88%!important;height:88%!important;border-radius:0!important}
.hp em{position:absolute;left:8px;top:8px;font-style:normal;font-family:Georgia,serif;font-size:11px;letter-spacing:1px;color:#fff;background:#242424;border-radius:999px;padding:2px 8px}
.hp.c em{left:auto;right:8px}.hsub2{text-align:center;font-size:11px;letter-spacing:3px;color:var(--sub);margin-top:14px}
/* ===== v5：照 janm_ux 影片裡的網站 UI：白底、無襯線粗緊大標、巨型跑馬字在 3D 商品卡後面、黑色膠囊按鈕、紫色只當光暈點綴 ===== */
:root{--bg:#FAFAFA;--ink:#111;--sub:#6B6B70;--line:#E8E8EC;--vio:#6E56CF}
body{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display","Inter","PingFang TC","Noto Sans TC",sans-serif;letter-spacing:-.1px}
.hs{padding:16px 0 92px;justify-content:flex-start}
.hs:before{content:"";position:absolute;left:50%;top:46%;width:120vw;height:46vh;transform:translate(-50%,-50%);background:radial-gradient(closest-side,rgba(110,86,207,.20),rgba(110,86,207,.06) 60%,transparent);pointer-events:none;filter:blur(10px)}
.hk{align-self:center;display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);background:#fff;border-radius:999px;padding:6px 12px;font-size:10px;letter-spacing:1.5px;color:var(--ink)}.hk:before{content:"";width:6px;height:6px;border-radius:50%;background:var(--vio)}
.ht.l1{font-family:inherit;font-weight:800;letter-spacing:-1.5px;line-height:1.05;font-size:clamp(36px,11vw,52px);text-align:center;margin-top:14px}
.hsub{font-size:14px;color:var(--sub);margin-top:8px}.hsub:before,.hsub:after{display:none}
.hsub2{margin-top:16px;font-size:10px;letter-spacing:3px;color:var(--sub)}
.hstage{position:relative;height:min(34vh,290px);margin:6px 0 0;perspective:900px;overflow:visible}
.ht.l2{position:absolute;left:0;top:26%;z-index:0;margin:0;font-family:inherit;font-style:normal;font-weight:800;font-size:clamp(90px,34vw,220px);letter-spacing:-6px;line-height:1;color:var(--ink);-webkit-text-stroke:0;white-space:nowrap;transform:translate(calc(4vw - var(--p,0) * 160vw),-50%)}
.hp{width:min(29vw,160px)!important;aspect-ratio:3/4!important;border-radius:20px!important;background:linear-gradient(165deg,#fff 0%,#F1EFF8 100%)!important;box-shadow:0 24px 50px rgba(30,20,70,.18),0 0 0 1px rgba(255,255,255,.7) inset!important;transform-style:preserve-3d}
.hp img{width:86%!important;height:70%!important;margin-top:-10%}
.hp em{left:12px!important;right:auto!important;top:auto!important;bottom:12px;background:none!important;color:var(--ink)!important;font-family:inherit!important;font-weight:800;font-size:15px!important;letter-spacing:-.3px!important;padding:0!important}
.hp.a{z-index:1;transform:translate(-50%,-50%) translateX(calc(-36vw + var(--p,0) * 14vw)) rotateY(calc(42deg - var(--p,0) * 30deg)) scale(.86)!important}
.hp.b{z-index:3;transform:translate(-50%,-50%) rotateY(calc(var(--p,0) * -24deg)) translateZ(calc(var(--p,0) * 60px))!important}
.hp.c{z-index:2;transform:translate(-50%,-50%) translateX(calc(36vw - var(--p,0) * 14vw)) rotateY(calc(-42deg + var(--p,0) * 30deg)) scale(.86)!important}
.hcta{padding:14px 20px 0}
.hline{height:52px;padding:0 28px;font-size:15px;box-shadow:0 10px 24px rgba(6,199,85,.25)}
.hcta small{font-size:11px}
.hfeat{border-top:0;margin-top:14px;gap:6px;padding:0 16px}.hfeat span{border:1px solid var(--line)!important;background:#fff;border-radius:14px;padding:8px 0;font-size:10px}
.sh2{padding:26px 20px 10px}.sh2 b{font-family:inherit;font-weight:800;font-size:24px;letter-spacing:-.8px}.sh2 small{border:1px solid var(--line);border-radius:999px;padding:3px 9px;font-size:9px;letter-spacing:2px}
.bt{border-radius:22px!important;background:#fff;box-shadow:0 1px 0 var(--line),0 10px 24px rgba(17,17,17,.05)!important}.bt b{font-weight:800;letter-spacing:-.4px}
.steps{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;padding:6px 20px 10px;perspective:800px}
.stp{flex:0 0 62%!important;scroll-snap-align:center;min-height:150px!important;border-radius:22px!important;padding:16px!important;justify-content:space-between;color:#fff;background:radial-gradient(120% 90% at 20% 0%,#8B74F0 0%,#5B43C4 45%,#2A1E66 100%)!important;box-shadow:0 18px 40px rgba(60,40,150,.25)!important}
.stp:nth-child(2){background:radial-gradient(120% 90% at 80% 0%,#A08CF5 0%,#6650D4 45%,#2E2270 100%)!important}.stp:nth-child(3){background:radial-gradient(120% 90% at 50% 0%,#7E6BEA 0%,#4C37B5 50%,#1F1650 100%)!important}
.stp i{font-family:inherit!important;font-style:normal!important;font-weight:800!important;font-size:13px!important;color:rgba(255,255,255,.7)!important;letter-spacing:1px}
.stp b{font-size:20px!important;font-weight:800;letter-spacing:-.5px;color:#fff}.stp p{font-size:12px!important;color:rgba(255,255,255,.78)!important}
.card{border-radius:20px!important;border:1px solid var(--line)}.nc .ph,.grid>.nc .ph{background:#F4F4F6!important}
.nc .pr b{font-weight:800;letter-spacing:-.4px}
.bar button,.add,.go{border-radius:999px!important}.bar button{background:#111;color:#fff}a.add{display:block;text-align:center;line-height:36px;text-decoration:none}.oq1 a.add,.op a.add{line-height:40px;height:40px}.inqt{color:#9e1b1b!important;font-size:15px!important;font-weight:800}.inqn{font-size:12.5px;color:#6b6f75;line-height:1.6;margin:8px 0;background:#f6f6f7;border-radius:10px;padding:8px 10px}
.pb i,.pb2 i{background:var(--vio)!important}
.search input{border-radius:999px;background:#fff;border:1px solid var(--line)}
@media(min-width:760px){.ht.l1{font-size:72px}.hp{width:220px!important}}
/* ===== v6：封面 logo、新品 3D 滾輪、字體照 janm_ux（Inter Tight 緊排）、品牌色黑灰＋香檳金 ===== */
:root{--bg:#F6F5F2;--ink:#151515;--sub:#76726B;--line:#E7E4DE;--vio:#A68B59;--gold:#A68B59}
body,button,input,select,textarea{font-family:"Instrument Serif","Chiron Sung HK","Songti TC","Noto Serif TC",serif!important}
.ht.l1,.sh2 b,.bt b,.stp b,.hsub2{font-family:"Instrument Serif","Chiron Sung HK","Songti TC",serif!important;font-weight:700!important;letter-spacing:.01em!important}
.ht.l1{font-size:clamp(32px,10vw,46px)!important;line-height:1.12!important}
.ht.l2{font-family:"Instrument Serif",Georgia,serif!important;font-style:italic;font-weight:400!important;letter-spacing:-.02em!important}
.sh2 small,.hk{font-family:"Instrument Serif",Georgia,serif;font-style:italic;letter-spacing:1px!important;font-size:13px!important;text-transform:none}
.stp i{font-family:"Instrument Serif",Georgia,serif!important;font-weight:400!important;letter-spacing:0!important}
/* 金額一律圓體（老闆 11/23） */
.pr b,.pr b *,.nc .pr b,#vpr,#vpr *,#sum b,#vsum,#vsum b,.bar .sum b,.price,.amt{font-family:"M PLUS Rounded 1c","Arial Rounded MT Bold","Hiragino Maru Gothic ProN",sans-serif!important;font-weight:800!important;letter-spacing:0!important}
.nc .pr b{font-size:20px!important}.stp i{font-style:italic!important;font-size:22px!important}
.hs:before{background:radial-gradient(closest-side,rgba(166,139,89,.18),rgba(166,139,89,.05) 60%,transparent)}
.hlogo{display:flex;justify-content:center;margin-top:6px}.hlogo img{width:min(62vw,300px);height:auto;display:block}
.hk{border:0;background:none;padding:0;margin-top:8px;font-size:10px;letter-spacing:4px;color:var(--sub)}.hk:before{display:none}
.ht.l1{font-weight:600;letter-spacing:-.04em;font-size:clamp(30px,9.2vw,44px);line-height:1.08;margin-top:12px}
.hsub{font-weight:400;font-size:13px}
.hsub2{margin-top:12px;font-weight:600;letter-spacing:3px;color:var(--gold)}
.ht.l2{font-weight:600;letter-spacing:-.05em;top:50%;color:#E6E2DA}
.hstage{height:min(27vh,230px);perspective:1100px;margin-top:0}
.wheel{position:absolute;inset:0;transform-style:preserve-3d;transform:rotateX(-6deg)}
.wr{position:absolute;left:50%;top:50%;width:0;height:0;transform-style:preserve-3d;transform:rotateY(calc(var(--p,0) * -220deg));animation:wspin 40s linear infinite}
@keyframes wspin{to{rotate:y -360deg}}
.wc{--w:min(26vw,128px);position:absolute;left:calc(var(--w) / -2);top:calc(var(--w) * -.62);width:var(--w);aspect-ratio:4/5;border:0;padding:0;border-radius:16px;background:#fff;box-shadow:0 14px 30px rgba(21,21,21,.12);overflow:hidden;cursor:pointer;transform:rotateY(calc(var(--i) * 360deg / var(--n))) translateZ(calc(var(--w) * var(--n) / 6.1));-webkit-backface-visibility:visible}
.wc img{width:100%;height:100%;object-fit:contain;padding:8%;box-sizing:border-box;background:#fff}
.hline{box-shadow:0 10px 24px rgba(6,199,85,.22)}
.sh2 b{font-weight:700;letter-spacing:-.03em}
.bt b{font-weight:700;letter-spacing:-.02em}
.stp{color:var(--ink)!important;background:#fff!important;border:1px solid var(--line);box-shadow:0 10px 24px rgba(21,21,21,.06)!important}
.stp:nth-child(2),.stp:nth-child(3){background:#fff!important}
.stp i{color:var(--gold)!important}.stp b{color:var(--ink)!important}.stp p{color:var(--sub)!important}
.stp:first-child{background:#151515!important;border-color:#151515}.stp:first-child b{color:#fff!important}.stp:first-child p{color:rgba(255,255,255,.7)!important}
.nc .pr b{font-weight:700}
@media(min-width:760px){.wc{--w:170px}}
@media(prefers-reduced-motion:reduce){.wr{animation:none}}
/* 沒登入：只看封面，下面要先登入（老闆 11/24） */
.gtxt{display:none!important}
body.gate .gtxt{display:block!important;color:var(--ink)!important;font-size:13px!important}body.gate .ntxt{display:none!important}
body.gate #bentoh,body.gate #bento,body.gate #steps,body.gate .sh2,body.gate #cats,body.gate #chips,body.gate #info,body.gate #grid,body.gate #more,body.gate .bar,body.gate header .search,body.gate #hord,body.gate #hcart,body.gate .hscroll{display:none!important}
body.gate .hcta{opacity:1!important}body.gate .hero{height:auto}body.gate .hs{position:relative;height:auto;min-height:100svh;padding-bottom:40px}
@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important}.card.rv{opacity:1;transform:none}.card.rv .ph img{transform:none}.hero{height:auto}.hs{position:relative;height:auto}}
</style></head><body>
<header><div class="search"><input id="q" type="search" placeholder="搜尋角色、商品" enterkeyhint="search"></div>
<div class="brand"><div class="logo"><img class="zoare-cat-logo" src="${brandLogo}" alt="ZOARÉ"></div><div class="who" id="who">載入中…</div><button id="hord" class="hcart hord" aria-label="訂單查詢">📦</button><button id="hcart" class="hcart" aria-label="購物車">🛒<b id="hcn" hidden></b></button></div></header>
<section class="hero" id="hero"><div class="hs"><div class="hlogo"><img class="zoare-cat-logo" src="${brandLogo}" alt="ZOARÉ"></div><div class="hk">JAPAN CHARACTER WHOLESALE</div><div class="ht l1">日本角色商品批發</div><div class="hsub">少量也能批・24 小時都能下單</div><div class="hsub2">PRIZE &amp; LIMITED ・ 景品・限定款</div><div class="hstage"><div class="ht l2">Chiikawa · Sanrio · Rilakkuma · Chiikawa · Sanrio · Tamagotchi</div><div class="wheel"><div class="wr" id="wr"></div></div></div><div class="hcta" id="hcta"><p>給小賣家、團購主的批發商城<br>少量也能批，24 小時都能下單</p><a class="hline" href="/shop/login"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M12 3C6.5 3 2 6.6 2 11c0 3.9 3.5 7.2 8.3 7.9.3.1.8.2.9.5.1.3.1.7 0 1l-.1.9c0 .3-.2 1 .9.5s5.9-3.5 8-6C21.4 14.2 22 12.7 22 11c0-4.4-4.5-8-10-8z"/></svg>用你的 LINE 登入</a><small class="gtxt">登入後才看得到全部商品、價格和購物車</small><small class="ntxt">用你自己的 LINE 帳號授權登入，不用另外註冊</small></div><div class="hfeat"><span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7l8-4 8 4-8 4-8-4zM4 7v10l8 4 8-4V7M12 11v10"/></svg>多款混搭</span><span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8h12l-1 12H7L6 8zM9 8a3 3 0 016 0"/></svg>少量拿貨</span><span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7L12 3z"/></svg>每週新品</span><span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2"/></svg>24 小時下單</span></div><div class="hscroll">往下滑 ↓</div></div></section><div class="sh2" id="bentoh"><b>逛分類</b><small>CATEGORY</small></div><section class="bento" id="bento"></section><section class="steps" id="steps"><div class="stp"><i>01</i><div><b>選商品</b><p>每款都標好價格</p></div></div><div class="stp"><i>02</i><div><b>廠商湊單</b><p>同廠商湊滿約 NT$30,000 就叫貨</p></div></div><div class="stp"><i>03</i><div><b>寄到台灣</b><p>湊滿後約 2–3 週到，7-11 取貨</p></div></div></section><div class="sh2"><b>這週新到</b><small>NEW ARRIVALS</small></div>
<div class="cats" id="cats"></div>
<div class="chips" id="chips"></div>
<div class="info" id="info"></div>
<div class="grid" id="grid"><div class="sk"><i></i><b></b><b></b></div><div class="sk"><i></i><b></b><b></b></div><div class="sk"><i></i><b></b><b></b></div><div class="sk"><i></i><b></b><b></b></div><div class="sk"><i></i><b></b><b></b></div><div class="sk"><i></i><b></b><b></b></div></div>
<button class="more" id="more" hidden>載入更多</button>
<div class="bar"><button id="openOrders" class="ghost">訂單查詢</button><div class="sum" id="sum">購物車是空的</div><button id="openCart">查看購物車</button></div>
<div class="sheet" id="sheet"><div class="panel" id="panel"></div></div>
<div class="lb" id="lb"><button class="lbc" id="lbc">×</button><img id="lbi" alt=""><div class="lbt" id="lbt"></div><div class="lbb"><button id="lbp">‹</button><button class="lbs" id="lbs">📦 要宣傳圖？看開團素材包</button><button id="lbn">›</button></div><small>商品圖不開放下載・宣傳圖＋開團文案請用「開團素材包」，VIP 免費</small></div>
<script>
const T=(()=>{const u=(new URLSearchParams(location.search).get("t")||"").replace(/^[GA].*/,"");try{if(u){localStorage.setItem("zo_t",u);try{const q=new URLSearchParams(location.search);q.delete("t");history.replaceState(null,"",location.pathname+(q.toString()?"?"+q:"")+location.hash)}catch(_){};return u}return localStorage.getItem("zo_t")||""}catch(e){return u}})();
if(!T)document.body.classList.add("gate"); // 沒登入只看封面，往下要先登入（老闆 11/24）
function logout(){try{localStorage.removeItem("zo_t")}catch(e){};try{document.cookie="zo_in=; path=/app/; max-age=0";}catch(e){};location.href="/shop"}
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let ME=null,ALL=[],VIEW=[],NEWV=[],shown=0,brand="新品上架",cart={},lastAd=null;
try{cart=JSON.parse(localStorage.getItem("zo_cart")||"{}")}catch(e){}
let CSY=null;const save=()=>{try{localStorage.setItem("zo_cart",JSON.stringify(cart))}catch(e){};if(T){clearTimeout(CSY);CSY=setTimeout(()=>{fetch("/shop/cart",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({t:T,cart}),keepalive:true}).catch(()=>{})},1500)}};
const TN={vip:"VIP 會員",member:"一般會員",none:"非會員"};
function TIER(){if(!ME)return"none";if(cart["MEMBER|VIP"]||ME.tier==="vip")return"vip";if(cart["MEMBER|GEN"]||ME.tier==="member")return"member";return"none"}
const price=x=>TIER()==="vip"?x.v:x.g;
const fmt=n=>"NT$"+n.toLocaleString();
const IQ=x=>!!(x&&x.inq);const fp=x=>IQ(x)?"私訊詢價":fmt(price(x));const LU="https://line.me/R/ti/p/%40475fizio";
const QR="https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/linepay_qr.png";
function payHTML(t,isLP){let h=esc(t).replace(/(https?:\\/\\/[^\\s<]+)/g,u=>/qrcodepay\\.line\\.me/.test(u)?'</pre><a class="lpbtn" href="'+u+'">💚 開啟 LINE Pay 付款</a><pre>':'<a href="'+u+'">'+u+'</a>');
  if(isLP&&/qrcodepay\\.line\\.me/.test(t))h+='</pre><img class="lpqr" src="'+QR+'" alt="LINE Pay QR"><pre>';return h}
async function init(){
  if(!T){
    // 訪客（公開連結進來）：可以逛、加購物車，下單時再用 LINE 確認身分
    try{ALL=await fetch("/shop/catalog?v=__CV__").then(r=>r.json())}catch(e){$("#grid").innerHTML='<div class="err">載入失敗，請稍後再試</div>';return}
    ME={guest:true,tier:"none",name:"訪客",tierName:"訪客"};
  }else{
  try{
    const [me,cat]=await Promise.all([fetch("/shop/me?t="+encodeURIComponent(T)).then(r=>r.json()),fetch("/shop/catalog?v=__CV__").then(r=>r.json())]);
    if(!me.ok){try{if(!new URLSearchParams(location.search).get("t")){localStorage.removeItem("zo_t");document.cookie="zo_in=; path=/app/; max-age=0";location.replace("/shop");return}}catch(_){};$("#grid").innerHTML='<div class="err">'+esc(me.error)+'</div>';$("#who").textContent="";return}
    ME=me;ALL=cat;
  }catch(e){$("#grid").innerHTML='<div class="err">載入失敗，請稍後再試</div>';return}
  }
  ALL.filter(x=>x.su&&!x.hid&&!x.mem).forEach(x=>{ALL.push(Object.assign({},x,{k:x.k+"|S",base:x.k,sg:1,hid:1,g:Math.ceil(x.g*1.05),v:Math.ceil(x.v*1.05),moq:x.su,box:0,n:x.n+"（少量）",m:"少量・"+String(x.n).slice(0,24)}))});
  BYK=new Map(ALL.map(x=>[x.k,x]));for(const kk of Object.keys(cart)){const w=BYK.get(kk);if(w&&w.inq)delete cart[kk]}
  {const KM=new Map(ALL.map(x=>[x.k,x]));ALL.forEach(x=>{if(x.alt&&!x.hid){const p=KM.get(x.alt);if(p)x._xt=p.n+" "+p.jan+" 現貨"}})}
  if(ME.guest)$("#who").innerHTML='<b>歡迎逛逛 ZOARÉ</b><span class="tier">訪客</span><br>顯示一般價（VIP 會員每件最多再便宜 NT$30）・選好後用 LINE 一鍵下單<br><a href="/shop/login" style="display:inline-block;margin-top:6px;background:#06c755;color:#fff;padding:6px 14px;border-radius:999px;text-decoration:none;font-weight:700">💚 用 LINE 登入</a>';
  else $("#who").innerHTML='<b>'+esc(ME.name)+'</b><span class="tier '+(ME.tier==="vip"?"vip":"")+'">'+esc(ME.tierName)+'</span>'+(ME.until?'<small style="margin-left:6px;color:#6b6f75">到 '+esc(ME.until)+(ME.days!=null&&ME.days<=7?'（剩 '+ME.days+' 天）':'')+'</small>':'')+'<br>'+(ME.tier==="vip"?"已套用 VIP 價":"VIP 會員每件再便宜 NT$30")+' <a href="javascript:logout()" style="font-size:12px;color:#6b6f75;margin-left:6px">登出</a>';
  const counts={},order=[];ALL.forEach(x=>(x.c||["其他"]).forEach(c=>{if(!(c in counts)){counts[c]=0;order.push(c)}counts[c]++}));
  const CO=["跳樓大拍賣","會員方案","吉伊卡哇","三麗鷗","寶可夢","史努比","角落生物","拉拉熊","哆啦A夢","mofusand","動漫角色","蠟筆小新","塔麻可吉","嚕嚕米","Smiski","夢奇奇","Pickles 小青蛙","好奇猴喬治","好餓的毛毛蟲","彼得兔","什麼都是生物","捏捏療癒小物"];
  const brands=["全部"].concat(CO.filter(c=>counts[c]),order.filter(c=>!CO.includes(c)&&c!=="其他"),counts["其他"]?["其他"]:[]);
  $("#chips").innerHTML=(counts["跳樓大拍賣"]?'<button class="chip news clrc" data-b="跳樓大拍賣">🔥 跳樓大拍賣・限時</button>':'')+'<button class="chip news on" data-b="新品上架">✨ 新品上架</button><button class="chip news" data-b="熱賣推薦">🔥 熱賣推薦</button><button class="chip news" id="newsBtn">📢 最新動態</button>'+(ME.guest?'':'<button class="chip news" id="cpBtn">🎟 我的優惠券</button>')+brands.map(b=>'<button class="chip'+'" data-b="'+esc(b)+'">'+esc(b)+'</button>').join("");
  $("#newsBtn").onclick=openNews;if(!ME.guest)$("#cpBtn").onclick=openCoupons;
  {const cs=brands.filter(b=>b!=="全部"&&b!=="會員方案"&&b!=="其他");
   $("#cats").innerHTML=cs.map(b=>{const it=ALL.find(x=>!x.hid&&!x.mem&&x.img&&(x.c||[]).includes(b));return '<button class="cat" data-b="'+esc(b)+'"><span class="ci">'+(it?'<img loading="lazy" src="'+esc(it.img)+'" alt="">':'')+'</span><span class="cn">'+esc(b)+'</span></button>'}).join("")}
  $("#cats").onclick=$("#chips").onclick=async e=>{const t=e.target.closest("[data-b]"),b=t&&t.dataset.b;if(!b)return;if(b==="熱賣推薦"&&!HOT){try{HOT=await fetch("/shop/hot?v=__CV__").then(r=>r.json())}catch(_){HOT=[]}}brand=b;document.querySelectorAll(".chip,.cat").forEach(c=>c.classList.toggle("on",c.dataset.b===b));filter()};
  for(const k in cart) if(!byK(k)||/^韓系女裝/.test(k)) delete cart[k];
  if(T&&Object.keys(cart).length)save(); // 打開商城時就把手機裡原本的購物車同步上來
  buildFam();
  fetch(AIB+"index.json?h="+Math.floor(Date.now()/3e5)).then(r=>r.json()).then(r=>{AIX=r||{};const it=AIX.items||{};let n=0;for(const k in it){const x=byK(k);if(x){x.ai=AIB+it[k];n++;const v=byK(k+"|S");if(v)v.ai=x.ai}}
    const cs=AIX.cats||{};document.querySelectorAll("#cats .cat").forEach(el=>{const u=cs[el.dataset.b];if(u){el.querySelector(".ci").innerHTML='<img src="'+esc(AIB+u)+'" alt="">';el.classList.add("hasai")}});
    const fm=AIX.fams||{};for(const f in fm){(FAM[f]||[]).forEach(x=>{x.fai=AIB+fm[f];if(!x.ai){x.ai=x.fai;const v=byK(x.k+"|S");if(v)v.ai=x.ai}n++})}
    document.querySelectorAll("#cats .cat:not(.hasai)").forEach(el=>{const y=ALL.find(z=>!z.hid&&!z.mem&&z.ai&&(z.c||[]).includes(el.dataset.b));if(y){el.querySelector(".ci").innerHTML='<img src="'+esc(y.ai)+'" alt="">';el.classList.add("hasai")}});
    if(n)filter();if(typeof fillHero==="function"&&$("#wr")){fillHero();fillBento()}}).catch(()=>{});
  fetch("/shop/pools").then(r=>r.json()).then(r=>{if(r&&r.ok){POOL=r;filter()}}).catch(()=>{});
  if(ALL.some(x=>x.clr))fetch("/shop/clr").then(r=>r.json()).then(r=>{if(r&&r.ok){for(const k in r.left){const x=byK(k);if(x)x.left=r.left[k]}filter()}}).catch(()=>{});
  if(counts["跳樓大拍賣"]){const bn=document.createElement("div");bn.className="clrb";bn.dataset.b="跳樓大拍賣";bn.innerHTML='<b>🔥 廠商跳樓大拍賣・限時專區</b><span>專區商品隨意搭配滿 20 件就能直接批發，不用會員、不用湊單，沒有其他規則</span><small>數量有限，售完就沒有了 ›</small>';bn.onclick=()=>{brand="跳樓大拍賣";document.querySelectorAll(".chip,.cat").forEach(c=>c.classList.toggle("on",c.dataset.b==="跳樓大拍賣"));filter();scrollTo(0,0)};$("#chips").parentNode.insertBefore(bn,$("#chips"))}
  {const byD={};ALL.forEach(x=>{if(x.hid||x.mem||!x.img)return;const d=x.ad||"";(byD[d]=byD[d]||[]).push(x)});
   Object.keys(byD).sort().reverse().forEach(d=>{const g={},ord=[];byD[d].forEach(x=>{if(!g[x.b]){g[x.b]=[];ord.push(x.b)}g[x.b].push(x)});let more=true;for(let i=0;more;i++){more=false;ord.forEach(b=>{if(g[b][i]){NEWV.push(g[b][i]);more=true}})}})}
  NEWV=grp(NEWV);
  filter();bar();
  const Q0=new URLSearchParams(location.search).get("q");if(Q0){$("#q").value=Q0;filter();if(VIEW.length===1&&VIEW[0]._f)openVar(VIEW[0]._f)}
  // 訪客的購物車透過 LINE 帶過來（cart=代碼）
  const CID=new URLSearchParams(location.search).get("cart");
  if(CID&&T){try{const r=await fetch("/shop/guestcart?id="+encodeURIComponent(CID)).then(r=>r.json());if(r.ok&&r.cart){for(const k in r.cart)if(ALL.find(x=>x.k===k))cart[k]=r.cart[k];save();bar();renderCart();$("#sheet").classList.add("on")}}catch(e){}}
  const MF0=new URLSearchParams(location.search).get("mf");if(MF0)goMf(MF0);
  const V=new URLSearchParams(location.search).get("v");if(V==="orders")openOrders();if(V==="news")openNews();if(V==="cart"&&Object.keys(cart).length){renderCart();$("#sheet").classList.add("on")}
}
const norm=s=>String(s).toLowerCase().replace(/[\\s・·、，,。．.()（）「」\\-_/|｜]/g,"");
let tmr;$("#q").oninput=()=>{clearTimeout(tmr);tmr=setTimeout(filter,250)};
// 沒空格的關鍵字也能找：「吉伊卡哇相框」＝「吉伊卡哇」＋「相框」
function hit(h,w){if(h.includes(w))return true;if(w.length<4)return false;for(let i=2;i<=w.length-2;i++){if(h.includes(w.slice(0,i))&&hit(h,w.slice(i)))return true}return false}
let HOT=null;
function filter(){
  poolBar();
  if(brand==="熱賣推薦"&&HOT){const m=new Map(ALL.map(x=>[x.k,x]));VIEW=grp(HOT.map(k=>m.get(k)).filter(Boolean));shown=0;$("#grid").innerHTML="";page();$("#info").innerHTML="🔥 熱賣推薦｜大家最近都在買的 "+VIEW.length+" 款";return}
  if(brand==="跳樓大拍賣"&&!$("#q").value.trim()){VIEW=grp(ALL.filter(x=>x.clr&&!x.hid));shown=0;lastAd=null;$("#grid").innerHTML="";page();const sel=VIEW.reduce((a,x)=>a+(cart[x.k]||0),0);$("#info").innerHTML="🔥 <b>廠商跳樓大拍賣・限時專區</b>｜共 "+VIEW.length+" 款<br>專區商品隨意搭配<b>滿 20 件</b>就能直接批發，沒有其他規則（不用會員、不用湊單、不限金額）・數量有限，售完就沒有了"+(sel?"<br>目前已選 "+sel+" 件"+(sel<20?"，還差 "+(20-sel)+" 件":" ✅"):"");return}
  if(brand==="新品上架"&&!$("#q").value.trim()){VIEW=NEWV;shown=0;lastAd=null;$("#grid").innerHTML="";page();const lim=new Date(Date.now()-14*864e5+288e5).toISOString().slice(0,10),nn=NEWV.filter(x=>(x.ad||"")>=lim).length;$("#info").innerHTML="✨ 新品上架｜最近 14 天上架 "+nn+" 款，最新的在前面 <details class='leg'><summary>標籤說明</summary>"+PZ_LEG+"</details>";return}
  if(brand.indexOf("廠商:")===0&&!$("#q").value.trim()){const m=brand.slice(3);VIEW=grp(ALL.filter(x=>!x.hid&&x.m===m));shown=0;lastAd=null;$("#grid").innerHTML="";page();const p=POOL.pct[m]||0;$("#info").innerHTML="🏭 廠商："+esc(m)+"｜共 "+VIEW.length+" 款｜湊單進度 "+p+"%・還差 "+Math.max(0,100-p)+"%（湊滿約 NT$30,000 就叫貨，同廠商商品都能一起湊）";return}
  const q=norm($("#q").value);const words=$("#q").value.trim().toLowerCase().split(/\\s+/).filter(Boolean).map(norm);
  VIEW=grp(pinSort(ALL.filter(x=>!x.hid&&(brand==="全部"||brand==="新品上架"||(x.c||[]).includes(brand)||x.b===brand)&&(!q||words.every(w=>hit(x._t||(x._t=norm(x.n+x.b+x.s+x.jan+x.st+x.sh+(x.m||"")+(x.c||[]).join(" ")+(x.box?"盲盒box整盒":"")+(x._xt||""))),w))))));
  shown=0;$("#grid").innerHTML="";page();
  const qv=$("#q").value.trim();
  $("#info").innerHTML=(qv?'🔍 「'+esc(qv)+'」':'')+"共 "+VIEW.length+" 款"+(brand!=="全部"&&brand!=="新品上架"?"｜"+esc(brand):"")+(qv?' <a href="#" id="clrq" style="margin-left:8px;color:#9e1b1b">✕ 看全部商品</a>':'');
  const cq=document.getElementById("clrq");if(cq)cq.onclick=e=>{e.preventDefault();$("#q").value="";filter()};
}
function dlTxt(d){const m=(d||"").match(/(\\d{4})-(\\d{1,2})-(\\d{1,2})(?:\\s+(\\d{1,2}:\\d{2}))?/);if(m){const td=new Date(Date.now()+288e5).toISOString().slice(0,10),tw=new Date(Date.now()+1152e5).toISOString().slice(0,10),ds=m[1]+"-"+String(m[2]).padStart(2,"0")+"-"+String(m[3]).padStart(2,"0"),tm=m[4]||"23:59";if(ds===td)return"⏰ 今天 "+tm+" 結單";if(ds===tw)return"⏰ 明天 "+tm+" 結單";return"結單日 "+(+m[2])+"/"+(+m[3])+(m[4]&&m[4]!=="23:59"?" "+m[4]:"")}return"結單日 "+(d?d.split("（")[0]:"長期接單")}
const VCT=new Set(["XO","TX","KR","HG","PC","PN","CN","KU","MM","KT","AP","MP","US","MA","MN","SB","LT"]);
const VCH=["鴨鴨Pekkle","小羊琵亞諾","Hello Kitty","凱蒂貓","美樂蒂","酷洛米","大耳狗喜拿","大耳狗","布丁狗","帕恰狗","人魚漢頓","山姆企鵝","大眼蛙","酷企鵝","雙子星","優莎娜","琵亞諾","巧克力貓","小麥粉","栗子兔","吉伊卡哇","吉伊","小八","烏薩奇","兔兔","小桃","飛鼠","栗子饅頭","海獺","史努比","糊塗塌客","皮卡丘","蛋黃哥"];
const VSZ=new Set(["SS","S","M","L","LL","XL","3L","A","B","C","D","E","F","G","H","RD","PK","BL","BK","YE","GR","WH","BR","PU","GY","BE","NV","OR","LB","LP","DB","紅","粉","粉紅","藍","水藍","黑","白","黃","綠","紫","棕","灰","米","橘","金","銀","淺藍","深藍","紅色","粉色","藍色","黑色","白色","黃色","綠色","紫色","棕色","灰色"]);
let FAM={};
function famOf(x){const n=x.n,i=Math.max(n.lastIndexOf("/"),n.lastIndexOf("／"));if(i>0)return[n.slice(0,i).trim(),n.slice(i+1).trim()];
  let base=n;const vs=[];const m=base.match(/[（(]([^（）()]{1,20})[)）]\\s*$/);if(m){vs.push(m[1]);base=base.slice(0,m.index)}
  const s=(x.s||"").trim();if(s&&base.includes(s)&&base.trim()!==s){base=base.split(s).join(" ");vs.push(s)}
  for(const c of VCH)if(base.includes(c)){base=base.split(c).join(" ");vs.push(c)}
  const keep=[];base.split(" ").forEach(t=>{if(!t)return;if(VSZ.has(t.toUpperCase())||VCT.has(t)||/^[0-9.]+(cm|mm|ml)$/i.test(t))vs.push(t);else keep.push(t)});
  return[keep.join(" "),vs.join(" ")]}
function buildFam(){FAM={};ALL.forEach(x=>{if(x.hid||x.mem||!x.img)return;const[b,v]=famOf(x);x._v=v||x.n;if(b.length>=2){x._f=x.b+"|"+b;x._fb=b;(FAM[x._f]=FAM[x._f]||[]).push(x)}});
  const SR={SS:1,S:2,M:3,L:4,LL:5,XL:6,"3L":7};const sk=x=>{const t=(x._v||"").split(" ");let r=0;const rest=t.filter(w=>{const u=w.toUpperCase();if(SR[u]){r=SR[u];return false}return true}).join(" ");return [rest,r]};
  for(const k in FAM){if(FAM[k].length<2){FAM[k].forEach(x=>{delete x._f});delete FAM[k];continue}FAM[k].sort((a,b)=>{const A=sk(a),B=sk(b);return A[0]<B[0]?-1:A[0]>B[0]?1:A[1]-B[1]})}}
function grp(list){const seen=new Set(),out=[];for(const x of list){if(x._f){if(seen.has(x._f))continue;seen.add(x._f)}out.push(x)}return out}
function gsel(k){let n=0;(FAM[k]||[]).forEach(y=>{n+=cart[y.k]||0;if(y.alt)n+=cart[y.alt]||0;if(y.su)n+=cart[y.k+"|S"]||0});return n}
function sgOf(y){return y&&y.su?byK(y.k+"|S"):null}
function minStep(y){const v=sgOf(y);return Math.min(step(y),v?step(v):1e9)}
function ncard(x){const L=x._f&&FAM[x._f]?FAM[x._f]:[x],PL=L.filter(y=>!IQ(y)),ps=(PL.length?PL:L).map(price),mn=Math.min(...ps),ms=Math.min(...L.map(minStep)),many=L.length>1,ax=L.find(y=>y.ai),ai=x.fai||x.ai||(ax&&ax.ai),cv=ai||x.img,sel=many?gsel(x._f):(cart[x.k]||0)+(x.alt?cart[x.alt]||0:0)+(x.su?cart[x.k+"|S"]||0:0);
  return '<div class="card nc'+(ai?' hasai':'')+'" data-open="'+esc(x.k)+'" data-g="'+esc(many?x._f:"1:"+x.k)+'" data-r="'+esc(x.k)+'"><div class="ph">'+(many?pzF(L):pz(x))+(cv?'<img loading="lazy" src="'+esc(cv)+'" alt=""'+(ai?' class="aic"':'')+'>':'<span style="color:#aaa;font-size:12px">圖片準備中</span>')+(sel?'<span class="selb">已選 '+sel+'</span>':'')+'</div><div class="bd"><div class="nm">'+esc(many?x._fb:x.n)+'</div><div class="tgs">'+(many?'<span>'+L.length+' 款可選</span>':'')+(x.clr?'<span class="clrt">'+(many?'限量・售完為止':x.left!=null?(x.left?'剩 '+x.left+' 件':'已售完'):'限量')+'</span>':'<span>'+(x.box&&!many?'整盒 '+x.box+' 個':ms+' 個起')+'</span>')+'</div><div class="pr">'+(PL.length?'<b><small>NT$</small>'+mn.toLocaleString()+'</b>'+(many||L.some(y=>y.su)||Math.max(...ps)>mn||PL.length<L.length?'<small class="qi">起</small>':''):'<b class="inqt">私訊詢價</b>')+'</div></div></div>'}
function gcard(x){const L=FAM[x._f],ps=L.map(price),mn=Math.min(...ps),mx=Math.max(...ps),sel=gsel(x._f),hasA=L.some(y=>y.alt);
  return '<div class="card" data-g="'+esc(x._f)+'" data-r="'+esc(x.k)+'"><div class="ph">'+pzF(L)+(x.img?'<img loading="lazy" src="'+esc(x.img)+'" alt="">':'')+'</div><div class="bd"><div class="bn">'+esc(x.b)+'</div>'+mfB(x)+'<div class="nm">'+esc(x._fb)+'</div><div class="tag">共 '+L.length+' 種規格／款式'+(hasA?'・部分有現貨':'')+'</div><div class="pr"><b>'+fmt(mn)+(mx>mn?'～'+fmt(mx):'')+'</b></div><button class="add'+(sel?' sel':'')+'">'+(sel?'已選 '+sel+' 件・修改':'選擇規格')+'</button></div></div>'}
function vrow(y){const A=y.alt?byK(y.alt):null,im=y.img?'<img class="zm" data-z="'+esc(y.k)+'" src="'+esc(y.img)+'">':'';
  if(A)return '<div class="vg"><div class="vh">'+im+'<b>'+esc(y._v)+'</b></div>'+opt(y,"⏳ 要等・較便宜","向日本訂貨・"+step(y)+" 件起")+opt(A,"⚡ 現貨・馬上出",(A.st&&A.st.indexOf("較少")>=0?"庫存較少・":"")+step(A)+" 件起")+'</div>';
  return '<div class="row vrow" data-k="'+esc(y.k)+'">'+im+'<div class="t">'+esc(y._v)+'<br><small>'+fp(y)+'・'+(y.box?"整盒 "+y.box+" 個":step(y)+" 件起")+(y.sh?"・"+esc(y.sh):"")+'</small></div>'+qtyBox(y,cart[y.k]||0)+'</div>'}
let LB=null;
function openLB(L,i){LB={L,i};$("#lb").classList.add("on");showLB()}
function showLB(){const x=LB.L[LB.i];$("#lbi").src=x.img;$("#lbt").textContent=(x._v&&x._f?x._fb+"／"+x._v:x.n)+(LB.L.length>1?"（"+(LB.i+1)+"/"+LB.L.length+"）":"");$("#lbp").style.visibility=$("#lbn").style.visibility=LB.L.length>1?"visible":"hidden"}
async function saveLB(){const x=LB.L[LB.i],nm=((x._v&&x._f?x._fb+"_"+x._v:x.n)||"zoare").split("").map(c=>'/:*?"<>| '.indexOf(c)>=0||c.charCodeAt(0)===92?"_":c).join("").slice(0,60)+".jpg";
  try{const b=await fetch(x.img,{mode:"cors"}).then(r=>{if(!r.ok)throw 0;return r.blob()});const f=new File([b],nm,{type:b.type||"image/jpeg"});
    if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.share({files:[f]});return}
    const u=URL.createObjectURL(b),a=document.createElement("a");a.href=u;a.download=nm;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000)
  }catch(e){if(e&&e.name==="AbortError")return;window.open(x.img,"_blank")}}
$("#lbc").onclick=()=>$("#lb").classList.remove("on");$("#lb").onclick=e=>{if(e.target.id==="lb")$("#lb").classList.remove("on")};
$("#lbp").onclick=()=>{LB.i=(LB.i-1+LB.L.length)%LB.L.length;showLB()};$("#lbn").onclick=()=>{LB.i=(LB.i+1)%LB.L.length;showLB()};$("#lbs").onclick=()=>{$("#lb").classList.remove("on");const p=byK("PACK|WEEK");if(p)openItem(p)};document.addEventListener("contextmenu",e=>{if(e.target.tagName==="IMG")e.preventDefault()});
document.addEventListener("click",e=>{const z=e.target.closest&&e.target.closest("img.zm");if(z){e.stopPropagation();const y=byK(z.dataset.z);if(!y)return;if(z.closest("#grid")&&!y._f&&!y.mem&&inPool(y.m)){openOne(y);return}const L=y._f&&FAM[y._f]?FAM[y._f]:[y];openLB(L,Math.max(0,L.indexOf(y)))}},true);
let VK=null,VI=0,VM="",VP=0,AIX={};const AIB="https://raw.githubusercontent.com/Gg86384577/zoare-images/main/ai/";
function cov(x){return x.ai||x.img}
function leftAmt(m,show){const p=POOL.pct[m]||0;return Math.max(0,Math.round(show*(100-p)/100/100)*100)}
function modeCard(md,on,ttl,y,m,show){const p=POOL.pct[m]||0;return '<div class="oc'+(on?' on':'')+'" data-vm="'+md+'"><div class="o1">'+ttl+'</div><div class="o2">'+fmt(price(y))+'</div><div class="o3">'+step(y)+' 個起</div><div class="pb2"><i style="width:'+p+'%"></i></div><div class="o4">'+(p>=100?'已湊滿，準備叫貨':'廠商湊單還差 '+fmt(leftAmt(m,show))+'（不是價格）')+'</div></div>'}
function vRefresh(k){document.querySelectorAll('#grid .card[data-g="'+CSS.escape(k)+'"]').forEach(el=>{const x=byK(el.dataset.r);if(x)el.outerHTML=card(x)})}
function vClose(){const k=VK;VK=null;$("#panel").classList.remove("vmode");$("#sheet").classList.remove("on");if(k)vRefresh(k)}
function openVar(k,i){const L=FAM[k];if(!L)return;VK=k;VI=i!=null?i:Math.max(0,L.findIndex(y=>cart[y.k]||(y.alt&&cart[y.alt])));
  const ps=L.map(price),mn=Math.min(...ps),mx=Math.max(...ps);
  $("#panel").classList.add("vmode");
  $("#panel").innerHTML='<div class="vtop"><button class="vx" id="vx">×</button></div><div class="vhero" id="vhero"></div><div class="vinfo"><div class="vpr" id="vpr"></div><div class="vtt">'+esc(L[0]._fb)+'</div><div class="vb">'+esc(L[0].b)+'</div></div><div class="vsec"><div class="vh2">款式<span>共 '+L.length+' 款</span></div><div class="vgrid" id="vgrid"></div></div><div class="vdet" id="vdet"></div>'+mfStrip(L[0])+'<div class="vbar"><div id="vsum"></div><button class="go" id="vok">選好了</button></div>';
  $("#sheet").classList.add("on");$("#panel").scrollTop=0;$("#vx").onclick=vClose;$("#vok").onclick=vClose;
  VM="";VP=0;$("#vhero").onclick=e=>{const t=e.target.closest("[data-vp]");if(!t)return;e.stopPropagation();VP=+t.dataset.vp;renderVar()};$("#vdet").onclick=e=>{const t=e.target.closest("[data-vm]");if(!t)return;VM=t.dataset.vm;renderVar()};
  $("#vgrid").onclick=e=>{const t=e.target.closest("[data-vi]");if(!t)return;VI=+t.dataset.vi;VM="";VP=0;renderVar();const d=$("#vdet");if(d)d.scrollIntoView({behavior:"smooth",block:"nearest"})};
  if(L.length===1)$("#vgrid").parentNode.style.display="none";
  renderVar()}
function renderVar(){const L=FAM[VK];if(!L)return;const y=L[VI]||L[0],A=y.alt?byK(y.alt):null;
  const GI=y.ai?[]:(y.gi||[]);if(!y.ai&&!GI.length)VP=0;if(VP>GI.length)VP=0;
  $("#vhero").className="vhero"+(y.ai&&!VP?" hasai":"");
  $("#vhero").innerHTML=(y.ai&&!VP?'<img src="'+esc(y.ai)+'" alt="">':(GI.length&&VP?'<img src="'+esc(GI[VP-1])+'" alt="">':(y.img?'<img class="zm" data-z="'+esc(y.k)+'" src="'+esc(y.img)+'" alt="">':'')))+(GI.length?'<div class="vps">'+[y.img].concat(GI).map((u,i)=>'<button data-vp="'+i+'" class="'+(VP===i?"on":"")+'" aria-label="第 '+(i+1)+' 張圖"><img src="'+esc(u)+'" alt=""></button>').join("")+'</div>'+(VP?'':'<span class="vz">🔍 點圖放大</span>'):y.ai?'<div class="vps"><button data-vp="0" class="'+(VP?'':'on')+'"><img src="'+esc(y.ai)+'" alt=""></button><button data-vp="1" class="'+(VP?'on':'')+'"><img src="'+esc(y.img)+'" alt=""><i>實拍</i></button></div>':'<span class="vz">🔍 點圖放大</span>');
  $("#vgrid").innerHTML=L.map((z,i)=>{const n=(cart[z.k]||0)+(z.alt?cart[z.alt]||0:0)+(z.su?cart[z.k+"|S"]||0:0);return '<div class="vt'+(i===VI?' on':'')+'" data-vi="'+i+'"><div class="vti">'+(z.img?'<img loading="lazy" src="'+esc(z.img)+'" alt="">':'')+(n?'<b>'+n+'</b>':'')+(z.alt?'<i>日本現貨</i>':'')+'</div><div class="vtn">'+esc(z._v)+'</div><div class="vtp'+(IQ(z)?' inqt':'')+'">'+fp(z)+'</div></div>'}).join("");
  const sub=y.box?"整盒 "+y.box+" 個・只能整盒訂":step(y)+" 件起";
  const S=sgOf(y);
  if(S&&!VM)VM=cart[y.k]&&!cart[S.k]?"box":"sg";
  const cur=S&&VM==="sg"?S:y;
  $("#vpr").innerHTML=IQ(cur)?'<span class="inqt">私訊詢價</span>':'<small>NT$</small>'+price(cur).toLocaleString()+(TIER()!=="vip"&&cur.v<cur.g?'<span>VIP '+fmt(cur.v)+'</span>':'');
  if(S){$("#vdet").innerHTML='<div class="vdn">'+esc(y._v)+'</div>'+pzLine(y)+'<div class="vh3">叫貨方式</div><div class="two">'+modeCard("box",VM==="box","整箱",y,y.m,30000)+modeCard("sg",VM==="sg","少量",S,S.m,10000)+'</div><div class="op oq1" data-k="'+esc(cur.k)+'">'+qtyBox(cur,cart[cur.k]||0)+'</div>'}
  else $("#vdet").innerHTML='<div class="vdn">'+esc(y._v)+'</div>'+pzLine(y)+'<div class="vdm">'+esc(sub)+'</div>'+(IQ(y)?'<div class="inqn">這款還沒有公布批發價，不能直接下單。請點下方「私訊 LINE 詢價」，我們用官方 LINE @475fizio 回覆您 💬</div>':'')+(y.mem?'':mfB(y))+(A?opt(y,"⏳ 要等・較便宜","向日本訂貨・"+step(y)+" 件起")+opt(A,"⚡ 現貨・馬上出",(A.st&&A.st.indexOf("較少")>=0?"庫存較少・":"")+step(A)+" 件起"):'<div class="op" data-k="'+esc(y.k)+'"><div class="ol"><b>'+(IQ(y)?"價格":esc(TN[TIER()])+"價")+'</b><small>'+(!IQ(y)&&TIER()!=="vip"&&y.v<y.g?"VIP 會員 "+fmt(y.v):"&nbsp;")+'</small></div><div class="opr'+(IQ(y)?' inqt':'')+'">'+fp(y)+'</div>'+qtyBox(y,cart[y.k]||0)+'</div>');
  let n=0,amt=0;L.forEach(z=>[z.k,z.alt,z.su?z.k+"|S":null].forEach(k=>{if(k&&cart[k]){const w=byK(k);if(w){n+=cart[k];amt+=price(w)*cart[k]}}}));
  $("#vsum").innerHTML=n?'這款已選 <b>'+n+'</b> 件<br><small>'+fmt(amt)+'</small>':'<small>選好款式，按「加入」</small>'}
document.addEventListener("click",e=>{if(e.target.closest("[data-k]"))return;const g=e.target.closest("#grid [data-g]");if(g)openVar(g.dataset.g)});
function opt(y,lab,sub){return '<div class="op" data-k="'+esc(y.k)+'"><div class="ol"><b>'+lab+'</b><small>'+esc(sub)+'</small></div><div class="opr'+(IQ(y)?' inqt':'')+'">'+fp(y)+'</div>'+qtyBox(y,cart[y.k]||0)+'</div>'}
function card(x){
  if(!x.mem)return ncard(x);
  if(x._f&&FAM[x._f])return gcard(x);
  const A=x.alt&&!x.hid?byK(x.alt):null;
  if(A){const tg=[dlTxt(x.dl)].filter(Boolean).join("｜");
    return '<div class="card" data-k="'+esc(x.k)+'"><div class="ph">'+pz(x)+(x.img?'<img loading="lazy" src="'+esc(x.img)+'" alt="">':'')+'</div><div class="bd"><div class="bn">'+esc(x.b)+'</div>'+mfB(x)+'<div class="nm">'+esc(x.n)+'</div>'+(tg?'<div class="tag">'+esc(tg)+'</div>':'')+
    '<div class="opts"><div class="oh">請選擇要等還是要現貨 👇</div>'+opt(x,"⏳ 要等・較便宜","向日本訂貨・"+step(x)+" 件起")+opt(A,"⚡ 現貨・馬上出",(A.st&&A.st.indexOf("較少")>=0?"庫存較少・":"")+step(A)+" 件起")+'</div></div></div>'}
  const p=price(x),q=cart[x.k]||0;
  const tags=[x.box?("整盒 "+x.box+" 個・只能整盒訂"):(!x.mem?step(x)+" 件起":""),x.mem?"":dlTxt(x.dl),x.st&&/庫存較少|洽詢|請洽/.test(x.st)?x.st.replace(/^.*・/,""):""].filter(Boolean).join("｜");
  return '<div class="card" data-k="'+esc(x.k)+'"><div class="ph">'+pz(x)+(x.img?'<img class="zm" data-z="'+esc(x.k)+'" loading="lazy" src="'+esc(x.img)+'" alt="">':'<span style="color:#aaa;font-size:12px">圖片準備中</span>')+'</div><div class="bd"><div class="bn">'+esc(x.b)+'</div>'+mfB(x)+'<div class="nm">'+esc(x.n)+'</div>'+(tags?'<div class="tag">'+esc(tags)+'</div>':'')+
  '<div class="pr"><b'+(IQ(x)?' class="inqt"':'')+'>'+(IQ(x)?fp(x):fmt(p))+'</b>'+(TIER()==="vip"&&x.v<x.g?'<s>'+fmt(x.g)+'</s>':'')+(x.box?'<span style="font-size:11px;color:#888">／個</span>':'')+'</div>'+qtyBox(x,q)+'</div></div>';
}
let POOL={pct:{}};
const PZ_LEG='<div style="margin-top:6px;font-size:11.5px;line-height:1.6"><span style="background:#1f9d63;color:#fff;border-radius:999px;padding:1px 7px;font-weight:800">日本現貨</span> 日本廠商有庫存，湊單達標就能馬上向日本叫貨<br><span style="background:#7b5cd6;color:#fff;border-radius:999px;padding:1px 7px;font-weight:800">日本預購</span> 可以先下單叫貨，要到標示的時間日本才會出貨<br>※ 都不是台灣現貨，標「日本」的從日本叫進來、標「中國」「韓國」的從當地寄出</div>';
function CO(x){return x&&x.o==="cn"?"中國":x&&x.o==="kr"?"韓國":"日本"}
function pre(x){if(x.mem)return null;const C=CO(x),sh=x.sh||"";if(/^(預計|下一批)/.test(sh))return{p:1,c:C,t:C+"預購",d:sh.replace(/^預計\s*/,"").replace(/到貨|發售/,C+"出貨")};if(/預購/.test(x.st||""))return{p:1,c:C,t:C+"預購",d:C+"出貨時間待確認"};return{p:0,c:C,t:C+"現貨",d:""}}
function pzNow(C){return C+"現貨・從"+C+"寄出"}
function pz(x){if(x.clr)return '<span class="pz clr">🔥 跳樓大拍賣・限量</span>';const r=pre(x);return r?'<span class="pz '+(r.p?'pre':'now')+'">'+(r.p?r.t+'｜'+esc(r.d):pzNow(r.c))+'</span>':''}
function pzF(L){if(L[0]&&L[0].clr)return pz(L[0]);const rs=L.map(pre).filter(Boolean);if(!rs.length)return"";const C=rs[0].c,ps=rs.filter(r=>r.p);if(!ps.length)return'<span class="pz now">'+pzNow(C)+'</span>';const ds=[...new Set(ps.map(r=>r.d))];return'<span class="pz pre">'+(ps.length<rs.length?'部分'+C+'預購':C+'預購｜'+esc(ds.length===1?ds[0]:"依款式"))+'</span>'}
function PZ_NOW_T(C){return C==="中國"||C==="韓國"?C+"現貨：供應商有庫存，付款後從"+C+"出貨（不是台灣現貨，到台灣約 1～2 週）":"日本現貨：日本廠商有庫存，湊單達標就能馬上向日本叫貨（不是台灣現貨，湊滿後約 2～3 週到台灣）"}
function PZ_PRE_T(C){return C+"預購：現在就能先下單叫貨，但要到標示的時間"+C+"廠商才會出貨（不是台灣現貨）"}
function pzLine(x){if(x.clr)return '<div class="pzd" style="background:#e0362c">🔥 跳樓大拍賣・限量'+(x.left!=null?'・剩 '+x.left+' 件':'')+'</div><div style="font-size:11.5px;color:#6b6f75;margin:0 0 4px">專區商品隨意搭配滿 20 件就能直接批發，不用會員、不用湊單；數量有限，售完為止</div>';const r=pre(x);return r?'<div class="pzd" style="background:'+(r.p?'#7b5cd6':'#1f9d63')+'">'+(r.p?r.t+'｜'+esc(r.d):pzNow(r.c))+'</div><div style="font-size:11.5px;color:#6b6f75;margin:0 0 4px">'+(r.p?PZ_PRE_T(r.c):PZ_NOW_T(r.c))+'</div>':''}
function inPool(m){const p=POOL.pct[m]||0;return !!m&&p>0&&p<100}
function pinSort(L){if(!Object.keys(POOL.pct||{}).length)return L;const a=[],b=[];L.forEach(x=>(!x.mem&&inPool(x.m)?a:b).push(x));a.sort((x,y)=>(POOL.pct[y.m]||0)-(POOL.pct[x.m]||0));return a.concat(b)}
function poolBar(){let el=document.getElementById("poolbar");if(!el){el=document.createElement("div");el.id="poolbar";$("#grid").parentNode.insertBefore(el,$("#info"))}
  const show=(brand==="新品上架"||brand==="全部")&&!$("#q").value.trim();const ms=Object.keys(POOL.pct||{}).filter(inPool).sort((a,b)=>POOL.pct[b]-POOL.pct[a]);
  if(!show||!ms.length){el.innerHTML="";el.style.display="none";return}
  el.style.display="block";el.innerHTML='<div class="pl"><b>🔥 快湊滿</b><div class="ps">'+ms.map(m=>{const sg=m.indexOf("少量・")===0,v=sg?ALL.find(x=>x.sg&&x.m===m):null,it=sg?(v&&byK(v.base)):ALL.find(x=>!x.hid&&!x.mem&&x.img&&x.m===m);if(sg&&!it)return"";return '<span '+(sg?'data-open="'+esc(it.k)+'"':'data-mf="'+esc(m)+'"')+'>'+(it&&it.img?'<img loading="lazy" src="'+esc(it.img)+'" alt="">':'')+esc(sg?String(it.n).slice(0,12):m)+'<em>湊單差 $'+leftAmt(m,sg?10000:30000).toLocaleString()+'</em></span>'}).join("")+'</div></div>'}
function mfStrip(x){if(!x||x.mem||!inPool(x.m))return"";const p=POOL.pct[x.m],tot=grp(ALL.filter(y=>!y.hid&&y.m===x.m)).length;const L=grp(ALL.filter(y=>!y.hid&&y.m===x.m&&y.img&&!(x._f&&y._f===x._f)&&y.k!==x.k));if(!L.length)return"";
  return '<div class="vsec"><div class="vh2">🏭 同廠商一起湊・還差 '+(100-p)+'%<span>'+esc(x.m)+'</span></div><div style="display:flex;gap:8px;overflow-x:auto;padding-bottom:6px">'+L.slice(0,20).map(y=>'<div data-open="'+esc(y.k)+'" style="flex:0 0 96px;cursor:pointer"><div style="height:96px;border-radius:10px;background:#f6f6f6;display:flex;align-items:center;justify-content:center;overflow:hidden"><img loading="lazy" src="'+esc(y.img)+'" style="max-width:100%;max-height:100%" alt=""></div><div style="font-size:11px;line-height:1.3;height:2.6em;overflow:hidden;margin-top:4px">'+esc(y._f&&FAM[y._f]?y._fb:y.n)+'</div><div style="font-size:12px;font-weight:700">'+fp(y)+(!IQ(y)&&y._f&&FAM[y._f]&&FAM[y._f].length>1?' 起':'')+'</div></div>').join("")+'</div><button class="go" data-mf="'+esc(x.m)+'" style="width:100%;margin-top:6px">看這家全部 '+tot+' 款，一起湊 →</button></div>'}
function openOne(y){const k="1:"+y.k;FAM[k]=[y];if(!y._v)y._v=y.n;y._fb=y.n;openVar(k,0)}
function openItem(y){if(!y)return;if(document.body.classList.contains("gate")){location.href="/shop/login";return}if(y._f&&FAM[y._f])openVar(y._f);else openOne(y)}
document.addEventListener("click",e=>{const t=e.target.closest&&e.target.closest("[data-open]");if(t){e.stopPropagation();e.preventDefault();openItem(byK(t.dataset.open));return}
  const n=e.target.closest&&e.target.closest("#grid .card[data-k] .nm");if(n){const y=byK(n.closest(".card").dataset.k);if(y&&!y.mem&&inPool(y.m))openOne(y)}},true);
function mfB(x){if(!x.m||x.mem||x.clr)return"";const p=POOL.pct[x.m]||0;return '<div class="mf" data-mf="'+esc(x.m)+'"><span><b>'+esc(x.m)+'</b></span><span class="pb"><i style="width:'+p+'%"></i></span><span class="pp">'+p+'%</span></div><div class="mg"><span class="ml">湊滿約 NT$30,000 叫貨・</span>還差 '+Math.max(0,100-p)+'%</div>'}
function goMf(m){if(VK)vClose();$("#sheet").classList.remove("on");brand="廠商:"+m;$("#q").value="";document.querySelectorAll(".chip,.cat").forEach(c=>c.classList.remove("on"));filter();scrollTo(0,0)}
document.addEventListener("click",e=>{const t=e.target.closest&&e.target.closest("[data-mf]");if(!t)return;e.stopPropagation();e.preventDefault();goMf(t.dataset.mf)},true);
function unit(x){return x.mem?1:Number(x.box)||Number(x.moq)||3}
function fixQ(x,q){q=Math.floor(Number(q)||0);if(q<=0)return 0;const u=unit(x),m=step(x);return Math.max(m,Math.ceil(q/u)*u)}
let TT=null;function toast(t){let el=document.getElementById("toast");if(!el){el=document.createElement("div");el.id="toast";el.className="toast";document.body.appendChild(el)}el.textContent=t;el.classList.add("on");clearTimeout(TT);TT=setTimeout(()=>el.classList.remove("on"),2600)}
function step(x){if(x.mem)return 1;return Number(x.box)||Number(x.moq)||3}
function qtyBox(x,q){if(IQ(x))return '<a class="add inqb" href="'+LU+'" target="_blank" rel="noopener">私訊 LINE 詢價</a>';return q?'<div class="qty"><button data-a="-">−</button><input inputmode="numeric" value="'+q+'"><button data-a="+">＋</button></div>':'<button class="add" data-a="add">加入（'+step(x)+' 件）</button>'}
function page(){
  const part=VIEW.slice(shown,shown+40);shown+=part.length;
  const isNew=VIEW===NEWV;
  $("#grid").insertAdjacentHTML("beforeend",part.map(x=>{let h="";if(isNew&&(x.ad||"")!==lastAd){lastAd=x.ad||"";h='<div class="dsep">'+(lastAd?"📅 "+(+lastAd.slice(5,7))+"/"+(+lastAd.slice(8,10))+" 上架":"更早上架的商品")+'</div>'}return h+card(x)}).join("")||(shown?"":'<div class="empty">找不到商品，換個關鍵字試試～</div>'));
  $("#more").hidden=shown>=VIEW.length;
}
$("#more").onclick=page;
window.addEventListener("scroll",()=>{if(!$("#more").hidden&&innerHeight+scrollY>document.body.offsetHeight-600)page()});
let BYK=null;const byK=k=>BYK?BYK.get(k):ALL.find(x=>x.k===k);
function setQ(k,q){if(IQ(byK(k)))return;const t0=TIER();q=Math.max(0,Math.floor(q)||0);{const cx=byK(k);if(cx&&cx.clr&&cx.left!=null&&q>cx.left){q=cx.left;toast(cx.left?"這款只剩 "+cx.left+" 件":"這款已售完")}}if(q)cart[k]=q;else delete cart[k];save();bar();if(VK)setTimeout(renderVar,0);
  if(TIER()!==t0){let ch=0;for(const kk in cart){const y=byK(kk);if(y&&!y.mem){const f=fixQ(y,cart[kk]);if(f!==cart[kk]){cart[kk]=f;ch++}}}if(ch){save();bar();toast("身分改變，已自動調整 "+ch+" 款的數量為起批數的倍數")}document.querySelectorAll('#grid .card').forEach(el=>{const x=byK(el.dataset.k||el.dataset.r);if(x)el.outerHTML=card(x)});document.querySelectorAll('#panel .vrow[data-k],#panel .op[data-k]').forEach(el=>{const y=byK(el.dataset.k),b=el.querySelector(".qty,.add");if(y&&b)b.outerHTML=qtyBox(y,cart[y.k]||0)});return}
  document.querySelectorAll('#grid [data-k="'+CSS.escape(k)+'"],#panel .vrow[data-k="'+CSS.escape(k)+'"],#panel .op[data-k="'+CSS.escape(k)+'"]').forEach(el=>{if(el.classList.contains("card")&&el.querySelector(".op"))return;const b=el.querySelector(".qty,.add");if(b)b.outerHTML=qtyBox(byK(k),q)})}
document.addEventListener("click",e=>{
  const a=e.target.dataset.a;if(!a)return;const c=e.target.closest("[data-k]");if(!c)return;const k=c.dataset.k,x=byK(k),q=cart[k]||0,u=unit(x);
  if(a==="add")setQ(k,step(x));else if(a==="+")setQ(k,q?fixQ(x,q+u):step(x));else if(a==="-")setQ(k,q-u<step(x)?0:q-u);
  if(c.classList.contains("row")&&!c.classList.contains("vrow"))renderCart();
});
document.addEventListener("change",e=>{if(e.target.matches(".qty input")){const c=e.target.closest("[data-k]"),x=byK(c.dataset.k),raw=Math.floor(Number(e.target.value)||0),f=fixQ(x,raw);if(f!==raw&&raw>0)toast("這款要 "+step(x)+" 件起、以 "+unit(x)+" 件為單位，已調整為 "+f+" 件");setQ(c.dataset.k,f);e.target.value=f||"";if(c.classList.contains("row")&&!c.classList.contains("vrow"))renderCart()}});
function lines(){return Object.keys(cart).map(k=>{const x=byK(k);return x&&!IQ(x)&&{x,q:cart[k],sub:price(x)*cart[k]}}).filter(Boolean)}
function bar(){const L=lines(),n=L.reduce((a,l)=>a+l.q,0),t=L.reduce((a,l)=>a+l.sub,0);
  $("#sum").innerHTML=n?L.length+" 款 "+n+" 件　<b>"+fmt(t)+"</b>":"購物車是空的";const hc=$("#hcn");hc.hidden=!L.length;hc.textContent=L.length}
function notes(L){const t=TIER(),out=[],cq=L.filter(l=>l.x.clr).reduce((a,l)=>a+l.q,0);if(cq)out.push(cq<20?"🔥 跳樓大拍賣：專區商品隨意搭配要滿 20 件（目前 "+cq+" 件，還差 "+(20-cq)+" 件）":"🔥 跳樓大拍賣：已滿 20 件 ✅ 沒有其他規則，數量有限售完為止");L=L.filter(l=>!l.x.clr);const total=L.filter(l=>!l.x.mem).reduce((a,l)=>a+l.q,0);
  L.forEach(({x,q})=>{if(x.mem)return;const mq=step(x);if(x.box&&q%x.box)out.push(x.n+"：整盒商品請以 "+x.box+" 的倍數訂購");else if(q<mq)out.push(x.n+"："+(t==="vip"?"VIP 會員":t==="none"?"非會員":"一般會員")+"這款 "+mq+" 件起")});
  if(t==="member"&&total>0&&total<21)out.push("一般會員整張訂單混批合計需 21 件（目前 "+total+" 件，還差 "+(21-total)+" 件）");
  if(t==="none"){const amt=L.filter(l=>!l.x.mem).reduce((a,l)=>a+l.sub,0);if(amt>0&&amt<3000)out.push("非會員：每款照起批數（很多款 2～3 件），整張訂單滿 NT$3,000 就能下單（目前 "+fmt(amt)+"，還差 "+fmt(3000-amt)+"）")}
  if(total>0){const ms=[...new Set(L.filter(l=>!l.x.mem&&l.x.m).map(l=>l.x.m))];const m1=ms.filter(m=>m.indexOf("少量・")!==0),m2=ms.filter(m=>m.indexOf("少量・")===0);if(m1.length)out.push("整箱：同一廠商的已付款訂單湊滿約 NT$30,000 就向日本叫貨，先付款先寄（"+m1.map(m=>m+" 目前 "+(POOL.pct[m]||0)+"%").join("、")+"，付款後會加進進度）");if(m2.length)out.push("少量：每一款自己湊，這款的已付款訂單滿約 NT$10,000 就叫貨（"+m2.map(m=>m.slice(3)+" 目前 "+(POOL.pct[m]||0)+"%").join("、")+"）")}return out}
$("#hcart").onclick=$("#openCart").onclick=()=>{renderCart();$("#sheet").classList.add("on")};
$("#openOrders").onclick=openOrders;
function left(dl){const m=dl.match(/(\\d{4})-(\\d{1,2})-(\\d{1,2})(?:\\s+(\\d{1,2}):(\\d{2}))?/);if(!m)return"";const t=Date.UTC(+m[1],+m[2]-1,+m[3],(m[4]?+m[4]:23)-8,m[5]?+m[5]:59)-Date.now();if(t<0)return"已結單";const d=Math.floor(t/864e5),h=Math.floor(t%864e5/36e5);return d?"剩 "+d+" 天 "+h+" 小時":"剩 "+h+" 小時"}
async function openNews(){$("#panel").classList.remove("vmode");VK=null;
  $("#panel").innerHTML='<h2>新品上線<button class="x" id="nx">×</button></h2><div class="empty">載入中…</div>';$("#sheet").classList.add("on");$("#nx").onclick=()=>$("#sheet").classList.remove("on");
  try{const r=await fetch("/shop/news").then(r=>r.json());
    const th=ks=>'<div class="th">'+ks.map(k=>byK(k)).filter(x=>x&&x.img).map(x=>'<img loading="lazy" src="'+esc(x.img)+'">').join("")+'</div>';
    let h='';
    if(r.ann.length)h+='<div class="nsec"><h3>📢 最新公告</h3>'+r.ann.map(a=>'<div class="ann"><small>'+esc(a.d)+'</small>'+esc(a.t)+'</div>').join("")+'</div>';
    if(r.dl.length)h+='<div class="nsec"><h3>⏰ 即將結單</h3>'+r.dl.map(g=>'<div class="ng"><div class="t"><span>'+esc(g.b)+'　'+g.n+' 款</span><small class="cd">'+esc(left(g.dl))+'</small></div><div style="font-size:12px;color:#6b6f75">結單日 '+esc(g.dl.split("（")[0])+'</div>'+th(g.ks)+'<button data-go="'+esc(g.b)+'">去看看</button></div>').join("")+'</div>';
    if(r.fresh.length)h+='<div class="nsec"><h3>🆕 最新上架</h3>'+r.fresh.map(g=>'<div class="ng"><div class="t"><span>'+esc(g.b)+'</span><small>'+esc(g.ad.slice(5).replace("-","/"))+' 上架・'+g.n+' 款</small></div>'+th(g.ks)+'<button data-go="'+esc(g.b)+'">去看看</button></div>').join("")+'</div>';
    if(r.restockCount)h+='<div class="nsec"><h3>🔁 再販商品</h3><div class="ng"><div class="t"><span>再販預定 '+r.restockCount+' 款</span></div><button data-q="再販">去看看</button></div></div>';
    $("#panel").innerHTML='<h2>新品上線<button class="x" id="nx">×</button></h2>'+(h||'<div class="empty">目前沒有新的動態喔</div>');
    $("#nx").onclick=()=>$("#sheet").classList.remove("on");
    $("#panel").querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>{brand=b.dataset.go;$("#q").value="";document.querySelectorAll(".chip[data-b]").forEach(c=>c.classList.toggle("on",c.dataset.b===brand));filter();$("#sheet").classList.remove("on");scrollTo(0,0)});
    $("#panel").querySelectorAll("[data-q]").forEach(b=>b.onclick=()=>{brand="全部";$("#q").value=b.dataset.q;document.querySelectorAll(".chip[data-b]").forEach(c=>c.classList.toggle("on",c.dataset.b==="全部"));filter();$("#sheet").classList.remove("on");scrollTo(0,0)});
  }catch(e){$("#panel").querySelector(".empty").textContent="載入失敗，請稍後再試"}
}
const STC={"待付款":"s1","已回報匯款":"s2","待確認":"s1","已付款":"s2","已出貨":"s3","已取消":"s4"};
async function openOrders(){$("#panel").classList.remove("vmode");VK=null;
  if(ME&&ME.guest){$("#panel").innerHTML='<h2>訂單查詢<button class="x" id="ox">×</button></h2><div class="empty">登入後才看得到你的訂單<br><a href="/shop/login" style="display:inline-block;margin-top:10px;background:#06c755;color:#fff;padding:8px 18px;border-radius:999px;text-decoration:none;font-weight:700">用 LINE 登入</a></div>';$("#sheet").classList.add("on");$("#ox").onclick=()=>$("#sheet").classList.remove("on");return}
  $("#panel").innerHTML='<h2>訂單查詢<button class="x" id="ox">×</button></h2><div class="empty">載入中…</div>';$("#sheet").classList.add("on");$("#ox").onclick=()=>$("#sheet").classList.remove("on");
  try{const r=await fetch("/shop/orders?t="+encodeURIComponent(T)).then(r=>r.json());if(!r.ok)throw 0;
    const body=r.orders.length?r.orders.map(o=>'<div class="ord"><div class="hd"><span>'+esc(o.id)+'</span><span class="st '+(STC[o.status]||"")+'">'+esc(o.status)+'</span></div>'+
      '<div style="color:#6b6f75;font-size:12.5px">'+esc(o.at)+'｜'+o.qty+' 件｜'+esc(o.tier)+'價</div><div>合計 <b>'+fmt(o.total)+'</b></div>'+((o.mst||[]).length&&o.status!=="已取消"&&(o.status!=="已出貨"||o.mst.length>1)?'<div class="mst">'+o.mst.map(z=>'<div>🏭 '+esc(z.m)+'：'+esc(z.s)+'</div>').join("")+'</div>':'')+
      (o.paid5?'<div style="font-size:12.5px">後五碼：'+esc(o.paid5)+'</div>':'')+(o.track?'<div style="font-size:12.5px">🚚 物流單號：<b>'+esc(o.track)+'</b></div>':'')+
      (o.status==="待付款"&&(o.pay==="LINE Pay"?r.linepay:r.bank)?'<div class="warn" style="margin-top:8px">'+(o.pay==="LINE Pay"?"💚 LINE Pay 付款資料":"🏦 轉帳資料")+'<br>'+payHTML(o.pay==="LINE Pay"?r.linepay:r.bank,o.pay==="LINE Pay").replace(/\\n/g,"<br>").replace(/<\\/?pre>/g,"")+'<br>付款後請在 LINE 傳'+(o.pay==="LINE Pay"?"「付款截圖」":"「後五碼」和「轉帳截圖」")+'</div>':'')+
      '<details><summary>查看明細與收件資料</summary><ul>'+o.lines.map(l=>'<li'+(l.sh?' style="color:#999"':'')+'>'+(l.img?'<img class="oim" src="'+esc(l.img)+'" loading="lazy">':'')+'<span style="flex:1">'+(l.sh?'✅ <s>':'')+esc(l.n)+' ×'+l.q+(l.sh?'</s> 已出貨':'')+'</span><span>'+fmt(l.sub)+'</span></li>').join("")+'</ul>'+
      '<div style="font-size:12.5px;margin-top:6px;color:#444">收件人：'+esc(o.form.name)+'　'+esc(o.form.phone)+'<br>寄送：'+esc(o.form.ship)+'　'+esc(o.form.addr)+(o.form.note?'<br>備註：'+esc(o.form.note):'')+'</div></details></div>').join("")
      :'<div class="empty">還沒有訂單喔</div>';
    $("#panel").innerHTML='<h2>訂單查詢<button class="x" id="ox">×</button></h2>'+body+'<p style="font-size:12px;color:#6b6f75;margin-top:12px;text-align:center">有問題直接在 LINE 跟我們說喔</p>';
    $("#ox").onclick=()=>$("#sheet").classList.remove("on");
  }catch(e){$("#panel").innerHTML='<h2>訂單查詢<button class="x" onclick="sheet.classList.remove(\\'on\\')">×</button></h2><div class="empty">載入失敗，請稍後再試</div>'}
}
$("#sheet").onclick=e=>{if(e.target.id==="sheet"){if(VK)vClose();else $("#sheet").classList.remove("on")}};
let form={};try{form=JSON.parse(localStorage.getItem("zo_form")||"{}")}catch(e){}
let CPSEL="";
const CST={"可使用":"#1f6b33","付款後生效":"#8a5a00","已使用":"#888","已過期":"#888","已失效":"#888"};
function cpCard(c){return '<div class="cp'+(c.status==="可使用"||c.status==="付款後生效"?'':' off')+'"><div class="cpa">NT$'+c.amt+'</div><div class="cpt"><b>'+esc(c.name)+' 折抵券</b><br><small>訂單滿 NT$'+c.min.toLocaleString()+' 可用・有效到 '+esc(c.exp.slice(5).replace("-","/"))+'</small><br><span style="color:'+(CST[c.status]||"#888")+';font-weight:700;font-size:12px">'+esc(c.status==="付款後生效"?"⏳ 訂單 "+c.src+" 付款後生效":c.status==="已使用"?"已使用（"+c.used+"）":c.status)+'</span></div></div>'}
function campLine(){const C=ME&&ME.camp;if(!C)return"";const tl=C.tiers.slice().reverse().map(t=>"滿 $"+t[0].toLocaleString()+" 送 $"+t[1].toLocaleString()).join("・");return '<div class="camp">🎀 <b>'+esc(C.name)+'</b>（'+C.from.slice(5).replace("-","/")+'～'+C.to.slice(5).replace("-","/")+'）<br>'+esc([].concat(C.cat).join('、'))+'商品不用整箱，訂單達指定金額就送：'+tl+'<br><small>付款後生效，30 天內下次訂購使用，訂單滿券面 5 倍可折抵</small></div>'}
function scLine(c){if(!c||(!c.quota.dom&&!c.quota.intl))return"🚚 加入會員每月送運費券（一般會員 5 張國內、VIP 10 張國內＋10 張國際）";return"🚚 本月運費券：國內 "+c.dom+"/"+c.quota.dom+" 張"+(c.quota.intl?"、國際 "+c.intl+"/"+c.quota.intl+" 張":"")+"，出貨時自動折抵"}
function openCoupons(){$("#panel").classList.remove("vmode");VK=null;const L=(ME.coupons||[]);
  $("#panel").innerHTML='<h2>我的優惠券<button class="x" id="cpx">×</button></h2>'+'<div class="camp" style="background:#f4f1ea;border-color:#e2d9c2;color:#3a3a3a"><b>'+esc(scLine(ME.sc))+'</b><br><small>'+esc(ME.shipRule||"")+'（每月 1 號重新發放，當月有效）</small></div>'+campLine()+(L.length?L.map(cpCard).join(""):'<div class="empty">目前還沒有折抵券喔</div>');
  $("#sheet").classList.add("on");$("#cpx").onclick=()=>$("#sheet").classList.remove("on")}
function caseN(x){const m=String(x.pk||"").match(/(?:入数|入數|装箱数|裝箱數)\\s*(\\d+)/);return m?+m[1]:0}
function campEarn(L){const C=ME&&ME.camp;if(!C)return null;let base=0;L.forEach(({x,q,sub})=>{if(!x.mem&&(x.c||[]).some(c=>[].concat(C.cat).includes(c)))base+=sub});const t=C.tiers.find(t=>base>=t[0]),nx=C.tiers.slice().reverse().find(t=>base<t[0]);return{base,amt:t?t[1]:0,next:nx}}
function renderCart(){$("#panel").classList.remove("vmode");VK=null;
  const L=lines();
  if(!L.length){$("#panel").innerHTML='<h2>購物車<button class="x" onclick="sheet.classList.remove(\\'on\\')">×</button></h2><div class="empty">還沒有商品喔</div>';return}
  const N=notes(L),sum0=L.reduce((a,l)=>a+l.sub,0),n=L.reduce((a,l)=>a+l.q,0);
  const UC=ME.guest?[]:(ME.coupons||[]).filter(c=>c.status==="可使用");let sel=UC.find(c=>c.id===CPSEL);if(sel&&sum0<sel.min){sel=null;CPSEL=""}
  const total=sum0-(sel?sel.amt:0),E=ME.guest?null:campEarn(L);
  const cpHTML=(UC.length?'<div class="cpb"><b>🎟 使用折抵券</b><label class="cpo"><input type="radio" name="cpsel" value=""'+(sel?"":" checked")+'> 不使用</label>'+UC.map(c=>'<label class="cpo'+(sum0<c.min?" dis":"")+'"><input type="radio" name="cpsel" value="'+esc(c.id)+'"'+(sel&&sel.id===c.id?" checked":"")+(sum0<c.min?" disabled":"")+'> 折 NT$'+c.amt+'<small>（滿 NT$'+c.min.toLocaleString()+' 可用・到 '+esc(c.exp.slice(5).replace("-","/"))+'）'+(sum0<c.min?' 還差 NT$'+(c.min-sum0).toLocaleString():'')+'</small></label>').join("")+'</div>':'')+
    (E&&(E.amt||E.base)?'<div class="camp">🎀 '+esc(ME.camp.name)+'：本單'+esc([].concat(ME.camp.cat).join('、'))+'金額 '+fmt(E.base)+(E.amt?'，<b>付款後送 NT$'+E.amt+' 折抵券</b>':'')+(E.next?'<br><small>再加 '+fmt(E.next[0]-E.base)+' '+esc([].concat(ME.camp.cat).join('、'))+'商品，就送 NT$'+E.next[1]+'</small>':'')+'</div>':(ME.camp&&!ME.guest?'<div class="camp">🎀 '+esc(ME.camp.name)+'進行中：'+esc([].concat(ME.camp.cat).join('、'))+'商品滿額送折抵券（購物車目前沒有符合的商品）</div>':''));
  $("#panel").innerHTML='<h2>購物車<button class="x" id="cx">×</button></h2>'+
  L.map(({x,q,sub})=>'<div class="row" data-k="'+esc(x.k)+'">'+(x.img?'<img src="'+esc(x.img)+'">':'')+'<div class="t">'+esc(x.n)+'<br><small>'+fmt(price(x))+' × '+q+' = '+fmt(sub)+'</small></div>'+qtyBox(x,q)+'</div>').join("")+
  (N.length?'<div class="warn"><b>訂購規則提醒</b><br>'+N.map(esc).join("<br>")+'</div>':'')+
  cpHTML+'<div class="tot">共 '+L.length+' 款 '+n+' 件<br>'+(sel?'小計 '+fmt(sum0)+'　🎟 折抵 −'+fmt(sel.amt)+'<br>':'')+'合計 <b>'+fmt(total)+'</b>（'+esc(TN[TIER()])+'價）'+(TIER()!==ME.tier?'<br><small style="color:#9e1b1b">🎉 購物車有會員方案，送出後自動升級為'+TN[TIER()]+'，這張訂單直接套用會員價</small>':'')+'<br><small style="color:#6b6f75">運費：依廠商分批寄出，每次出貨國內 NT$38，國際運費每公斤 NT$300（總重未滿 5 公斤每公斤加 NT$100）'+(ME.sc&&TIER()===ME.tier?'<br>'+esc(scLine(ME.sc)):'<br>會員每月送運費券：一般會員 5 張國內、VIP 10 張國內＋10 張國際')+'</small></div>'+
  '<form id="of">'+(L.every(l=>l.x.mem)?'<div class="camp">只有會員方案，不用填收件資料，選好付款方式就能送出👌</div><input type="hidden" name="name" value="會員方案"><input type="hidden" name="phone" value="-"><input type="hidden" name="ship" value="免寄送"><input type="hidden" name="addr" value="-">':'<label>收件人姓名</label><input class="f" name="name" required value="'+esc(form.name||"")+'">'+
  '<label>手機號碼</label><input class="f" name="phone" type="tel" required value="'+esc(form.phone||"")+'">'+
  '<label>寄送方式</label><div class="camp" style="margin:0 0 6px">🏪 7-11 賣貨便（統一用 7-11 取貨，到店後會收到簡訊）</div><input type="hidden" name="ship" value="7-11 賣貨便">'+
  '<label>7-11 取貨門市（門市名稱或店號，例如：台北信義門市／123456）</label><input class="f" name="addr" required placeholder="例：中山門市 或 店號 123456" value="'+esc(form.addr||"")+'">')+
  '<label>付款方式</label><div class="pays">'+'<label class="pay"><input type="radio" name="pay" value="LINE Pay" checked><span>💚 LINE Pay</span></label></div>'+
  '<label>備註（選填）</label><textarea class="f" name="note" rows="2"></textarea>'+
  '<button class="go" id="go">送出訂單</button></form>';
  if(ME.guest){const f=$("#of");f.outerHTML='<button class="go" id="lg">💚 用 LINE 確認身分並下單</button><div style="font-size:12px;color:#6b6f75;margin-top:8px;line-height:1.6">會用 LINE 登入確認身分（第一次會請你同意並加 ZOARÉ 好友），購物車會自動帶過去，再填收件資料就完成了。<br>會員價會在專屬下單頁自動套用。</div>';$("#lg").onclick=guestCheckout}
  $("#cx").onclick=()=>$("#sheet").classList.remove("on");
  if(!ME.guest)$("#of").onsubmit=submit;
  {const cq=L.filter(l=>l.x.clr).reduce((a,l)=>a+l.q,0);if(cq&&cq<20){const b=$("#go")||$("#lg");if(b){b.disabled=true;b.style.opacity=".45";b.textContent="跳樓大拍賣還差 "+(20-cq)+" 件才能送出（滿 20 件）"}}}
  {const pc=L.filter(l=>!l.x.mem&&!l.x.clr).reduce((a,l)=>a+l.q,0);if(TIER()==="member"&&pc>0&&pc<21){const b=$("#go")||$("#lg");if(b){b.disabled=true;b.style.opacity=".45";b.textContent="還差 "+(21-pc)+" 件才能送出（一般會員混批 21 件）"}}}
  document.querySelectorAll('input[name="cpsel"]').forEach(r=>r.onchange=()=>{const f=$("#of");if(f)form=Object.assign(form||{},Object.fromEntries(new FormData(f)));CPSEL=r.value;renderCart()});
}
async function guestCheckout(){
  const b=$("#lg");b.disabled=true;b.textContent="處理中…";
  try{const r=await fetch("/shop/guestcart",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cart})}).then(r=>r.json());
    if(!r.ok)throw new Error(r.error||"失敗");location.href="/shop/login?g="+encodeURIComponent(r.id);
  }catch(e){b.disabled=false;b.textContent="💚 用 LINE 確認身分並下單";alert("暫時無法處理，請稍後再試")}
}
async function submit(e){
  e.preventDefault();const fd=Object.fromEntries(new FormData(e.target));if(fd.ship!=="免寄送")form=fd;if(fd.ship!=="免寄送")try{localStorage.setItem("zo_form",JSON.stringify({name:fd.name,phone:fd.phone,ship:fd.ship,addr:fd.addr,pay:fd.pay}))}catch(_){}
  const btn=$("#go");btn.disabled=true;btn.textContent="送出中…";
  try{
    const r=await fetch("/shop/order",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({t:T,items:lines().map(l=>({k:l.x.k,q:l.q})),form:fd,coupon:CPSEL||""})}).then(async res=>{const tx=await res.text();try{return JSON.parse(tx)}catch(_){return{ok:false,error:"系統暫時忙不過來（"+res.status+"），請等 1 分鐘再按一次「送出訂單」。\\n如果一直不行，請直接在 LINE 告訴我們，我們幫你建單🙏"}}});
    if(!r.ok)throw new Error(r.error||"送出失敗");
    CPSEL="";try{const me2=await fetch("/shop/me?t="+encodeURIComponent(T)).then(r=>r.json());if(me2.ok){ME.coupons=me2.coupons;ME.camp=me2.camp}}catch(_){}
    cart={};save();bar();document.querySelectorAll(".qty").forEach(el=>{const c=el.closest(".card");if(c)el.outerHTML=qtyBox(byK(c.dataset.k),0)});
    $("#panel").innerHTML='<div class="done"><div style="font-size:44px">✅</div><h3>訂單已送出</h3><div>訂單編號 <b>'+esc(r.id)+'</b><br>共 '+r.qty+' 件　'+(r.discount?'（已折抵 '+fmt(r.discount)+'）':'')+'合計 <b>'+fmt(r.total)+'</b></div>'+(r.earned?'<div class="camp" style="margin-top:10px">🎁 恭喜！這張訂單付款後會送你 <b>NT$'+r.earned+' 折抵券</b>，下次訂購就能用（在「🎟 我的優惠券」查看）</div>':'')+
    (r.bank?'<pre>'+(fd.pay==="LINE Pay"?"💚 LINE Pay 付款資料":"🏦 轉帳資料")+'\\n'+payHTML(r.bank,fd.pay==="LINE Pay")+'\\n\\n'+(fd.pay==="LINE Pay"?"付款後請回到 LINE 傳「付款截圖」":"轉帳後請回到 LINE 傳「後五碼」和「轉帳截圖」")+'，系統會自動對帳</pre>':'<pre>我們確認庫存後，會在 LINE 傳付款資料給你喔～</pre>')+
    (r.notes.length?'<div class="warn">'+r.notes.map(esc).join("<br>")+'<br>客服會再跟你確認數量</div>':'')+
    '<p style="margin-top:12px;color:#6b6f75;font-size:13px">訂單明細也已經傳到你的 LINE 囉</p><button class="go" style="width:100%;margin-top:14px" onclick="sheet.classList.remove(\\'on\\')">繼續逛</button></div>';
  }catch(err){btn.disabled=false;btn.textContent="送出訂單";alert(err.message)}
}
// ===== 動態層（學 janm_ux）：卡片浮現、圖片飛進商品頁、加入購物車飛進去、數字跳動、桌機 3D 傾斜 =====
const RM=(()=>{try{return matchMedia("(prefers-reduced-motion: reduce)").matches}catch(e){return false}})();
document.body.classList.add("intro");setTimeout(()=>document.body.classList.remove("intro"),4000);
if(!RM&&"IntersectionObserver" in window){
  const io=new IntersectionObserver(es=>{es.forEach(e=>{if(e.isIntersecting){const el=e.target;el.style.transitionDelay=(el._d||0)+"ms";el.classList.add("in");io.unobserve(el);setTimeout(()=>{el.style.transitionDelay="";el.classList.remove("rv","in")},900+(el._d||0))}})},{rootMargin:"0px 0px -5% 0px"});
  let n=0,t=null;
  new MutationObserver(ms=>{ms.forEach(m=>m.addedNodes.forEach(el=>{if(el.nodeType!==1||!el.classList.contains("card")||el._w)return;el._w=1;el.classList.add("rv");el._d=Math.min(n++,7)*60;clearTimeout(t);t=setTimeout(()=>{n=0},150);io.observe(el)}))}).observe($("#grid"),{childList:true});
}
// 商品圖從列表直接放大接到商品頁
let FLIP=null;
document.addEventListener("click",e=>{if(RM||e.target.closest("[data-k]"))return;const g=e.target.closest("#grid [data-g]");const im=g&&g.querySelector(".ph img");if(im)FLIP={r:im.getBoundingClientRect(),at:Date.now()}},true);
new MutationObserver(()=>{const p=$("#panel");if(!FLIP||Date.now()-FLIP.at>800)return;const im=p.querySelector(".vhero img");if(!im)return;const f=FLIP;FLIP=null;
  requestAnimationFrame(()=>{const r=im.getBoundingClientRect();if(!r.width||!im.animate)return;const s=f.r.width/r.width;
    im.animate([{transform:"translate("+(f.r.left+f.r.width/2-r.left-r.width/2)+"px,"+(f.r.top+f.r.height/2-r.top-r.height/2)+"px) scale("+s+")"},{transform:"none"}],{duration:480,easing:"cubic-bezier(.2,.9,.25,1)"})})}).observe($("#panel"),{childList:true});
// 打開面板時讓進度條長一次
new MutationObserver(()=>{const s=$("#sheet");if(s.classList.contains("on")&&!s._on){s._on=1;const p=$("#panel");p.classList.add("fresh");setTimeout(()=>p.classList.remove("fresh"),1500)}else if(!s.classList.contains("on"))s._on=0}).observe($("#sheet"),{attributes:true,attributeFilter:["class"]});
// 加入購物車：商品縮成小圓點飛進購物車
document.addEventListener("click",e=>{const a=e.target.dataset&&e.target.dataset.a;if(RM||(a!=="add"&&a!=="+"))return;
  const c=e.target.closest(".card,.vrow,.op,#panel");const im=(c&&c.querySelector("img"))||$("#panel .vhero img");const to=$("#sheet").classList.contains("on")?$(".vbar")||$("#hcart"):(document.querySelector("header").classList.contains("mini")?$("#openCart"):$("#hcart"));
  if(!im||!to||!document.body.animate)return;const a0=im.getBoundingClientRect(),b0=to.getBoundingClientRect();if(!a0.width)return;
  const f=document.createElement("img");f.src=im.currentSrc||im.src;f.className="fly";const z=Math.min(64,a0.width);
  f.style.cssText="width:"+z+"px;height:"+z+"px;left:"+(a0.left+a0.width/2-z/2)+"px;top:"+(a0.top+a0.height/2-z/2)+"px";document.body.appendChild(f);
  const dx=b0.left+b0.width/2-(a0.left+a0.width/2),dy=b0.top+b0.height/2-(a0.top+a0.height/2);
  f.animate([{transform:"translate(0,0) scale(1)",opacity:1},{transform:"translate("+dx*.5+"px,"+(dy*.5-60)+"px) scale(.6)",opacity:1,offset:.5},{transform:"translate("+dx+"px,"+dy+"px) scale(.2)",opacity:.3}],{duration:650,easing:"cubic-bezier(.5,0,.6,1)"}).onfinish=()=>{f.remove();const h=$("#hcart");h.classList.remove("bump");void h.offsetWidth;h.classList.add("bump")}},true);
// 合計金額數字滾動
{const _bar=bar;let last=0;bar=function(){_bar();const b=$("#sum b");if(!b)return;const to=Number(b.textContent.replace(/[^0-9]/g,""))||0,fr=last;last=to;if(RM||fr===to)return;
  b.classList.remove("bump");void b.offsetWidth;b.classList.add("bump");const t0=performance.now();const step=t=>{const k=Math.min(1,(t-t0)/450),v=Math.round(fr+(to-fr)*(1-Math.pow(1-k,3)));b.textContent=fmt(v);if(k<1)requestAnimationFrame(step)};requestAnimationFrame(step)}}
// 商品卡 3D 傾斜＋光澤（桌機跟著滑鼠，手機手指按住時跟著手指）
if(!RM){
  $("#grid").addEventListener("pointermove",e=>{const c=e.target.closest(".nc");if(!c)return;const r=c.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
    c.style.transform="perspective(700px) rotateX("+((.5-y)*8).toFixed(2)+"deg) rotateY("+((x-.5)*10).toFixed(2)+"deg) translateY(-3px)";c.style.setProperty("--mx",(x*100).toFixed(0)+"%");c.style.setProperty("--my",(y*100).toFixed(0)+"%")});
  $("#grid").addEventListener("pointerout",e=>{const c=e.target.closest(".nc");if(c&&!c.contains(e.relatedTarget))c.style.transform=""});["pointerup","pointercancel"].forEach(t=>$("#grid").addEventListener(t,e=>{const c=e.target.closest(".nc");if(c&&e.pointerType!=="mouse")c.style.transform=""}));
}
// 首頁大標：捲動進度 --p（0～1）帶動大字橫移、商品轉動放大
const HERO=$("#hero");let HP=-1;
function heroTick(){if(!HERO||HERO.hidden)return;const r=HERO.getBoundingClientRect(),span=Math.max(1,r.height-innerHeight),p=Math.min(1,Math.max(0,-r.top/span));if(Math.abs(p-HP)>.002){HP=p;HERO.style.setProperty("--p",p.toFixed(3))}}
if(!RM){let tk=false;addEventListener("scroll",()=>{if(!tk){tk=true;requestAnimationFrame(()=>{tk=false;heroTick()})}},{passive:true});addEventListener("resize",heroTick)}
async function fillHero(){if(!HERO)return;
  // 首頁輪播：景品・限定款，吉伊卡哇、三麗鷗為主，其他 IP 少量（老闆 2026-11-25）
  const seen={},HG=[[x=>x.b==="吉伊卡哇 中國現貨",6],[x=>x.b==="三麗鷗 中國現貨",6],[x=>x.b==="拉拉熊・San-X 中國現貨"&&/拉拉熊/.test(x.n),2],[x=>x.b==="拉拉熊・San-X 中國現貨"&&/拓麻歌子/.test(x.n),1],[x=>/地區限定風 Obakenu/.test(x.n),1]];
  const gs=HG.map(([f,n])=>{const a=[];for(const x of ALL){if(!x.img||x.mem||x.hid||!f(x))continue;const k=x._f||x.k;if(seen[k])continue;seen[k]=1;a.push(x)}const st=Math.max(1,Math.floor(a.length/n)),o=[];for(let i=0;i<a.length&&o.length<n;i+=st)o.push(a[i]);return o});
  let pick=[];for(let i=0;gs.some(g=>g[i]);i++)gs.forEach(g=>{if(g[i])pick.push(g[i])});
  if(pick.length<6){pick=[];const sn={};for(const x of NEWV){if(!x.img||x.mem||x.hid)continue;const f=x._f||x.k;if(!sn[f]){sn[f]=1;pick.push(x)}if(pick.length>=14)break}}
  const wr=$("#wr"),N=pick.length;if(wr&&N){const st=360/N;wr.style.setProperty("--n",N);wr.innerHTML=pick.map((x,i)=>'<button class="wc" style="--i:'+i+'" data-k="'+esc(x.k)+'" aria-label="'+esc(x.n||"")+'"><img src="'+esc(cov(x))+'" alt="" loading="lazy"></button>').join("");wr.onclick=e=>{const t=e.target.closest(".wc");if(t){const x=byK(t.dataset.k);if(x)openItem(x)}}}
  const c=$("#hcta");if(ME&&!ME.guest)c.innerHTML='<p style="display:block">嗨 <b>'+esc(ME.name)+'</b>，'+(ME.tier==="vip"?"已經套用 VIP 價":ME.tier==="member"?"已經套用一般會員價":"歡迎回來")+'<br>往下滑看這週新到</p>';heroTick()}
// 分類大小格（點了直接切到那個分類）
function fillBento(){const B=$("#bento");if(!B)return;const cs=[...document.querySelectorAll("#cats .cat")].slice(0,7);if(!cs.length){B.hidden=true;return}
  const cnt={};ALL.forEach(x=>{if(!x.hid)(x.c||[]).forEach(c=>{cnt[c]=(cnt[c]||0)+1})});const sz=["x","","","w","","",""];
  B.innerHTML=cs.map((el,i)=>{const b=el.dataset.b,im=el.querySelector("img");return '<button class="bt '+sz[i]+'" data-bb="'+esc(b)+'"><b>'+esc(b)+'</b><small>'+(cnt[b]||0)+' 款</small>'+(im?'<img loading="lazy" src="'+esc(im.getAttribute("src"))+'" alt="">':'')+'</button>'}).join("");
  B.onclick=e=>{const t=e.target.closest("[data-bb]");if(!t)return;const c=document.querySelector('#cats .cat[data-b="'+CSS.escape(t.dataset.bb)+'"]');if(c){c.click();const g=$("#chips");scrollTo({top:g.getBoundingClientRect().top+scrollY-70,behavior:RM?"auto":"smooth"})}};
  if("IntersectionObserver" in window){const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add("in");io.unobserve(e.target)}}));B.querySelectorAll(".bt").forEach(b=>io.observe(b))}}
// 只有在首頁（新品上架、沒有搜尋）時顯示大標、分類格、步驟
{const _f=filter;filter=function(){_f();const home=brand==="新品上架"&&!$("#q").value.trim();["#hero","#bento","#steps","#bentoh"].forEach(s=>{const el=$(s);if(el)el.hidden=!home});if(home)heroTick()}}
// v3：訂單查詢移到上方、往下滑時收起上排、購物車空的時候顯示件數
$("#hord").onclick=()=>$("#openOrders").click();
{let ly=0;addEventListener("scroll",()=>{const y=scrollY,h=document.querySelector("header");if(y>160&&y>ly+4)h.classList.add("mini");else if(y<ly-4||y<120)h.classList.remove("mini");ly=y},{passive:true})}
{const _b2=bar;bar=function(){_b2();const s=$("#sum");if(s&&s.textContent==="購物車是空的")s.textContent="購物車 0 件"}}
function homeInit(){fillBento();fillHero();filter()}
init().then(()=>{try{homeInit()}catch(e){console.log(e)}});
</script>${brandMotion}</body></html>`;

// ---------- LINE 商品目錄：先選系列 → 再選角色 → 傳商品圖片卡 ----------
const CATS = [
  { k: "吉伊卡哇", w: ["吉伊卡哇", "ちいかわ", "chiikawa"], subs: [
    ["吉伊", ["(吉伊)", "（吉伊）", "ちいかわ）", "ちいかわ)", "$ 吉伊卡哇", "$ 吉伊"]], ["小八", ["小八", "ハチワレ"]], ["烏薩奇", ["烏薩奇", "兔兔", "うさぎ"]],
    ["飛鼠小桃", ["飛鼠", "小桃", "モモンガ"]], ["栗子饅頭", ["栗子饅頭", "くりまんじゅう"]], ["海獺", ["海獺", "ラッコ"]]] },
  { k: "三麗鷗", w: ["三麗鷗", "サンリオ", "sanrio", "hello kitty", "凱蒂貓", "美樂蒂", "酷洛米", "大耳狗", "布丁狗", "帕恰狗", "酷企鵝", "雙子星", "人魚漢頓"], subs: [
    ["Hello Kitty", ["hello kitty", "凱蒂貓", "キティ", "kt"]], ["美樂蒂", ["美樂蒂", "マイメロ"]], ["酷洛米", ["酷洛米", "クロミ"]],
    ["大耳狗", ["大耳狗", "シナモ"]], ["布丁狗", ["布丁狗", "ポムポムプリン"]], ["帕恰狗", ["帕恰狗", "ポチャッコ"]],
    ["酷企鵝", ["酷企鵝", "ばつ丸"]], ["雙子星", ["雙子星", "キキララ", "リトルツインスターズ"]], ["人魚漢頓", ["人魚漢頓", "漢頓", "ハンギョドン"]]] },
  { k: "寶可夢", w: ["寶可夢", "ポケモン", "皮卡丘", "pokemon"] },
  { k: "史努比", w: ["史努比", "スヌーピー", "peanuts", "snoopy"], subs: [["史努比", ["史努比", "スヌーピー", "snoopy"]], ["糊塗塔克", ["糊塗塔克", "糊塗塌客", "塔克", "ウッドストック", "woodstock"]]] },
  { k: "角落生物", w: ["角落生物", "すみっコ"] },
  { k: "拉拉熊", w: ["拉拉熊", "懶懶熊", "リラックマ", "rilakkuma"] },
  { k: "哆啦A夢", w: ["哆啦a夢", "ドラえもん"] },
  { k: "mofusand", w: ["mofusand"] },
  { k: "動漫角色", w: ["鬼滅", "咒術", "排球", "航海王", "七龍珠", "柯南", "鋼彈", "膽大黨", "火影", "kamio 動漫", "偶像夢幻祭", "五等分的新娘", "藍色監獄", "鏈鋸人", "數碼寶貝", "銀魂", "東京卍", "黑子的籃球", "我推的孩子", "葬送的芙莉蓮", "遊戲王", "jojo", "新世紀福音戰士", "初音未來", "獵人", "迷宮禁區", "家庭教師"], subs: [
    ["鬼滅之刃", ["鬼滅"]], ["咒術回戰", ["咒術"]], ["排球少年", ["排球"]], ["航海王", ["航海王", "ワンピース"]],
    ["七龍珠", ["七龍珠", "ドラゴンボール"]], ["名偵探柯南", ["柯南", "コナン"]], ["鋼彈", ["鋼彈", "ガンダム"]], ["膽大黨", ["膽大黨", "ダンダダン"]]] },
  { k: "塔麻可吉", w: ["塔麻可吉", "拓麻歌子", "たまごっち", "tamagotchi"] },
  { k: "嚕嚕米", w: ["嚕嚕米", "姆明", "ムーミン", "moomin"] },
  { k: "捏捏療癒小物", w: ["捏捏", "スクイーズ", "squeeze"] },
];
const qr = (labels) => ({ items: labels.slice(0, 13).map(([label, text]) => ({ type: "action", action: { type: "message", label: label.slice(0, 20), text } })) });
const hay = (it) => ((it.n || "") + " " + (it.ja || "") + " " + (it.b || "") + " " + (it.s || "")).toLowerCase();
function pickItems(items, words, isExpired, catWords) {
  const ws = words.map((w) => w.toLowerCase()), cs = (catWords || []).map((w) => w.toLowerCase());
  const hits = items.filter((it) => { if (!it.g || !it.img || isExpired(it) || /缺貨|停售/.test(it.st || "")) return false;
    const h = hay(it), nm = (it.n || "").toLowerCase(); return ws.some((w) => (w[0] === "$" ? nm.endsWith(w.slice(1)) : h.includes(w))) && (!cs.length || cs.some((w) => h.includes(w))); });
  hits.sort((a, b) => (b.ad || "").localeCompare(a.ad || "") || (/有貨|◎/.test(b.st || "") - /有貨|◎/.test(a.st || "")));
  const seen = new Set(), out = [];
  for (const it of hits) { if (seen.has(it.img)) continue; seen.add(it.img); out.push(it); }
  return { total: hits.length, list: out };
}
function bubble(it, tier, link) {
  const iq = !!it.inq || !it.g; // 沒有確認售價 → 私訊詢價
  const price = tier === "vip" ? `VIP NT$${it.v}` : `NT$${it.g}`;
  const sub = tier === "vip" ? `一般 NT$${it.g}` : `VIP 會員 NT$${it.v}`;
  const mq = minQty({ box: packN(it), moq: moqOf(it) }, tier);
  const note = [packN(it) ? `整盒 ${packN(it)} 個・只能整盒訂` : tier !== "none" ? `會員 ${mq} 件起` : `${mq} 件起（會員 ${minQty({ box: packN(it), moq: moqOf(it) }, "vip")} 件起）`, /庫存較少|洽詢/.test(it.st || "") ? (it.st || "").replace(/^.*・/, "") : ""].filter(Boolean).join("｜");
  const body = [
    // 不顯示廠商名（宣傳不公開貨源），改顯示系列
    { type: "text", text: catsOf(it).filter((k) => k !== "其他").slice(0, 2).join("・") || "日本角色商品", size: "xxs", color: "#888888" },
    { type: "text", text: (scrub(it.n) || "日本角色商品").slice(0, 80), size: "sm", weight: "bold", wrap: true, maxLines: 3 }, // 品名裡夾著的廠商名、品番也不寫
    { type: "text", text: iq ? "私訊詢價" : price + (packN(it) ? " ／個" : ""), size: "lg", weight: "bold", color: "#9E1B1B", margin: "sm" },
    { type: "text", text: iq ? "價格請私訊官方 LINE 詢價" : sub, size: "xxs", color: "#888888" },
  ];
  const dlt = dlLabel(it);
  body.push({ type: "text", text: "⏰ " + dlt, size: "xs", weight: "bold", color: /今天|明天|倒數|最後/.test(dlt) ? "#D0021B" : "#161616", margin: "sm", wrap: true });
  const shp = it._alt && !it.hid ? "這個價格需等待向日本訂貨" : shipLabel(it);
  if (shp) body.push({ type: "text", text: "📦 " + shp, size: "xxs", color: "#555555" });
  if (note) body.push({ type: "text", text: note.slice(0, 60), size: "xxs", color: "#9E1B1B", wrap: true });
  const A = it._alt && !it.hid ? it._alt : null;
  if (A) body.push({ type: "text", text: `⚡ 也有日本現貨：${tier === "vip" ? "VIP NT$" + A.v : "NT$" + A.g}（不用等，馬上出貨）`, size: "xs", weight: "bold", color: "#1D7A46", wrap: true, margin: "sm" });
  return { type: "bubble", size: "kilo",
    hero: { type: "image", url: it.th || it.img, size: "full", aspectRatio: "1:1", aspectMode: "fit", backgroundColor: "#F6F6F7" },
    body: { type: "box", layout: "vertical", spacing: "xs", contents: body },
    footer: { type: "box", layout: "vertical", contents: [{ type: "button", style: "primary", color: "#161616", height: "sm",
      action: { type: "uri", label: iq ? "看商品・私訊詢價" : "我要訂購", uri: `${link}&q=${encodeURIComponent(scrub(it.n).slice(0, 30))}` } }] } };
}
function moreBubble(title, total, link, q) {
  return { type: "bubble", size: "kilo", body: { type: "box", layout: "vertical", justifyContent: "center", spacing: "md", backgroundColor: "#161616", contents: [
    { type: "text", text: title, color: "#FFFFFF", weight: "bold", size: "lg", wrap: true, align: "center" },
    { type: "text", text: `共 ${total} 款`, color: "#C9CCD0", size: "sm", align: "center" },
    { type: "button", style: "secondary", color: "#FFFFFF", height: "sm", action: { type: "uri", label: "看全部商品", uri: `${link}&q=${encodeURIComponent(q)}` } }] } };
}
export async function catalogMenu(env, deps, uid, text) {
  const t = text.trim();
  if (!/^(商品目錄|目錄)(\s.*)?$/.test(t)) return null;
  const parts = t.split(/\s+/).slice(1);
  const link = await shopLink(env, uid);
  if (!parts.length) {
    return [{ type: "text", text: "請問想找哪個系列的商品呢？👇\n點下面的按鈕選擇，我會把商品圖片傳給您～\n\n想直接看全部商品：\n" + link,
      quickReply: qr(CATS.map((c) => [c.k, "目錄 " + c.k])) }];
  }
  const cat = CATS.find((c) => c.k === parts[0]);
  if (!cat) return [{ type: "text", text: "找不到這個系列耶😂 請點下面的按鈕選擇～", quickReply: qr(CATS.map((c) => [c.k, "目錄 " + c.k])) }];
  const subName = parts.slice(1).join(" ");
  if (cat.subs && !subName) {
    return [{ type: "text", text: `${cat.k}想看哪個角色呢？👇`, quickReply: qr([...cat.subs.map(([n]) => [n, `目錄 ${cat.k} ${n}`]), [`全部${cat.k}`.slice(0, 20), `目錄 ${cat.k} 全部`], ["← 其他系列", "商品目錄"]]) }];
  }
  const sub = cat.subs && subName !== "全部" ? cat.subs.find(([n]) => n === subName) : null;
  const words = sub ? sub[1] : cat.w;
  const title = sub ? `${cat.k}・${sub[0]}` : cat.k;
  const items = await deps.loadCatalog(env);
  const { total, list } = pickItems(items, words, deps.isExpired, sub ? cat.w : null);
  const tier = await getTier(env, uid);
  const back = cat.subs ? [...cat.subs.filter(([n]) => n !== subName).map(([n]) => [n, `目錄 ${cat.k} ${n}`]), ["← 其他系列", "商品目錄"]] : CATS.map((c) => [c.k, "目錄 " + c.k]);
  if (!list.length) return [{ type: "text", text: `${title}目前沒有可以訂購的商品喔😂\n可以看看其他系列～`, quickReply: qr(back) }];
  const bubbles = list.slice(0, 11).map((it) => bubble(it, tier, link));
  bubbles.push(moreBubble(title, total, link, sub ? sub[0] : cat.k));
  return [{ type: "flex", altText: `${title}商品目錄（共 ${total} 款）`, contents: { type: "carousel", contents: bubbles }, quickReply: qr(back) }];
}


// 客人只打品牌／角色名稱（例如「吉伊卡哇」「酷洛米」）→ 直接傳這個系列／角色的全部商品卡片；
// 有加補充字（相框、S娃…）才交給 AI 依細項推薦
const kwNorm = (x) => String(x || "").toLowerCase().replace(/[\s・·、,，.。!！?？~～]/g, "");
function matchKeyword(text) {
  let t = kwNorm(text).replace(/^(請問|我要|我想要|想找|想要|有沒有|有無|找)/, "").replace(/(有嗎|有沒有|有賣嗎|的商品|商品|系列|全部|周邊|全系列|的|嗎|呢|喔|唷)+$/, "");
  if (!t || t.length > 20) return null;
  for (const cat of CATS) {
    const subW = new Set((cat.subs || []).flatMap(([n, ws]) => [n, ...ws]).map(kwNorm));
    if ([cat.k, ...cat.w].map(kwNorm).filter((w) => w === kwNorm(cat.k) || !subW.has(w)).includes(t)) return { cat, sub: null };
  }
  for (const cat of CATS) {
    const cw = [cat.k, ...cat.w].map(kwNorm);
    for (const sub of cat.subs || []) {
      const sw = [sub[0], ...sub[1].filter((w) => w[0] !== "$")].map(kwNorm).filter((w) => w.length >= 2 && !/^[(（]/.test(w) && !/[)）]$/.test(w));
      for (const w of sw) for (const c of ["", ...cw]) if (t === c + w || t === w + c) return { cat, sub };
    }
  }
  for (const cat of WEB_CATS) if ([cat.k, ...cat.w].map(kwNorm).includes(t)) return { cat, sub: null };
  return null;
}
export async function keywordBrowse(env, deps, uid, text) {
  const m = matchKeyword(text);
  if (!m) return null;
  const { cat, sub } = m;
  const items = await deps.loadCatalog(env);
  const { total, list } = pickItems(items, sub ? sub[1] : cat.w, deps.isExpired, sub ? cat.w : null);
  if (!list.length) return null;
  const tier = await getTier(env, uid), link = await shopLink(env, uid);
  const title = sub ? `${cat.k}・${sub[0]}` : cat.k;
  const back = cat.subs ? [...cat.subs.filter(([n]) => !sub || n !== sub[0]).map(([n]) => [n, `目錄 ${cat.k} ${n}`]), ["← 其他系列", "商品目錄"]] : CATS.map((c) => [c.k, "目錄 " + c.k]);
  // 最多 3 組卡片（35 款），超過的用「看全部」連到網站
  const show = list.slice(0, 35), msgs = [];
  for (let i = 0; i < show.length; i += 12) {
    const part = show.slice(i, i + 12).map((it) => bubble(it, tier, link));
    if (i + 12 >= show.length) { if (part.length === 12) part.pop(); part.push(moreBubble(title, total, link, sub ? sub[0] : cat.k)); }
    msgs.push({ type: "flex", altText: `${title}商品（共 ${total} 款）`, contents: { type: "carousel", contents: part } });
  }
  msgs[msgs.length - 1].quickReply = qr(back);
  return msgs;
}

// ---------- 老闆：客人訂單追蹤、刪除／修改、銷售狀況 ----------
const OPEN = ["待付款", "已回報匯款", "待確認", "已付款"];
const nowTW = () => new Date(Date.now() + 8 * 3600e3);
const lineCost = (o, l) => (l.mem ? 0 : l.cost != null ? l.cost : l.price - (o.tier === "vip" ? 50 : 80));
async function allOrders(env, n = 200) {
  const ids = JSON.parse((await env.SESSIONS.get("orders")) || "[]").slice(0, n);
  return readMany(env, ids.map((id) => "o:" + id));
}
// 訂單索引留最近 200 張。更舊的只留還沒完成的：付了錢還沒寄的，不能因為新單多了就從後台不見
async function addToIndex(env, id) {
  let idx = [id, ...JSON.parse((await env.SESSIONS.get("orders")) || "[]")];
  if (idx.length > 200) { const open = (await readMany(env, idx.slice(200).map((x) => "o:" + x))).filter((o) => !["已出貨", "已取消"].includes(o.status)).map((o) => o.id); idx = idx.slice(0, 200).concat(open.slice(0, 200)); }
  await env.SESSIONS.put("orders", JSON.stringify(idx));
}
/** 這張單現在的樣子。後台送指令時一起送回來，跟現在的不一樣（客人剛付款、剛取消、別的地方改過）就先不做 */
export const verOf = (o) => hashStr(JSON.stringify([o.status, Number(o.total) || 0, (o.lines || []).filter(Boolean).map((l) => [l.k || l.n || "", l.sz || "", Number(l.q) || 0, Number(l.price) || 0]), ...["po", "arr", "sh"].map((k) => Object.keys(o[k] || {})), o.early || "", o.fee || "", o.ref || "", !!o.packSent]));
export const staleText = (o, who = "這張單") => (o ? `${who}剛剛變了，現在是「${o.status}」、合計 NT$${(Number(o.total) || 0).toLocaleString()}。先看一下，再決定要不要按。` : `${who}剛剛被刪掉了。`);
export const stale = (text) => Object.assign(new Error(text), { stale: true });
async function saveOrder(env, o) { await env.SESSIONS.put("o:" + o.id, JSON.stringify(o), { expirationTtl: 180 * 86400 }); }
function situation(o) {
  const days = Math.floor((nowTW() - new Date(o.at.replace(" ", "T") + ":00Z")) / 864e5);
  const s = { 待付款: `等客人付款${days >= 1 ? `（已 ${days} 天，可以催一下）` : ""}`, 已回報匯款: `客人回報後五碼 ${o.paid5 || ""}，等截圖`,
    待確認: "付款截圖對不上，要人工確認", 已付款: "已付款，等出貨", 已出貨: `已出貨${o.track ? "（" + o.track + "）" : ""}`, 已取消: "已取消" }[o.status] || o.status;
  return s + (o.memo ? `\n　📝 ${o.memo}` : "");
}
function orderCard(o, full = true) {
  const items = o.lines.map((l) => `　・${l.n} ×${l.q}　NT$${l.sub.toLocaleString()}`).join("\n");
  return `【${o.id}】${o.lineName}（${o.at.slice(5)}）\n${full ? items + "\n" : ""}　合計 NT$${o.total.toLocaleString()}｜${o.form.pay || "轉帳"}\n　狀況：${situation(o)}`;
}
function chunk(texts, head) {
  const out = []; let cur = head;
  for (const t of texts) { if ((cur + "\n\n" + t).length > 4500) { out.push(cur); cur = t; } else cur = cur ? cur + "\n\n" + t : t; }
  if (cur) out.push(cur);
  return out.slice(0, 5);
}
function recalc(o) {
  for (const l of o.lines) l.sub = l.price * l.q;
  o.total = o.lines.reduce((a, l) => a + l.sub, 0);
  o.qty = o.lines.reduce((a, l) => a + l.q, 0);
  if (platOf(o) !== "women") o.notes = ruleNotes(o.lines, o.tier); // 起批提醒是日本批發的規則，女裝不套用
}
// 改單後重算折抵券：①這張用的券（未達門檻就退回）②活動送的券（依新金額增加／減少／取消）
export async function reconcileCoupons(env, o, opt = {}) {
  const notes = [], sub = o.lines.reduce((a, l) => a + l.price * l.q, 0);
  let cps = null; const load = async () => (cps = cps || (await getCoupons(env, o.uid)));
  o.subtotal = sub; o.total = sub;
  if (o.coupon) {
    const c = (await load()).find((x) => x.id === o.coupon.id);
    const min = c ? c.min : 0;
    if (sub < min) { if (c && c.used === o.id) c.used = ""; notes.push(`🎟 金額未達 NT$${min.toLocaleString()}，原本使用的 NT$${o.coupon.amt} 折抵券已退回（可下次使用）`); delete o.coupon; delete o.subtotal; }
    else o.total = sub - o.coupon.amt;
  } else delete o.subtotal;
  const day = String(o.at || "").slice(0, 10), camp = CAMPAIGNS.find((c) => (o.earned && c.name === o.earned.camp) || (day >= c.from && day <= c.to));
  if (camp && (opt.keepEarned || (o.merged || []).length)) {
    if (!opt.keepEarned && o.earnedList && o.earnedList.length) notes.push("ℹ️ 這張是合併訂單，活動回饋券照原本各張訂單結算，不會因改數量自動增減，需要調整請人工處理");
  } else if (camp) {
    for (const l of o.lines) if (!l.c || !l.c.length) l.c = catsOf({ n: l.n, b: l.b });
    const earn = campaignEarn(o.lines.map((l) => ({ ...l, sub: l.price * l.q })), camp), old = o.earned ? o.earned.amt : 0;
    if (earn.amt !== old) {
      const L = await load(), c = o.earned ? L.find((x) => x.id === o.earned.id) : null;
      if (c && c.used) notes.push(`⚠️ 活動回饋券（NT$${old}）已在 ${c.used} 用掉，無法再調整，請人工確認`);
      else if (!earn.amt) { if (c) L.splice(L.indexOf(c), 1); delete o.earned; notes.push(`🎁 活動金額未達 NT$${camp.tiers[camp.tiers.length - 1][0].toLocaleString()}，原本要送的 NT$${old} 折抵券取消`); }
      else if (c) { c.amt = earn.amt; c.min = earn.amt * camp.minX; o.earned.amt = earn.amt; o.earned.base = earn.base; notes.push(`🎁 活動回饋券 NT$${old} → NT$${earn.amt}（${earn.amt > old ? "增加" : "減少"}）`); }
      else { const id = "CP" + Math.random().toString(36).slice(2, 8).toUpperCase(), today = twDay(); L.unshift({ id, amt: earn.amt, min: earn.amt * camp.minX, name: camp.name, src: o.id, at: today, exp: addDays(today, camp.days), used: "" }); o.earned = { id, amt: earn.amt, base: earn.base, camp: camp.name }; notes.push(`🎁 達到活動門檻，加送 NT$${earn.amt} 折抵券（付款後生效）`); }
    }
  }
  if (cps) await saveCoupons(env, o.uid, cps);
  return notes.length ? "\n" + notes.join("\n") : "";
}
function payDiff(o) {
  if (!["已付款", "已出貨"].includes(o.status)) return "";
  const paid = (o.payInfo && o.payInfo.amount) || 0;
  if (!paid || paid === o.total || o.diffDone === o.total) return "";
  return o.total > paid ? `\n⚠️ 已付 NT$${paid.toLocaleString()}，還需補 NT$${(o.total - paid).toLocaleString()}` : `\n⚠️ 已付 NT$${paid.toLocaleString()}，需退 NT$${(paid - o.total).toLocaleString()}`;
}
// 回傳要接在回覆後面的字：有傳到、沒傳到（這個月的則數用完、客人封鎖了）要讓老闆知道
async function notifyCustomer(env, deps, o, msg) {
  return (await pushTo(deps, env, o.uid, msg + payDiff(o))) ? "（已通知客人）" : "（LINE 沒有傳到客人，請自己跟他說）";
}
// 拿掉還沒寄的那一樣之後，剩下的都寄過了：這張就完成了，不要一直留在「湊單中」
function closeIfShipped(o) {
  const ms = orderMfrs(o);
  if (o.status === "已付款" && ms.length && ms.every((x) => o.sh && o.sh[x])) { o.statusBefore = o.status; o.status = "已出貨"; }
}
async function findOrdersByName(env, name) {
  const all = await allOrders(env, 500);
  return all.filter((o) => o.lineName.includes(name) || (o.form && o.form.name && o.form.name.includes(name)));
}
// ---------- 合併同一位客人的訂單（還沒向日本叫貨、還沒出貨的才可以）----------
const MERGE_ST = ["待付款", "已回報匯款", "待確認", "已付款"];
export function canMerge(o) { return o && MERGE_ST.includes(o.status) && !Object.keys(o.po || {}).length && !Object.keys(o.sh || {}).length && !Object.keys(o.arr || {}).length; }
export async function mergeOrders(env, deps, ids) {
  const os = (await Promise.all(ids.map((id) => env.SESSIONS.get("o:" + id)))).map((x) => JSON.parse(x || "null"));
  if (os.some((o) => !o)) return "找不到其中一張訂單";
  if (new Set(os.map((o) => o.uid)).size > 1) return "不同客人的訂單不能合併";
  if (new Set(os.map(platOf)).size > 1) return "女裝和日本批發是分開叫貨、分開寄的，不能合併成一張";
  const bad = os.filter((o) => !canMerge(o));
  if (bad.length) return `這些訂單不能合併（已取消／已出貨／已向日本叫貨）：${bad.map((o) => o.id + "「" + o.status + "」").join("、")}`;
  os.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const t = os[0], rest = os.slice(1), paidOf = (o) => (o.status === "已付款" ? (o.payInfo && o.payInfo.amount) || o.total : 0);
  let paid = paidOf(t), anyPaid = t.status === "已付款";
  for (const o of rest) {
    for (const l of o.lines) { const ex = t.lines.find((x) => x.k === l.k && x.price === l.price && (x.sz || "") === (l.sz || "")); if (ex) ex.q += l.q; else t.lines.push(l); }
    if (o.status === "已付款") { paid += paidOf(o); if (!anyPaid || String(o.paidAt) < String(t.paidAt || "9")) t.paidAt = t.paidAt && anyPaid ? (String(o.paidAt) < String(t.paidAt) ? o.paidAt : t.paidAt) : o.paidAt; anyPaid = true; }
    if (o.coupon && !t.coupon) t.coupon = o.coupon; else if (o.coupon) { try { const cps = await getCoupons(env, o.uid); const cc = cps.find((x) => x.id === o.coupon.id && x.used === o.id); if (cc) { cc.used = ""; await saveCoupons(env, o.uid, cps); } } catch (e) {} }
    if (o.memo) t.memo = [t.memo, o.memo].filter(Boolean).join("；");
    if (o.form && o.form.note) t.form.note = [t.form.note, o.form.note].filter(Boolean).join("；");
    if (o.memGranted && !o.memReverted && (!t.memGranted || t.memReverted)) for (const k of ["memGranted", "memReverted", "memAt", "prevTier", "prevUntil", "memUntil"]) t[k] = o[k]; // 會員單併進來：之後取消，會員一樣收得回來
    else if (o.memUntil) t.memUntil = Math.max(t.memUntil || 0, o.memUntil);
  }
  recalc(t);
  { const L = await getCoupons(env, t.uid); let ch = false; for (const c of L) { if (rest.some((o) => o.id === c.src)) { c.src = t.id; ch = true; } if (rest.some((o) => o.id === c.used)) { c.used = t.id; ch = true; } } if (ch) await saveCoupons(env, t.uid, L); }
  // 活動回饋券以「原本每一張訂單」各自結算：合併不重算、不加送，各張原本的券照樣保留
  t.earnedList = [...(t.earnedList || (t.earned ? [t.earned] : [])), ...rest.flatMap((o) => o.earnedList || (o.earned ? [o.earned] : []))];
  if (t.earnedList.length) { t.earned = t.earnedList[0]; t.earned = { ...t.earnedList[0], amt: t.earnedList.reduce((a, e) => a + e.amt, 0) }; }
  const mcn = await reconcileCoupons(env, t, { keepEarned: true }) + (t.earnedList.length ? `\n🎁 活動回饋券照原本各張訂單結算（共 NT$${t.earnedList.reduce((a, e) => a + e.amt, 0)}），合併不另外加送` : "");
  if (anyPaid) { t.status = "已付款"; t.payInfo = Object.assign({}, t.payInfo || {}, { amount: paid }); }
  t.merged = [...(t.merged || []), ...rest.map((o) => o.id)];
  await saveOrder(env, t);
  // 被合併的訂單直接移除（不退會員等級）
  const idx = JSON.parse((await env.SESSIONS.get("orders")) || "[]").filter((x) => !rest.some((o) => o.id === x));
  await env.SESSIONS.put("orders", JSON.stringify(idx));
  const mine = JSON.parse((await env.SESSIONS.get("ou:" + t.uid)) || "[]").filter((x) => !rest.some((o) => o.id === x));
  await env.SESSIONS.put("ou:" + t.uid, JSON.stringify(mine));
  for (const o of rest) await env.SESSIONS.delete("o:" + o.id);
  try { await computePools(env, {}); } catch (e) {}
  const diff = payDiff(t), unpaidPart = !anyPaid ? "" : "";
  const told = await pushTo(deps, env, t.uid, `您的訂單已幫您合併成一張：${t.id}\n（原本的 ${rest.map((o) => o.id).join("、")} 已併入）\n共 ${t.qty} 件　合計 NT$${t.total.toLocaleString()}${mcn}${diff}\n\n合併後一起湊單、一起出貨，運費只算一次～`);
  return `好👌 已合併成 ${t.id}（併入 ${rest.map((o) => o.id).join("、")}）\n共 ${t.qty} 件　合計 NT$${t.total.toLocaleString()}　狀態：${t.status}${mcn}${diff}${unpaidPart}\n${told ? "已通知客人" : "LINE 沒有傳到客人，請自己跟他說"}`;
}
async function deleteOrder(env, id) {
  try { const o = JSON.parse((await env.SESSIONS.get("o:" + id)) || "null"); if (o && o.status !== "已取消") await revertMem(env, o); } catch (e) {} // 取消的時候就收回過了
  await env.SESSIONS.delete("o:" + id);
  const idx = JSON.parse((await env.SESSIONS.get("orders")) || "[]").filter((x) => x !== id);
  await env.SESSIONS.put("orders", JSON.stringify(idx));
}
// 目前有效會員人數（tier:<uid>）
async function memberCounts(env) {
  const c = { vip: 0, member: 0 };
  let cursor;
  do {
    const r = await env.SESSIONS.list({ prefix: "tier:", cursor });
    for (const k of r.keys) { const v = await env.SESSIONS.get(k.name); const tx = Number(await env.SESSIONS.get("tx:" + k.name.slice(5))) || 0; if (tx && tx < Date.now()) continue; if (c[v] != null) c[v]++; }
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  return c;
}
async function salesReport(env, range) {
  const now = nowTW(), today = now.toISOString().slice(0, 10);
  let from = today.slice(0, 7) + "-01", label = `${Number(today.slice(5, 7))} 月`;
  if (/今天|今日/.test(range)) { from = today; label = "今天"; }
  else if (/本週|這週|本周|這周/.test(range)) { const d = new Date(now); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); from = d.toISOString().slice(0, 10); label = "本週"; }
  else if (/全部|累計|總/.test(range)) { from = "2000-01-01"; label = "累計"; }
  else { const m = range.match(/(\d{1,2})\s*月/); if (m) { from = `${today.slice(0, 4)}-${String(m[1]).padStart(2, "0")}-01`; label = `${Number(m[1])} 月`; } }
  const to = label.endsWith("月") && label !== `${Number(today.slice(5, 7))} 月` ? from.slice(0, 7) : null;
  const all = await allOrders(env), CF = await costFactors(env);
  const items = {}; let rev = 0, profit = 0, n = 0, pcs = 0, pend = 0, pendAmt = 0;
  const mem = { vip: { q: 0, amt: 0 }, member: { q: 0, amt: 0 } };
  for (const o of all) {
    const d = (o.paidAt || o.at).slice(0, 10);
    const inRange = to ? d.startsWith(to) : d >= from;
    if (!inRange) continue;
    if (o.status === "已付款" || o.status === "已出貨") {
      n++; rev += o.total;
      for (const l of o.lines) {
        const c = lineCostReal(o, l, CF); profit += (l.price - c) * l.q;
        if (l.mem && mem[l.mem]) { mem[l.mem].q += l.q; mem[l.mem].amt += l.sub; continue; }
        pcs += l.q;
        const k = l.n; items[k] = items[k] || { q: 0, amt: 0 }; items[k].q += l.q; items[k].amt += l.sub;
      }
    } else if (OPEN.includes(o.status)) { pend++; pendAmt += o.total; }
  }
  const act = await memberCounts(env);
  const memTxt = `\n\n👑 會員方案\nVIP NT$1,000：賣出 ${mem.vip.q} 份 NT$${mem.vip.amt.toLocaleString()}\n一般 NT$100：賣出 ${mem.member.q} 份 NT$${mem.member.amt.toLocaleString()}\n目前有效會員：VIP ${act.vip} 位｜一般 ${act.member} 位`;
  const top = Object.entries(items).sort((a, b) => b[1].q - a[1].q).slice(0, 15).map(([k, v], i) => `${i + 1}. ${k}　×${v.q}　NT$${v.amt.toLocaleString()}`);
  return `📈 銷售狀況｜${label}\n\n已付款訂單：${n} 筆\n銷售件數：${pcs} 件（${Object.keys(items).length} 個品項）\n銷售額：NT$${rev.toLocaleString()}\n淨利：NT$${Math.round(profit).toLocaleString()}${rev ? `（毛利率 ${Math.round((profit / rev) * 100)}%）` : ""}\n\n🏆 品項銷量${top.length ? "\n" + top.join("\n") : "：還沒有"}${memTxt}\n\n⏳ 未付款訂單：${pend} 筆 NT$${pendAmt.toLocaleString()}（不算進銷售額）\n\n※ 淨利＝售價－成本（成本用報價公式算），還沒扣運費、匯款手續費等其他支出；會員費全額算淨利\n可以傳「銷售狀況 今天／本週／9月／累計」`;
}

async function ownerOrders(env, t, deps) {
  // 銷售狀況
  const sm = t.match(/^(銷售狀況|銷售|業績|銷售報表)\s*(.*)$/);
  if (sm) return await salesReport(env, sm[2] || "");
  // 客人訂單總覽
  if (/^(客人訂單|所有訂單|訂單追蹤|未完成訂單|追蹤訂單)$/.test(t)) {
    const open = (await allOrders(env, 500)).filter((o) => OPEN.includes(o.status));
    if (!open.length) return "目前沒有進行中的訂單👌";
    const byC = {};
    for (const o of open) (byC[o.lineName] = byC[o.lineName] || []).push(o);
    const cards = Object.entries(byC).map(([c, os]) => `👤 ${c}（${os.length} 筆）\n` + os.map((o) => orderCard(o)).join("\n"));
    const sum = open.reduce((a, o) => a + o.total, 0);
    return chunk(cards, `📋 進行中訂單 ${open.length} 筆　NT$${sum.toLocaleString()}\n（傳「ZO… 備註 內容」可以加備註）`);
  }
  // 某位客人的訂單：「小美 訂單」「小美的訂單」
  let m = t.match(/^(.+?)\s*的?\s*訂單$/);
  if (m && !/^(客人|所有|最新|未完成|我的)$/.test(m[1]) && !/^刪除|刪除$/.test(m[1]) && !/^Z[OW]\w{10}/i.test(m[1])) {
    const os = await findOrdersByName(env, m[1].trim());
    if (!os.length) return `找不到「${m[1]}」的訂單`;
    return chunk(os.slice(0, 10).map((o) => orderCard(o)), `👤 ${m[1]} 的訂單（${os.length} 筆）`);
  }
  // 刪除某位客人的訂單：「刪除 小美 的訂單」「小美 訂單刪除」
  m = t.match(/^刪除\s*(.+?)\s*的?\s*訂單$/) || t.match(/^(.+?)\s*的?\s*訂單\s*刪除$/);
  if (m && !/^Z[OW]/i.test(m[1])) {
    const os = (await findOrdersByName(env, m[1].trim())).filter((o) => o.status !== "已出貨");
    if (!os.length) return `找不到「${m[1]}」可以刪除的訂單`;
    if (os.length > 1) return `「${m[1]}」有 ${os.length} 筆訂單，請指定要刪哪一筆：\n` + os.map((o) => `・${o.id}　NT$${o.total.toLocaleString()}　${o.status}`).join("\n") + `\n\n傳「刪除 ZO…」`;
    await deleteOrder(env, os[0].id);
    return `🗑️ 已刪除「${os[0].lineName}」的訂單 ${os[0].id}（NT$${os[0].total.toLocaleString()}）`;
  }
  // 訂單編號相關
  m = t.match(/^(?:刪除\s*(Z[OW]\w{10})|(Z[OW]\w{10})\s*刪除)$/i);
  if (m) {
    const id = (m[1] || m[2]).toUpperCase();
    const o = JSON.parse((await env.SESSIONS.get("o:" + id)) || "null");
    if (!o) return `找不到訂單 ${id}`;
    await deleteOrder(env, id);
    return `🗑️ 已刪除訂單 ${id}（${o.lineName}　NT$${o.total.toLocaleString()}）`;
  }
  m = t.match(/^(Z[OW]\w{10})\s+([\s\S]+)$/i);
  if (!m) return null;
  const id = m[1].toUpperCase(), cmd = m[2].trim();
  if (/^(已付款|已出貨|取消|分批出貨|國際運費)(\s|$)/.test(cmd)) return null; // 交給狀態指令
  const o = JSON.parse((await env.SESSIONS.get("o:" + id)) || "null");
  if (!o) return `找不到訂單 ${id}`;
  // 備註
  let x = cmd.match(/^(?:備註|狀況|註記)[\s:：]*([\s\S]*)$/);
  if (x) { o.memo = x[1].trim().slice(0, 200); await saveOrder(env, o); return `📝 ${id} 備註已更新：${o.memo || "（已清除）"}`; }
  // 收件資料
  x = cmd.match(/^(?:地址|門市|收件地址)[\s:：]*(.+)$/);
  if (x) { o.form.addr = x[1].trim().slice(0, 150); await saveOrder(env, o); return `好👌 ${id} 地址改成：${o.form.addr}`; }
  x = cmd.match(/^(?:電話|手機)[\s:：]*(.+)$/);
  if (x) { o.form.phone = x[1].trim().slice(0, 20); await saveOrder(env, o); return `好👌 ${id} 電話改成：${o.form.phone}`; }
  x = cmd.match(/^(?:收件人|姓名)[\s:：]*(.+)$/);
  if (x) { o.form.name = x[1].trim().slice(0, 40); await saveOrder(env, o); return `好👌 ${id} 收件人改成：${o.form.name}`; }
  const find = (kw) => { const ix = String(kw).match(/^#(\d+)$/); if (ix) { const l = o.lines[Number(ix[1]) - 1]; return l ? [l] : []; } const ex = o.lines.filter((l) => l.n === kw); return ex.length ? ex : o.lines.filter((l) => l.n.includes(kw) || l.jan === kw); };
  // 刪除品項：「ZO… 刪 小八」
  x = cmd.match(/^(?:刪除?|拿掉|移除)\s*(.+)$/);
  if (x) {
    const hit = find(x[1].trim());
    if (!hit.length) return `${id} 裡找不到「${x[1]}」`;
    if (hit.length > 1) return `「${x[1]}」對到好幾款，請打更完整的名稱：\n` + hit.map((l) => "・" + l.n).join("\n");
    o.lines = o.lines.filter((l) => l !== hit[0]);
    if (!o.lines.length) { await deleteOrder(env, id); return `🗑️ ${id} 品項都刪完了，整張訂單已刪除`; }
    recalc(o); const cn = await reconcileCoupons(env, o); closeIfShipped(o); await saveOrder(env, o);
    const told = await notifyCustomer(env, deps, o, `您的訂單 ${id} 已更新：移除「${scrub(hit[0].n)}」\n新的合計 NT$${o.total.toLocaleString()}${cn}`);
    return `好👌 ${id} 已移除「${hit[0].n}」\n新合計 NT$${o.total.toLocaleString()}${told}${cn}${payDiff(o)}`;
  }
  // 加品項：「ZO… 加 4970381929411 3」
  x = cmd.match(/^(?:加|新增|加入)\s*(.+?)\s+(\d+)\s*(?:個|件|盒)?$/);
  if (x && deps.loadCatalog) {
    const zm = x[1].trim().match(/^(.+\S)[\s・]+尺寸\s*(\S{1,12})$/), kw = zm ? zm[1] : x[1].trim(), q = Number(x[2]); // 女裝可以寫尺寸：「加 高腰牛仔褲 尺寸 M 2」
    const pool = slim(await deps.loadCatalog(env), deps.isExpired || (() => false));
    const hits = pool.filter((p) => p.jan === kw || p.n.includes(kw));
    if (!hits.length) return `目錄裡找不到「${kw}」`;
    if (hits.length > 1 && !hits.find((h) => h.jan === kw)) return `「${kw}」對到 ${hits.length} 款，請用 JAN 碼或更完整的名稱：\n` + hits.slice(0, 8).map((h) => `・${h.n}（${h.jan}）`).join("\n");
    const it = hits.find((h) => h.jan === kw) || hits[0];
    if (it.inq) return "「" + it.n + "」是私訊詢價商品，沒有確認售價，不能加進訂單";
    const price = o.tier === "vip" ? it.v : it.g;
    const wm = isWomenLine(it), sz = wm && zm ? zm[2].toUpperCase() : "", nm = sz ? `${it.n}・尺寸 ${sz}` : it.n;
    const ex = o.lines.find((l) => l.k === it.k && (l.sz || "") === sz); // 尺寸不一樣就分開一列
    if (ex) ex.q += q; else o.lines.push({ k: it.k, img: it.img || "", n: nm, ...(sz ? { sz } : {}), b: it.b, jan: it.jan, q, price, cost: it.mem ? 0 : costOf(it), sub: 0, box: it.box, moq: it.moq, mem: it.mem || "" });
    recalc(o); const cn = await reconcileCoupons(env, o); await saveOrder(env, o);
    const told = await notifyCustomer(env, deps, o, `您的訂單 ${id} 已更新：加入「${scrub(nm)}」×${q}\n新的合計 NT$${o.total.toLocaleString()}${cn}`);
    return `好👌 ${id} 已加入「${nm}」×${q}\n新合計 NT$${o.total.toLocaleString()}${told}${wm && !sz ? "\n這款沒有寫尺寸，記得跟客人確認" : ""}${cn}${payDiff(o)}`;
  }
  // 改數量：「ZO… 小八 改 24」「ZO… 小八 24個」
  x = cmd.match(/^(.+?)\s*(?:改成?|改為|數量|→|=)?\s*(\d+)\s*(?:個|件|盒)?$/);
  if (x) {
    const hit = find(x[1].replace(/(改成?|改為|數量)$/, "").trim());
    if (!hit.length) return `${id} 裡找不到「${x[1]}」`;
    if (hit.length > 1) return `「${x[1]}」對到好幾款，請打更完整的名稱：\n` + hit.map((l) => "・" + l.n).join("\n");
    const q = Number(x[2]);
    if (q === 0) o.lines = o.lines.filter((l) => l !== hit[0]); else hit[0].q = q;
    if (!o.lines.length) { await deleteOrder(env, id); return `🗑️ ${id} 品項都刪完了，整張訂單已刪除`; }
    recalc(o); const cn = await reconcileCoupons(env, o); if (q === 0) closeIfShipped(o); await saveOrder(env, o);
    const told = await notifyCustomer(env, deps, o, `您的訂單 ${id} 已更新：「${scrub(hit[0].n)}」數量改為 ${q}\n新的合計 NT$${o.total.toLocaleString()}${cn}`);
    return `好👌 ${id}「${hit[0].n}」改成 ${q} 個\n新合計 NT$${o.total.toLocaleString()}${told}${cn}${payDiff(o)}`;
  }
  return `看不懂這個訂單指令😂 可以用：\n・${id} 備註 內容\n・${id} 小八 改 24\n・${id} 刪 小八\n・${id} 加 JAN碼 3\n・${id} 地址 新地址\n・刪除 ${id}\n・${id} 已付款／已出貨／取消`;
}

// 給商家後台用
export { LIFF_ID, TIER_NAME, sign, verifyToken, allOrders, saveOrder, deleteOrder, lineCost, situation, OPEN, payDiff, slim, catsOf, getCoupons, saveCoupons, revertMem, pushTo, nowMin };
export const CAT_NAMES = () => CATS.concat(WEB_CATS).map((c) => c.k);

// AI 報價時用的商品卡片
export async function productCards(env, uid, items, altText) {
  const tier = await getTier(env, uid);
  const link = await shopLink(env, uid);
  const seen = new Set();
  const list = items.map((it) => (it && it.hid && it._alt ? it._alt : it)).filter((it) => it && it.img && !it.hid && !seen.has(it) && seen.add(it));
  const bubbles = list.slice(0, 12).map((it) => bubble(it, tier, link));
  if (!bubbles.length) return null;
  return { type: "flex", altText: (altText || "商品報價").slice(0, 300), contents: { type: "carousel", contents: bubbles } };
}

// ---------- 會員方案卡片（客人打 會員／VIP／$1000／$100…） ----------
const RAW_IMG = "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/";
function memBubble(title, price, perks, img, btn, uri, dark) {
  const fg = dark ? "#FFFFFF" : "#161616", sub = dark ? "#C9CCD0" : "#6B6F75";
  return { type: "bubble", size: "kilo",
    hero: { type: "image", url: img, size: "full", aspectRatio: "1:1", aspectMode: "cover" },
    body: { type: "box", layout: "vertical", spacing: "sm", backgroundColor: dark ? "#161616" : "#FFFFFF", contents: [
      { type: "text", text: title, weight: "bold", size: "lg", color: fg },
      { type: "text", text: price, weight: "bold", size: "xl", color: dark ? "#E9C46A" : "#9E1B1B" },
      ...perks.map((p) => ({ type: "text", text: "✓ " + p, size: "xs", color: sub, wrap: true })) ] },
    footer: { type: "box", layout: "vertical", backgroundColor: dark ? "#161616" : "#FFFFFF", contents: [{ type: "button", style: "primary", color: dark ? "#9E1B1B" : "#161616", height: "sm", action: { type: "uri", label: btn, uri } }] } };
}
export async function membershipCards(env, uid) {
  const link = (await shopLink(env, uid)) + "&q=" + encodeURIComponent("會員方案");
  const tier = await getTier(env, uid);
  const bubbles = [
    memBubble("👑 VIP 會員", "NT$1,000／月", ["每月 10 張國內＋10 張國際運費券", "每月送 NT$1,000 購物金（5 張 $200，每筆滿 $3,000 用 1 張）", "全館 VIP 價，每件比一般價便宜最多 NT$30", "真正少量叫貨：每款照商品起批數（很多款 2～3 件），沒有總件數限制（依廠商湊單、需等待）", "新品優先通知"], RAW_IMG + "member_vip.jpg?v=2", "加入 VIP 會員", link, true),
    memBubble("一般會員", "NT$100／月", ["每月 5 張國內運費券", "每款照商品起批數（很多款 2～3 件），不同款混批 21 件", "商品用一般價"], RAW_IMG + "member_gen.jpg?v=2", "加入一般會員", link, false),
  ];
  const mi = await memberInfo(env, uid);
  const exp = mi.until ? `有效到 ${fmtDay(mi.until)}（還有 ${mi.days} 天）` : "";
  const head = tier === "vip" ? `您已經是 VIP 會員囉👑 ${exp}\n要續約可以點下面直接下單，會從到期日往後延長～` : tier === "member" ? `您目前是一般會員，${exp}\n升級 VIP 每月 10 張國內＋10 張國際運費券、每件最多再便宜 NT$30、沒有總件數限制👇` : "ZOARÉ 批發會員方案👇 付款完成會自動開通，效期 1 個月";
  const out = [{ type: "flex", altText: head, contents: { type: "carousel", contents: bubbles } }];
  if (tier !== "none") out.unshift({ type: "text", text: head });
  return out;
}

// ---------- 新朋友加入的歡迎訊息 ----------
const INTRO_V = "20261026";
export const introVideoMsg = () => ({ type: "video", originalContentUrl: SHOP_BASE + "/m/intro.mp4?v=" + INTRO_V, previewImageUrl: SHOP_BASE + "/m/intro.jpg?v=" + INTRO_V });
export async function welcomeMessages(env, uid, name) {
  const link = await shopLink(env, uid);
  const hi = name ? `${name} 您好～` : "您好～";
  const text = `${hi}歡迎加入 ZOARÉ 🎉（下面有 2 分鐘影片，從選單一步一步教您怎麼買👇）
我們是日本角色商品批發，吉伊卡哇、三麗鷗、寶可夢、史努比、角落生物…上千款日本正版商品，集單預購、批發價直送台灣🇯🇵
日本廠商要湊滿一定金額才接單，我們幫大家依廠商合併湊單，商城每個商品下面都看得到湊單進度

━━ 怎麼買？3 個步驟 ━━
① 找商品：直接在這裡打角色名字，例如「吉伊卡哇」「酷洛米」，馬上傳商品卡片給您
② 看清楚：每張卡片都有價格、起批數、結單日
③ 下單：按卡片上的「我要訂購」，或打開您的專屬商城👇
${link}
（這是您專用的連結，價格會自動套用您的會員價，請不要轉傳）
付款用 LINE Pay，付完在這裡傳付款截圖，系統自動對帳

━━ 查報價小技巧 ━━
・找特定款式：加細項，例如「吉伊卡哇 相框」「小八 S娃」
・手上有照片或條碼：直接傳圖片、JAN 條碼或商品編號（圖片限我們官方 LINE／社群發佈過的商品）
・慢慢逛：點下方選單「批發商城」，或「熱賣推薦」看大家都在買的
・看新品、快結單的商品：點「新品上線」
・查訂單：點「訂單查詢」`;
  const text2 = `━━ 起批數怎麼算？ ━━
・非會員：每款照商品起批數（很多款 2～3 件），整張訂單滿 NT$3,000
・一般會員：每款照商品起批數（很多款 2～3 件），不同款混批合計 21 件
・VIP 會員：每款照商品起批數就能少量下單，沒有總件數限制
・所有訂單都依廠商湊單：同一廠商所有客人已付款的訂單湊滿約 NT$30,000 就向日本叫貨，先付款先寄
・湊滿叫貨後約 2～3 週到貨
・湊滿時會用 LINE 問您要這批出貨還是順延（想等其他廠商一起寄可以選順延）
・一張訂單有多家廠商時，哪家先到貨就先寄哪家

━━ 運費／寄送 ━━
・一律用 7-11 賣貨便寄出（下單時填 7-11 取貨門市）
・每次出貨國內運費 NT$38，國際運費每公斤 NT$300（未滿 1 公斤以 1 公斤計；總重未滿 5 公斤每公斤加 NT$100）
・會員每月送運費券，出貨時自動折抵
👉 想少量多樣進貨，加入會員最划算

━━ 會員方案 ━━
👑 VIP 會員 NT$1,000／月（推薦）
・每月 10 張國內＋10 張國際運費券
・每月送 NT$1,000 購物金（5 張 $200 券，每筆訂單滿 $3,000 用 1 張，30 天內有效）
・全館 VIP 價，每件最多再便宜 NT$30
・真正少量叫貨，沒有總件數限制
・新品優先通知
🔹 一般會員 NT$100／月：每月 5 張國內運費券，不同款混批 21 件

點下面卡片就能直接加入，付款完成自動開通👇`;
  const qrs = [["🔥 熱賣推薦", "熱賣推薦"], ["吉伊卡哇", "吉伊卡哇"], ["三麗鷗", "三麗鷗"], ["✨ 新品上線", "新品上線"], ["加入 VIP", "會員方案"]];
  const cards = await membershipCards(env, uid);
  cards[0].quickReply = { items: qrs.map(([l, t]) => ({ type: "action", action: { type: "message", label: l, text: t } })) };
  const video = introVideoMsg();
  const base = [{ type: "text", text }, video, { type: "text", text: text2 }];
  // 社群二維碼：放在會員卡片前面（快速回覆按鈕要留在最後一則）；超過 5 則就改成文字連結
  if (base.length + 1 + cards.length <= 5) return [...base, communityCard(), ...cards];
  base[2] = { type: "text", text: text2 + `\n\n📣 加入 ZOARÉ LINE 社群，新品、開團第一時間看到👇\n${COMMUNITY_URL}` };
  return [...base, ...cards];
}

// 下單會員方案但 3 天內沒付款 → 恢復原本等級並通知老闆（每次排程檢查）
export async function memExpiry(env, deps) {
  const ids = JSON.parse((await env.SESSIONS.get("orders")) || "[]");
  const limit = new Date(Date.now() + 8 * 3600e3 - 3 * 86400e3).toISOString().slice(0, 16).replace("T", " ");
  const owner = await env.SESSIONS.get("owner");
  const late = (o) => o && o.memGranted && !o.memReverted && !o.paidAt && UNPAID_ST.includes(o.status) && o.at <= limit;
  for (const { id } of (await readMany(env, ids.map((x) => "o:" + x))).filter(late)) {
    const o = JSON.parse((await env.SESSIONS.get("o:" + id)) || "null"); // 收回前一張的時候可能動到這一張，重讀一次
    if (!late(o)) continue;
    const now = await revertMem(env, o);
    await env.SESSIONS.put("o:" + id, JSON.stringify(o), { expirationTtl: 180 * 86400 });
    if (owner) await pushTo(deps, env, owner, `⏰ ${o.lineName} 的會員方案訂單 ${o.id} 超過 3 天沒付款，這張給的會員收回了，現在是${TIER_NAME[(now && now.tier) || "none"]}\n之後客人付款、你傳「${o.id} 已付款」就會重新開通`);
  }
}

// ---------- 圖文選單：新品上線／熱賣推薦 的商品卡片 ----------
const okItem = (it, isExpired) => it && it.img && !it.hid && !isExpired(it) && !/缺貨|停售|截止/.test(it.st || "") && cleanName(it);
const famKey = (it) => { const t = String(it.n || "").split(/[/／]/)[0].trim().split(/\s+/); return (it.b || "") + "|" + t.slice(0, Math.max(1, Math.min(2, t.length - 1))).join(" "); };
const cleanName = (it) => !/[\u30a0-\u30ff\u3040-\u309f]{2}/.test(String(it.n || ""));
function mixBrands(list, n) { // 輪流從不同品牌挑，避免全部同一家
  const g = new Map(); for (const it of list) { const b = it.b || ""; if (!g.has(b)) g.set(b, []); g.get(b).push(it); }
  const lists = [...g.values()].map((l) => diverse(l, n)), out = [];
  for (let i = 0; out.length < n && lists.some((l) => l.length > i); i++) for (const l of lists) { if (l[i]) out.push(l[i]); if (out.length >= n) break; }
  return out;
}
function diverse(list, n) {
  const seen = new Set(), out = [];
  for (const it of list) { const k = famKey(it); if (seen.has(k)) continue; seen.add(k); out.push(it); if (out.length >= n) break; }
  return out;
}
// 同一款商品有「預購」和「日本現貨」兩種來源：把兩邊互相連起來（LINE 卡片一起顯示兩種價格）
export function linkAlts(items) {
  const m = new Map(items.map((it) => [keyOf(it), it]));
  for (const it of items) if (it.alt) { const p = m.get(it.alt); if (p) Object.defineProperty(it, "_alt", { value: p, enumerable: false, configurable: true, writable: true }); }
}
export function newPicks(items, isExpired, n = 10) {
  return mixBrands(items.filter((it) => okItem(it, isExpired)).sort((a, b) => String(b.ad || "").localeCompare(String(a.ad || ""))).slice(0, 1500), n);
}
export async function hotPicks(env, items, isExpired, n = 10) {
  const by = new Map(items.map((it) => [keyOf(it), it]));
  const cnt = new Map();
  try {
    for (const o of await allOrders(env, 300)) {
      if (o.status === "已取消") continue;
      for (const l of o.lines || []) if (!l.mem && by.has(l.k)) cnt.set(l.k, (cnt.get(l.k) || 0) + (l.q || 1));
    }
  } catch (e) {}
  const ranked = [...cnt.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => by.get(k)).filter((it) => okItem(it, isExpired));
  const HOT = /吉伊卡哇|ちいかわ|三麗鷗|サンリオ|Hello Kitty|酷洛米|大耳狗|寶可夢|史努比|蠟筆小新|拉拉熊|角落生物/i;
  const fill = items.filter((it) => okItem(it, isExpired) && HOT.test((it.n || "") + (it.b || "")) && /現貨|◎|○|有貨/.test(it.st || ""))
    .sort((a, b) => { const P = /絨毛|娃娃|吊飾|鑰匙圈|公仔|收納包|斜背包/; return (P.test(b.n) - P.test(a.n)) || String(b.ad || "").localeCompare(String(a.ad || "")); });
  const top = diverse(ranked, n);
  return diverse([...top, ...mixBrands(fill.slice(0, 600), n)], n);
}
