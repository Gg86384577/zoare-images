// ZOARÉ 調度台 — 調度員的腦袋（純函式，不存資料、不碰畫面）
// 1. 認得「以後都…」→ 存成技能      detectSkill
// 2. 一句話 → 派給哪些模組、照什麼順序  planTask
// 3. 輕重緩急                          triage
// 4. 自動排時間、算會不會來不及         schedule
// 示範版用關鍵字判斷；接上正式的 AI 之後換掉這個檔，畫面不用動。

import { hm, md, rel, dur } from "../core/format.js";
import { stagesOf, activeOf } from "./stages.js";

const MIN = 60000;
const HOUR = 3600000;
const DAY = 86400000;

/* ---------- 模組 ---------- */
// gate：做之前要老闆同意的動作。hard＝不能反悔的（付款、下單、群發、刪檔、外傳廠商原檔），任何技能都關不掉。
// out：會對外發送的，只排在白天（預設 09:00–22:00）。

export const MODULES = [
  { id: "cs", name: "客服", mono: "客", tone: 1, lane: "cs", minutes: 8, desc: "回客人訊息、處理問題", does: "回覆客人", done: "已回覆，對話記下來了",
    keywords: ["客服", "回覆", "回客人", "客人問", "客訴", "私訊", "回一下", "回訊息"] },
  { id: "quote", name: "報價", mono: "價", tone: 2, lane: "cs", minutes: 12, desc: "算報價、回詢價", does: "算好報價", done: "報價算好了",
    keywords: ["報價", "估價", "詢價", "多少錢", "報個價"], gate: { text: "把報價傳給客人", hard: false } },
  { id: "order", name: "訂單", mono: "單", tone: 3, lane: "ops", minutes: 6, desc: "查訂單、改訂單、更新狀態", does: "查訂單、更新狀態", done: "訂單狀態更新好了",
    keywords: ["訂單", "查單", "出到哪", "到哪了", "改單", "併單"] },
  { id: "recon", name: "對帳", mono: "帳", tone: 4, lane: "ops", minutes: 10, desc: "核對匯款、後五碼、退款", does: "核對匯款", done: "對完了，沒對上的列出來了",
    keywords: ["對帳", "匯款", "後五碼", "收款", "入帳", "退款", "付款了沒"] },
  { id: "vendor", name: "找廠商", mono: "廠", tone: 5, lane: "ops", minutes: 30, desc: "找貨源、問條件、比價", does: "找廠商、問條件", done: "整理出可以合作的廠商",
    keywords: ["廠商", "找貨", "貨源", "供應商", "找新的"] },
  { id: "pool", name: "拼單", mono: "拼", tone: 1, lane: "ops", minutes: 15, desc: "整理湊單、準備向廠商叫貨", does: "整理湊單、準備叫貨", done: "叫貨單準備好了",
    keywords: ["拼單", "湊單", "叫貨", "追加", "跟廠商訂"], gate: { text: "向廠商下單、付款", hard: true } },
  { id: "arrive", name: "到貨", mono: "到", tone: 2, lane: "ops", minutes: 20, desc: "點貨、驗貨、更新到貨", does: "點貨、更新到貨", done: "到貨點完，客人都通知了",
    keywords: ["到貨", "點貨", "驗貨", "入庫", "貨到了"] },
  { id: "ship", name: "寄件", mono: "寄", tone: 3, lane: "ops", minutes: 15, desc: "建立 7-11 賣貨便寄件單", does: "建立寄件單", done: "寄件單建好了", out: true,
    keywords: ["寄件", "出貨", "寄出", "賣貨便", "寄給", "物流單"] },
  { id: "catalog", name: "型錄", mono: "錄", tone: 4, lane: "content", minutes: 25, desc: "整理商品資料、上架下架", does: "整理商品資料", done: "商品資料整理好了",
    keywords: ["型錄", "上架", "下架", "商品資料", "新品整理", "整理新品"] },
  { id: "copy", name: "文案", mono: "文", tone: 5, lane: "content", minutes: 10, desc: "寫貼文、標題、商品介紹", does: "寫文案", done: "文案寫好了",
    keywords: ["文案", "寫一篇", "標題", "介紹文", "貼文內容"] },
  { id: "poster", name: "宣傳圖", mono: "圖", tone: 1, lane: "content", minutes: 20, desc: "做宣傳圖、倒數圖、圖卡", does: "做宣傳圖", done: "圖做好了",
    keywords: ["宣傳圖", "圖卡", "做圖", "海報", "倒數圖", "封面"] },
  { id: "post", name: "發文", mono: "發", tone: 2, lane: "content", minutes: 5, desc: "發到 FB、IG、Threads", does: "發到平台", done: "已發出", out: true,
    keywords: ["發文", "貼文", "發到", "po文", "PO", "FB", "IG", "Threads", "臉書", "社團"], gate: { text: "發文", hard: false } },
  { id: "patrol", name: "海巡", mono: "巡", tone: 3, lane: "content", minutes: 40, desc: "搜尋在找批發、代購的人", does: "搜尋找貨源的貼文", done: "找到的名單整理好了",
    keywords: ["海巡", "找客源", "潛在客人", "搜尋貼文", "主動找", "客源"] },
  { id: "blast", name: "群發", mono: "播", tone: 4, lane: "content", minutes: 5, desc: "LINE 群發給客人", does: "群發給客人", done: "已群發", out: true,
    keywords: ["群發", "推播", "廣播", "通知所有", "全部客人", "發給大家"], gate: { text: "群發給客人", hard: true } },
  { id: "member", name: "會員", mono: "會", tone: 5, lane: "cs", minutes: 6, desc: "會員等級、到期、運費券、購物金", does: "處理會員資料", done: "會員資料更新好了",
    keywords: ["會員", "VIP", "升級", "續約", "運費券", "購物金"] },
  { id: "report", name: "報表", mono: "表", tone: 1, lane: "data", minutes: 15, desc: "營收、銷售、匯率", does: "整理報表", done: "報表整理好了",
    keywords: ["報表", "營收", "業績", "統計", "匯率", "銷售", "賣了多少"] },
  { id: "archive", name: "歸檔", mono: "檔", tone: 2, lane: "data", minutes: 8, desc: "存檔、備份、整理檔案", does: "整理存檔", done: "存好了",
    keywords: ["歸檔", "存檔", "備份", "整理檔案", "刪除", "刪掉", "記下來"] },
  { id: "stock", name: "股票", mono: "股", tone: 3, lane: "data", minutes: 10, desc: "看盤、整理重點", does: "看盤、整理重點", done: "重點整理好了",
    keywords: ["股票", "台積電", "大盤", "股價", "持股", "ETF"] },
  { id: "gig", name: "接案", mono: "案", tone: 4, lane: "data", minutes: 30, desc: "整理案子、準備提案", does: "整理案子、準備提案", done: "提案準備好了",
    keywords: ["接案", "案子", "提案", "外包", "客戶需求"] },
];
export const LANES = { cs: "客人", ops: "貨與單", content: "內容", data: "數字與檔案" };
const BY_ID = new Map(MODULES.map((m) => [m.id, m]));
export const getModule = (id) => BY_ID.get(id);

/** 這句話提到哪些模組（照出現的先後） */
export function matchModules(text) {
  const t = String(text || "");
  const low = t.toLowerCase();
  const hits = [];
  for (const m of MODULES) {
    let pos = -1;
    for (const k of m.keywords) {
      const i = low.indexOf(k.toLowerCase());
      if (i >= 0 && (pos < 0 || i < pos)) pos = i;
    }
    if (pos >= 0) hits.push({ id: m.id, pos });
  }
  return hits.sort((a, b) => a.pos - b.pos).map((h) => h.id);
}

/* ---------- 時間：從一句話裡讀出時間 ---------- */

const CN_NUM = { 零: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
function cnToInt(s) {
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  if (s === "十") return 10;
  if (s.length === 2 && s[0] === "十") return 10 + (CN_NUM[s[1]] ?? 0);
  if (s.length === 2 && s[1] === "十") return (CN_NUM[s[0]] ?? 0) * 10;
  if (s.length === 3 && s[1] === "十") return (CN_NUM[s[0]] ?? 0) * 10 + (CN_NUM[s[2]] ?? 0);
  return CN_NUM[s] ?? NaN;
}
const NUM = "(\\d{1,2}|[一二兩三四五六七八九十]{1,3})";

const PART = "凌晨|清晨|早上|上午|中午|下午|傍晚|晚上|今晚|明早|明晚|半夜|每晚";       // 一天裡的哪一段
// 前面不能還有數字（「100點」不是時間）；後面接「數、購物金、積分」的是點數，不是幾點
const DOT_CLOCK = new RegExp(`(${PART})?\\s*(?<![\\d百千萬])${NUM}\\s*點(?!\\s*(?:數|購物金|積分|紅利))(半|整|鐘|${NUM}分?)?`, "g");
const COLON_CLOCK = new RegExp(`(${PART})?\\s*(?<![\\d:：])(\\d{1,2})[:：](\\d{2})(?!\\d)`);
// 「快一點、短一點、便宜一點」的「一點」是「一些」，不是一點鐘：前面是這些字、又沒說早上下午、後面也不像在講時間，就不當時間
const A_BIT_AFTER = /(?:[快慢早晚多少短長大小宜貴好高低亮暗近遠輕重鬆緊等再楚細真心意有差加減省深淺濃淡粗寬窄厚薄甜鮮軟硬新舊冷熱強弱滿靜柔順切雅緻密齊麗美帥酷趣潑愛氣情爽圓直平仔貌謙穩準訂買賣叫補備留印]|(?<!訂|帳|清|名|菜|買|賬)單|正式|具體|口語|白話|專業|生動|活潑|可愛|客氣|熱情|低調|顯眼|明顯|明確|有趣|自然|積極|簡潔|乾淨|整齊|溫和|柔和|溫暖)$/;
const POINTS_AFTER = /(?:有|這|那|幾|以下|下列|下面|分成?)$/;      // 「有兩點要改」「以下三點」是兩件事、三件事
// 「一點都不急」「一點也不重要」是「完全不」；「一點一點列出來」是慢慢來：都不是一點鐘
const NOT_AT_ALL = /^\s*(?:都|也)\s*(?:不|沒|別)/;
// 人的稱呼（小安、阿美、王小姐）：「小時、小心、小圖」這些不是人
const PERSON = /(?:小(?![時心圖字孩朋幫編卡物包額計結數量號的於型張聲費組吃店事看小點件本技])|阿(?![拉里根爾富聯斯]))[\u4e00-\u9fff]|[\u4e00-\u9fff](?:小姐|先生|太太)/;
/** 這句話有沒有講到某一個人（小安、阿美、王小姐） */
export const namesPerson = (text) => PERSON.test(String(text || ""));
// 「送小安 5 點」「加 10 點給阿美」是點數：送、加、扣、補、給 後面接人（或直接接數字），又沒說上午下午、幾點前
const GIVE_POINTS = new RegExp(`(?:送|加|扣|補|贈|給)給?\\s*(?:(?:${PERSON.source})[\\u4e00-\\u9fff]?|客人|顧客|會員|買家|她|他|大家|每個?人)?(?:每個?人|每位|一人|各)?\\s*$`);
// 「給小安 3 點出貨」後面接著要做的事：是時間
const DO_NEXT = /^\s*(?:出貨|寄|送|回|報價|發|提醒|通知|打給|聯絡|取貨|來|去|開|到)/;
const TIME_NEXT = new RegExp(`^\\s*(?:半|整|鐘|幾分|以前|之前|前|左右|準時|到\\s*(?:${PART}|${NUM}\\s*點|\\d{1,2}[:：]))`);

/** 這個「幾點」其實不是在講時間（一點＝一些、兩點＝兩件事） */
function notAClock(t, m) {
  if (!m[1] && m[2] === "一" && /^一點一點/.test(t.slice(m.index).trimStart())) return true;      // 「一點一點列出來」不是一點零一分
  if (m[1] || /^[半整鐘]$|分$/.test(m[3] || "")) return false;     // 有說早上下午、或後面有「半、整、幾分」：是時間
  const before = t.slice(0, m.index).trimEnd();
  const after = t.slice(m.index + m[0].length);
  const num = m[2];
  if (TIME_NEXT.test(after)) return false;
  if (GIVE_POINTS.test(before) && !DO_NEXT.test(after)) return true;       // 「送小安 5 點」「給阿美三點」是點數
  if (num === "一" && NOT_AT_ALL.test(after)) return true;          // 「一點都不急」
  if (/^[兩二三23]$/.test(num)) return POINTS_AFTER.test(before);
  if (num !== "一") return false;
  if (/最[晚早快慢]$/.test(before)) return false;               // 「最晚一點」是在講期限
  if (!A_BIT_AFTER.test(before)) return false;
  return !/^\s*開始/.test(after) || /[快慢早晚]$/.test(before);   // 「晚一點開始」還是「晚一些」；「訂單一點開始出」才是一點鐘
}

/** 上午下午換成 24 小時制。晚上／半夜的十二點是那天的 24:00，回傳 next＝要算到隔天 0 點 */
function fixHour(part, h, bare) {
  if (/下午|傍晚|晚上|今晚|明晚|每晚/.test(part) && h < 12) h += 12;
  if (/中午/.test(part) && h < 11) h += 12;
  if (bare && !part && h >= 1 && h <= 6) h += 12;            // 沒說上午下午的「三點」當下午
  if (h === 24 || (h === 12 && /晚上|今晚|明晚|每晚|半夜|凌晨/.test(part))) return { h: 0, next: true };
  return { h };
}

/**
 * 讀出「幾點」：早上九點、晚上8點半、20:10 → { h, m }
 *   vague＝只說了早上／下午，沒說幾點｜next＝晚上十二點（要算到隔天 0 點）
 * 有給 now：「今天八點前」而早上八點已經過了，就當成晚上八點。
 */
export function parseClock(text, now) {
  const t = String(text || "");
  let m = t.match(COLON_CLOCK);
  if (m && +m[2] <= 24 && +m[3] < 60 && !(+m[2] === 24 && +m[3] > 0)) return { ...fixHour(m[1] || "", +m[2], false), m: +m[3] };
  for (m of t.matchAll(DOT_CLOCK)) {
    const raw = cnToInt(m[2]);
    if (!(raw >= 0 && raw <= 24) || notAClock(t, m)) continue;
    const part = m[1] || "";
    const c = fixHour(part, raw, true);
    c.m = m[3] === "半" ? 30 : m[4] ? cnToInt(m[4]) || 0 : 0;
    // 沒說上午下午的七到十一點：今天的已經過了，就是在講晚上
    if (!part && !c.next && c.h >= 7 && c.h <= 11 && now != null && /今天|今日/.test(t) && atTime(now, c.h, c.m) < now) c.h += 12;
    return c;
  }
  if (/早上|上午|明早/.test(t)) return { h: 9, m: 0, vague: true };
  if (/中午/.test(t)) return { h: 12, m: 0, vague: true };
  if (/下午/.test(t)) return { h: 15, m: 0, vague: true };
  if (/晚上|今晚|明晚|每晚/.test(t)) return { h: 20, m: 0, vague: true };
  return null;
}

const WEEK = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 };
const WEEK_NAME = ["日", "一", "二", "三", "四", "五", "六"];
const atTime = (t, h, m = 0) => { const d = new Date(t); d.setHours(h, m, 0, 0); return d.getTime(); };
/** 某一天的幾點幾分（晚上十二點算到隔天 0 點） */
const clockAt = (day, c) => atTime(c.next ? atTime(day, 12) + DAY : day, c.h, c.m);

/** 讀出「哪一天」：今天、明天、後天、週五、月底 → 那天 0 點的時間；沒說就是 null */
function parseDay(text, now) {
  const t = String(text || "");
  const day0 = atTime(now, 0);
  if (/今天|今日|今晚|等一下|等下/.test(t)) return day0;
  if (/明天|明早|明晚|明日/.test(t)) return day0 + DAY;
  if (/大後天/.test(t)) return day0 + 3 * DAY;                 // 要比「後天」先看，不然會被當成後天
  if (/後天/.test(t)) return day0 + 2 * DAY;
  let m = t.match(/(?<!上個?)(下個?)?(?:週|周|星期|禮拜)([日天一二三四五六])/);      // 「上週五的訂單」是過去的事，不是哪一天要做
  if (m) {
    const want = WEEK[m[2]], cur = new Date(now).getDay();
    // 「下週三」＝下一個星期（週一到週日算一週）的週三；只說「週三」＝最近的那個週三
    const add = m[1] ? 7 - ((cur + 6) % 7) + ((want + 6) % 7) : (want - cur + 7) % 7;
    return day0 + add * DAY;
  }
  if (/這週|本週|這周|本周|這禮拜/.test(t)) return day0 + ((7 - new Date(now).getDay()) % 7) * DAY;
  if (/月底/.test(t)) { const d = new Date(now); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getTime(); }
  m = t.match(/(\d{1,2})\/(\d{1,2})/);
  if (m) { const d = new Date(now); let x = new Date(d.getFullYear(), +m[1] - 1, +m[2]).getTime(); if (x < day0 - DAY) x = new Date(d.getFullYear() + 1, +m[1] - 1, +m[2]).getTime(); return x; }
  return null;
}

/* 「半小時後、30 分鐘後、兩小時後、三天後」＝從現在算起多久；「兩小時內」＝多久以內要好 */
const SPAN = `(半|\\d+|[一二兩三四五六七八九十]+)\\s*個?(半)?\\s*(分鐘|小時|鐘頭|天)`;
const AFTER = new RegExp(`${SPAN}\\s*(?:之|以)?後`);
const WITHIN = new RegExp(`${SPAN}\\s*(?:之|以)?內`);
// 「過兩小時再發」「再過 30 分鐘」也是多久以後（「超過、經過兩小時」不是）
const PASS = new RegExp(`(?<![超經通不已錯路度])過\\s*${SPAN}`);
// 沒說多久，就當半小時左右。「等等」只有放在半句開頭、或後面接「再、幫我…」才是等一下（「吊飾、貼紙等等」是「之類的」）
const SOON = /(?<!最)晚一點|(?<!最)晚點(?!名)|等一下|等下|待會|等會|過一下|過一會|過幾分鐘|晚些(?!時)|(?<!最)晚一些|稍後|稍晚|(?:^|[，,。；;！!\s])等等(?!等)|等等(?=\s*(?:再|才|幫|請|麻煩|就))/;
function spanMs(text, re) {
  const m = String(text || "").match(re);
  if (!m) return null;
  const n = (m[1] === "半" ? 0.5 : cnToInt(m[1])) + (m[2] ? 0.5 : 0);
  return n > 0 ? Math.round(n * (m[3] === "分鐘" ? MIN : m[3] === "天" ? DAY : HOUR)) : null;
}
/** 這句話說「多久以後再做」：回傳從現在算起的毫秒；沒說就是 null */
export function parseAfter(text) {
  const t = String(text || "");
  return spanMs(t, AFTER) ?? spanMs(t, PASS) ?? (SOON.test(t) ? 30 * MIN : null);
}

/* 一天裡的每一段是幾點到幾點（從 0 點算起的分鐘）。「以後晚上不要發文」要避開的就是這一段 */
const DAY_PARTS = [
  ["半夜", /半夜|凌晨/, 0, 360], ["早上", /早上|上午|清晨|明早/, 360, 720], ["中午", /中午/, 660, 780],
  ["下午", /下午/, 720, 1080], ["傍晚", /傍晚/, 1020, 1140], ["晚上", /晚上|今晚|每晚|明晚/, 1080, 1440],
];
const partOf = (word) => DAY_PARTS.find(([, re]) => re.test(word || ""));
const minOfDay = (t) => (t - atTime(t, 0)) / MIN;
/** 今天 14:30、明天 09:00、12/25 09:00 */
const dayHm = (t, now) => { const d = Math.round((atTime(t, 0) - atTime(now, 0)) / DAY); return `${d === 0 ? "今天" : d === 1 ? "明天" : d === 2 ? "後天" : md(t)} ${hm(t)}`; };
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/* 「明天的貼文」「早上的訂單」「明天要出的貨」是在講哪一個東西，不是什麼時候做；「這週、月底」是一段時間，不是哪一天開始 */
const THING_OF_DAY = new RegExp(`(?:今天|今日|明天|明日|大後天|後天|${PART}|(?:下個?)?(?:週|周|星期|禮拜)[日天一二三四五六])+(?:要[^，,。的]{0,3})?的`, "g");
const PERIOD = /(?:這週|本週|這周|本周|這禮拜)(?![日天一二三四五六])|月底/g;
// 「通知所有客人明天休息」「跟小安說三天後到貨」：說、告訴、通知後面的是要講的內容，裡面的時間不是什麼時候做
const SAID = /(說|講|告訴|通知|公告|回覆|問)[^，,。；;！!\n]*/g;
/** 只留下在講「什麼時候做」的部分 */
const whenPart = (text) => String(text || "").replace(SAID, "$1").replace(THING_OF_DAY, "").replace(PERIOD, "");

/**
 * 只說了哪一天、或早上下午（沒說幾點）：從什麼時候可以開始做。
 *   明天 → 明天可以對外發送的第一個小時｜明天下午 → 明天 15:00｜晚上（今天還沒到）→ 今天 20:00
 *   今天那一段已經過了（下午兩點說「早上」）就是明天；說的時間已經到了就回 null（現在就可以做）
 */
function dayStart(text, now, win) {
  const t = whenPart(text);
  const today = atTime(now, 0);
  const day = parseDay(t, now);
  const c = parseClock(t, now);
  if (c && !c.vague) return null;
  if (!c && (day == null || day <= today)) return null;
  let at = c ? atTime(day ?? today, c.h, c.m) : atTime(day, win[0]);
  if (c && day == null && at <= now && minOfDay(now) >= (partOf(t)?.[3] ?? 1440)) at += DAY;
  return at > now ? at : null;
}

/** 固定會重複的事：每天 9 點、每週二五中午、每月 1 號 → { kind, days?, at, text } */
export function parseRecur(text) {
  const t = String(text || "");
  const c = parseClock(t);
  const at = c ? `${String(c.h).padStart(2, "0")}:${String(c.m).padStart(2, "0")}` : "09:00";
  if (/每天|每日|天天|每晚|每個?早上/.test(t)) return { kind: "daily", at, text: `每天 ${at}` };
  let m = t.match(/每(?:個)?(?:週|周|星期|禮拜)([日天一二三四五六、,，和跟]+)/);
  if (m) {
    const days = [...new Set([...m[1]].map((ch) => WEEK[ch]).filter((d) => d != null))].sort();
    if (days.length) return { kind: "weekly", days, at, text: `每週${days.map((d) => WEEK_NAME[d]).join("、")} ${at}` };
  }
  if (/每(?:個)?(?:週|周|星期|禮拜)/.test(t)) return { kind: "weekly", days: [1], at, text: `每週一 ${at}` };
  m = t.match(/每(?:個)?月(\d{1,2})[號日]/);
  if (m) return { kind: "monthly", day: +m[1], at, text: `每月 ${+m[1]} 號 ${at}` };
  if (/每(?:個)?月/.test(t)) return { kind: "monthly", day: 1, at, text: `每月 1 號 ${at}` };
  return null;
}

const RECUR_WORDS = new RegExp(`每天|每日|天天|每晚|每個?早上|每(?:個)?(?:週|周|星期|禮拜)[日天一二三四五六、,，和跟]*|每(?:個)?月(?:\\d{1,2}[號日])?|(?:${PART})?\\s*(?:\\d{1,2}[:：]\\d{2}|${NUM}\\s*點(?:半|整|鐘|${NUM}分?)?)|${PART}`, "g");
/** 固定排程那句話拿掉「每天早上九點十五分」，剩下要做的事：比對是不是同一件用的（九點十五分、9:15 是同一個時間） */
export const recurJob = (text) => String(text || "").replace(RECUR_WORDS, "").replace(/以後|往後|幫我|麻煩|請/g, "").replace(/[\s\p{P}\p{S}]/gu, "");

/** 固定排程的下一次是什麼時候 */
export function nextRun(rule, now) {
  const [h, m] = String(rule.at || "09:00").split(":").map(Number);
  for (let i = 0; i < 62; i++) {
    const t = atTime(now + i * DAY, h, m);
    if (t <= now) continue;
    const d = new Date(t);
    if (rule.kind === "daily") return t;
    if (rule.kind === "weekly" && (rule.days || [1]).includes(d.getDay())) return t;
    if (rule.kind === "monthly" && d.getDate() === (rule.day || 1)) return t;
  }
  return now + DAY;
}

/* ---------- 3. 輕重緩急 ---------- */

const URGENT = /馬上|立刻|立即|現在就|趕快|盡快|儘快|ASAP|很急|急件|緊急|來不及|等不及|在催|催了|快一點|快點|趕一下/i;
// 「不用馬上」「不急」「不重要」是在說可以慢慢來：先拿掉，才不會被當成很急、很重要
const NOT_HOT = /(?:不用|不必|不需要|不是很|不是|並不|並非|不太|不算|沒那麼|沒有很|沒有|(?<!要)不要|不|非)\s*(?:這麼|那麼|太|很|什麼)?(?:緊急|急件|趕快|著急|急著|急|趕|馬上|立刻|立即|現在就|盡快|儘快|快一點|快點|重要)/g;

/* 期限：時間後面直接接「前、以前、之前」，或「幾小時／幾天內」，或明講「截止、期限、最晚」。
   單獨一個「前」「內」不算（貼文內容、之前拍的、內搭褲都不是期限）。triage 和 planTask 都用這一個。 */
const T_WORD = `${NUM}\\s*點(?:半|整|鐘|\\s*${NUM}\\s*分?)?|\\d{1,2}[:：]\\d{2}|今天|今日|明天|明日|後天|${PART}|下班|(?:週|周|星期|禮拜)[日天一二三四五六末]|這週|本週|這周|本周|這禮拜|下週|下周|月底|月初|年底|\\d{1,2}\\s*[號日]|\\d{1,2}\\/\\d{1,2}`;
const DEADLINE = new RegExp(`(?:${T_WORD})\\s*(?:之|以)?前(?!面|往|進|後|幾|置|台|端|景)`
  + `|(?:\\d+|[一二兩三四五六七八九十半幾]+)\\s*(?:分鐘|個?小時|個?鐘頭|天|日|週|周|個?禮拜|個?星期|個月)\\s*(?:之|以)?內`
  + `|(?:今天|今日|明天|後天|本週|這週|本周|這周|這禮拜|本月|這個月)\\s*(?:之|以)?內(?!搭|容|衣|褲|部|頁|文|建|裡|層|餡)`
  + `|截止|期限|最晚|最遲|最慢`);
/** 這句話有沒有講期限（「…前要好」「三天內」），不是指定幾點開始做 */
export const hasDeadline = (text) => DEADLINE.test(String(text || ""));

/* 一句話裡可以同時有「幾點做」和「期限」（明天下午三點發文，最晚週五結單）。
   是期限的只有這幾種時間：後面直接接「前、以前、之前」的、「幾天內」、前面是「最晚、期限」的、後面是「截止、結單」的。
   把它們拿掉，剩下的時間才是在講什麼時候做。 */
const T_CHAIN = `(?:(?:${T_WORD})\\s*的?\\s*)+`;
const DEADLINE_SPAN = new RegExp(`(?:最晚|最遲|最慢|期限(?:是|到|為)?)\\s*${T_CHAIN}(?:(?:之|以)?前)?`
  + `|${T_CHAIN}(?:之|以)?前(?!面|往|進|後|幾|置|台|端|景)`
  + `|${T_CHAIN}(?:就|要)?(?:截止|到期|結單|收單|關團)`
  + `|(?:\\d+|[一二兩三四五六七八九十半幾]+)\\s*(?:分鐘|個?小時|個?鐘頭|天|日|週|周|個?禮拜|個?星期|個月)\\s*(?:之|以)?內`
  + `|(?:今天|今日|明天|後天|本週|這週|本周|這周|這禮拜|本月|這個月)\\s*(?:之|以)?內(?!搭|容|衣|褲|部|頁|文|建|裡|層|餡)`, "g");
// 「今天下午拍的照片」「明天到的貨」：時間是在講那個東西，不是什麼時候做
const THING_MADE = new RegExp(`${T_CHAIN}(?:[拍做寫收到進來訂下買發出寄賣上開](?:好|完|過|來|到|單|架|貨)?)的`, "g");
const T_ANY = new RegExp(`${T_WORD}|大後天|下個?(?:週|周|星期|禮拜)[日天一二三四五六]|${SPAN}\\s*(?:之|以)?後|${SOON.source}`, "g");
const REQUEST_HERE = /幫我|幫忙|請|麻煩|把|順便|記得|給我/;
// 半句拿掉時間之後，開頭是這些字的，還是在講「這件事什麼時候做」（明天再發、下午三點發、晚上處理）
const DO_IT = "再|才|就|先|開始|可以|發|貼|寄|傳|回覆|回|做|寫|處理|弄|出貨|排|上架|群發|通知|對帳|查|整理|更新|提醒|公告|po";
const ACTION_LEAD = new RegExp(`^(?:去|要)?(?:${DO_IT})`, "i");
// 這半句自己有一件事在發生（週五結單、小安會來拿貨、明天開賣、客人下午匯款）：是在描述，不是叫調度員那時才做
const HAPPENS = /結單|收單|開賣|開團|關團|截止|完售|到(?!\s*(?:FB|IG|LINE|Threads|臉書|社團|群|脆))|來|去|會|要|有|是|休息|生日|出國|匯|付|拿|取|收|放假|連假|跨年|過年|聖誕|活動|開會|搬家|出門|忙|沒空|拍|在|結束|開始|直播|生效|漲價|調漲|停|打烊|營業|上班|下班|聚餐|盤點|過期|缺貨|補貨|漲|交貨/;
const OUTGO = /發(?!現|票|生)|貼(?!紙)|寄|po/i;
// 真的把東西送出去的半句：同一句講了兩個時間（今天先寫好，明天早上九點發到 IG），送出去的站看這一個
const SENDING = /發(?!現|票|生)|貼(?!紙)|群發|寄|(?<!宣)傳|回覆|上架|通知|公告|po/i;
/**
 * 只留下在講「這件事什麼時候做」的字。拿掉：要跟客人講的內容、期限、
 * 在描述別的事的半句（「週五結單，幫我做倒數圖」「下午小安會來拿貨，幫我建寄件單」的前半句）。
 */
function startSource(text) {
  const clean = (x) => x.replace(DEADLINE_SPAN, "").replace(THING_MADE, "");
  const said = String(text || "").replace(SAID, "$1");
  const bits = said.split(/([，,；;。！!\n])/);
  if (bits.length < 3) return clean(said);
  const timed = (b) => !!clean(b).match(T_ANY);
  const about = (b) => {                                   // 有自己的主詞和事情，又沒有叫調度員做什麼：是在描述
    if (REQUEST_HERE.test(b) || !timed(b)) return false;
    const left = clean(b).replace(T_ANY, "").replace(/[的\s]/g, "");
    if (OUTGO.test(left) && !HAS_CUSTOMER.test(left) && !/廠商|供應商/.test(left)) return false;      // 「明天新品要發到 IG，先寫文案」：還是在說什麼時候發
    return left.length >= 2 && !ACTION_LEAD.test(left) && HAPPENS.test(left);
  };
  const keep = bits.map((b, i) => (i % 2 || !about(b) ? b : ""));
  // 剩下的半句裡有兩個以上講了時間：要送出去的那一句說了算；它只說幾點、沒說哪一天，就沿用前面交代的那一天（明天中午前寫好，下午三點發）
  const when = keep.filter((b, i) => !(i % 2) && timed(b));
  const send = when.filter((b) => SENDING.test(b.replace(T_ANY, ""))).pop();
  if (!send) return keep.map(clean).join("");
  const earlier = keep.slice(0, keep.indexOf(send)).filter((b, i) => !(i % 2) && DAY_WORD.test(b) && SENDING_OR_DOING.test(b));
  const day = !DAY_WORD.test(send) && earlier.length ? earlier[earlier.length - 1].match(DAY_WORD)[0] : "";
  return when.length > 1 || day ? day + clean(send) : keep.map(clean).join("");
}
const DAY_WORD = /今天|今日|今晚|大後天|明天|明日|明早|明晚|後天|(?:下個?)?(?:週|周|星期|禮拜)[日天一二三四五六]/;
const SENDING_OR_DOING = new RegExp(`做|寫|弄|整理|準備|處理|${SENDING.source}`, "i");
const IMPORTANT = /付款|匯款|對帳|退款|金額|訂單|出貨|寄件|叫貨|下單|廠商|客訴|生氣|抱怨|投訴|客人在等|在催|催了|道歉|審核|合約|報稅|重要|一定要|務必|不能錯|到期|賠/;
const MONEY = /付款|匯款|對帳|退款|金額|叫貨|下單|賠/;
const CUSTOMER = /客訴|生氣|抱怨|投訴|客人在等|在催|催了/;

/**
 * 這件事多急、多重要。
 * 回傳 { level: "P1".."P4", urgent, important, reason, due }
 *   P1 急又重要（馬上做）｜P2 重要不急（排時間做）｜P3 急但不重要（交給模組快做）｜P4 不急不重要（有空再做）
 */
export function triage(text, { now = Date.now() } = {}) {
  const t = String(text || "");
  const day = parseDay(t, now);
  const clock = parseClock(t, now);
  const isDeadline = hasDeadline(t);
  let due = null;
  if (day != null) {
    due = clock ? clockAt(day, clock) : atTime(day, day === atTime(now, 0) ? 22 : 18);
    if (due < now) due = now + 2 * HOUR;
  } else if (clock && !clock.vague) {
    due = clockAt(now, clock);
    if (due < now) due += DAY;
  } else {
    // 「兩小時內」是期限；「半小時後、晚一點」是那時才開始，再留一小時做
    const within = spanMs(t, WITHIN), after = isDeadline ? null : parseAfter(startSource(t));
    if (within != null) due = now + within;
    else if (after != null) due = now + after + HOUR;
    else if (clock?.vague) {                                // 只說「下午、晚上」：今天那一段（已經過了就是明天）
      const s = dayStart(isDeadline ? t : startSource(t), now, [9, 22]);
      if (s) due = isDeadline ? s : s + HOUR;
    }
  }
  // 句子裡另外有講幾點做、多久以後做的（明天九點把週五截止的預購發出去）：一天內的是「時間」，不是「期限」
  const src = isDeadline ? startSource(t) : "";
  const startClock = src ? parseClock(src, now) : null;
  const asDeadline = isDeadline && !((startClock && !startClock.vague) || (src && parseAfter(src) != null));
  const calm = t.replace(NOT_HOT, "");                      // 拿掉「不用馬上」「不重要」之後再看急不急、重不重要
  const hot = URGENT.test(calm);
  if (hot && (due == null || due - now > 2 * HOUR)) due = now + HOUR;
  const urgent = hot || (due != null && due - now <= DAY);
  const important = IMPORTANT.test(calm);
  const level = urgent && important ? "P1" : important ? "P2" : urgent ? "P3" : "P4";
  if (due == null) due = now + { P1: 2 * HOUR, P2: DAY, P3: 6 * HOUR, P4: 3 * DAY }[level];
  const why = [];
  if (hot) why.push("你說要快");
  else if (urgent) why.push(asDeadline ? "期限在一天內" : "時間在一天內");
  if (MONEY.test(t)) why.push("跟錢有關");
  else if (CUSTOMER.test(t)) why.push("客人在等");
  else if (important) why.push("影響訂單或出貨");
  const tail = { P1: "急又重要，排最前面", P2: "重要但不趕，排好時間做", P3: "急但影響不大，交給模組快做", P4: "不急，有空檔再做" }[level];
  return { level, urgent, important, reason: (why.length ? why.join("、") + " → " : "") + tail, due };
}

/* ---------- 1. 認得「以後都…」 ---------- */

const RULE_WORD = "以後|往後|今後|從現在起|從今天起|從現在開始|從今天開始|今天起|今天開始|現在開始|現在起|即日起|之後|下次|每次|只要|凡是";
// 「記住、記得」自己不算（「記住，下午三點要回覆小安」是提醒，不是規則）；要有「以後、一律、每次…」才是
const STRONG = /以後|往後|今後|從現在起|從今天起|從現在開始|從今天開始|一律|凡是/;
// 「不要再、別再、不用再」比較弱：可能是規則（不要再半夜通知我），也可能只是催一句（不要再拖了，把訂單出貨）
const WEAK = /不要再|別再|不用再/;
const WEAK_ME = /(?:不要再|別再|不用再)[^，,。；;]{0,6}(?:我|問|通知|提醒|吵|打擾)/;      // 是在講調度員跟你之間的事
// 「不要再問了，幫我發到 IG」：後面接著一件事，前面那句只是催一聲，不會變成「以後都不用問」。
// 有講半夜、晚上這種固定時段的（不要再半夜通知我了）還是規則
const EXCLAIM = /^[^，,]*(?:不要再|別再|不用再)[^，,]*了[啦喔哦啊]?$/;
const justExclaims = (c) => EXCLAIM.test(c) && !STANDING.test(c) && !PART_RE.test(c);
const exclaims = (t) => { const [first, ...more] = t.split(/[，,]/); return justExclaims(first.trim()) && more.some((x) => isJobClause(x)); };
// 「這次只要發到 IG 就好」的「只要…就好」不是規則；「對帳之後把沒對上的都列給我」的「之後」在句子中間，也不是
const IF_THEN = /只要.*就(?!好|行|可以|夠)/;
const PAIRS = [/每次.*(都|要|先|就)/, IF_THEN, /(?:^|[，,、；;。\s])之後.*都/, /下次.*(都|要|記得|直接|先)/, /固定.*(都|在|用)/,
  /(?:今天|今日|現在|即日)(?:起|開始).*(?:都|一律|每次)/];
// 只講這一次的話（這次、今天、這張…）不存成技能，除非同一句真的有說「以後、一律、每次…」。
// 「馬上、立刻、現在」是在催：也不存，除非是「只要…就…」這種條件句（只要客人付款了就馬上出貨）
const OCCASION = /這次|這一次|這張|這筆|今天|等一下|剛剛/;
const HURRY = /現在|馬上|立刻/;
const STANDING = /以後|往後|今後|一律|每次|從?現在起|從?今天起|從?現在開始|從?今天開始|凡是|永遠|固定/;
/* 別人說的話、要跟客人講的內容，裡面的「以後、不要再」不是你對調度員下的規則：
   「小安說不要再寄了」「跟小安說以後都用賣貨便」「通知所有客人以後都改賣貨便」「幫我回覆小安：以後下單要先匯款」 */
const WHO = `(?:(?:所有|全部|每[個位])的?)?(?:客人|顧客|買家|會員|廠商|供應商|對方|大家|她|他|${PERSON.source})們?`;
const QUOTED = new RegExp(`(?:${WHO}(?:剛剛|剛|又|也|有|跟我|回我)?(?:說|講|表示|留言)|(?:跟|和|向|回覆|回)\\s*${WHO}\\s*(?:說|講|[:：])|(?:通知|告訴|轉告)\\s*${WHO})[，,:：\\s]*[^，,。；;！!\\n]*`, "g");
const RULE_LEAD = new RegExp(`${RULE_WORD}|一律|固定`);
// 「不用先問我」「不用等我確認」「不要給我看」「不用給我過目」是「直接做」，要比「先問我」先看，不然會存成相反的意思
const NO_ASK = /(?:不用|不要|不必|不需要|(?<![避以難])免|(?<![特分個區])別)(?:再|先)?(?:問我|問|等我|給我看|讓我看|給我過目|讓我過目|給我確認|讓我確認|跟我確認|給我檢查|讓我檢查|給我批准|經過我|我同意|我確認|我過目|我看過)/;
const ASK = /先(給我看|問我|讓我看|跟我確認|經過我|等我)|要(問我|我同意|我確認|先問|經過我)|給我(看過|確認|過目)|等我(同意|確認|看過)/;
// 「直接傳給客人」是直接做；「直接問我、直接給我看、直接傳給我」是要找你，不算
const SEND_OUT = "(?:做|發|處理|回|寄|排|傳|給|送|報|貼|上架|通知|出|丟|po)(?!給?我)";
const DIRECT = `直接\\s*(?!問|跟我|找我)${SEND_OUT}`;
const AUTO = new RegExp(`不(用|要|必)(再)?(問|等我|確認)|${DIRECT}|全部同意|自己決定|不用(等我|經過我)`, "i");
// 「不要直接傳給客人」「別直接把報價傳出去」「不用直接傳」「不要自己決定」：是叫調度員不要自己送出去（＝先問我），不能因為有「直接傳」就存成直接做
const NOT_TO = "(?:不要|不用|不必|不需要|不能|不可以|不可|不准|不行|不得|不該|不應該|不應|禁止|避免|(?<![特分個區])別|不(?=\\s*直接))";
const FILL = "(?:再|就|又|都|自己|擅自|隨便|馬上|立刻|給我|幫我)";
const NEG_DIRECT = new RegExp(`${NOT_TO}${FILL}{0,3}\\s*(?:直接\\s*${FILL}{0,2}\\s*(?:把[^，,。；;]{1,12}?)?\\s*(?!問|跟我|找我)${SEND_OUT}|自己決定|(?:自動|擅自|隨便)\\s*${SEND_OUT})`, "i");
// 「不要不問我就直接發」「不能沒給我看就發」「不可以不問我」：兩個「不」，意思是一定要先問
const NEG_SKIP = new RegExp(`${NOT_TO}(?:再)?(?:不|沒有?|還沒)\\s*(?:先|經過)?(?:問|給我|讓我|跟我|經過我|等我|我同意|我確認)`);
/** 這句話是在說「不要直接做（送出去）」 */
export const negatedDirect = (text) => NEG_DIRECT.test(String(text || "")) || NEG_SKIP.test(String(text || ""));
const EXCEPT = /[，,。；;\s]*(?:只有|除了|但是|但|不過)|[，,；;]\s*(?=[^，,；;]{1,12}(?:除外|例外|不算))/;       // 「…，只有／除了…才問」：後面那段是例外
const MUTE = /(不要|別|不用)(再)?.{0,6}(通知|提醒|吵|打擾)|安靜/;
// 「先給我看過再發」「發出去之前先問我」：要停的是對外發出去的那一站，不是前面準備的每一站
const BEFORE_OUT = /(再|才)(發|貼|po|寄|傳|回|送|推|報|群發|上架)|(發|貼|寄|傳|送|推)(出去|出|文|佈)?(之|以)?前/i;
// 技能裡有講到是哪一種事，就只管那一種（例：「以後新品都…」只管新品）；沒講就每次都算
const TOPICS = ["新品", "預購", "現貨", "女裝", "代購", "批發", "日本", "韓國", "清倉", "特價", "跳樓", "結單", "倒數", "補貨", "活動", "VIP"];
const topicsIn = (text) => { const low = String(text || "").toLowerCase(); return TOPICS.filter((w) => low.includes(w.toLowerCase())); };

/** 這條技能管不管得到這件事（看技能的「什麼時候」有沒有講到特定的事） */
export function skillFits(skill, text) {
  const topics = topicsIn(skill?.when);
  if (!topics.length) return true;
  const low = String(text || "").toLowerCase();
  return topics.some((w) => low.includes(w.toLowerCase()));
}

/** 這條「先問我」的技能會停在哪：out 對外發出去的那一站之前｜step 你點名的那個模組之前 */
export const askStop = (skill) => (!skill?.scope?.length || BEFORE_OUT.test(skill.raw || skill.then || "") ? "out" : "step");

const RULE_CUT = new RegExp(`^(.*?)(${RULE_WORD})(.*?)(都要|都先|都|就要|就|一律|要先|要|先)(.+)$`);
const NEG_CUT = new RegExp(`^(.*?)(${RULE_WORD})(.*?)((?:不用|不必|不需要|不要|不能|不可以|不准|(?<![特分個區])別|(?<![避以難])免).+)$`);
const NEG_END = /(?:不用|不必|不需|不|(?<![特分個區])別|(?<![避以難])免)$/;

/** 把一條規則切成「什麼時候」和「怎麼做」。cut＝有沒有找到可以切的地方 */
function whenThen(full) {
  const trim = (x) => x.replace(/^[，,、\s]+|[，,、\s]+$/g, "");
  const s = full.replace(/^(?:還有|另外|對了)?[，,、\s]*請?(?:記住|記得)[，,、\s]*/, "");      // 開頭的「記住」不是規則的一部分
  let m = s.match(RULE_CUT);
  // 「不用先問我」「不要發」的「先、要」是否定句的一部分，不能從那裡切開（不然名字會變成「報價不用：先問我」，意思剛好相反）。
  // 「以後新品不用等我確認」沒有「都、就」可以切，也從「不用」切：前面的「新品」才留得住，不會變成每件事都不用問
  if (!m || NEG_END.test(m[3])) {
    const neg = s.match(NEG_CUT);
    if (neg) return { when: trim(neg[1] + neg[3]), then: neg[4], cut: true };
  }
  if (m) return { when: trim(m[1] + m[3]), then: (/先/.test(m[4]) ? "先" : "") + m[5].replace(/^[，,、\s]+/, ""), cut: true };
  m = s.match(/^(.*?)(不要再|別再|不用再)(.+)$/);
  if (m) return { when: m[1].replace(/以後|往後|今後|記住|[，,、\s]+$/g, "").trim(), then: m[2] + m[3], cut: true };
  return { when: "", then: s.replace(/^(以後|往後|今後|從現在起|從今天起|從現在開始|從今天開始|一律|凡是)[，,、\s]*/, ""), cut: false };
}

/**
 * 這句話是不是一條「以後都照這樣做」的規則。是的話回傳技能（還沒存），不是就回 null。
 * effect：ask 要先問我｜auto 不用問直接做｜time 固定時間｜mute 不要通知｜prefer 做法偏好｜note 備註
 */
export function detectSkill(text) {
  const raw = String(text || "").trim();
  if (raw.length < 4) return null;
  // 別人說的話、要跟客人講的內容先放一邊，剩下的才是你對調度員說的
  // （前面已經有「以後、每次…」的，像「每次通知客人到貨都要先問我」，那是規則自己在講通知這件事，不算）
  const own = raw.replace(QUOTED, (m, ...rest) => (RULE_LEAD.test(raw.slice(0, rest[rest.length - 2])) ? m : ""));
  const pair = PAIRS.some((re) => re.test(own)), standing = STANDING.test(own);
  if (!STRONG.test(own) && !pair && !WEAK.test(own)) return null;
  if (!standing && OCCASION.test(raw)) return null;            // 「這次…」「今天不要再通知我了」是這一次的事
  if (!standing && HURRY.test(raw) && !IF_THEN.test(own)) return null;      // 「不要再拖了，馬上出貨」是一件急事，不是規則
  // 只有「不要再／別再…」、後面又接著交代事情的（不要再拖了，把小安的訂單出貨）：是催一句再交代一件事，不是規則。
  // 講的是調度員跟你之間的事（不要再問我了，直接發）才是規則
  if (!STRONG.test(own) && !pair && !standing && /[，,]/.test(own.replace(/[，,\s]+$/, "")) && (!WEAK_ME.test(own) || exclaims(own))) return null;
  // 「…，只有／除了付款、群發才問」後面那段是例外：不是這條技能要管的模組，「什麼時候、怎麼做」也先看前面那段
  const head = raw.split(EXCEPT)[0] || raw;
  const tail = raw.slice(head.length);
  let cut = tail ? whenThen(head) : null;
  // 前半句自己就是一句完整的話（「以後全部直接做」）也算，不然會從例外那半句切開、名字變成相反的「先問我」
  if (cut && (cut.cut || cut.then.length >= 4)) cut.then += tail; else cut = whenThen(raw);
  const when = cut.when, then = cut.then.replace(/[。.!！\s]+$/g, "");
  const scope = matchModules(head);
  // 寫短一點、便宜一些：是做法，不是時間
  const style = /用|改|優先|找|選|放|加|附|一點|一些/.test(then) ? "prefer" : "note";
  // 前半句說「全部同意、直接做」的，就是直接做；後面「只有…要先問我」是例外，不會把整條變成先問
  const headAuto = NO_ASK.test(head) || (!!tail && AUTO.test(head) && !ASK.test(head));
  // 「不要直接傳給客人」先看：是「先問我」，不是直接做
  let effect = negatedDirect(raw) ? "ask" : headAuto ? "auto" : ASK.test(raw) ? "ask" : AUTO.test(raw) ? "auto" : MUTE.test(raw) ? "mute" : null;
  // 只講某一個人、某一次的（下次小安再問就直接報價）：不能變成「每一筆都不用問」，先記成備註
  if (effect === "auto" && (namesPerson(head) || (/下次/.test(raw) && !standing && !/都|每/.test(raw)))) effect = "note";
  if (/^(?:是|會)?(?:這樣|那樣|一樣|如此|沒事)[了啦喔嗎呢]?$/.test(then.split(/[，,]/)[0])) return null;      // 「每次都這樣」是抱怨，沒有要調度員照做的事
  let clock = parseClock(raw) || undefined, avoid;
  if (!effect) {
    avoid = avoidOf(raw);
    // 「晚上不要發文」是那一段時間不做，不是固定在晚上做；講不清楚是哪一段的（十點以後不要發）就先記成備註，絕對不存成固定時間
    if (avoid || notAtTime(raw)) { effect = avoid ? "time" : style; clock = undefined; }
    else effect = clock || parseRecur(raw) ? "time" : style;
  }
  const except = effect === "auto" ? exceptOf(tail) : null;
  const name = (when && when.length <= 8 ? when + "：" : "") + then;
  const skill = { name: name.length > 22 ? name.slice(0, 21) + "…" : name, when: when || "每次", then, scope, effect, raw, clock };
  if (avoid) skill.avoid = avoid;
  if (except) skill.except = except;
  return skill;
}

/* 「晚上不要發文」「不要在下午群發」：早上下午後面直接接不要、別、不能…，或反過來 */
const NOT_DO = "不要|不能|不准|不可以|不可|不行|不用|不必|(?<![特分個區])別(?![的人家])|不(?=發|寄|傳|貼|推|回|做|排|上架|出貨|群發|通知)";
const AVOID_A = new RegExp(`(${PART})(?:的時候|時|都|一律|就)?\\s*(?:${NOT_DO})`);
const AVOID_B = new RegExp(`(?:${NOT_DO})\\s*(?:在|於)?\\s*(${PART})`);
const NOT_DO_RE = new RegExp(NOT_DO);
const PART_RE = new RegExp(PART);
/** 「以後晚上不要發文」→ 要避開的時段 { from, to }（從 0 點算起的分鐘）；不是這種句子就是 null */
function avoidOf(raw) {
  const c = parseClock(raw);
  if (c && !c.vague) return null;                          // 有講幾點的（十點以後不要發）不是一整段
  const m = raw.match(AVOID_A) || raw.match(AVOID_B);
  const part = m && partOf(m[1]);
  return part ? { from: part[2], to: part[3] } : null;
}
/** 同一個半句裡有時間、又說不要做：是「那個時間不要」，不能當成「固定那個時間做」 */
const notAtTime = (raw) => raw.split(/[，,。；;]/).some((c) => NOT_DO_RE.test(c) && (PART_RE.test(c) || !!parseClock(c)));

/* 「…，只有發文和報價才問」「…，除了新品」：後面點名的模組、哪一種事是例外（還是先問）。
   「只有…這類不能反悔的才問」講的是本來就一定會問的那幾件，不算另外的例外。 */
function exceptOf(tail) {
  if (!tail || /不能反悔|不能後悔|收不回來/.test(tail)) return null;
  if (!/除了|除外|例外|不算/.test(tail) && !/問|給我看|讓我看|看過|等我|經過我|確認|同意/.test(tail)) return null;    // 「但是要標預購」是多交代一句，不是例外
  const who = tail.match(PERSON);                          // 「只有小安要先問我」：講到小安的那件事照樣問
  const scope = matchModules(tail), topics = [...topicsIn(tail), ...(who ? [who[0]] : [])];
  return scope.length || topics.length ? { scope, topics } : null;
}

const RULE_START = /^(?:以後|往後|今後|從現在起|從今天起|從現在開始|從今天開始)/;
// 事情說完才講的規則：「…，之後報價都先給我看」「…，記住以後…」「…，今天起…都…」（要整個半句真的是規則才拆）
const RULE_AFTER_JOB = new RegExp(`^(?:還有|另外|然後|而且|對了)?[，,\\s]*請?(?:記住|記得)?[，,\\s]*(?:${RULE_WORD.replace("|只要", "")})`);
// 規則自己的下半句，不是另一件事：只有…才問、再發、直接發、不用問我、請不要自己決定、沒問題就傳
const RULE_TAIL = /^(?:請|麻煩)?(?:只有|除了|但|不過|再|才|都|直接|不用|不要|不能|不可以|不准|別|也|而且|一定|務必|千萬|尤其|特別是|包括|像是|例如|因為|不然|然後(?:再|才)|(?:如果|等|要是)?(?:我說?)?(?:沒問題|沒事|可以|ok|好了|確認(?:好|過|完)?|同意|點頭)(?:了|的話)?(?:就|再|才))/i;
// 客氣話、叮嚀：不是要做的事
const POLITE = /^(?:那就?|就)?(?:麻煩(?:你|妳)?了?|拜託(?:你|妳)?了?|謝謝(?:你|妳)?|感謝(?:你|妳)?|感恩|辛苦(?:你|妳)?了?|請?(?:你|妳)?(?:記住|記得|記好|記下來|注意)|要記得|(?:不要|別)忘(?:了|記)?|知道了?嗎|好嗎|可以嗎|懂嗎|ok|好|就這樣|以上)[了喔哦唷啦囉呀啊吧嗎～~。.!！\s]*$/i;
/** 這句只是客氣話或叮嚀（麻煩了、請記住、謝謝），沒有要做的事 */
export const justPolite = (text) => POLITE.test(String(text || "").trim());
// 聽得出是在交代事情的字：幫我、麻煩（不是「麻煩了」）、查一下、然後、順便、另外
const REQUEST = /幫我|幫忙|請幫|請你|麻煩(?!了|你了|妳了)|順便|另外|然後|(?<![我你妳])(?:查|看|問|對|整理|確認|處理|回|找|算|改|聯絡|更新|準備|檢查|發|寄|做|寫)一下|^請(?!記|不要|別|注意|照|務必|一定)/;
// 東西要長什麼樣子（把標題放第一行、附上結單時間、寫上今天的日期、請把字放大）：是規則的細節。有「幫我」的不算
const HOW = /^(?:請|麻煩|順便|記得|要)?\s*(?:把[^，,]{1,10}?(?:放(?!到)|改(?:成|大|小)|寫(?!好|完)|加|調|縮|擺|排(?!程)|標)|(?:寫|附|加|標|放|註)(?:上|明|在|清楚|大|小|入)|(?:用|改用|標明|註明|標註|格式|尺寸|字|顏色))/;
// 還在講規則的細節：都、一律、每…、超過幾件、不要…
const DETAIL = /都|一律|每[次個篇張則天週]|凡是|超過|以上|以下|至少|最多|不要|不能|不可以|不用|別(?!的)|才/;
const QTY = /\d+\s*(?:個|件|組|箱|份|雙|條|支|包|盒|打|張|筆)|[兩二三四五六七八九十百]+\s*(?:個|件|組|箱|份|雙|打)/;
const THIS_ONE = /今天|明天|後天|現在|馬上|立刻|等一下|這次|今晚|明早|剛剛|這週|這批|這張|這筆|這篇|那張|那筆|上週/;
const DOES = /發到|發給|寄給|傳給|群發|上架|出貨|寄出|回覆|報價給|對帳|叫貨|下單|刪掉|刪除|歸檔|備份|通知(?!我)/;
// 一開頭就是要做的事：寫一篇…、做一張…、查訂單、整理報表
const JOB_LEAD = /^(?:先|再)?(?:(?:寫|做|發|弄)\s*[一兩二三四五\d]\s*(?:篇|張|份|則|封|組|支)|(?:查|找|海巡|整理(?!成|好)|更新|建立?|點貨)(?!詢|過))/;
/** 這條技能自己站得住（有說「以後、一律…」，或聽得出是先問／直接做／固定時間／不要吵） */
const standsAlone = (k, text) => !!k && (STANDING.test(text) || !["note", "prefer"].includes(k.effect));

/**
 * 規則後面的這半句，是另一件要做的事嗎？（還是規則自己的下半句、細節、客氣話）
 *   有「幫我、查一下、然後、順便…」→ 是｜講到某個人、幾個、今天／這一批、或要發出去、寄出去 → 是
 *   「再發、不用問我、把標題放第一行、麻煩了、請記住」→ 不是
 */
export function isJobClause(text) {
  const t = String(text || "").trim();
  if (!t || justPolite(t) || RULE_TAIL.test(t) || /(?:除外|例外|不算)[了喔]?$/.test(t)) return false;
  if (/幫我|幫忙/.test(t)) return true;
  if (HOW.test(t) && !DOES.test(t) && !namesPerson(t)) return false;
  if (REQUEST.test(t)) return true;
  if (DETAIL.test(t) || ASK.test(t) || NO_ASK.test(t) || BEFORE_OUT.test(t)) return false;
  return namesPerson(t) || QTY.test(t) || THIS_ONE.test(t) || DOES.test(t) || JOB_LEAD.test(t);
}

/**
 * 把一次說的話拆成一句一句，規則歸規則、要做的事歸要做的事。
 * 句號、驚嘆號、分號、換行一定拆。逗號只在這幾種地方拆：
 *   前面是規則、後面是另一件要做的事（isJobClause）；前面是規則、後面是另一條規則（以後…）；
 *   前面是要做的事、後面開始講規則（以後、之後…都、記住以後、今天起…）。
 * 規則自己的下半句（只有…才問、再發、直接發、不用問我）、細節（把標題放第一行）、客氣話（麻煩了）和事情的補充（她要 30 個）都不拆。
 */
export function splitSay(text) {
  const out = [];
  // 括號裡補一句規則（幫我把新品文案發到 IG（以後發文都先給我看））：當成另外一句
  const whole = String(text || "").replace(/[（(]([^（()）]{4,})[)）]/g, (m, x) => (detectSkill(x) ? `。${x}。` : m));
  for (const part of whole.split(/[。！!；;\n]+/)) {
    const bits = part.split(/([，,]|[、\s]+(?=(?:幫我|請幫|麻煩幫)))/);
    let cur = bits[0];
    for (let i = 1; i < bits.length; i += 2) {
      const next = (bits[i + 1] || "").trim();
      const k = detectSkill(cur);
      let cut = false;
      if (next && k && justExclaims(cur.trim()) && isJobClause(next)) cut = false;      // 「不要再問了，幫我…」：是一件事，不拆成一條規則
      else if (next && justPolite(cur) && detectSkill(next)) { cur = next; continue; }                        // 「請記住，以後…」：前面那句只是開場白
      else if (next && standsAlone(k, cur)) {
        const k2 = RULE_START.test(next) ? detectSkill(next) : null;
        cut = isJobClause(next) || (!!k2 && (k2.scope.length > 0 || !["note", "prefer"].includes(k2.effect)));
      } else if (next && !k) cut = RULE_START.test(next) || (RULE_AFTER_JOB.test(next) && !!detectSkill(next));
      if (cut) { out.push(cur); cur = next; }
      else if (!(standsAlone(k, cur) && justPolite(next))) cur += bits[i] + (bits[i + 1] || "");      // 規則後面的「麻煩了、請記住」不用留在技能裡
    }
    out.push(cur);
  }
  // 拆出來的後半句開頭的「然後、還有、另外」是接話用的，不是內容
  return out.map((x, i) => x.replace(/^[，,\s]+|[，,\s]+$/g, "").replace(i ? /^(?:然後|還有|另外|而且|對了)[，,\s]*(?=\S{2})/ : /^$/, "")).filter(Boolean);
}

/** 設定頁「預設先問，可以改」的兩件事，和按鈕幫你填好的那句話。每一句都要被認成對的效果、管到對的模組（測試會一句一句檢查） */
export const SOFT_ASKS = [
  { module: "post", text: "發文", auto: "以後發文都直接發，不用問我", ask: "以後發文都先給我看過再發" },
  { module: "quote", text: "把報價傳給客人", auto: "以後報價算好就直接傳給客人", ask: "以後報價都先給我看過再傳" },
];

/** 這一站「要不要先問」可以被技能改的（對外、又不是不能反悔的） */
const askable = (m) => !!m && !!(m.out || m.gate) && !m.gate?.hard;
/** 做出來的東西是給客人看的站：對外發送的、要先問才傳給客人的，加上客服、報價、文案、宣傳圖。
    沒點名模組的做法／備註（例：金額只寫新台幣）就套在這些站；向廠商下單的「拼單」不算 */
const FACING = new Set(["cs", "quote", "copy", "poster"]);
const facing = (m) => !!m && (FACING.has(m.id) || !!m.out || (!!m.gate && !m.gate.hard));

/**
 * 這條技能跟這個模組有沒有關係：
 *   scoped 專門管它｜all 所有模組都適用｜out 對外發出去的站都適用｜face 給客人看的站都適用｜via 點名的是別的模組，但東西要從這一站發出去｜null 沒關係
 * 沒點名模組的「先問我」只會停在對外的站（發文、寄件、報價…），不會去管只是在準備的站。
 * 沒點名模組的做法／備註只套在給客人看的站（跟 applySkills 一樣）。
 */
export function skillTouches(skill, moduleId) {
  const m = BY_ID.get(moduleId);
  if (!m || !skill) return null;
  if (skill.scope?.length) {
    if (skill.scope.includes(moduleId)) return "scoped";
    // 「宣傳圖先給我看過再發」：圖是從同一類的對外站（發文、群發）出去的，才算得到它
    return skill.effect === "ask" && askStop(skill) === "out" && askable(m) && skill.scope.some((id) => BY_ID.get(id)?.lane === m.lane) ? "via" : null;
  }
  if (skill.effect === "ask") return askable(m) ? "out" : null;
  if (skill.effect === "prefer" || skill.effect === "note") return facing(m) ? "face" : null;      // face＝給客人看的站都適用
  if (skill.effect === "time" && skill.avoid) return m.out ? "out" : null;                          // 沒點名模組的「晚上不要發」：管對外發送的站
  return "all";
}

/**
 * 這個模組平常是「先問你」還是「直接做」，是哪一條技能決定的；另外列出例外（例：新品還是先問、有宣傳圖的還是先問；mix＝同時是兩種的，例：有宣傳圖的新品直接做）。
 * 跟 planTask 套用技能的順序一樣，設定頁用它，才不會畫面說一套、調度員做一套。
 */
export function askStateOf(skills, moduleId) {
  const m = BY_ID.get(moduleId);
  if (!m) return { auto: true, skill: null, except: [] };
  // 不另外寫一套規則：直接拿調度員套用技能的那一段（applySkills），在幾個最小的分配方案上試，看這一站最後要不要問
  const on = (skills || []).filter((k) => k.on !== false);
  const probe = (before, text) => {
    const steps = stepsFor(inOrder([...new Set([...(PRE[moduleId] || []), ...before, moduleId])]), text);
    const r = applySkills(steps, on, text, { now: 0 });
    const s = steps.find((x) => x.module === moduleId);
    return { auto: !s.gate, skill: on.find((k) => k.id === r.by[s.id]) || null };
  };
  const base = probe([], "");                              // 平常：只有這個模組（和它一定要先有的站）、沒講是哪一種事
  // 會讓結果不一樣的情況：有技能點名的那幾種事（新品、預購…）；前面有別的模組的東西要從這一站發出去（有宣傳圖的貼文）
  const cases = [
    ...[...new Set(on.flatMap((k) => [...topicsIn(k.when), ...(k.except?.topics || [])]))].map((w) => ({ kind: "topic", name: w, before: [], text: w })),
    ...[...new Set(on.filter((k) => skillTouches(k, moduleId) === "via").flatMap((k) => k.scope))].filter((id) => id !== moduleId && BY_ID.get(id)).map((id) => ({ kind: "via", name: BY_ID.get(id).name, before: [id], text: "" })),
  ].map((c) => ({ ...c, ...probe(c.before, c.text) }));
  const odd = (c) => c.auto !== base.auto && !!c.skill;    // 結果跟平常一樣的不算例外
  const found = [];
  for (const c of cases.filter(odd)) {
    const old = found.find((x) => x.kind === c.kind && x.skill.id === c.skill.id && x.auto === c.auto);
    if (old) old.names.push(c.name); else found.push({ kind: c.kind, skill: c.skill, auto: c.auto, names: [c.name] });
  }
  const except = found.map((x) => ({ skill: x.skill, auto: x.auto, label: x.kind === "via" ? `有${x.names.join("、")}的` : x.names.join("、") }));
  // 一件事可能同時是兩種（新品的宣傳圖）。照上面分開講的猜不中的，另外寫一條（mix）：不能說「有宣傳圖的還是先問你」，新品的宣傳圖其實直接發出去
  cases.forEach((x, i) => cases.slice(i + 1).forEach((y) => {
    const st = probe([...x.before, ...y.before], [x.text, y.text].filter(Boolean).join(" "));
    const guess = odd(x) || odd(y) ? !base.auto : base.auto;
    if (st.auto === guess) return;
    const [t, v] = x.kind === "topic" ? [x, y] : [y, x];
    const label = x.kind !== y.kind ? `有${v.name}的${t.name}` : x.kind === "topic" ? `${x.name}又是${y.name}的` : `有${x.name}又有${y.name}的`;
    except.push({ skill: st.skill || x.skill || y.skill || base.skill, auto: st.auto, label, mix: true });
  }));
  return { ...base, except };
}

/** 這條技能的種類叫什麼（畫面上的小標）：「晚上不要發文」這種是避開一段時間，不叫固定時間 */
export const effectName = (skill) => (skill?.effect === "time" && skill.avoid ? "這時段不做" : (EFFECTS[skill?.effect] || EFFECTS.note).name);

/** 這條技能實際上會怎麼樣（給畫面用的一句話） */
export function effectHint(skill) {
  const e = EFFECTS[skill?.effect] || EFFECTS.note;
  const names = (ids) => (ids || []).map((id) => BY_ID.get(id)?.name).filter(Boolean);
  if (skill?.effect === "ask") {
    if (askStop(skill) !== "out") return "這個模組動手之前，會停下來等你同意";
    // 點名的是客服：回覆本身就是送到客人那邊，所以在回覆之前停
    return "東西做好、要發出去之前，會停下來等你同意" + (skill.scope?.includes("cs") ? "；沒有要發出去的，就在客服動手之前問" : "");
  }
  if (skill?.effect === "auto" && skill.except) {
    const ex = [...names(skill.except.scope), ...(skill.except.topics || [])];
    if (ex.length) return `${skill.scope?.length ? "" : "全部"}直接做；只有${ex.join("、")}還是先問你`;
  }
  if (skill?.effect === "time" && skill.avoid) {
    const part = DAY_PARTS.find((p) => p[2] === skill.avoid.from && p[3] === skill.avoid.to);
    return `${part ? part[0] + " " : ""}${hhmm(skill.avoid.from)}–${hhmm(skill.avoid.to)} 不做，等時段過了再做`;
  }
  return e.hint;
}

export const EFFECTS = {
  ask: { name: "先問我", hint: "做之前會停下來等你同意" },
  auto: { name: "直接做", hint: "不用等你同意（不能反悔的還是會問）" },
  time: { name: "固定時間", hint: "只在你說的時間做" },
  mute: { name: "不要吵我", hint: "做完不另外通知" },
  prefer: { name: "做法", hint: "照你喜歡的方式做" },
  note: { name: "備註", hint: "調度員會記得" },
};

/* ---------- 2. 一句話 → 分配方案 ---------- */

const PRE = { post: ["copy"], blast: ["copy"] };       // 這一站之前一定要先有的站
const PLATFORMS = [["FB", /FB|臉書|社團/i], ["IG", /IG|instagram/i], ["Threads", /threads|脆/i], ["LINE", /LINE|賴/i]];

function stepText(mod, text) {
  if (mod.id === "post") {
    const ps = PLATFORMS.filter(([, re]) => re.test(text)).map(([n]) => n);
    return ps.length ? `發到 ${ps.join("、")}` : "發到平台";
  }
  if (mod.id === "archive" && /刪/.test(text)) return "整理後刪掉不要的檔案";
  return mod.does;
}

/** 這一站要不要先問老闆 */
function gateFor(mod, text) {
  if (mod.id === "archive") return /刪/.test(text) ? { text: "刪除檔案", hard: true } : null;
  if ((mod.id === "vendor" || mod.id === "catalog" || mod.id === "cs") && isOriginal(text) && (SENDS.test(text) || /對外|外傳/.test(text))) return { text: ORIGINAL_GATE, hard: true };
  if (mod.id === "recon" && /退款|付款給|匯給/.test(text)) return { text: "付款／退款", hard: true };
  return mod.gate ? { ...mod.gate } : null;
}

/* 不能反悔的事要看整句話在說什麼，不是只看派給哪個模組。這幾種不管有什麼技能都一定先問。
   但也不能看到「廠商、下單、所有客人」幾個字就算：要真的是叫調度員去訂、去付、去通知每一個客人。 */
const ORIGINAL_GATE = "把廠商原檔傳出去";
const POOL_GATE = "向廠商下單、付款";
const BLAST_GATE = "群發給客人";
const TO_ME = /(?:寄|傳|發|轉)給?我/;
const CLAUSE = "[^，,。；;！!\\n]";
const VENDOR = "(?:廠商|供應商|供貨商|工廠|盤商)";
// 網站、社團、群組這些公開的地方，或「丟給、mail 給」某個人
const OUT_PLACE = "(?:到|上|在|去|進)?\\s*(?:FB|IG|LINE|Threads|臉書|脆|社團|群|粉專|限動|動態|版上|網路|網站|官網|賣場|外面)";
// 原檔、原圖、原始圖片、沒有浮水印的圖、廠商給的圖檔
const NO_MARK = `(?:沒有?|還沒有?|無|未|去掉?|除掉?|不含|不要|不用|別|免|拿掉|移除|去除|洗掉)\\s*(?:有|加上?|上|打上?|壓上?)?\\s*浮水印|浮水印${CLAUSE}{0,3}?(?:去掉|拿掉|移除|去除|刪掉|洗掉|弄掉|抹掉|p掉|P掉)`;
const VENDOR_PIC = `${VENDOR}(?:那邊|那裡)?(?:剛剛|昨天|今天)?(?:給|提供|傳來?|寄來?|發來?|拍)?(?:我們|我)?的?${CLAUSE}{0,4}?(?:圖檔|圖片|圖|照片|影片|素材|檔案)`;
const ORIGINAL = new RegExp(`原檔|原圖|原始檔|原始的?(?:圖|照片|影片|素材)|${NO_MARK}|${VENDOR}(?:給的|提供的|傳來的|那邊的|的)?(?:圖檔|檔案)`);
// 廠商的圖沒說有加工過，就要直接送出去，也當成原檔
const RAW_PIC = new RegExp(`${VENDOR_PIC}${CLAUSE}{0,3}?(?:直接|再|就|也|都|先|幫我)?\\s*(?:寄|傳|發(?!現|票|生)|貼|分享|公開|po|轉(?!檔|成|換)|丟|放|上傳)`, "i");
const REWORKED = /做成|做(?:一張)?(?:宣傳圖|倒數圖|圖卡|海報|封面|圖)|改成|改圖|重做|去背|修圖|(?:加上?|壓上?|打上?|蓋上?|放上?)\s*(?:我們的?)?\s*(?:浮水印|logo)|宣傳圖|倒數圖/i;
const isOriginal = (t) => ORIGINAL.test(t) || (RAW_PIC.test(t) && !REWORKED.test(t));
const SENDS = new RegExp(`(?:寄|(?<!宣)傳(?!來)|發(?!現|票|生)|貼|分享|公開|po|mail|轉(?!檔|成|換)|給)(?!給?我|過來|回來)|丟(?:給(?!我)|${OUT_PLACE})|(?:上傳|放)\\s*${OUT_PLACE}|外流`, "i");      // 有要送出去的動作（「傳給我、給我看」是給你自己，不算）

const CUSTOMER_WORD = `客人|顧客|買家|會員|客戶|團員|她|他|對方|${PERSON.source}`;
// 這半句是別人說的、或是在問／查一件事，不是叫調度員去做：「廠商說下單後三週到」「問廠商下單後多久到貨」「對一下廠商的匯款」
const NOT_AN_ORDER = new RegExp(`(?:${VENDOR}|${CUSTOMER_WORD})(?:那邊|那裡)?(?:有|又|也|剛剛|剛)?(?:說|表示|講|想要?|要(?!付|的)|問|通知|規定|要求|提醒)`
  + `|^\\s*(?:幫我|幫忙|請|麻煩)?(?:先|再)?(?:問|查|確認|看|對(?!${VENDOR})|核對|算|統計|整理|了解|記一?下|記錄|列出?|寫|回覆|教|提醒|通知|告訴|公告|跟(?:${CUSTOMER_WORD})(?:說|講))`
  + `|了沒|了嗎|嗎\\s*[?？]?\\s*$|多久|什麼時候|幾號|怎麼|如何|為什麼|幾個了|上(?:次|個?月)[^，,]{0,8}(?:了|幾|多少)|之前[^，,]{0,4}(?:訂|付|匯)`);
const LATER = "(?:之|以)?後(?=\\s*(?:約|大概|大約|差不多|要|會|才|多久|幾|半|\\d|[一二兩三四五六七八九十]))";      // 「下單後三週到」是在講多久，「下單後跟我說」才是叫你下單
const NOT_YET = `(?!\\s*${LATER}|前|之前|以前|了|時|的|成功|完成|過|流程|方式|方法|紀錄|記錄|教學|時間|日期|數量|金額|明細|資料|清單|步驟|規則|須知|條件|表|單|量|人)`;      // 「下單了、下單的、下單流程」是在講一件事，不是叫你下單
const ORDER_VERB = `(?:訂購|訂貨|下訂單|下訂|下單|進貨|叫貨|採購|批貨|拿貨)${NOT_YET}`;
const MONEY_OBJ = "(?:(?<!價)錢|貨款|尾款|訂金|定金|款項|餘款|頭期款|帳單|帳款|運費|費用)";
const PAY_VERB = "(?:付款|付錢|付清|匯款|匯錢|轉帳|轉錢|打款|打錢|結清|結帳|刷卡)";
const AMOUNT = "(?:NT\\$|台幣|新台幣)?\\s*[\\d,一二兩三四五六七八九十百千萬]+\\s*(?:元|塊|萬|千|百)*\\s*(?:錢)?";
const COUNT = "(?:\\d+|[一二兩三四五六七八九十百幾]+)\\s*(?:多)?\\s*(?:個(?!人|月|小時|鐘頭)|件|組|箱|打|雙|包|條|支|張|份|批|款|盒|隻|套)";
const ORDER_OR_PAY = [
  // 向廠商訂、跟廠商買、廠商那邊幫我下單
  new RegExp(`${VENDOR}${CLAUSE}{0,8}?(?:${ORDER_VERB}|(?<!代)訂(?!單|金|閱|位|正|購|貨)${NOT_YET}|(?<!購)買(?!家|賣)${NOT_YET})`),
  // 跟廠商下單後跟我說一聲
  new RegExp(`(?:跟|向|和)${VENDOR}${CLAUSE}{0,6}?(?:訂購|訂貨|下訂單|下訂|下單|進貨|叫貨|補貨|採購|批貨)(?:之|以)?後(?!${LATER}|\\s*(?:約|大概|大約|差不多|要|會|才|多久|幾|半|\\d|[一二兩三四五六七八九十]))`),
  // 跟廠商補貨（「找廠商補貨」是先去找、去問，不算）；跟廠商拿 30 個、向廠商補 20 件
  new RegExp(`(?:跟|向|和)${VENDOR}(?:那邊|那裡)?(?:幫我)?(?:再|先)?補貨${NOT_YET}`),
  new RegExp(`(?:跟|向|和|找)${CLAUSE}{0,4}?${VENDOR}(?:那邊|那裡)?(?:幫我)?(?:再|先|多)?(?:補|拿|叫|要|進|調|加訂|追加|訂|買|批|下|加)(?:貨)?\\s*${COUNT}`),
  // 下單給廠商、叫貨給供應商
  new RegExp(`${ORDER_VERB}${CLAUSE}{0,6}?${VENDOR}`),
  // 付款給廠商、匯給廠商、把訂金匯過去給廠商、付廠商 5000、幫我支付廠商款項
  new RegExp(`(?:${PAY_VERB}${CLAUSE}{0,8}?|(?:付|匯)(?:過去|出去|出)?)(?:給|予)${CLAUSE}{0,6}?${VENDOR}`),
  new RegExp(`(?<![交託應])(?:支付|付|匯|刷卡付)${CLAUSE}{0,3}?${VENDOR}(?!的?(?:紀錄|記錄|帳號|資料))`),
  // 匯 5000 給廠商、給廠商匯 5000
  new RegExp(`(?:付|匯|轉|打|刷)\\s*${AMOUNT}\\s*(?:訂金|定金|貨款|尾款)?\\s*(?:給|到)${CLAUSE}{0,4}?${VENDOR}|給${CLAUSE}{0,3}?${VENDOR}(?:先|再)?(?:付|匯|轉帳|轉錢|打錢|打款)`),
  // 把錢轉給廠商、把尾款付給廠商
  new RegExp(`${MONEY_OBJ}${CLAUSE}{0,6}?(?:轉|付|匯|結|給|打)${CLAUSE}{0,4}?${VENDOR}`),
  // 廠商那邊的錢先付一半
  new RegExp(`${VENDOR}${CLAUSE}{0,6}?${MONEY_OBJ}${CLAUSE}{0,6}?(?:付|匯|轉|結|刷|繳|處理)`),
  // 跟廠商結帳、幫我轉給廠商 5000
  new RegExp(`(?:跟|向|和)${VENDOR}(?:那邊|那裡)?(?:先|再)?(?:結帳|結清|付清|結一?下)|轉給?${VENDOR}\\s*(?:NT\\$)?(?:[\\d,]{3,}|${AMOUNT}(?<=[元塊萬千]))`),
  // 幫我結帳廠商的訂單、處理廠商的付款
  new RegExp(`(?:結帳|結清|付清|處理(?:一下)?)${CLAUSE}{0,6}?${VENDOR}(?:的?${CLAUSE}{0,3}?(?:帳|款|錢|金|訂單)|$)`),
  // 把貨款匯出去、付這批貨的貨款（貨款就是給廠商的）
  new RegExp(`(?:付|匯|轉|結|刷|繳)${CLAUSE}{0,8}?貨款|貨款${CLAUSE}{0,6}?(?:付|匯|轉|結|刷|繳)`),
];
// 沒講廠商、但聽得出是你自己要訂貨：「幫我下單 30 個」「跟韓國那邊下訂 50 件」「再訂 50 個」（這半句有講到客人的不算：幫小安下單 3 個）
const ASKING = "(?:^|幫我|幫忙|請|麻煩|再|先|多|直接|馬上|立刻|趕快|然後|(?:跟|向)[^，,]{1,5}?)";
const OWN_ORDER = new RegExp(`${ASKING}\\s*(?:訂購|訂貨|下訂單|下訂|下單|進貨|叫貨|採購|批貨)${NOT_YET}`
  + `|(?:訂購|訂貨|下訂單|下訂|下單|進貨|採購|批貨)\\s*${COUNT}|${ASKING}\\s*(?:訂|叫|進|批|買|補|追加|加訂)\\s*${COUNT}(?!${CLAUSE}{0,6}(?:便當|飲料|咖啡|餐|蛋糕|位|房|票|車|外送|有|折|優惠|以上|免運))`
  + `|湊${CLAUSE}{0,8}?下單${NOT_YET}|湊${CLAUSE}{0,8}?下單了\\s*$`);
// 沒講付給誰、這半句也沒講到客人：錢是從你這邊出去的（付尾款、把訂金匯過去、把錢匯給日本那邊）
const OWN_PAY = new RegExp(`(?:^|幫我|幫忙|請|麻煩|先|再|直接)\\s*(?:(?:付款|付錢|匯款|轉帳|刷卡)(?=\\s*(?:一下)?\\s*(?:$|給|到|${AMOUNT}))|(?:付|繳|匯)(?:掉|清)?\\s*(?:這批|這筆|剩下)?的?\\s*(?:${MONEY_OBJ}|[\\d,]{3,})${NOT_YET})|把${CLAUSE}{0,6}?${MONEY_OBJ}${CLAUSE}{0,3}?(?:付|匯|轉|繳|結清)`);
// 前面講過廠商，這半句只剩動作：「…，幫我付」「廠商說可以，那就訂」
const BARE_ORDER = new RegExp(`^\\s*(?:那|就|那就|好|幫我|幫忙|請|麻煩|再|先|直接|趕快)*\\s*(?:(?:付|匯|轉|訂|買|下單|付款|匯款|轉帳|結清|叫貨|下訂)(?:${MONEY_OBJ})?(?:一下|掉|過去|出去|給(?:他們?|它們?|她們?)|清|吧|下去|起來|一批|了)*)\\s*$`);
const HAS_CUSTOMER = new RegExp(CUSTOMER_WORD);
// 一句話裡接著講下一個動作的地方：「確認一下數量然後跟廠商下單」「有貨就下單」
const NEXT_ACT = /然後|接著|接下來|再來|順便|(?:有貨|有的話|不夠的?話?|沒貨|缺貨|沒問題|可以的?話?|確認好?|談好|好了)\s*就|並且?(?=付|匯|轉|下單|訂|叫貨)|(?<!小時|分鐘|鐘頭|天|週|周|月|久)後(?=\s*(?:再|就|直接|跟|向|幫|下單|叫貨|付|匯))/;
const CUSTOMER_SAID = new RegExp(`(?:${CUSTOMER_WORD})(?:剛剛|剛|又|也|有)?(?:說|講|表示|問)`);
/** 拆成一個動作一段。客人說的那半句（客人說有貨就下單）只留第一段：後面是客人的話，不是叫你去做 */
const pieces = (text) => String(text || "").split(new RegExp(`(?!${CLAUSE})[\\s\\S]`)).flatMap((c) => { const p = c.split(NEXT_ACT); return CUSTOMER_SAID.test(p[0]) && !/然後|接著|順便/.test(c) ? p.slice(0, 1) : p; }).filter((c) => c && c.trim());
// 跟廠商說我們要訂 30 個、告訴廠商要下單：話是講給廠商聽的，但說出口就是下單了
const SAY_ORDER = new RegExp(`(?:跟|向|和|告訴|通知|回覆|回)${VENDOR}(?:那邊|那裡)?(?:說|講)?(?:我們?|這次|這批|先|再|想)*要\\s*(?:(?:先|再)?(?:訂(?!單|金|閱)|下單|買|叫貨|追加|加訂)${NOT_YET}|${COUNT})`);
/** 這句話是在叫調度員向廠商訂貨、或付錢給廠商（不是只提到廠商、下單、匯款這幾個字） */
export function ordersFromVendor(text) {
  const vendor = new RegExp(VENDOR);
  let seen = false;                                         // 前面有沒有講到廠商
  return pieces(text).some((x) => {
    const c = x.replace(T_ANY, "").trim();                  // 「明天下單」「下午三點付尾款」：時間先拿掉再看動作
    const after = seen;
    seen = seen || vendor.test(c);
    if (SAY_ORDER.test(c)) return true;
    if (NOT_AN_ORDER.test(c)) return false;
    return ORDER_OR_PAY.some((re) => re.test(c)) || (!HAS_CUSTOMER.test(c) && (OWN_ORDER.test(c) || OWN_PAY.test(c) || (after && BARE_ORDER.test(c))));
  });
}
// 真的要找廠商、問廠商的話，才留著「找廠商」那一站
const SOURCING = /找(?:新的?)?(?:廠商|供應商|貨源|貨)|比價|問條件|貨源|找新的|(?:問|聯絡|跟|和)(?:一下)?(?:廠商|供應商)(?!下單|下訂|訂|叫貨|補貨|買|進貨|採購|批貨|拿|補|追加|加訂|叫|進|結|付|匯)/;
const RECON_WORDS = /對帳|核對|後五碼|收款|入帳|退款|付款了沒/;

const PEOPLE = "(?:客人|顧客|會員|客戶|買家|團員|VIP)";
// 所有客人、全部的會員、每位客戶、每個下單的客人、客人們（後面接「的」的不算：所有客人的訂單是在講訂單）
const NOT_THEM = "(?!們?的|們?[說買問下留訂]過|們?數)";
const EVERY_CUST = `(?:(?:所有|全部|全體|每一?[個位])(?:的|${CLAUSE}{1,8}?的)?\\s*(?:${CLAUSE}{0,4}?${PEOPLE}|人)們?${NOT_THEM}|${PEOPLE}們${NOT_THEM})`;
const TELL_VERB = "(?:私訊|群發|通知|告訴|推播|廣播|提醒|公告)";
const SEND_VERB = "(?:(?<!宣)傳|發(?!現|票|生)|寄|送|分享|公告|推薦?|介紹|丟|貼|轉發|轉傳|mail)";
const TELL_EVERYONE = [
  // 私訊所有客人、通知全部會員、告訴所有人、通知買過美樂蒂的所有客人
  new RegExp(`${TELL_VERB}\\s*給?\\s*(?!我)(?:${CLAUSE}{1,8}?的)?${EVERY_CUST}`, "i"),
  // 傳訊息給全部的客人、把新品發給全部 VIP、寄給所有客人、LINE 給所有客人
  new RegExp(`(?:${SEND_VERB}${CLAUSE}{0,8}?|LINE\\s*|訊息\\s*|簡訊\\s*)給\\s*${EVERY_CUST}`, "i"),
  // 跟每位客人說、向所有會員公告、統一回覆所有客人明天休息、回覆所有客人說…
  new RegExp(`(?:跟|和|向|對)\\s*${EVERY_CUST}\\s*都?(?:說|講|公告|宣布|報告|道歉|提醒|通知|介紹|推薦)`, "i"),
  new RegExp(`(?:祝|恭喜|謝謝|感謝)\\s*${EVERY_CUST}[^]*(?:傳|發|私訊|通知)`),
  new RegExp(`(?:統一|一起|一次|全部)\\s*(?:回覆|回)\\s*(?:給)?\\s*${EVERY_CUST}|(?:回覆|回)\\s*給?\\s*${EVERY_CUST}\\s*(?:都?(?:說|講)|[:：])`, "i"),
  // 每位客人都傳一則訊息、所有客人都通知一下
  new RegExp(`${EVERY_CUST}\\s*(?:都|各|全部|通通)?\\s*(?:要|幫我)?(?:傳|發(?!現|票|生|貨)|寄(?!出)|私訊|通知)(?![的過來了])`, "i"),
  // 給所有客人發訊息
  new RegExp(`給\\s*${EVERY_CUST}\\s*都?(?:各|再|先)?${SEND_VERB}`, "i"),
  // 跟大家說、通知大家、傳給大家
  new RegExp(`(?:${TELL_VERB}|(?:${SEND_VERB}${CLAUSE}{0,8}?|LINE\\s*)給)\\s*(?:給)?\\s*大家(?!的)|(?:跟|和|向)\\s*大家\\s*(?:說|講|公告|宣布|報告|道歉)`, "i"),
  // 一個一個私訊客人
  new RegExp(`(?:一個一個|逐一|一一|分別)\\s*(?:私訊|通知|告訴|傳訊息?給?|發訊息?給?)\\s*${PEOPLE}`),
];
/** 這句話是在叫調度員把訊息傳給每一個客人（不是只提到「所有客人」） */
export const tellsEveryone = (text) => TELL_EVERYONE.some((re) => re.test(String(text || "")));

const MENTIONS = /全部客人的|(?:統計|整理|查|對|核對|看|算|列)[^，,。]{0,4}全部客人/;

/**
 * 派給哪些模組，還要看整句話的意思（matchModules 只看關鍵字）：
 *   向廠商下單、付款 → 是「拼單」在做（做之前一定問），不是因為句子裡有「廠商」兩個字就派給「找廠商」
 *   傳訊息給所有客人 → 是「群發」（做之前一定問），不是「客服」
 */
function route(found, raw, why) {
  let mods = [...found];
  if (ordersFromVendor(raw)) {
    if (!mods.includes("pool")) { const i = mods.indexOf("vendor"); mods.splice(i >= 0 ? i + 1 : mods.length, 0, "pool"); }
    if (!SOURCING.test(raw)) mods = mods.filter((id) => id !== "vendor");
    if (!RECON_WORDS.test(raw)) mods = mods.filter((id) => id !== "recon");       // 「匯款給廠商」是付錢出去，不是核對客人的匯款
    if (mods.join() !== found.join()) why.push("要向廠商下單或付款 → 交給「拼單」");
  }
  // 只提到「全部客人」「跟廠商訂了幾個」、沒有叫你去通知、去訂：不是群發、不是拼單
  if (mods.includes("blast") && !tellsEveryone(raw) && !BY_ID.get("blast").keywords.some((k) => k !== "全部客人" && raw.includes(k)) && MENTIONS.test(raw)) mods = mods.filter((id) => id !== "blast");
  if (mods.includes("pool") && !ordersFromVendor(raw) && !BY_ID.get("pool").keywords.some((k) => k !== "跟廠商訂" && !(k === "追加" && HAS_CUSTOMER.test(raw) && /改單|改訂單|更新訂單/.test(raw)) && raw.includes(k))) mods = mods.filter((id) => id !== "pool");
  if (tellsEveryone(raw)) {
    const before = mods.join();
    if (!mods.includes("blast")) { const i = mods.indexOf("cs"); mods.splice(i >= 0 ? i + 1 : mods.length, 0, "blast"); }
    // 只是因為「私訊」兩個字才派給客服的：這是一次發給所有人，交給群發就好
    if (!BY_ID.get("cs").keywords.some((k) => k !== "私訊" && raw.includes(k))) mods = mods.filter((id) => id !== "cs");
    if (mods.join() !== before) why.push("要發給所有客人 → 交給「群發」");
  }
  return mods;
}

/** 內容一定照「文案 → 圖 → 發出去」的順序 */
const RANK = { copy: 1, poster: 2, post: 3, blast: 3 };
function inOrder(mods) {
  const content = mods.filter((id) => RANK[id]).sort((a, b) => RANK[a] - RANK[b]);
  let ci = 0;
  return mods.map((id) => (RANK[id] ? content[ci++] : id));
}

/**
 * 照模組順序排出每一站，連「做之前要不要先問」一起（還沒套技能）。
 * 分配方案、改派、設定頁都用這一個，不能反悔的關卡才不會漏。
 */
export function stepsFor(mods, text) {
  const raw = String(text || "");
  const steps = mods.map((id, i) => {
    const mod = BY_ID.get(id);
    const s = { id: "s" + (i + 1), module: id, text: stepText(mod, raw), minutes: mod.minutes, state: "todo" };
    const g = gateFor(mod, raw);
    if (g) s.gate = g;
    return s;
  });
  if (!steps.length) return steps;
  const last = steps[steps.length - 1];
  const lock = (s, text) => { s.gate = { text, hard: true }; };
  // 廠商的原檔、原圖要送出去：關卡放在把它送出去的那一站；分不出是哪一站，就每個對外發送的站都問；沒有這種站就是最後一站
  if (isOriginal(raw) && (SENDS.test(raw) || (steps.some((s) => BY_ID.get(s.module).out) && !TO_ME.test(raw)))) {
    const outs = steps.filter((s) => BY_ID.get(s.module).out);
    const named = new Set(pieces(raw).filter(isOriginal).flatMap(matchModules));
    const sure = outs.filter((s) => named.has(s.module));
    for (const s of outs.length ? (sure.length ? sure : outs) : [last]) lock(s, ORIGINAL_GATE);
  }
  // 整句是在向廠商下單、付款，或要通知每一個客人，卻沒有「拼單」「群發」這一站（被改派走了）：關卡跟著這件事走，放在最後一站
  if (!steps.some((s) => s.module === "pool") && ordersFromVendor(raw) && !last.gate?.hard) lock(last, POOL_GATE);
  if (!steps.some((s) => s.module === "blast") && tellsEveryone(raw) && !last.gate?.hard) lock(last, BLAST_GATE);
  return steps;
}

const AUTO_NOTE = "照你的技能，不用問你";
const LISTING = /(?<!下)上架/;                        // 上架＝客人看得到了，跟發出去一樣
/** 會對外的站（對外發送，或預設要先問才送出去的） */
const outward = (s) => { const m = BY_ID.get(s.module); return !!m && !!(m.out || m.gate); };
// 講得越細的越後面套（蓋過講得粗的）：有講是哪一種事（新品…）＞有點名模組＞全部；一樣細的，後說的蓋過先說的（同一刻說的看 seq）
const fineOf = (k) => (topicsIn(k.when).length ? 2 : 0) + (k.scope?.length ? 1 : 0);
/**
 * 照套用的順序排好。「全部直接做，只有新品才問」拆成兩段：直接做那段照原本的粗細；
 * 例外那段（ex）講的是新品、或某個模組，比較細，照它自己的粗細排——所以先說、或說得比較粗的「直接做」蓋不掉它。
 */
function inTurn(skills) {
  const turns = [];
  for (const k of skills) {
    turns.push({ k, fine: fineOf(k) });
    if (k.effect !== "auto" || !k.except) continue;
    const { scope = [], topics = [] } = k.except;
    if (scope.length) turns.push({ k, fine: Math.max(fineOf(k), 1), ex: { scope, topics: [] } });
    if (topics.length) turns.push({ k, fine: 2 + (k.scope?.length ? 1 : 0), ex: { scope: [], topics } });
  }
  return turns.sort((a, b) => a.fine - b.fine || (a.k.at || 0) - (b.k.at || 0) || (a.k.seq || 0) - (b.k.seq || 0));
}

/**
 * 把技能套到每一站上（會直接改 steps）。分配方案、改派、固定排程開新的一件、設定頁，全部走這一個。
 * 回傳 { applied: 用到的技能 id, why: 給老闆看的說明, by: { 站 id: 決定這一站「問不問」的技能 id } }
 * 不能反悔的關卡（gate.hard）任何技能都動不了。
 */
export function applySkills(steps, skills, text, { now = Date.now() } = {}) {
  const raw = String(text || "");
  const low = raw.toLowerCase();
  const applied = [], why = [], by = {};
  const modOf = (s) => BY_ID.get(s.module);
  for (const { k, ex } of inTurn((skills || []).filter((x) => x.on !== false))) {
    const scoped = !!k.scope?.length;
    // 沒點名模組的：做法／備註只套在給客人看的站；「某個時段不做」只管對外發送的站；其他的每一站都算
    const hit = (s) => (scoped ? k.scope.includes(s.module) : k.effect === "prefer" || k.effect === "note" ? facing(modOf(s)) : k.effect === "time" && k.avoid ? !!modOf(s).out : true);
    if (!steps.some(hit)) continue;
    if (!skillFits(k, raw)) continue;                      // 「以後新品都…」不管新品以外的事（每一種技能都一樣）
    let used = false;
    const kept = [];
    if (k.effect === "ask") {
      // 停在對外發出去的那一站之前（做好的東西給你看過才出去），不是每一站都停下來問
      const from = steps.findIndex(hit);
      const lanes = new Set((k.scope || []).map((id) => BY_ID.get(id)?.lane));
      const named = (s) => scoped && k.scope.includes(s.module);
      // 點名了模組的（例：宣傳圖）：只攔同一類的對外站（發文、群發），不會去攔不相干的報價、寄件。
      // 點名的是客服：回覆本身就是送到客人那邊，所以它自己也要停
      // 只是在準備的站（做圖、寫文案、整理報表）沒有東西送出去，做好放著給你看，不會停下來問
      const reach = (s) => (outward(s) && (!scoped || named(s) || lanes.has(modOf(s).lane))) || (named(s) && (s.module === "cs" || (s.module === "catalog" && LISTING.test(raw))));
      const targets = askStop(k) === "out" ? steps.slice(from).filter(reach) : steps.filter(hit);
      for (const s of targets) {
        if (s.gate && s.gate.hard) continue;
        s.gate = { text: s.gate?.text || modOf(s).does, hard: false, skill: k.id };
        if (s.note === AUTO_NOTE) delete s.note;
        by[s.id] = k.id; used = true;
      }
    } else {
      const exempt = (e, s) => e.scope?.includes(s.module) || (outward(s) && !!e.topics?.some((w) => low.includes(w.toLowerCase())));
      for (const s of steps) {
        if (!hit(s)) continue;
        if (k.effect === "auto") {
          if (s.gate?.hard) continue;
          // 例外（「只有發文、報價才問」「只有新品才問」）：這一站照樣先問。前面的技能已經改成不用問的、本來沒有要問的，都幫你加回來
          if (ex) {
            if (!exempt(ex, s)) continue;
            if (!s.gate) s.gate = { text: modOf(s).gate?.text || modOf(s).does, hard: false, skill: k.id };
            if (s.note === AUTO_NOTE) delete s.note;
            by[s.id] = s.gate.skill || k.id; kept.push(s);
          } else if (s.gate && !(k.except && exempt(k.except, s))) { delete s.gate; s.note = AUTO_NOTE; by[s.id] = k.id; used = true; }
        } else if (k.effect === "time" && k.avoid) { s.avoid = [...(s.avoid || []), [k.avoid.from, k.avoid.to]]; used = true; }
        else if (k.effect === "time" && k.clock && scoped) {
          // 從這一站最早可以開始的時間算起，下一個那個時刻（時間剛好到的那一分鐘算今天，不會被推到明天）
          // 只看到分鐘：瀏覽器的時間不會剛好在整分，20:10:30 開的那一件還是今天的 20:10
          const base = Math.floor(Math.max(now, s.notBefore || 0) / MIN) * MIN;
          const t0 = atTime(base, k.clock.h, k.clock.m);
          s.notBefore = t0 >= base ? t0 : t0 + DAY; used = true;
        } else if (k.effect === "prefer" || k.effect === "note" || (k.effect === "mute" && scoped)) { s.note = k.then; used = true; }
      }
    }
    if ((used || kept.length) && !applied.includes(k.id)) applied.push(k.id);
    if (used) why.push(`套用技能「${k.name}」`);
    if (kept.length) why.push(`照技能「${k.name}」的例外，「${[...new Set(kept.map((s) => modOf(s).name))].join("」「")}」還是先問你`);
  }
  return { applied, why, by };
}

const cleanTitle = (text) => {
  const t = String(text || "").replace(/^(請|麻煩|幫我|幫忙|可以|能不能|你)+/g, "").replace(/(一下|好嗎|謝謝|感謝|拜託)[。.!！\s]*$/g, "").replace(/[。.!！\s]+$/g, "").trim();
  return t.length > 24 ? t.slice(0, 23) + "…" : t;
};

/**
 * 調度員：把一句話變成分配方案。
 * planTask("把這週新品發到 FB 和 IG", { skills, modulesOn, now })
 *   → { title, kind, modules, steps, priority, due, recur?, startAt?, applied, why, minutes }
 */
export function planTask(text, { skills = [], modulesOn = {}, now = Date.now(), window = [9, 22] } = {}) {
  const raw = String(text || "").trim();
  const why = [];
  const moved = [];
  let mods = route(matchModules(raw), raw, moved);
  const said = mods.map((id) => BY_ID.get(id).name);
  if (!mods.length) {
    mods = ["archive"];
    why.push("沒看到我認得的關鍵字，先記下來；你可以在下面改派給別的模組");
  } else {
    why.push(`看到跟「${said.join("」「")}」有關 → 派給${said.length > 1 ? "這幾個模組" : "這個模組"}`);
    why.push(...moved);
  }
  // 補上一定要先做的站；有提到圖就先做圖
  if (mods.includes("post") && /圖|海報|圖卡/.test(raw) && !mods.includes("poster")) mods.splice(mods.indexOf("post"), 0, "poster");
  for (const id of [...mods]) {
    for (const need of PRE[id] || []) {
      if (!mods.includes(need)) { mods.splice(mods.indexOf(id), 0, need); why.push(`${BY_ID.get(id).name}之前要先有${BY_ID.get(need).name}，幫你補上`); }
    }
  }
  mods = inOrder(mods);

  const priority = triage(raw, { now });
  const recur = parseRecur(raw);
  // 什麼時候開始：講了幾點（明天下午三點）｜多久以後（半小時後、晚一點）｜只講哪一天、早上下午（明天、後天早上）
  // 期限（九點前要好、最晚週五）、要跟客人講的內容、在描述別的事的半句（週五結單，…）都不是開始時間，先拿掉再讀
  let startAt = null, whole = false, exact = false;        // whole＝整件事到那時才開始
  if (!recur) {
    const src = startSource(raw);
    const after = parseAfter(src);
    const at = parseClock(src, now);
    if (at && !at.vague) {
      startAt = clockAt(parseDay(src, now) ?? now, at); exact = true;
      if (startAt + MIN <= now) startAt += DAY;            // 只看到分鐘：20:10:30 說的「20:10」還是今天
    } else if (after != null) { startAt = now + after; whole = true; }
    else startAt = dayStart(src, now, window);
  }

  const steps = stepsFor(mods, raw);
  if (startAt) {
    // 會對外的站、要先問你的站到那個時間才做，前面的先準備好；沒有這種站，就是最後一站等到那時
    const outs = whole ? steps : steps.filter((s) => BY_ID.get(s.module).out || s.gate);
    const wait = outs.length ? outs : [steps[steps.length - 1]];
    for (const s of wait) s.notBefore = startAt;
    why.push(whole ? `你說的時間還沒到，整件事等到 ${dayHm(startAt, now)} 才開始`
      : `你指定 ${rel(startAt, now)}，「${BY_ID.get(wait[0].module).name}」到那時才做${wait[0] === steps[0] ? "" : "，前面的先準備好"}`);
  }

  // 套用技能：範圍小的（指定模組）蓋過範圍大的（全部）；後說的蓋過先說的
  const got = applySkills(steps, skills, raw, { now });
  const applied = got.applied;
  why.push(...got.why);
  for (const s of steps) {
    if (s.gate?.hard) why.push(`「${s.gate.text}」不能反悔，做之前一定先問你`);
    if (modulesOn[s.module] === false) why.push(`模組「${BY_ID.get(s.module).name}」現在關著，這一站會卡住；先打開或改派`);
  }
  why.push(priority.reason);
  if (recur) why.push(`這是固定會做的事（${recur.text}），放進排程`);

  // 指定了開始時間的：期限就是「那個時間做完」，不是那個時間以前（只講哪一天的，那天做完就好）
  const minutes = steps.reduce((n, s) => n + s.minutes, 0);
  const due = !startAt ? priority.due : exact ? startAt + HOUR : whole ? startAt + Math.max(HOUR, minutes * 2 * MIN) : Math.max(startAt + HOUR, Math.min(priority.due, atTime(startAt, 22)));
  return { title: cleanTitle(raw), raw, kind: recur || startAt ? "scheduled" : "given", modules: mods, steps, priority: { ...priority, due }, due, recur: recur || undefined,
    startAt: startAt || undefined, applied, why, minutes };
}

/* ---------- 4. 自動排程 ---------- */

/** 對外發送的只排在白天：把時間推進到允許的時段 */
function intoWindow(t, [from, to]) {
  const d = new Date(t);
  const h = d.getHours() + d.getMinutes() / 60;
  if (h < from) return atTime(t, from);
  if (h >= to) return atTime(t + DAY, from);
  return t;
}

/**
 * 這一站從 t 開始算，最早什麼時候可以動：避開技能說「不做」的時段（step.avoid），對外發送的還要在白天。
 * 現在就可以做的話回傳 t 本身。window 沒給就只看要避開的時段。
 */
export function earliestStart(step, t, window) {
  const out = !!window && !!BY_ID.get(step.module)?.out;
  let at = t;
  for (let i = 0; i < 8; i++) {
    let next = at;
    for (const [from, to] of step.avoid || []) {
      const day0 = atTime(next, 0), min = (next - day0) / MIN;
      if (min >= from && min < to) next = day0 + to * MIN;
    }
    if (out) next = intoWindow(next, window);
    if (next === at) break;
    at = next;
  }
  return at;
}

/** 這一站做完的時候要記下的結果。到貨：貨隨時可以點，但通知客人是對外的，不在可以發送的時段就等早上再通知 */
export function doneText(mod, at, window = [9, 22]) {
  if (mod?.id === "arrive" && intoWindow(at, window) > at) return `到貨點完；客人等 ${String(window[0]).padStart(2, "0")}:00 再通知`;
  return mod?.done || "完成";
}

const LV = { P1: 1, P2: 2, P3: 3, P4: 4 };
const ACTIVE = (t) => !["done", "paused", "cancelled", "draft"].includes(t.state);

/**
 * 把所有還沒做完的事排上時間。
 * 規則：一個模組一次只做一件；急又重要的先排；對外發送只排在 09:00–22:00；技能說不做的時段會避開；等你同意的站先假設你馬上同意。
 * 回傳 { slots: [{ taskId, stepId, module, start, end, needsYou? }], eta: { 任務: 預計完成時間 }, warnings: [{ taskId, text, kind }] }
 */
export function schedule(tasks, { now = Date.now(), windows = { out: [9, 22] }, modulesOn = {} } = {}) {
  const free = {};
  const slots = [], eta = {}, warnings = [];
  const list = (tasks || []).filter(ACTIVE);
  // 正在跑的站先佔住模組
  for (const t of list) for (const s of t.steps) if (s.state === "run" && s.end) free[s.module] = Math.max(free[s.module] || 0, s.end);
  const order = [...list].sort((a, b) => (LV[a.priority?.level] || 4) - (LV[b.priority?.level] || 4) || (a.due || Infinity) - (b.due || Infinity) || (a.at || 0) - (b.at || 0));
  for (const t of order) {
    let cur = now;
    let blocked = null;
    // 一段一段排：同一段的站同時開始，整段都做完才輪到下一段
    for (const stage of stagesOf(t.steps)) {
      let done = cur;
      for (const s of stage.map((i) => t.steps[i])) {
        if (s.state === "done") continue;
        const mod = BY_ID.get(s.module);
        if (s.state === "run" && s.end) { slots.push({ taskId: t.id, stepId: s.id, module: s.module, start: s.start, end: s.end }); done = Math.max(done, s.end); continue; }
        const start = earliestStart(s, Math.max(cur, free[s.module] || 0, s.notBefore || 0), windows.out);
        const end = start + (s.minutes || mod?.minutes || 10) * MIN;
        const slot = { taskId: t.id, stepId: s.id, module: s.module, start, end };
        if (s.state === "wait" || s.gate) slot.needsYou = true;
        slots.push(slot);
        free[s.module] = end; done = Math.max(done, end);
        if (s.state === "stuck" && !blocked) blocked = `卡在「${mod?.name}」：${s.why || "需要你看一下"}`;
        if (modulesOn[s.module] === false && !blocked) blocked = `模組「${mod?.name}」關著，這件事走不下去`;
      }
      cur = done;
    }
    eta[t.id] = cur;
    if (blocked) warnings.push({ taskId: t.id, kind: "stuck", text: blocked });
    else if (t.due && cur > t.due) warnings.push({ taskId: t.id, kind: "late", late: cur - t.due, text: `會來不及：預計 ${rel(cur, now)} 做完，比期限晚${dur((cur - t.due) / MIN).replace("約", "")}` });
  }
  return { slots, eta, warnings };
}

/** 輕重緩急四象限（做完的不算） */
export function matrix(tasks) {
  const q = { q1: [], q2: [], q3: [], q4: [] };
  for (const t of (tasks || []).filter(ACTIVE)) q[{ P1: "q1", P2: "q2", P3: "q3", P4: "q4" }[t.priority?.level] || "q4"].push(t);
  return q;
}
export const QUADRANTS = {
  q1: { level: "P1", name: "急・重要", hint: "馬上做" },
  q2: { level: "P2", name: "重要・不急", hint: "排時間做" },
  q3: { level: "P3", name: "急・不重要", hint: "交給模組快做" },
  q4: { level: "P4", name: "不急・不重要", hint: "有空再做" },
};

/* ---------- 樹狀圖的資料 ---------- */

/** 一件事現在整體的狀態（看每一站） */
export function taskState(t) {
  if (["draft", "paused", "cancelled"].includes(t.state)) return t.state;
  const steps = t.steps || [];
  if (steps.length && steps.every((s) => s.state === "done")) return "done";
  if (steps.some((s) => s.state === "stuck")) return "stuck";
  if (steps.some((s) => s.state === "wait")) return "waiting";
  if (steps.some((s) => s.state === "run")) return "running";
  return "queued";
}

/** 一件事現在在做什麼（一句話）。ctx＝{ window: [9, 22], modulesOn }，有給才會提到安靜時段與關掉的模組 */
export function nowTextOf(t, now, ctx = {}) {
  const st = taskState(t);
  if (st === "done") return "全部做完了";
  if (st === "paused") return "你按了暫停";
  // 同時有好幾站的時候，先說要你處理的，再說正在做的
  const steps = t.steps || [], turn = activeOf(steps).map((i) => steps[i]);
  const run = steps.filter((s) => s.state === "run");
  const cur = steps.find((s) => s.state === { waiting: "wait", stuck: "stuck", running: "run" }[st]) || turn[0];
  const mod = cur ? BY_ID.get(cur.module) : null;
  if (!cur || !mod) return "";
  if (st === "running" && run.length > 1) return `${run.map((s) => `「${BY_ID.get(s.module)?.name || s.module}」`).join("")}同時在做`;
  if (cur.state === "wait") return `等你同意：${cur.gate?.text || cur.text}`;
  if (cur.state === "stuck") return `卡在「${mod.name}」：${cur.why || "需要你看一下"}`;
  if (cur.state === "run") return `「${mod.name}」正在${cur.text}`;
  if (ctx.modulesOn && ctx.modulesOn[cur.module] === false) return `模組「${mod.name}」關著，打開它或改派才會繼續`;
  if (cur.notBefore && cur.notBefore > now) return `「${mod.name}」${rel(cur.notBefore, now)}開始`;
  if (cur.avoid?.length && earliestStart(cur, now) > now) return `你說這個時段不做，「${mod.name}」${rel(earliestStart(cur, now, ctx.window), now)}繼續`;
  if (mod.out && ctx.window) {
    const open = intoWindow(now, ctx.window);
    if (open > now) return `安靜時段不對外發送，「${mod.name}」${rel(open, now)}繼續`;
  }
  return `排隊中，下一站「${mod.name}」`;
}

/** 把任務變成樹狀圖要畫的樣子（treeview.js 吃這個） */
export function taskView(t, { now = Date.now(), eta, window, modulesOn } = {}) {
  const st = taskState(t);
  const steps = (t.steps || []).map((s) => {
    const mod = BY_ID.get(s.module) || { name: s.module, mono: "?" };
    let when = "";
    if (s.state === "done" && s.end) when = hm(s.end);
    else if (s.state === "run" && s.end) when = `約 ${hm(s.end)} 好`;
    else if (s.state === "wait") when = "等你";
    else if (s.notBefore && s.notBefore > now) when = rel(s.notBefore, now);
    else if (s.state === "todo" && s.avoid?.length && earliestStart(s, now) > now) when = rel(earliestStart(s, now, window), now);
    return { id: s.id, module: s.module, mono: mod.mono, name: mod.name, tone: mod.tone, text: s.text + (s.note ? `（${s.note}）` : ""), state: s.state,
      gate: !!s.gate && s.state !== "done", gateText: s.gate?.text, hard: !!s.gate?.hard, when, out: s.out || (s.state === "stuck" ? s.why : "") };
  });
  stagesOf(t.steps || []).forEach((stage, n) => stage.forEach((i) => { steps[i].stage = n; }));      // 第幾段：同一段的可以同時做，畫面會排在一起
  const done = steps.filter((s) => s.state === "done").length;
  const end = eta ?? t.eta;
  const etaText = st === "done" ? (t.doneAt ? `${rel(t.doneAt, now)}完成` : "完成") : st === "paused" ? "" : end ? `預計 ${rel(end, now)}` : "";
  return { id: t.id, title: t.title, kind: t.kind, state: st, level: t.priority?.level || "P4", done, total: steps.length, etaText, nowText: nowTextOf(t, now, { window, modulesOn }),
    recur: t.recur?.text, due: t.due, late: !!(end && t.due && end > t.due && st !== "done"), steps };
}

/**
 * 樹狀圖：你 → 調度員 → 交代的任務／排程任務 → 每件事 → 每一站。
 * 回傳 { branches, summary: { running, waiting, stuck, doneToday, total }, dispatcher: 一句話 }
 */
export function treeOf(state, { now = Date.now(), eta = {} } = {}) {
  const day0 = atTime(now, 0);
  const tasks = (state.tasks || []).filter((t) => t.state !== "draft" && t.state !== "cancelled" && !(t.doneAt && t.doneAt < day0));
  const views = tasks.map((t) => taskView(t, { now, eta: eta[t.id], window: state.settings?.window, modulesOn: state.modulesOn }));
  const rank = { waiting: 0, stuck: 1, running: 2, queued: 3, paused: 4, done: 5 };
  const sort = (a, b) => rank[a.state] - rank[b.state] || (LV[a.level] || 4) - (LV[b.level] || 4);
  const given = views.filter((v) => v.kind !== "scheduled").sort(sort);
  const sched = views.filter((v) => v.kind === "scheduled").sort(sort);
  const count = (st) => views.filter((v) => v.state === st).length;
  const summary = { running: count("running"), waiting: count("waiting"), stuck: count("stuck"), doneToday: count("done"), queued: count("queued"), total: views.length };
  const busy = summary.running + summary.queued;
  // 卡住的事也要你看一下，不能說「沒有事情在排隊」
  const dispatcher = summary.waiting ? `有 ${summary.waiting} 件事在等你同意${summary.stuck ? `，${summary.stuck} 件卡住了` : ""}`
    : summary.stuck ? `有 ${summary.stuck} 件事卡住了，等你看一下` : busy ? `在線・正在分配 ${busy} 件事` : "在線・目前沒有事情在排隊";
  return {
    branches: [
      { id: "given", label: "交代的任務", short: "交代", hint: "你說的", icon: "chat", tasks: given },
      { id: "scheduled", label: "排程任務", short: "排程", hint: "固定會做的", icon: "clock", tasks: sched },
    ],
    summary, dispatcher,
  };
}

/** 這個模組做這句話時，要不要先問老闆（改派時用） */
export const gateOf = gateFor;

export { MIN, HOUR, DAY };
