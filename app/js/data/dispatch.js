// ZOARÉ 調度台 — 調度員的腦袋（純函式，不存資料、不碰畫面）
// 1. 認得「以後都…」→ 存成技能      detectSkill
// 2. 一句話 → 派給哪些模組、照什麼順序  planTask
// 3. 輕重緩急                          triage
// 4. 自動排時間、算會不會來不及         schedule
// 示範版用關鍵字判斷；接上正式的 AI 之後換掉這個檔，畫面不用動。

import { hm, rel, dur } from "../core/format.js";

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

/** 讀出「幾點」：早上九點、晚上8點半、20:10 → { h, m } */
export function parseClock(text) {
  const t = String(text || "");
  let m = t.match(/(\d{1,2})[:：](\d{2})/);
  if (m && +m[1] < 24 && +m[2] < 60) return { h: +m[1], m: +m[2] };
  m = t.match(new RegExp(`(凌晨|清晨|早上|上午|中午|下午|傍晚|晚上|今晚|明早|明晚|半夜)?\\s*${NUM}\\s*點(半|${NUM}分?)?`));
  if (m) {
    let h = cnToInt(m[2]);
    if (!(h >= 0 && h <= 24)) return null;
    const part = m[1] || "";
    if (/下午|傍晚|晚上|今晚|明晚/.test(part) && h < 12) h += 12;
    if (/中午/.test(part) && h < 11) h += 12;
    if (!part && h >= 1 && h <= 6) h += 12;                 // 沒說上午下午的「三點」當下午
    let min = 0;
    if (m[3] === "半") min = 30; else if (m[4]) min = cnToInt(m[4]) || 0;
    return { h: h % 24, m: min };
  }
  if (/早上|上午|明早/.test(t)) return { h: 9, m: 0, vague: true };
  if (/中午/.test(t)) return { h: 12, m: 0, vague: true };
  if (/下午/.test(t)) return { h: 15, m: 0, vague: true };
  if (/晚上|今晚|明晚/.test(t)) return { h: 20, m: 0, vague: true };
  return null;
}

const WEEK = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 };
const WEEK_NAME = ["日", "一", "二", "三", "四", "五", "六"];
const atTime = (t, h, m = 0) => { const d = new Date(t); d.setHours(h, m, 0, 0); return d.getTime(); };

/** 讀出「哪一天」：今天、明天、後天、週五、月底 → 那天 0 點的時間；沒說就是 null */
function parseDay(text, now) {
  const t = String(text || "");
  const day0 = atTime(now, 0);
  if (/今天|今日|今晚|等一下|等下/.test(t)) return day0;
  if (/明天|明早|明晚|明日/.test(t)) return day0 + DAY;
  if (/後天/.test(t)) return day0 + 2 * DAY;
  let m = t.match(/(下)?(?:週|周|星期|禮拜)([日天一二三四五六])/);
  if (m) {
    const want = WEEK[m[2]], cur = new Date(now).getDay();
    let add = (want - cur + 7) % 7;
    if (m[1]) add += 7;
    return day0 + add * DAY;
  }
  if (/這週|本週|這周|本周|這禮拜/.test(t)) return day0 + ((7 - new Date(now).getDay()) % 7) * DAY;
  if (/月底/.test(t)) { const d = new Date(now); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getTime(); }
  m = t.match(/(\d{1,2})\/(\d{1,2})/);
  if (m) { const d = new Date(now); let x = new Date(d.getFullYear(), +m[1] - 1, +m[2]).getTime(); if (x < day0 - DAY) x = new Date(d.getFullYear() + 1, +m[1] - 1, +m[2]).getTime(); return x; }
  return null;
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

const URGENT = /馬上|立刻|立即|現在就|趕快|盡快|儘快|ASAP|很急|急件|緊急|來不及|等不及|在催|催了/i;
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
  const clock = parseClock(t);
  const isDeadline = /前|以前|之前|內|截止|期限/.test(t);
  let due = null;
  if (day != null) {
    due = clock ? atTime(day, clock.h, clock.m) : atTime(day, day === atTime(now, 0) ? 22 : 18);
    if (due < now) due = now + 2 * HOUR;
  } else if (clock && !clock.vague) {
    due = atTime(now, clock.h, clock.m);
    if (due < now) due += DAY;
  }
  const hot = URGENT.test(t);
  if (hot && (due == null || due - now > 2 * HOUR)) due = now + HOUR;
  const urgent = hot || (due != null && due - now <= DAY);
  const important = IMPORTANT.test(t);
  const level = urgent && important ? "P1" : important ? "P2" : urgent ? "P3" : "P4";
  if (due == null) due = now + { P1: 2 * HOUR, P2: DAY, P3: 6 * HOUR, P4: 3 * DAY }[level];
  const why = [];
  if (hot) why.push("你說要快");
  else if (urgent) why.push(isDeadline ? "期限在一天內" : "時間在一天內");
  if (MONEY.test(t)) why.push("跟錢有關");
  else if (CUSTOMER.test(t)) why.push("客人在等");
  else if (important) why.push("影響訂單或出貨");
  const tail = { P1: "急又重要，排最前面", P2: "重要但不趕，排好時間做", P3: "急但影響不大，交給模組快做", P4: "不急，有空檔再做" }[level];
  return { level, urgent, important, reason: (why.length ? why.join("、") + " → " : "") + tail, due };
}

/* ---------- 1. 認得「以後都…」 ---------- */

const STRONG = /以後|往後|今後|從現在起|從今天起|從現在開始|一律|凡是|記住|不要再|別再|不用再/;
const PAIRS = [/每次.*(都|要|先|就)/, /只要.*就/, /之後.*都/, /下次.*(都|要|記得|直接|先)/, /固定.*(都|在|用)/];
const ASK = /先(給我看|問我|讓我看|跟我確認|經過我|等我)|要(問我|我同意|我確認|先問|經過我)|給我(看過|確認|過目)|等我(同意|確認|看過)/;
const AUTO = /不(用|要|必)(再)?(問|等我|確認)|直接(做|發|處理|回|寄|排)|全部同意|自己決定|不用(等我|經過我)/;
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

/**
 * 這句話是不是一條「以後都照這樣做」的規則。是的話回傳技能（還沒存），不是就回 null。
 * effect：ask 要先問我｜auto 不用問直接做｜time 固定時間｜mute 不要通知｜prefer 做法偏好｜note 備註
 */
export function detectSkill(text) {
  const raw = String(text || "").trim();
  if (raw.length < 4) return null;
  if (!STRONG.test(raw) && !PAIRS.some((re) => re.test(raw))) return null;
  let when = "", then = raw;
  let m = raw.match(/^(.*?)(以後|往後|今後|從現在起|從今天起|從現在開始|之後|下次|每次|只要|凡是)(.*?)(都要|都先|都|就要|就|一律|要先|要|先)(.+)$/);
  if (m) {
    when = (m[1] + m[3]).replace(/^[，,、\s]+|[，,、\s]+$/g, "");
    then = (/先/.test(m[4]) ? "先" : "") + m[5].replace(/^[，,、\s]+/, "");
  } else {
    m = raw.match(/^(.*?)(不要再|別再|不用再)(.+)$/);
    if (m) { when = m[1].replace(/以後|往後|今後|記住|[，,、\s]+$/g, "").trim(); then = m[2] + m[3]; }
    else then = raw.replace(/^(記住|以後|往後|今後|從現在起|一律|凡是)[，,、\s]*/, "");
  }
  then = then.replace(/[。.!！\s]+$/g, "");
  // 「…，只有／除了付款、群發才問」後面那段是例外，不是這條技能要管的模組
  const scope = matchModules(raw.split(/[，,。；;\s]*(?:只有|除了|但是|但|不過)/)[0] || raw);
  const effect = ASK.test(raw) ? "ask" : AUTO.test(raw) ? "auto" : MUTE.test(raw) ? "mute" : parseClock(raw) || parseRecur(raw) ? "time" : /用|改|優先|找|選|放|加|附/.test(then) ? "prefer" : "note";
  const name = (when && when.length <= 8 ? when + "：" : "") + then;
  return { name: name.length > 22 ? name.slice(0, 21) + "…" : name, when: when || "每次", then, scope, effect, raw, clock: parseClock(raw) || undefined };
}

/** 這一站「要不要先問」可以被技能改的（對外、又不是不能反悔的） */
const askable = (m) => !!m && !!(m.out || m.gate) && !m.gate?.hard;

/**
 * 這條技能跟這個模組有沒有關係：
 *   scoped 專門管它｜all 所有模組都適用｜out 對外發出去的站都適用｜via 點名的是別的模組，但東西要從這一站發出去｜null 沒關係
 * 沒點名模組的「先問我」只會停在對外的站（發文、寄件、報價…），不會去管只是在準備的站。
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
  return "all";
}

/**
 * 這個模組平常是「先問你」還是「直接做」，是哪一條技能決定的；另外列出例外（例：新品還是先問、有宣傳圖的還是先問）。
 * 跟 planTask 套用技能的順序一樣，設定頁用它，才不會畫面說一套、調度員做一套。
 */
export function askStateOf(skills, moduleId) {
  const m = BY_ID.get(moduleId);
  const on = (skills || []).filter((k) => k.on !== false && (k.effect === "ask" || k.effect === "auto"));
  const fine = (k) => (k.scope?.length ? 1 : 0);
  let st = { auto: !m?.gate, skill: null };
  const direct = on.filter((k) => !topicsIn(k.when).length && ["scoped", "all", "out"].includes(skillTouches(k, moduleId)));
  for (const k of direct.sort((a, b) => fine(a) - fine(b) || (a.at || 0) - (b.at || 0))) st = { auto: k.effect === "auto", skill: k };
  const except = [];
  for (const k of on) {
    const how = skillTouches(k, moduleId);
    if (!how || (k.effect === "auto") === st.auto) continue;
    if (how === "via") except.push({ skill: k, auto: false, label: `有${k.scope.map((id) => BY_ID.get(id)?.name).filter(Boolean).join("、")}的` });
    else if (topicsIn(k.when).length) except.push({ skill: k, auto: k.effect === "auto", label: topicsIn(k.when).join("、") });
  }
  return { ...st, except };
}

/** 這條技能實際上會怎麼樣（給畫面用的一句話） */
export function effectHint(skill) {
  const e = EFFECTS[skill?.effect] || EFFECTS.note;
  if (skill?.effect !== "ask") return e.hint;
  return askStop(skill) === "out" ? "東西做好、要發出去之前，會停下來等你同意" : "這個模組動手之前，會停下來等你同意";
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
  if ((mod.id === "vendor" || mod.id === "catalog" || mod.id === "cs") && /原檔/.test(text) && /傳|寄|給|外/.test(text)) return { text: "把廠商原檔傳出去", hard: true };
  if (mod.id === "recon" && /退款|付款給|匯給/.test(text)) return { text: "付款／退款", hard: true };
  return mod.gate ? { ...mod.gate } : null;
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
export function planTask(text, { skills = [], modulesOn = {}, now = Date.now() } = {}) {
  const raw = String(text || "").trim();
  const why = [];
  let mods = matchModules(raw);
  const said = mods.map((id) => BY_ID.get(id).name);
  if (!mods.length) {
    mods = ["archive"];
    why.push("沒看到我認得的關鍵字，先記下來；你可以在下面改派給別的模組");
  } else {
    why.push(`看到跟「${said.join("」「")}」有關 → 派給${said.length > 1 ? "這幾個模組" : "這個模組"}`);
  }
  // 補上一定要先做的站；有提到圖就先做圖
  if (mods.includes("post") && /圖|海報|圖卡/.test(raw) && !mods.includes("poster")) mods.splice(mods.indexOf("post"), 0, "poster");
  for (const id of [...mods]) {
    for (const need of PRE[id] || []) {
      if (!mods.includes(need)) { mods.splice(mods.indexOf(id), 0, need); why.push(`${BY_ID.get(id).name}之前要先有${BY_ID.get(need).name}，幫你補上`); }
    }
  }
  // 內容一定照「文案 → 圖 → 發出去」的順序
  const rank = { copy: 1, poster: 2, post: 3, blast: 3 };
  const content = mods.filter((id) => rank[id]).sort((a, b) => rank[a] - rank[b]);
  let ci = 0;
  mods = mods.map((id) => (rank[id] ? content[ci++] : id));

  const priority = triage(raw, { now });
  const recur = parseRecur(raw);
  const clock = parseClock(raw);
  const day = parseDay(raw, now);
  const isDeadline = /前|以前|之前|內|截止|期限/.test(raw);
  let startAt = null;
  if (!recur && !isDeadline && clock && !clock.vague) {
    startAt = atTime(day ?? now, clock.h, clock.m);
    if (startAt < now) startAt += DAY;
  }

  let steps = mods.map((id, i) => {
    const mod = BY_ID.get(id);
    const s = { id: "s" + (i + 1), module: id, text: stepText(mod, raw), minutes: mod.minutes, state: "todo" };
    const g = gateFor(mod, raw);
    if (g) s.gate = g;
    return s;
  });
  // 指定時間的：最後一個「對外發送」的站到那個時間才做
  if (startAt) {
    const last = [...steps].reverse().find((s) => BY_ID.get(s.module).out) || steps[steps.length - 1];
    last.notBefore = startAt;
    why.push(`你指定 ${rel(startAt, now)}，「${BY_ID.get(last.module).name}」到那時才做，前面的先準備好`);
  }

  // 套用技能：範圍小的（指定模組）蓋過範圍大的（全部）；後存的蓋過先存的
  const applied = [];
  // 講得越細的越後面套（蓋過講得粗的）：有講是哪一種事（新品…）＞有點名模組＞全部；一樣細的，後存的蓋過先存的
  const fine = (k) => (topicsIn(k.when).length ? 2 : 0) + (k.scope?.length ? 1 : 0);
  const active = skills.filter((k) => k.on !== false).sort((a, b) => fine(a) - fine(b) || (a.at || 0) - (b.at || 0));
  const outward = (s) => { const m = BY_ID.get(s.module); return !!(m.out || m.gate); };   // 會對外的站
  for (const k of active) {
    const hit = (s) => !k.scope?.length || k.scope.includes(s.module);
    if (!steps.some(hit)) continue;
    const strict = k.effect === "ask" || k.effect === "auto" || k.effect === "time";
    if (strict && !skillFits(k, raw)) continue;            // 「以後新品都…」不管新品以外的事
    let used = false;
    if (k.effect === "ask") {
      // 停在對外發出去的那一站之前（做好的東西給你看過才出去），不是每一站都停下來問
      const from = steps.findIndex(hit);
      const lanes = new Set((k.scope || []).map((id) => BY_ID.get(id)?.lane));
      // 點名了模組的（例：宣傳圖）：只攔同一類的對外站（發文、群發），不會去攔不相干的報價、寄件
      const reach = (s) => outward(s) && (!k.scope?.length || k.scope.includes(s.module) || lanes.has(BY_ID.get(s.module).lane));
      const targets = askStop(k) === "out" ? steps.slice(from).filter(reach) : steps.filter(hit);
      for (const s of targets) {
        if (s.gate && s.gate.hard) continue;
        s.gate = { text: s.gate?.text || BY_ID.get(s.module).does, hard: false, skill: k.id }; delete s.note; used = true;
      }
    } else {
      for (const s of steps) {
        if (!hit(s)) continue;
        if (k.effect === "auto" && s.gate && !s.gate.hard) { delete s.gate; s.note = "照你的技能，不用問你"; used = true; }
        else if (k.effect === "time" && k.clock && k.scope?.length) { const t0 = atTime(now, k.clock.h, k.clock.m); s.notBefore = Math.max(s.notBefore || 0, t0 > now ? t0 : t0 + DAY); used = true; }
        else if ((k.effect === "prefer" || k.effect === "note" || k.effect === "mute") && k.scope?.length) { s.note = k.then; used = true; }
      }
    }
    if (used) { applied.push(k.id); why.push(`套用技能「${k.name}」`); }
  }
  for (const s of steps) {
    if (s.gate?.hard) why.push(`「${s.gate.text}」不能反悔，做之前一定先問你`);
    if (modulesOn[s.module] === false) why.push(`模組「${BY_ID.get(s.module).name}」現在關著，這一站會卡住；先打開或改派`);
  }
  why.push(priority.reason);
  if (recur) why.push(`這是固定會做的事（${recur.text}），放進排程`);

  // 指定了開始時間的：期限就是「那個時間做完」，不是那個時間以前
  const due = startAt ? startAt + HOUR : priority.due;
  return { title: cleanTitle(raw), raw, kind: recur || startAt ? "scheduled" : "given", modules: mods, steps, priority: { ...priority, due }, due, recur: recur || undefined,
    startAt: startAt || undefined, applied, why, minutes: steps.reduce((n, s) => n + s.minutes, 0) };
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

const LV = { P1: 1, P2: 2, P3: 3, P4: 4 };
const ACTIVE = (t) => !["done", "paused", "cancelled", "draft"].includes(t.state);

/**
 * 把所有還沒做完的事排上時間。
 * 規則：一個模組一次只做一件；急又重要的先排；對外發送只排在 09:00–22:00；等你同意的站先假設你馬上同意。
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
    for (const s of t.steps) {
      if (s.state === "done") continue;
      const mod = BY_ID.get(s.module);
      if (s.state === "run" && s.end) { slots.push({ taskId: t.id, stepId: s.id, module: s.module, start: s.start, end: s.end }); cur = Math.max(cur, s.end); continue; }
      let start = Math.max(cur, free[s.module] || 0, s.notBefore || 0);
      if (mod?.out) start = intoWindow(start, windows.out);
      const end = start + (s.minutes || mod?.minutes || 10) * MIN;
      const slot = { taskId: t.id, stepId: s.id, module: s.module, start, end };
      if (s.state === "wait" || s.gate) slot.needsYou = true;
      slots.push(slot);
      free[s.module] = end; cur = end;
      if (s.state === "stuck" && !blocked) blocked = `卡在「${mod?.name}」：${s.why || "需要你看一下"}`;
      if (modulesOn[s.module] === false && !blocked) blocked = `模組「${mod?.name}」關著，這件事走不下去`;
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
  const cur = (t.steps || []).find((s) => s.state !== "done");
  const mod = cur ? BY_ID.get(cur.module) : null;
  if (st === "done") return "全部做完了";
  if (st === "paused") return "你按了暫停";
  if (!cur || !mod) return "";
  if (cur.state === "wait") return `等你同意：${cur.gate?.text || cur.text}`;
  if (cur.state === "stuck") return `卡在「${mod.name}」：${cur.why || "需要你看一下"}`;
  if (cur.state === "run") return `「${mod.name}」正在${cur.text}`;
  if (ctx.modulesOn && ctx.modulesOn[cur.module] === false) return `模組「${mod.name}」關著，打開它或改派才會繼續`;
  if (cur.notBefore && cur.notBefore > now) return `「${mod.name}」${rel(cur.notBefore, now)}開始`;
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
    return { id: s.id, module: s.module, mono: mod.mono, name: mod.name, tone: mod.tone, text: s.text + (s.note ? `（${s.note}）` : ""), state: s.state,
      gate: !!s.gate && s.state !== "done", gateText: s.gate?.text, hard: !!s.gate?.hard, when, out: s.out || (s.state === "stuck" ? s.why : "") };
  });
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
  const dispatcher = summary.waiting ? `有 ${summary.waiting} 件事在等你同意` : busy ? `在線・正在分配 ${busy} 件事` : "在線・目前沒有事情在排隊";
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
