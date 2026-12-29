// ZOARÉ 調度台 — 所有 AI 共用的記憶，和自動開的專案（文案、製圖、社群…）
//
// 每個 AI 都有自己的腦袋，彼此不知道對方記得什麼。所以記憶放在調度台這一份，大家開工前都來同一個地方看：
//   規矩   你說過的「以後都…」（就是技能，這裡不另外存一份，永遠跟技能頁一樣）
//   學到的 bot 自己解決問題之後記下來的做法、你退回時說的話
//   參考   你自己寫的、從別的 AI 搬進來的
//   成果   每一站做完的東西：什麼時候、誰做的、哪一件事（同一件事做很多次的，只留一筆、記次數）
// 專案不用自己開：第一次有哪一種工作，就自動開那一個；之後同一種的都放進去。你也可以自己開（「開一個聖誕節活動的專案」）。
//
// 這個 app 讀不到 ChatGPT、Claude、Grok 自己的記憶：要它把記得的事列出來、貼進來（bringIn）；反過來也可以整份帶過去給它（carryText）。
// 存在這台裝置。電話、email、長的號碼存進來之前就遮掉，因為這裡的東西會拿去給別的 AI 看。

import { asksMe } from "./asking.js";
import { createStore } from "../core/store.js";
import { md, sp } from "../core/format.js";
import { toHant } from "../core/hant.js";
import { desk, clockNow, getTask } from "./console.js";
import { listAis, listBots, getAi, getBot, botOf, whoDoes } from "./crew.js";
import { getModule, matchModules, detectSkill, skillTouches, fileRules, isJobClause, isJot, namesPerson, justPolite, parseRecur, tuckIn, MIN, HOUR, DAY } from "./dispatch.js";

const KEEP_MADE = 30, KEEP_NOTES = 60, MAX_TEXT = 120, MAX_NAME = 10, MAX_OWN = 20, MAX_LINES = 80, MAX_SAY = 200;      // MAX_SAY：一句沒有標點、超過這麼長的是貼進來的內容，不是在交代

/** 會自動開的專案。mods＝哪些功能的東西放這裡｜holds＝裡面放什麼（也是告訴 AI 去哪找的那一句） */
export const PLACES = [
  { id: "copy", name: "文案", icon: "edit", mods: ["copy"], holds: "貼文、標題、商品介紹" },
  { id: "poster", name: "製圖", icon: "image", mods: ["poster"], holds: "宣傳圖、倒數圖、圖卡" },
  { id: "social", name: "社群", icon: "send", mods: ["post", "blast", "patrol"], holds: "發過的貼文、群發、找到的名單" },
  { id: "guest", name: "客人", icon: "chat", mods: ["cs", "quote", "member"], holds: "回覆、報價、會員" },
  { id: "order", name: "訂單出貨", icon: "box", mods: ["order", "recon", "arrive", "ship"], holds: "訂單、對帳、到貨、寄件" },
  { id: "maker", name: "叫貨", icon: "layers", mods: ["vendor", "pool"], holds: "廠商條件、叫貨單" },
  { id: "goods", name: "商品資料", icon: "grid", mods: ["catalog"], holds: "品名、尺寸、上架資料" },
  { id: "site", name: "網站", icon: "globe", mods: ["code"], holds: "網站、app 改過什麼" },
  { id: "books", name: "報表", icon: "chart", mods: ["report"], holds: "營收、銷售、匯率" },
  { id: "files", name: "檔案", icon: "folder", mods: ["archive"], holds: "合約、備份、記下來的事" },
  { id: "invest", name: "股票", icon: "target", mods: ["stock"], holds: "看盤重點" },
  { id: "gig", name: "接案", icon: "bag", mods: ["gig"], holds: "案子、提案" },
];
/** 每個 AI 都要先知道的（品牌、語氣、不能做的事）：一直都在，不用開 */
export const COMMON = { id: "all", name: "大家都要知道", icon: "star", mods: [], holds: "品牌、語氣、不能做的事" };
const PLACE = new Map([COMMON, ...PLACES].map((p) => [p.id, p]));
const HOME = new Map(PLACES.flatMap((p) => p.mods.map((m) => [m, p.id])));
/** 這個功能做的東西放哪一個專案（代號） */
export const homeOf = (moduleId) => HOME.get(moduleId) || "files";

/** 這幾站做好的東西會放在哪幾個專案（還沒開的，開工的時候會自動開）→ [名字]。task 有給：你說過「以後…都放在某某專案」的照你說的 */
export const homesOf = (steps, task = null) => [...new Set(steps.map((x) => (isJot(x) ? "files" : homeFor(task, x))))].map(nameAt);
const nameAt = (id) => getProject(id)?.name || PLACE.get(id).name;

const INITIAL = {
  projects: [],                  // 開好的專案 [{ id, name, at, by: "auto"|"you", words? 你自己開的才有：提到這些字的事都算, task? 因為哪一件事自動開的 }]
  notes: [],                     // [{ id, project, kind: "learn"|"ref"|"made", text, at, on, n 幾次, by: "bot"|"you"|"ai", ai, bot, module?, from? 從哪件事來的, task? 那件事的代號, all? 交代的整句話（太長、上面那句放不下的才有：專案的名字可能在後面） }]
  seen: [],                      // 已經收過、而且還留在調度台上的
  met: [],                       // 已經替它開過專案的站：一站只開一次，你收掉了就不會自己又冒出來
  seeded: false,
};
const okText = (x) => typeof x === "string" && x !== "";
const okNum = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0;
const KINDS = new Set(["learn", "ref", "made"]);

/** 存下來的東西先整理過：壞掉的列拿掉，其他照用。專案那一列只是缺了名字、時間的，補起來就好：整列拿掉的話，裡面記的好好的東西會跟著不見 */
const WORDY = ["from", "ai", "bot", "module", "task", "by", "all"];
function clean(s) {
  const rows = s.projects.filter((p) => p && okText(p.id) && p.id !== "all").map((p) => ({ ...p, name: okText(p.name) ? p.name : PLACE.get(p.id)?.name || (Array.isArray(p.words) && p.words.find(okText)) || "沒有名字", at: okNum(p.at) ? p.at : 0 })).map((p) => (PLACE.has(p.id) ? p : { ...p, words: Array.isArray(p.words) ? p.words.filter(okText) : [p.name] }));
  const kept = new Set(["all", ...PLACE.keys(), ...rows.map((p) => p.id)]), good = s.notes.filter((n) => n && okText(n.id) && kept.has(n.project) && KINDS.has(n.kind) && okText(n.text) && okNum(n.at)), ids = new Set(["all", ...rows.map((p) => p.id)]);
  for (const n of good) if (!ids.has(n.project)) { ids.add(n.project); rows.push({ id: n.project, name: PLACE.get(n.project).name, at: n.at, by: "auto" }); }
  const notes = good.map((n) => {
    const x = { ...n, on: n.on !== false, n: okNum(n.n) && n.n >= 1 ? n.n : 1 };
    for (const k of WORDY) if (k in x && typeof x[k] !== "string") delete x[k];
    return x;
  });
  return { ...s, projects: rows, seen: s.seen.filter(okText), met: s.met.filter(okText), notes };
}
export const memory = createStore("memory", INITIAL, { version: 1, clean });
const S = () => memory.get();
const uid = (p) => p + Math.random().toString(36).slice(2, 8);
const cut = (x, max) => { const a = [...String(x || "").trim().replace(/\s+/g, " ")]; return a.length > max ? a.slice(0, max - 1).join("") + "…" : a.join(""); };

/** 一條放不下的（貼了一整段進來）：從句號、逗號的地方分成幾條，一個字都不丟。head＝每一條前面都要帶著的（不要：、退換貨規定：） */
function pieces(text, head = "") {
  const room = MAX_TEXT - [...head].length, all = String(text || "").trim().replace(/\s+/g, " "), long = (x) => [...x].length;
  if (long(all) <= room) return all ? [head + all] : [];
  const rows = [];
  const parts = (re) => (t) => (long(t) <= room ? [t] : t.match(re) || [t]);      // 先用句號分，還是太長的再用逗號，最後才照字數
  for (const p of [all].flatMap(parts(/[^。！？!?；;]+[。！？!?；;]*/g)).flatMap(parts(/[^，,、\s]+[，,、\s]*/g)).flatMap(parts(new RegExp(`[^]{1,${room}}`, "gu")))) {
    if (rows.length && long(rows[rows.length - 1] + p) <= room) rows[rows.length - 1] += p; else rows.push(p);
  }
  return rows.map((r) => head + r.trim().replace(/[，,、；;]+$/, "")).filter((r) => r.length > head.length);
}

/* 認電話、帳號用的那一份：全形的數字、英文、冒號、括號換成半形，各種橫線換成 -。一個字換一個字，找到的位置就是原文的位置。
   ，！？；不換：連結、帳號寫到那裡就停了 */
const thin = (t) => t.replace(/[\uFF02-\uFF0B\uFF0D-\uFF1A\uFF1C-\uFF1E\uFF20-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\u3000/g, " ");
// 每一條的第一組是「前面要留著的字」。電話中間不管怎麼隔（空格、- . / 括號）都算；後面還接著 -數字 的不是電話，是一長串帳號的一段
const GAP = "[-./_\\s]{0,3}", TEL_START = "(^|[^\\d-]|[^\\d]-)";
const TEL_TW = `(?:\\(?(?:\\+|00)?886\\)?${GAP}(?:\\(?0\\)?)?|\\(?0)(?:9${GAP}(?:\\d{4}${GAP}\\d{4}|\\d\\d${GAP}\\d{3}${GAP}\\d{3}|(?:\\d\\d${GAP}){3}\\d\\d)|800${GAP}\\d{3}${GAP}\\d{3}|[2-8]\\)?${GAP}\\d{3,4}${GAP}\\d{4}|[2-8]\\d\\)?${GAP}\\d{3}${GAP}\\d{3,4}|[2-8]\\d\\d\\)?${GAP}\\d{5})`;
const TEL = new RegExp(`${TEL_START}(?:${TEL_TW}|\\+\\d{1,3}(?:[-.\\s()]{0,2}\\d){7,12})(?!-?\\d)(?:\\s*(?:#|分機)\\s*\\d{1,5})?`, "g");
const TEL_WORDS = /()[零〇一二三四五六七八九]{8,}/g;
const EMAIL = /()[\w.+-]{1,64}\s?@\s?(?:[\w-]+(?:\.[\w-]+)+|(?:gmail|yahoo|hotmail|outlook|icloud)(?![\w-]))/gi;
const LINK = /()(?:https?:\/\/|www\.|(?:[a-z\d-]{1,40}\.)+[a-z]{2,12}\/)[!-~]*[\w/~=#&%-]/gi;
// 「LINE ID：」「賴是 @」後面的就是帳號；只隔一個空格的，要像帳號（字母開頭、裡面有數字或 _ .）才算，「LINE VOOM」「LINE 1080x1350」不是
const LINE_ID = /((?:^|[^a-z])(?:line|賴)\s*(?:的\s*)?(?:id|帳號)\s*(?:是|[:=])?\s*|(?:^|[^a-z])(?:line|賴)\s*(?:是|[:=])?\s*(?=@|[a-z][\w.-]*[\d_.][\w.-]))@?[a-z\d][\w.-]{3,}/gi;
const SECRET = /((?:密碼|驗證碼|password|passwd|pwd)\s*(?:是|為|叫|改成|換成|改為|[:=])?\s*)[!-~]{4,}/gi;
// 是日期、幾點到幾點、多少錢：先放一邊，不要當成帳號
const DATE = /(^|\D)(?:(?:19|20)\d\d([-./])(?:0?[1-9]|1[0-2])\2(?:0?[1-9]|[12]\d|3[01])|(?:0?[1-9]|1[0-2])\/(?:0?[1-9]|[12]\d|3[01]))(?!\d)/g;
const DAY8 = /(^|\D)(?:19|20)\d\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?!-?\d)/g;
const HOURS = /(^|[^\d-])(?:[01]\d|2[0-4])[0-5]\d\s?-\s?(?:[01]\d|2[0-4])[0-5]\d(?!-?\d)/g;
const MONEY = /(^|\D)(?:(?:nt\s?)?\$\s*[1-9]\d*(?:-[1-9]\d*)?|[1-9]\d*(?:-[1-9]\d*)?\s*(?:元(?!大)|塊|圓|萬(?![\u4e00-\u9fff])))/gi;
// 手機、刷卡後面要直接接號碼才算：「手機殼 1200 1500 1800」「刷卡價 …」講的是東西和價錢
const LABELED = /((?:帳號|帳戶|卡號|統編|統一編號|身[分份]證(?:字號)?|電話|市話)[^\d，。；\n]{0,6}|(?:手機|刷卡|信用卡)(?:號碼?|是|為|[:(\s.=])*)\d(?:[-./_\s()]{0,2}\d){5,}/g;
// 條碼、貨號是商品的，不是人的：留著，之後才查得到同一款
const GOODS = /(?:JAN|EAN|UPC|SKU|ISBN|條碼|國際碼|貨號|款號|品番|型號|料號|商品(?:編號|代碼|id)?)[^\d\n，。；]{0,6}(?:\d{6,14}[\s、,，/和跟]{1,3})*$/i;
const barcode = (d) => /^(?:4[59]\d|69\d|880|471|489)\d{10}$/.test(d) && [...d].reduce((n, c, i) => n + Number(c) * (i % 2 ? 3 : 1), 0) % 10 === 0;
const SPACED = /(^|[^\d./_-])\d+(?:\s{1,3}\d+)+(?![./_-]?\d)/g, JOINED = /(^|\D)\(?\d+(?:\)?[-./_]{1,2}\d+|\)\d+)*/g;
/** 尺寸、價格、年份那種一排數字：沒有 0 開頭的，一路變大（或變小），而且是整數或一格一格的。帳號、卡號不會這樣排 */
function isRange(g) {
  const v = g.map(Number), step = g.length > 2 ? 5 : 10, one = (sign) => v.every((x, i) => !i || (x - v[i - 1]) * sign > 0);
  if (g.length < 2 || !(one(1) || one(-1))) return false;
  return g.every((x) => x.length < 3) || (g.every((x) => x[0] !== "0") && (v.every((x) => x % step === 0 || x % 100 === 99) || v.every((x, i) => !i || Math.abs(x - v[i - 1]) <= 20)));
}
/** 好幾個價錢、件數排在一起（1290 1580 1380）：每一個都不是 0 開頭，尾數都是 0 或 9。帳號、卡號不會這麼剛好 */
const prices = (g) => g.length > 1 && g.every((x) => x.length < 6 && x[0] !== "0" && /[09]$/.test(x));
/** 剩下的一長串數字要不要遮：8 個數字以上就算，除了尺寸、範圍、小數。中間用空格隔開的常常是好幾個價錢、數量，像卡號、帳號那樣長的才算 */
function isNumber(run, spaced) {
  const g = run.split(/\D+/).filter(Boolean), n = g.join("").length;
  if (n < 8 || isRange(g) || /^\d{1,3}\.\d+$/.test(run)) return false;
  if (!spaced) return true;
  return !prices(g) && (g.some((x) => x.length > 2 && x[0] === "0") || g.every((x) => x.length === 4) || n >= 12);
}
const TEL_GONE = "（電話不記）", NUM_GONE = "（號碼不記）";
/** 派工作出去的那幾句：密碼、驗證碼拿掉（只留在這支手機），其他的號碼、連結是做事要用的，留著 */
export function noSecret(text) {
  const a = String(text || "");
  let out = "", at = 0;
  for (const m of thin(a).matchAll(SECRET)) { out += `${a.slice(at, m.index + m[1].length)}（密碼不帶出去）`; at = m.index + m[0].length; }
  return out + a.slice(at);
}
/**
 * 存進來之前：簡體換成繁體；電話、email、連結、LINE 帳號、密碼、長的號碼（帳號、訂單編號、卡號）遮掉，因為記憶會拿去給別的 AI 看。
 * 日期、尺寸、價格、幾點到幾點不是號碼，留著。
 */
export function mask(text) {
  let a = toHant(text), b = thin(a);
  const hide = (re, word, ok = () => true) => {
    let x = "", y = "", at = 0;
    for (const m of b.matchAll(re)) {
      const from = m.index + m[1].length, to = m.index + m[0].length;
      if (!ok(b.slice(from, to), b.slice(to), b.slice(0, from))) continue;
      x += a.slice(at, from) + word; y += b.slice(at, from) + word; at = to;
    }
    a = x + a.slice(at); b = y + b.slice(at);
  };
  const skip = (re) => { b = b.replace(re, (m, lead) => lead + "·".repeat(m.length - lead.length)); };
  hide(EMAIL, "（email 不記）"); hide(LINK, "（連結不記）"); hide(LINE_ID, "（帳號不記）"); hide(SECRET, "（密碼不記）");
  skip(DATE); hide(TEL, TEL_GONE); hide(TEL_WORDS, TEL_GONE); hide(LABELED, NUM_GONE, (x, after) => !/^\s*(?:元(?!大)|塊|圓)/.test(after) && !prices(x.split(/\s+/))); skip(MONEY); skip(DAY8); skip(HOURS);
  hide(SPACED, NUM_GONE, (x) => isNumber(x, true)); hide(JOINED, NUM_GONE, (x, after, before) => isNumber(x, false) && !barcode(x) && !GOODS.test(before.slice(-120)));
  return a;
}
/** 「（電話不記）」這種記號：分專案、取名字的時候不看 */
const GONE = /（[^（）]{2,9}不記）/g;
const LABEL = "(?:(?:聯絡|行動|公司|家裡|市內|客服|專線)?電話|手機(?:號碼?)?|門號|專線|號碼|帳號|帳戶|戶頭|卡號|信用卡|銀行|匯款|轉帳|信箱|郵件|e-?mail|賴|line(?:\\s*(?:id|帳號))?|id|連結|網址|網站|密碼|統編|身分證(?:字號)?)";
const BARE = new RegExp(`^\\s*(?:[\\p{Script=Han}a-z0-9]{0,4}[的，,\\s]?|[\\p{Script=Han}a-z0-9]{1,8}的)(?:\\s*${LABEL}\\s*)*(?:是|為|叫做?|改成|換成)?\\s*[：:]?\\s*(?:（[^（）]{2,9}不記）\\s*)+$`, "iu");
/** 遮掉了什麼：「電話」「email」。沒有遮就是空的 */
export const goneIn = (text) => [...new Set([...String(text || "").matchAll(GONE)].map((m) => m[0].slice(1, -3).trim()))];
/** 整句就是一個號碼（「小安的電話是（電話不記）」）：遮掉之後什麼都沒剩，記了也沒用 */
export const onlyGone = (text) => BARE.test(String(text || ""));

/* ------------------------------------------------------------------ 專案 */

/**
 * 專案的名字：先遮再剪。電話、帳號整個拿掉（名字也會帶去給別的 AI），太長的剪短、不會因為太長就不開。
 * 英文、數字算半個字（Hello Kitty 放得下）。整個只有電話的就是空的
 */
function label(name) {
  const a = [...mask(name).replace(GONE, " ").replace(/\s+/g, " ").replace(/^[\s「『"'“”]+|[\s」』"'“”]+$/g, "").replace(/^(.{2,})的$/, "$1").trim()];
  const wide = (c) => (c.charCodeAt(0) < 256 ? 0.5 : 1);
  if (a.reduce((n, c) => n + wide(c), 0) <= MAX_NAME) return a.join("");
  let n = 1, i = 0;
  while (n + wide(a[i]) <= MAX_NAME) n += wide(a[i++]);
  return a.slice(0, i).join("").replace(/[\s的和跟與、]+$/, "") + "…";
}
/** 比對用：大小寫、空格不分（hello kitty 就是 Hello Kitty） */
const flat = (x) => String(x || "").toLowerCase().replace(/\s+/g, "");
/** 你自己開的專案：從名字拿出認得的字（聖誕節活動 → 聖誕節活動、聖誕節） */
const wordsOf = (name) => { const x = name.replace(/…$/, ""); return [...new Set([x, x.replace(/(?:的)?(?:活動|專案|案子|計畫|企劃|系列|特輯|檔期)$/, "").trim()])].filter((w) => w.length >= 2); };
const full = (p) => ({ ...(PLACE.get(p.id) || { icon: "folder", mods: [], holds: `提到「${wordsOf(p.name).filter((w) => p.words?.includes(w)).pop() || p.words?.[0] || p.name}」的事` }), ...p, own: !PLACE.has(p.id) });

/** 一個專案（「大家都要知道」一直都在）；沒開過的回傳 null */
export function getProject(id) {
  if (id === "all") return { ...COMMON, at: 0, by: "auto", own: false };
  const p = S().projects.find((x) => x.id === id);
  return p ? full(p) : null;
}
const mentions = (p, text) => { const t = flat(text); return !!p.words?.some((w) => t.includes(flat(w))); };
/** 自己開的滿 20 個了嗎：滿了 openProject 會回傳 null，畫面要說得出為什麼沒有開 */
export const projectsFull = () => S().projects.filter((p) => !PLACE.has(p.id)).length >= MAX_OWN;

/** 這個專案開得成嗎：已經有的、會自動開的、還沒滿的都可以 */
export const canOpen = (name) => { const n = flat(label(name)); return !n || !projectsFull() || [...S().projects, COMMON, ...PLACES].some((p) => flat(p.name) === n); };
/** 開專案（已經有了就回傳那一個）。回傳 { project, isNew }；沒有名字（或只寫了電話）、自己開的滿了：null */
export function openProject(name) {
  const n = label(name);
  if (!n) return null;
  const same = [...S().projects, COMMON, ...PLACES].find((p) => flat(p.name) === flat(n));
  if (same && getProject(same.id)) return { project: getProject(same.id), isNew: false };
  if (!same && projectsFull()) return null;
  const p = same ? { id: same.id, name: same.name, at: clockNow(), by: "you" } : { id: uid("p"), name: n, words: wordsOf(n), at: clockNow(), by: "you" };
  memory.set((s) => ({ ...s, projects: [p, ...s.projects] }));
  return { project: getProject(p.id), isNew: true };
}
/** 改名、改「提到哪些字就算」。跟開的時候一樣先遮：整份帶過去的時候，名字也會寫出去 */
export function editProject(id, { name, words } = {}) {
  memory.set((s) => ({ ...s, projects: s.projects.map((p) => {
    if (p.id !== id) return p;
    const next = { ...p };
    if (name != null) next.name = label(name) || p.name;
    if (words != null && !PLACE.has(id)) next.words = [...new Set(words.map((w) => label(w).replace(/…$/, "")).filter((w) => w.length >= 2))].slice(0, 6);
    // 改了名字，「提到哪些字」那一格沒動：新的名字也要算；舊的留著，之前收的才不會不見（畫面上看得到，不要的可以拿掉）
    if (!PLACE.has(id) && next.name !== p.name && (words == null || next.words.join() === (p.words || []).join())) next.words = [...new Set([...wordsOf(next.name), ...(p.words || [])])].slice(0, 6);
    if (!PLACE.has(id) && !next.words?.length) next.words = wordsOf(next.name);
    return next;
  }) }));
  return getProject(id);
}
/** 收掉一個專案，回傳復原用的 { project, notes }（純資料，可以存起來晚一點再復原）。自動開的收掉之後，下次有那種工作還是會再開 */
export function closeProject(id) {
  const s = S(), p = s.projects.find((x) => x.id === id);
  if (!p) return null;
  const back = { project: p, notes: s.notes.filter((n) => n.project === id) };
  memory.set({ projects: s.projects.filter((x) => x.id !== id), notes: s.notes.filter((n) => n.project !== id) });
  return back;
}
/**
 * 復原收掉的專案，回傳那個專案（復原不了是 null）。
 * 這段時間又開了同一個也沒關係（又有那種工作、你按了「再開」）：兩邊合在一起，後來放進去的留著，原本的一條都不少
 */
export function restoreProject(back) {
  const p = back?.project, s = S();
  if (!okText(p?.id) || !okText(p.name)) return null;
  const now = s.projects.find((x) => x.id === p.id) || s.projects.find((x) => !PLACE.has(p.id) && !PLACE.has(x.id) && flat(x.name) === flat(p.name)), id = now?.id || p.id;
  const kept = now && { ...now, at: Math.min(now.at, p.at), ...(now.name === PLACE.get(id)?.name ? { name: p.name } : {}), ...(now.words ? { words: [...new Set([...now.words, ...(p.words || [])])] } : {}) };
  const same = (a, b) => a.kind === b.kind && a.text === b.text && a.module === b.module;
  const notes = (back.notes || []).map((n) => ({ ...n, project: id })).filter((n) => !s.notes.some((x) => x.id === n.id || (x.project === id && same(x, n))));
  memory.set(clean({ ...s, projects: now ? s.projects.map((x) => (x === now ? kept : x)) : [p, ...s.projects], notes: trim([...notes, ...s.notes]) }));
  return getProject(id);
}

/* ------------------------------------------------------------------ 聽懂「開一個…的專案」 */

// 怎麼認：「開」前面只能是客氣話、先後、什麼時候做（拿掉意思不變的字），還剩別的就不是在叫我開 —— 不要、以後都、每次、客人想、昨天，都會剩下來。
// 所以這裡列的是「可以有的字」，不是「不可以有的字」：沒聽過的說法，寧可不開，留給調度員看
// 好市多、快閃店、再生棉、多肉：開頭像客氣話，其實是名字的一部分，不拆
const LEAD = /^(?!好[市物運禮評康看吃用玩]|快[閃遞煮樂篩]|先生|再生|多[肉功用層色]|能[量源]|特別[版款企]|自動[傘販鉛]|來[福店]|各[國式地種]|那霸)(?:我?跟[你妳]說(?:一下)?|請問?|麻煩|拜託|可不可以|(?:如果)?(?:可以|方便|有空|不麻煩|行)的(?:話|時候)|可以|可否|能不能|能否|能|是否|方便|有空|不好意思|嗨|哈囉|你好|您好|欸|誒|喂|嘿|對了|那個|嗯+|好(?:的|啊)?|ok|[你妳]們?|您|我們?|幫忙|幫|替我|給我|想要?|要(?!不要)|需要|希望|打算|先|再|也|還有?|順便|另外|然後|接著|並且?|而且|那麼?|就|最後|同時|之後|接下來|馬上|現在|立刻|趕快|趕緊|快點?|等一下|等等|待會|晚點|直接|自己|自動|重新|多|額外|單獨|特別|乾脆|各自?|分別|來|記得|不要忘[記了]|別忘[記了]?|一定要|務必|[\s、：:]+)/i;
const PART_OF_DAY = "凌晨|早上|上午|中午|下午|傍晚|晚上", WHEN = new RegExp(`^(?:(?:今天|明天|大?後天|今晚|明早|明晚|今早|(?:這|下)?(?:週|星期|禮拜)[一二三四五六日天末]|(?:這|下)(?:週|個?月)|\\d{1,2}[/月]\\d{1,2}[日號]?)\\s*)?(?:(?:${PART_OF_DAY})\\s*)?(?:(?:\\d{1,2}|[一二兩三四五六七八九十]{1,3})\\s*(?:[:：]\\d\\d|點(?:半|\\d{1,2}分?)?)\\s*)?(?:(?:以前|之前|前)\\s*)?`);
const WHEN_IN = /今天|明天|後天|今晚|明早|明晚|週|星期|禮拜|\d{1,2}[/月:：]\d|[\d一二兩三四五六七八九十]點/;
/** 把開口的客氣話、時間一個一個拿掉 → { left: 還剩什麼, when: 裡面講到的時間 } */
function peel(text) {
  let left = text, when = "";
  for (;;) {
    const a = left.match(LEAD), b = a ? null : left.match(WHEN), n = (a || b)[0].length;
    if (!n) return { left, when: when.trim() };
    if (b) when += b[0];
    left = left.slice(n);
  }
}
const ENDING = /(?:\s|[~～.!！]|喔|哦|噢|吧|啦|囉|嘍|呀|啊|呢|耶|唷|嘛|[好行]嗎|可以嗎|好不好|可不可以|可以吧|好了|就好|就可以|就行|一下|這樣|出來|謝謝[你妳您]?|感謝|感恩|謝啦|麻煩[你妳您]?了?|拜託[你妳您]?了?)+$/;

const VERBS = /(?:新|加|增)?開(?:設|立|好|成)?|建(?:立|置|好)?|新增|增設|成立|創(?:建|立)?|(?:獨立|[設弄做變分])成|設[立定]?|[加弄做搞]|(?:需要|想要|要|給我|來)(?=\s*(?:一|1|[兩二三四五])?\s*個)/g;
const ONE = /^(?:一下)?\s*(?:((?:一|1)\s*個|個)|([兩二三四五六七八九十]|[2-9])\s*個)?\s*/;
// 「開」跟後面的字是同一個詞（開始、開啟、開會、開團、開發票），沒說「一個」的時候就不是在開專案
const OTHER_OPEN = /^(?:始|啟|會(?!員)|發(?!文)|票|團(?!購)|單(?!品)|價|店(?!面)|賣(?!場)|工(?!廠|作)|車|箱|放(?!假)|幕|學|通|戶|卡(?!片)|課(?!程)|播|獎|倉|門(?!市)|機|盤(?!點)|銷|支|場|標(?!題|籤)|除|拓|關|出(?!貨)|來|到(?!貨)|過|了|錯|完|不|得|的|很)/;
// 「專案」跟後面的字是同一個詞（專案價、專案報價、專案會議、專案的圖）：講的是別的東西
const OF_PROJECT = /^(?:價|報|折|優惠|特|會|討論|檢討|成員|人員|進度|流程|管理|經理|負責|資料|名[單稱字]|檔|文件|內容|清單|時[間程]|期[限間]|截止|費|預算|編號|代號|的|圖|合約|組|部|計畫|規劃|企[劃畫]|書|表|單|群|預購|直播|發票|文案|貼文|公告|簡報|提案|目標|標題|封面|頁面?|網[站頁址]|連結|筆記|[紀記]錄|備註|說明|介紹|規[則矩定]|行程|日[期曆]|議程|需求|問題|範本|模[板組]|功能|權限|密碼|帳[號戶]|貸款|助理|團隊|小組|窗口|課|工具|軟體|系統|看板|統計|分析|成本|獎金|補助|合作|客戶)/;
/** 隔一個空格講的這些，是在說這個專案怎麼樣，不是它的名字（會員日、特賣就可以是名字） */
const ITS_OWN = /^(?:進度|負責|期限|截止|預算|編號|代號|成員|人員|時間|費用|密碼|權限|目標)/;
const CALLED = /^(?:就)?(?:叫(?:做|作)?(?!貨|號)|名叫|名字|名稱|名為|取名|命名|稱為|主題)(?:就|叫(?:做|作)?|是|為|成|用|[：:\s])*/, LISTED = /^(?:分別(?:是|叫|為)?|包括|包含|比如|例如|譬如|像是?)(?:說)?[：:\s]*/;
const HOLDS = /^(?:然後|裡面|裡頭|主要|專門|專用|用?來|拿來|要|先|可以|是)*(?:放(?!假|到|大)|收(?!款|錢|到|據|件|納)|裝(?!潢|箱|飾)|存(?!貨|款|檔))/, FILED = /(?:放|收|丟|存|歸)(?:進去?|進來|(?:在|到)?(?:一起|裡面|這裡|那裡|這邊|那邊|這個專案)|這|那)(?:了|就好)?$/;
// 專案是拿來做什麼的：後面接的就是裡面的東西（放合約、整理春裝的圖、管理會員）。「收據、存貨、整理箱」是另一個詞
const WORKS_ON = "整理(?!箱|師|盒|袋)|(?:管理|規劃|籌備|追蹤|統計|分析|研究)(?=.{2,}的|.{4,})|集中(?:管理|整理)?|[記紀]錄(?!片)";
const PUTS = "[收蒐]集(?!控|冊)|放(?![假大送映鬆])|收(?![據納款件集銀藏購入支費益音])|裝(?![潢箱飾修備扮置])|存(?![貨款摺檔錢量])|記(?![者事號憶錄得住帳])|管(?![理線道家制])";
// 「整理完、收起來、放在一起」講的是做到什麼樣子，後面接的不是裡面的東西
const SO_FAR = "(?:完|好(?!市多|看|吃|用|物)|起來|下來|出來|進|在|成|著|一下|給)", TO_USE = "^(?:專門|專用|用?來|拿來|可以|要|想)*";
const heldBy = (verbs) => new RegExp(`${TO_USE}(?:${verbs})(?!${SO_FAR})(.{2,}?)的?$`), HELD = heldBy(`${WORKS_ON}|${PUTS}`), HELD_NAME = heldBy(`${WORKS_ON}|${PUTS}|做(?!工|法)`);
const HOW_FAR = new RegExp(`${TO_USE}(?:${WORKS_ON}|${PUTS}|做|弄)${SO_FAR}`), PACKED = /^(?:專門|用?來|拿來|去)?(?:整理|[收蒐]集|放|收|裝|存|記)(?:著|好|起來|下來|在?一起|進去|一下)?$/;
/** 有 bot 會做的事（整理訂單、算營收、發公告）：接在「專案」後面，沒說「叫…」的，是要做的事，不是名字。「收集客人的報價」是在說裡面放什麼 */
const STORES = new RegExp(`${TO_USE}(?:${PUTS})`), DOES = new RegExp(`${TO_USE}(?:整理|管理|規劃|籌備|追蹤|統計|分析|研究|集中|[記紀]錄|計算|結算|算|出(?=[貨圖單]|報表))`);
const isWork = (x) => !STORES.test(x) && (DOES.test(x) || ACTS.test(x)) && matchModules(x).length > 0;
const AND_THEN = /^(?:然後|順便|並且?|接著|再(?=幫)|另外|還有|同時)+/, JOINED_BY = /[、，,\s]*(?:[、，,]|以及|還有|跟|和|與|(?=一個))[、，,\s]*/, THEN = /(?=然後|順便|並且|接著|再幫|另外|還有幫|同時|幫我|麻煩|裡面放|把)/;
/** 像一個名稱（聖誕節、日本連線），不是一句話。名字旁邊沒有「叫」的時候要這樣看，才不會把「以後有新活動」當成名字 */
const NOT_NAME = /^(?:不(?!織|鏽|倒|二)|沒|別(?!的|針|緻)|勿|有(?:新|人|客|活|貨|什|事|空|需)|以後|往後|今後|之後|每(?!日一)|凡是|只要|如果|要是|假如|萬一|等|當(?![季令代歸])|遇到|因為|所以|我|你|妳|您|他|她|它|誰|這|那(?!霸)|哪|可以|幫|把|跟|對(?![錶戒杯獎聯])|找|看|寫(?!真)|發(?![財熱糕飾夾])|做|寄|查|整理|通知|叫|讓|去|昨|前天|剛|已經|全部|所有|越(?!南)|很|太(?![陽鼓妃])|急|先|再|請|建議|應該|需要|考慮|打算|準備|取消|停|暫|關(?![東島])|刪|[裡內中上下](?:面|頭|邊|間|次|回|個|週|禮拜|星期|一)|上(?:新|架|班)|用|是|在(?!地)|了|要|能(?!量)|也|都(?![會市])|就|還)|不要|不用|以後|自己|自動|一直|已經|什麼|怎麼|多少|幾個|[要想](?:做|辦|弄|開|發|寫|買|賣|去|來|上|找|幫)|(.)不\1|[說問]|[？?！!]|(?:了|嗎|呢|吧|都|就|不|想|要|會|過|好|快|的時候|的話)$/;
const isName = (x) => { const n = [...x].length; return n >= 2 && n <= 14 && !NOT_NAME.test(x) && !x.match(WHEN)[0] && !justPolite(x); };
/** 名字前後多的字拿掉：「叫做「春裝」的新」→ 春裝。不像名字的是空的 */
function nameIn(text) {
  const quoted = text.match(/[「『"“](.+?)[」』"”]/);
  if (quoted) return label(quoted[1]);
  let x = text.replace(/專案$/, "").replace(ENDING, "").replace(/^(?:\s|[：:]|全新的?|新的(?=.)|一?個|關於|有關|給(?=.{2}))+/, "").replace(CALLED, "").replace(/(.{2})(?:\s|的新?|新的?|[，,：:])+$/, "$1").trim();
  const holds = /的$/.test(text.trim()) && `${x}的`.match(HELD_NAME), used = x.match(/^(.{2,}?)(?:要?用的?|專用的?|相關的?|的東西|的事情?)$/);      // 放合約的、聖誕節用的
  if (holds) x = holds[1].replace(/(.{2})的?(?:東西|事情?|內容)$/, "$1"); else if (used && !/[費信作運採使通實適日公共家商]$/.test(used[1])) x = used[1];
  return [...x].length > 24 || /^(?:新|全新|[一兩二三四五六七八九十幾\d]*個.*|其他|別的?|自己|大家|東西|事情|資料|內容|(?:[了沒]|過(?!年)).*)$|嗎|什麼|怎麼|幾個|多少|不要|不用|哪|記[得住]|隨便|還沒|以後|往後|每次|[你妳](?:想|取|決定|定)|[給跟把替讓]$/.test(x) || !x.replace(WHEN, "") || [...label(x)].length < 2 ? "" : label(x);
}
/** 中文字中間的空格是分開兩個；「LINE 社群」「雙 11」「logo 不要自己打字」是一個 */
const GAP_ZH = /([\u4e00-\u9fff」』])\s+(?=[\u4e00-\u9fff「『])/g;
/** 好幾個名字：「文案、製圖和社群」。每一個都要像名字，不然整句不算 */
function namesIn(text, count = 0) {
  const said = text.replace(LISTED, "").replace(/(?:^|\s+)\d{1,2}[.、)）]\s*(?=\D)/g, "、").replace(GAP_ZH, "$1、");
  const cutBy = (re) => said.split(re).map((x) => x && nameIn(x)).filter((x, i, a) => x !== "" || a.length === 1), few = cutBy(/[、，,]/), all = cutBy(JOINED_BY);
  const names = count && few.length === count ? few : all;
  return names.length && names.every(Boolean) ? names : [];
}
const COUNTS = "兩二三四五六七八九十", countOf = (x) => (!x ? 0 : /\d/.test(x) ? Number(x) : x === "兩" ? 2 : COUNTS.indexOf(x) + 1);
const SOON = /(?:就?快?要?(?:到了|來了|開始了)|(?:也|會|要|有|想|準備|打算)+(?:做|辦|弄|開始)?(?:一?[個檔場])?(?:新的?)?活動)$/;
/** 說在前面的「母親節快到了」「我想做中秋節的活動」「情人節要做活動」：只留下是什麼。不像名稱的是空的 */
function topicIn(text) {
  const x = text.trim().replace(SOON, ""), y = peel(x).left.replace(/^(?:[^，,]{1,6}?[要想])?(?:做|辦|弄|規劃|籌備|舉辦)(?:一?[個檔場])?/, "") || x, t = y.replace(/(?:的(?:東西|事情?)?|[這那](?:邊|個|類|一?塊|(?:個)?部分))$/, "");
  return isName(t) ? nameIn(t) : "";
}
/** 前面一段只說了一半（以後有新活動、如果要上新品）：這一段是接著它講的，不是現在就要開 */
const halfSaid = (x) => (/^(?:以後|往後|今後|每|凡是|只要|如果|要是|假如|萬一|等(?!一下|等)|當|遇到|有(?:新|人|客))/.test(x) || /(?:的時候|的話|時)$/.test(x)) && !peelsAway(x) && !/都|就|一律|先|直接|記得|不要|不用/.test(x);
const peelsAway = (x) => !peel(x).left;

/** 「開」前面除了客氣話還有什麼 → { before: 另外要做的一件事, topic: 說在前面的名字 }。不是名字、是別人說的：null，那就不是在叫我開 */
function aheadOf(pre, one) {
  if (peelsAway(pre)) return { before: "", topic: "" };
  const k = pre.match(/^(.{2,}?)(然後|順便|並且?|接著|另外|還有|同時|最後|再)(.*)$/);
  if (k && peelsAway(k[3]) && !halfSaid(k[1]) && !/^剛|(?:就|都|要|也|別|先|才|會|想|說|請|不用|可以)$/.test(k[1]) && (isJobClause(k[1]) || matchModules(k[1]).length || (/然後|順便|接著/.test(k[2]) && !/[說問講每都]|以後|不要|不用|如果/.test(k[1])))) return { before: k[1], topic: "" };
  const x = pre.replace(/^(?:請|麻煩[你妳]?|順便|另外|然後|對了|可不可以|能不能|可以|[你妳]|我?想要?|我?要|先|幫我)*(?:幫|替|給|為|把|將)?(?=..)/, "").match(/^(.+?)((?:也|另外|再|先|可以|順便|幫我|麻煩[你妳]?|請[你妳]?|單獨|獨立|各自?|分別|都|想?要|直接)*)$/);
  // 「客人要開一個專案」是客人說的；「…都開一個」只有一次講好幾個的時候才是現在就要開；沒說「一個」的，要有「幫…」才算
  const topic = topicIn(x[1]) || x[1], others = namesPerson(topic) || /客人|廠商|買家|會員|同事|朋友/.test(topic);
  return !isName(topic) || (/要/.test(x[2]) && others) || (/都/.test(x[2]) && namesIn(topic).length < 2) || (!one && !/幫|請|麻煩|替|為|把/.test(pre)) ? null : { before: "", topic };
}
/** 名字說在「專案」後面：叫春裝｜：文案、製圖｜放聖誕節的東西｜把春裝的東西都放進去｜給小安用 → [名字, 後面另外要做的事]；講的是別的（專案價）回傳 null */
function behind(tail, single, count) {
  const about = tail.replace(/^[\s：:]+/, ""), [first, ...more] = about.split(THEN), after = more.join(""), called = CALLED.test(first), told = called || LISTED.test(first) || /^\s*[：:「『"“]/.test(tail), one = (x) => { const n = nameIn(x); return n ? [[n], after] : null; };
  const holds = first.match(HELD), given = first.match(/^(?:給|關於|是)(.+?)(?:要?用)?的?$/), into = about.match(/^把(.+?)的?(?:東西|資料|內容|檔案|事情?)?(?:都|全部|通通)?(?:放|收|丟|存|歸)(?:進|在|到|一起)/);
  if (PACKED.test(about)) return [[], ""];                          // 「開一個專案收起來」：名字在前一句，或是還沒說
  if (HOW_FAR.test(first)) return null;                             // 「開一個專案整理完跟我說」
  if (!told && isWork(first)) return null;
  if (!called && (holds || (given && !/看$/.test(first)))) return one((holds || given)[1].replace(/(.{2})的?(?:東西|資料|內容|檔案|事情?)$/, "$1"));
  if (into) return one(into[1]) && [one(into[1])[0], ""];
  if (!first || peelsAway(first) || /^(?:然後|順便|並|接著|再|另外|還有|幫我|麻煩)/.test(about)) return [[], tail];
  if (!told && (!isName(first) || (/^\s/.test(tail) ? ITS_OWN : OF_PROJECT).test(first))) return null;      // 只隔一個空格（用講的停一下）：要像個名字才算
  const names = single ? [nameIn(first)].filter(Boolean) : namesIn(first.replace(CALLED, ""), count);
  return names.length ? [names, after] : null;
}
/** 名字說在「專案」前面（開一個春裝的專案），「專案」後面接的是什麼 → [名字, 後面另外要做的事]；講的是別的（春裝專案的圖）回傳 null */
function between(head, tail, sum, single, count) {
  const names = single ? [nameIn(head)].filter(Boolean) : namesIn(sum ? head.slice(0, sum.index) : head, count);
  if (!names.length) return null;
  if (!tail || /^(?:給我|起來|備用)$/.test(tail) || HOLDS.test(tail.trim()) || FILED.test(tail)) return [names, ""];
  const more = tail.match(/^[、，,\s]*(?:和|跟|與|以及|還有|再|另外)?\s*(?:再)?(?:開|建)?((?:一個|個)?.+專案.*)$/), others = more && openingIn(`開${more[1]}`), [first, ...rest] = tail.split(THEN);
  if (others?.names.length) return [[...names, ...others.names], others.after];
  if (CALLED.test(tail.trim())) return [[nameIn(first)].filter(Boolean), rest.join("")];
  if (HELD.test(tail) && !matchModules(tail).length) return [names, ""];
  if (HOW_FAR.test(tail)) return [names, tail];
  return /^(?:然後|順便|並|接著|再|另外|還有|同時|幫我|麻煩)/.test(tail) || (!OF_PROJECT.test(tail.trim()) && (/^\s/.test(tail) || isJobClause(tail) || isWork(tail))) ? [names, tail] : null;
}
/**
 * 這一段是不是在叫我開專案。不是就回傳 null，是的話：
 * { names: 名字（空的＝還沒說叫什麼）, count: 說了要幾個, when: 什麼時候, before / after: 同一段裡另外要做的事 }
 */
function openingIn(t, asked = false) {
  if (t.length > MAX_SAY) return null;
  for (const m of t.matchAll(VERBS)) {
    const verb = m[0], pre = t.slice(0, m.index), post = t.slice(m.index + verb.length), one = post.match(ONE), some = !!(one[1] || one[2]), body = post.slice(one[0].length).replace(ENDING, "");
    if (/[打公展離分召切拆參叫當]$/.test(pre) || /^(?:[議計了完錯]|過(?!年))/.test(post) || !body.includes("專案") || (!some && (/^[加弄做搞設創]$/.test(verb) || (verb.endsWith("開") && (OTHER_OPEN.test(body) || /^[^「『"“]+[給講說看問談聊].*專案/.test(body))))) || /^會(?![員議計場館長])/.test(body) || (/要$|^(?:給我|來)$/.test(verb) && !peelsAway(pre))) continue;
    if (/^[一兩二三四五六七八九十幾\d]+\s*[筆張篇條份則件封位通支批箱包盒本頁段句]/.test(body) || (!verb.includes("開") && /.(?:到(?!貨)|進(?!口|貨)).*專案/.test(body))) continue;      // 「新增一筆訂單到春裝專案」是放東西進去
    // 「要開一個…嗎」「我要開一個…嗎？」是在問要不要；「可以幫我開一個…嗎」是在拜託。asked＝後面打了問號
    const asks = /嗎$/.test(body), said = asks ? body.slice(0, -1).replace(ENDING, "") : body, ahead = asks && /要/.test(pre) && !/可以|能|方便|幫|麻煩|請|想/.test(pre) && (asked || !/我(?!們)/.test(pre)) ? null : aheadOf(pre, some);
    if (!ahead) return null;
    const at = said.indexOf("專案"), head = said.slice(0, at).replace(/^(?:全新的?|新的?)$/, ""), tail = said.slice(at + 2).replace(/^(?:吧|喔|哦|啊|啦|好了)+(?=\s)/, "").replace(/^了$/, /可以|該|要/.test(pre) ? "" : "了");
    const sum = head.match(new RegExp(`(?:這|的)?([${COUNTS}]|[2-9])\\s*個(?:新的?)?$`)), count = countOf(one[2] || sum?.[1]), each = /各|分別|都/.test(pre), single = !!one[1] && !each && !sum, { before, topic } = ahead;
    const packed = !head && (!tail || PACKED.test(tail)), got = topic ? packed && [each || count ? namesIn(topic, count) : [label(topic)], ""] : head ? between(head, tail, sum, single, count) : tail ? behind(tail, single, count) : [[], ""];
    if (!got || (topic && !got[0].length)) return null;
    const end = post.slice(one[0].length + said.length);                      // 拿掉的語尾：後面還有事情的話要還給它（把去年的文案找「出來」）
    return { names: got[0], count, when: peel(pre).when, before, after: (got[1] && got[1] + end).replace(AND_THEN, "").trim() };
  }
  return null;
}
/** 名字說在後面那幾段：「開一個專案，叫春裝」「開兩個專案，一個春裝，一個夏裝」→ { got, used: 用掉幾段 } */
function namedAfter(t, count, rest) {
  for (let k = 1; k <= Math.min(rest.length, Math.max(count, 1)); k++) {
    const said = rest.slice(0, k), first = said[0].trim(), tag = CALLED.test(first) || LISTED.test(first) || HOLDS.test(first) || FILED.test(first) || /^(?:給|一個)/.test(first) || (/(?:用|的)$/.test(first) && isName(first.replace(/(?:要?用)?的?$/, "")));
    if (!first || (!tag && !said.every((x) => count || (isName(x.trim()) && [...x.trim()].length <= MAX_NAME && !isJobClause(x) && !isWork(x.trim()) && !/一點|一下|需要|比較/.test(x))))) return null;
    const got = openingIn(`${t.replace(ENDING, "")}：${said.join("、")}`);
    if (got?.names.length && got.names.length >= (count || 1)) return { got, used: k };
  }
  return null;
}
const findProject = (name) => { const n = flat(label(name)), ps = [COMMON, ...S().projects], by = (fn) => n && ps.find(fn);
  return (by((p) => flat(p.name) === n) || by((p) => PLACE.get(p.id)?.name === n) || by((p) => p.words?.some((w) => flat(w) === n)) || by((p) => flat(p.name).includes(n)))?.id || ""; };
/** 「開啟文案專案」「看一下春裝的專案」是要去看，不是要開新的 → 專案代號；沒有這個專案就是空的 */
const SHOW = [/^(?:開啟|打開|點開|進去?|進入|去|回到?|切到|跳到|帶我去|看(?:一下|看|一看)?|讓我看(?:一下)?|顯示)(?:一下)?\s*(.+?)(?:的|這個|那個)?專案(?:給我看|看|的?(?:頁面|那一?頁|內容))?$/, /^開(?:一下)?\s*(.+?)的?專案給我看$/, /^(?:把|將)?(.+?)的?專案(?:打開|開啟|點開|叫出來)$/];
function shownIn(t) {
  const x = peel(t).left.replace(ENDING, "").replace(/嗎$/, "").replace(ENDING, "");
  for (const re of SHOW) { const m = x.match(re); if (m) return findProject(m[1]); }
  return "";
}
/** 「把聖誕專案關掉」「春裝專案不要了」：收掉專案 → 說的是哪一個；不是在講這個就是空的 */
const SHUT = [/^(?:把|將)?(.+?)(?:的|這個|那個)?專案(?:先|也|都|整個|可以|就|直接|幫我)*(?:關掉|關閉|關起來|關|收掉|收起來|收|刪掉|刪除|刪|移除|拿掉|取消|結束|不要|不用)(?:了|吧|啦|喔)*$/, /^(?:關掉|關閉|收掉|收起|刪掉|刪除|刪|移除|拿掉|取消|結束)(?:掉|了)?(.+?)(?:的|這個|那個)?專案(?:了|吧|啦|喔)*$/];
function shutIn(t) {
  const x = peel(t).left.replace(ENDING, "");
  if (/^(?:開|建|新增|成立|設)|[？?]|嗎$|不要(?:關|收|刪|取消|移除|結束)|別(?:關|收|刪|取消)/.test(x)) return "";
  for (const re of SHUT) { const m = x.match(re); if (m) return label(m[1].replace(/^(?:把|將)/, "")); }
  return "";
}
const IDLE = /^(?:早安?|午安|晚安|就這樣|先這樣|這樣就好|以上|辛苦了?|(?:其他|內容|細節|裡面|東西)?的?我?(?:晚點|等等|等一下|之後|改天|明天|回頭)?再(?:說|講|想|補|跟[你妳]說|[傳拿]?給[你妳])(?:其他的?|內容|細節)?)[了喔啦吧～~\s]*$/;
/** 拿掉聽懂的那幾段之後，剩下要交給調度員的話。只剩招呼、客氣話：不是一件事 */
function restOf(kept) {
  const idle = (k) => justPolite(k.x) || IDLE.test(k.x) || peelsAway(k.x), from = kept.findIndex((k) => !idle(k));
  return from < 0 ? "" : kept.slice(from).map((k) => k.x + k.sep).join("").replace(/^[，,。；;！!？?（(）)\s]+|[，,；;（(\s]+$/g, "").replace(/^(?:然後|順便|並且?|接著|再(?!也)|另外|還有|而且|同時|也)[，,\s]*(?=.{2})/, "");
}
/** 開專案之前的那一句只是在說為什麼（母親節快到了），不是一件事 */
const isWhy = (x, names) => !detectSkill(x) && !matchModules(x).length && !isJobClause(x) && (SOON.test(x) || /^(?:因為|所以)/.test(x) || names.some((n) => flat(x).includes(flat(wordsOf(n).at(-1) || n))));

/**
 * 一段話裡有沒有要開專案（後面可以接著交代事情）→ { names: 要開的, rest: 剩下的話 }；
 * 說的是打開一個已經有的（開啟文案專案），多一個 open: 專案代號，畫面可以直接過去。
 * 說的是收掉（把聖誕專案關掉），多一個 shut: [專案代號]；沒有那個專案的寫在 lost。
 * 叫你不要開、以後都自己開的，不是現在要開：整句原封不動留在 rest，給調度員看。
 */
export function takeProjects(text) {
  const all = toHant(text), bits = all.split(/([，,。；;！!？?\n（）()]+)/), clause = (i) => (bits[i] || "").trim(), names = [], kept = [];
  const shut = [], lost = [];                              // shut＝叫我收掉的專案（代號）；lost＝說要收掉，可是沒有那個專案（名字）
  let open = "", when = "", just = false;                    // just＝上一段剛開了專案：接著講「裡面放…」的是在說明，不是另一件事
  const keep = (x, sep = "", made = false) => { if (!x) return; kept.push({ x: when && !WHEN_IN.test(x) ? when + x.replace(AND_THEN, "") : x, sep, early: !made && !names.length }); when = ""; };
  for (let i = 0; i < bits.length; i += 2) {
    const t = clause(i).replace(/(?:開啟|打開)(?=\s*(?:(?:一個|個)?(?:全新的?|新的?)專案|(?:一個|個)專案\s*(?:叫|名|取)))/, "開").replace(/^新專案(?=\s*(?:[：:]|叫)|\s)/, "開$&"), sep = bits[i + 1] || "";
    if (!t) { if (kept.length) kept[kept.length - 1].sep += sep; continue; }
    const bye = /專案/.test(t) && shutIn(t);
    if (bye) { const id = findProject(bye); if (id && id !== "all" && getProject(id)) shut.push(id); else lost.push(bye); continue; }
    const half = i && !/[。；;！!？?\n]/.test(bits[i - 1]) && halfSaid(clause(i - 2));
    let got = half || !/專案/.test(t) ? null : openingIn(t, /[？?]/.test(sep)), used = 0;
    if (got && (!got.names.length || got.names.length < got.count)) {
      const next = namedAfter(t, got.count, bits.filter((_, j) => j > i && j % 2 === 0)), said = kept[kept.length - 1]?.x || "", last = !got.names.length && !got.count && !got.after && (SOON.test(said) || !/^(?:順便|另外|也|還有|對了|然後|再)/.test(t)) ? topicIn(said) : "";
      if (next) ({ got, used } = next);
      else if (got.names.length) ;
      else if (last) { kept.pop(); got = { ...got, names: [last] }; }      // 「聖誕節快到了，幫我開一個專案」
      else got = null;
    }
    const up = !got && !half && t.match(/^(.+?)的?專案(?:幫我|也|先)*(?:開|建)(?:起來|一下)(?:吧|喔|啦|好嗎|謝謝)?$/), ready = up && peel(up[1]).left.replace(/^(?:把|將)/, "");      // 「把春裝專案開起來」
    const also = just && !got && t.match(/^(?:還有|跟|和|以及)?(?:一個)?(.{2,14}?)的?專案$/), called = !got && t.match(/^(?:新的?)?專案的?(?:名稱|名字)(?:就?叫(?:做|作)?|是|為|用|[：:\s])+(.+)$/);
    if (got) { keep(got.before); names.push(...got.names); if (/前|點|[:：]/.test(got.when)) when = got.when; keep(got.after, sep, true); }
    else if (ready && isName(ready)) names.push(nameIn(ready));
    else if (also && isName(also[1])) names.push(nameIn(also[1]));
    else if (called && /^(?:開|建立?|新增)(?:一個|起來)?$/.test(peel(clause(i + 2)).left)) { names.push(nameIn(called[1])); used = 1; }      // 「專案名稱叫春裝，幫我開」
    else if (just && (HOLDS.test(t) || FILED.test(t))) continue;
    else { const id = half ? "" : shownIn(t); if (id) open = id; else { keep(clause(i), sep); just = false; } continue; }
    i += used * 2; just = true;
  }
  const own = [...new Set(names.filter(Boolean))];
  if (!own.length && !open && !shut.length && !lost.length) return { names: [], rest: all };
  const left = kept.filter((k) => !(k.early && isWhy(k.x, own)));
  return { names: own, rest: restOf(left), ...(open ? { open } : {}), ...(shut.length ? { shut: [...new Set(shut)] } : {}), ...(lost.length ? { lost } : {}) };
}
/** 「開一個聖誕節活動的專案」「建一個專案叫母親節」→ 專案名字；不是在說這個就回傳空的 */
export const projectIn = (text) => takeProjects(text).names[0] || "";

/* ------------------------------------------------------------------ 聽懂「記住…」 */

// 叫我記住一件事（我們不賣仿冒品、客人最討厭等）放進共用記憶。提醒去做一件事（記得明天出貨）、規則（以後都…）、要不要先問，不是記憶的事，留給調度員
const EVERY_AI = "(?:所有的?|全部的?|每一?個)\\s*(?:ai|bot|機器人|助理)們?";
const REMEMBER = new RegExp(`^(.*?)(?:(記住|記牢|牢記|謹記|[記寫放存加][到進在](?:共用)?記憶(?:裡面?)?)|(記得|記一下|記一?[件個條](?:事情?)?|記(?=[兩二三四五幾]件事)|記著|記好(?!了)|[寫抄存](?:下來|起來)|記(?:下來|起來)|(?:不要|別)忘[記了]?)|(?:讓|叫|要|跟|告訴|提醒)?${EVERY_AI}\\s*(?:都|也|要|得|應該|能|可以)*(?:知道|記得|記住|曉得|了解)|(?:跟|告訴|提醒)${EVERY_AI}\\s*(?:都|也)?(?:說|講)?|讓\\s*(?:ai|bot|機器人|[你妳])們?\\s*(?:都|也|能|可以)*(?:知道|記得|曉得|了解))(?:一下|這件事|這一?點|[了喔哦啊呀啦呢])*`, "i");
/** 「把這個記住：…」「這件事要記住，…」：講的是後面那一句 */
const THIS_ONE = /[把將]?(?:這|那|以下|下面)(?:一?[個件點條句]事?情?|些事?情?|幾[個件點條]事?情?|段話?)?(?:都|也|要|先|請|幫我)*$/;
/** 「回客人的時候記得要用您」：什麼時候要這樣，也是這件事的一部分 */
const AT_TIMES = /^(.{2,12}?(?:的時候|時|之前|之後|前|後))(?:都|也|要|請|大家|[你妳]們?|[，,\s])*$/;
/** 「記住」前面只有客氣話（請你、幫我、大家）才算；「我記得…」「還記得…嗎」是在說他自己、在問 */
function rememberIn(t) {
  const m = t.match(REMEMBER), said = m ? t.slice(m[0].length) : "", at = m?.[1].match(AT_TIMES), pre = at ? "" : (m?.[1] || "").replace(THIS_ONE, ""), that = !at && pre !== m?.[1];
  if (!m || (that && /^[^\s：:]/.test(said)) || !peelsAway(pre.replace(/(?:[讓叫要]?(?:大家|各位|[你妳]們))?(?:都|也)*(?:要|得|應該)?$/, "")) || /(?:^|[^幫替給讓])我$|還$/.test(pre)) return null;
  const x = said.replace(/^[，,\s]+/, ""), asks = /可以|可不可以|能|方便|幫/.test(pre);
  return { strong: !m[3] ? 2 : /^(?:記(?![得著好])|[寫抄存])/.test(m[3]) ? 1 : 0, every: !m[2] && !m[3], x: at && x ? peel(at[1]).left + x : asks ? x.replace(/(?:好|可以)?嗎$/, "") : x };      // 「可以幫我記住…嗎」是在拜託，不是在問
}
const COUNTED = /^(?:(?:以下|下面|這)*([幾一兩二三四五六七八九十\d]*)\s*(?:件事情?|點|條|些事?|項|個)(?:\s*[：:]\s*|\s+|$)|(?:以下|下面)?\s*[：:]\s*)/;
// 只有這一次的（明天、等一下、還沒…）；要不要先問我的；問句
const ONCE = /今[天晚早]|明[天早晚]|後天|昨天|剛剛|等一下|等等|待會|[早晚]一?點(?!鐘)|暫時|^先(?:不要|別)|稍後|馬上|立刻|趕快|(?:這|下)(?:次|批|筆|張|篇|個?月|週|禮拜|星期)|那(?:次|批|筆|張|篇)|(?:還沒|尚未)(?![^，,]*的)|分鐘後|小時後|[點號日一二三四五六天底]\s*(?:以|之)?前(?![面後])/;
const MY_CALL = /問過?我|[給讓](?:我|老闆)(?:看|確認|過目)|等我|經過我|我(?:看過|確認|同意|點頭)|(?:通知|提醒|告訴)我|叫我(?:$|一聲|去|來|起床)|跟我[說講]/, QUESTION = /[？?]|嗎$|什麼|怎麼|多少|哪[裡個些]|為什麼|(.)不\1/, EMPTY = /^(?:這|那)(?:件事|個|些)?$|[說講](?:過)?的[話事]?$/;
// 一開口就是動作的，是要去做（回覆小安、把圖發出去）；後面接「前、都、要、只、不…」的是平常的做法（出貨前要拍照、寄件只用賣貨便）
const ACTS = /^(?:把|將|幫|跟|給|對(?!帳)|找|看|寫(?!法)|發(?!票|貨[地日])|做(?!法)|寄(?!件(?!給))|查|回(?!購)|買(?!家)|繳|付|打(?!折|烊)|叫(?!貨(?!單?$))|訂(?!單|價|金)|聯絡|通知|提醒|整理|上架|下單|出貨|更新|確認|問(?!題)|拿|收(?!據|件)|退(?!貨|換|款)|換|改(?!版(?:一|費))|刪|備份|關(?!門)|開(?!門|店)|加(?!價|盟|購|班[算費])|貼(?!文|紙|布)|傳|存(?!貨|款)|印|點貨|補|拍|領|重[新做寫拍發寄傳印貼]|匯(?!率)|催|安排|準備|檢查|處理|追|核對|報價給|送|包(?!裝|裹|含)|修|帶|去(?!年)|來(?!源|店禮|路)|跑|約|排|刷(?!卡(?:[要多加不可]|手續))|點|填|簽|交(?!期)|還(?!有|是)|倒|洗|搬|載|接|吃|喝|請(?!假|款)|上傳|下載|列印|複製|轉[傳貼帳寄發給單交告]|清(?!單|倉|潔|明|關|淡)|丟掉|掛上|剪[片好]|調整|設定|登[記入出]|申請|報名|報稅(?!單|季|期|日)|預約|取消|延後|提前|邀請|盤點|結[帳單]|裝(?!潢|飾|置|扮|備)|拆箱|秤重|量一|選[一好]|挑[一幾]|留[一兩二三\d]|保留|放[到進上]|擺[到上]|收拾|起床|出門|回家|暫停)/;
// 上面那些是店裡常說的，這些是平常比較少說的（撕標籤、鎖門、下架、試穿）。講的是東西的不算：掛飾、租金、設計費、封面
const CHORES = /^(?:撕|黏(?!土)|踢|攔|分享|通過|群發|釘(?!子|書)|漆|鎖(?!頭|骨)|巡|顧(?!客|問)|挑|燙(?!金|印|標)|掛(?!號費|飾|牌|繩|耳|[鉤勾])|疊|摺|歸[位還檔]|煮|煎|炒|烤(?!箱|肉)|澆|餵|掃|拖(?!鞋|把|車)|曬|擦|丟|撤|陪|搶|詢|裁(?!縫|片)|拆(?!封)|秤(?!子)|抄|抱(?!枕|怨)|扛|推(?!車|薦碼|播|出)|拉(?!鍊|環|繩)|撥|騎|坐(?!墊)|逛|睡(?!衣|袋|眠|帽)|祝(?!福)|恭喜|切(?!口|面)|削|縫(?!紉|線)|綁(?!帶|繩)|塞(?!子)|借(?!款|據)|租(?!金|約|屋)|教(?!學|室|材|練)|拜訪|面試|組裝|安裝|架設|搭(?!配|肩)|調(?!性|味)|續[約租費訂](?!金)|談|[殺議比詢]價|比對|選(?!項|品|手|物)|後製|剪(?!刀|裁|影)|輸[出入](?!法)|校[稿對]|潤稿|審[稿核]|投(?!影|票|資)|置頂|隱藏|封(?!面|口|套|膜)|檢[舉驗]|追蹤|邀|分[類裝配](?!費|表)|壓[縮浮]|休息一下|下架|私訊|留言|翻[譯拍找](?!費)|設計(?!師|費|款|圖|稿|感|概念)|畫(?!面|質|風|家|冊|框|布)|錄(?!影檔|音檔|取)|合[併成]|標[價示註](?![含是寫放])|截[圖單](?!檔)|抽[出選獎](?!活動)|[公宣]布(?!欄)|研究(?!所|生)|練|學(?!生|員|費|校|長|姐|妹|弟|期|歷|院)|贈送|開播|測(?!試[版品])|試(?!用[品包]|吃[品包]|賣)|想(?!法|要)|升級(?!版)|移[除到]|感謝|[道致]歉|盯|套[用版]|編[輯排]|編號(?=[新那這一])|同步|重[算開設]|充(?!電|氣)|堆|代(?:發(?!費|一件)|[收寄買訂墊](?!上限|費))|作廢|申報|關心|跟進|建[檔立]|預[訂留](?!單|制)|搜|弄|搞|辦(?!公|桌)|玩|湊(?!單|滿)|鋪(?!面)|數(?!量|字|位|據|學)|量(?!販|身|表)|聽|[布佈]置|噴|塗|抹)/;
// 開頭像動作，其實是一樣東西：包材、印章、領口；動作兩個字後面接「單、費、機、日…」的也是（出貨單、處理費、收銀機、開團日）。
// 「做報表、收訂金、付運費」不是：後面兩個字自己就是東西（ITSELF），前面那個字是動作
const ITSELF = "(?:報表|圖表|印表|日本|[生假平]日|[訂名清帳菜保運表]單|[運電水規月年會學話車]費|[訂獎佣租押現]金|[紙冰信郵水]箱|[禮紙]盒|[主新舊原底長]圖|[貼新長短日韓英中原內]文|[樣書劇腳帳課]本|[手相耳]機|[櫃平]台|[會店]員)";
const THING = new RegExp(`^(?:包[材款包膜]|貼圖|印[章泥花]|印表機|漆面|點[數心]|匯[費率]|補丁|開[關價]|關[稅島]|關鍵字|加購|存摺|洗標|傳[單真]|發[圈飾]|問卷|聽筒|看板|帶子|跑[車鞋]|刷[子毛具]|寫真|接[髮頭]|倒影|領[口巾據]|排釦|調色盤|拍立得|洗衣精|留言板|封箱膠帶|(?!.${ITSELF})[^，,\\s]{2}[單表費金箱盒圖文本機日台員碼帶刀物](?=[是在放都要不只一二三四五六七八九十兩有用寄印貼會沒的由歸跟和、\\s\\d]|$)|(?!確認|檢查|更新|修改|調整|通知|提醒|核對|整理|安排|詢問|查詢|公布|設定)[^，,\\s]{2}(?:時間|日期|流程|方式|說明|人員|內容|數量))`);
/** 東西說在前面、動作說在後面，而且是做完一次就好的：發票寄給會計、冷氣關掉、紙箱堆好、新品上一上。「小圖比較好、顏色會掉」是在說它怎麼樣 */
const ONE_TIME = /(?:寄|傳|送|拿|交|還|報|發|轉|匯|付|退|借)給(?:[^，,的要會可]|會(?=計|員))+$|付清$|[^很比最更較就越也都還算不夠超的會，,]好$|[^會易不，,](?:掉|完|乾淨)$|(?:出去|[^得]出來|[^看]起來|[回下上進過][來去]|一下|再[^，,]{1,3}一[次遍]|重[做拍寫發寄印弄]|[買訂印補叫做拍換]\s*[\d一二兩三四五六七八九十幾]+\s*[個件張組箱盒包份套本瓶杯條雙罐袋])$|拿去[^，,]{1,3}$|(.)一\1$/;
const doing = (x) => !THING.test(x) && (ACTS.test(x) || CHORES.test(x));
const USUALLY = /^[^，,]{0,8}?(?:[^，,提目]前(?![面往])|[^，,延最然落售]後(?!面))|^[^，,]{1,9}?(?:時(?!間)|的時候|都(?!會|市)|要(?!點|塞)|不(?!織|二|鏽|倒)|只|先(?!生)|一定|一律|固定|必須|統一|最(?!近)|[^套試引租借]用(?!品|具|料))|^(?!確認|檢查|看|查|問|告訴|核對|跟|找)[^，,]{1,8}?(?:是(?!不是|否)|[^路理自事]由|歸(?![位還檔])|運費(?=到付|另計|另外|客人|買家|自付|各付))/, BY_HAND = /^(?:幫|把|將)|^[跟給對][^，,]*?(?:說|講(?!話)|提醒|通知|報價)|^[跟向找][^，,講說]{1,6}?要/;
// 小安的貨要寄、庫存要盤點：還沒做的事。「貼文要加價格、圖要放 logo」是在講做成什麼樣子
// 「新客人要先付款」是在說客人，不是要我們去付
const THEY_PAY = /(?:客人?|買家|會員|團員|團媽|名單|代理商?|預購|訂製|客製|批發|代購)[^，,]{0,4}要先(?:付款|匯款|付清|結清)$/;
/** 他說「記住、記一下」的：還沒做的（小安還沒付款、貨款還沒付）、誰說了什麼（廠商說下週漲價）。要記的就是這一句，不是叫我去付、去退 */
const NOT_YET = /(?:還沒|尚未)(?:有)?(?![^，,]*的)[^，,]{1,8}$/, THEY_SAY = /^(?!(?:跟|對|向|和|幫|請|叫|讓|告訴|通知|提醒|回|問|我|[你妳]))[^，,]{1,7}?(?:剛剛|今天|昨天|早上|有)?(?:說|講|表示|反映|抱怨)(?![明清好完話])[^，,]/;
/** 「叫貨要先問庫存」「出貨一定要拍照」：做那種事的時候要怎麼做，是平常的做法 */
const OUR_WAY = /^(?:叫貨|下單|訂貨|進貨|補貨|出貨|寄件|寄貨|包貨|發文|貼文|群發|報價|退款|退貨|換貨|付款|付貨款|對帳|回客人|回訊息|做圖|上架|拍照|接單|收款|開團|結單)(?:的時候|之前|前|時)?(?:都|一定|一律|也)*(?:要先|一定要|都要|得先|要記得|記得要)[^，,]{2,}/;
const LEFT = /(?:^|[^都定不])要(?:先|再|快|趕快|趕緊)*(?:發|寄|送|回|改|出|訂|重[做拍寫發寄印]|叫|做|弄|查|付|繳|買|拿|換|補|退|處理|出貨|上架|確認|更新|對帳|盤點|清點|結[帳單團]|匯款|付款|聯絡|通知)(?:出去|出|掉|完|好)?$/, HOW_IT_IS = /^(?:加|寫|用|放|標|排|貼|印|包|帶|附|留)/;
const STATES = /是|不|沒|都|要|有|只|最|很|太|會|改(?:[成為到在用]|\s*\d)|換[成新了到]|喜歡|討厭|愛|怕|習慣|偏好|固定|統一|一定|必須|可以|不能|用|叫|賣|休息|公休|休假|放.{0,2}假|開門|營業|打烊|關門|免運|[漲降]|缺貨|停[賣產售]|以[內上下]|至少|最多|比較|超過|滿|過敏|偏|姓|常|大多|大部分|負責|先收|一[人單件]一|每[^，,]{1,3}[一兩二三四五六\d]+次|[\d一二兩三四五六七八九十百千萬半]\s*(?:元|塊|公分|cm|公斤|kg|%|折|[天年週度次倍級歲成]|個月|小時|分鐘)?$|就好$|容易|很難|^我(?![要想得該會去來先再寄買拿找跟把給幫叫打])|^[^，,]{2,6}(?:週|禮拜|星期)[一二三四五六日天]|.在(?![等問找看做忙吵催講說賣用想跑趕排拍寫弄處])|(?:大|小|長|短|快|慢|貴|便宜|多|少|高|低|厚|薄|重|輕|難)$|：|=/;
/** 有日期，可是在說店裡的事（這個月公休是 5 號、明天不出貨），不是要做的事：說「記住」「記一下」就照記 */
const OPEN_DAYS = /(?:公休|休息|休假|放.{0,2}假|不(?:出貨|接單|開門|營業|上班))(?:了|\s*[\d一二兩三四五六七八九十半]+\s*(?:天|日|個?小時|個?(?:禮拜|星期|月)|週)|日?(?:是|在|改).+)?$/;
/** 「這個月的主題是溫暖」：講的是這段時間的事，記的時候會換成 12 月 */
const THIS_TIME = /^(?:這|下)(?:週|個?(?:月|禮拜|星期))的?(?:[^，,]{1,8}是|主[打推])/;
/** 「下個月開始運費漲 10 塊」：日期講的是從哪一天起，後面那一句才是要記的 */
const SINCE = /^從?(.{1,7}?)(?:開始|起(?![床來飛跑碼初源點司士]))[，,\s]*(.{2,})$/;
/** 開頭講什麼時候：月底、下班前（跟著的是動作，就是到時候要做的事） */
const SOMETIME = /^(?:(?:這|下)?個?月[初中底]|年[初底]|週末|(?:[上下]班|睡|吃飯|出門|回家|開會|[過跨]年|年假|連假|中秋|端午|聖誕節?|母親節|情人節)(?:之|以)?[前後])\s*/;
/** 每次到了那個時候都要這樣：出貨前要先對帳、客人匯款後要先對帳 */
const ALWAYS = /^[^，,]{0,10}?(?:[^，,提目之以]前(?![面往])|[^，,延最然落售之以]後(?!面)|[之以][前後]|的時候|時(?!間))[^，,]{0,4}?(?:要|得|一定|都|才)/, WHOSE = /^(?:客人|買家|會員|團員|團媽|廠商|新客|熟客|每一?[次個件筆張篇位]|我們|大家|所有)/;
/** 這句是在說一件固定的事，不是要誰現在去做什麼。strong 是他怎麼說的：記住 2（聽起來不像要做的事就算）、記一下 1、記得 0（要看得出在說什麼）｜short＝「下個月開始」後面那半句，短一點也算 */
function isFact(said, strong = 0, short = false) {
  const x = said.replace(/^(?:一定|務必)?要?記得/, "").replace(/[喔哦啊啦唷囉吧耶～~\s]+$/, ""), since = x.match(SINCE), days = strong && (OPEN_DAYS.test(x) || THIS_TIME.test(x)), about = namesPerson(x), what = x.replace(WHEN, "").replace(SOMETIME, ""), at = x.slice(0, x.length - what.length).trim();
  if (since && !days && (ONCE.test(since[1]) || WHEN_IN.test(since[1]))) return isFact(since[2].replace(/^(?:都|就|要)*改[成為用]/, "我們是"), strong, true);
  if ([...x].length < (short ? 2 : /^不(?:能|可|打|接|退|賣|收|含|代|議|二|做|寄|換)[^了]/.test(x) ? 3 : 4) || MY_CALL.test(x) || goAhead(x) || QUESTION.test(x) || EMPTY.test(x) || detectSkill(x)) return false;
  if (strong && (THEY_PAY.test(x) || NOT_YET.test(x) || THEY_SAY.test(x))) return true;
  if (OUR_WAY.test(x)) return true;
  if ((ONCE.test(x) && !days) || (at && (!strong || /點|[:：]\d|[/月]\d|[早晚]上|[上中下]午|傍晚/.test(at)) && /(?:^|[^都])要/.test(x))) return false;      // 只有這一次的；「記得禮拜五要結單」「記住晚上八點要直播」是提醒
  // 平常都這樣做的（出貨前要拍照、先收款再出貨），開頭是動作也不是現在要去做
  const y = what.replace(/^(?:一定|務必)?(?:要|先|再|也|記得|自己)+/, ""), usual = !about && (/先.+(?:再|才|然後|接著)/.test(x) || (BY_HAND.test(x) ? strong > 1 && /^[把將].+(?:放|擺|寫|標|排)(?!到|好|完|出|進)/.test(x) : y === x && USUALLY.test(x)));
  if ((doing(y) && !usual && !days) || (ONE_TIME.test(what) && !/都|一律|固定|每|滿|限|最|前/.test(what)) || /^我(?:要|想|得|該|會)(?!的)|幫我/.test(x) || (LEFT.test(x) && !(ALWAYS.test(x) && !ONCE.test(x) && (strong || WHOSE.test(x))))) return false;
  if ((about || /客人|[她他]/.test(x)) && /要[^，,]{0,10}?[\d一兩二三四五六七八九十]+\s*(?:個|件|組|箱|份|雙|條|張|包|盒)/.test(x)) return false;      // 「小安要 M 號 3 件」是一張單
  if (namesPerson(x.match(/(?:^|[^都定不少])要(?:先|再|快)*(?:寄|傳|送|回|拿|交|還|打|報|給|匯|付|退|補)(.*)$/)?.[1] || "")) return false;      // 「發票要寄給陳小姐」是一件事；「陳小姐要寄到公司」是她的習慣
  const todo = strong < 2 && !/先.+(?:再|才)|(?:前|後|時|時候)[^，,]*?要/.test(x) && x.match(/(?:^|[^都定不少])要(?:先|再|快)*(.+)$/)?.[1];      // 「記得客人要回」是要去做；他說「記住」的就照記
  if (todo && ACTS.test(todo) && !HOW_IT_IS.test(todo)) return false;
  if (parseRecur(x) && matchModules(x).length && !/^(?:我們|我|店|公司|客人|廠商)/.test(x)) return false;      // 「每天下午三點出貨」是固定要做的事
  // 沒說出什麼事的（小安的訂單、會議重點）是要去記那個東西，不是記這句話；「下個月開始漲價」算，「下週開始直播」是要做的
  return STATES.test(x) || (strong > 0 && !/^[^，,]*的(?![走放貼寄用給打先送做掛擺])[^，,]{1,4}$/.test(x) && [...x].length > (short ? 2 : 4));
}
/** 明天、這週六、下下週、上個月：過幾天再看就不知道是哪一天，記的時候換成日期（只說哪一週的，寫「12/28 那週」） */
const AWAY = { 上上: -2, 上: -1, 這: 0, 下: 1, 下下: 2 };
// 「下週日本連線」「這禮拜天氣」「這週三件八折」：週後面那個字是下一個詞的，不是禮拜幾
const IN_WEEK = /(上上|下下|[上這下])一?(?:週|個?(?:禮拜|星期))(?:([一二三四五六](?![件個條張組箱雙包盒份款次折手百千萬十])|日(?![本幣系文圓用])|天(?!氣))|(末)|(?![年期刊報邊轉歲]))/g;
function dated(text) {
  const d = new Date(clockNow()), monday = -((d.getDay() + 6) % 7), day = (n) => ` ${md(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n))} `;
  return text.replace(/大後天|[今明後]天/g, (w) => day({ 今天: 0, 明天: 1, 後天: 2, 大後天: 3 }[w]))
    .replace(IN_WEEK, (_, w, n, end) => day(monday + 7 * AWAY[w] + (n ? Math.min("一二三四五六日天".indexOf(n), 6) : end ? 5 : 0)) + (n ? "" : end ? "週末" : "那週"))
    .replace(/(上上|下下|[上這下])一?個?月/g, (_, w) => `${((d.getMonth() + AWAY[w] + 12) % 12) + 1} 月`).replace(/([，,、。；;：:「（(])\s+(?=\d)/g, "$1");
}
/** 記到一半，後面這一段是另一件事了（要做的、規則、開專案、客氣話） */
const isJob = (x) => justPolite(x) || !!detectSkill(x) || !!openingIn(x) || /^(?:幫|請|麻煩|替我)/.test(x) || (isJobClause(x) && !isFact(x)) || (doing(x.replace(/^(?:要|先|再|也)+/, "")) && !USUALLY.test(x)) || (ONCE.test(x) && matchModules(x).length > 0);
/** 只說了要講什麼，內容在後面：批發規則，…｜退換貨規定是：…｜包裝方式，… */
const TOPIC = /^[^，,。；;：:]{0,12}?(?:規[則定矩範]|原則|政策|辦法|條款|流程|步驟|順序|方式|方法|[做作寫拍]法|格式|標準|條件|習慣|[需要]求|時[間段]|優惠|注意事項|須知|重點|sop)(?:如下|就?是|有|為)?\s*(?:[：:]|$)/i;
const PLEA = /^(?:[你妳]|就|那|所以|現在|馬上|立刻|趕快|快|再|先|也)*(?:幫(?!忙|手)|請(?!假|款)|麻煩(?!的)|替我|給我|拜託|把(?!關)|將(?=.+(?:一下|掉|好|完|出去|上去|下來)$)|去(?![年除掉])|開始(?!後|前|時))/;
const TURN = /^(?:然後|接著|順便|另外|對了|現在|等一下|待會兒?|馬上|立刻|趕快)+/, HABIT = /都|會(?!員)|要|得(?!到)|才|一律|每|固定|隔天|當天|一定|必須|可以|不|只|[前後內時]|先|再|[\d一二兩三四五六七八九十]折/;
/** 話說到「…的話、…的時候、…之後」：下一句一定還是在說這件事（缺貨的時候，通知客人退款） */
const PENDING = /(?:的話|的時候|[^小當定暫臨按準及同]時|[^，,最然落售延]後|[^，,目提]前)$|(?:^|，)(?:如果|要是|假如|萬一|只要|遇到|碰到|凡是)[^，]*$/;
/** 通知她要補運費、跟小安說不用急：對著一個人說的，後面的「要、不用、可以」是要跟她說的話 */
const TELLS = /^(?:回覆?|告訴|通知|提醒|轉告|[跟和向]|問|催|傳|寄|送|報價?給|出貨給)/, USUAL_WORD = /都|一律|每|固定|的時候|時(?!間)|才/;
/**
 * 「記住」說到一半，逗號後面這一段是不是另一件事。平常都是同一件的下半句（瑕疵品要先拍照、我們會付來回運費、隔天出貨）：寧可多記一句，也不要自己跑去回客人、開寄件單。
 * 是另一件的只有：拜託我做的（幫我寫貼文、把圖發出去）、規則（以後報價打九折）、要不要問我、客氣話、開專案、「然後發公告」、明天要做的、對著某個人做的（報價給她）、做完一次就好的（發公告）
 */
function another(t, cur, topic = false) {
  const turn = TURN.test(t), x = t.replace(TURN, "").replace(/^(?:還有|而且)/, "").trim();
  if (!x) return false;
  if (PENDING.test(cur)) topic = true;
  if (justPolite(x) || openingIn(x) || PLEA.test(x) || detectSkill(t) || asksMe(t, cur) || QUESTION.test(x)) return true;
  const act = doing(x.replace(/^(?:要|先|再|也)+/, "")) || isJobClause(x), done = ONE_TIME.test(x) && !/都|會|一律|每|固定|才|[前後內時]/.test(x);
  if ((turn && act && !/都|會|一律|每|固定/.test(x)) || (!topic && ((ONCE.test(x) && !OPEN_DAYS.test(x) && (act || matchModules(x).length)) || (done && (act || isJobClause(x)))))) return true;
  if (!topic && act && TELLS.test(x) && (/[她他]/.test(x) || namesPerson(x)) && !USUAL_WORD.test(x)) return true;
  if (topic || HABIT.test(x) || isFact(x, 2) || /^(?:寄|放|送|存|貼|印)(?:到|在|去|回|上)/.test(x)) return false;
  return act && (/[她他]/.test(x) || namesPerson(x) || matchModules(x).length > 0 || WORK.test(x));
}
const LINK_WORD = /^(?:然後|順便|另外|接著|對了|還有|而且|也|再)+/, IN_ORDER = /^\s*(?:然後|接著|再|才)(?!.{0,2}(?:幫我|請|麻煩|替我))/;
/** 用講的常常沒有標點：「記住我們禮拜天休息然後幫我寫貼文」。連接的那個字前後，有一邊是叫我記的，才從那裡切開 */
function spoken(t) {
  if (t.length < MAX_SAY) for (const m of t.matchAll(/然後|順便|另外|接著|還有/g)) {
    if (/[要會得都也不再先是把跟和給就才能想]$|可以$/.test(t.slice(0, m.index))) continue;      // 「發票要另外加 5%」：話還沒說完，不是另一件
    const a = rememberIn(t.slice(0, m.index)), b = rememberIn(t.slice(m.index));
    const told = (r) => isFact(r.x.replace(/^[：:\s]+/, ""), r.strong);      // 「記住：代理價」的冒號不是內容
    if (m.index && ((a && told(a)) || (b && (!b.x || told(b))))) return [t.slice(0, m.index), ...spoken(t.slice(m.index))];
  }
  return [t];
}
/**
 * 一段話裡叫我記住的事 → { notes: [{ project: 該放哪個專案, text }], rest: 剩下要交代的話 }。這裡只聽，不存（要存用 keepNotes）。
 * 「記得明天出貨」「以後都…」「…，請記住」不是要記的事，原封不動留在 rest。
 * into＝同一句話剛開的那個專案（「開一個聖誕節專案，記住圖都要紅色」講的是聖誕節的圖）：不是在說「我們店裡都…」的就放那裡。可以不給；只是先聽、還沒開好的給 "new"。
 * 本來就記著的，那一條多一個 again；記過、後來關掉的是 woke（再說一次就是要打開）。指定了專案的是 fixed。
 */
export function takeNotes(text, { into = "" } = {}) {
  const all = toHant(text), rows = /1[.、)）].+\s2[.、)）]/.test(all) ? all.replace(/\s+(?=\d{1,2}[.、)）]\s*\D)/g, "\n") : all;      // 寫在同一行的「1. … 2. …」
  const bits = rows.split(/([，,。；;！!？?\n]+)/).flatMap((x, i) => (i % 2 ? [x] : spoken(x).flatMap((y, j) => (j ? ["", y] : [y])))), notes = [], kept = [], gone = [];      // gone＝要我記的只有號碼，沒有記的是什麼（電話、帳號…）
  for (let i = 0; i + 2 < bits.length;) if (/先/.test(bits[i]) && /^[，,]?$/.test(bits[i + 1]) && IN_ORDER.test(bits[i + 2]) && !rememberIn(bits[i + 2])) bits.splice(i, 3, bits.slice(i, i + 3).join("")); else i += 2;      // 「先收款，再出貨」是一件事
  let cur = "", told = "", place = "", list = 0, wait = null, firm = 0, topic = "";            // cur 正在記的那一件（firm 他說得多肯定、topic 是在列哪一份規定：「批發規則」），told 剛記完的｜list「記住：」1、「記住這幾件事」2：一句一件｜wait 說了「記住，」還沒說是什麼
  const save = () => {
    told = cur || told;
    const many = (list > 1 ? cur.replace(GAP_ZH, "$1、") : cur).split("、"), parts = list && many.every((x) => isFact(x.trim(), list > 1 ? 2 : 0)) ? many : [cur];
    // 一條放不下的分成幾條；在列規定的，每一條前面都寫是什麼的規定，單獨看也看得懂
    const split = (x) => { const y = mask(dated(x.replace(/(?:這件事|這一?點|[喔哦啊啦唷囉吧耶～~\s])+$/, ""))).trim(), lead = topic && y.startsWith(topic) ? topic.replace(/(?:如下|就?是|有|為)?\s*[：:]?$/, "：") : ""; return [...y].length > MAX_TEXT && lead ? pieces(y.slice(topic.length).replace(/^[，,：:\s]+/, ""), lead) : pieces(y); };
    for (const t of (cur ? parts : []).flatMap(split)) { if (onlyGone(t)) gone.push(...goneIn(t)); else if (t && !notes.some((n) => n.text === t)) { const to = place || sortOne(t), here = !place && PLACE.has(to) && !/我們|店|公司|品牌/.test(t) && into, row = { project: here ? into : to, text: t, ...(place ? { fixed: true } : {}) }, was = twinOf(S().notes, row); notes.push(was ? { ...row, project: was.project, ...(was.on ? { again: true } : { woke: true }) } : row); } }
    cur = "";
  };
  for (let i = 0; i < bits.length; i += 2) {
    const raw = bits[i], sep = bits[i + 1] || "", mark = bits[i - 1] || "", hard = /[。；;！!？?\n]/.test(mark), t = raw.replace(MARK, "").trim(), dot = MARK.test(raw);
    if (!t) { if (kept.length && !cur) kept[kept.length - 1].sep += sep; continue; }
    const at = t.match(/^(?:在|到)?(.{2,12}?)的?專案(?:裡面?|裡頭)?(?=(?:幫我|也|請)*(?:記住|記一下|記得|記著))/), home = at ? findProject(at[1]) || PLACES.find((p) => p.name === at[1])?.id || "" : "", m = rememberIn(home ? t.slice(at[0].length) : t);
    // 「幫我寫貼文，記得標題要自己一行」：是在交代這一件怎麼做，跟著那件事走。「記住我們不賣仿冒品」這種講得出是誰、是什麼的才另外記
    const prev = kept[kept.length - 1], detail = m && !hard && !cur && prev && !detectSkill(prev.x) && (isJobClause(prev.x) || matchModules(prev.x).length) && (!m.strong || /^(?:要|都|也|不|別|附|標(?![題籤語準])|寫|用|加|放|先|再|[她他它])/.test(m.x));
    if (m && !detail) {
      save();
      const head = m.x.match(COUNTED), one = m.x.slice(head?.[0].length || 0), x = one.replace(MARK, "").trim();
      list = /^[一1]$/.test(head?.[1]) ? 0 : head?.[1] != null ? 2 : head || x !== one ? 1 : 0; place = home || (m.every ? "all" : "");      // 「讓所有 AI 都知道」：放大家都要知道，不要只放在其中一個專案
      wait = x ? null : { strong: m.strong, kept: { x: raw.trim(), sep } };
      const next = (bits[i + 2] || "").replace(MARK, "").trim(); firm = m.strong || (ALWAYS.test(x) && WHOSE.test(x) && isFact(x) ? 1 : 0); topic = firm ? x.match(TOPIC)?.[0] || "" : "";
      if (x && (isFact(x, firm) || (firm && next && /^[，,\s]*$/.test(sep) && (topic || (firm > 1 && /的[^，,]{1,4}$/.test(x))) && !another(next, x, !!topic)))) cur = x;
      if (cur || wait) continue;
    } else if (wait) {
      const { strong, kept: ask } = wait, fact = isFact(t, strong);
      wait = null;
      firm = strong; topic = strong ? t.match(TOPIC)?.[0] || "" : "";
      if (fact || (topic && (bits[i + 2] || "").trim() && !another(bits[i + 2].trim(), t, true))) { if (dot || /[。\n]/.test(mark)) list = 1; cur = t; continue; }      // 「記住」自己一行：下面一行一件
      kept.push(ask);
    } else if (cur || list) {
      // 接著講的算同一件；「還有…」「兩件事，…，…」講的是另一件要記的
      // 「記住」後面逗號接著講的，是同一件的下半句；列規定的，句號後面也還是同一份
      const near = cur && firm && list < 2 && !dot, apart = near && another(t, cur, !!topic);
      if (near && !apart && (hard ? topic && !/\n/.test(mark) && isFact(t, 2) : !/^(?:還有|另外|對了|順便)/.test(t))) { cur += (mark ? (hard ? "。" : "，") : "") + t; continue; }
      const next = t.replace(LINK_WORD, ""), linked = /^(?:還有|另外|對了|順便|而且)/.test(t), other = isFact(next, 2) && (linked || (list > 1 && isFact(next)));
      if (!apart && !isJob(next) && !asksMe(next, cur) && (hard ? (list && isFact(next)) || (isFact(next, 2) && (linked || /[；;]/.test(mark))) : cur)) { if (hard || other) { save(); cur = next; } else cur += (mark ? "，" : "") + t; continue; }
    }
    save();
    const who = (/[她他]/.test(t) && !namesPerson(t) && (namesPerson(told) || /客人/.test(told))) || (/主[打推]/.test(told) && /貼文|文案|圖|公告|群發/.test(t)) ? `${told}，` : "";      // 「記住小安喜歡粉色，報價給她」：交給調度員的那一句要看得出她是誰
    kept.push({ x: who + (dot && list ? t : raw.trim()), sep });
    if (!dot) { list = 0; place = ""; }
  }
  save();
  if (wait) kept.push(wait.kept);
  return { ...(notes.length || gone.length ? { notes, rest: restOf(kept) } : { notes: [], rest: all }), ...(gone.length ? { gone: [...new Set(gone)] } : {}) };
}

/* ------------------------------------------------------------------ 聽懂「…在哪」 */

// 問的是我們做好的東西、說過的規矩放在哪。包裹、訂單到哪了要 bot 去查；「貼文寫到哪了」是問進度；「放哪裡比較好」是問意見；手機、廁所、去哪吃飯不是我們的
const WHERE = "哪(?:(?:一?個)?(?:專案|資料夾|檔案|地方)|裡|邊|兒)?(?:裡面?)?", LOOK = "(?:看得到|找得到|看到|找到|拿到|查到|看|找|拿|查)";
const ASKS_WHERE = [
  new RegExp(`^我?(?:要|想|可以|能|該|得)*(?:(?:去|到|在|從|上)?${WHERE}(?:可以|能|才能|才)?${LOOK}|怎麼找(?:得?到)?)(.+)$`),            // 去哪找退貨的規矩
  new RegExp(`^(.+?)(?:要|可以|能|得|是|都)*(?:(?:去|到|在|從|上)${WHERE}(?:可以|能|才能|才)?${LOOK}|怎麼找(?:得?到)?)$`),        // 報表要去哪裡看
  new RegExp(`^[你妳]?[把將]?(.+?)(?:都|是|現在|到底|會|被|[你妳]|我們?)*(?:(?:放|存|收|擺|丟|留|歸檔?|跑)(?:在|到|去)?|在|去|[寫記]在|(?:發|貼|傳)(?:在|到)(?=.+了$))${WHERE}去?了?$`),      // 圖放哪、你把圖存到哪裡了、貼文發到哪了
  new RegExp(`^(?:先|再|也|把|將)*((?:[^，,做弄寫畫排改整算拍剪設挑找列查]{1,10})?${"(?:圖[卡檔片]?|海報|貼文|文案|公告|報表|報價單|清單|名單|型錄|草稿|檔案?|表)"})(?:先|再|也|都|直接)*(?:傳|拿|丟|貼|秀|開|叫)?(?:過來|出來)?(?:先)?給我看(?:一下|看看|看|一眼)?$`), new RegExp(`^(?:先|再|也)*給我看(?:一下|看看|看|一眼)?((?:[^，,做弄寫畫排改整算拍剪設挑找列查]{1,10})?${"(?:圖[卡檔片]?|海報|貼文|文案|公告|報表|報價單|清單|名單|型錄|草稿|檔案?|表)"})$`),      // 圖給我看、給我看一下昨天的海報
  /^(.+?)(?:跑|到|都)*哪[裡兒]?去了$/, /^(?:都|一直)?找不到(.+)$/, /^(.+?)(?:都|一直|又|怎麼)*(?:找不到|不見)了?$/,
];
const ASKING = /^(?:請問(?:一下)?|想問(?:一下)?|問(?:一下|[你妳])?|我?(?:明明)?(?:想知道|不知道|忘記?了?|(?:不)?記得|想看|要看|想找|要找|在找)|(?:可以|能|可不可以|能不能|麻煩|請|[你妳])*(?:告訴我|跟我說(?:一下)?|幫[我忙](?:看|查|找|想)(?:一下|看|找)?)|[你妳](?:還?記得|知道|知不知道|記不記得)|我(?=.*找不到)|那(?![張篇份個些一幾兩三])|那個(?=[昨前上剛我你])|所以|嗨|哈囉|你好|您好|欸|誒|嘿|對了|然後|還有|另外|\s)+/;
const PAST = /大前天|前天|前幾天|昨[天晚日]|今[天早]|剛剛|剛才|(?:上|這|本)一?(?:次|回|個?月|週|禮拜|星期)[一二三四五六日天]?|早上|上午|中午|下午|傍晚|晚上|之前|以前|先前|最近|最新|去年|今年|\d{1,2}[/月]\d{1,2}[日號]?/g;
const WORK = /((?:宣傳|倒數|商品|情境|活動)?圖(?:卡|檔|片)?|海報|封面|logo|貼文|限動|公告|文案|標題|文章|(?:商品)?介紹文?|草稿|稿子?|腳本|報價單?|(?:寄件|出貨|到貨|叫貨|採購|進貨)單|(?:對帳|匯率|尺寸|規格|價目)表?|(?:匯款)?核對|(?:營收|銷售)?報表|營收|型錄|(?:客源)?名單|合約|備份|文件|檔案?|(?:看盤)?重點|提案|群發|回覆|廠商條件|(?:商品|上架|會員|訂單|廠商)?資料|紀錄|筆記|清單|記下來的(?:事情?|東西)?)$/i;
const RULES = /((?:說過|交代過?|記住|記得|不(?:能|要|可以)做)的(?:事情?|話)?|規矩|規則|規定|規範|原則|注意事項|政策|辦法|sop)$/i, ANYTHING = /(?:東西|成果|內容|[做弄]好?的|完成的)$/;
// 這幾種東西是哪個功能做的（關鍵字裡沒有的才寫在這裡）；都不是的（合約、資料、紀錄）在「檔案」。SPECIAL＝同一種裡面特別的一樣，名字對得上才是
const MADE_BY = [["poster", /圖|logo|封面|海報/i], ["post", /公告|限動/], ["copy", /稿|腳本|文章|介紹/], ["catalog", /尺寸|規格|價目/], ["pool", /採購|進貨/], ["stock", /看盤/]], SPECIAL = /logo|封面|公告|限動|匯率|尺寸|規格|價目|型錄|腳本/i;
const COUNTER = "(?:[那這]?[一二兩三四五六七八九十幾\\d]+|[那這])[張篇份個則支批]", ANYONE = /^(?:客人|公司|店裡?|大家|全部|所有|商品|產品|廠商|批發|代購|ig|fb|臉書|threads|line|社團|粉專)?$/i;

/** 問的是什麼：「昨天的貼文在哪」→ 昨天的貼文。整段只有這一句才算（還有別的事要做，就交給調度員）；不是在問在哪的是空的 */
function askedFor(text) {
  if (text.length > 80 || !/哪|找|呢|不見|給我看/.test(text)) return "";
  const all = toHant(text).split(/[，,。；;！!？?\n]+/).map((x) => x.trim()).filter((x) => x && !justPolite(x) && !IDLE.test(x) && !peelsAway(x) && !/^我?找不到了?$/.test(x));
  if (all.length === 2 && new RegExp(`^(?:是|都|到底|現在)*(?:放|存|收|跑)?(?:在|到|去)?${WHERE}去?了?[啊呢呀]?$`).test(all[1])) all.push(all.splice(0).join(""));      // 「昨天的貼文，在哪裡」
  if (all.length !== 1) return "";
  const tail = all[0].match(ENDING)?.[0] || "", body = all[0].slice(0, all[0].length - tail.length).replace(/嗎$/, "").replace(ENDING, ""), t = body.replace(ASKING, ""), hit = ASKS_WHERE.map((re) => t.match(re)).find(Boolean);
  const soft = t.replace(/^(?:找|翻|調)(?:出來?|一下|看)?/, ""), wants = tail.includes("呢") || soft !== t || /找/.test(body.slice(0, body.length - t.length));      // 「昨天的貼文呢」「幫我找上次的報價單」也是在問
  const x = (hit ? hit[1] : wants && soft.match(PAST) && /(?:圖[卡檔片]?|海報|貼文|文案|介紹|標題|公告|稿|單|表|合約|型錄|提案|檔案?)$/.test(soft) ? soft : "").trim();
  // 別人說的、以後要放哪、問意見的（要放哪、該放哪）、問進度的（寫到哪了）、問方法的（名單怎麼找），都不是在問東西在哪
  return (/怎麼找/.test(t) && !x.match(PAST)) || /[說問講哪]|以後|每次|如果|比較|建議|告訴/.test(x.replace(/[你妳我]?(?:[跟和叫請][你妳我])?(?:說|講)過?的/g, "")) || /(?:要|該|想|可以|寫|做|弄|畫|處理|整理|進行|談|準備|寄|送)$/.test(x) ? "" : x;
}
/** 昨天、上週五、上個月、12/20 是哪一段時間 → [從, 到]；沒講是 null */
function spanOf(text, now) {
  const d = new Date(now), at = (days, len = 1) => [0, len].map((n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days + n).getTime());
  const day = text.match(/大前天|前天|昨|今[天早]|剛/)?.[0], week = text.match(/([上這本])一?(?:週|禮拜|星期)([一二三四五六日天])?/), month = text.match(/([上這本])個?月/), date = text.match(/(\d{1,2})[/月](\d{1,2})/);
  if (day) return at({ 大前天: -3, 前天: -2, 昨: -1 }[day] || 0);
  if (week) { const from = -((d.getDay() + 6) % 7) - (week[1] === "上" ? 7 : 0), n = "一二三四五六日天".indexOf(week[2] || "週"); return n < 0 ? at(from, 7) : at(from + Math.min(n, 6)); }
  if (month) return [0, 1].map((n) => new Date(d.getFullYear(), d.getMonth() - (month[1] === "上" ? 1 : 0) + n, 1).getTime());
  if (!date) return null;
  const on = (year) => new Date(year, date[1] - 1, Number(date[2])).getTime(), from = on(d.getFullYear()) > now ? on(d.getFullYear() - 1) : on(d.getFullYear());
  return [from, from + DAY];
}
/** 講的是不是同一件：整個出現，或大部分的字對得上（新品公仔、公仔新品貼文） */
function isAbout(subject, text) {
  const t = flat(text), x = [...flat(subject)], pairs = x.slice(1).map((c, i) => x[i] + c);
  return [subject, ...wordsOf(subject)].some((w) => t.includes(flat(w))) || pairs.filter((p) => t.includes(p)).length > pairs.length / 2;
}
/** 「昨天我叫你寫的那張聖誕節宣傳圖」→ 只剩在講哪一件：聖誕節 */
const topicOf = (x) => x.replace(PAST, "").replace(/[發貼放傳][到在]\s*(?=[a-z臉社粉])/gi, "").replace(/(?:[你妳我]們?)?[叫請讓要幫跟給]?(?:[你妳我]們?)?(?:寫|做|發|貼|畫|弄|整理|設計|存|找|查|算|報|說|講|交代|完成)(?:到|好|過|完|出來)?的|有(?:寫|做|發|貼|畫|弄)過|新的/g, "").replace(new RegExp(COUNTER, "g"), "").replace(/^(?:我們?|[你妳]們?|[那這的跟和給幫替]|關於|有關|\s)+|(?:[的裡\s]|這邊|那邊)+$/g, "");
/** 「退貨的規矩在哪」：先找講到退貨的那一條，沒有就說規矩都放哪 */
function ruleAt(topic, at, word) {
  const rows = [...desk.get().skills.filter((k) => k.on !== false).map((k) => ({ text: k.raw || k.name, in: k.scope?.length ? homeOf(k.scope[0]) : "all" })), ...S().notes.filter((n) => n.on && n.kind !== "made").map((n) => ({ text: n.text, in: n.project }))].filter((r) => !at || r.in === at);
  const hit = topic && rows.find((r) => isAbout(topic, r.text)), sort = topic ? sortOne(topic) : "all", p = getProject(hit ? hit.in : at || sort) || getProject("all"), n = rulesOf(p.id).filter((k) => p.own || k.scope?.length).length;
  if (hit) return { project: getProject(hit.in), note: null, text: `${getProject(hit.in) ? `在「${p.name}」專案` : "你說過"}：${cut(mask(hit.text), 40)}` };
  return { project: p, note: null, text: p.id !== "all" ? `在「${p.name}」專案，${n ? `有 ${n} 條規矩` : "還沒有專門的規矩"}` : `${topic ? `還沒有講到「${cut(topic, 12)}」的。` : ""}${word}放在「${p.name}」和各個專案裡` };
}
/**
 * 「昨天的貼文在哪」「去哪找退貨的規矩」→ { project: 在哪個專案（還沒開過是 null）, note: 最像的那一份成果（沒有是 null）, text: 可以直接講的一句 }。
 * 不是在問我們自己的東西在哪：null，照平常交給調度員。
 */
export function whereIs(text) {
  const thing = askedFor(String(text || "")), now = clockNow();
  if (!thing) return null;
  // 「春裝專案在哪」「春裝專案的圖在哪」：指名了專案。只講名字（春裝在哪）的，要是你自己開的那一個
  const named = thing.match(/^(.{1,14}?)的?專案(?:裡面?|裡頭)?(?:的(.+))?$/), name = named ? label(topicOf(`${named[1]}的`)) : "", x = named ? named[2] || "" : thing.replace(new RegExp(`(.)${COUNTER}$`), "$1");
  const own = S().projects.filter((p) => !PLACE.has(p.id)), at = named ? findProject(name) : own.find((p) => flat(p.name) === flat(thing))?.id || "";
  if (named && !at) return name ? { project: null, note: null, text: `還沒有「${name}」這個專案` } : null;
  const y = x.replace(/的?(?:東西|內容|成果)$/, ""), z = WORK.test(y) ? y : x, what = (z.match(RULES) || z.match(WORK))?.[1] || "", topic = topicOf(what ? z.slice(0, -what.length) : z.replace(ANYTHING, ""));
  if (RULES.test(what)) return ruleAt(topic, at, what.includes("的") ? what : "規矩");
  // 哪一種東西、是哪個功能做的。沒說是什麼的（昨天寫的那篇、做好的東西）看是怎麼做的；手機、包裹、「我買的東西」都不是我們的
  const mine = at || own.find((p) => topic && mentions(p, topic))?.id || "", by = (w) => MADE_BY.find(([, re]) => re.test(w))?.[0], things = ANYTHING.test(z) && !what;
  const job = what ? jobsIn(what)[0] || by(what) || jobsIn(z)[0] || by(z) || (/名單/.test(what) ? "patrol" : "archive") : topic ? "" : /寫/.test(z) ? "copy" : /畫|設計/.test(z) ? "poster" : "";
  const any = ANYONE.test(topic), only = what.match(SPECIAL)?.[0], span = spanOf(thing, now), inSpan = (n) => !!span && n.at >= span[0] && n.at < span[1];
  const about = (name) => (any || isAbout(topic, name)) && (!only || flat(name).includes(flat(only))), fits = (n) => about(n.all || n.text) && (!job || !!only || n.module === job || (!!what && n.text.includes(what))) && !(job === "report" && !only && /匯率/.test(n.text));      // 問營收報表，不要回答「更新匯率」
  const tail = what.slice(-2), close = (n) => (flat(n.text).includes(flat(thing)) ? 4 : 0) + (inSpan(n) ? 3 : 0) + (!what ? 0 : flat(n.text).includes(flat(what)) ? 2 : flat(n.text).includes(flat(tail)) ? 1 : 0);
  const from = (id) => notesOf(id, { kind: "made" }).filter(fits).sort((a, b) => close(b) - close(a) || (b.module === job) - (a.module === job) || later(a, b))[0], note = (mine && from(mine)) || (at ? null : from("")) || null;
  if (!job && !mine && !(things && (topic ? note && !any && !namesPerson(topic) : /做|弄|完成|成果/.test(z)))) return null;
  const goes = job && homeFor({ raw: thing }, { module: job });
  const project = at || (note && mine && notesOf(mine).includes(note)) ? getProject(mine) : getProject(note?.project || goes || mine);
  const said = z.replace(PAST, "").replace(/^(?:[你妳我]們?的|[的\s])+/, ""), it = !job ? "做好的東西" : !what ? (job === "copy" ? "寫好的文案" : "畫好的圖") : cut(/[你妳我]|過|的.*的/.test(said) ? `${topic && `${topic}的`}${what}` : said, 16);
  const last = note && `${note.text}${span && !inSpan(note) ? `（${md(note.at)}）` : ""}`;
  if (note) return { project, note, text: job || mine ? `在「${project.name}」專案。最近一份：${last}` : `照種類放在各個專案。最近一份在「${project.name}」：${last}` };
  if (project && project.id === mine) return { project, note, text: sp(`「${project.name}」專案裡還沒有${it}`) };
  const doing = job && desk.get().tasks.find((t) => !["draft", "cancelled", "done"].includes(t.state) && t.steps.some((k) => k.module === job && k.state !== "done" && !isJot(k)) && about(nameOf(t)));
  return { project, note, text: job ? sp(`${doing ? `「${nameOf(doing)}」還沒做好，做好` : `還沒有${it}，有了`}會放在「${nameAt(goes)}」專案`) : "還沒有做好的東西，做好會照種類放進各個專案" };
}

/* ------------------------------------------------------------------ 你說過要放哪：「以後宣傳圖都放在社群專案」 */

const FILINGS = new Map();      // 同一條規矩只拆一次
/** 一條規矩說了哪些東西放哪個專案 → [{ to 專案的名字, mods 哪幾個功能做的（空的＝每一種）, topic 講到什麼的（空的＝都算） }] */
function filingsOf(raw) {
  if (!FILINGS.has(raw)) FILINGS.set(raw, fileRules(raw).map(({ what, to }) => {
    const mods = new Set(), topics = [];
    for (const x of what.split(/[跟和與、/]|還有|以及/).map((y) => y.trim()).filter(Boolean)) {
      const w = x.match(WORK)?.[1] || "", m = w ? [...jobsIn(w), MADE_BY.find(([, re]) => re.test(w))?.[0]].find(Boolean) || "archive" : jobsIn(x)[0] || "", topic = topicOf(w ? x.slice(0, -w.length) : m ? "" : x);
      if (m) mods.add(m);
      if (/貼文|限動|公告/.test(w)) mods.add("copy");      // 貼文是文案寫的、社群發的
      if (topic && !ANYONE.test(topic)) topics.push(topic);
    }
    return { to: label(to), mods: [...mods], topic: topics[0] || "" };
  }).filter((f) => f.to));
  return FILINGS.get(raw);
}
/** 專案的名字 → 代號：開好的、會自動開的那幾個都算；「大家都要知道」不是放東西的地方 */
const targetOf = (to) => { const id = findProject(to) || PLACES.find((p) => p.name === to)?.id || ""; return id === "all" ? "" : id; };
/** 說到的這個專案還沒有 */
export const placeNew = (to) => !targetOf(to);
/** 這條規矩說的專案還沒有的 → [名字]：存規矩的時候順便開好（「以後聖誕的圖都放聖誕專案」） */
export const placesToOpen = (skill) => (["prefer", "note"].includes(skill?.effect) ? [...new Set(filingsOf(skill.raw || "").map((f) => f.to))].filter((to) => !targetOf(to)) : []);
/** 這一站做好的東西放哪一個專案（代號）：最近說的那一條先看；沒說過、那個專案收掉了，就照種類放 */
function homeFor(task, step) {
  const tuck = step.module === "archive" && tuckIn(task?.raw || ""), into = tuck && targetOf(tuck.to);
  if (into) return into;      // 「把退款單放到客人專案」
  const said = task ? desk.get().skills.filter((k) => k.on !== false && ["prefer", "note"].includes(k.effect) && /專案/.test(k.raw || "")).sort((a, b) => (b.at || 0) - (a.at || 0) || (b.seq || 0) - (a.seq || 0)) : [];
  for (const k of said) for (const f of filingsOf(k.raw)) {
    if ((f.mods.length && !f.mods.includes(step.module)) || (f.topic && !isAbout(f.topic, `${task.raw || ""} ${task.title || ""}`))) continue;
    const id = targetOf(f.to);
    if (id) return id;
  }
  return homeOf(step.module);
}

/* ------------------------------------------------------------------ 收進來：調度台有變就看一次 */

/** 整句交代的話（遮過的）：標題放不下、專案的名字在後面，也找得到 */
const wholeOf = (t) => cut(mask(String(t.raw || "").replace(/\s+/g, " ")), 600);
/** 成果上寫的事名。太長的標題可能剛好切在電話、email 中間，切一半的認不出來：從原本那句話先遮、再切 */
function nameOf(t) {
  const head = t.title.replace(/…$/, ""), i = head === t.title ? -1 : String(t.raw || "").indexOf(head);
  return cut(mask(i < 0 ? t.title : t.raw.slice(i)), 40);
}

const later = (a, b) => b.at - a.at;
/** 每個專案的成果、學到的各留最近的幾筆，放久了才不會越積越多。你自己寫的參考不會自動清掉 */
function trim(notes) {
  const count = {};
  return [...notes].sort(later).filter((n) => { if (n.kind === "ref") return true; const k = `${n.project}/${n.kind}`; return (count[k] = (count[k] || 0) + 1) <= (n.kind === "made" ? KEEP_MADE : KEEP_NOTES); });
}
/** 放一筆進去：同一個專案裡一樣的（同一件事的成果、同一句學到的）只加次數、更新時間 */
function put(notes, x, quiet = false) {
  const same = notes.find((n) => n.project === x.project && n.kind === x.kind && n.text === x.text && (x.kind !== "made" || n.module === x.module));
  if (same && quiet) return notes;
  return same ? notes.map((n) => (n === same ? { ...n, n: n.n + 1, at: Math.max(n.at, x.at), bot: x.bot || n.bot, ai: x.ai || n.ai, task: x.task || n.task, from: x.from || n.from, ...(x.all ? { all: x.all } : {}) } : n)) : [{ id: uid("m"), on: true, n: 1, ...x }, ...notes];
}
const signer = (moduleId, step) => { const b = step ? whoDoes(step) : botOf(moduleId); return { by: "bot", ai: b?.ai || "", bot: b?.id || "", module: moduleId }; };

/**
 * 把調度台上的事收進記憶：派到新的一種工作就開專案；做完的記成果；解決過的問題、你退回時說的話記成學到的。每一筆只收一次。
 * made＝要不要收「做完的」：正式版 bot 還沒接上，做完是模擬的，就不收（你說的話、專案照收）。
 * fresh＝剛放好示範的事：裡面本來就做完的，記憶裡有了就不多算一次。
 * 專案一站只開一次（met）：你收掉之後，桌上那些舊的事不會再把它叫出來，等你交代新的才開；收掉的這段時間做完的先不收，復原了再放進去。
 * 事情取消了（復原），因為它才開、裡面還是空的專案也一起收掉。
 * 回傳 { opened: [新開的專案], added: 新收了幾筆 }
 */
export function fileAway({ made = true, fresh = false } = {}) {
  const d = desk.get(), s = S(), now = clockNow();
  if (!d.seeded) return { opened: [], added: 0 };
  const had = new Set(s.seen), seen = [], old = new Set(s.met), met = [], live = d.tasks.filter((t) => t.state !== "draft" && t.state !== "cancelled");
  const needed = new Set(live.flatMap((t) => t.steps.filter((x) => !isJot(x)).map((x) => homeFor(t, x))));
  const gone = new Set(s.projects.filter((p) => p.task && p.name === PLACE.get(p.id)?.name && getTask(p.task)?.state === "cancelled" && !needed.has(p.id) && !s.notes.some((n) => n.project === p.id)).map((p) => p.id));
  const have = new Set(s.projects.map((p) => p.id).filter((id) => !gone.has(id))), opened = [];
  let notes = s.notes, added = 0;
  const once = (id, fn) => { if (had.has(id) || fn() !== false) seen.push(id); };      // fn 回傳 false＝這次收不了，下次再看
  const need = (id, task) => { if (!have.has(id)) { have.add(id); opened.push({ id, name: PLACE.get(id).name, at: now, by: "auto", task }); } return id; };
  const add = (x) => { if (!have.has(x.project)) return false; notes = put(notes, { ...x, at: Math.min(x.at || now, now) }, fresh); added += 1; return true; };
  /** 「把昨天那張海報存到聖誕專案」：做好的那一份搬過去，不是多放一份。找不到是哪一份就照他說的寫一筆 */
  const carry = ({ what }, project) => {
    const mods = jobsIn(what), hit = have.has(project) && mods.length ? notes.filter((n) => n.kind === "made" && mods.includes(n.module)).sort(later)[0] : null;
    if (!hit || hit.project === project) return !!hit;
    notes = notes.map((n) => (n === hit ? { ...n, project } : n)); added += 1;
    return true;
  };
  for (const t of [...d.tasks].reverse()) {
    if (t.state === "draft") continue;
    const from = nameOf(t);
    for (const x of t.steps) {
      const key = `${t.id}/${x.id}/${x.module}`, project = homeFor(t, x), tuck = x.module === "archive" && tuckIn(t.raw || "");
      if (!isJot(x) && t.state !== "cancelled") { met.push(key); if (!old.has(key)) need(project, t.id); }
      (x.fixed || []).forEach((f, i) => once(`${t.id}/${x.id}/fix${i}/${f.end || 0}`, () => !made || !f.learn || add({ project: have.has(homeOf(x.module)) ? homeOf(x.module) : project, kind: "learn", text: f.learn, at: f.end, from, task: t.id, ...signer(f.who) })));
      if (x.state === "done" && x.learn) once(`${t.id}/${x.id}/learn/${x.end || 0}`, () => !made || letsGo(x.learn) || add({ project: have.has(homeOf(x.module)) ? homeOf(x.module) : project, kind: "learn", text: cut(mask(x.learn), MAX_TEXT), at: x.end, from, task: t.id, hint: true, ...signer(x.module, x) }));      // hint＝AI 自己說的做法，不是你說的：帶給別的 AI 只當參考
      if (x.state === "done") once(`${t.id}/${x.id}/${x.end || 0}`, () => !made || isJot(x) || (tuck && carry(tuck, project)) || add({ project, kind: "made", text: tuck ? cut(mask(tuck.what), 40) : from, ...(wholeOf(t).length > from.length ? { all: wholeOf(t) } : {}), at: x.end, from: x.out || getModule(x.module)?.done || "", task: t.id, ...signer(x.module, x) }));
    }
    (t.heard || []).forEach((h, i) => once(`${t.id}/heard${i}`, () => add({ project: need(homeOf(h.module), t.id), kind: "learn", text: cut(mask(h.text), MAX_TEXT), at: h.at, from, task: t.id, by: "you", ai: "", bot: "", module: h.module })));
  }
  if (!opened.length && !added && !gone.size && seen.join() === s.seen.join() && met.join() === s.met.join()) return { opened: [], added: 0 };
  memory.set({ projects: [...[...opened].reverse(), ...s.projects.filter((p) => !gone.has(p.id))], notes: added ? trim(notes) : notes, seen, met });
  return { opened: opened.map((p) => getProject(p.id)), added };
}
/** 調度台重設過，示範時間會回到現在：記在「之後」的拉回來 */
export function settle(now = clockNow()) {
  const s = S(), late = (x) => x.at > now;
  if (s.notes.some(late) || s.projects.some(late)) memory.set({ notes: s.notes.map((n) => (late(n) ? { ...n, at: now } : n)), projects: s.projects.map((p) => (late(p) ? { ...p, at: now } : p)) });
}

/* ------------------------------------------------------------------ 看 */

/** 這個專案的規矩：開著、管得到裡面那些功能的技能。「大家都要知道」＝沒點名功能的。off＝關掉的也列出來（專案那一頁用，才開得回來） */
export function rulesOf(id, { off = false } = {}) {
  const on = desk.get().skills.filter((k) => off || k.on !== false), p = getProject(id);
  if (!p) return [];
  if (id === "all") return on.filter((k) => !k.scope?.length);
  if (p.own) return on.filter((k) => mentions(p, k.raw || k.name));
  return on.filter((k) => p.mods.some((m) => skillTouches(k, m)));
}
/** 講「怎麼做」的規矩。「不用問我、直接做」是你給這個調度台的，不帶去給別的 AI，也不算開工前要看的 */
const HOW_TO = new Set(["prefer", "note", "time", "ask"]);
const howTo = (k) => HOW_TO.has(k.effect);
/** 這個專案裡記的東西，新的在前面。kind：learn｜ref｜made；ai＝只看哪一個 AI 寫的（"you"＝你說的） */
export function notesOf(id, { kind = "", ai = "" } = {}) {
  const p = id ? getProject(id) : null;
  return S().notes.filter((n) => (!id || n.project === id || (!!p?.own && n.kind === "made" && mentions(p, n.all || n.text))) && (!kind || n.kind === kind) && (!ai || (ai === "you" ? n.by === "you" : n.ai === ai && n.by !== "you"))).sort(later);
}
export const getNote = (id) => S().notes.find((n) => n.id === id) || null;
/** 是誰記的：「你說的」「ChatGPT 的「文案」」「從 ChatGPT 搬來的」 */
export function whoWrote(n) {
  if (n.by === "you") return "你說的";
  const ai = getAi(n.ai)?.name || "AI", bot = getBot(n.bot)?.name;
  return n.by === "ai" ? `從 ${ai} 搬來的` : bot ? `${ai} 的「${bot}」` : ai;
}
/** 會用到這個專案的 bot（照功能算；「大家都要知道」是每一個） */
export function usersOf(id) {
  const p = getProject(id);
  if (!p) return [];
  if (id === "all") return listBots().filter((b) => b.mods.length);
  if (p.own) return [...new Set(notesOf(id, { kind: "made" }).map((n) => n.bot))].map(getBot).filter(Boolean);
  return [...new Set(p.mods.map((m) => botOf(m)))].filter(Boolean);
}
/** 只管這個專案的規矩（每件事都要照做的，算在「大家都要知道」，不重複算） */
const ownRules = (p) => rulesOf(p.id).filter((k) => p.own || k.scope?.length);
/** 開好的專案，最近有動靜的在前面：每個加上 { rules, learn, refs, made, last } */
export function listProjects() {
  return S().projects.map((p) => {
    const f = getProject(p.id), notes = notesOf(p.id), n = (kind) => notes.filter((x) => x.kind === kind).length;
    return { ...f, rules: ownRules(f).length, learn: n("learn"), refs: n("ref"), made: n("made"), last: Math.max(p.at, notes[0]?.at || 0) };
  }).sort((a, b) => b.last - a.last);
}
/** 每個 AI 看得到幾個專案、幾條記憶，自己寫進來幾條 */
export function aiMemory() {
  const s = S(), common = s.notes.filter((n) => n.on && n.project === "all" && n.kind !== "made").length + rulesOf("all").length;
  return listAis().map((ai) => {
    const mine = s.projects.map((p) => getProject(p.id)).filter((p) => usersOf(p.id).some((b) => b.ai === ai.id));
    const sees = mine.reduce((n, p) => n + ownRules(p).length + notesOf(p.id).filter((x) => x.on && x.kind !== "made").length, common);
    return { ai, projects: mine, sees, wrote: s.notes.filter((n) => n.ai === ai.id && n.by !== "you").length };
  });
}
/** 全部有幾個專案、幾條規矩、幾條記憶（成果另外算） */
export function memoryCount() {
  const s = S();
  return { projects: s.projects.length, rules: desk.get().skills.filter((k) => k.on !== false).length, notes: s.notes.filter((n) => n.kind !== "made").length, made: s.notes.filter((n) => n.kind === "made").length };
}

/**
 * 這一站開工前先看哪裡、要用的東西去哪拿。
 * 回傳 { project, put: 做好放哪一個, rules, learn, refs, last: 上次的成果, also: [你自己開的、這件事提到的專案], from: [{ project, what }] 前面幾站做的東西在哪 }；專案還沒開就是 null
 */
export function briefOf(task, stepId) {
  const i = task?.steps.findIndex((x) => x.id === stepId) ?? -1;
  if (i < 0 || isJot(task.steps[i])) return null;
  // 怎麼做看那一種工作的專案（製圖），做好放你說的那一個（社群）
  const x = task.steps[i], put = getProject(homeFor(task, x)), project = getProject(homeOf(x.module)) || put;
  if (!project) return null;
  const about = (n) => n.kind !== "made" && n.on, notes = [...notesOf(project.id), ...notesOf("all")].filter(about);
  const last = notesOf((put || project).id, { kind: "made" }).find((n) => n.task !== task.id && n.module === x.module) || null;
  const from = [];
  for (const y of task.steps.slice(0, i)) { const p = getProject(homeFor(task, y)); if (p && p.id !== project.id && !isJot(y) && !from.some((f) => f.project.id === p.id)) from.push({ project: p, what: getModule(y.module).name }); }
  const also = S().projects.filter((p) => !PLACE.has(p.id) && mentions(p, task.raw || task.title)).map((p) => getProject(p.id));
  return { project, put: put || project, rules: new Set([...rulesOf(project.id), ...rulesOf("all")].filter((k) => howTo(k) && skillTouches(k, x.module))).size, learn: notes.filter((n) => n.kind === "learn").length, refs: notes.filter((n) => n.kind === "ref").length, last, also, from };
}
/** 樹上一站的一句小字：正在做的講看過哪裡，做完的講放在哪；還沒開專案的、只是記一筆的不寫 */
export function placeText(step, task = null) {
  const done = step.state === "done", p = ["run", "done"].includes(step.state) && !isJot(step) ? getProject(done ? homeFor(task, step) : homeOf(step.module)) || getProject(homeFor(task, step)) : null;
  return p ? `${step.state === "run" ? "看過" : "放在"}「${p.name}」專案` : "";
}
/** 「先看「製圖」專案：2 條規矩、3 件記住的事」；done＝做完了，講放在哪 */
export function briefText(task, stepId) {
  const b = briefOf(task, stepId);
  if (!b) return "";
  const x = task.steps.find((y) => y.id === stepId);
  if (x.state === "done") return `放在「${b.put.name}」專案`;
  const has = [b.rules && `${b.rules} 條規矩`, b.learn + b.refs && `${b.learn + b.refs} 件記住的事`].filter(Boolean).join("、");
  const names = [b.project, ...b.also].map((p) => `「${p.name}」`).join("");
  return `先看${names}專案${has ? `：${has}` : ""}${b.from.length ? `；${b.from.map((f) => f.what).join("、")}去${b.from.map((f) => `「${f.project.name}」`).join("")}拿` : ""}`;
}

/* ------------------------------------------------------------------ 你自己改 */

/** 加一條參考。回傳那一條；空的、已經有了的回傳 null */
export function addNote(project, text, { by = "you", ai = "" } = {}) {
  const t = cut(mask(text), MAX_TEXT);
  if (t.length < 2 || onlyGone(t) || !getProject(project) || S().notes.some((n) => n.project === project && n.kind !== "made" && n.text === t)) return null;
  const n = { id: uid("m"), project, kind: "ref", text: t, at: clockNow(), on: true, n: 1, by, ai, bot: "" };
  memory.set((s) => ({ ...s, notes: [n, ...s.notes] }));
  return n;
}
/** 改內容、換專案、開關（關著的留在這裡，但不會拿給 AI 看） */
export function editNote(id, { text, project, on } = {}) {
  memory.set((s) => ({ ...s, notes: s.notes.map((n) => {
    if (n.id !== id) return n;
    const next = { ...n };
    if (text != null) next.text = cut(mask(text), MAX_TEXT) || n.text;
    if (project != null && getProject(project)) next.project = project;
    if (on != null) next.on = !!on;
    return next;
  }) }));
  return getNote(id);
}
/** 刪掉一條，回傳復原用的 */
export function removeNote(id) { const n = getNote(id); if (n) memory.set((s) => ({ ...s, notes: s.notes.filter((x) => x.id !== id) })); return n; }
export function restoreNote(n) { if (n && !getNote(n.id) && (n.project === "all" || getProject(n.project))) memory.set((s) => ({ ...s, notes: [n, ...s.notes].sort(later) })); }

/* ------------------------------------------------------------------ 跟別的 AI 來回搬 */

/** 拿去問 ChatGPT、Claude、Grok 的那一句：叫它把記得的事列出來 */
export const ASK_AI = "請把你記得關於我和我生意的事列出來，一行一條：品牌和商品、我喜歡的寫法和圖的樣子、常用的格式、我說過不要做的事。只列重點，不要解釋；不要寫電話、地址、email 和客人的名字。";

const MARK = /^\s*(?:(?:[-•·・▪●○◦–—✓✔✅📌👉]+|\*(?!\*))\s*|\d{1,2}[.、)）](?!\d)\s*|[（(]\d{1,2}[)）]\s*|[①-⑳]\s*)/u;      // 「2.5 公分」的 2. 不是編號
const BOLD = /^(?:\*\*[^*]+\*\*|__[^_]+__)\s*[：:]?$/, RULER = /^[\s\p{P}\p{S}]*$/u, TITLE = /^(?:[【〔\[][^】〕\]]*[】〕\]]\s*[：:]?|.{1,14}[：:])$/;
const plain = (x) => x.replace(/^#+\s+|\*\*|__|`|\*(?=\s|$)/g, "").trim();
// 客套話：開頭像在客套，而且真的是在跟你講話（告訴我、隨時…），或整句是問句、感嘆、「以下是…：」。「如果要做宣傳圖，喜歡正方形」是在講你的事，要留著
const CHAT = /^(?:以下|以上|好的|當然|沒問題|沒有了|這些是|這是我|根據|目前我|我記得|如果|需要|希望|請|要不要|還有|另外|歡迎)/, TO_YOU = /告訴我|跟我說|隨時|需要的話|記得的|記得以下|(?:知道|了解)的|關於你|整理|幫助|幫上|幫你|對你|補充|想記/;
const isChat = (x) => CHAT.test(x) && (TO_YOU.test(x) || /(?:[？?！!：:]|嗎)$/.test(x) || /^(?:好的|當然|沒問題|沒有了)[，,。.～~]*$/.test(x));
// 「我說過不要做的事」下面那幾行都是不要做的：少了標題，意思會剛好相反，所以每一行都要帶著。要做、不要做寫在一起的標題分不出來，不加
const NO = "不要(?!忘)|不能|不可以?|不准|不該|不喜歡|避免|禁止|禁忌|地雷|勿", NO_LIST = new RegExp(`(?:${NO}|別)(?:做|犯|說|講|出現)*的?(?:事情?|事項|行為|錯誤|東西|話|做法)?$`);
const NOT_THIS = new RegExp(`${NO}|討厭|不[賣做接收退換]|(?:^|[^特分個區類各])別(?!人|的|忘|名|稱)`), BOTH = /(?:^|[^不])(?:要|該|能|可以|喜歡)[^不]{0,3}[和跟與、/或]\s*不|喜好/;
const SAYS_NO = /^(?:請|絕對|千萬|盡量)?(?:不(?![^，,]*(?:就|的[^，,]))|別|勿|禁|少)|不要|不能|不可|不准|避免|禁止/;
const leadOf = (head) => (BOTH.test(head) || !NOT_THIS.test(head) ? "" : NO_LIST.test(head) ? "不要：" : `${head}：`);
/* ✅ ❌ 開頭的一行，下面接著是 • 或 1. 的：它是標題（✅ 要做的事）。只有一個 ❌ 的那一行，意思就是「不要：」 */
const PIC = /^\s*(?:[✓✔✅☑⭕🙆👍👉📌💚🟢]|❌|❎|✖|🚫|⛔|🙅|👎|🔴)/u, NO_PIC = /^\s*(?:❌|❎|✖|🚫|⛔|🙅|👎)\uFE0F?\s*/u, YES_PIC = /^\s*(?:[✓✔✅☑⭕🙆👍💚🟢])\uFE0F?\s*[：:]?\s*$/u;
const HELLO = /^(?:你好|您好|嗨|哈囉|hi|hello|當然|好的|沒問題|了解|收到)(?:的|呀|啊)?[！!。.~～，,\s]*$/i;
/** 一行太長的（整段貼進來）：一句一條，才分得到對的專案。太短的一句跟前一句放一起 */
function sentences(line) {
  if ([...line].length <= MAX_TEXT) return [line];
  const lead = line.match(/^\s*/)[0] + (line.trim().match(MARK)?.[0] || ""), rows = [];
  for (const x of line.trim().replace(MARK, "").match(/[^。！？!?；;]+[。！？!?；;]*/g) || [line]) { const t = x.trim(); if (rows.length && !/[？?]$/.test(t) && !HELLO.test(rows[rows.length - 1]) && ([...t].length < 8 || [...rows[rows.length - 1]].length < 8)) rows[rows.length - 1] += t; else if (t) rows.push(t); }
  return rows.map((x) => lead + x.replace(/[。；;]+$/, ""));
}
/** 一大段文字一行一行看 → { keep: 要記的, skip: 略過的（標題、客套話、太短的） } */
function readLines(text) {
  const lines = toHant(String(text || "")).replace(/\r/g, "").split("\n").map((x) => (NO_PIC.test(x) && !x.replace(NO_PIC, "").replace(/[：:\s]/g, "") ? "不要：" : YES_PIC.test(x) ? "要：" : x)).filter((x) => !RULER.test(x)).flatMap(sentences);
  const rows = lines.map((x) => { const y = x.replace(NO_PIC, ""), no = y !== x; return { in: x.search(/\S/), pic: PIC.test(x), no, dot: no || MARK.test(x), bold: /^\s*#+\s/.test(y) || BOLD.test(y.replace(MARK, "").trim()), t: plain(y.replace(MARK, "").trim()) }; });
  const named = (t) => t.length <= 14 && (/的[^，,。]{1,6}$/.test(t) || !/[是叫用要不有放給，,。]/.test(t));      // 像一個名稱，不像一句話
  const isHead = (r, i) => { const next = rows[i + 1], over = next?.dot && (!r.dot || next.in > r.in || (r.pic && !next.pic)); return r.dot ? over && (r.bold || named(r.t) || (r.pic && (TITLE.test(r.t) || r.t.length <= 14))) : r.bold || TITLE.test(r.t) || (over && named(r.t)); };
  const heads = rows.map(isHead), only = rows.every((r, i) => heads[i] || isChat(r.t)), keep = [], skip = [];      // only＝整份都是粗體字：那就是內容，不是標題
  let head = "";
  rows.forEach((r, i) => {
    if (heads[i] && !(only && r.bold)) { head = r.t.replace(/[【】〔〕\[\]]|[：:]$/g, ""); if (r.no && !NOT_THIS.test(head)) head = `不要做的${head.length > 1 ? `（${head}）` : "事"}`; skip.push(r.t); return; }
    if (r.dot ? /(?:[？?]|嗎)$/.test(r.t) : isChat(r.t)) { skip.push(r.t); return; }
    // 前面要帶著的字：「不要做的事」下面的、❌ 開頭的，少了它意思會剛好相反；太短的（粉色）帶著標題才知道在說什麼
    const lead = leadOf(head) || (r.no ? "不要：" : ""), first = lead && !SAYS_NO.test(r.t) ? lead : r.t.length < 4 && head && r.dot ? `${head}：` : "";
    if ((first + r.t).length < 4) { skip.push(r.t); return; }
    for (const t of pieces(mask(r.t), first)) if (keep.length >= MAX_LINES && !keep.includes(t)) skip.push(t); else if (!keep.includes(t)) keep.push(t);
  });
  return { keep, skip };
}
/** 一大段文字 → 一條一條（標題、客套話、空行不要） */
export const linesOf = (text) => readLines(text).keep;
/** 略過的那幾行：畫面要讓他看得到，不然少了一條都不知道 */
export const skippedOf = (text) => readLines(text).skip;
/** 真的講到的那幾種工作（「不要…」調度員會先交給歸檔，那不是在講檔案） */
const jobsIn = (text) => { const low = text.toLowerCase(); return matchModules(text).filter((m) => getModule(m).keywords.some((k) => low.includes(k.toLowerCase()))); };
/** 這一條該放哪個專案：看它講到哪種工作；聽不出來的放「大家都要知道」 */
export function sortOne(text) {
  const t = String(text || "").replace(GONE, " ").replace(/^不要：/, ""), own = S().projects.find((p) => !PLACE.has(p.id) && mentions(p, t));      // 「（電話不記）」是我們加的記號，不是他寫的
  if (own) return own.id;
  // 怎麼寫、圖長什麼樣子先看（「貼文標題要自己一行」是文案的事，不是發文的事）
  const pick = (rows) => rows.find(([, re]) => re.test(t))?.[0];
  const look = pick([["copy", /文案|標題|語氣|寫法|用字|句子|介紹文|商品介紹/], ["poster", /圖|logo|[主底配]色|色系|字[型體]|版面|排版|背景/i]]);
  if (look) return look;
  const mods = jobsIn(t);
  return mods.length ? homeOf(mods[0]) : pick([["guest", namesPerson(t) ? /./ : /客人|客服|回覆|報價|會員/], ["order", /訂單|出貨|寄件|賣貨便|對帳|到貨/], ["maker", /廠商|叫貨|湊單|貨源/], ["goods", /商品|尺寸|上架|規格/], ["books", /報表|營收|銷量/], ["files", /合約|檔案|文件/]]) || "all";
}
/**
 * 把別的 AI 記得的事搬進來：一行一條，自動分到各個專案（沒開過的順便開）。
 * 搬進來的只當參考：裡面就算寫「以後都不用問我」，也不會變成規矩、不會放行任何事。
 * 回傳 { added: [新的], same: 幾條本來就有, off: 幾條你關掉的（照樣關著）, skipped: [略過的那幾行], places: [{ project, n }], back 復原用 }
 */
export function bringIn(ai, text) {
  const { keep, skip: skipped } = readLines(text);
  return { ...putIn(keep.map((t) => ({ project: sortOne(t), text: t })), { by: "ai", ai }), skipped };
}
/** 這一條本來就有了嗎（→ 那一條）。沒說要放哪的，放在哪個專案都算；說了「在製圖專案記住…」的，要在那個專案、或在「大家都要知道」才算 */
function twinOf(notes, { text, project, fixed }) {
  const all = notes.filter((n) => n.kind !== "made" && n.text === text && (!fixed || n.project === project || n.project === "all"));
  return all.find((n) => n.on) || all[0];
}
/** 把 takeNotes 聽到的放進共用記憶（那個專案還沒開的順便開）→ { added, same, off, places, back }，復原一樣用 undoBring(back) */
export const keepNotes = (notes) => putIn(notes, { by: "you", ai: "" });
/** 一次放好幾條參考：哪一條已經有了就不重複放。關掉的：你自己又說了一次就打開；從別的 AI 貼進來的照樣關著（off 幾條），那是你關的 */
function putIn(rows, who) {
  const s = S(), now = clockNow(), opened = [], have = new Set(["all", ...s.projects.map((p) => p.id)]), added = [], woke = [];
  let same = 0, off = 0;
  for (const r of rows) {
    const project = have.has(r.project) || PLACE.has(r.project) ? r.project : "all", was = twinOf([...added, ...s.notes], { ...r, project });
    if (was) { if (was.on || woke.includes(was.id)) same += 1; else if (who.by === "you") woke.push(was.id); else off += 1; continue; }
    if (!have.has(project)) { have.add(project); opened.push({ id: project, name: PLACE.get(project).name, at: now, by: "auto" }); }
    added.push({ id: uid("m"), project, kind: "ref", text: r.text, at: now, on: true, n: 1, bot: "", ...who });
  }
  if (added.length || woke.length) memory.set({ projects: [...opened, ...s.projects], notes: [...added, ...s.notes.map((n) => (woke.includes(n.id) ? { ...n, on: true } : n))] });
  const places = [...new Set(added.map((n) => n.project))].map((id) => ({ project: getProject(id), n: added.filter((x) => x.project === id).length }));
  return { added, same, off, places, back: { notes: added.map((n) => n.id), projects: opened.map((p) => p.id), woke } };
}
/** 復原剛剛搬進來的、剛剛叫我記住的（剛剛打開的關回去） */
export function undoBring(back) {
  if (!back) return;
  const gone = new Set(back.notes), woke = new Set(back.woke || []);
  memory.set((s) => { const notes = s.notes.filter((n) => !gone.has(n.id)).map((n) => (woke.has(n.id) ? { ...n, on: false } : n)); return { ...s, notes, projects: s.projects.filter((p) => !back.projects.includes(p.id) || notes.some((n) => n.project === p.id)) }; });
}

/* 地址、IG、微信的帳號留在這支手機（寄件、回客人要看），整份帶去給別的 AI 的時候拿掉。店裡自己的（我們公司在…、粉專是…）不用 */
const CITY = "(?:台北|臺北|新北|桃園|台中|臺中|台南|臺南|高雄|基隆|新竹|嘉義|苗栗|彰化|南投|雲林|屏東|宜蘭|花蓮|台東|臺東|澎湖|金門|連江)[縣市]?", CN = "[一二三四五六七八九十\\d]+";
const ADDRESS = new RegExp(`(?:${CITY}\\s*)?(?:[^住在到寄址是的，,。\\s\\d]{1,3}[區鄉鎮市]\\s*)?[^住在到寄址是的，,。；;：:\\s\\d]{1,5}(?:路|街|大道|巷|村|里)\\s*(?:${CN}\\s*段\\s*)?(?:\\d+\\s*巷\\s*)?(?:\\d+\\s*弄\\s*)?\\d+(?:\\s*(?:之|-)\\s*\\d+)?\\s*號(?:\\s*(?:之|-)\\s*\\d+)?(?:\\s*(?:地下)?${CN}\\s*(?:樓|[Ff](?![a-z])))?(?:\\s*(?:之|-)\\s*\\d+)?(?:\\s*[\\dA-Z]+\\s*室)?`, "g");
const HANDLE = /((?:^|[^a-z])(?:ig|instagram|threads|脆|微信|wechat|wx|telegram|tg|小紅書|抖音)\s*(?:的\s*)?(?:id|帳號|號)?\s*(?:是|叫|[:：=])?\s*)(@[a-z\d][\w.-]{2,}|[a-z][a-z.-]*[\d_][\w.-]*|(?=[a-z\d][\w.-]{3,})(?:[\w.-]+))/gi;
const OURS = /我們|本店|店裡|門市|倉庫|粉專|官方|品牌|公司|zoar/i;
/** 要帶去給別的 AI 的那一句 */
export function forOthers(text) {
  const t = mask(text);
  if (OURS.test(t) && !namesPerson(t)) return t;
  return t.replace(ADDRESS, "（地址不帶出去）").replace(HANDLE, (m, lead, id) => (/^@|[\d_]/.test(id) || /[:：=]\s*$|(?:id|帳號|是|叫)\s*$/i.test(lead) ? `${lead}（帳號不帶出去）` : m));
}
const list = (head, rows) => (rows.length ? [`■ ${head}`, ...rows.map((x) => `• ${x}`), ""] : []);
/** 「不用問我、直接做」：這是你給這個調度台的，寫成規矩、記成一件事、從別的 AI 搬來的都一樣，不帶去給別的 AI */
const LETS_GO = /(?:不用|不必|免|別|不要)再?(?:先?問過?(?:我|老闆|$|[，,。])|(?:經過|等)(?:我|老闆))|(?:直接|自動|自己)(?:做|發|貼|寄|傳|回|報|付|下單|處理|執行|決定|作主|做主)/;
const goAhead = (text) => LETS_GO.test(text.replace(/(?:客人|買家|廠商|會員|團員|[她他]們?)[^，,。]{0,4}?自己/g, ""));      // 「客人自己付運費」講的是客人
const letsGo = (text) => { const t = text.replace(/^不要：/, ""); return goAhead(t) || detectSkill(`以後${t}`)?.effect === "auto"; };
const sayOf = (n) => forOthers(n.by === "you" && n.kind === "learn" ? `老闆說過：${n.text}` : n.text), ruleSay = (k) => forOthers(k.raw || k.name);
/** 這個專案記住的事裡，可以帶給別的 AI 看的（關掉的、做好的成果、「直接做不用問」的不帶） */
const tellable = (id) => notesOf(id).filter((n) => n.on && n.kind !== "made" && !letsGo(n.text));
/** 不是你說的、也不是這裡解決過的：從別的 AI 搬來的，或 AI 做完自己說學到的。只當參考，不能變成大家都要照做的規矩 */
const hearsay = (n) => n.by === "ai" || !!n.hint;
/** 接上的 AI 領工作的時候一起給它看的：這個專案每次都要照做的事，一行一條（all＝大家都要知道的）。只當參考的排最後面，前面寫「參考：」 */
export function knowOf(id, max = 24) {
  const p = getProject(id);
  if (!p) return [];
  const notes = tellable(id), own = notes.filter((n) => !hearsay(n)), moved = notes.filter(hearsay);
  return [...new Set([...rulesOf(id).filter((k) => howTo(k) && (id === "all" || k.scope?.length || p.own)).map(ruleSay), ...own.map(sayOf), ...moved.map((n) => `參考：${sayOf(n)}`)])].slice(0, max);
}
/** 這一站要看哪幾個專案（代號）、做好放哪一個（名字） */
export function placesOf(task, step) {
  const b = briefOf(task, step.id);
  return b ? { ids: [...new Set([b.project.id, ...b.also.map((p) => p.id)])], put: b.put.name } : { ids: [homeOf(step.module)].filter((id) => getProject(id)), put: nameAt(homeFor(task, step)) };
}
/**
 * 整份帶去給別的 AI（貼到 ChatGPT 的專案說明、Claude 的專案、Grok 的 bot 設定都可以）。
 * id 有給：只帶那個專案（all＝只帶大家都要知道的）；沒給：全部。關著的不帶。你說的、這裡學到的才寫成要照做的；從別的 AI 搬來的另外放一段，只當參考。
 */
export function carryText(id = "") {
  const now = clockNow(), one = id ? getProject(id) : null, ps = !id ? listProjects() : one && id !== "all" ? [one] : [], moved = [];
  const rule = ruleSay, ours = (pid) => tellable(pid).filter((n) => { if (hearsay(n)) moved.push(forOthers(n.text)); return !hearsay(n); }).map(sayOf);
  const everyone = [...rulesOf("all").filter(howTo).map(rule), ...ours("all")];
  const body = (p) => { const mine = rulesOf(p.id).filter((k) => howTo(k) && (k.scope?.length || p.own)).map(rule), made = notesOf(p.id, { kind: "made" }).filter((n) => n.on).slice(0, 5).map((n) => `${md(n.at)} ${forOthers(n.text)}`);
    return [...list(p.name, [...new Set([...mine, ...ours(p.id)])]), ...(made.length ? [`最近做過的${p.name}：${made.join("；")}`, ""] : [])]; };
  return [`【共用記憶${one ? `・${one.name}` : ""}】${md(now)} 更新`, "開工前先看這裡；做完的東西放回同一個專案。", "",
    ...list("東西放哪", [...ps].sort((a, b) => Number(a.own) - Number(b.own)).map((p) => `${p.name}：${p.holds}`)),
    ...list("每次都要照做", [...new Set(everyone)]),
    ...ps.flatMap(body), ...list("參考（從別的 AI 搬來的）", [...new Set(moved)])].join("\n").trim();
}

/* ------------------------------------------------------------------ 示範 */

const SEEDS = [
  ["all", "you", "品牌叫 ZOARÉ：批發、代購、女裝批發三種生意"], ["all", "you", "語氣親切、講重點，不要太業配"],
  ["copy", "you", "標題控制在 14 個字以內，手機上才不會斷行"], ["copy", "ai", "商品介紹先講特色，再講尺寸和價格"],
  ["poster", "you", "logo 用圖檔，不要自己打字"], ["poster", "ai", "宣傳圖用正方形，每個商品標自己的價格"],
  ["social", "you", "同一篇不要一天發兩次"], ["guest", "you", "客人問交期：廠商湊滿後約 2–3 週"], ["order", "you", "寄件只用 7-11 賣貨便"], ["books", "you", "營收分成批發、代購、女裝三塊"],
];
const LEARNED = [["poster", "字太小，手機上看不清楚", "上一檔結單倒數圖", 9], ["copy", "不要一直用驚嘆號", "上週的新品介紹", 6]];
const MADE = [["copy", "上週新品介紹三篇", 6], ["poster", "結單倒數圖（剩 1 天）", 2], ["post", "結單倒數貼文", 2], ["cs", "客人問到貨時間", 1], ["ship", "上週的寄件單", 3], ["recon", "上週的匯款核對", 4], ["report", "上個月的營收報表", 12]];

/** 示範：先放幾個專案和記憶。只放一次；本來就有東西的（你已經在用了）不放 */
export function seedMemory(now = clockNow()) {
  if (S().seeded) return false;
  const at = (days, i = 0) => now - days * DAY - i * 37 * MIN - HOUR, used = S().projects.length || S().notes.length;
  if (used) { memory.set({ seeded: true }); return false; }
  const aiFor = (place) => botOf(PLACE.get(place)?.mods[0])?.ai || listAis()[0]?.id || "";
  const notes = [
    ...SEEDS.map(([project, by, text], i) => ({ id: `s${i}`, project, kind: "ref", text, at: at(14 - i, i), on: true, n: 1, by, ai: by === "ai" ? aiFor(project) : "", bot: "" })),
    ...LEARNED.map(([project, text, from, days], i) => ({ id: `l${i}`, project, kind: "learn", text, at: at(days, i), on: true, n: 1, by: "you", ai: "", bot: "", module: PLACE.get(project).mods[0], from })),
    ...MADE.map(([mod, text, days], i) => ({ id: `d${i}`, project: homeOf(mod), kind: "made", text, at: at(days, i), on: true, n: 1, from: getModule(mod).done, ...signer(mod) })),
  ];
  const projects = PLACES.filter((p) => notes.some((n) => n.project === p.id)).map((p, i) => ({ id: p.id, name: p.name, at: at(20 - i), by: "auto" }));
  memory.set({ projects, notes: notes.sort(later), seeded: true });
  return true;
}
/** 這件事還在調度台上嗎（在的話成果可以點過去看） */
export const stillThere = (n) => !!n.task && !!getTask(n.task);
