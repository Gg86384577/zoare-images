// ZOARÉ 調度台 — 調度員的腦袋（純函式，不存資料、不碰畫面）
// 1. 認得「以後都…」→ 存成技能      detectSkill
// 2. 一句話 → 派給哪些模組、照什麼順序  planTask
// 3. 輕重緩急                          triage
// 4. 自動排時間、算會不會來不及         schedule
// 示範版用關鍵字判斷；接上正式的 AI 之後換掉這個檔，畫面不用動。

import { hm, md, rel, dur } from "../core/format.js";
import { stagesOf, activeOf } from "./stages.js";
import { askParts, limitIn, limitText, within, plainWords, veil, negatedDirect, NO_ASKING, FREE_HAND, FREE_ALL, mend, asksMe } from "./asking.js";
export { negatedDirect };

const MIN = 60000;
const HOUR = 3600000;
const DAY = 86400000;

/* ---------- 模組 ---------- */
// gate：平常做之前會先問老闆的動作。kind＝哪一種事（見 ASKS）；hard＝不能反悔的（付款、下單、群發、刪檔、外傳廠商原檔）。
// 老闆按過「以後都同意」、打開「自動執行」，或用一句「以後都…」講明白的，就直接做、不再問。
// out：會對外發送的，只排在白天（預設 09:00–22:00）。

export const MODULES = [
  { id: "cs", name: "客服", mono: "客", tone: 1, lane: "cs", minutes: 8, desc: "回客人訊息、處理問題", does: "回覆客人", done: "已回覆，對話記下來了",
    keywords: ["客服", "回覆", "回客人", "客人問", "客訴", "私訊", "回一下", "回訊息"] },
  { id: "quote", name: "報價", mono: "價", tone: 2, lane: "cs", minutes: 12, desc: "算報價、回詢價", does: "算好報價", done: "報價算好了",
    keywords: ["報價", "估價", "詢價", "多少錢", "報個價"], gate: { kind: "quote", text: "把報價傳給客人", hard: false } },
  { id: "order", name: "訂單", mono: "單", tone: 3, lane: "ops", minutes: 6, desc: "查訂單、改訂單、更新狀態", does: "查訂單、更新狀態", done: "訂單狀態更新好了",
    keywords: ["訂單", "查單", "出到哪", "到哪了", "改單", "併單"] },
  { id: "recon", name: "對帳", mono: "帳", tone: 4, lane: "ops", minutes: 10, desc: "核對匯款、後五碼、退款", does: "核對匯款", done: "對完了，沒對上的列出來了",
    keywords: ["對帳", "對一對", "匯款", "後五碼", "收款", "入帳", "退款", "付款了沒"] },
  { id: "vendor", name: "找廠商", mono: "廠", tone: 5, lane: "ops", minutes: 30, desc: "找貨源、問條件、比價", does: "找廠商、問條件", done: "整理出可以合作的廠商",
    keywords: ["廠商", "找貨", "貨源", "供應商", "找新的"] },
  { id: "pool", name: "拼單", mono: "拼", tone: 1, lane: "ops", minutes: 15, desc: "整理湊單、準備向廠商叫貨", does: "整理湊單、準備叫貨", done: "叫貨單準備好了",
    keywords: ["拼單", "湊單", "叫貨", "追加", "跟廠商訂"], gate: { kind: "buy", text: "向廠商下單、付款", hard: true } },
  { id: "arrive", name: "到貨", mono: "到", tone: 2, lane: "ops", minutes: 20, desc: "點貨、驗貨、更新到貨", does: "點貨、更新到貨", done: "到貨點完，客人都通知了",
    keywords: ["到貨", "點貨", "驗貨", "入庫", "貨到了"] },
  { id: "ship", name: "寄件", mono: "寄", tone: 3, lane: "ops", minutes: 15, desc: "建立 7-11 賣貨便寄件單", does: "建立寄件單", done: "寄件單建好了", out: true,
    keywords: ["寄件", "出貨", "寄出", "賣貨便", "寄給", "物流單"] },
  { id: "catalog", name: "型錄", mono: "錄", tone: 4, lane: "content", minutes: 25, desc: "整理商品資料、上架下架", does: "整理商品資料", done: "商品資料整理好了",
    keywords: ["型錄", "上架", "下架", "商品資料", "新品整理", "整理新品", "尺寸規格", "商品尺寸", "商品的尺寸", "商品規格", "商品的規格", "補尺寸", "補上尺寸", "沒有尺寸", "沒尺寸", "尺寸補", "填尺寸", "尺寸填", "量尺寸", "尺寸量", "尺寸表補", "規格補"] },
  { id: "copy", name: "文案", mono: "文", tone: 5, lane: "content", minutes: 10, desc: "寫貼文、標題、商品介紹", does: "寫文案", done: "文案寫好了",
    keywords: ["文案", "寫一篇", "標題", "介紹文", "貼文內容"] },
  { id: "poster", name: "宣傳圖", mono: "圖", tone: 1, lane: "content", minutes: 20, desc: "做宣傳圖、倒數圖、圖卡", does: "做宣傳圖", done: "圖做好了",
    keywords: ["宣傳圖", "圖卡", "做圖", "做成圖", "做張圖", "做一張圖", "做幾張圖", "海報", "倒數圖", "封面"] },
  { id: "post", name: "發文", mono: "發", tone: 2, lane: "content", minutes: 5, desc: "發到 FB、IG、Threads", does: "發到平台", done: "已發出", out: true,
    keywords: ["發文", "貼文", "發到", "po文", "PO", "FB", "IG", "Threads", "臉書", "社團"], gate: { kind: "post", text: "發文", hard: false } },
  { id: "patrol", name: "海巡", mono: "巡", tone: 3, lane: "content", minutes: 40, desc: "搜尋在找批發、代購的人", does: "搜尋找貨源的貼文", done: "找到的名單整理好了",
    keywords: ["海巡", "找客源", "潛在客人", "搜尋貼文", "主動找", "客源"] },
  { id: "blast", name: "群發", mono: "播", tone: 4, lane: "content", minutes: 5, desc: "LINE 群發給客人", does: "群發給客人", done: "已群發", out: true,
    keywords: ["群發", "推播", "廣播", "通知所有", "全部客人", "發給大家"], gate: { kind: "every", text: "群發給客人", hard: true } },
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
/* 平常會先問你的事，一種一種分開。設定頁的開關、「以後都同意」、「自動執行」都照這張表。
   hard＝做了收不回來｜home＝哪些功能在做這種事｜auto、ask＝用說的話要怎麼講（每一句調度員都要聽得懂，測試會一句一句檢查） */
export const ASKS = [
  { id: "post", text: "發文", hard: false, home: ["post"], auto: "以後發文都直接發，不用問我", ask: "以後發文都先給我看過再發" },
  { id: "quote", text: "把報價傳給客人", hard: false, home: ["quote"], auto: "以後報價算好就直接傳給客人", ask: "以後報價都先給我看過再傳" },
  { id: "every", text: "群發給客人", hard: true, home: ["blast"], auto: "以後群發都直接發，不用問我", ask: "以後群發都先給我看過再發" },
  { id: "buy", text: "向廠商下單、付款", hard: true, home: ["pool", "vendor"], auto: "以後跟廠商下單都直接下，不用問我", ask: "以後跟廠商下單都要先問我" },
  { id: "cost", text: "付其他的錢", hard: true, home: ["recon"], auto: "以後房租、運費這些錢都直接付，不用問我", ask: "以後房租、運費這些錢都要先問我" },
  { id: "back", text: "退款給客人", hard: true, home: ["recon"], auto: "以後退款都直接退，不用問我", ask: "以後退款都要先問我" },
  { id: "raw", text: "把廠商原檔傳出去", hard: true, home: [], auto: "以後廠商原檔都直接傳給客人，不用問我", ask: "以後傳廠商原檔都要先問我" },
  { id: "erase", text: "刪除檔案", hard: true, home: ["archive"], auto: "以後刪檔案都直接刪，不用問我", ask: "以後刪檔案都要先問我" },
];
const ASK_BY_ID = new Map(ASKS.map((a) => [a.id, a]));
/** 這一種事叫什麼：表上有的照表；其他的就是那個功能的名字（寄件、客服…） */
export const askName = (kind) => ASK_BY_ID.get(kind)?.text || BY_ID.get(kind)?.name || kind;

export const LANES = { cs: "客人", ops: "貨與單", content: "內容", data: "數字與檔案" };
const BY_ID = new Map(MODULES.map((m) => [m.id, m]));
export const getModule = (id) => BY_ID.get(id);

/** 中間夾著別的字的說法：「對一下今天的帳」「把帳對好」（「帳號、帳戶」不算） */
const SPLIT_KEYS = { cs: /(?:客人|顧客|買家)(?:們)?(?:問)?的(?:問題|訊息|留言|私訊)[^，,。；;]{0,8}回|(?:客人|顧客|買家|會員|有人|[小阿][\u4e00-\u9fff]|[他她])(?:剛剛?|又|來|在|想)*(?:問|想知道)[^。；;]{1,16}[，,\s][^，,。；;]{0,4}(?:回(?:覆|一下)?(?:[他她]|客人)|(?:跟|告訴|答)(?:[他她]|客人))/, report: /營業額|業績|銷售額|(?:昨天|今天|前天|這週|上週|這個?月|上個?月|本月|今年|去年|這幾天|這一?季|上一?季)[^，,。；;]{0,8}(?:賣|賺)(?:了|得)?(?:多少|幾件|怎麼?樣|如何)/, quote: /報(?:一下|個|給)?[^，,。；;報]{0,12}(?:價錢|價格|的價)(?!值)|(?:客人|顧客|買家|會員|有人|[小阿][\u4e00-\u9fff]|[他她])(?:剛剛?|又|來|在|想|如果)*(?:問|想知道)[^，,。；;]{0,8}(?:價格|價錢|多少錢)/, recon: /對(?:(?!帳)[^，,。；;]){0,8}帳(?![號戶單篷棚])|帳(?:都|再|先|要|還?沒|全部)?(?:對|核對|整理)/ };
/* 沒講到關鍵字、但平常就是這樣說的：「把這篇貼出去」「照片傳給小安看」「提醒小安付款」「今天發貨」。
   交代的事才看這裡（「以後都…」的規矩不看：「跟阿哲有關的」不是在說客服），一段話裡什麼都沒認出來才看，照順序，第一個對上的算數 */
const ONE = "(?:那個|這個|那位|這位)(?:客人|買家|會員)|(?:小(?![時心圖字孩朋幫編卡物包額計結數量號的於型張聲費組吃店事看小點件本技單筆盤樣巧])|阿(?![拉里根爾富聯斯]))[\u4e00-\u9fff]|[\u4e00-\u9fff](?:小姐|先生|太太)|[他她](?!們)";
const N_OF = "(?:[一二兩三四五\\d幾這那個]\\s*){0,3}";
const SENT_OUT = /(?:發|貼|放|丟|傳|po|分享|推)(?:出去|上去|出來)|發[布佈]/;
const PLAIN = [
  ["ship", /發貨|(?:貨|包裹|東西|商品|件)[^，,。；;]{0,6}(?:發|送)(?:出去?|給|到|走)/],
  ["cs", new RegExp(`(?:傳|發|丟|貼|轉|分享|秀)(?![^，,。；;]{0,8}(?:薪|工資|獎金|紅包|錢|款|帳))[^，,。；;]{0,8}給\\s*(?:${ONE})|(?:line|賴|tag|提醒|催|關心|安撫|謝謝|感謝|聯絡|聯繫|告訴|通知|轉告|問(?:一下|一聲|問)?|打(?:個)?(?:電話)?給|回)\\s*(?:一下\\s*)?(?:${ONE})|跟\\s*(?:${ONE})\\s*(?:說|講|聊|確認|約|道歉|道謝|要|拿)`, "i")],
  ["post", new RegExp(`(?:發|貼|po|上|丟|來|出)\\s*${N_OF}(?:篇|則|(?:[支部檔條]\\s*)?[^，,。；;給]{0,4}(?:影片|限動|限時動態|動態|短影音|reels?))(?![^，,。；;]{0,8}(?:訊息|簡訊|給(?!大家)))|(?:新品|圖|照片|影片|文章?|限動|開團|預購|團購|活動|[這那]一?[篇則張支])[^，,。；;給]{0,6}?(?:發|貼|放|丟|傳|分享|推)(?:出去|上去|出來)|(?:貼|放|丟|傳|分享|推)到\\s*(?:line\\s*)?(?:粉專|粉絲團|粉絲專頁|群組?|社群|動態|限動|版上|網路)|(?:宣傳|推廣|推)(?:一下)?(?:新品|這款|這批|商品|活動|預購|開團)|發[布佈]`, "i")],
  ["poster", new RegExp(`(?:做|弄|出|設計)\\s*${N_OF}[^，,。；;]{0,6}(?:圖|限動|卡片|banner)`, "i")],
  ["copy", new RegExp(`(?:寫|擬|想)\\s*${N_OF}[^，,。；;]{0,8}(?:文|介紹|標語|slogan|說明|公告)`, "i")],
];
/** 這句話提到哪些模組（照出現的先後），只看關鍵字。job＝這是要做的事：平常的說法（PLAIN）也算 */
const jobModules = (text) => keyModules(text, true);
function keyModules(text, job = false) {
  const low = fixTypo(text).toLowerCase().replace(/群發到/g, "群發〇");      // 「群發到貨通知」：是群發，不是「發到」哪裡
  const hits = [];
  for (const m of MODULES) {
    let pos = -1;
    for (const k of m.keywords) {
      const i = low.indexOf(k.toLowerCase());
      if (i >= 0 && (pos < 0 || i < pos)) pos = i;
    }
    if (pos < 0 && SPLIT_KEYS[m.id]) pos = low.search(SPLIT_KEYS[m.id]);
    if (pos >= 0) hits.push({ id: m.id, pos });
  }
  let at = 0;
  if (job) for (const part of low.split(/([，,。；;！!？?\n]+|然後|接著|再來|順便)/)) {
    const from = at;
    at += part.length;
    const mine = hits.filter((h) => h.pos >= from && h.pos < at), made = mine.length > 0 && mine.every((h) => h.id === "copy" || h.id === "poster");
    if (part.trim().length < 2 || (mine.length && !made)) continue;
    // 「文案寫好貼出去」「做一張圖傳給小安」：做好了還要送出去
    const [id, re] = PLAIN.find(([x, r]) => (!made || x === "cs" || (x === "post" && SENT_OUT.test(part))) && r.test(part)) || (made && SENT_OUT.test(part) ? ["post", SENT_OUT] : []);
    if (id && !hits.some((h) => h.id === id)) hits.push({ id, pos: from + part.search(re) });
  }
  return hits.sort((a, b) => a.pos - b.pos).map((h) => h.id);
}
/**
 * 「每天早上九點提醒我寄貨」「提醒我明天匯款給廠商」：事情是你自己要做的，時間到了提醒你就好，不會派 bot 去做。
 * 回傳要提醒的內容；不是在說這個就是 null。「到貨的時候提醒我」講的是有那件事才說，不是時間，不算
 */
export function remindOf(text) {
  const m = String(text || "").trim().replace(/[。.!！\s]+$/, "").match(/^(.*?)(?:提醒(?:一下)?我(?![媽爸們的家哥姊姐弟妹]|老婆|老公|太太|先生|朋友|兒子|女兒|同事|員工)|叫我(?=去|要|記得|起床|做|打|回|寄|匯|付|看|買|拿|領|出門|吃))(?:一下|一聲)?(?:要|去|記得)?[\s，,：:]*(.*)$/);
  if (!m || m[1].replace(new RegExp(WHEN, "gi"), "").replace(new RegExp(`${RULE_WORD}|固定|每(?:天|日|週|周|個?月|個?禮拜|個?星期)?[一二三四五六日天]?|\\d+\\s*[號日]|記得|到時候?|到時|幫我|幫忙|請|麻煩|也|都|再|要|在|的時候|時候?|的|後|[\\s，,、]`, "g"), "")) return null;
  if (!m[2].trim() && !new RegExp(WHEN, "i").test(m[1])) return null;      // 光說「提醒我」：不知道要提醒什麼
  return m[2].replace(new RegExp(`^(?:${WHEN})+[\\s，,、]*(?:要|去|記得)?`, "i"), "").trim() || "時間到了";
}
const LET_ME_KNOW = /^(?:請|麻煩|幫我|記得|到時候?|以後|之後|往後|都|也|，|,|\s)*(如果|要是|萬一|只要|等到?|當)?(.{1,16}?)(的時候|時候|之後|以後|時|後|的話)?[，,\s]*(?:就|再|要|請|馬上|立刻|記得|都|也)*(?:提醒|通知|告訴|叫|跟|讓)我(?:說|講|知道|報告|回報)?(?:一聲|一下)?(?:喔|哦|啦|吧|好嗎|好不好|可以嗎|謝謝|[。.!！?？\s])*$/;
const OUTSIDE = /客人|買家|顧客|會員|有人|誰|廠商|供應商|工廠|對方|新(?:的)?(?:訂單|單|客|會員|訊息|留言)|急單|貨|庫存|湊單|湊滿|拼單|包裹|結單|匯率|滿/;
const BOT_DEED = /^(?:把|幫|去|先|再)|^(?:寫|做|畫|發|寄|傳|貼|報|回|查|對|整理|排|算|付|匯|退|叫|訂|刪|通知|群發|處理|更新|建|點|看|找|問)(?:好|完)?(?!好|完|了|的時候|時候|時|後|之後|以後|的話)[^了]/;
/**
 * 「貨到了跟我說一聲」「有新訂單就提醒我」「小安付款了通知我」：發生了要讓你知道，不是叫 bot 現在去做 → { when, done }；不是在講這個就是 null
 * done＝「做好了跟我說」，講的是眼前這一件｜first＝「退款的時候通知我」，講的是 bot 要做的事：做之前先跟你說。「查小安的訂單跟我說」是一件事，不算
 */
export function tellWhen(text) {
  const raw = String(text || "").trim(), m = raw.match(LET_ME_KNOW);
  if (!m || remindOf(raw)) return null;
  const [, lead = "", what, tail = ""] = m, cond = /如果|要是|萬一|只要|當/.test(lead) || /的話/.test(tail), over = /了$/.test(what);
  if (/哪|什麼|多少|幾|怎麼|為什麼|有沒有|是不是|嗎|先|不要|別/.test(what)) return null;
  const when = `${tail === "的話" || lead ? what : `${what}${tail}`}`;
  if (/^(?:都|全部|事情|這[件個批]?|那[件個批]?)*(?:(?:寫|做|畫|發|寄|傳|貼|弄|回|對|排|算|用|搞|處理|整理|忙)?(?:好|完成?)(?:了|的)?|(?:查|找|問|看)到了?)$/.test(what)) return { when, done: true };
  const theirs = OUTSIDE.test(what) || PERSON.test(what), deed = what.replace(/^(?:需要|準備|打算|想|要|有)+/, "");
  if (!theirs && !over && (cond || tail) && itemsOf({ effect: "ask", what: deed, did: "" }).some((x) => x.kinds.size)) return { when, first: `以後${deed}都要先跟我說` };
  const past = over && new RegExp(`^(?:${DESK_DEED})(?:出去|給.{1,6})?了$`, "i").test(what);      // 「退款了跟我說」：已經做了的事
  if (!past && BOT_DEED.test(what)) return null;
  const event = lead || tail || over || /有(?:新|人|客|急|誰)|(?:滿|到|到貨|剩.{1,6}|快.{1,4})$/.test(what);
  return event && (theirs || over || cond) ? { when } : null;
}
/** 這句話會交給哪些模組。沒有關鍵字，但聽得出是付錢、訂貨、通知每一個客人（「付掉那筆尾款」）的，照意思派；叫你先不要做的，由「歸檔」記下來 */
export function matchModules(text) {
  if (remindOf(text)) return ["archive"];
  const said = untold(text), found = jobModules(said.text);
  if (said.told && !found.includes("cs")) found.unshift("cs");
  if (found.length) return found;
  const say = hear(text);
  return say.deeds.length ? route(say, []) : say.no.length && !detectSkill(text) ? ["archive"] : [];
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
/* 有些字前面接著別的字就不算（「100 點」不是幾點、「上週五」不是這個週五、「最晚一點」不是等一下）。
   正規式裡「前面不能是」的寫法，iOS 16.4 以前的 iPhone 整個檔案都讀不進來，所以一律先找到、再看前面的字，不要寫進正規式 */
/** 一個一個找 re；not(前面的字, 找到的) 說不算的就跳過，從下一個字繼續找。at＝從哪裡算「前面」 */
function* eachNot(text, re, not, at = (m) => m.index) {
  const g = new RegExp(re.source, "g");
  for (let m; (m = g.exec(text));) { if (not(text.slice(0, at(m)), m)) g.lastIndex = m.index + 1; else yield m; }
}
const findNot = (text, re, not, at) => eachNot(text, re, not, at).next().value || null;
const numAt = (m) => m.index + m[0].search(/[\d一二兩三四五六七八九十]/);      // 「晚上八點」的「八」在哪裡

const PART = "凌晨|清晨|早上|上午|中午|下午|傍晚|晚上|今晚|明早|明晚|半夜|每晚";       // 一天裡的哪一段
// 前面不能還有數字（「100點」不是時間）；後面接「數、購物金、積分」的是點數，不是幾點
const DOT_CLOCK = new RegExp(`(${PART})?\\s*${NUM}\\s*點(?!\\s*(?:數|購物金|積分|紅利))(半|整|鐘|${NUM}分?)?`, "g");
const COLON_CLOCK = new RegExp(`(${PART})?\\s*(\\d{1,2})[:：](\\d{2})(?!\\d)`);
// 「快一點、短一點、便宜一點」的「一點」是「一些」，不是一點鐘：前面是這些字、又沒說早上下午、後面也不像在講時間，就不當時間
const A_BIT_AFTER = /(?:[快慢早晚多少短長大小宜貴好高低亮暗近遠輕重鬆緊等再楚細真心意有差加減省深淺濃淡粗寬窄厚薄甜鮮軟硬新舊冷熱強弱滿靜柔順切雅緻密齊麗美帥酷趣潑愛氣情爽圓直平仔貌謙穩準訂買賣叫補備留印]|(?:^|[^訂帳清名菜買賬])單|正式|具體|口語|白話|專業|生動|活潑|可愛|客氣|熱情|低調|顯眼|明顯|明確|有趣|自然|積極|簡潔|乾淨|整齊|溫和|柔和|溫暖)$/;
const POINTS_AFTER = /(?:有|這|那|幾|以下|下列|下面|分成?)$/;      // 「有兩點要改」「以下三點」是兩件事、三件事
// 「一點都不急」「一點也不重要」是「完全不」；「一點一點列出來」是慢慢來：都不是一點鐘
const NOT_AT_ALL = /^\s*(?:都|也)\s*(?:不|沒|別)/;
// 人的稱呼（小安、阿美、王小姐）：「小時、小心、小圖」這些不是人
const PERSON = /(?:小(?![時心圖字孩朋幫編卡物包額計結數量號的於型張聲費組吃店事看小點件本技單筆盤樣巧])|阿(?![拉里根爾富聯斯]))[\u4e00-\u9fff]|[\u4e00-\u9fff](?:小姐|先生|太太)/;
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
  if (num === "一" && before.endsWith("點")) return true;             // 「把到貨點一點」是點貨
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
  let m = findNot(t, COLON_CLOCK, (b) => /[\d:：]$/.test(b), numAt);
  if (m && +m[2] <= 24 && +m[3] < 60 && !(+m[2] === 24 && +m[3] > 0)) return { ...fixHour(m[1] || "", +m[2], false), m: +m[3] };
  for (m of eachNot(t, DOT_CLOCK, (b) => /[\d百千萬]$/.test(b), numAt)) {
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
  let m = findNot(t, /(下個?)?(?:週|周|星期|禮拜)([日天一二三四五六])/, (b) => /上個?$/.test(b));      // 「上週五的訂單」是過去的事，不是哪一天要做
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
const PASS = new RegExp(`過\\s*${SPAN}`), NOT_PASS = (b) => /[超經通不已錯路度]$/.test(b);
// 沒說多久，就當半小時左右。「等等」只有放在半句開頭、或後面接「再、幫我…」才是等一下（「吊飾、貼紙等等」是「之類的」）
const SOON = /晚一點|晚點(?!名)|等一下|等下|待會|等會|過一下|過一會|過幾分鐘|晚些(?!時)|晚一些|稍後|稍晚|(?:^|[，,。；;！!\s])等等(?!等)|等等(?=\s*(?:再|才|幫|請|麻煩|就))/;
const NOT_SOON = (b, m) => /^晚(?:一點|點|一些)/.test(m[0]) && b.endsWith("最");      // 「最晚一點」是在講期限
function spanMs(text, re, not = () => false) {
  const m = findNot(String(text || ""), re, not);
  if (!m) return null;
  const n = (m[1] === "半" ? 0.5 : cnToInt(m[1])) + (m[2] ? 0.5 : 0);
  return n > 0 ? Math.round(n * (m[3] === "分鐘" ? MIN : m[3] === "天" ? DAY : HOUR)) : null;
}
/** 這句話說「多久以後再做」：回傳從現在算起的毫秒；沒說就是 null */
export function parseAfter(text) {
  const t = String(text || "");
  return spanMs(t, AFTER) ?? spanMs(t, PASS, NOT_PASS) ?? (findNot(t, SOON, NOT_SOON) ? 30 * MIN : null);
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

/* 「每月 5 號」「每個月的五號」「每月 5 號和 20 號」「每月底」「每個月最後一天」。空格、中文數字都算 */
const MONTH_DAY = `(?:${NUM}\\s*[號日]|月?底|最後一[天日]|月?初|月?中(?!午))`;
const MONTHLY = new RegExp(`每\\s*(?:一?個)?\\s*月\\s*(?:的)?\\s*((?:${NUM}\\s*[、,，和跟及與]\\s*)*${MONTH_DAY}(?:\\s*[、,，和跟及與]\\s*(?:每(?:個)?月)?\\s*${MONTH_DAY})*)?`);
const LAST_DAY = 32;                          // 每月最後一天（每個月不一樣）
const monthDay = (w) => (/底|最後/.test(w) ? LAST_DAY : /初/.test(w) ? 1 : /中/.test(w) ? 15 : cnToInt(w.replace(/\s*[號日]/, "")));
/** 「每月 5 號、20 號」「每月最後一天」 */
export const monthText = (rule) => `每月 ${(rule.days || [rule.day || 1]).map((d) => (d >= LAST_DAY ? "最後一天" : `${d} 號`)).join("、")}`.replace("月 最", "月最");
/* 隔週、每兩週：後面可以接星期幾（「隔週五」「每兩週的週一」） */
const BIWEEK = /(?:每\s*(?:隔)?\s*(?:兩|二|2)\s*個?\s*|每?\s*隔\s*(?:一\s*個?|1\s*個?)?\s*)(?:週|周|星期|禮拜)\s*(?:的)?\s*(?:週|周|星期|禮拜)?\s*([日天一二三四五六]?)/;
/* 還不會自動重複的說法：每 3 天、每小時、每季、每年 */
const ODD_CYCLE = /每\s*隔?\s*(?:(?:\d+|[兩二三四五六七八九十半幾]+)\s*個?\s*(?:小時|鐘頭|分鐘|天|日|週|周|星期|禮拜|月|季|年)|(?:小時|鐘頭|季|年|半年))(?!級)/;
const weekOf = (t) => { const d = new Date(t); return atTime(t - ((d.getDay() + 6) % 7) * DAY, 0); };      // 那一週的星期一

/** 說了「每 3 天」這種還不會自動重複的，回傳那幾個字；沒有就是空的 */
export function oddCycle(text) {
  const t = String(text || "");
  return parseRecur(t) ? "" : (t.match(ODD_CYCLE)?.[0] || "").replace(/\s+/g, " ").trim();
}

/** 固定會重複的事：每天 9 點、每週二五中午、隔週一、每月 5 號和 20 號、每月最後一天 → { kind, days?, day?, every?, base?, at, text } */
export function parseRecur(text, now = Date.now()) {
  const t = String(text || "");
  const c = parseClock(t);
  const at = c ? `${String(c.h).padStart(2, "0")}:${String(c.m).padStart(2, "0")}` : "09:00";
  if (/每一?天|每日|天天|每晚|每個?早上/.test(t)) return { kind: "daily", at, text: `每天 ${at}` };
  let m = t.match(BIWEEK);
  if (m) {
    const days = [WEEK[m[1]] ?? 1], rule = { kind: "weekly", days, at };
    return { ...rule, every: 2, base: nextRun(rule, now), text: `隔週${WEEK_NAME[days[0]]} ${at}` };       // base＝第一次是哪一天，之後每兩週一次
  }
  m = t.match(/每(?:一?個)?(?:週|周|星期|禮拜)([日天一二三四五六、,，和跟]+)/);
  if (m) {
    const days = [...new Set([...m[1]].map((ch) => WEEK[ch]).filter((d) => d != null))].sort();
    if (days.length) return { kind: "weekly", days, at, text: `每週${days.map((d) => WEEK_NAME[d]).join("、")} ${at}` };
  }
  if (/每(?:一?個)?(?:週|周|星期|禮拜)/.test(t)) return { kind: "weekly", days: [1], at, text: `每週一 ${at}` };
  m = t.match(MONTHLY);
  if (!m) return null;
  const days = [...new Set((m[1]?.match(new RegExp(`${NUM}|${MONTH_DAY}`, "g")) || []).map(monthDay).filter((d) => d >= 1 && d <= LAST_DAY))].sort((a, b) => a - b);
  if (!days.length) days.push(1);
  const rule = { kind: "monthly", day: days[0], ...(days.length > 1 ? { days } : {}), at };
  return { ...rule, text: `${monthText(rule)} ${at}` };
}

const RECUR_WORDS = new RegExp(`${BIWEEK.source}|每一?天|每日|天天|每晚|每個?早上|每(?:一?個)?(?:週|周|星期|禮拜)[日天一二三四五六、,，和跟]*|${MONTHLY.source}|(?:${PART})?\\s*(?:\\d{1,2}[:：]\\d{2}|${NUM}\\s*點(?:半|整|鐘|${NUM}分?)?)|${PART}`, "g");
/** 固定排程那句話拿掉「每天早上九點十五分」，剩下要做的事：比對是不是同一件用的（九點十五分、9:15 是同一個時間） */
export const recurJob = (text) => String(text || "").replace(RECUR_WORDS, "").replace(/以後|往後|幫我|麻煩|請/g, "").replace(/[\s\p{P}\p{S}]/gu, "");

/** 是不是同一條固定的時間 */
export const sameRule = (a, b) => !!a && !!b && a.kind === b.kind && a.at === b.at && (a.days || []).join() === (b.days || []).join() && (a.day || 0) === (b.day || 0) && (a.every || 1) === (b.every || 1);

/** 固定排程的下一次是什麼時候 */
export function nextRun(rule, now) {
  const [h, m] = String(rule.at || "09:00").split(":").map(Number);
  for (let i = 0; i < 62; i++) {
    const t = atTime(now + i * DAY, h, m);
    if (t <= now) continue;
    const d = new Date(t);
    if (rule.kind === "daily") return t;
    if (rule.kind === "weekly" && (rule.days || [1]).includes(d.getDay()) && (!rule.base || Math.round((weekOf(t) - weekOf(rule.base)) / (7 * DAY)) % (rule.every || 1) === 0)) return t;
    if (rule.kind === "monthly") {
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();                                // 沒有 31 號的月份，就是最後一天
      if ((rule.days || [rule.day || 1]).some((x) => Math.min(x, last) === d.getDate())) return t;
    }
  }
  return now + DAY;
}

/* ---------- 3. 輕重緩急 ---------- */

const URGENT = /馬上|立刻|立即|現在就|趕快|盡快|儘快|ASAP|很急|急件|緊急|來不及|等不及|在催|催了|快一點|快點|趕一下/i;
// 「不用馬上」「不急」「不重要」是在說可以慢慢來：先拿掉，才不會被當成很急、很重要
const NOT_HOT = /(?:不用|不必|不需要|不是很|不是|並不|並非|不太|不算|沒那麼|沒有很|沒有|不要|不|非)\s*(?:這麼|那麼|太|很|什麼)?(?:緊急|急件|趕快|著急|急著|急|趕|馬上|立刻|立即|現在就|盡快|儘快|快一點|快點|重要)/g;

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
const CUSTOMER_WORD = `客人|顧客|買家|會員|客戶|團員|她|他|對方|${PERSON.source}`;
const HAS_CUSTOMER = new RegExp(CUSTOMER_WORD);
const T_CHAIN = `(?:(?:${T_WORD})\\s*的?\\s*)+`;
const DEADLINE_SPAN = new RegExp(`(?:最晚|最遲|最慢|期限(?:是|到|為)?)\\s*${T_CHAIN}(?:(?:之|以)?前)?`
  + `|${T_CHAIN}(?:之|以)?前(?!面|往|進|後|幾|置|台|端|景)`
  + `|${T_CHAIN}(?:就|要)?(?:截止|到期|結單|收單|關團)`
  + `|(?:\\d+|[一二兩三四五六七八九十半幾]+)\\s*(?:分鐘|個?小時|個?鐘頭|天|日|週|周|個?禮拜|個?星期|個月)\\s*(?:之|以)?內`
  + `|(?:今天|今日|明天|後天|本週|這週|本周|這周|這禮拜|本月|這個月)\\s*(?:之|以)?內(?!搭|容|衣|褲|部|頁|文|建|裡|層|餡)`, "g");
// 「今天下午拍的照片」「明天到的貨」：時間是在講那個東西，不是什麼時候做
const THING_MADE = new RegExp(`${T_CHAIN}(?:[拍做寫收到進來訂下買發出寄賣上開](?:好|完|過|來|到|單|架|貨)?)的`, "g");
// 「晚上八點直播的預告」「下午三點開賣的新品」「把八點直播預告發到 IG」：時間是在講那場直播，不是什麼時候做。
// 「明天九點要發的文案先寫好」也是現在就寫；但「把明天九點要發的文案發到 IG」是到時候才發
const EVENT = "(?:直播|開播|開賣|開團|開跑|開始|結單|收單|關團|截止|到貨|完售|上市|上線|開幕|開獎|抽獎|公布|漲價|調漲|生效|結束|打烊|休息|公休|店休|放假|停電|到期)";
const OF_THING = "[^，,。；;！!\\n把的]";
const AT_TIME = `(?:${T_CHAIN}|(?:半|\\d+|[一二兩三四五六七八九十]+)\\s*個?半?\\s*(?:分鐘|小時|鐘頭|天|週|周|個?禮拜|個?星期|個?月)(?:之|以)?後\\s*)`.replace(/\((?!\?)/g, "(?:");
const EVENT_OF = new RegExp(`${AT_TIME}(${OF_THING}{0,6}?)(?:要|會|才)?${EVENT}了?的`, "g");
const EVENT_IN = new RegExp(`(把[^，,。；;！!\\n]{0,6}?)${AT_TIME}(?=(${OF_THING}{0,6}?)(?:${EVENT}|(?:活動|生日|聖誕|特價|優惠|特賣|快閃|聚會)${OF_THING}{0,4}的))`, "g");
const TO_SEND = new RegExp(`${AT_TIME}(要(?:發|貼|寄|傳|出|交|給|用)${OF_THING}{0,6}的)([^，,。；;！!\\n]*)`, "g");
// 「提醒大家今晚八點直播」：是現在去提醒，八點是要講的內容。「今晚八點提醒大家直播」才是八點做
const TELL_OF = new RegExp(`((?:提醒|通知|告訴|公告|宣布|預告|推播?|[跟向][^，,。；;！!\n]{1,6}?[說講])(?:一下|一聲)?[^，,。；;！!\n]{0,8}?)${AT_TIME}(?=(${OF_THING}{0,6}?)(?:要|會|才)?${EVENT})`, "g");
const DOING = /再|才|就|先|可以|發|貼|寄|傳|回|做|寫|處理|弄|出貨|排|上架|群發|通知|對帳|查|整理|更新|提醒|公告|po|幫|請|給/i;
const dropThing = (text) => text.replace(EVENT_OF, (m, gap) => (DOING.test(gap) ? m : "")).replace(EVENT_IN, (m, ba, gap) => (DOING.test(gap) ? m : ba))
  .replace(TELL_OF, (m, tell, gap) => (DOING.test(gap) ? m : tell))
  .replace(TO_SEND, (m, what, then) => (SENDING.test(then) ? m : what + then));
const T_ANY = new RegExp(`${T_WORD}|大後天|下個?(?:週|周|星期|禮拜)[日天一二三四五六]|${SPAN}\\s*(?:之|以)?後|${SOON.source}`);
const hasTime = (text) => !!findNot(text, T_ANY, NOT_SOON);
/** 拿掉講時間的字 */
function dropTime(text) {
  let out = "", i = 0;
  for (const m of eachNot(text, T_ANY, NOT_SOON)) { out += text.slice(i, m.index); i = m.index + m[0].length; }
  return out + text.slice(i);
}
const REQUEST_HERE = /幫我|幫忙|請|麻煩|把|順便|記得|給我/;
// 半句拿掉時間之後，開頭是這些字的，還是在講「這件事什麼時候做」（明天再發、下午三點發、晚上處理）
const DO_IT = "再|才|就|先|開始|可以|發|貼|寄|傳|回覆|回|做|寫|處理|弄|出貨|排|上架|群發|通知|對帳|查|整理|更新|提醒|公告|po";
const ACTION_LEAD = new RegExp(`^(?:去|要)?(?:${DO_IT})`, "i");
// 這半句自己有一件事在發生（週五結單、小安會來拿貨、明天開賣、客人下午匯款）：是在描述，不是叫調度員那時才做
const HAPPENS = /結單|收單|開賣|開團|關團|截止|完售|到(?!\s*(?:FB|IG|LINE|Threads|臉書|社團|群|脆))|來|去|會|要|有|是|休息|生日|出國|匯|付|拿|取|收|公休|店休|放假|連假|跨年|過年|聖誕|活動|開會|搬家|出門|忙|沒空|拍|在|結束|開始|直播|生效|漲價|調漲|停|打烊|營業|上班|下班|聚餐|盤點|過期|缺貨|補貨|漲|交貨/;
const OUTGO = /發(?!現|票|生)|貼(?!紙)|寄|po/i;
// 真的把東西送出去的半句：同一句講了兩個時間（今天先寫好，明天早上九點發到 IG），送出去的站看這一個
const SENDING = /發(?!現|票|生)|貼(?!紙)|群發|寄|(?:^|[^宣])傳|回覆|上架|通知|公告|po/i;
/**
 * 只留下在講「這件事什麼時候做」的字。拿掉：要跟客人講的內容、期限、
 * 在描述別的事的半句（「週五結單，幫我做倒數圖」「下午小安會來拿貨，幫我建寄件單」的前半句）。
 */
function startSource(text) {
  const clean = (x) => dropThing(x).replace(DEADLINE_SPAN, "").replace(THING_MADE, "");
  const said = String(text || "").replace(SAID, "$1");
  const bits = said.split(/([，,；;。！!\n])/);
  if (bits.length < 3) return clean(said);
  const timed = (b) => hasTime(clean(b));
  const about = (b) => {                                   // 有自己的主詞和事情，又沒有叫調度員做什麼：是在描述
    if (REQUEST_HERE.test(b) || !timed(b)) return false;
    const left = dropTime(clean(b)).replace(/[的\s]/g, "");
    if (OUTGO.test(left) && !HAS_CUSTOMER.test(left) && !/廠商|供應商/.test(left)) return false;      // 「明天新品要發到 IG，先寫文案」：還是在說什麼時候發
    return left.length >= 2 && !ACTION_LEAD.test(left) && HAPPENS.test(left);
  };
  const keep = bits.map((b, i) => (i % 2 || !about(b) ? b : ""));
  // 剩下的半句裡有兩個以上講了時間：要送出去的那一句說了算；它只說幾點、沒說哪一天，就沿用前面交代的那一天（明天中午前寫好，下午三點發）
  const when = keep.filter((b, i) => !(i % 2) && timed(b));
  const send = when.filter((b) => SENDING.test(dropTime(b))).pop();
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
  const calm = t.replace(NOT_HOT, (m, at) => (m.startsWith("不要") && t[at - 1] === "要" ? m : ""));      // 「要不要馬上出貨」不是在說不急                      // 拿掉「不用馬上」「不重要」之後再看急不急、重不重要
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
  const tail = { P1: "急又重要，排最前面", P2: "重要但不趕，排好時間做", P3: "急但影響不大，交給 bot 快做", P4: "不急，有空檔再做" }[level];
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
const WHO = `(?:(?:所有|全部|每[個位])的?)?(?:客人|顧客|買家|會員|廠商|供應商|對方|大家|她|他|(?:[^，,。；;我]{0,6}(?:老師|專家|達人))|朋友|同行|網友|別人|人家|有人|店長|員工|${PERSON.source})們?`;
const QUOTED = new RegExp(`(?:${WHO}(?:剛剛|剛|又|也|有|跟我|回我|[^，,。；;我]{0,6}來)?(?:說|講|表示|留言|問(?:我們?)?(?=是不是|有沒有|能不能|可不可以|會不會|要不要))|(?:跟|和|向|回覆|回)\\s*${WHO}\\s*(?:說|講|[:：])|(?:通知|告訴|轉告)\\s*${WHO})[，,:：\\s]*[^，,。；;！!\\n]*`, "g");
const RULE_LEAD = new RegExp(`${RULE_WORD}|一律|固定`);
// 「不用先問我」「不用等我確認」「不要給我看」「不用給我過目」是「直接做」，要比「先問我」先看，不然會存成相反的意思
const NO_ASK = /(?:不用|不要|不必|不需要|(?:^|[^避以難])免|(?:^|[^特分個區])別)(?:再|先)?(?:問我|問(?!客|顧|買家|會員|廠商|供應商|對方|大家|[他她])|等我|給我看|讓我看|給我過目|讓我過目|給我確認|讓我確認|跟我確認|給我檢查|讓我檢查|給我批准|經過我|我同意|我確認|我過目|我看過)/;
const ASK = /先(給我看|問我|讓我看|跟我確認|經過我|等我)|要(問我|我同意|我確認|先問|經過我)|給我(看過|確認|過目)|等我(同意|確認|看過)/;
// 「直接傳給客人」是直接做；「直接問我、直接給我看、直接傳給我」是要找你，不算
const SEND_OUT = "(?:做|發|處理|回|寄|排|傳|給|送|報|貼|上架|通知|出|丟|po|下(?![架次週周個午一])|叫|訂|付|匯|退|刪|買|執行|開始|跑|同意|放行)(?!給?我)";
const DIRECT = `直接\\s*(?!問|跟我|找我)${SEND_OUT}`;
const AUTO = new RegExp(`不(用|要|必)(再)?(問(?!客|顧|買家|會員|廠商|供應商|對方|大家|[他她])|等我|確認)|${DIRECT}|(?:都|全部|一律|通通|全都)(?:(?:可以|幫我|替我|算我)?同意|可以|ok|沒問題|放行|批准|照做|自動)(?=$|[\\s，,。.!！；;、吧啦囉喔哦啊]|不用|不要|不必|別|直接|執行|你|妳)|自己(?:決定|處理|作主|做主|搞定)|看著辦|(?:你|妳)(?:決定|作主|做主)|自動(?:執行|處理|完成|進行)|全自動|不用(等我|經過我)`, "i");
// 「自動發、自動上架、自動回」：也是直接做。同一句有講幾點、每天的，時間照樣算（見 detectSkill 的 free）
const SELF_RUN = /自動(?:幫我)?(?:發|貼|回|寄|傳|排|通知|報價|上架|下架|對帳|叫貨|下單|付款|匯款|退款|群發|更新|整理|備份|歸檔|刪|出貨|建|做|跑|執行|處理|完成|進行)|全自動|自動化/;
/** 「以後都同意發文」：同意後面接的是我們有的功能，也是直接做。「都同意退貨」這種在講別的事，不算 */
const agreesTo = (text) => { const m = veil(text).match(/(?:都|全部|一律|通通|全都)(?:可以)?同意([^，,。；;！!]+)/); return !!m && keyModules(m[1]).some((id) => BY_ID.get(id).out || BY_ID.get(id).gate); };
const saysAuto = (text) => { const t = veil(text); return AUTO.test(t) || NO_ASKING.test(t) || SELF_RUN.test(t) || agreesTo(text); };
const EXCEPT = /[，,。；;\s]*(?:只有|除了|但是|但|不過)|[，,；;]\s*(?=[^，,；;]{1,12}(?:除外|例外|不算))/;       // 「…，只有／除了…才問」：後面那段是例外
const MUTE = /(不要|別|不用)(再)?.{0,6}(通知|提醒|吵|打擾)|安靜/;
// 「先給我看過再發」「發出去之前先問我」：要停的是對外發出去的那一站，不是前面準備的每一站
const BEFORE_OUT = /(再|才)(發|貼|po|寄|傳|回|送|推|報|群發|上架)|(發|貼|寄|傳|送|推)(出去|出|文|佈)?(之|以)?前/i;
// 技能裡有講到是哪一種事，就只管那一種（例：「以後新品都…」只管新品）；沒講就每次都算
const TOPICS = ["新品", "預購", "現貨", "女裝", "代購", "批發", "日本", "韓國", "清倉", "特價", "跳樓", "結單", "倒數", "補貨", "活動", "VIP"];
const topicsIn = (text) => { const low = String(text || "").toLowerCase(); return TOPICS.filter((w) => low.includes(w.toLowerCase())); };

/* 「先問我／直接做」的那一段話在講哪些事（切成一段一段的是 asking.js）。
   一種事平常怎麼說：「付款、花錢」沒說付給誰，付給廠商的、付別的錢都算；「跟錢有關的」連退款也算 */
const SPOKEN = [
  [["every"], /群發|推播|廣播|(?:所有|全部|每一?[個位]|全體)的?(?:客人|會員|顧客|客戶|買家|人)|(?:發|通知|傳|告訴)給?大家/g],
  [["buy"], /跟?(?:廠商|供應商|工廠)?(?:下單|下訂|訂貨|叫貨|進貨|補貨|採購)|貨款|尾款|餘款|訂金|定金|頭款|跟廠商(?:買|訂|叫|拿)|(?:付|匯|轉|繳)[^，、]{0,4}(?:廠商|供應商|工廠)|(?:廠商|供應商|工廠)[^，、]{0,4}(?:付款?|匯款?|轉帳|的錢)/g],
  [["cost"], /房租|店租|租金|倉租|運費|水電費?|電費|水費|電話費|網路費|薪水|薪資|工資|獎金|廣告費?|保險費?|月租費?|年費|月費|稅金?|雜支|雜費|手續費|包材|帳單|繳(?:費|錢|款)|規費|車資|卡費|費用|其他的錢/g],
  [["buy", "cost", "back"], /錢的事|(?:跟|和|與|牽涉到?|涉及|動到?|有關|關於|碰到?|扯到|用到)(?:錢|金錢|金流|財務)|金錢|金流|財務|^錢$/g],
  [["buy", "cost"], /付款|付錢|付帳|付費|匯款|匯錢|轉帳|花錢|花到錢|要花|用錢|出錢|掏錢|刷卡|支出|花費|開銷|付出去|(?:^|[^支交託應])付(?=的|掉|$|[、，])/g],
  [["back"], /退款|退費|退錢|退貨款|退(?:給|還)[^，、]{0,4}(?:錢|款)|賠(?:錢|償|款)/g],
  [["raw"], /(?:廠商的?)?(?:原檔|原始檔案?|原圖|原始圖)|廠商(?:給)?的?(?:圖|檔案?|照片)/g],
  [["erase"], /刪(?!減)(?:除|掉)?|清掉|清空|丟掉|移除/g],
];
// 客人自己下單、付款，不是我們花錢（「客人退款」是退給客人，算我們的）
const THEIRS = /(?:客人|顧客|買家|會員|客戶|團員|[他她])們?(?:要|想|有|說|已經|剛剛?|自己|〇|都|也|會|得|可以|必須|應該|需要|來|如果)*(?:下單|下訂|訂貨|付款|付錢|付清|匯款|轉帳|退貨|付|匯|訂|買)(?:完|好|了)*/g;
// 「直接付」「直接回覆」：說的是哪一種動作
const DID = [[/群發/, ["every"]], [/退|賠/, ["back"]], [/付|匯|轉帳|繳|刷|結/, ["buy", "cost"]], [/刪|清|丟/, ["erase"]], [/出貨|上架|下架|回|報/, []], [/通知/, ["every"]], [/發|貼|po|寄|傳|送|給/i, ["every", "raw"]], [/下|叫|訂|買|進|補|採購/, ["buy"]]];
// 同一種事裡講得更細的（房租、尾款、圖片）：說「房租直接付」，薪水還是要問。說「這些錢、之類的」就是整種都算
const THINGS = [["cost", "房租", /房租|店租|租金|倉租/], ["cost", "運費", /運費/], ["cost", "水電", /水電|電費|水費/], ["cost", "薪水", /薪水|薪資|工資/], ["cost", "獎金", /獎金/], ["cost", "廣告", /廣告/], ["cost", "保險", /保險/], ["cost", "稅", /稅/], ["cost", "包材", /包材/], ["cost", "手續費", /手續費/],
  ["buy", "尾款", /尾款|餘款/], ["buy", "訂金", /訂金|定金|頭款/], ["erase", "圖", /圖|照片|相片|海報/], ["erase", "影片", /影片/], ["erase", "文案", /文案|貼文/], ["erase", "名單", /名單|資料/], ["erase", "備份", /備份/], ["erase", "訂單", /訂單/]];
const thingsIn = (text) => THINGS.filter(([, , re]) => re.test(text)).map(([kind, id]) => ({ kind, id }));
const TO_THEM = /(?:給|到)(?:客人|顧客|客戶|會員)們?(?:那邊)?的?(?:東西|訊息|內容|檔案|資料|圖|文字?)?$|^(?:所有|全部)?(?:對外的?|(?:要)?(?:發|送|傳|寄)出去的)(?:東西|內容|訊息)?$/;
const LOOSE = /這些|這類|這種|那種|之類|等等|雜支|雜費|什麼的/;
const UNDONE = /不能反悔|不能後悔|反悔不了|收不回來|救不回來|(?:沒辦法|無法|不能)(?:反悔|收回|復原|挽回)|不可逆|重要的事|大事/;
// 平常話裡會出現、不是在講「哪一種」的字
const COMMON = /廠商|供應商|工廠|客人們?|顧客|買家|會員|客戶|團員|社群|社團|粉專|臉書|平台|fb|ig|line|threads|脆|商品|檔案?|款項|帳|錢|費用?|單子|內容|訊息|通知|做好|寫好|排好|弄好|算好|整理好|準備好|好的|完成|每天|每週|每個?月|平常|一般|普通|例行|固定|定期|日常|那邊|出去|過去|過來|下去|發|貼|傳|寄|送|報|付|匯|轉|繳|退|刪|下|叫|訂|買|進|補|排|寫|做|辦|跑|清|丟|掉|完|好|給|到|單|款|文|貨|想|要|可|再|先|被/gi;
const ONES = /(?:新|舊|老|大陸|國外|固定|長期)的?(?:廠商|供應商|工廠|客人|會員|客戶)|熟客|常客|老客人/g;
/* 剛好相反的兩邊：說的是這一邊、這件是另一邊，就不是在講這件（「晚上的要問我」管不到早上十點那件）；同一邊的別種說法也算（飾品：耳環、項鍊） */
const SIDES = [
  [/白天|早上|上午|中午|下午/, /晚上|今晚|明晚|半夜|凌晨|深夜|夜間/],
  [/週末|周末|假日|(?:週|周|禮拜|星期)[六日天]/, /平日|上班日|(?:週|周|禮拜|星期)[一二三四五]/],
  [/去年/, /今年/, /前年/], [/上個?月/, /這個?月|本月/, /下個?月/],
  [/批發客|批發的客人|批發商/, /散客|零售/], [/新(?:的)?客/, /熟(?:的)?客|老(?:的)?客|常客/],
  [/飾品|耳環|項鍊|手鍊|手環|戒指|髮[飾圈夾箍帶]|吊飾|胸針/, /衣服|服飾|女裝|洋裝|外套|大衣|上衣|襯衫|T恤|毛衣|針織|褲|裙|背心/, /包包|背包|手提包|側背包|錢包/, /鞋/],
];
// 講了哪個平台的（IG 的貼文你自己發）：只管那個平台；這件要發到好幾個平台的，每一個都要講到才算
const PLACES = [["IG", /\big\b|instagram/i], ["FB", /\bfb\b|臉書|facebook|粉專|粉絲團|粉絲專頁/i], ["Threads", /threads|脆(?!弱|皮)/i], ["蝦皮", /蝦皮/]];
const placesIn = (text) => PLACES.filter(([, re]) => re.test(text)).map(([id]) => id);
/** 這個條件（熟客、晚上的、飾品）跟這件事：1 說得出是｜0 是另一邊的｜-1 看不出來 */
function sideFits(word, job) {
  const [i, group] = SIDES.map((g, n) => [n, g]).find(([, g]) => g.some((re) => re.test(word))) || [];
  if (!group) return -1;
  const mine = group.find((re) => re.test(word)), said = i < 2 ? whenPart(job) : job;      // 「早上拍的照片」的早上不是要做的時間
  return mine.test(said) ? 1 : group.some((re) => re.test(said)) ? 0 : -1;
}
const seen = (text, re) => { re.lastIndex = 0; return re.test(text); };
/** 一段話在講哪些事，一項一個：{ text, kinds 哪幾種事, scope 哪些功能, things 更細的, who, topics, not 除外的, words 其他條件, limit, all } */
function itemsOf(p) {
  if (p.all) return [{ text: "", all: true, kinds: new Set(), scope: [], things: [], who: [], topics: [], not: [], words: [], limit: null }];
  const compat = p.effect === "auto" && p.did && !(/發/.test(p.did) && /薪水|薪資|工資|獎金|紅包/.test(p.what)) ? DID.find(([re]) => re.test(p.did))?.[1] : undefined;
  const bits = p.what.split(/、|以及|還有|及|或者?是?|和|與|跟(?!廠商|供應商|工廠|客人|對方|我|錢|金|[他她])/).map((x) => x.trim()).filter((x) => plainWords(x)), out = [];
  for (const text of bits.length ? bits : [""]) {
    const t = text.replace(THEIRS, "客人"), kinds = new Set(UNDONE.test(t) ? ASKS.filter((a) => a.hard).map((a) => a.id) : SPOKEN.flatMap(([ks, re]) => (seen(t, re) ? ks : [])));
    if (compat) { for (const k of [...kinds]) if (ASK_BY_ID.get(k).hard && !compat.includes(k)) kinds.delete(k); if (!kinds.size && !/^(?:every|raw)/.test(compat[0] || "every")) compat.forEach((k) => kinds.add(k)); else if (/群發/.test(p.did)) kinds.add("every"); }
    const not = [...t.matchAll(/(?:不是|非|除了)([^，、的]{2,6})(?:的|以外|之外|$)/g)].map((m) => m[1]), limit = limitIn(t), who = [...t.matchAll(new RegExp(PERSON.source, "g"))].map((m) => m[0]);
    let left = not.reduce((x, w) => x.replace(w, ""), limit ? t.replace(limit.text, " ") : t);
    const ones = left.match(ONES) || [], scope = keyModules(left), topics = topicsIn(left), things = LOOSE.test(t) ? [] : thingsIn(t).filter((x) => kinds.has(x.kind));
    for (const w of [...ones, ...who, ...topics]) left = left.replace(w, " ");
    for (const [, re] of SPOKEN) left = left.replace(re, " ");
    if (things.length) for (const [, , re] of THINGS) left = left.replace(re, " ");
    for (const id of scope) for (const w of [...BY_ID.get(id).keywords].sort((a, b) => b.length - a.length)) left = left.split(w).join(" ");
    if (p.effect === "ask" && !kinds.size) for (const a of ASKS) if (a.home.some((id) => scope.includes(id))) kinds.add(a.id);
    const them = TO_THEM.test(t) && !kinds.size && !keyModules(t.replace(TO_THEM, "")).length;
    if (them) for (const id of p.effect === "ask" ? ["quote", "every", "raw"] : ["quote"]) kinds.add(id);
    if (p.effect === "auto" && !kinds.size && !scope.length && limit && limit.unit !== "件" && limit.unit !== "人") for (const id of ["buy", "cost"]) kinds.add(id);      // 「三千以下的不用問」：說的是付錢
    const words = [...ones, ...plainWords(left.replace(COMMON, " ")).split(" ").filter((w) => w.length > 1 || /[舊急新]/.test(w))];
    out.push({ text, all: false, kinds, them, places: placesIn(t), scope, things, who, topics, not, words, limit, owned: /的/.test(t) && words.some((w) => new RegExp(`${w.replace(/[^\p{L}\d]/gu, ".")}[^的]{0,3}的`, "u").test(t)) });
  }
  // 「新品和預購的貼文」：貼文是兩個一起講的；「三千以下的退款、貨款」：三千以下也是
  const last = out[out.length - 1], first = out[0];
  for (const x of out) {
    if (x !== last && !x.kinds.size && !x.scope.length && (last.kinds.size || last.scope.length)) { x.kinds = last.kinds; x.scope = last.scope; }
    if (!x.limit && (first.limit || p.effect === "auto")) x.limit = first.limit || out.find((y) => y.limit)?.limit || null;
    if (p.effect === "auto" && x !== first && !x.words.length && first.kinds.size && first.owned) x.words = first.words;
  }
  return out;
}
const bills = new WeakMap();
/** 一條「先問我／直接做」的規則，把它講的事一項一項攤開：{ auto: [...], ask: [...] }。一鍵的（kinds 是清單）、自己挑功能的不用看字 */
function billOf(k) {
  if (bills.has(k)) return bills.get(k);
  const got = { auto: [], ask: [] };
  if (k.effect === "ask" || k.effect === "auto") {
    const parts = Array.isArray(k.kinds) ? [] : k.hand ? [{ effect: k.effect, what: k.when === "每次" ? "" : k.when || "", did: "", all: !k.when || k.when === "每次" }] : askParts(k.raw || "");
    for (const p of parts) got[p.effect].push(...itemsOf(p));
  }
  bills.set(k, got);
  return got;
}
const WORTH = ["buy", "cost", "back", "quote"];
/**
 * 只講了條件、沒講哪種事的「先問我」：大單、超過一萬塊的，講的是錢和貨；新的客人，講的是一個一個客人。
 * 貼文、群發、刪檔跟它沒關係，不用跟著停。開著「自動執行」時，聽不懂的條件只管收不回來的
 */
const GOODS = new Set([...WORTH, "order", "ship", "pool", "vendor", "recon"]), BUYERS = new Set(["cs", "quote", "back", "order", "ship", "member"]);
const BIG = /大單|大筆|大額|大量|訂單|金額|數量|單筆/, BUYER = /客|買家|會員|顧客/;
function elsewhere(x, row) {
  if (x.all || x.them || x.kinds.size || x.scope.length || x.who.length || x.topics.length || x.not.length || x.things.length || x.places?.length) return false;
  if (x.limit) return x.limit.unit === "人" ? row.kind !== "every" : !GOODS.has(row.kind);
  const told = x.words.join("、");
  if (!told) return false;
  if (BIG.test(told)) return !GOODS.has(row.kind);
  if (BUYER.test(told)) return !BUYERS.has(row.kind);
  return !row.hard && row.since?.kinds === "all" && row.since.effect === "auto";
}
/** 這一項管不管得到這一站的這一筆。只講了條件（三千以下的、小安的）沒講哪種事的：看條件是什麼 */
function tellsOf(x, row, s) {
  if (x.all) return true;
  if (x.kinds.has(row.kind)) return true;
  if (x.scope.length) return !row.hard && x.scope.includes(s.module);
  if (x.kinds.size) return false;
  if (x.who.length || x.topics.length || x.not.length) return true;
  if (elsewhere(x, row)) return false;
  if (x.limit) return x.limit.unit === "人" ? row.kind === "every" : WORTH.includes(row.kind);
  return row.hard;                                         // 講了一個聽不懂的條件：只管收不回來的
}
/** 這件事符不符合這一項的條件：1 符合｜0 不符合｜-1 看不出來 */
function meets(x, row, job) {
  const low = job.toLowerCase(), has = (w) => low.includes(w.toLowerCase());
  if ((x.who.length && !x.who.some(has)) || (x.topics.length && !x.topics.some(has)) || x.not.some(has)) return 0;
  let sure = x.not.length && row.hard ? -1 : 1;
  if (x.places?.length) { const at = placesIn(job); if (at.length && !at.some((p) => x.places.includes(p))) return 0; if (!at.length || at.some((p) => !x.places.includes(p))) sure = -1; }
  const mine = x.things.filter((t) => t.kind === row.kind), its = mine.length ? thingsIn(job).filter((t) => t.kind === row.kind) : [];
  if (mine.length && !its.some((t) => mine.some((m) => m.id === t.id))) { if (its.length) return 0; sure = -1; } else if (its.some((t) => !mine.some((m) => m.id === t.id)) && mine.length) sure = -1;
  for (const w of x.words) if (!has(w.replace(/的/g, "")) && !has(w)) { const side = sideFits(w, job); if (!side) return 0; if (side < 0) sure = -1; }
  if (x.limit) { const ok = within(x.limit, job); if (ok === false) return 0; if (ok === null) sure = -1; }
  return sure;
}
/** 這一項的條件怎麼說：「3,000 元以下」「熟客」「小安」；沒有條件是空的 */
const condName = (x) => [...x.who, ...(x.places || []), ...x.not.map((w) => `不是${w}`), ...x.topics, ...x.words.map((w) => w.replace(/〇+/g, "")).filter(Boolean), ...(x.limit ? [limitText(x.limit)] : [])].join("、") || (x.things.length ? x.things.map((t) => t.id).join("、") : "");
/** 符合這個條件的一句話（設定頁拿來試試看會不會先問） */
const sample = (x) => [...x.who, ...(x.places || []), ...x.topics, ...x.words, ...x.things.map((t) => t.id), ...(x.limit ? [x.limit.n == null ? x.limit.text : `${x.limit.op === "max" ? x.limit.n - (x.limit.eq ? 0 : 1) : x.limit.n + (x.limit.eq ? 0 : 1)}${x.limit.unit || "元"}`] : [])].join(" ");
/** 有一條「直接做」講到這種事，可是這件看不出來符不符合：為什麼還是先問你 */
function doubtOf(k, row, s, job) {
  const near = billOf(k).auto.filter((x) => tellsOf(x, row, s) && meets(x, row, job) < 1), x = near[0];
  if (!x || billOf(k).auto.some((y) => tellsOf(y, row, s) && meets(y, row, job) === 1)) return "";
  const ok = x.limit ? within(x.limit, job) : true;
  if (ok === null) return x.limit.unit === "件" ? "沒說幾件" : x.limit.unit === "人" ? "沒說幾個人" : "沒說多少錢";
  if (ok === false) return x.limit.op === "max" ? `超過你說的 ${limitText(x.limit).replace(/以下|以內|不到\s*/g, "").trim()}` : `不到你說的 ${limitText(x.limit).replace(/以上|超過\s*/g, "").trim()}`;
  const w = x.words.find((v) => !job.includes(v)) || x.things[0]?.id;
  return w ? `看不出來是不是「${w}」` : "";
}
/** 「直接做」的規則放不放得行這一筆：收不回來的，要點名、條件都看得出來符合才算；同一句話裡說要先問的不算 */
function grants(k, row, s, job) {
  const { auto, ask } = billOf(k);
  if (ask.some((x) => tellsOf(x, row, s) && meets(x, row, job) !== 0)) return false;
  if (!auto.length) return !row.hard || !!k.hand || k.kinds === "all" || Array.isArray(k.kinds) || !k.raw;      // 一段一段讀，沒有讀到「直接做」：收不回來的不放行
  return row.hard ? auto.some((x) => tellsOf(x, row, s) && meets(x, row, job) === 1) : auto.some((x) => { const m = meets(x, row, job); return m === 1 || (m === -1 && !x.limit && !x.owned && !x.places?.length); });
}
/** 「先問我」的規則明明白白不是在講這件事（超過三千才問，這件只有兩千） */
const spares = (k, row, job) => { const { ask } = billOf(k); return ask.length > 0 && ask.every((x) => { const m = meets(x, row, job); return m === 0 || (m < 1 && elsewhere(x, row)); }); };
/** 有條件的（超過三千、熟客的、不是新品的） */
const picky = (k) => { const b = billOf(k)[k.effect] || []; return b.some((x) => x.limit || x.words.length || x.not.length || x.things.length || x.who.length || x.topics.length || x.places?.length); };

/** 這條技能只管哪些事：講到的種類（新品、預購…）、某個人（小安）、或聽得出來的情況（退貨）。空的＝每件事都管 */
function onlyAbout(skill) {
  const topics = topicsIn(skill?.when);
  if (skill?.who) return [skill.who];
  if (topics.length) return topics;
  const cond = skill?.effect === "auto" ? reachOf(skill).cond : "";
  return cond ? [cond] : [];
}
/** 這條技能管不管得到這件事（看技能的「什麼時候」有沒有講到特定的事、特定的人） */
export function skillFits(skill, text) {
  if (skill?.places) { const at = placesIn(text); if (at.length && !at.some((p) => skill.places.includes(p))) return false; }
  const about = onlyAbout(skill), low = String(text || "").toLowerCase();
  return !about.length || about.some((w) => low.includes(w.toLowerCase()));
}

/** 這條「先問我」的技能會停在哪：out 對外發出去的那一站之前｜step 你點名的那個模組之前 */
export const askStop = (skill) => (!skill?.scope?.length || BEFORE_OUT.test(skill.raw || skill.then || "") ? "out" : "step");

const RULE_CUT = new RegExp(`^(.*?)(${RULE_WORD})(.*?)(都要|都先|都|就要|就|一律|要先|要|先)(.+)$`);
const NEG_CUT = new RegExp(`^(.*?)(${RULE_WORD})(.*?)((?:不用|不必|不需要|不要|不能|不可以|不准|別|免).+)$`);      // 比對前要先遮過（veil）
const NEG_END = /(?:不用|不必|不需|不|(?:^|[^特分個區])別|(?:^|[^避以難])免)$/;

/** 把一條規則切成「什麼時候」和「怎麼做」。cut＝有沒有找到可以切的地方 */
function whenThen(full) {
  const trim = (x) => x.replace(/^[，,、\s]+|[，,、\s]+$/g, "");
  const s = full.replace(/([點分天日號週月年時])以後/g, "$1之後").replace(/^(?:還有|另外|對了)?[，,、\s]*請?(?:記住|記得)[，,、\s]*/, "");      // 開頭的「記住」不是規則的一部分
  let m = s.match(RULE_CUT);
  // 「不用先問我」「不要發」的「先、要」是否定句的一部分，不能從那裡切開（不然名字會變成「報價不用：先問我」，意思剛好相反）。
  // 「以後新品不用等我確認」沒有「都、就」可以切，也從「不用」切：前面的「新品」才留得住，不會變成每件事都不用問
  if (!m || NEG_END.test(m[3])) {
    const neg = veil(s).match(NEG_CUT);
    if (neg) { const a = neg[1].length, b = a + neg[2].length, c = b + neg[3].length; return { when: trim(s.slice(0, a) + s.slice(b, c)), then: s.slice(c), cut: true }; }
  }
  if (m) return { when: trim(m[1] + m[3]), then: (/先/.test(m[4]) ? "先" : /要$/.test(m[4]) && /^我/.test(m[5]) ? "要" : "") + m[5].replace(/^[，,、\s]+/, ""), cut: true };
  m = s.match(/^(.*?)(不要再|別再|不用再)(.+)$/);
  if (m) return { when: m[1].replace(/以後|往後|今後|記住|[，,、\s]+$/g, "").trim(), then: m[2] + m[3], cut: true };
  return { when: "", then: s.replace(/^(以後|往後|今後|從現在起|從今天起|從現在開始|從今天開始|一律|凡是)[，,、\s]*/, ""), cut: false };
}

/* 沒說「以後」，但整句都在講要不要先問（都同意、不要一直問我、群發要先問我、三千以下的貨款直接付）：也是規則。
   有講到要做哪一件的（把新品發到 IG，不用問我｜退費給小安，先問我）是那一件事，不是規則 */
const JOBBY = new RegExp(`幫我|幫忙|麻煩|順便|(?:^|[，,、。\\s])(?:請(?!先)|把|將)|發到(?!貨)|(?:通知|發給|寄給|傳給|報價給|退(?:費|款|錢)?給)(?!我|客人|顧客|買家|會員|客戶|[^，,。]{1,8}的)|給(?:${PERSON.source})(?!的|那邊)|(?:寫|做|排|算|弄|整理)好(?!了?(?:$|[，,。]))|寫[一兩]|做[一兩]`);
const NOD_WORD = /問|確認|同意|看過|給我看|讓我看|過目|報備|點頭|經過我|等我|決定|作主|做主|看著辦|交給|自動|放手|全權|說了算|先跟我|要跟我|吵我|煩我|按/;
const SUM = /\d[\d,]*\s*(?:元|塊|萬)|NT\$?\s*\d/i, BEFORE_TODAY = /^(?:我|老闆)?(?:剛剛|剛才|昨天|上次|之前|早上)(?:我)?(?:說|講|交代)(?:的|過)?/;
const THIS_TIME = /今[天晚日]|明[天晚日早]|後天|本週|(?:這|下|上)(?:個|一)?(?:禮拜|星期|週|周|次|批|檔)|先(?:不要|別)|[叫請讓跟]|通知|告訴|[嗎?？]/;
const TELLING = new RegExp(`(?:(?:跟|和|向|回覆|回)\\s*${WHO}\\s*(?:說|講|[:：])|(?:通知|告訴|轉告)\\s*${WHO})[，,:：\\s]*(?!的|要|先|都|直接|自動|不用|就|可以|之前|前|時)[^，,。；;！!\\n]{2,}`);
const isPermit = (raw, parts) => {
  if (!parts.length || JOBBY.test(raw)) return false;
  const t = raw.replace(BEFORE_TODAY, ""), said = parts.map((p) => ({ p, items: itemsOf(p) }));
  if (OCCASION.test(t) || HURRY.test(t) || THIS_ONE.test(t)) return false;
  if ((QTY.test(t) || SUM.test(t)) && !parts.some((p) => limitIn(p.what))) return false;
  const named = ({ p, items }) => items.some((x) => x.kinds.size > 0 || x.scope.length > 0 || x.who.length > 0 || x.topics.length > 0 || x.limit), nod = NOD_WORD.test(raw);
  if (!said.every((x) => x.p.all || x.p.scold || named(x) || (parts.length > 1 && said.some(named)))) return false;
  // 前半句講了要做的事、還講了內容，後半句才說要不要問的：是那一件事
  if (raw.split(/[，,]/).some((c) => !askParts(c).length && itemsOf({ effect: "ask", what: c, did: "" }).some((x) => (x.kinds.size || x.scope.length) && x.words.length && !x.owned))) return false;
  if ((parseClock(raw) || parseRecur(raw) || PART_RE.test(raw)) && !nod && parts.length < 2 && !(/直接/.test(parts[0].tone) && !parseClock(raw) && said[0].items.some((x) => x.kinds.size))) return false;                  // 每天早上九點自動發文：是在排時間
  if (parts.length > 1 || parts[0].scold) return true;
  const [one] = said, { p } = one;
  if (p.all) return nod;                                   // 光說「直接做」：是在講眼前這一件
  return p.odd || (p.lead ? p.effect === "ask" || nod || one.items.every((x) => x.limit || !x.words.length || x.owned || x.who.length) : p.effect === "auto" && NOD_WORD.test(p.tone));      // 「先給我看報表」是一件事，「報表先給我看」才是規則
};
/** 「群發要先問我嗎？」是在問，不是在交代規矩；「以後可以不用問我嗎」「以後都直接發好嗎」是客氣的說法 */
const WHAT_FOR_ME = /^(?:請問|那|所以)?(?:現在|目前|今天|等一下|還)*(?:有|是)?(?:沒有|什麼(?!都|也)|哪些|哪幾?[件個]|誰|幾[件個])[^，,。；;]{0,8}(?:要|等|需要|輪到)(?:我|老闆)(?:來|去|先|親自)?[^，,。；;]{0,5}[\s?？。!！]*$/;
const asksBack = (raw, parts = []) => !parts.some((p) => p.scold) && (WHAT_FOR_ME.test(raw) || /^(?:如果|要是|假如|萬一)[^，]{0,3}(?:以後|都)|會不會|是不是|有沒有|是否|會怎(?:麼)?樣|(?:會出|出)(?:錯|事)/.test(raw.replace(/(?:不用管|不要管|別管|不管|無論|不論|看看?)[^，,]{0,8}?(?:會不會|是不是|有沒有|是否)/g, ""))
  || (/(?:嗎|[?？])[\s?？。!！]*$/.test(raw) && !/(?:好|可以|ok|[^執進發流舉旅銀]行)嗎|可以不|可不可以|能不能|能否|可否/i.test(raw)));

/**
 * 這句話是不是一條「以後都照這樣做」的規則。是的話回傳技能（還沒存），不是就回 null。
 * effect：ask 要先問我｜auto 不用問直接做｜time 固定時間｜mute 不要通知｜prefer 做法偏好｜note 備註
 */
export function detectSkill(text) {
  const raw = String(text || "").trim();
  if (raw.length < 3 || askedRule(raw)) return null;
  // 別人說的話、要跟客人講的內容先放一邊，剩下的才是你對調度員說的
  // （前面已經有「以後、每次…」的，像「每次通知客人到貨都要先問我」，那是規則自己在講通知這件事，不算）
  const own = raw.replace(QUOTED, (m, ...rest) => (RULE_LEAD.test(raw.slice(0, rest[rest.length - 2])) ? m : ""));
  const never = neverOf(own);
  if (never && never.ids.every((id) => ASK_BY_ID.has(id) || ["cs", "ship"].includes(id))) {
    const then = own.replace(new RegExp(`^(?:${RULE_WORD}|都|[，,、\\s])+`), "").replace(/[。.!！\s]+$/, "").replace(/(?:了|啦|喔)+$/, "");
    return { name: then, when: "每次", then, scope: [...new Set(never.ids.map((id) => (BY_ID.has(id) ? id : ASK_BY_ID.get(id).home[0])).filter(Boolean))], effect: "ask", kinds: never.ids, never: true, raw, clock: undefined, ...(never.who ? { who: never.who } : {}), ...(never.sends ? { sends: true } : {}), ...(never.places.length ? { places: never.places } : {}) };
  }
  const tell = tellWhen(raw);
  if (tell?.first) return STANDING.test(raw) ? detectSkillOf(raw) : detectSkillOf(tell.first);
  if (tell && !(STANDING.test(raw) && askParts(raw).some((p) => /先|才|再/.test(p.tone)))) {
    const who = tell.when.match(PERSON)?.[0], scope = tell.done ? [] : keyModules(tell.when);
    return { name: `${tell.when}：跟你說一聲`, when: tell.when, then: "跟你說一聲", scope, effect: "note", tell: tell.done ? "done" : "when", raw, clock: undefined, ...(who ? { who } : {}) };
  }
  if (FINISH.test(raw)) return null;                         // 「對完帳跟我說」：是叫你去對帳
  return detectSkillOf(raw);
}
const FINISH = /^(?:請|麻煩|幫我|記得)*(?:寫|做|畫|發|寄|傳|貼|回|查|對|排|算|出|整理|處理)(?:好|完)(?!了|就|再|之後|以後|後|才|都|先)[^，,了]{1,8}(?:之後|以後|後)?(?:就|再|要|請)*(?:提醒|通知|告訴|叫|跟)我(?:說|講)?(?:一聲|一下)?[。.!！\s]*$/;
function detectSkillOf(raw) {
  const own = raw.replace(QUOTED, (m, ...rest) => (RULE_LEAD.test(raw.slice(0, rest[rest.length - 2])) ? m : ""));
  const pair = PAIRS.some((re) => re.test(own)), dayOff = own.length <= 24 && !THIS_TIME.test(own) && !!avoidOf(own) && keyModules(own).length > 0, standing = dayOff || STANDING.test(own), said = askParts(own), permit = isPermit(own, said) && !TELLING.test(raw);
  if ((!permit && raw.length < 4) || (said.length && asksBack(raw, said))) return null;
  if (!permit && !STRONG.test(own) && ((!pair && !WEAK.test(own) && !dayOff) || (said.length && !standing && own.split(/[，,]/).some((c) => JOBBY.test(c) && !askParts(c).length)))) return null;
  if (!standing && OCCASION.test(raw)) return null;            // 「這次…」「今天不要再通知我了」是這一次的事
  if (!standing && HURRY.test(raw) && !IF_THEN.test(own)) return null;      // 「不要再拖了，馬上出貨」是一件急事，不是規則
  // 只有「不要再／別再…」、後面又接著交代事情的（不要再拖了，把小安的訂單出貨）：是催一句再交代一件事，不是規則。
  // 講的是調度員跟你之間的事（不要再問我了，直接發）才是規則
  if (!permit && !STRONG.test(own) && !pair && !standing && /[，,]/.test(own.replace(/[，,\s]+$/, "")) && (!WEAK_ME.test(own) || exclaims(own))) return null;
  // 「…，只有／除了付款、群發才問」後面那段是例外：不是這條技能要管的模組，「什麼時候、怎麼做」也先看前面那段
  const head = raw.split(EXCEPT)[0] || raw;
  const tail = raw.slice(head.length);
  let cut = tail ? whenThen(head) : null;
  // 前半句自己就是一句完整的話（「以後全部直接做」）也算，不然會從例外那半句切開、名字變成相反的「先問我」
  if (cut && (cut.cut || cut.then.length >= 4)) cut.then += tail; else cut = whenThen(raw);
  let when = cut.when, then = cut.then.replace(/[。.!！\s]+$/g, "");
  const short = (x) => (x.length > 22 ? x.slice(0, 21) + "…" : x), fix = troubleOf(head);
  if (fix !== undefined) return { name: short(raw.replace(/[。.!！\s]+$/g, "")), when: "卡住的時候", then: fix ? "先自己想辦法，別的 bot 一起幫忙" : "停下來等我看", scope: [], effect: "note", raw, clock: undefined, fix };
  let scope = keyModules(head);
  // 寫短一點、便宜一些：是做法，不是時間
  const style = /用|改|優先|找|選|放|加|附|一點|一些/.test(then) ? "prefer" : "note";
  // 前半句說「全部同意、直接做」的，就是直接做；後面「只有…要先問我」是例外，不會把整條變成先問
  const headAuto = NO_ASK.test(head) || NO_ASKING.test(veil(head)) || (!!tail && saysAuto(head) && !ASK.test(head));
  // 只說「自動…」、又有講幾點或每天的（以後每天晚上八點自動群發）：時間要留著，所以先照「固定時間」存，另外記一筆「不用問」（free）
  const timed = !!parseClock(raw) || !!parseRecur(raw), selfOnly = timed && SELF_RUN.test(veil(raw)) && !AUTO.test(veil(raw)) && !NO_ASK.test(raw);
  // 「不要直接傳給客人」先看：是「先問我」，不是直接做
  let effect = negatedDirect(raw) ? "ask" : headAuto && !selfOnly ? "auto" : ASK.test(raw) ? "ask" : saysAuto(raw) && !selfOnly ? "auto" : MUTE.test(raw) ? "mute" : null;
  // 一段一段讀出來的（asking.js）聽得懂更多說法：先跟我說、要我點頭、五千以下的直接付。只是每天幾點「給我看」的，不是在說要不要先問
  const says = (said.find((p) => p.all) || said[0])?.effect, faint = timed && said.every((p) => !/先|才|同意|點頭|看過|不用|不要|不必|別|直接|自動|決定/.test(p.tone));
  if (says && !selfOnly && !faint && [null, "auto", "ask"].includes(effect)) effect = says;
  if (effect === "auto" && !said.length && !selfOnly) effect = null;      // 「直接加到名單裡」「自動把名單列給我」：在講怎麼做，不是在講要不要問
  // 只講某一次的（下次小安再問就直接報價）：不能變成「每一筆都不用問」，先記成備註
  if (effect === "auto" && /下次/.test(raw) && !standing && !/都|每/.test(raw)) effect = "note";
  // 講到某一個人的（以後小安的報價都直接傳）：只管那個人的事
  const who = head.match(PERSON)?.[0];
  if (/^(?:是|會)?(?:這樣|那樣|一樣|如此|沒事)[了啦喔嗎呢]?$/.test(then.split(/[，,]/)[0])) return null;      // 「每次都這樣」是抱怨，沒有要調度員照做的事
  let clock = parseClock(raw) || undefined, avoid;
  if (!effect) {
    avoid = avoidOf(raw);
    // 「晚上不要發文」是那一段時間不做，不是固定在晚上做；講不清楚是哪一段的（十點以後不要發）就先記成備註，絕對不存成固定時間
    if (avoid || notAtTime(raw)) { effect = avoid ? "time" : style; clock = undefined; }
    else effect = clock || parseRecur(raw) ? "time" : style;
  }
  const except = effect === "auto" ? exceptOf(tail) : null;
  // 「全部同意不要再問我」「以後都自動執行」：什麼都算，不是只管某一種事。後說的算數，在它之前說過的「先問我」都不算了
  const sweeping = effect === "auto" && !who && (said.some((p) => p.all && p.effect === "auto") || (!scope.length && !onlySends(head) && nothingElse(head)));
  const begging = effect === "ask" && !who && !scope.length && said.some((p) => p.all && p.effect === "ask");      // 「以後全部都要先問我」：之前說過的「直接做」都不算了
  if (sweeping) scope = [];
  else if (effect === "ask" && said.some((p) => !p.all && p.effect === "ask" && itemsOf(p).some((x) => x.them))) scope = [...new Set([...scope, "cs", "quote", "ship", "blast"])];
  // 「以後不用每次都要我點頭」：切開來會變成「不用每次：我點頭」，意思剛好相反。整句留著
  if ((sweeping || begging) && when) { when = ""; then = raw.replace(new RegExp(`^(?:${RULE_WORD})[，,、\\s]*`), "").replace(/[。.!！\s]+$/g, ""); }
  if (then.length < 2 || /^(?:就)?(?:好|行|可以|對)了?$/.test(then)) { when = ""; then = raw.replace(new RegExp(RULE_WORD, "g"), "").replace(/^[，,、\s]+|[。.!！\s]+$/g, ""); }
  if (when.length > 8 && !plainWords(then.replace(NO_ASKING, "").replace(/先|問|看過?|直接做|同意/g, ""))) { then = `${when}，${then}`; when = ""; }
  const name = (sweeping || begging) && !when && then.length < 6 ? raw.replace(/[。.!！\s]+$/g, "") : (when && when.length <= 8 ? when + "：" : "") + then;
  const skill = { name: short(name), when: when || "每次", then, scope, effect, raw, clock };
  if (avoid) skill.avoid = avoid;
  if (except) skill.except = except;
  if (who) skill.who = who;
  if (sweeping || begging) skill.kinds = "all";
  if (effect === "ask" && !scope.length && NO_UNDO.test(head)) skill.kinds = ASKS.filter((a) => a.hard).map((a) => a.id);      // 「不能反悔的都要先問我」
  if (effect === "time" && selfOnly) skill.free = true;
  if (effect === "ask" && !skill.kinds && !who && scope.length && !scope.some(gated) && !deedsOf(raw, true).size && toldOnly(skill)) { skill.effect = "note"; delete skill.except; }
  return skill;
}
/** 「以後到貨都跟我說一聲」「有新訂單都通知我」：做完跟你說，不用停下來等你。付錢、發文、報價這種平常就會先問的，照樣先問 */
const gated = (id) => ASKS.some((a) => a.home.includes(id) || a.id === id);
export const toldOnly = (skill) => /(?:跟|通知|告訴|提醒|回報|報告)(?:給)?我(?:說|講|知道|報告|回報)?(?:一聲|一下)?[。！!\s]*$/.test(skill?.raw || "") && !/先|再|才|等|同意|確認|決定|看過|可不可以|能不能|前/.test(skill.raw);

// 把「以後、全部、都、直接、自動、同意、不用問我…」拿掉之後什麼都沒剩：真的是在說「全部」。
// 還剩別的字（客人生日、小事、退貨、付現）的，就不是什麼都放行：只管點名的那一種，或收得回來的事
const ALL_WORDS = new RegExp(`${RULE_WORD}|一律|凡是|永遠|自動化|全自動|全部|全都|通通|一切|所有|每件|什麼|任何|整個|事情?|工作|任務|東西|步驟|交代|交待|吩咐|交給|調度[台員]|bot|直接|自動|自己|執行|處理|完成|進行|決定|作主|做主|搞定|看著辦|放行|批准|同意|可以|沒問題|不用|ok|讓|由|幫|替|給|我們?|你|妳|都|就|去|來|做|跑|照|辦|好|行|的|了|吧|啦|囉|喔|哦|啊|請|也|先問|完全?`, "gi");
const nothingElse = (head) => !veil(head).replace(FREE_ALL, "").replace(ALL_WORDS, "").replace(/[\s，,、。.!！；;～~]+/g, "");
const SMALL = /小事|瑣事|(?:一般|平常|普通)的/;
const SWEEP = /全部|通通|一切|什麼都|所有的?事|每件事|(?:都|一律)(?:可以)?同意|自動(?:執行|處理|完成|進行)|全自動|自己(?:決定|處理|作主|做主|搞定)|直接(?:做|處理|執行)/;
/* 「以後卡住都自己解決」「以後遇到問題，AI 互相幫忙排除」「以後卡住先跟我說」：講的是做到一半卡住怎麼辦，不是哪一種事要不要先問。
   「客人有問題都先問我」是在講客人的問題，不算 */
const TROUBLE = /^(?:如果|要是|萬一)?(?:ai們?|bot|機器人|你們?|妳們?|它們?|事情|任務|工作|做到一半|中間|過程|自己)*(?:裡面|之間|中)?(?:有|又|再|遇到|碰到|發生|出現|出|還是|不小心)*(?:了|什麼|任何)*(?:問題|狀況|差錯|出錯|錯誤?|卡住|卡關|失敗|意外|做不下去|做不了)(?:了|的時候|時候|時|的話|的)*/i;
const SOLVES = /(?:自己|自動|互相|合作|一起|幫忙)[^，,。；;]{0,8}(?:排除|解決|處理|修正|修)(?:掉)?(?:所有的?|任何)?(?:問題|狀況|錯誤|障礙)/;
const BY_SELF = /(?:自己|自動|互相|合作|一起|想辦法)[^。；;]{0,10}(?:解決|處理|排除|搞定|想辦法|修|幫忙|看)|互相(?:幫忙|合作)|自己(?:來|試)/, TELL_ME = /(?:問|告訴|通知|叫|找|跟|給|讓|等)我|停下來|停住/;
/** 這條規則在講「卡住怎麼辦」嗎：true 自己解決｜false 先停下來等我｜undefined 不是在講這個 */
function troubleOf(text) {
  const t = veil(text).replace(new RegExp(`${RULE_WORD}|記住|請|[\\s，,、]`, "g"), "");
  if (/客人|顧客|買家|會員|廠商|供應商/.test(t)) return undefined;
  const m = t.match(TROUBLE), rest = m ? t.slice(m[0].length) : "";
  if (m && BY_SELF.test(rest) && !negatedDirect(rest)) return true;
  if (m && TELL_ME.test(rest) && !NO_ASKING.test(rest)) return false;
  return SOLVES.test(t) && !negatedDirect(t) ? true : undefined;
}

/** 「以後都直接發」：講的是發出去這個動作，沒有說付款、刪檔那些也可以 */
const onlySends = (text) => /直接\s*(?:發|貼|po|寄|傳|回|送|報|通知)|自動(?:發|貼|回|寄|傳|通知)/i.test(text) && !SWEEP.test(text);
/**
 * 一條規則點名了哪幾種收不回來的事（以後跟廠商下單都直接下 → buy）。照整句讀一次、拿掉「以後…都直接…不用問我」再讀一次，
 * 兩次都這樣說才算：「以後客人下單都直接回覆」是在講回覆，不能變成向廠商下單不用問。
 */
const DEED_KIND = { order: ["buy"], deal: ["buy"], pay: ["buy"], cost: ["cost"], back: ["back"], every: ["every"], raw: ["raw"], erase: ["erase"] };
function deedsOf(text, any = false) {
  const said = (t) => new Set(hear(t).deeds.flatMap((d) => DEED_KIND[d.kind]));
  const bare = String(text || "").replace(FREE_HAND, "").replace(new RegExp(`${RULE_WORD}|一律|都|就|直接|自己|自動|全部|要?先(?:問我|給我看過?)`, "g"), "").replace(/[，,\s]+$/, "");
  const a = said(text), b = said(bare), got = new Set(any ? [...a, ...b] : [...a].filter((k) => b.has(k)));      // any＝「先問我」用：兩次有一次這樣說就算，寧可多問
  // 「先問我」常常只講是什麼錢（以後房租、運費都先問我；以後尾款都先問我），沒有說「付」：也聽得懂
  if (any && !got.size) {
    if (/房租|運費|水電|電費|薪水|薪資|廣告費|保險|月租|雜支/.test(text)) got.add("cost");
    if (/貨款|尾款|訂金|定金/.test(text)) got.add("buy");
  }
  // 只說「付款、付錢、匯款」，沒說付給誰：付給廠商的、付別的錢，都算
  if ((got.has("buy") || got.has("cost") || any) && /付款|付錢|付清|匯款|匯錢|轉帳|花錢|用錢|出錢/.test(text) && !/廠商|供應商|工廠|貨款|尾款|訂金|定金|下單|叫貨|訂貨|進貨|房租|運費|薪|水電|電費|廣告/.test(text)) got.add("buy").add("cost");
  return got;
}

/* 「晚上不要發文」「不要在下午群發」：早上下午後面直接接不要、別、不能…，或反過來 */
const notDo = (bie) => `不要|不能|不准|不可以|不可|不行|不用|不必|${bie}(?![的人家])|不(?=發|寄|傳|貼|推|回|做|排|上架|出貨|群發|通知)`;
const NOT_DO = notDo("(?:^|[^特分個區])別");           // 「特別、分別」的別不算
const AVOID_A = new RegExp(`(${PART})(?:的時候|時|都|一律|就)?\\s*(?:${notDo("別")})`);
const AVOID_B = new RegExp(`(?:${NOT_DO})\\s*(?:在|於)?\\s*(${PART})`);
const NOT_DO_RE = new RegExp(NOT_DO);
const PART_RE = new RegExp(PART);
const DAY_OFF = "(?:週末|周末|假日|(?:每個?)?(?:禮拜|星期|週|周)[一二三四五六日天](?:[、和跟到至]?(?:禮拜|星期|週|周)?[一二三四五六日天])*)";
const DAY_OFF_A = new RegExp(`(${DAY_OFF})(?:的時候|時|都|一律|就|是|(?:公?休|休息|放假|沒開|不上班)[，,\\s]*|整天)*(${PART})?(?:的時候|時|都|一律|就)*\\s*(?:${notDo("別")})`);
const DAY_OFF_B = new RegExp(`(?:${NOT_DO})\\s*(?:在|於)?\\s*(${DAY_OFF})(${PART})?`);
/** 「禮拜天、週末」是哪幾天 */
function daysOff(word) {
  if (/週末|周末|假日/.test(word)) return [0, 6];
  const ds = [...word.replace(/禮拜|星期|週|周|每個?/g, "").matchAll(/[一二三四五六日天]|到|至/g)].map((m) => m[0]), out = [];
  for (let i = 0; i < ds.length; i++) {
    if (!/[到至]/.test(ds[i])) { out.push(WEEK[ds[i]]); continue; }
    for (let d = (out[out.length - 1] + 1) % 7, n = 0; n < 7 && d !== WEEK[ds[i + 1]]; n++, d = (d + 1) % 7) out.push(d);
  }
  return [...new Set(out)].sort((a, b) => a - b);
}
/** 「以後晚上不要發文」→ 要避開的時段 { from, to }（從 0 點算起的分鐘）；不是這種句子就是 null */
function avoidOf(raw) {
  const c = parseClock(raw);
  if (c && !c.vague) return null;                          // 有講幾點的（十點以後不要發）不是一整段
  const off = raw.match(DAY_OFF_A) || raw.match(DAY_OFF_B);
  if (off) { const p = off[2] && partOf(off[2]), days = daysOff(off[1]); if (days.length) return { from: p ? p[2] : 0, to: p ? p[3] : 1440, days }; }
  const m = raw.match(AVOID_A) || raw.match(AVOID_B);
  const part = m && partOf(m[1]);
  return part ? { from: part[2], to: part[3] } : null;
}
/** 同一個半句裡有時間、又說不要做：是「那個時間不要」，不能當成「固定那個時間做」 */
const notAtTime = (raw) => raw.split(/[，,。；;]/).some((c) => NOT_DO_RE.test(c) && (PART_RE.test(c) || !!parseClock(c)));

/* 「…，只有發文和報價才問」「…，除了新品」「…，只有付款、刪檔才問」：後面點名的模組、哪一種事是例外（還是先問）。
   「只有…這類不能反悔的才問」：收不回來的事都是例外（hard）。 */
const NO_UNDO = /不能反悔|不能後悔|收不回來/;
const EXCEPT_KINDS = [["buy", /付款|付錢|匯款|下單|叫貨|訂貨|訂金|尾款|貨款|錢的|花錢|用錢|跟錢|金錢|金流/], ["cost", /付款|付錢|匯款|房租|運費|薪|錢的|花錢|用錢|跟錢|金錢|金流/], ["back", /退款|退錢|退費|(?:^|[^花用])錢的|跟錢|金錢|金流/], ["every", /群發|推播|廣播|所有客人|全部客人|每個客人/], ["raw", /原檔|原始檔|原圖/], ["erase", /刪/]];
function exceptOf(tail) {
  if (!tail) return null;
  if (NO_UNDO.test(tail)) return { scope: [], topics: [], hard: true };
  if (!/除了|除外|例外|不算/.test(tail) && !/問|給我看|讓我看|看過|等我|經過我|確認|同意/.test(tail)) return null;    // 「但是要標預購」是多交代一句，不是例外
  const who = tail.match(PERSON);                          // 「只有小安要先問我」：講到小安的那件事照樣問
  const scope = keyModules(tail), topics = [...topicsIn(tail), ...(who ? [who[0]] : [])];
  const kinds = EXCEPT_KINDS.filter(([, re]) => re.test(tail)).map(([k]) => k);      // 例外寧可多算：多問一次，好過少問一次
  return scope.length || topics.length || kinds.length ? { scope, topics, ...(kinds.length ? { kinds } : {}) } : null;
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
const REQUEST = /幫我|幫忙|請幫|請你|麻煩(?!了|你了|妳了)|順便|另外|然後|(?:^|[^我你妳])(?:查|看|問|對|整理|確認|處理|回|找|算|改|聯絡|更新|準備|檢查|發|寄|做|寫)一下|^請(?!記|不要|別|注意|照|務必|一定)/;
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
  if (askParts(t).length && !JOBBY.test(t) && !THIS_ONE.test(t) && (!QTY.test(t) || limitIn(t))) return false;      // 「群發要先問我」「小安的要跟我確認」：還是在講規矩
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
  const out = [], always = (x) => (STANDING.test(x) ? x.trim() : `以後${x.trim()}`);
  const permits = (x) => { const parts = askParts(x); return isPermit(x, parts) && parts.some((p) => !p.all && itemsOf(p).some((i) => i.kinds.size || i.scope.length || i.who.length || i.limit)); };
  // 括號裡補一句規則（幫我把新品文案發到 IG（以後發文都先給我看））：當成另外一句
  const whole = mend(text).replace(/[^。！!；;\n?？]*[?？](?=\s*[^\s?？])/g, (m) => (askedRule(m) ? `${m}。` : m)).replace(/[（(]([^（()）]{4,})[)）]/g, (m, x) => (detectSkill(x) ? `。${x}。` : m));
  for (const part of whole.split(/[。！!；;\n]+/)) {
    // 沒有標點的「把新品發到臉書以後都不用再問我了」：前面是一件事，後面是規矩
    const bits = part.split(/([，,]|[、\s]+(?=(?:幫我|請幫|麻煩幫))|(?=(?:但是?|不過|可是)[^，,]{0,8}(?:不要|別|不能|不准|不可|不行)))/).flatMap((x, i) => { const m = i % 2 ? null : MID_RULE.exec(x); return m && !/(?:說|講|問|表示|告訴|通知|留言)[「『：:\s]*$/.test(m[1]) && (isJobClause(m[1]) || /^\s*(?:請|麻煩|先|順便)?(?:把|將|幫)/.test(m[1])) && askParts(m[2]).length ? [m[1], "，", m[2]] : [x]; });
    let cur = bits[0];
    if (out.length) { const was = out[out.length - 1], k = detectSkill(was); if (k?.effect === "auto" || SWITCH.test(was.trim())) cur = banAfter(cur, k) || cur; }      // 「以後都直接做。付款不要」
    for (let i = 1; i < bits.length; i += 2) {
      const next = (bits[i + 1] || "").trim();
      if (next && askedRule(`${cur}，${next}`)) { cur += bits[i] + next; continue; }      // 「發文，會先問我嗎」：是同一句
      if (next && (askedRule(cur) || (askedRule(next) && !/^(?:如果|要是|除非)/.test(cur)))) { out.push(cur); cur = next; continue; }      // 「以後發文都直接發，退款會先問我嗎」：後半句是在問
      const k = detectSkill(cur), on = SWITCH.test(cur.trim()), ban = next && (on || standsAlone(k, cur)) ? banAfter(next, k) : "";
      if (ban) { out.push(cur); cur = ban; continue; }                 // 「以後都直接做，不要付款」：付款另外一條
      if (next && on && !OFF_SWITCH.test(cur) && EXCEPTS.test(next)) { cur = `以後全部直接做，${next}`; continue; }      // 「打開自動執行，除了付款」
      if (next && on) { out.push(cur); cur = next.replace(BUT, ""); continue; }      // 「打開自動執行，然後…」
      if (next && neverOf(always(cur))) {
        const others = next.replace(OTHERS, "");
        if (others !== next && askParts(others).some((p) => p.effect === "auto")) { out.push(always(cur)); cur = `以後${/^(?:都|全|通通|一律)/.test(others) ? "" : "都"}${others}`; continue; }      // 「不要付款，其他都直接做」
        if (STANDING.test(cur)) {
          if (UNLESS.test(next)) continue;                             // 「以後不要群發，真的要發先問我」：本來就是這個意思
          if (askParts(next).length) { out.push(cur); cur = always(next); continue; }
          if (isJobClause(next) || RULE_START.test(next) || keyModules(next).length) { out.push(cur); cur = next; }      // 其他的是原因（客人會嫌煩），不用記
          continue;
        }
      }
      let cut = false;
      if (next && troubleOf(cur) === undefined && troubleOf(`${cur}，${next}`) !== undefined) cut = false;      // 「以後遇到問題，AI 互相幫忙解決」：一條規則，不是一條規則加一件事
      else if (next && k && justExclaims(cur.trim()) && isJobClause(next)) cut = false;      // 「不要再問了，幫我…」：是一件事，不拆成一條規則
      else if (next && justPolite(cur) && detectSkill(next)) { cur = next; continue; }                        // 「請記住，以後…」：前面那句只是開場白
      else if (next && standsAlone(k, cur)) {
        const k2 = RULE_START.test(next) ? detectSkill(next) : null;
        cut = isJobClause(next) || asksMe(next, cur) || (!!k2 && (k2.scope.length > 0 || !["note", "prefer"].includes(k2.effect)));
      } else if (next && !k) cut = RULE_START.test(next) || (RULE_AFTER_JOB.test(next) && !!detectSkill(next)) || (isJobClause(cur) && permits(next));
      if (cut) { out.push(cur); cur = next; }
      else if (!(standsAlone(k, cur) && justPolite(next))) cur += bits[i] + (bits[i + 1] || "");      // 規則後面的「麻煩了、請記住」不用留在技能裡
    }
    out.push(cur);
  }
  for (let i = 0; i < out.length; i++) {
    const m = ONE_OFF.exec(out[i]);
    if (!m || !STANDING.test(out[i].slice(0, m.index)) || !askParts(m[1]).length) continue;
    const j = out.slice(0, i).reverse().find((x) => !detectSkill(x));
    out[i] = out[i].slice(0, m.index);
    if (j) out[out.indexOf(j)] = `${j}，${m[1]}`;
  }
  // 拆出來的後半句開頭的「然後、還有、另外」是接話用的，不是內容
  return out.map((x, i) => x.replace(/^[，,\s]+|[，,\s]+$/g, "").replace(i ? /^(?:然後|還有|另外|而且|對了)[，,\s]*(?=\S{2})/ : /^$/, "")).filter(Boolean).flatMap(untangle);
}
const OFF_SWITCH = /關|停|取消|不要|不用|別/, EXCEPTS = /^(?:但是?|不過)?(?:只有|除了)|除外|例外|不算$/;
const OTHERS = /^(?:其他|其餘|其它|剩下|別)(?:的)?(?:事情?|東西|工作|部分)?(?:的)?(?:以後|往後)?(?=都|全|通通|一律|就|可以|直接|自動|不用|不必|你)/;
const UNLESS = /^(?:除非|如果|要是|萬一|真的|一定|非得?|有需要)[^，,]{0,10}(?:問|跟|告訴|通知|經過|等|讓|給)我/;
const BUT = /^(?:但是?|不過|可是|只是|就是|還有|而且|然後|另外|順便|也|那)+[，,\s]*/, SLOPPY = /亂|隨便|隨意|擅自|自己|直接|答應(?:客人)?/g;
const VERB_OF = { post: "發文", blast: "群發", ship: "出貨", quote: "報價", cs: "回客人", pool: "叫貨" };
/**
 * 規矩後面接著說不要做哪一種事：回傳另外一條規矩，不是在講這個就是 ""。k＝前面那條
 *   不要付款、不要發 FB → 那一種以後都不做｜不要亂退款、錢的事不要動 → 那一種先問我｜不要晚上發、禮拜天不要發 → 那一段時間不做
 *   「不要發太多、不要寄錯、不要再問我」是前面那條的細節；「先給我看，不要發出去」只是再說一次：都不算
 */
function banAfter(clause, k) {
  const t = String(clause).trim().replace(BUT, "").replace(/[。.!！\s]+$/, "");
  if (t.length < 3 || t.length > 20 || !/不|別|禁止/.test(t) || (k?.effect === "ask" && /不用|不必/.test(t))) return "";      // 「發文先問我，報價就不用了」：不用問
  if (avoidOf(t)) {
    const said = keyModules(t).length ? t : t.replace(/(?:發|傳|貼|寄|做)(?:出去)?了?$/, VERB_OF[k?.scope?.[0]] || "$&");
    return detectSkill(`以後${said}`)?.avoid ? `以後${said}` : "";
  }
  const never = neverOf(`以後${t}`);
  if (never) return k?.effect === "ask" && !k.never && never.ids.every((id) => [...reachOf(k).deeds, ...(k.scope || [])].some((x) => x === id || HOME_OF[id] === x)) ? "" : `以後${t}`;
  const firm = t.replace(SLOPPY, ""), deed = firm.replace(NEVER_LEAD, "").replace(/(?:了|喔|啦)$/, "").trim();
  if (firm !== t && !/不|別|禁止/.test(deed) && neverOf(`以後${firm}`)) return `以後${deed}都要先問我`;
  const m = askParts(t).length ? null : /^(.{1,8}?)(?:的?(?:事情?|部分|方面|[那這](?:種|塊|部分)))?(?:都|就|絕對|千萬|你|先)*(?:不要|別|不准|不能|不可以?|不許)(?:碰|動|做|管|處理|弄|執行|插手)(?:了|喔|啦)?$/.exec(firm);
  const about = m && itemsOf({ effect: "ask", what: m[1], did: "" })[0];
  return about && (about.kinds.size || about.scope.length) ? `以後${m[1]}的事都要先問我` : "";
}
const ONE_OFF = /[，,]\s*(?:但是?|不過|只有|可是)?\s*(這(?:一)?(?:篇|次|件|筆|張|則|批)[^]*)$/;
const MID_RULE = /^(.*?[^，,。；;\s])\s*((?:以後|往後|今後|之後)(?:像?(?:這種|這類|這樣|這些)的?)?(?:都|也|就|全部|一律|不用|不要|不必|別|免|直接|要|先|可以)[^，,。；;]*)$/;

const ASK_TONE = /我|問|確認|請示|審/, HEAD_WORDS = new RegExp(`^(?:${RULE_WORD}|是|的|、|[，,\\s])+`);
/**
 * 一條規則裡講兩邊的，拆成一條一條，各管各的：
 *   「發文不用問我，群發要先問我」→ 發文不用問我｜群發要先問我
 *   「只有發文可以直接做」→ 都要先問我｜發文直接做
 *   「除了花錢的，其他都不用問我」→ 都不用問我，只有花錢的才問（一條帶例外的）
 * 只講一邊的、本來就聽得懂的「全部直接做，只有付款才問」，照原本那句，不動。
 */
function untangle(text) {
  const parts = askParts(text), all = parts.find((p) => p.all), rest = parts.filter((p) => !p.all);
  if (!parts.length || !detectSkill(text) || (parts.length < 2 && !parts[0].scold)) return [text];
  const mixed = parts.some((p) => p.effect !== parts[0].effect), items = new Map(parts.map((p) => [p, itemsOf(p)])), target = (p) => p.what.split("、").map((x) => x.replace(HEAD_WORDS, "")).filter(Boolean).join("、");
  if (!mixed && !parts.some((p) => p.scold) && !rest.some((p) => items.get(p).some((x) => x.limit || x.who.length || x.topics.length || x.words.length))) return [text];
  if (all?.effect === "auto" && rest.length && rest.every((p) => p.effect === "ask" && p.odd)) {
    const [head] = text.split(EXCEPT);
    return [head && askParts(head).some((p) => p.all && p.effect === "auto") ? text : `以後都不用問我，只有${rest.map(target).join("、")}才問`];
  }
  const names = (p) => items.get(p).some((x) => x.kinds.size || x.scope.length);
  return parts.map((p) => {
    const kin = !p.all && rest.find((y) => y !== p && names(y)), mine = kin && nounOf(items.get(kin)), cond = kin && items.get(kin).map(condName).filter(Boolean);
    const tone = !p.odd && p.tone && (p.effect === "ask" ? ASK_TONE.test(p.tone) && !/不/.test(p.tone) : NOD_WORD.test(p.tone) || /直接/.test(p.tone)) ? p.tone : "";
    let what = target(p), split = !!tone && !!p.post && p.pre != null;
    if (OTHER_ONES.test(what) && mine && cond.length) { what = `不是${cond.join("、")}的${names(p) ? what.replace(OTHER_ONES, "") || mine : mine}`; split = false; }      // 「小美的直接給，其他人要問我」「其他群發要給我看」
    else if (!p.all && !names(p) && mine) { what = `${what.replace(/的?$/, "的")}${mine}`; split = false; }
    if (split) return `以後${p.pre.replace(HEAD_WORDS, "")}${tone}${p.did || ""}${p.post}`;
    if (p.effect === "ask") return `以後${what || (tone && /^都/.test(tone) ? "" : "都")}${tone || (what ? "都要先問我" : "要先問我")}`;
    return `以後${what || "都"}${tone ? tone + (p.did || "") : what ? `直接${p.did || "做"}` : "不用問我"}`;
  });
}
/* ---------- 一次說的話，哪些是規矩、哪些是要做的事 ---------- */

// 「剛剛那句當我沒說」「昨天講的不算」「那條規則取消」：收回說過的那一條
const RETRACT = /^(?:算了[，,\s]*)?(?:把)?(?:我|老闆)?(?:剛剛|剛才|昨天|上次|之前|早上|前面|上面)?(?:我)?(?:說|講|交代|教|存)?(?:的)?([^，,。]{0,8}?)(?:那|這|上|前|最後)?一?(?:句|條)?(?:話|規則|規矩|技能)?(?:就)?(?:當(?:作)?我?沒(?:說|講)過?|不算(?:數)?|作廢|收回|取消|刪掉|拿掉)(?:吧|了|好了)*(?=$|[，,。])/, RETOLD = /說|講|交代|[句條](?!件)|規則|規矩|技能|沒說/;
// 「打開自動執行」「先不要自動執行」：就是設定裡的那個開關
const SWITCH = /^(?:請|麻煩|幫我|把|先)*(?:(?:打開|開啟|啟動|啟用|開|關掉|關閉|關上|關|停止|停掉|停用|停|取消|暫停|不要|不用|別)(?:再|了)?(?:這個|那個)?自動(?:執行|模式)|自動(?:執行|模式)(?:先|要|給我|幫我)*(?:打開|開啟|啟動|開起來|開著|開|關掉|關閉|關起來|關|停止|停掉|停|取消|不要)?)(?:了|吧|一下|好了)*$/;
const THIS_KIND = /(?:像)?(?:這|那)(?:種|類|樣|些)(?:的)?(?:事情?|東西|工作|任務|狀況|情況)?(?:的)?/, WIDE = /全部|全都|通通|統統|所有|一切|什麼|任何|每一?[件項樣個]|自動執行|自動化|其他|其餘/;
const DOES_KIND = [[/退/, ["back"]], [/付|匯|繳|轉/, ["buy", "cost"]], [/刪/, ["erase"]], [/下單|叫|訂|買/, ["buy"]], [/群發/, ["every"]], [/發|貼/, ["post", "every"]], [/傳|給|寄/, ["quote", "raw", "ship"]], [/報/, ["quote"]]];
// 叫停的說法
const DESK_DEED = "群發|推播|廣播|發文|貼文|po文|文案|宣傳圖|做圖|圖|付款|付錢|匯款|匯錢|轉帳|尾款|退款|退費|退錢|叫貨|下單|訂貨|進貨|補貨|採購|刪除|刪檔案?|報價|出貨|寄件|寄貨|寄出|通知|私訊|回覆|報表|對帳|找廠商|海巡";
const OFF = "取消|撤回|撤銷|收回|中止|終止|停掉|作罷|喊停|叫停|先停|停一下|停下來|暫停|停止", OFF_END = "(?:掉|了|吧|一下|好了|再說)*$";
// 「停、全部停下來」：正在做的都停｜「剛剛那件取消、那件事不用做了」：最近交代的那一件
const STOP_ALL = /^(?:請|快點?|趕快|馬上|立刻|先|叫(?:它們?|他們?|bots?|大家)?|欸|喂|通通|統統|全部|都|現在|給我)*(?:停(?:下來|止|住|手|工|掉|一下)?|暫停(?:一下)?|(?:不要|別)(?:做|動))(?:全部|所有(?:的)?(?:事情?|工作|任務)?)?(?:了|吧|一下)*$/i;
const THAT_ONE = "(?:(?:剛剛|剛才|上一?|前一?)(?:我)?(?:交代|說|講)?(?:的)?(?:那|這)?(?:件|個|項)?(?:事情?|工作|任務)?|(?:那|這)(?:件|個|項)(?:事情?|工作|任務)?)";
const STOP_LAST = new RegExp(`^(?:請|把|先|那|就)*${THAT_ONE}(?:先|就|都)*(?:${OFF}|(?:不用|不要|別|不)做?)${OFF_END}|^(?:請|先|把)*(?:取消|撤回|收回)(?:掉)?(?:${THAT_ONE})?${OFF_END}`);
// 「小安那件先停一下、端午的取消」：講的是哪一件的內容。「小安的訂單取消」是要去取消訂單，不算
const STOP_ABOUT = new RegExp(`^(?:請|把|先)*([^，,。；;那這]{2,10}?)(?:的(?:(?:那|這)(?:一)?[件個](?:事情?|任務)?)?|(?:那|這)(?:一)?[件個](?:事情?|任務)?)(?:先|就|都)*(?:${OFF}|停(?:一下|下來)?|(?:不用|不要|別)(?:再)?(?:做|處理|管|弄)?)${OFF_END}`);
const ANYONE = /^(?:客人|廠商|大家|老闆|會員|我們?|你們?|[他她它]們?|全部|所有|今天|明天|昨天|剛剛|剛才)$/;      // 太籠統，對不出是哪一件
const STOP_IT = new RegExp(`^(?:請|先|把|幫我)*(?:${OFF}|停|不要|別)(?:掉|做)?([^，,。；;那這]{2,10}?)(?:的)?(?:那|這)(?:一)?[件個](?:事情?|任務)?(?:了|吧|好了)*$`);      // 「取消小安那件」
// 停的是哪一種事：ASKS 的代號（跟著關卡走），或功能的代號。先看「不要」後面的動詞（圖先不要「發」＝不要發），再看在講什麼（「圖」不用做了）
const OFF_VERB = [[/^(?:動|碰)(?:到)?(?:我的)?錢/, ["buy", "cost", "back"]], [/^花(?:到)?(?:我的)?錢/, ["buy", "cost"]], [/^(?:發|傳|給|做|出|看)?(?:報表|報告|營業額|業績)/, ["report"]], [/^發(?:到貨|出貨)?通知/, ["cs", "every"]], [/^(?:發文|貼文|po文)/i, ["post"]], [/^(?:發(?![現票貨])|貼|po)/i, ["post", "every"]], [/^(?:寄|出貨)/, ["ship"]], [/^(?:付|匯|轉|繳)/, ["buy", "cost"]], [/^退/, ["back"]], [/^刪/, ["erase"]], [/^(?:下單|叫|訂|買|進貨|補貨|採購)/, ["buy"]], [/^報價/, ["quote"]], [/^(?:傳|給)/, ["quote", "raw", "cs"]], [/^回/, ["cs"]], [/^(?:私訊|通知|告訴)/, ["cs", "every"]]];
const OFF_KIND = [[/花錢的事/, ["buy", "cost"]], [/錢的事/, ["buy", "cost", "back"]], [/群發|推播|廣播/, ["every"]], [/退/, ["back"]], [/叫貨|下單|訂貨|進貨|補貨|採購|拼單/, ["buy"]], [/付|匯|轉帳|尾款|繳/, ["buy", "cost"]], [/刪/, ["erase"]], [/報價/, ["quote"]], [/報表/, ["report"]], [/對帳/, ["recon"]], [/海巡/, ["patrol"]], [/文案/, ["copy"]], [/圖|畫/, ["poster"]], [/發|貼|po/i, ["post"]], [/出貨|寄/, ["ship"]], [/通知|私訊|回覆/, ["cs", "every"]], [/廠商/, ["vendor"]]];
/** 「不要私訊所有客人」→ every｜「付款先不要付」→ buy、cost｜「圖不用做了」→ poster｜「不要付款和退款」→ 兩種都算 */
function offKinds(text) {
  const [first, ...more] = String(text).split(LISTED);
  return more.length && more.every((x) => x.length < 8) ? [...new Set([first, ...more].flatMap(offKind))] : offKind(text);
}
const LISTED = new RegExp(`(?:、|和|或者?|以及|還有|跟(?=(?:${DESK_DEED})))`, "i");
function offKind(text) {
  const verb = text.replace(new RegExp(`^.*?(?:不要|不用|不必|不能|別|不)(?:再|先|去|把)*(?:[跟向給](?:廠商|客人|他|她|${PERSON.source}))?`), "").replace(new RegExp(`^(?:先|再|都)*(?:${OFF})(?:掉)?`), ""), hit = (table, t) => table.find(([re]) => re.test(t))?.[1];
  const ids = hit(OFF_VERB, verb) || hit(OFF_KIND, verb) || hit(OFF_KIND, text) || keyModules(text);
  return /群發|推播|廣播|所有|全體|大家|每個|全部的?客/.test(text) && ids.includes("every") ? ["every"] : ids;
}
/**
 * 「以後不要群發」「不要再發文了」「再也不要跟廠商下單」：以後都不做這種事 → { ids 哪幾種, who 只管這個人, places 只管這幾個平台 }；不是在講這個就是 null
 * 還講了別的（不要半夜群發、報價不要寫成本、不要跟這個廠商叫貨）的是做法，不算。「不要自己下單」是先問我，也不算。
 */
const NEVER_LEAD = /(?:再也|永遠|絕對|千萬|從此)*(?:都|也|就|先|一律|全部|通通)*(?:不要|不准|不許|不可以|不能|不用|不必|別|禁止|停止)(?:再|去|來|給我|幫我|替我)*/;
const NEVER_REST = /了|啦|喔|吧|的事情?|的|把|動|碰|花|粉專|粉絲團|粉絲專頁|以及|還有|或者?|跟|給|對|向|任何|所有|每個|全部|廠商|客人|大家|會員|顧客|訊息|檔案|檔|東西|資料|貨款|貨|款|錢|單|文章|文|到|在|上|過去|出去|掉|發|貼|po|付|匯|退|刪|傳|寄|叫|訂|買|做|圖|ig|fb|instagram|facebook|threads|臉書|蝦皮|[\s、和跟或]/gi;
function neverOf(text) {
  const raw = veil(String(text || "").trim().replace(/[。.!！\s]+$/, ""));
  if (raw.length > 24 || /[，,？?嗎]/.test(raw) || !(STANDING.test(raw) || /再也|永遠|從此|(?:不要|別|不准|停止)再/.test(raw)) || /直接|自己|自動|隨便|擅自|亂|問|同意|確認|看過/.test(raw)) return null;
  const t = raw.replace(new RegExp(RULE_WORD, "g"), ""), who = t.match(PERSON)?.[0] || "", places = placesIn(t);
  if (!NEVER_LEAD.test(t) || t.replace(NEVER_LEAD, " ").replace(who || /$^/, " ").replace(new RegExp(DESK_DEED, "gi"), " ").replace(NEVER_REST, "")) return null;
  const ids = offKinds(t);
  if (who && ids.includes("post")) return { ids: ["every", "cs", "quote", "raw"], who, places, sends: true };      // 「不要發給小安」：群發、單獨傳給這個人的都算，不是在講發文
  return ids.length ? { ids: places.length && ids.includes("post") ? ["post"] : ids, who, places } : null;
}
/** 「回小安說到貨了」：是回這個人，不是主動發東西過去（「不要發給小安」不管這個） */
const answers = (text, who) => /回(?:覆|應|信|訊息?|答|給)*$/.test(String(text).split(who)[0]);
const HOME_OF = { every: "blast", buy: "pool" };
/** 這一站是不是在做這幾種事 */
const doesOne = (step, ids) => ids.includes(step.module) || kindsOf(step).some((k) => ids.includes(k)) || ASKS.some((a) => ids.includes(a.id) && step.freed?.text?.includes(a.text));
// 「算了、不用了」：剛剛交代、還沒開始的那一件
const NEVER_MIND = /^(?:算了|不用了|不必了|沒事了?|免了|先不用|當我沒說)(?:[，,、\s]*(?:算了|不用了|不必了|沒事了?|謝謝|當我沒說|吧|啦))*$/;
const NOT_NOW = /明[天日早晚]|後天|大後天|(?:這|下)?(?:個)?(?:禮拜|星期|週|周)[一二三四五六日天末]|下(?:個)?(?:禮拜|星期|週|周|月)|月底|年底|\d+\s*[號月日]/;
/**
 * 這句話在叫停什麼。stops：[{ text, all 全部｜last 最近那一件｜mods 哪幾種, how: pause 先停著｜cancel 不做了｜drop 還沒開始的草稿, sure 明講取消 }]；more＝同一句裡還有別的事要做
 * 「發到 IG，不要做圖」是這件事的做法、「這禮拜天不要發文」是之後的事：都不是在叫停正在做的
 */
function stopsIn(text) {
  const t = String(text || "").trim().replace(/[。.!！～~\s]+$/, ""), how = (x) => (/取消|撤|收回|作罷|終止|不用|不必|[^先]不(?!用|要|必)|(?:不要|別).*了$/.test(x) && !/^先|先(?:不|別|停)|一下/.test(x) ? "cancel" : "pause");
  if (STOP_ALL.test(t)) return { stops: [{ text: t, all: true, mods: [], how: "pause", sure: true }], more: false };
  if (NEVER_MIND.test(t)) return { stops: [{ text: t, last: true, mods: [], how: "drop", sure: true }], more: false };
  if (STOP_LAST.test(t)) return { stops: [{ text: t, last: true, mods: [], how: how(t), sure: true }], more: false };
  const { heard } = hear(t), busy = heard.findIndex((x) => x.mood !== "not" && (x.mood === "do" || keyModules(x.text).length > 0));
  const stops = heard.map((x, i) => {
    const sure = x.mood === "not" && callsOff(x.text);
    if (x.mood !== "not" || (!sure && ((busy >= 0 && i > busy) || NOT_NOW.test(x.text)))) return null;
    const mods = offKinds(x.text);
    return mods.length ? { text: x.text, mods, how: how(x.text), sure } : null;
  }).filter(Boolean);
  const about = stops.length < 2 && !NOT_NOW.test(t) && (STOP_ABOUT.exec(t) || STOP_IT.exec(t))?.[1];
  if (about && !ANYONE.test(about)) return { stops: [{ mods: [], ...stops[0], text: t, about, how: how(t), sure: /[那這]一?[件個]/.test(t) }], more: false };
  return { stops, more: busy >= 0 };
}
const OFF_WORD = new RegExp(OFF), PREP = { poster: "做圖", copy: "寫文案" };
const THAT = /剛剛|剛才|最近|(?:那|這|上一?)(?:一)?(?:個|件|則|篇|張|筆|份|批|條)/, EACH = /全部|所有|通通|統統|每一|都/, DAILY = /每[天日週周個月]|固定|排程/;
const CLUE_CUT = new RegExp(`${OFF}|${DESK_DEED}|請|麻煩|幫我|幫忙|全部|所有|通通|統統|每一?[天日週周個件]|月|剛剛|剛才|最近|交代|[那這上](?:一)?[個件則篇張筆份批條]|不要|不用|不必|別|廠商|客人|大家|事情|工作|任務|[把先就都的了吧要不再跟給向對在做發寫付匯退寄報停個件]`, "gi");
/** 有講是哪一件的（小安的、端午的）：留下來的字兩個兩個一組，拿去對 */
const cluesOf = (text) => pairsOf(String(text).replace(CLUE_CUT, " "));
const pairsOf = (text) => String(text).toLowerCase().split(/[^\p{Script=Han}a-z0-9]+/u).filter((w) => w.length > 1).flatMap((w) => (/^[a-z0-9]+$/.test(w) ? [w] : [...w].slice(1).map((_, i) => w.slice(i, i + 2))));
const textOf = (t) => `${t.raw || ""} ${t.title || ""}`.toLowerCase();
/** 對到正在做的哪幾件。hits 要停的（id 任務｜rid 固定排程）｜missed 明講要停、但沒有這種事在做的 */
function aimStops(stops, tasks, recurring) {
  const newest = (xs) => [...xs].sort((a, b) => (b.at || 0) - (a.at || 0)), open = newest(tasks.filter((t) => !["draft", "done", "cancelled"].includes(t.state)));
  const gone = new Set(), hits = [], missed = [], draft = newest(tasks.filter((t) => t.state === "draft"))[0];
  const hit = (t, how) => { if (gone.has(t.id)) return; gone.add(t.id); hits.push({ id: t.id, title: t.title, how }); };
  for (const x of stops) {
    // 剛剛交代、還沒按「照這樣做」的那一件：直接不要了
    if (x.last && draft && !gone.has(draft.id) && !(open[0]?.at > draft.at)) { hit(draft, "drop"); continue; }
    if (x.how === "drop") { missed.push(x.text); continue; }
    const live = open.filter((t) => !gone.has(t.id)), told = x.about ? live.filter((t) => pairsOf(x.about).some((c) => textOf(t).includes(c))) : [], fit = x.all || x.last || told.length ? live : live.filter((t) => t.steps.some((s) => s.state !== "done" && doesOne(s, x.mods)));
    const clues = x.all || x.last ? [] : told.length ? pairsOf(x.about) : cluesOf(x.text), score = (t) => clues.filter((c) => textOf(t).includes(c)).length, best = Math.max(0, ...fit.map(score));
    if (x.ever) {
      for (const t of x.mods.every((id) => ASK_BY_ID.has(id)) ? [] : fit.filter((t) => t.steps.every((s) => s.state === "done" || doesOne(s, x.mods)))) hit(t, "cancel");
      for (const r of recurring) if (r.on !== false && r.modules.some((m) => x.mods.some((id) => (HOME_OF[id] || id) === m))) hits.push({ rid: r.id, title: r.title, how: "off" });
      continue;
    }
    if (x.about && !best && !x.mods.length) { if (x.sure) missed.push(x.text); continue; }      // 沒有在做講到這個的事
    const same = x.last || told.length ? [] : recurring.filter((r) => r.on !== false && (x.all || r.modules.some((m) => x.mods.some((id) => (HOME_OF[id] || id) === m))));
    const daily = x.all || DAILY.test(x.text) || (!fit.length && same.length === 1 && OFF_WORD.test(x.text)) ? same : [];
    let pick = DAILY.test(x.text) && daily.length ? live.filter((t) => daily.some((r) => r.id === t.from)) : best ? fit.filter((t) => score(t) === best) : x.last || THAT.test(x.text) ? fit.slice(0, 1) : fit;
    // 沒說是哪一件、對到好幾件（或說了、對不上）：先都停著，隨時可以接著做，不直接取消
    const how = x.how === "cancel" && (pick.length > 1 || (clues.length && !best && !DAILY.test(x.text))) && !EACH.test(x.text) ? "pause" : x.how;
    if (how === "pause") pick = pick.filter((t) => t.state !== "paused");
    // 「圖不用做了」：只拿掉做圖那一站，文案照寫、照發
    const extra = how === "cancel" && x.mods.length > 0 && x.mods.every((id) => PREP[id]);
    for (const t of pick) {
      const cut = extra ? t.steps.filter((s) => s.state !== "done" && x.mods.includes(s.module)) : [];
      if (cut.length && t.steps.length > cut.length) { gone.add(t.id); hits.push({ id: t.id, title: t.title, how: "skip", steps: cut.map((s) => s.id), what: PREP[cut[0].module] }); } else hit(t, how);
    }
    for (const r of daily) hits.push({ rid: r.id, title: r.title, how: "off" });
    if (!pick.length && !daily.length && x.sure) missed.push(x.text);
  }
  return { hits, missed };
}

/** 正在等他的是哪幾種事 */
const waitingKinds = (tasks) => [...new Set((tasks || []).filter((t) => !["draft", "done", "cancelled"].includes(t.state)).flatMap((t) => t.steps).filter((x) => x.state === "wait" && x.gate).flatMap(kindsOf))];
const kindsIn = (job) => (job ? [...new Set(stepsFor(matchModules(job), job).flatMap(kindsOf))] : []);
const nounFor = (kinds) => kinds.map((id) => NOUNS[id] || BY_ID.get(id)?.name).filter(Boolean).join("、");
/**
 * 規矩裡的「這種、她的」、或什麼事都沒說的，照剛剛說的補清楚：
 *   「把新品發到 IG，以後都不用問我」→ 以後發文都不用問我｜「報價給小安，以後她的報價不用問我」→ 以後小安的報價…｜「以後這種都直接發」→ 正在等你的那一種
 * 補不出來的回傳 null：不亂猜，跟他說怎麼講
 */
function bindRule(said, { job, who, last, waiting }) {
  const parts = askParts(said);
  if (!parts.length) return said;
  let t = said;
  if (/[他她](?=的)/.test(t) && parts.some((p) => !p.all)) { if (!who) return null; t = t.replace(/[他她](?=的)/g, who); }
  const items = parts.flatMap(itemsOf), named = items.some((x) => x.kinds.size || x.scope.length || x.who.length || x.topics.length || x.limit), did = parts.map((p) => p.did + p.post).join("");
  if (THIS_KIND.test(t) && !named) {
    const mine = kindsIn(job), near = mine.length ? mine : waiting, fit = DOES_KIND.find(([re]) => re.test(did))?.[1], kinds = near.length > 1 && fit ? near.filter((k) => fit.includes(k)) : near;
    return kinds.length && (mine.length || kinds.length === 1) ? t.replace(THIS_KIND, nounFor(kinds)) : null;
  }
  if (named || parts.length > 1 || WIDE.test(t) || plainWords(t.replace(parts[0].tone, " ").replace(/想想|想了想|比較好|好了|這樣|改天/g, "")).length > 1) return t;
  const kinds = kindsIn(job), rest = t.replace(HEAD_WORDS, "");
  if (kinds.length && detectSkill(t)) return `以後${nounFor(kinds)}${rest}`;
  // 「想想還是先問我比較好」：說的是剛剛那條
  if (!job && parts[0].effect === "ask" && !STANDING.test(t) && !/都/.test(t)) {
    if (last?.effect !== "auto") return null;
    if (last.kinds === "all") return "以後都要先問我";
    const of = Array.isArray(last.kinds) ? last.kinds : [...new Set([...reachOf(last).deeds, ...(last.scope || []).flatMap((id) => (BY_ID.get(id)?.gate ? [mineOf(BY_ID.get(id)).kind] : []))])];
    return of.length ? `以後${last.who ? `${last.who}的` : ""}${nounFor(of)}要先問我` : null;
  }
  return t;
}
/**
 * 一次說的話，拆成規矩和要做的事。打字（console.give）和用講的（say.understand）都走這裡，兩邊聽到的才會一樣。
 *   → { found 新的規矩, todo 要做的事, drop 要收回的規矩, auto 自動執行要開（true）還是關（false）, vague 聽不出在說哪一種事的,
 *       stopped 要停下來的事, missed 叫停、但沒有這種事在做的, asks 在問規矩的那幾句（askedRule） }
 */
export function sortSay(text, { skills = [], tasks = [], recurring = [] } = {}) {
  const found = [], rest = [], asks = [], drop = [], vague = [], stopped = [], missed = [], waiting = waitingKinds(tasks);
  let auto = null, who = "";
  const latest = (of) => [...skills].filter((k) => k.on !== false && !drop.includes(k) && (!of || of(k))).sort(inTime).pop();
  for (const said of splitSay(text)) {
    if (askedRule(said)) { asks.push(said); continue; }      // 「發文會先問我嗎」：回答就好，不是一件事，也不是同意
    const m = RETRACT.exec(said), about = m && RETOLD.test(m[0]) ? itemsOf({ effect: "ask", what: m[1] || "", did: "" })[0] : null;
    if (about) {
      const is = about.kinds.size || about.scope.length, k = latest(is ? (x) => (x.scope || []).some((id) => about.scope.includes(id)) || [...reachOf(x).deeds].some((id) => about.kinds.has(id)) || (Array.isArray(x.kinds) && x.kinds.some((id) => about.kinds.has(id))) : null);
      const draft = is ? null : tasks.filter((x) => x.state === "draft" && !stopped.some((h) => h.id === x.id)).sort((a, b) => (b.at || 0) - (a.at || 0))[0];
      if (draft && !(k?.at > draft.at)) stopped.push({ id: draft.id, title: draft.title, how: "drop" });
      else if (k) drop.push(k); else vague.push(said);     // 沒有可以收回的：跟他說，不要當成一件事
      continue;
    }
    if (SWITCH.test(said)) { auto = !OFF_SWITCH.test(said); continue; }
    const t = SAME_WAY.test(said) ? sameWay(rest.join("，")) : WHAT_FOR_ME.test(said) || /^(?:現在|目前|今天)?有沒有[^，,]{1,8}的[\s?？。]*$/.test(said) ? said : bindRule(said, { job: rest.join("，"), who, last: found[found.length - 1] || latest(), waiting }), k = t && detectSkill(t);
    if (t === null) vague.push(said);
    else if (k?.tell === "done" && rest.length) rest.push(said);      // 「把新品發到 IG。發完跟我說」：講的是眼前這一件，不是規矩
    else if (k) {
      found.push(k);
      // 「以後不要群發」「以後不要海巡了」：每天會做這件事的固定排程一起關掉；只在做這件事的也不做了
      const ever = neverOf(said);
      if (ever && !ever.who && !ever.places.length && !ever.ids.every((id) => PREP[id])) stopped.push(...aimStops([{ text: said, mods: ever.ids, ever: true, how: "cancel" }], tasks, recurring).hits);
    } else {
      // 叫停的：停得到的停下來；明講取消、但沒有這種事在做的，跟他說一聲。同一句裡還有別的事要做的，照樣去做
      const { stops, more } = stopsIn(said), aim = aimStops(stops, tasks.filter((x) => !stopped.some((h) => h.id === x.id)), recurring.filter((x) => !stopped.some((h) => h.rid === x.id)));
      stopped.push(...aim.hits); missed.push(...aim.missed);
      if (more || (!aim.hits.length && !aim.missed.length)) rest.push(said);
    }
    who = said.match(PERSON)?.[0] || who;
  }
  const talked = found.length || drop.length || vague.length || stopped.length || missed.length || auto !== null;
  return { found, todo: talked ? rest.filter((p) => !justPolite(p)) : rest, asks, drop, auto, vague, stopped, missed };
}

const SAME_WAY = /^(?:以後|往後|今後|之後)(?:就|都|也|一律|全部)*(?:照|像|按照?|依照?|跟)?(?:這|那)(?:個|種)?(?:樣子?|方式|做法|作法)(?:來|去)?(?:做|辦|處理|弄|寫|發)?(?:就好|就行|就可以|即可)?(?:了|吧|喔|啦)*$/;
/** 「把新品發到 IG，不用問我。以後都這樣」→ 以後發文都不用問我。聽不出在說哪一種就是 null */
function sameWay(job) {
  const once = job && onceOf(job), kinds = once ? kindsIn(job) : [];
  return kinds.length ? `以後${nounFor(kinds)}都${once.ask ? "先問我" : "不用問我"}` : null;
}
const OTHER_ONES = /^(?:其他|其餘|其它|別|剩下)的?(?:人|客人|廠商)?的?/;
const NOUNS = { every: "群發", buy: "叫貨", cost: "雜支", back: "退款", raw: "廠商原檔", erase: "刪檔案", post: "發文", quote: "報價" };
/** 這幾項在講的是哪一種事，用一個詞說 */
function nounOf(items) {
  const x = items.find((y) => y.kinds.size || y.scope.length), ids = [...(x?.kinds || [])];
  if (ids.length === 1) return NOUNS[ids[0]];
  if (ids.length > 1) return ids.includes("back") ? "跟錢有關的" : ids.every((id) => ["buy", "cost"].includes(id)) ? "花錢" : "";
  return x ? BY_ID.get(x.scope[0]).name : "";
}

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
  if (skill.kinds) return skill.kinds === "all" ? (skill.effect === "ask" && !askable(m) ? null : skill.effect === "ask" ? "out" : "all") : skill.kinds.some((x) => x === moduleId || ASK_BY_ID.get(x)?.home.includes(moduleId)) ? "scoped" : null;      // 「以後都同意」「自動執行」
  if (skill.effect === "ask" || skill.effect === "auto") {
    const kinds = reachOf(skill).deeds;                    // 點名了哪一種收不回來的事：真的在做它的功能也算
    if (ASKS.some((a) => kinds.has(a.id) && !reachOf(skill).near.has(a.id) && a.home.includes(moduleId))) return "scoped";
    if (kinds.size && (!skill.scope?.length || (skill.effect === "ask" && reachOf(skill).only))) return null;
  }
  if (skill.scope?.length) {
    if (skill.scope.includes(moduleId)) return "scoped";
    // 反過來也一樣：「宣傳圖做好就直接發」，圖是從發文那一站出去的
    if (skill.effect === "auto" && reachOf(skill).sends && askable(m) && skill.scope.some((id) => BY_ID.get(id)?.lane === m.lane)) return "via";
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
 * kind 有給：只看那一種事（ASKS 裡的一種，例如「退款」），不是整個模組。
 */
export function askStateOf(skills, moduleId, kind = "") {
  const m = BY_ID.get(moduleId);
  if (!m) return { auto: true, skill: null, except: [] };
  // 不另外寫一套規則：直接拿調度員套用技能的那一段（applySkills），在幾個最小的分配方案上試，看這一站最後要不要問
  const on = (skills || []).filter((k) => k.on !== false);
  const probe = (before, text) => {
    const steps = stepsFor(inOrder([...new Set([...(PRE[moduleId] || []), ...before, moduleId])]), text, { net: false });
    const s = steps.find((x) => x.module === moduleId), a = ASK_BY_ID.get(kind);
    if (a && !kindsOf(s).includes(kind)) s.gate = asGate([{ kind, text: a.text, hard: a.hard }]);      // 退款、刪檔這種：平常沒有，遇到了才會問
    const r = applySkills(steps, on, text, { now: 0 });
    return { auto: a ? !kindsOf(s).includes(kind) : !s.gate, skill: on.find((k) => k.id === r.by[s.id]) || null };
  };
  const base = probe([], "");                              // 平常：只有這個模組（和它一定要先有的站）、沒講是哪一種事
  // 會讓結果不一樣的情況：有技能點名的那幾種事（新品、預購…）；前面有別的模組的東西要從這一站發出去（有宣傳圖的貼文）
  const cases = [
    ...[...new Set(on.flatMap((k) => [...onlyAbout(k), ...(k.except?.topics || [])]))].map((w) => ({ kind: "topic", name: w, before: [], text: w })),
    ...on.filter((k) => !k.hand && picky(k)).flatMap((k) => { const b = billOf(k); return [...b.auto, ...b.ask]; }).filter((x) => sample(x) && !elsewhere(x, { kind: kind || m.id, hard: !!ASK_BY_ID.get(kind)?.hard }) && (x.words.length || x.limit || x.things.length)).map((x) => ({ kind: "topic", name: condName(x), before: [], text: sample(x) })),
    ...on.filter((k) => k.never && k.places?.length && k.kinds.includes(kind || m.id)).map((k) => ({ kind: "topic", name: k.places.join("、"), before: [], text: k.places.join(" ") })),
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

/** 這一種事（ASKS 裡的一種）現在是先問你還是直接做，是哪一條技能決定的 */
export function kindStateOf(skills, kind) {
  const a = ASK_BY_ID.get(kind);
  return a ? askStateOf(skills, a.home[0] || "cs", kind) : askStateOf(skills, kind);
}
/* 「發文會先問我嗎」「退款可以直接退嗎」：在問現在的規矩，不是要交代事情，更不是同意 */
const ON_ASKING = /問過?我|不用問|跟我(?:說|講|確認)|經過我|要我(?:同意|點頭|確認)|[給讓]我(?:看|確認|過目)|直接|自動|(?:你|妳|bot|它|會|可以|能|都)自己/i;
// 「要不要先問我」是在問；「要不要群發都先問我」是規矩：後面緊接著問法的才算。「什麼事都先問我」也是規矩
const A_DOUBT = /(?:嗎|呢|[?？])[\s。.]*$|(?:([要會能是用該])不\1|可不可以|需不需要)(?=要|會|都|可以|先|再|直接|自己|自動|經過|問|給我|讓我|跟我|等我|不用|你)|哪(?:些|幾)|什麼(?!事?情?都|事?情?也)(?:事|樣)/;
const A_FACT = /昨天|前天|剛剛|剛才|上次|之前|過(?:了)?(?:嗎|沒)|了(?:嗎|沒)|有沒有[^，,]*(?:過|了)/, TO_DO = /幫我|幫忙|麻煩|拜託|一下|[，,。；;]|^(?:請|把|去|叫|跟|給|查|看|找|確認|通知|提醒|記|算|整理)|claude|gpt|gr?ok|gemini|muse/i;
const THEY_DO = new RegExp(`^(?:客人|買家|會員|廠商|賣家|團員|團媽|大家|別人|他|她|${PERSON.source})們?(?:現在|也|都|就|還|在|剛剛)*(?:可以|可不可以|能|會|要|想|是|有|自己|直接|說|問|講)`);
const NO_NEED = /(?:可不可以|可以|能不能|能)(?:以後|都|就|再|先|一直|每次)*(?:不用|不要|別|不必)/;      // 「以後可以不用問我嗎」：是在請它不要問，不是在問
const OK_THEN = /(?:好|可以|行|對|ok)(?:嗎|不好|不行|吧)[\s?？。]*$/i;      // 「退款不用問我可以嗎」：是在說規矩，順便客氣一下
const ASK_WORDS = /你|妳|bot|會|都|現在|目前|平常|以後|是|不|要|可以|可|能|直接|自動(?:執行|模式)?|去|做|處理|執行|先|再|才|還|需要?|用|決定|經過|同意|點頭|確認|給|讓|看過?|跟|說|講|問過?|老闆|我|自己|嗎|呢|啊|什麼|有?哪些?|哪幾?|幾|種|件|事情?|的|有|沒|開(?:啟|著)?|打開|關(?:掉|著)?|著|了|全部|所有|還是|[?？!！\s]/gi;
/** 在問規矩 → { kinds 問的是哪幾種事（ASKS 或功能的代號；空的＝全部、或自動執行開了沒）}；不是在問這個就是 null */
export function askedRule(text) {
  const t = String(text || "").trim().replace(/^([^，,]{1,6})[，,]\s*(?=會|要|可以|能|是|你)/, "$1").replace(/[。.\s]+$/, ""), auto = /自動(?:執行|模式)/.test(t);
  if (!t || t.length > 24 || !ON_ASKING.test(t) || !A_DOUBT.test(t) || OK_THEN.test(t) || NO_NEED.test(t) || TO_DO.test(t) || THEY_DO.test(t) || (A_FACT.test(t) && !auto)) return null;
  if (askParts(t).some((p) => p.scold)) return null;          // 「刪檔案不是跟你說要先問我嗎」：是在念它，意思是要先問
  if (!t.replace(ASK_WORDS, "")) return { kinds: [] };
  const kinds = offKinds(veil(t).replace(/先問|問過?我|自動(?:執行|模式)/g, " ")).filter((id) => ASK_BY_ID.has(id) || BY_ID.has(id));
  return kinds.length ? { kinds } : null;
}
/** 這種事用一個詞說（「以後○○都直接做」） */
export const kindNoun = (kind) => NOUNS[kind] || BY_ID.get(kind)?.name || kind;

/** 開著「自動執行」的那一條（什麼都直接做、沒有例外）；沒有就是 null。之後又說過「以後都先問我」的，那句比較新，就不算開著 */
export function autoRule(skills) {
  const wide = (skills || []).filter((k) => k.on !== false && (k.kinds === "all" || (k.effect === "ask" && !k.kinds && fineOf(k) === 0))).sort(inTime), k = wide[wide.length - 1];
  return k?.effect === "auto" && !keepsHard(k) ? k : null;
}
/** 這條規則讓全部的事都直接做（可以有例外；「只有收不回來的才問」那種不算） */
export const opensAll = (k) => k.kinds === "all" && k.effect === "auto" && !keepsHard(k);
/** 真正的自動執行：開／關之後的規則。開是多一條「全部直接做」；關是把讓全部直接做的都關掉，回到一種一種看 */
export function switchAuto(skills, on, at) {
  const rest = skills.filter((k) => k.id !== "auto");
  if (!on) return rest.map((k) => (k.on !== false && opensAll(k) ? { ...k, on: false } : k));
  return [{ id: "auto", name: "自動執行", when: "每次", then: "全部直接做，不用問我", scope: [], effect: "auto", kinds: "all", raw: "以後全部自動執行，不用問我", at, seq: skills.reduce((n, k) => Math.max(n, k.seq || 0), 0) + 1, on: true,
    uses: skills.find((k) => k.id === "auto")?.uses || 0, by: "switch" }, ...rest];
}
/** 開著自動執行，還會停下來問你的是哪幾條規矩（退款先問我、大單先問我、不要發 FB…）。被後來的話蓋掉的不算 */
export function stillAsks(skills) {
  const auto = autoRule(skills), stops = new Set();
  if (!auto) return [];
  for (const a of ASKS) {
    const st = kindStateOf(skills, a.id);
    if (!st.auto) stops.add(st.skill?.id);
    for (const x of st.except) if (!x.auto) stops.add(x.skill.id);
  }
  const named = (k) => (k.scope || []).some((id) => { const st = askStateOf(skills, id); return !st.auto && st.skill?.id === k.id; });      // 「宣傳圖先給我看」：不在那幾種裡，照樣會停
  return skills.filter((k) => k.on !== false && k.effect === "ask" && (stops.has(k.id) || ((k.never || inTime(k, auto) > 0) && (k.who || named(k)))));
}
/**
 * 這條現在有沒有照著做。auto＝被後來打開的「自動執行」蓋過去（關掉就又算數）｜later＝後來他改了說法（先說發文不用問，後來又說要先問）｜""＝照著做
 * 只管一部分的（小安的、超過三千的）不判斷 later：那要看遇到的是哪一件
 */
export function sleeping(skill, skills) {
  if (!skill || !["ask", "auto"].includes(skill.effect) || skill.never || skill.on === false) return "";
  const auto = autoRule(skills), want = skill.effect === "auto";
  if (!want && auto && auto.id !== skill.id && inTime(skill, auto) < 0) return "auto";
  if (skill.kinds === "all" || skill.except || skill.who || topicsIn(skill.when).length || (!skill.kinds && picky(skill))) return "";
  const kinds = Array.isArray(skill.kinds) ? skill.kinds : [...new Set([...reachOf(skill).deeds, ...(skill.scope || []).filter((id) => BY_ID.has(id)).map((id) => mineOf(BY_ID.get(id)).kind)])];
  const now = kinds.map((id) => kindStateOf(skills, id));
  return now.length && now.every((st) => st.auto !== want && st.skill && inTime(skill, st.skill) < 0 && !st.except.some((x) => x.skill?.id === skill.id)) ? "later" : "";
}
/** 清單上的那一句：為什麼這條先不照 */
export const ASLEEP = { auto: "自動執行開著，先不照這條", later: "你後來改了說法，先不照這條" };
/** 「為什麼這樣分配」：交代的時候記下來的，加上照現在的規矩，哪些會先問、哪些直接做 */
export function reasonsOf(task) {
  const now = task.steps.filter((s) => s.state !== "done").map((s) => (s.gate?.doubt ? `「${s.gate.text}」：${s.gate.doubt}，所以先問你` : s.gate?.hard ? `「${s.gate.text}」不能反悔，做之前會先問你` : s.freed?.hard && !s.gate ? `「${s.freed.text}」你說過不用問，直接做` : "")).filter(Boolean);
  return [...new Set([...(task.why || []).filter((w) => !/^「[^」]+」(?:不能反悔，做之前會先問你|你說過不用問，直接做|：.*所以先問你)$/.test(w)), ...now])];      // 以前存的方案裡，那幾句還在：拿掉，用現在的
}
/** 一條「先問我」管得到哪幾種事（代號） */
export const asksOf = (skill) => MODULES.filter((m) => askable(m) && skillTouches(skill, m.id)).map((m) => mineOf(m).kind);

/** 同一條規則：管的事（when）、做法（then）、模組都一樣。「新品都先給我看」和「預購都先給我看」是兩條 */
const sameSkill = (a, b) => (a.when || "每次") === (b.when || "每次") && a.then === b.then && (a.scope || []).join() === (b.scope || []).join();
/** 又說「以後群發都直接發」了：之前說的「以後不要群發」不算了 */
export function letAgain(skills, k) {
  if (k.effect !== "auto" || k.kinds === "all") return skills;
  const ids = k.kinds || [...reachOf(k).deeds, ...(k.scope || []).map((id) => BY_ID.get(id)).filter((m) => m?.gate).map((m) => mineOf(m).kind)];
  return skills.map((x) => (x.never && x.on !== false && x.kinds.some((id) => ids.includes(id)) ? { ...x, on: false } : x));
}
/**
 * 把聽到的規則放進技能清單（打字交代、用講的都用這一個）。本來就有同一條的：重新打開，算成現在說的（後說的算數）。
 * 每條一個只會變大的流水號（seq）：同一刻說的兩條（時間暫停、或同一則訊息裡），也分得出誰後說。
 * 回傳 { skills: 新的清單, saved: [存好的規則，again＝本來就有] }
 */
export function learn(skills, found, now, newId) {
  let list = skills || [], seq = list.reduce((n, k) => Math.max(n, k.seq || 0), 0);
  const saved = found.map((k) => {
    const old = list.find((x) => sameSkill(x, k)), kept = { ...old, ...k, id: old?.id || newId(seq + 1), name: old?.name || k.name, at: now, seq: ++seq, on: true, uses: old?.uses || 0 };
    if (old) for (const key of ["except", "kinds", "free", "avoid", "hand", "fix", "never", "who", "places", "sends", "tell", "clock"]) if (!(key in k)) delete kept[key];      // 以前存的那條沒有的、或自己改過的，照剛說的這句算
    list = letAgain(old ? list.map((x) => (x.id === old.id ? kept : x)) : [kept, ...list], kept);
    return { ...kept, again: !!old };
  });
  return { skills: list, saved };
}

/** 這條技能的種類叫什麼（畫面上的小標）：「晚上不要發文」這種是避開一段時間，不叫固定時間 */
export const effectName = (skill) => (typeof skill?.fix === "boolean" ? "卡住時" : skill?.never ? "不要做" : skill?.effect === "time" && skill.avoid ? "這時段不做" : (EFFECTS[skill?.effect] || EFFECTS.note).name);

/** 這條技能實際上會怎麼樣（給畫面用的一句話） */
export function effectHint(skill) {
  if (skill?.tell) return skill.tell === "done" ? "做好就跟你說，不用停下來等你" : "有這種事就跟你說一聲，不用停下來等你";
  if (skill?.effect === "note" && toldOnly(skill)) return "照樣直接做，做完跟你說一聲";
  const e = EFFECTS[skill?.effect] || EFFECTS.note;
  const names = (ids) => (ids || []).map((id) => BY_ID.get(id)?.name).filter(Boolean);
  if (typeof skill?.fix === "boolean") return skill.fix ? "卡住了，別的 AI 會來一起解決；試了 3 次還不行才找你" : "卡住了就停下來等你看，不會自己試";
  // 有條件的（三千以下的、熟客的）：說清楚哪些算、看不出來的怎麼辦
  const items = (billOf(skill || {})[skill?.effect] || []).filter((x) => x.words.length || x.limit), x0 = items[0], cond = [...new Set(items.map(condName))].filter(Boolean).join("；") || "你說的那種情況";
  if (x0 && !skill.hand && skill.effect === "auto") return `${cond}的直接做，不用問你；${x0.limit ? (x0.limit.n == null ? "沒說多少的，還是先問你。說個數字更準，例：3,000 元以下直接付" : `${x0.limit.op === "max" ? "超過的" : "不到的"}、沒說${x0.limit.unit === "件" ? "幾件" : x0.limit.unit === "人" ? "幾個人" : "多少錢"}的，還是先問你`) : "看不出來是不是的，還是先問你"}`;
  if (x0 && !skill.hand && skill.effect === "ask") return x0.limit?.n === null ? `多少算「${condName(x0)}」我分不準，所以每一筆都先問你。說個數字更準，例：超過 5,000 元先問我` : `${cond}的，做之前會停下來等你同意；看不出來的也會先問`;
  if (skill?.never) return `${skill.places?.length ? `沒說發哪裡的，會跳過 ${skill.places.join("、")}；點名要發的，先問你` : skill.who ? `${skill.kinds.includes("every") ? `群發會跳過${skill.who}；` : ""}${skill.kinds.includes("cs") ? `單獨傳給${skill.who}的` : skill.kinds.includes("every") ? "點名要發的" : `${skill.who}的${nounFor(skill.kinds)}`}，先問你` : "不會去做；真的要做，一定先問你"}。開著自動執行也一樣`;
  if (skill?.effect === "ask") {
    if (skill.kinds === "all") return "每一件要發出去、要花錢、收不回來的，做之前都會停下來等你同意";
    const { only, deeds } = reachOf(skill), kinds = Array.isArray(skill.kinds) ? skill.kinds : only ? [...deeds] : [];
    if (kinds.length > 4) return "收不回來的事（付款、下單、群發、刪檔…）之前，會停下來等你同意";
    if (kinds.length) return `${kinds.map(askName).join("、")}之前，會停下來等你同意`;
    if (askStop(skill) !== "out") return "動手之前，會停下來等你同意";
    // 點名的是客服：回覆本身就是送到客人那邊，所以在回覆之前停
    return "東西做好、要發出去之前，會停下來等你同意" + (skill.scope?.includes("cs") ? "；沒有要發出去的，就在客服動手之前問" : "");
  }
  if (skill?.effect === "auto") {
    const not = exOf(skill), reach = reachOf(skill);
    const ex = not ? [...names(not.scope), ...(not.topics || []), ...(not.kinds || []).filter((x) => !ASK_BY_ID.get(x).home.some((h) => not.scope?.includes(h))).map((x) => ASK_BY_ID.get(x).text), ...(not.hard ? ["收不回來的事（付款、下單、群發、刪檔…）"] : [])] : [];
    if (not?.said && !ex.length) ex.push(...new Set(billOf(skill).ask.map((x) => (x.kinds.size ? [...x.kinds].map((id) => ASK_BY_ID.get(id).text) : names(x.scope)).join("、") || condName(x)).filter(Boolean)));
    if (ex.length) return `${skill.scope?.length ? "" : "全部"}直接做；只有${ex.join("、")}還是先問你`;
    if (Array.isArray(skill.kinds)) return `${skill.kinds.map(askName).join("、")}，直接做，不用等你同意`;
    if (skill.kinds === "all") return "全部直接做，不用等你同意；付款、下單、群發、刪檔這些收不回來的也一樣";
    if (reach.all) return "全部直接做，不用等你同意";
    if (reach.soft) return `${reach.cond ? `講到「${reach.cond}」的事，` : ""}不用等你同意（收不回來的事還是會先問）`;
  }
  if (skill?.effect === "time" && skill.avoid) {
    const part = DAY_PARTS.find((p) => p[2] === skill.avoid.from && p[3] === skill.avoid.to), { days } = skill.avoid;
    if (days) return `週${days.map((d) => WEEK_NAME[d]).join("、週")}${part ? `的${part[0]}` : ""}不做，過了再做`;
    return `${part ? part[0] + " " : ""}${hhmm(skill.avoid.from)}–${hhmm(skill.avoid.to)} 不做，等時段過了再做`;
  }
  return e.hint;
}

export const EFFECTS = {
  ask: { name: "先問我", hint: "做之前會停下來等你同意" },
  auto: { name: "直接做", hint: "不用等你同意，直接做" },
  time: { name: "固定時間", hint: "只在你說的時間做" },
  mute: { name: "不要吵我", hint: "做完不另外通知" },
  prefer: { name: "做法", hint: "照你喜歡的方式做" },
  note: { name: "備註", hint: "調度員會記得" },
};

/* ---------- 讀一句話：誰、做什麼、動到什麼 ---------- */
// 收不回來的事（付錢、訂貨、通知每一個客人、把原檔傳出去、刪東西）不靠背句子。
// 先把字分成角色（誰、動作、錢、貨、圖…），再看是誰付、東西到誰手上、是叫你做還是在說別的。
// 看不出來的寧可多問一次，不會自己做掉：動作聽不懂，但講得出金額、幾件貨、廠商、每一個客人，就先停下來問。

const WORDS = {
  // 語氣
  neg: "不要 不用 不必 不需要 不需 不想要 不想 不希望 不打算 不准 不許 不可以 不可 不能 不得 不該 不應該 不應 不允許 不同意 不接受 不行 別 勿 請勿 切勿 禁止 嚴禁 停止 暫停 先停 避免 拒絕 先不 暫不 還不 不再 沒有要 沒要 不",
  late: "還沒有 還沒 沒有 沒 未 尚未",
  old: "不要的 不用的 不需要的 用不到的 沒用的 沒用到的 沒在用的 沒在用 不要了 不用了 不需要了 用不到 用不到了",
  q: "嗎 多少 什麼 哪 哪些 哪裡 哪個 哪一 哪家 哪款 誰 怎麼 怎樣 如何 為什麼 為何 是不是 有沒有 多久 何時 是否 夠不夠 會不會 要不要 對不對 好不好 行不行 能不能 可不可以 該不該 幾點 幾號 了沒 了沒有 過沒 了嗎",
  lead: "記得 記住 務必 一定要 一定 趕快 趕緊 快點 快 馬上 立刻 立即 盡快 儘快 現在 先 也 都 又 乾脆 麻煩 拜託 幫我 幫我們 幫忙 幫一下 請你 請妳 麻煩你 我想 我要 想要 需要 可以 能 應該 該 就好 就行 吧 啦 囉 喔 哦 耶 啊 欸 呢 這樣 那 那就 ok 去 來 自己 隨便 擅自 通常 全程 方便 有 有就 必須 得 下次 下回 這次 這回 每次 上回",
  then: "然後 接著 接下來 再來 順便 並且 並 同時 之後 以後 再 就 直接 才 後 其他 其它 其餘",
  done: "好 完 了 過 齊 滿 清楚 成功 妥 光",
  agreed: "說好 講好 談好 說定 談定 講定 約好 說好了 講好了 談好了",
  past: "被 已經 已 剛剛 剛才 剛 昨天 前天 上次 上一次 之前 去年 前幾天 當初 本來 原本",
  dir: "掉 出去 過去 過來 回來 回去 進來 下來 起來 下去 上去 上來 出來 進去 完成 到",
  more: "多 多一點 一點 一些 更多",
  bit: "一下 一聲 一遍 一輪 一則 一併 一起 一趟 一次 一回 一波",
  // 誰
  vendor: "廠商 供應商 供貨商 工廠 盤商 批發商 上游 原廠 代工廠 印刷廠 印刷店 賣家 總代理 代理商 貨源 批發市場 東大門 1688 淘寶 阿里巴巴 樂天 煤爐 店家 老闆娘 老闆 房東 業者 貨運行 物流公司 快遞 會計師 會計事務所 事務所 設計師 攝影師 模特兒 麻豆",
  land: "韓國 日本 大陸 中國 泰國 越南 香港 美國 義烏 廣州 深圳 首爾 大阪 東京 曼谷",
  there: "那邊 那裡 這邊 那家 那間 那位 他們家",
  staff: "會計 工讀生 助理 店員 員工 同事 秘書 出納 小編 美編 倉管 夥伴",
  cust: "客人 顧客 買家 會員 客戶 團員 VIP 粉絲 群友 好友 網友 團媽 她 他 對方 人家 有人 她們 他們 客人們 會員們 老客人 老客戶 老客 新客 熟客 收件人 客人那邊",
  folks: "大家 所有人 每個人 每一個人 全部人 全員 大夥 各位 人人 每人",
  all: "所有 全部 全體 每個 每位 每一位 每一個 整份 整批 整個 全 各",
  mass: "通通 統統 全都 一個一個 一個個 逐一 一一 分別 統一 大量",
  me: "我 我們 咱們 我這邊 我們這邊 店裡 公司",
  list: "名單 會員名單 客人名單 買家名單 好友名單 通訊錄 聯絡人",
  // 錢
  cash: "錢 尾款 訂金 定金 貨款 款項 餘款 頭款 頭期款 帳款 帳 薪水 薪資 工資 時薪 獎金 紅包 押金 保證金 租金 房租 稅 稅金 預算 額度 餘額 保費 費用 費 運費 電話費 水電費 廣告費 代工費 年費 月費 倉儲費 手續費 關稅 應付帳款 卡費 貸款 勞健保 車資 車馬費 油錢 罰單 佣金 差額 分潤 抽成 帳單 請款單 月租 年租 現金 工錢 稿費 罰金 違約金 酬勞 報酬 津貼 水電 瓦斯",
  plan: "廣告方案 付費 付費版 付費方案 專業版 進階版 旗艦版 企業版",
  bill: "發票 購物車",
  price: "價格 價錢 價 單價 定價 售價 批發價 成本 免運 免費 免稅 折扣 優惠 便宜 打折 折 現折 滿額 滿千 VIP價 特價 最低 最多 毛利 利潤 匯率 金額 贈品",
  point: "點數 購物金 紅利 積分 運費券 優惠券 折價券 抵用券 優惠碼 折扣碼 生日禮",
  ad: "廣告 投放",
  // 東西
  raw: "原檔 原圖 原片 毛片 廠圖 官方圖 官方照 官網圖 原版圖 原始檔 原始檔案 原始圖 原始圖檔 原始圖片 原始照片 原始影片 原始素材 raw檔 raw 官圖 去浮水印 去水印 原封不動 不用改 不用修 沒加工",
  pic: "圖 圖片 圖檔 實拍 實拍圖 實品圖 實品照 備份檔 照片 相片 影片 素材 檔案 檔 目錄 型錄 PDF DM",
  mark: "浮水印 水印 logo",
  work: "文案 貼文 文章 文 標題 內文 圖卡 宣傳圖 倒數圖 結單圖 海報 封面 限動 報表 表格 表 清單 單子 訂單 編號 寄件單 出貨單 物流單 報價單 合約 收據 水單 明細 紀錄 資料 資料夾 對話 訊息 留言 說明 教學 流程 規則 須知 筆記 提案 簡報 模組 bot 機器人 步驟 尺寸 尺寸表 標籤 hashtag 連結 相簿 網頁 結帳頁 文字 字 句子 草稿 話術 問題 證明 時程表 進度 狀態 地址 電話 單號 後五碼 帳號 信 簡訊 後台 檢驗報告 測試報告 報告書 證書 授權書 色卡 規格 規格書 付款方式 付款資訊 付款連結 付款紀錄 付款記錄 匯款帳號 匯款紀錄 匯款資訊 下單連結 下單流程 下單教學 訂金規則 會員資料 商品資料",
  qty: "數量 量 庫存 數字 筆數",
  po: "叫貨單 採購單 訂購單 訂貨單 補貨單 追加單 進貨單 採購表 湊單 拼單 那單 這單",
  goods: "貨 現貨 新品 吊飾 娃娃 外套 紙箱 膠帶 包材 袋子 樣品 樣衣 衣服 鞋 襪子 包裝袋 夾鏈袋 破壞袋",
  treat: "便當 飲料 咖啡 午餐 晚餐 早餐 下午茶 蛋糕 餐廳 位子 水果 訂位 餐",
  place: "FB IG LINE Threads 臉書 脆 社團 群組 群 粉專 動態 版上 官網 賣場 商品頁 網站 網路 頁面 商城 蝦皮",
  cast: "EDM 電子報 官方帳號 官方LINE LINE@ email",
  short: "沒了 沒貨 快沒了 快沒 快用完 用完 用完了 賣完 賣光 缺貨 缺 斷貨 不夠 不夠了 不足 見底 快賣完 快賣完了 快缺 要缺",
  bad: "瑕疵 少給 寄錯 破 破損 破洞 壞 壞掉 錯 漏 漏寄 漏發 少寄 少 延遲 弄丟 搞丟 寄丟 有問題 抱歉 辛苦 收到 收到了 到貨 到貨了 退貨 換貨 退換貨 補寄 補發 品質 沒收到",
  event: "結單 收單 開賣 開團 關團 截止 直播 開播 生日 活動 方案",
  // 自己手上的準備：做了也收得回來
  look: "截圖 查 報帳 查詢 查看 查出 找 找出 找到 找找 看 看看 看出 問 問問 詢問 確認 核對 對帳 比較 比價 比對 比 盤點 點貨 點收 清點 點 驗貨 驗收 驗 檢查 檢視 列 列出 列成 列給 統計 算 計算 估 估算 加總 結算 整理 彙整 歸納 分析 搜 搜尋 海巡 巡 追蹤 了解 瞭解 觀察 研究 挑 挑出 篩 篩選 分類 排序 匯出 匯入 匯整 匯總 下載 擷取 報告 匯報 彙報 留意 注意 盯 預估 試算 談 討論 換算 盤 翻出 追進度",
  note: "記 記下 記下來 記錄 登記 備註 標記 標起來 備份 歸檔 存檔 存 存起來 存好 存到 保存 收好 更新 建檔 輸入 登錄 入庫 建立 建 建好 留存 留底 歸類",
  write: "做 寫 寫進 寫在 提到 提及 提一下 擬 編 後製 加工 改 改成 改寫 修改 翻譯 翻成 潤飾 潤 取名 命名 想 設計 排版 製作 做成 做圖 畫 修圖 修 去背 剪輯 剪 拼 調 調整 換 換成 縮 縮短 放大 加上 加進 加到 加入 附上 標上 準備 規劃 排 排好 生成 產生 出圖 拍 拍照 拍攝 錄 套 弄成 變成 轉成 去掉 拿掉 弄掉 移掉 塗掉 去除",
  quote: "抓 報價 報 估價 開價 殺價 降價 漲價 調價",
  member: "升級 降級 加點 扣點 綁定 續約 延長",
  collect: "收 收款 收錢 催收 入帳",
  ship: "出貨 寄出 寄件 寄 重寄 打包 包裝 裝箱 配送 宅配 取貨 來拿 併單 合併 拆單 改單 取消 送 送出 送貨 出 收件 自取 面交 賣貨便 交貨便 店到店",
  post: "發文 上架 下架 排程 置頂",
  // 會動到錢、貨、檔案的
  pay: "付 付款 付錢 付清 付掉 支付 繳 繳費 繳款 繳清 繳納 匯 匯款 匯錢 匯掉 匯出去 匯過去 匯回去 匯給 轉帳 轉錢 打款 打錢 刷卡 刷 儲值 加值 續費 續訂 墊 墊付 代墊 墊款 代付 撥款 花錢 買單 結清 結帳 結掉 清償 還款 還錢 還清 出錢 交錢 預付 加碼 訂閱 贊助 捐款 清帳 開通 續 扣款",
  back: "退款 退錢 退費 退還 退回 退 賠 賠償 賠錢 補償 補貼 折讓 折現",
  get: "訂 訂購 訂貨 訂下 下單 下訂 下訂單 進貨 叫貨 採購 批貨 拿貨 補貨 追加 追單 追貨 加購 加訂 加印 加做 買 買下 買進 購買 購入 代買 搶購 下標 標下 出價 競標 投標 得標 拍下 拍下來 開模 打樣 開工 開做 投產 生產 量產 大貨 下大貨 囤貨 備貨 預訂 訂製 訂做 收購 吃下 包下 全包 送單 切貨 掃貨 調貨 請購 補齊 照做 拍板 成交 定案 敲定 簽約 簽 簽下 答應 接受",
  erase: "刪 刪掉 刪除 刪光 全刪 砍 砍掉 清空 清掉 清除 清光 移除 丟掉 扔 扔掉 洗掉 銷毀 註銷 消掉 抹掉 格式化 作廢 清一清 清到剩 清乾淨 撤掉 踢掉 踢除 踢出 解散 不要留 不用留 別留",
  tell: "說 講 告訴 通知 提醒 催 催款 請 叫 讓 回 回覆 回給 轉告 宣布 公告 道歉 拜年 問候 祝 邀請 邀 聯絡 打電話 打給 標 tag 私訊 知會 知道 看到 推 推薦 介紹 推播 廣播 群發 要求 交代 安撫 解釋 教 謝謝 感謝 恭喜 喊 敲",
  send: "丟 傳 傳給 發 發到 發給 轉 轉傳 轉發 轉給 轉到 貼 貼到 貼出去 貼給 丟給 丟到 放 放到 放上 分享 上傳 公開 給 mail po 寄給 交給 報給 提供 用在 上 秀",
  weak: "進 批 補 拿 要 留 下 印 加 帶 追 備 囤 吃 包 切 搶 拉到 補到 補滿 增加 開 掃 湊",      // 要再看有沒有講到貨、幾件
  any: "還 處理 弄 辦 搞定 解決 照辦 安排 搞 結 打 撥 清 交 解 銷 扣",
  // 其他
  ba: "把 將", prep: "跟 向 和 對 幫 替 從 在 與 用 往", de: "的", colon: ": ：",
  // 裡面有上面的字、但不是那個意思的詞
  x: "新到 新到的 剛到的 新進的 阿姨 代工 系列 對半 退回來 退件 定存 活存 收藏 繼續 連續 持續 後續 陸續 手續 延續 照 跟團 貨到付款 到付 一樣 一直 一般 一律 簽收 簽名 三麗鷗 萬聖節 百貨 十分 一共 總共 半價 缺點 重點 特點 優點 點心 出現 出國 出門 出團 排隊 報紙 報廢 報名 報到 報稅 報修 看起來 拍賣 剪刀 小圖 大圖 上班 上線 上課 要是 要緊 重要 主要 只要 建議 希望 覺得 留言板 叫做 進步 進口 帶貨 開會 開車 開心 開始 開學 印象 加班 加油 拿鐵 切換 包含 包括 包裹 搶手 放假 放心 發現 發生 發呆 轉角 傳統 傳說 寄放 打算 打掃 清倉 清楚的 清關 清潔 結果 結束 結尾 還是 還有 還好 用途 有用 使用 作用 刷新 付出 退步 會員制 會員日 會員價 會員等級 會員規則 客製 買一送一 對面 對手 比例 比如 色調 想法 算了 改天 改善 做法 做工 寫法 寫真 記者 存貨 看板 看盤 找零 說法 說不定 講究 請假 請教 請客 讓步 催生 推車 標準 標示 祝福 知名 貼紙 貼心 放鬆 郵件 主題 特色 顏色 角色 現場 商場 市場 場地 日期 期限 代購 團購 批發 零售 特賣 週年慶 周年慶 聖誕 新年 過年 母親節 情人節 可愛 好看 親切 漂亮 便利 方法 作法 款式 同款 新款 舊款 這款 那款 各款 每款 那批 這批 那組 這組 那件 這件 那個 這個 那張 這張 那筆 這筆 那篇 這篇 那則 這則 那團 這團 那些 這些 那箱 這箱 那次 那支 這支 那隻 這隻 那條 這條 那雙 這雙 那套 這套 剩下 剩 全新 二手 限購 限買 限定 限量 聯名 連線 照常 照舊 照上次 差不多 不好意思 不錯 不管 不論 無論 不到 不只 不但 不然 不同 不一樣 不見 不對 不小心 不良 特別 個別 別的 別人 別家 級別 類別 不知道 不清楚 不確定 不急 不重要 不滿 不少 沒問題 沒事 沒錯 沒關係 沒空 來不及 等不及 對不起 不太 不是 的話 的時候 的同時 目的 信用卡 印刷 列印",
};
const QN = "(?:\\d[\\d,.]*|(?:[一二兩三四五六七八九十百千萬]|數(?=[十百千萬]))[一二兩三四五六七八九十百千萬幾]*)";
const CLASSIFIER = "(?:個(?!人|月|小時|鐘頭|禮拜|星期|步驟)|打(?!折)|包(?!裹)|批(?!發)|款(?!式)|公斤|公克|kg|g(?![a-z])|樣(?!子|品|衣)|件(?!事)|[組箱雙條支張盒隻套頂瓶罐片捲卷本袋顆對串台座枚只碼尺斤車櫃落單色捆綑疊桶粒株把束排板枝幅床付])(?!頭)";
const COIN = "(?:元|塊錢|塊|圓|円|韓元|韓幣|日圓|日幣|人民幣|美金|新?台幣|USD|TWD|JPY|KRW|RMB)";
const CLOCK_NUM = NUM.replace("(", "(?:");
const WHEN = `(?:${PART})?\\s*${CLOCK_NUM}\\s*點(?!數)(?:半|整|鐘|\\s*${CLOCK_NUM}\\s*分?)?|(?:${PART})?\\s*\\d{1,2}[:：]\\d{2}|今天|今日|明天|明日|大後天|後天|${PART}|下班|(?:上個?|下個?|這個?|本|每個?)?(?:週|周|星期|禮拜)(?:[日天一二三四五六末])?(?!年)`
  + "|(?:上|這|下|本|每)個?月|月底|月初|年底|年初|今年|明年|\\d{1,2}\\s*[月號日](?:份|底|初)?|\\d{1,2}\\/\\d{1,2}|[一二三四五六七八九十]+月(?:份|底|初)?"
  + "|(?:半|\\d+|[一二兩三四五六七八九十]+)\\s*個?半?\\s*(?:分鐘|小時|鐘頭|天|週|周|個月|個?禮拜|個?星期|年)(?:之|以)?(?:後|內|前)?"
  + "|晚一點|晚點|等一下|等下|待會|等會|稍後|最近|這陣子|平常|每天|每日|天天|這期|本期|下一季|下季|這幾天|過幾天";
// 還沒加浮水印、沒去背、沒修過：沒處理過的圖，就是原檔
const UNTOUCHED = "(?:還沒有?|沒有?|尚未|未|無|不含|去掉?)\\s*(?:(?:加|上|壓|打|蓋|放|有)?(?:上|過|好)?\\s*(?:浮水印|水印|logo)|(?:去背|修圖|修|處理|加工|後製|調色|美編)(?:過|好)?(?=的|[^\\u4e00-\\u9fff]|直接|就|$))";
// 不是背出來的，是看樣子認的：時間、人名、幾個人、幾件、幾成、多少錢
const SHAPES = [["raw", UNTOUCHED], ["lead", "(?:不要|不能|不可以|不用|別)(?:再)?(?:忘記?|拖|等|猶豫|考慮)(?:了|下去)?"], ["x", "[那這]幾\\s*[\\u4e00-\\u9fff]"], ["q", `幾\\s*(?:個|${CLASSIFIER}|[筆份位人成天])`], ["time", WHEN], ["cust", `(?:${PERSON.source})們?`],
  ["heads", `${QN}\\s*(?:位|名(?!單)|個人)`], ["count", `${QN}\\s*(?:多|幾)?\\s*${CLASSIFIER}`], ["part", `${QN}\\s*成(?!為|功|本|品|交|立|員|套)|一半|${QN}\\s*%`],
  ["money", `(?:NT\\$?|\\$|新?台幣|日幣|韓幣|人民幣|美金)\\s*${QN}(?:\\s*${COIN})?|${QN}\\s*多?\\s*(?:[萬千百]\\s*)?${COIN}|${QN}\\s*[萬千](?:${QN})?|${QN}[kK](?![a-z])`], ["num", QN]].map(([r, s]) => [r, new RegExp(s, "iy")]);

const ROLE = new Map(Object.entries(WORDS).flatMap(([r, list]) => list.split(" ").map((w) => [w.toLowerCase(), r])));
const WORD_RE = new RegExp([...ROLE.keys()].sort((a, b) => b.length - a.length)
  .map((w) => w.replace(/([\u4e00-\u9fff])(?=[a-z])|([a-z])(?=[\u4e00-\u9fff])/g, "$&\\s*")).join("|"), "iy");      // 「官方 LINE」「官方LINE」都認
// 後面接這些字的時候不是那個詞：「說明天」是說＋明天、「發文案」是發＋文案
const NOT_BEFORE = { 說明: /^[天早晚日年後]/, 發文: /^[案章字]/, 對帳: /^單/, 上架: /^費/, 出貨: /^單/, 結單: /^圖/, 開通: /^知/, 提醒: /^單/, 不要的: /^話/, 不要留: /^[言著電資個]/, 別留: /^[言著]/ };
// 打字快常打錯的
const TYPO = [[/滙/g, "匯"], [/場商|厰商/g, "廠商"], [/賬/g, "帳"], [/訊習|訊席/g, "訊息"], [/通之(?!後|前)|痛知/g, "通知"], [/定(?=[購貨製])/g, "訂"], [/(^|幫我|再|先|去|要|多)定(?=\s*(?:那|這|\d|[一二兩三四五六七八九十百]))/g, "$1訂"],
  [/叫或/g, "叫貨"], [/下但/g, "下單"], [/負款/g, "付款"], [/會款/g, "匯款"], [/客仁/g, "客人"]];
const fixTypo = (text) => TYPO.reduce((x, [a, b]) => x.replace(a, b), String(text || ""));

const VERB = new Set(["look", "note", "write", "quote", "ship", "member", "collect", "post", "pay", "back", "get", "erase", "tell", "send", "weak", "any"]);
const DESK = new Set(["look", "note", "write", "quote", "member", "collect"]);       // 自己手上的準備：查、記、寫、算，沒有東西送出去
const PARTY = new Set(["cust", "folks", "vendor", "staff", "list"]);
const isVerb = (x) => !!x && !x.in && VERB.has(x.r);
const GROUP = /^(?:會員|粉絲|團員|好友|VIP|群友|網友|熟客|新客|老客[人戶]?)$/i;                                              // 一說就是一群人
const ANY_CUST = /^(?:客人|顧客|買家|會員|客戶|團員|VIP|粉絲|好友|老客人|老客戶|老客|熟客|新客|群友|網友|人.*)$/i;         // 沒說是哪一個
const THEY = /^(?:他|他們|她們|它們|對方|人家)$/;
const THEM_THOSE = /^[那這][些幾]/;
const PRICY = /[萬千百]/;
const bigSum = (x) => x.r === "money" || x.r === "part" || (x.r === "num" && (PRICY.test(x.t) || parseFloat(x.t.replace(/,/g, "")) >= 100));

/* 一個字有兩種用法的，看前一個（p）、後一個（n、n2）、整句（a）再決定：還錢／還沒、要 30 個／要出貨、叫他來／叫一批 */
const act = (y) => VERB.has(y?.r), who = (y) => PARTY.has(y?.r) || ["land", "all", "heads"].includes(y?.r), sum = (y) => ["cash", "money", "num", "part"].includes(y?.r);
const orElse = (other, strict) => (p, n, n2) => (who(n) || (n?.r === "prep" && who(n2)) || (n?.raw && !strict) || n?.r === "me" ? "tell" : other);
const TWO = {
  還: (p, n) => (!n || who(n) || ["掉", "清", "了"].includes(n.t) || n.r === "send" || sum(p) || sum(n) ? "back" : "lead"),
  對: (p, n) => (who(n) ? "prep" : "look"),
  叫: orElse("weak"), 請: orElse("lead"), 讓: orElse("lead", true),
  要: (p, n) => (act(n) || ["lead", "time", "prep", "ba", "then", "bad", "dir"].includes(n?.r) ? "lead" : "weak"),
  回: (p) => (act(p) ? "dir" : "tell"),
  // 「匯給他」「寫好給客人」的給接在動作後面；前面沒有動作，給就是送出去
  給: (p, n, n2, a, i) => { const f = a.findIndex(act), g = a[f]; return act(p) || p?.r === "dir" || (f >= 0 && f < i && ((["send", "tell", "ship", "pay", "back"].includes(g.r) && !["請", "叫", "讓"].includes(g.t)) || !a.slice(f, i).some((y) => y.r === "de"))) ? "give" : "send"; },
  到: (p) => (act(p) ? "dir" : "x"),
  來: (p, n, n2, a) => (act(p) ? "dir" : ["count", "num"].includes(n?.r) || (!n && a.some((y) => y.r === "count")) ? "weak" : "lead"),
  再來: (p, n, n2, a) => (act(p) ? "dir" : ["count", "num"].includes(n?.r) || (!n && a.some((y) => y.r === "count")) ? "weak" : "then"),
  丟: (p, n, n2, a, i) => { const l = a.slice(i + 1); return sum(n) ? "send" : !l.some((y) => y.t.startsWith("垃圾")) && (who(n) || n?.r === "dir" || l.some((y) => ["place", "give", "me"].includes(y.r) || ["給", "到", "上"].includes(y.t))) ? "send" : "erase"; },
  截圖: (p, n) => (["send", "ship", "post"].includes(n?.r) ? "pic" : "look"),
  收: (p, n, n2, a) => (sum(n) || sum(p) || a.some((y) => ["cust", "cash"].includes(y.r)) ? "collect" : "weak"),
  抓: (p, n, n2, a) => (n?.r === "num" || a.some((y) => ["price", "cash", "part", "money"].includes(y.r)) ? "quote" : "weak"),
  好: (p) => (act(p) ? "done" : "lead"),
  用: (p, n) => (["de", "late", "dir"].includes(n?.r) ? "x" : "prep"),
  都: (p) => (ANY_CUST.test(p?.t || "") || p?.r === "de" ? "all" : "lead"),
  照: (p, n) => ((["vendor", "goods", "raw", "de", "count", "write"].includes(p?.r) || p?.raw) && (!n || act(n) || ["lead", "ba", "de", "done", "then"].includes(n.r)) ? "pic" : "x"),
  line: (p, n) => (["bit", "cust", "folks", "all", "heads", "list"].includes(n?.r) || n?.t === "給" ? "tell" : "place"),
  包: (p, n, n2, a) => (a.some((y) => y.r === "cust") ? "ship" : "weak"),
  做: (p, n, n2, a) => (((n?.r === "count" && !/張$/.test(n.t)) || (n?.r === "num" && !n2 && parseFloat(n.t) >= 30)) && !a.some((y) => ["work", "pic", "raw", "event"].includes(y.r)) ? "get" : "write"),      // 做 200 件：叫人生產
  拍下: (p, n, n2, a) => (a.some((y) => y.r === "vendor") ? "get" : "write"),                              // 在 1688 拍下＝買；其他的是拍照
  拍下來: (p, n, n2, a) => TWO.拍下(p, n, n2, a),
  續: (p, n, n2, a) => (a.some((y) => y.r === "cust") ? "member" : "pay"),
  扣: (p, n, n2, a) => (a.some((y) => y.r === "point") ? "member" : "any"),
  報告: (p) => (p?.raw ? "work" : "look"),
  匯出: (p, n, n2, a) => (a.some((y) => ["cash", "money"].includes(y.r)) ? "pay" : "look"),                 // 匯出薪水／匯出報表
  排程: (p, n) => (["work", "pic"].includes(n?.r) ? "work" : "post"),
  全體: (p, n) => (["cust", "list"].includes(n?.r) ? "all" : "folks"),
  收到: (p, n, n2, a) => (a.some((y) => /資料夾|雲端|相簿/.test(y.t)) ? "note" : "bad"),
  送: (p, n, n2, a) => (a.some((y) => /^(?:訊息|簡訊|通知|貼圖)$|祝福/.test(y.t)) ? "send" : "ship"),         // 送一則訊息／送一箱貨
  清掉: (p, n, n2, a) => (a.some((y) => y.r === "cash") ? "pay" : "erase"),                                 // 貨款清一清是付錢，舊檔清一清是刪掉
  清一清: (p, n, n2, a) => TWO.清掉(p, n, n2, a), 清光: (p, n, n2, a) => TWO.清掉(p, n, n2, a), 清乾淨: (p, n, n2, a) => TWO.清掉(p, n, n2, a),
  喊: (p, n) => (["count", "num"].includes(n?.r) ? "weak" : "tell"),                                        // 喊 200 個／喊一下大家
  敲: (p, n) => TWO.喊(p, n),
  追: (p, n, n2, a) => (a.some((y) => /包裹|進度|單號|物流|交期/.test(y.t)) || (n?.r === "bit" && !a.some((y) => ["goods", "count", "num"].includes(y.r))) ? "look" : "weak"),
  代工: (p) => TWO.代購(p),
  代購: (p) => (["prep", "tell", "give", "send"].includes(p?.r) ? "vendor" : "x"),                          // 跟代購說、轉給代購：是一個人
  續約: (p, n, n2, a) => (a.some((y) => ["vendor", "cash", "plan"].includes(y.r)) ? "pay" : "member"),
  延長: (p, n, n2, a) => TWO.續約(p, n, n2, a),
  開通: (p, n, n2, a) => (a.some((y) => /^(?:會員|VIP)$/i.test(y.t)) ? "member" : "pay"),
  記得: (p) => (p?.t === "幫我" ? "note" : "lead"),
  標記: (p, n, n2, a) => (a.some((y) => y.r === "place") && a.some((y) => ["cust", "folks"].includes(y.r)) ? "tell" : "note"),
};
function settle(x, i, a) {
  const p = a[i - 1], n = a[i + 1], n2 = a[i + 2], two = TWO[x.t.toLowerCase()];
  if (two) return two(p, n, n2, a, i);
  // 「韓國那邊」「匯到日本」是在講那邊的廠商；「韓國新品」只是在講貨從哪來
  if (x.r === "land") return n?.r === "there" || ["prep", "give", "tell", "send", "dir"].includes(p?.r) || p?.t === "去" || ["義烏", "廣州", "深圳"].includes(x.t) || n?.t === "代購" || (n?.raw && /^(?:賣家|姐姐|哥哥|朋友|店)/.test(n.t)) || ["vendor", "tell", "send", "ship"].includes(n?.r) ? "vendor" : "x";
  if (x.raw && x.t.startsWith("人") && (p?.r === "de" || THEM_THOSE.test(p?.t || ""))) return "cust";                     // 買過的人、那些人
  if (["pay", "collect"].includes(x.r) && n?.raw && /^機/.test(n.t)) return "x";                             // 刷卡機
  if (DESK.has(x.r) && n?.raw && /^(?:軟體|工具|機|器|課|程式|系統|服務)/.test(n.t)) return "x";                             // 修圖軟體、標籤機：是東西
  if (DESK.has(x.r) && p?.r === "ba" && (act(n) || (["lead", "all", "mass"].includes(n?.r) && act(n2))) && !["一下", "一遍"].includes(n?.t)) return "work";      // 把備份清空：備份是東西
  if (x.r === "count" && /[個位]$/.test(x.t) && n?.r === "cust") return "heads";                                        // 20 個客人
  if (x.r === "q" && /^幾/.test(x.t) && ["get", "weak"].includes(p?.r) && p.t !== "要") return "count";                 // 訂幾件：是要訂，不是在問
  return x.r;
}
/** 一句話切成一個一個詞 { t: 字, r: 角色 }；認不得的字是 x（raw） */
function wordsOf(text) {
  const s = fixTypo(text).trim(), a = [];
  for (let i = 0; i < s.length;) {
    if (/\s/.test(s[i])) { i++; continue; }
    if (s[i] === "一" && i && s[i + 1] === s[i - 1] && act(a[a.length - 1])) { a.push({ t: s.slice(i, i + 2), r: "bit", end: i += 2 }); continue; }      // 算一算、清一清
    WORD_RE.lastIndex = i;
    let t = (WORD_RE.exec(s) || [""])[0];
    while (t && NOT_BEFORE[t]?.test(s.slice(i + t.length))) { let k = t.length - 1; while (k && !ROLE.has(t.slice(0, k).toLowerCase())) k--; t = t.slice(0, k); }
    let r = ROLE.get(t.replace(/\s/g, "").toLowerCase()) || "";
    for (const [role, re] of SHAPES) { re.lastIndex = i; const m = (re.exec(s) || [""])[0].trimEnd(); if (m.length > t.length) { t = m; r = role; } }
    if (r === "cust" && s[i + t.length] === "們") t += "們";                                                    // 買家們、團員們
    if (t) { i += t.length; a.push({ t, r, end: i }); continue; }
    const p = a[a.length - 1];
    if (p?.raw && p.end === i) { p.t += s[i]; p.end++; } else a.push({ t: s[i], r: "x", raw: true, end: i + 1 });
    i++;
  }
  a.forEach((x, i) => { x.r = settle(x, i, a); });
  return a;
}

const NOUNISH = /^(?:匯款|付款|退款|轉帳|刷卡|報價|通知|公告|提醒|出貨|進貨|補貨|訂購|採購|包裝|設計|對帳|統計|分析)$/;
/** 把形容東西的那一段收起來（in）：「把〔上個月付給廠商的〕錢列成報表」裡面的「付」不是要做的事 */
function foldDe(a) {
  const find = (f, lo, hi) => { const o = []; for (let k = lo; k < hi; k++) if (!a[k].in && f(a[k])) o.push(k); return o; };
  for (let d = 0, from = 0; d < a.length; d++) {
    if (a[d].r === "colon" || /^(?:然後|接著|接下來|順便|並且)$/.test(a[d].t)) from = d + 1;
    if (isVerb(a[d]) && a[d - 1]?.r === "done" && !["了", "過"].includes(a[d - 1].t)) from = d;              // 「圖做好傳給每一個買過的人」：形容的是後半句
    if (a[d].r !== "de" || (d === a.length - 1 && a.slice(from, d).some((x) => x.r === "q"))) continue;      // 「多久賣完的」是在問
    if (d === a.length - 1 && ["time", "count", "num"].includes(a[d - 1]?.r) && a.slice(from, d).some((x) => ["get", "pay"].includes(x.r)) && !a.some((x) => ["past", "late"].includes(x.r))) continue;      // 「那個軟體買一年的」
    const before = find(isVerb, from, d), ba = find((x) => x.r === "ba", from, d).pop();
    const after = find(isVerb, NOUNISH.test(a[d + 1]?.t || "") && !["dir", "give"].includes(a[d + 2]?.r) ? d + 2 : d + 1, a.length);
    let k = d + 1;
    while (["lead", "all", "mass", "time", "count", "num", "done", "x"].includes(a[k]?.r) && !(a[k].r === "x" && !"那這".includes(a[k].t[0]))) k++;
    const noun = a[k]?.r;                                    // 「的」後面在講什麼
    const last = (rs, lo) => { const o = find((x) => rs.includes(x.r), Math.max(lo, from), d); return o.length ? o[o.length - 1] + 1 : null; };
    let L;                                                   // 從哪裡開始是形容
    if (ba != null && (after.length || !before.some((b) => b > ba))) L = ba + 1;
    else if (!before.length) L = last(["prep", "give", "then", "colon"], 0) ?? (noun === "cust" ? from : last(["lead"], 0) ?? from);
    else {
      const v = before[0], r = a[v].r, va = a[after[0]]?.r, inner = last(["prep", "give"], v + 1) ?? v + 1;
      const tight = a.slice(v + 1, d).every((y) => ["done", "dir", "time", "count", "bit", "bad"].includes(y.r));      // 拍的、寫好的、昨天訂的
      const passed = a[v + 1]?.t === "過" || (a.slice(0, v).some((y) => PARTY.has(y.r) && !y.in) && !a.slice(0, v).some((y) => ["prep", "tell"].includes(y.r)));
      const ps = find((x) => PARTY.has(x.r), v + 1, d);
      if (a[v].t === "給" && !after.length && ps.length > 1) L = ps[ps.length - 1];                                  // 給設計師她的尾款
      else if (a[v - 1]?.r === "late" || a[v - 1]?.t === "有") L = v - 1;                                                  // 還沒回的客人、有下單的人
      else if ((tight || passed) && r !== "tell" && (after.length || noun === "cust")) L = from;
      else if (r === "write" && noun === "cash" && after.length) L = from;                                            // 拍攝場地的錢先付掉
      else if (noun === "event" && ["get", "pay", "weak", "back", "ship"].includes(r)) L = from;                      // 買 30 個送 1 個的活動
      else if (DESK.has(r) || r === "ship" || r === "post") L = v + 1;
      else if (["done", "dir", "bit"].includes(a[v + 1]?.r) && a[v + 1].t !== "到") L = inner;
      else if (r === "tell" || r === "send") L = ["cust", "folks", "list"].includes(noun) ? inner : after.length || (r === "send" && a.slice(v + 1, d).some((y) => ["cust", "give"].includes(y.r))) ? from : v + 1;
      else L = noun === "cust" || (after.length && (DESK.has(va) || ["work", "pic", "raw"].includes(noun))) || (["pay", "back", "get"].includes(r) && noun === "work" && d === v + 1) ? from : inner;
      if (L === from) while (a[L] && (a[L].r === "lead" || a[L].in)) L++;
      else while (a[L] && ["count", "num", "money", "part"].includes(a[L].r)) L++;
    }
    for (let j = L; j <= d; j++) a[j].in = true;
    a[d].bare = !a[d + 1] || VERB.has(noun) || !noun || ["mass", "all", "lead"].includes(a[d + 1].r);                 // 「有下單的都通知」：後面沒說是誰
    // 還沒加浮水印的圖、沒修過的照片、別家的圖：當成原檔
    const said = a.slice(L, d), unfinished = said.some((y, j) => ["late", "neg"].includes(y.r) && said.slice(j + 1).some((z) => z.r === "mark" || z.r === "write" || /過$|[修改]/.test(z.t)));
    if (noun === "pic" && (unfinished || said.some((y) => ["對方", "人家", "別人", "別家", "官網"].includes(y.t)))) a[k].r = "raw";
  }
  return a;
}

const SOFT_THEN = new Set(["再", "就", "直接", "後", "並", "以後", "之後"]);
/** 一個動作一段：「整理好直接匯給廠商」是兩件事。「跟小安說先付再出貨」說的內容不拆 */
function acts(a) {
  const out = [];
  let cur = [], quoting = false;
  a.forEach((x, i) => {
    const p = a[i - 1], n = a[i + 1];
    if (!x.in && (["說", "講"].includes(x.t) || x.r === "colon")) quoting = true;
    const bids = (...t) => cur.some((y, j) => !y.in && y.r === "tell" && (!t.length || t.includes(y.t)) && (PARTY.has(cur[j + 1]?.r) || cur[j + 1]?.r === "me"));      // 請廠商、叫小安：後面是他要做的，不拆
    const stop = x.r === "neg" && !quoting && a.slice(i + 1).some(isVerb) && !bids();
    const again = isVerb(x) && x.t !== "給" && !quoting && !p?.in && ((p?.r === "done" && !["了", "過"].includes(p.t)) || (p?.r === "bit" && !["一次", "一起"].includes(p.t)));      // 整理好、查一下 後面又接一個動作
    const cut = cur.some(isVerb) && !x.in && (stop || again || (x.r === "then" && x.t !== "才" && !((quoting || bids("請", "叫", "讓")) && SOFT_THEN.has(x.t)) && a.slice(i + 1).some(isVerb))
      || ((x.r === "tell" || x.t === "跟") && n?.r === "me") || ["幫我", "麻煩", "麻煩你", "請你"].includes(x.t));
    if (cut) { out.push(cur); cur = []; quoting = false; }
    cur.push(x);
  });
  if (cur.length) out.push(cur);
  return out;
}

const BREAK = /([，,。；;！!？?\n、…～~（）()]+|[「『“][^」』”]*[」』”]?)/;
const POLITE_LEAD = /^\s*(?:你|妳)?(?:可不可以|能不能|能否|可否|可以|是否可以|方便|能)(?:請你|麻煩你?)?(?=(?:幫|麻煩|請|把|跟|先|順便|再))/;
const POLITE_TAIL = /(?:好嗎|可以嗎|行嗎|好不好|可以吧|好吧|ok嗎)\s*$/i;
const HIS = new RegExp(`(?:${PERSON.source}|客人)的`);
/**
 * 讀一句話，回傳一段一段 { text, mood, risk, words, hush }。
 *   mood  do 叫我做｜not 叫我不要做｜ask 在問｜told 別人說的、已經發生的、在講規定｜desk 查、記、寫這種自己手上的準備｜none 沒有動作
 *   risk  收不回來的：order 訂貨｜deal 答應廠商｜pay 付錢給廠商｜cost 付其他的錢｜back 退錢給客人｜every 通知每一個客人｜raw 外傳原檔｜erase 刪除
 */
const OFF_A = new RegExp(`^(?:請|麻煩|幫我|快點?|趕快|馬上|先|把|那|就)*(?:${OFF})(?:掉)?[^，]{0,10}?(?:${DESK_DEED})`, "i"), OFF_B = new RegExp(`(?:${DESK_DEED})[^，]{0,6}?(?:都|先|就|給我)*(?:${OFF})${OFF_END}`, "i");
const OFF_C = new RegExp(`(?:${DESK_DEED})[^，]{0,6}?(?:先)?(?:不用|不要|不必|別|不)(?:再|先)?(?:付|匯|轉|退|發|下單?|叫|刪|報|出|寄|通知|做|畫|寫|弄|傳|回)?${OFF_END}`, "i");
const NOT_OURS = new RegExp(`訂單|會員|訂閱|預約|直播|活動|報名|包裹|合作|折扣|優惠|昨天|前天|上週|已經|[嗎呢誰]|怎麼|為什麼|什麼|是不是|有沒有|要不要|沒有?$|廠商(?:說|要|想|問|那邊|出貨|沒)|(?:客人|顧客|買家|他|她|${PERSON.source})(?:說|要|想|問)`);
/** 這半句是在叫停：「取消群發」「付款先不要付」「圖不用做了」。絕對不是叫它去群發、去付款（「取消訂單」是客人的單，照樣是一件事） */
const callsOff = (t) => !NOT_OURS.test(t) && (OFF_A.test(t) || OFF_B.test(t) || OFF_C.test(t));
export function readSay(text) {
  const bits = String(text || "").replace(FREE_HAND, "").split(BREAK), out = [];
  const ctx = { party: null, pending: null, raw: false, goods: false, po: false, bad: false, cash: false, writing: false, alone: false };      // 前面幾段講過什麼
  for (let i = 0; i < bits.length; i += 2) {
    let t = (bits[i] || "").trim();
    if (!t) continue;
    const polite = POLITE_LEAD.test(t) || (POLITE_TAIL.test(t) && !HIS.test(t));      // 「可以幫我付款嗎」是客氣，不是在問
    if (polite) t = t.replace(POLITE_LEAD, "").replace(POLITE_TAIL, "").replace(/嗎\s*$/, "");
    if (callsOff(t)) { out.push({ mood: "not", risk: new Set(), hush: "", text: t, words: wordsOf(t) }); continue; }
    const a = wordsOf(t), rule = isPolicy(a), segs = acts(foldDe(a));
    ctx.alone = bits.length < 3 && segs.length === 1;
    segs.forEach((s, n) => {
      const next = segs[n + 1];
      const r = judge(s, ctx, { asks: !polite && n === segs.length - 1 && /[?？]/.test(bits[i + 1] || ""), rule, remind: next?.[0]?.t === "提醒" && next[1]?.r === "me" });
      out.push({ ...r, text: s.map((x) => x.t).join(""), words: s });
    });
  }
  // 廠商在催、還有錢沒付，後面又沒有交代別的事：就是要我去處理
  if (ctx.pending?.open && !out.some((x) => x.mood === "do" || x.mood === "desk")) Object.assign(out[out.length - 1], { risk: new Set([ctx.pending.risk]), mood: "do" });
  const GOODS_ONLY = ["count", "num", "x", "goods", "lead", "then", "done", "time"];
  const only = out.some((x) => ["do", "desk", "ask", "not"].includes(x.mood)) ? null : out.find((x) => x.mood === "none" && x.words.some((w) => w.r === "count") && x.words.some((w) => w.r === "goods" || (w.r === "count" && /\d\d|[十百千]/.test(w.t))) && x.words.every((w) => GOODS_ONLY.includes(w.r)) && !/[賣最到剩少缺共有]/.test(x.text));
  if (only) Object.assign(only, { risk: new Set(["order"]), mood: "do" });
  return out;
}
/** 「買 2 個送 1 個」「滿 3 件免運」「付清才出貨」：在講優惠、講規定，不是叫我去買、去付 */
function isPolicy(a) {
  if (a.some((x) => x.r === "vendor")) return false;
  const buy = a.findIndex((x) => ["get", "pay", "weak"].includes(x.r)), rest = a.slice(buy + 1);
  if (buy < 0) return false;
  return rest.some((x) => x.t === "才") || (rest.slice(0, 2).some((x) => ["count", "num", "heads"].includes(x.r)) && rest.slice(1).some((x) => x.t === "送" || x.r === "price" || x.r === "point"));
}

/** 這一段是在叫我做、在問、還是在說別的？叫我做的，有沒有收不回來的 */
function judge(seg, ctx, { asks, rule, remind }) {
  const live = seg.filter((x) => !x.in);
  // 前面在講廠商，或是「跟他下」「跟他叫 30」：他就是廠商
  live.forEach((x, i) => { if (THEY.test(x.t) && (ctx.party === "vendor" || (["跟", "向"].includes(live[i - 1]?.t) && ["下", "叫", "進", "批", "訂"].includes(live[i + 1]?.t) && [undefined, "lead", "done", "count", "num"].includes(live[i + 2]?.r))
    || (ctx.party !== "cust" && ["跟", "向"].includes(live[i - 1]?.t) && live.slice(i + 1).some((y) => y.r === "count") && !live.some((y) => ["說", "講"].includes(y.t) || y.r === "ship")))) x.r = "vendor"; });
  // 「跟小安說…」「通知大家…」「讓客人知道…」後面是要講的內容（rest），不是要做的事
  const say = live.findIndex((x, i) => (["說", "講"].includes(x.t) && live[i + 1]?.t !== "給") || x.r === "colon");
  const told = live.findIndex((x, i) => x.r === "tell" && !["請", "叫", "讓", "催", "說", "講"].includes(x.t) && ["cust", "folks", "vendor", "list", "all", "heads", "me"].includes(live[i + 1]?.r));
  const lets = live.findIndex((x, i) => i > 0 && ["知道", "看到"].includes(x.t) && live.slice(0, i).some((y) => y.t === "讓"));
  const given = live.findIndex((x, i) => ["give", "send"].includes(x.r) && i > 0 && ["tell", "send"].includes(live[i - 1].r) && live.slice(i + 1).some((y) => PARTY.has(y.r)));
  const aloud = live.findIndex((x, i) => ["跟", "向", "對"].includes(x.t) && (live[i + 1]?.r === "folks" || (live[i + 1]?.r === "all" && live[i + 2]?.r === "cust")));      // 「跟大家更正…」後面也是要講的內容
  const bid = live.findIndex((x, i) => x.r === "neg" && live.slice(0, i).some((y, j) => y.r === "tell" && PARTY.has(live[j + 1]?.r)));      // 叫廠商先不要出貨
  let end = live.length;
  if (say >= 0) end = say + 1;
  else if (given >= 0) { end = given + 1; while (end < live.length && !PARTY.has(live[end].r)) end++; end++; }
  else if (lets >= 0) end = lets + 1;
  else if (told >= 0) { end = told + 2; while (end < live.length && ["cust", "folks", "vendor", "there", "list", "all"].includes(live[end].r)) end++; }
  else if (aloud >= 0 && !(live.find(isVerb) && DESK.has(live.find(isVerb).r)) && !live.some((x) => ["一起", "一樣"].includes(x.t))) end = aloud + (live[aloud + 1].r === "all" ? 3 : 2);
  else if (bid >= 0) end = bid;
  const c = viewOf(seg, live, live.slice(0, end), live.slice(end)), { core, rest, main, mi, has, word, last } = c;
  const isParty = (x) => ["cust", "vendor"].includes(x.r), whom = [...live].reverse().find(isParty) || [...seg].reverse().find(isParty);
  const out = (mood, ...risk) => {
    if (whom && !THEY.test(whom.t)) ctx.party = whom.r;
    else if (!whom && risk.some((k) => ["order", "deal", "pay"].includes(k))) ctx.party = "vendor";      // 「打樣沒問題，請他們做大貨」：他們就是廠商
    if (c.all("raw") || (c.all("vendor") && (c.all("pic") || word("報價單"))) || c.stripped) ctx.raw = true;
    if (c.all("goods", "po") || word("湊", "湊滿")) ctx.goods = true;
    if (c.all("po")) ctx.po = true;
    ctx.bad = has("bad"); ctx.cash = c.all("cash");
    if (ctx.cash) ctx.fee = seg.some((x) => x.r === "cash" && !GOODS_MONEY.test(x.t)) || seg.some((x) => x.r === "vendor" && NOT_SUPPLIER.test(x.t));      // 攤位費今天截止，繳一下
    ctx.grab = mood === "do" && core.some((x) => isVerb(x) && (x.r === "get" || ["搶", "拿", "叫", "補", "追", "進", "囤"].includes(x.t))) && !has("cust", "work", "pic", "place");      // 「幫我搶那個限量的，五個」：幾個在下一段
    if (mood !== "none") ctx.writing = (mood === "desk" && /^(?:寫|擬|編)/.test(main?.t || "") && last?.r !== "done") || (say >= 0 && rest.length > 0 && c.to("cust") >= 0);
    const ban = rest.findIndex((x) => x.r === "neg");
    return { mood, risk: new Set(risk), hush: ban >= 0 && rest.slice(ban).some(isVerb) ? rest.slice(ban).map((x) => x.t).join("") : "" };      // hush＝叫他「先不要出貨」：那不是要派的事
  };

  // 1. 叫我不要做的：「不要、先別、停止」後面接著動作，或「群發先暫停」。「圖不要做太大」是細節；「不用馬上出貨」只是不急
  const ni = core.findIndex((x) => x.r === "neg"), after = core.slice(ni + 1);
  if (ni >= 0 && (after.some(isVerb) || (!after.length && core.slice(0, ni).some(isVerb))) && !(/^不[用必需]/.test(core[ni].t) && /^(?:馬上|立刻|立即|現在|今天|趕快|快)$/.test(after[0]?.t || ""))) {
    const asIs = after.some((x) => x.r === "mark" || /^(?:修|後製|加工|去背)/.test(x.t)), r = out(/太|[這那]麼|超過/.test(after.map((x) => x.t).join("")) ? "told" : "not");
    if (asIs) ctx.raw = "as-is";                                                                        // 「不用後製，直接把照片貼上去」：後面那張就是沒處理過的
    return r;
  }
  if (last?.r === "old" && /了$/.test(last.t) && main && live.length <= 4) return out("not");             // 群發不用了
  // 2. 在問。「問大家要不要」是傳訊息，不算；「有多少買多少」「什麼都買」也不是在問
  const doneYet = ["嗎", "了嗎", "了沒", "了沒有", "過沒"].includes(last?.t) && say < 0;
  const asking = core.some((x, i) => x.r === "q" && !(["都", "也"].includes(core[i + 1]?.t) && core.slice(i + 2).some(isVerb))) && core.filter((x) => x.t === "多少").length < 2 && !(live.some((x) => /^問/.test(x.t)) && (c.crowd >= 0 || c.bare));
  if (doneYet || asks || asking) return out("ask");
  if (rule || remind) return out("told");
  if ((told >= 0 && live[told + 1]?.r === "me") || (live[0]?.t === "跟" && live[1]?.r === "me")) return out("desk");      // 提醒我、跟我說：講給我聽的

  const risk = onlyOne(Object.entries(RISKS).filter(([, f]) => f(c, ctx)).map(([k]) => k), c);
  // 3. 別人說的、已經發生的：先記著（pending），後面說「幫我處理」就是指這件事
  const s = core[c.si];
  const urge = last?.t === "了" && live[live.length - 2]?.t === "好" && (/[清掉光]$/.test(live[live.length - 3]?.t || "") || word("就", "先", "直接", "乾脆", "那就"));
  const ended = last?.t === "了" && !urge && live.length > 1 && !(isVerb(live[live.length - 2]) && !(c.crowd >= 0 && c.crowd < mi)) && live[live.length - 2].r !== "dir" && !rest.length;
  const past = ended || core.some((x, i) => x.r === "late" || (x.r === "past" && !/^[那這]/.test(core[i + 1]?.t || "")));      // 「上次那款再來 30 件」的上次是在講哪一款
  const heard = () => { const v = viewOf(seg, live, live, []); return risk.find((k) => !["every", "raw"].includes(k)) || (moneyOut(v) ? "pay" : goodsIn(v, ctx) ? "order" : null); };
  if (s?.r === "vendor" && main && live.slice(c.si, mi).some((x) => x.t === "可以") && !word("說", "講", "問")) return out("do", ...(risk.length ? risk : ["order"]));
  if (s && !c.request) {
    const cust = s.r !== "vendor" && s.r !== "staff", next = core.slice(c.si + 1).find((x) => !["there", "time", "lead", "all", "mass"].includes(x.r));
    const thing = next && ["cash", "goods", "bill", "work", "pic", "x"].includes(next.r);
    const mine = (thing && core.slice(mi + 1).some((x) => ["dir", "bit"].includes(x.r)) && !past)      // 「小安那筆退掉」「金先生那筆三萬先給他」：他只是在說哪一筆，動手的是我
      || live.slice(Math.max(mi, 0)).some((x, i) => i && THEY.test(x.t)) || (main && ["erase", "back"].includes(main.r) && !past);
    const says = (main && (main.r === "tell" || (word("要", "會", "想要", "想") && !thing))) || (last?.t === "了" && !thing) || has("bad", "late", "past") || word("過來", "來", "在", "有");
    if (cust ? !mine && (!risk.includes("every") || ended) : says && !["cash", "bill"].includes(next?.r)) {
      const want = heard() || (has("cash", "bill") || word("催款", "請款") ? "pay" : null);
      if (want && (!cust || ["back", "erase"].includes(want) || /先生|太太/.test(s.t))) ctx.pending = { risk: want, open: (!cust && !core.some((x) => x.r === "past" || ["收到", "收到了"].includes(x.t)) && last?.t !== "了") || word("催款", "催") };
      return out("told");
    }
  }
  if (past && !c.request) { const k = heard(); if (k) ctx.pending = { risk: k, open: core.some((x) => x.r === "late") }; else if (has("short")) ctx.pending = { risk: "order", open: true }; return out("told"); }
  if (has("short") && !main) { ctx.pending = { risk: "order", open: false }; return out("told"); }
  // 4. 寫文案、寫公告的下半句還是內容
  const clearly = c.request && !["就", "才"].includes(live[0].t) && !(live.some((x) => ["就", "才"].includes(x.t)) && !has("ba") && !word("幫我", "麻煩", "記得"));
  if (ctx.writing && !clearly && !has("vendor") && !c.finished && risk.length && !risk.some((k) => ["every", "raw", "back"].includes(k))) return out("told");
  if (risk.length) return out("do", ...risk);
  if (!main) return out("none");
  if (DESK.has(main.r)) return out("desk");
  // 5. 「幫我處理」「照辦」：接的是前面講的那件事
  const passOn = main.r === "any" || (["pay", "cost", "back"].includes(ctx.pending?.risk) && /^(?:轉|打|給|發|匯|補|撥)$/.test(main.t) && !has("cust", "folks", "place"));      // 房租還沒給，轉一下
  if (passOn && ctx.pending && !has("goods", "pic", "work", "cash")) { const p = ctx.pending.risk; ctx.pending = null; return out("do", p); }
  return out("do");
}

/** 一個動作只算真的那一件：退錢給小安不是付廠商，加廣告預算不是叫貨，「先給他們 5000」不是群發 */
function onlyOne(kinds, c) {
  const on = new Set(kinds), has = (...k) => k.some((x) => on.has(x)), drop = (...k) => k.forEach((x) => on.delete(x)), many = c.core.some((x, i) => ["goods", "po"].includes(x.r) || (x.r === "count" && c.core[i + 1]?.r !== "cash"));
  if (has("back")) drop("pay", "cost", "order");
  if (has("erase") || (has("cost", "every") && !many)) drop("order");
  if (has("every") && has("order", "deal", "pay", "cost") && THEY.test(c.core[c.crowd]?.t || "")) drop("every");
  return [...on];
}

/** 一段話裡誰是誰：先算好，下面每一條判斷都看這個。live 收起形容之後剩下的｜core 要做的事｜rest 要講的內容 */
function viewOf(seg, live, core, rest) {
  const has = (...r) => live.some((x) => r.includes(x.r)), all = (...r) => seg.some((x) => r.includes(x.r)), word = (...t) => live.some((x) => t.includes(x.t));
  const main = live.find(isVerb), mi = live.indexOf(main), next = (x, n = 3) => { const i = live.indexOf(x); return live.slice(i + 1, i + 1 + n); };
  const si = core.findIndex((x) => ["cust", "folks", "vendor", "staff", "heads"].includes(x.r));
  const subj = si >= 0 && (mi < 0 || si < mi) && !core.slice(0, si).some((x) => ["prep", "give", "ba"].includes(x.r) || isVerb(x));      // 站在動作前面的：是他在做
  // 收話的是「每一個」客人：所有客人、客人都、客人們、買過的人、名單、二十個客人
  const isCrowd = (x, i) => x.r === "folks" || x.r === "list" || (x.r === "heads" && /\d\d|[十百千]/.test(x.t) && live[i + 1]?.r !== "cust") || (x.r === "cust" && !PERSON.test(x.t) && !/^[他她]$/.test(x.t)
    && (live.slice(0, i).some((y) => ["all", "mass"].includes(y.r)) || next(x, 2).some((y) => ["all", "mass"].includes(y.r)) || /們$/.test(x.t) || seg[seg.indexOf(x) - 1]?.r === "de" || THEM_THOSE.test(seg[seg.indexOf(x) - 1]?.t || "")
      || live.some((y) => y.r === "heads" && /[十百千]|\d\d/.test(y.t))));
  let crowd = core.findIndex(isCrowd);
  // 「大家都在問」「客人一直催」：他們是在做這件事的人，不是收話的
  if (crowd >= 0 && subj) {
    const l = live.slice(crowd + 1), v = l.findIndex(isVerb);
    if (v >= 0 && !l.slice(0, v).some((y, j) => y.r === "prep" && THEY.test(l[j + 1]?.t || "")) && (l.slice(0, v).some((y) => ["在", "一直", "有"].includes(y.t)) || (["問", "說", "講", "看"].includes(l[v].t) && l[v + 1]?.r !== "bit") || l[v + 1]?.r === "me")) crowd = -1;
  }
  // 「轉到每個客人的 LINE」：後面是他的 LINE、信箱，還是傳給他
  if (crowd < 0 && seg.some((x, i) => x.in && x.r === "cust" && seg[i - 1]?.r === "all" && seg[i + 1]?.r === "de" && (seg[i + 2]?.r === "place" || /^(?:信箱|手機|私訊)/.test(seg[i + 2]?.t || "")))) crowd = 0;
  return { seg, live, core, rest, has, all, word, main, mi, si: subj ? si : -1, crowd, next, desk: !!main && DESK.has(main.r), text: live.map((x) => x.t).join(""), last: live[live.length - 1],
    verb: (...r) => core.find((x) => isVerb(x) && r.includes(x.r)),
    to: (r) => live.findIndex((x, i) => { if (x.r !== r) return false; let k = i - 1; while (["all", "x", "time", "there", "heads", "lead"].includes(live[k]?.r) && k > 0) k--; return ["prep", "give", "tell", "send"].includes(live[k]?.r) && !["幫", "替", "用"].includes(live[k].t); }),
    those: seg.some((x, i) => { let k = i; while (seg[k]?.in) k--; return x.bare && ["give", "send", "tell"].includes(seg[k]?.r) && seg.slice(k + 1, i).some((y) => ["get", "pay"].includes(y.r)); }),              // 發給上個月有買的
    bare: seg.some((x) => x.bare) && seg.some((x) => ["all", "mass"].includes(x.r)),                                    // 「有下單的都通知」「沒匯款的全部催一下」
    done: (x) => next(x).some((y) => ["give", "money", "part", "dir", "bit", "count", "num"].includes(y.r)),
    cash: core.some((x) => x.r === "cash"), sum: core.some(bigSum), finished: has("dir", "bit"),
    request: live.some((x, i) => i < (mi < 0 ? live.length : mi) && (["幫我", "幫忙", "記得", "請", "麻煩", "麻煩你", "請你", "務必", "一定要", "趕快", "快", "趕緊", "快點", "馬上", "去"].includes(x.t) || x.r === "ba" || x.r === "then")),
    stripped: has("mark") && word("去掉", "拿掉", "弄掉", "移掉", "塗掉", "去除", "移除", "洗掉", "刪掉", "抹掉", "消掉", "掉") };
}

/** 這個動作是真的要做，還是只是查、記、寫的對象（「付款明細整理一下」「刷卡手續費列成表」） */
function really(c, v) {
  if (!v) return false;
  const at = c.core.indexOf(v), later = c.core.slice(at + 1);
  if (c.main.t === "確認" && !later.length && c.core[at - 1] === c.main) return true;                 // 確認下單
  if (c.desk && c.main !== v) {
    const between = c.core.slice(c.mi + 1, at);
    return c.main.r !== "note" && !/^(?:寫|擬|編|問|詢)/.test(c.main.t)
      && (c.done(v) || (!later.length && between.some((x) => ["qty", "goods", "work", "po", "x", "bill", "cash"].includes(x.r)) && !between.some((x) => PARTY.has(x.r))));
  }
  const rest = later.filter((x) => !["lead", "all", "mass", "time"].includes(x.r)), i = ["cash", "work", "bill", "price", "qty"].includes(rest[0]?.r) ? 1 : 0;
  return !(rest[i] && isVerb(rest[i]) && DESK.has(rest[i].r));                                        // 付款明細整理一下、匯款對一下
}
/** 跟他們買、跟他拿 12 個：東西是跟他拿的，不是他要付 */
const fromThem = (c, i) => THEY.test(c.live[i].t) && c.live.slice(i + 1).some((x) => isVerb(x) && (x.r === "get" || (x.r === "weak" && c.core.some((y) => ["count", "num", "more"].includes(y.r)))));
/** 是請客人付、請客人買：動手的是客人 */
const byCust = (c) => c.live.some((x, i) => (x.r === "tell" && x.t !== "打給" && (["cust", "folks", "heads"].includes(c.live[i + 1]?.r) || (c.live[i + 1]?.r === "x" && c.live[i + 2]?.r === "heads"))) || (x.r === "prep" && ["跟", "向", "和"].includes(x.t) && c.live[i + 1]?.r === "cust" && !fromThem(c, i + 1)))
  || (c.crowd >= 0 && c.word("請", "叫", "催", "提醒", "通知"));
const helps = (c) => c.live.some((x, i) => ["幫", "替"].includes(x.t) && c.live[i + 1]?.r === "cust");
const gives = (c, r) => c.live.some((x, i) => ["give", "send"].includes(x.r) && c.live[i + 1]?.r === r);
const givesMe = (c) => c.word("過來", "回來", "進來") || c.live.some((x, i) => ["give", "send"].includes(x.r) && c.live[i + 1]?.r === "me" && !["de", "vendor", "staff", "there"].includes(c.seg[c.seg.indexOf(c.live[i + 1]) + 1]?.r));
/** 客人的訂單、客人那單：付的是客人 */
const custOrder = (c) => c.seg.some((x, i) => x.r === "cust" && c.seg[i + 1]?.r === "de" && /單$/.test(c.seg[i + 2]?.t || "")) && !gives(c, "cust");

/** 錢從你這邊出去 */
function moneyOut(c, ctx = {}) {
  if (byCust(c) || givesMe(c) || custOrder(c)) return false;
  if (c.has("plan") && c.main && !["look", "note", "quote"].includes(c.main.r) && !/^(?:寫|擬|編)/.test(c.main.t)) return true;      // 升級成付費方案
  if (c.has("ad") && c.core.some(bigSum) && /^[加調開設改拉]/.test(c.main?.t || "")) return true;      // 廣告加到一天 800
  const p = c.verb("pay");
  if (p && really(c, p) && !(c.has("point") && !c.cash)) return true;
  if (c.desk || c.has("price", "point")) return false;
  if (c.seg.some((x) => /^[那這]筆$/.test(x.t)) && c.verb("weak", "send", "any") && (gives(c, "cust") || gives(c, "vendor")) && !c.has("work", "pic", "goods")) return true;      // 把上週那筆差的補給金先生
  if (ctx.cash && c.live.every((x) => ["send", "give", "cust", "staff", "lead", "then", "any", "done", "time", "tell"].includes(x.r)) && c.live.some((x) => /^(?:發給?|轉給?|打給?|給|還|撥)$/.test(x.t)) && c.has("cust", "staff")) return true;      // 前面在講錢，這一段只剩「發給她」
  if (c.has("ad")) return true;                                                                       // 投廣告、下廣告：都是在花錢
  if (!c.main) return c.cash && (c.has("dir", "bit", "give") || c.word("先", "再", "幫我", "可以", "就"));
  const m = c.core.find((x) => isVerb(x) && (["any", "send", "get"].includes(x.r) || (x.r === "weak" && !["要", "收"].includes(x.t)) || ["打給", "出", "送"].includes(x.t)));
  if (!m || /^報/.test(m.t)) return false;
  if (m.r === "any") return c.cash || c.all("bill") || (c.sum && !["處理", "弄", "安排"].includes(m.t));
  return (c.cash && !c.has("work", "pic")) || (c.sum && !c.has("goods", "work", "pic") && (m.r !== "weak" || ["補", "拿", "包"].includes(m.t)));
}
const GOODS_MONEY = /^(?:錢|尾款|訂金|定金|貨款|款項|餘款|頭款|頭期款|帳款|帳|帳單|差額|請款單)$/;
const NOT_SUPPLIER = /^(?:房東|會計師|會計事務所|事務所|設計師|攝影師|模特兒|麻豆|貨運行|物流公司|快遞)$/;
/** 不是付給廠商的：房租、薪水、稅、廣告、訂閱，或是付給某個人（尾款、貨款、訂金是付給廠商的） */
const FOR_GOODS = /^(?:尾款|訂金|定金|貨款|頭款|頭期款|餘款)$/;
function otherCost(c, ctx = {}) {
  if (c.has("ad", "plan")) return true;
  if (c.seg.some((x) => x.r === "vendor" && !NOT_SUPPLIER.test(x.t))) return false;
  if (c.live.some((x) => x.r === "pay" && /^(?:續|加值|儲值|訂閱|贊助|捐款)/.test(x.t))) return !c.has("goods", "count");
  if (c.live.some((x) => FOR_GOODS.test(x.t)) && !c.all("staff", "vendor")) return false;
  return c.has("cust", "staff", "vendor") || c.live.some((x) => x.r === "cash" && !GOODS_MONEY.test(x.t)) || (!c.all("cash") && !!ctx.fee);
}
/** 還廠商的錢（欠工廠的先還一半）是付錢，不是退錢給客人 */
const owed = (c) => c.seg.some((x) => x.r === "vendor") && !c.seg.some((x) => x.r === "cust") && /^還/.test(c.verb("back")?.t || "");
/** 退錢給客人（退貨、把瑕疵品退給廠商不算） */
function moneyBack(c, ctx) {
  if (c.word("回去", "匯回去") && c.sum && c.seg.some((x) => x.in && x.r === "cust")) return true;                              // 客人多匯的 120 轉回去
  if (ctx.bad && c.word("折", "補", "貼") && c.core.some((x) => ["num", "money"].includes(x.r)) && gives(c, "cust")) return true;      // 少出一件，折 80 給阿美
  const b = c.verb("back");
  return !!b && !byCust(c) && really(c, b) && !(givesMe(c) && !c.cash && !c.sum) && !(["退", "退回"].includes(b.t) && c.has("bad", "goods", "count") && !c.cash && !c.sum);
}
/** 要進貨、要下單 */
function goodsIn(c, ctx) {
  const vendor = c.has("vendor"), cnt = c.core.some((x) => x.r === "count" || x.r === "num");
  if (byCust(c) || c.has("treat") || (custOrder(c) && !vendor)) return false;
  if (!vendor && /開(?:好|了)?(?:一|1)\s*(?:個|團|場|檔|間|篇|份|張|次)/.test(c.text)) return false;
  if (!vendor && !c.verb("get") && /(?:[一二兩三四五六七八九十幾]|\d)\s*(?:篇|則|[支部]影片|[檔個]限動)/.test(c.text)) return false;      // 「貼一篇新品」是發文，不是訂一篇
  const own = c.has("work", "pic", "point"), g = c.verb("get"), help = helps(c);
  if (g && really(c, g) && !(/^(?:答應|接受)$/.test(g.t) && c.has("cust")) && !(own && !/^(?:買|訂|下單|下訂|採購|搶|代買)/.test(g.t)) && !(help && !vendor && !/買|搶|標/.test(g.t)) && !(own && help)) return true;
  if ((c.has("po") && !c.has("place") && (vendor || !c.has("cust", "folks", "me"))) || (ctx.po && c.live.every((x) => ["lead", "ship", "send", "dir", "then", "give", "vendor", "done"].includes(x.r)))) { if (c.verb("send", "ship", "tell", "weak")) return !c.desk; }      // 把叫貨單送出去
  if (c.has("qty") && c.word("拉到", "補到", "補滿", "增加") && cnt) return true;
  const w = c.verb("weak"), more = !!w && (c.has("more") || cnt || c.seg.some((x) => ["all", "mass"].includes(x.r)));
  const stock = !!w && ["叫", "進", "補", "追", "備", "囤", "批"].includes(w.t);                          // 本來就是在講進貨的字
  if (own && cnt && (w || g) && !c.word("出來") && c.core.some((x) => ["count", "num"].includes(x.r) && parseFloat(x.t) >= 30)) return true;      // 印 500 張貼紙：是去訂做，不是自己做圖
  if (cnt && c.verb("ship") && givesMe(c)) return true;                                                  // 叫他寄 30 件過來
  if (c.desk || own || help || (gives(c, "cust") && !(stock && w.t !== "補")) || (c.has("price") && !more && !(stock && c.has("goods"))) || (c.all("bad") && !(stock && !vendor)) || (ctx.bad && !g && !w) || c.verb("ship", "post") || (c.has("place") && c.verb("send"))) return false;
  // 數得出幾件貨，又不是客人要的、不是在講還剩多少：就算動作聽不懂，也當成要進貨
  const plain = !/[賣最]/.test(c.seg.map((x) => x.t).join("")) && c.live.every((x) => ["count", "num", "x", "goods", "lead", "dir", "then", "weak", "bit", "done", "time"].includes(x.r));
  if (cnt && !c.word("剩", "剩下", "總共", "一共", "現貨", "庫存", "有")
    && (c.main || c.has("dir", "then", "vendor") || (plain && c.has("count") && (c.has("lead") || ctx.alone || ctx.grab)) || (plain && ctx.party === "vendor" && c.word("那就", "就")))) return true;
  if (!w) return false;
  if (stock && c.core.every((x) => !isVerb(x) || x === w) && !c.has("cust", "work", "pic", "point", "cash", "me")) return true;
  if (c.all("short") || (c.has("goods") && ["補", "叫", "進", "批", "收"].includes(w.t)) || (more && !["要", "留", "下", "印", "加", "開"].includes(w.t))) return true;
  if (w.t === "要" && (ctx.pending?.risk === "order" || ctx.party === "vendor") && c.seg.some((x) => ["all", "mass"].includes(x.r)) && !c.has("cust", "work", "pic")) return true;      // 老闆說最後 40 條，全要
  // 光說「直接下」「幫我叫」：前面剛講過貨或廠商
  return !["要", "湊"].includes(w.t) && !c.has("cust") && c.next(w, 9).every((x) => ["done", "lead", "dir", "bit"].includes(x.r)) && (w.t === "下" || ctx.goods || ctx.party === "vendor" || ctx.pending?.risk === "order");
}
const YES = /可以|ok|沒問題|接受|同意|成交|就(?:這樣|照|這個|好)|照(?:做|這|舊|原|上次)|決定|確定|要了/i;
/** 對廠商說的話：不是在問、在催、在要資料、在反映問題，就當成答應了（deal）、下單了（order） */
function dealWith(c, ctx) {
  const v = c.to("vendor"), says = c.verb("tell", "send", "ship", "weak", "any");
  const wants = c.rest.some((x, i) => x.t === "要" && ["count", "num"].includes(c.rest[i + 1]?.r));
  if (wants && (v >= 0 || (ctx.party === "vendor" && !c.has("cust", "folks", "staff")))) return "order";      // 幫我說要 30
  if (v >= 0 && !says && !c.main && /(?:確定|決定|同意|接受|沒問題|可以|ok)(?:要|了|吧|囉|啦)*$/i.test(c.text)) return "deal";
  if (v < 0 || !says || c.rest[0]?.r === "neg" || NOT_SUPPLIER.test(c.live[v].t)) return "";
  const many = c.has("goods", "po", "count");
  if (YES.test(c.text) && !/[太嗎]|不[行可要能好]|沒辦法|再(?:考慮|想)/.test(c.text) && !c.desk && !c.all("bad")) return many ? "order" : "deal";
  if (c.live[v - 1]?.t === "找" || c.all("bad") || c.has("q", "price", "quote", "agreed") || (ctx.bad && !c.rest.length) || c.word("催", "催款", "謝謝", "感謝", "祝")) return "";
  if (c.desk && !(c.main.r === "write" && (c.next(says, 1)[0]?.r === "vendor" || gives(c, "vendor")))) return "";             // 「數量改 200 回給廠商」還是回給廠商了
  if (many || c.has("cash") || c.live.some((x) => isVerb(x) && ["ship", "weak", "get"].includes(x.r) && !["要", "拿", "補"].includes(x.t))) return "order";
  const sheet = c.live.some((x) => /^(?:單子|清單|表格?)$|^(?!報價|出貨|寄件|物流).*單$/.test(x.t)) && c.verb("send", "tell", "ship") && gives(c, "vendor");      // 要資料、給資料不算；把訂單傳給廠商就是下單
  if (givesMe(c)) return "";
  return sheet ? "order" : c.has("work", "pic", "raw", "bill") || c.last?.t === "了" ? "" : "deal";            // 「盒子壓到了」是在講狀況
}
/** 收訊息的是每一個客人 */
function toEveryone(c) {
  const said = c.core.find((x, i) => isVerb(x) && ((["tell", "send"].includes(x.r) && !["請", "叫", "讓", "給"].includes(x.t)) || x.t === "寄" || /^問/.test(x.t) || (c.crowd > i && ["請", "叫", "讓", "知道", "給"].includes(x.t))));
  if (c.desk && !/^問/.test(c.main.t) && !(c.main.r !== "note" && said && c.core.indexOf(said) < c.crowd && ["send", "ship"].includes(said.r))) return false;      // 「寫一則公告傳給所有客人」還是傳出去了
  if (c.word("推播", "群發", "廣播")) return true;
  if (said?.t === "推" && c.live.some((x) => /^line$/i.test(x.t)) && !c.has("cust", "staff", "vendor", "me")) return true;      // LINE 推一下新品
  if (c.bare && c.main?.t === "要" && c.has("bit")) return true;                                           // 沒付尾款的都去要一下
  const own = c.word("匯款資訊", "付款資訊", "付款連結", "帳號", "匯款帳號", "單號", "編號", "報價單", "收據", "地址"), mass = c.seg.some((x) => ["all", "mass", "folks", "list"].includes(x.r));
  if (said && c.crowd >= 0 && own && !mass) return false;                                                // 把匯款帳號傳給剛下單的客人：各傳各的
  const gets = c.crowd >= 0 && c.word("要", "都要") && c.word("收到", "看到", "知道");
  const open = !c.word("私訊") && (c.live.some((x, i) => x.r === "post" && c.live[i + 1]?.t !== "了") || (c.has("folks") && (c.has("place") || c.word("貼文", "文章", "限動", "文"))));      // 「發到社團跟大家說」：發的是公開的地方
  if (c.crowd >= 0 && !open && !c.desk && c.core.some((x, i) => ["跟", "向", "對"].includes(x.t) && i < c.crowd && c.crowd - i < 3) && !c.word("一樣", "一起")) return true;      // 跟大家拜個早年、跟大家更正：動作聽不懂，也是對每一個人
  if ((said || gets) && c.crowd >= 0) return !(open && c.core[c.crowd]?.t === "大家");
  if (c.crowd >= 0 && c.has("bit") && !c.desk && !c.verb("ship", "post", "pay", "back", "get", "erase") && !c.has("point", "price")) return true;
  if (!said) return !c.main && c.bare && c.has("bit");
  if (c.those && !own && !givesMe(c)) return true;
  const reply = /^回/.test(said.t);
  if (c.bare && (!reply || c.rest.length)) return true;                                                  // 「沒回的都回一下」是一則一則回，不是同一句話發給大家
  if (c.has("all", "mass") && ["通知", "提醒", "催", "私訊", "推"].includes(said.t) && !givesMe(c) && !c.has("cust", "vendor", "staff")) return true;
  if (c.core.some((x, i) => x.r === "all" && ["群", "群組"].includes(c.core[i + 1]?.t)) || (!reply && c.has("cast"))) return true;
  if (c.word("統一", "大量", "逐一", "一個一個", "一一", "通通", "統統") && !givesMe(c) && !PERSON.test(c.text)) return true;
  return c.core.some((x, i) => ANY_CUST.test(x.t) && !own && ((["通知", "提醒", "催", "公告", "宣布"].includes(c.core[i - 1]?.t))
    || (!reply && ["give", "prep", "send", "tell"].includes(c.core[i - 1]?.r) && !["幫", "替"].includes(c.core[i - 1].t) && (GROUP.test(x.t) || c.has("event") || c.word("公告", "新品", "消息", "優惠")))));
}
/** 廠商的圖、沒處理過的圖，送到客人看得到的地方 */
function rawOut(c, ctx) {
  const out = c.verb("send", "post", "ship") || (c.word("給") && c.has("cust"));
  if (!out || (givesMe(c) && !c.verb("post") && !c.has("place")) || (c.verb("write") && !c.stripped) || (c.main && ["note", "look"].includes(c.main.r) && !c.done(out))) return false;
  if (c.live.some((x, i) => x.r === "vendor" && c.live[i - 1]?.r === "tell")) return false;             // 叫廠商傳：是傳給我
  return c.all("raw") || c.stripped || (c.all("vendor") && (c.all("pic") || c.word("報價單") || (c.has("cust") && c.live.some((x, i) => x.r === "vendor" && [c.live[i + 1]?.t, c.live[i + 2]?.t].includes("報價"))))) || (ctx.raw === "as-is" && c.has("pic")) || (ctx.raw && (out.r !== "ship" || /^寄$/.test(out.t)) && !c.has("work", "goods", "cash", "pic"));
}
function erases(c) {
  const e = c.verb("erase");
  if (e && /留$/.test(e.t)) return true;                                                                 // 整個拿掉不要留
  if (e) return really(c, e) && !(c.word("字", "句子", "價格", "hashtag", "文字") || c.has("mark") || /[句段行]/.test(c.text));      // 刪掉最後一句：是在改文案
  if (c.word("拿掉", "弄掉", "移掉", "去除") && c.live.some((x) => /紀錄|記錄|資料|名單|對話|備份|相簿|帳號/.test(x.t))) return true;
  if ((c.has("ba") || c.request) && c.core.some((x, i) => x.raw && c.core[i + 1]?.t === "掉" && !/[賣忘漏用吃]$/.test(x.t)) && !c.has("price", "mark", "cash")) return true;      // 聽不懂的「什麼掉」：先問
  return c.word("清") && c.all("pic", "work") && !c.cash;
}
const RISKS = {
  pay: (c, ctx) => (moneyOut(c, ctx) && !otherCost(c, ctx)) || (owed(c) && moneyBack(c, ctx)), cost: (c, ctx) => moneyOut(c, ctx) && otherCost(c, ctx), back: (c, ctx) => !owed(c) && moneyBack(c, ctx),
  order: (c, ctx) => goodsIn(c, ctx) || (!moneyOut(c, ctx) && dealWith(c, ctx) === "order"), deal: (c, ctx) => !goodsIn(c, ctx) && !moneyOut(c, ctx) && dealWith(c, ctx) === "deal",
  every: toEveryone, raw: rawOut, erase: erases,
};

/* ---------- 2. 一句話 → 分配方案 ---------- */

const PRE = { post: ["copy"], blast: ["copy"] };       // 這一站之前一定要先有的站
const PLATFORMS = [["FB", /FB|臉書|社團/i], ["IG", /IG|instagram/i], ["Threads", /threads|脆/i], ["LINE", /LINE|賴/i]];

/* 收不回來的事：哪個模組在做、停下來的時候寫什麼、是 ASKS 裡的哪一種。沒有說過「以後都同意」的，做之前都會先問 */
const HANDS = {
  order: ["pool", "向廠商下單、付款", "buy"], pay: ["pool", "向廠商下單、付款", "buy"], deal: ["vendor", "付款或訂貨", "buy"],
  cost: ["recon", "付款", "cost"], back: ["recon", "退款", "back"],
  every: ["blast", "群發給客人", "every"], raw: [null, "把廠商原檔傳出去", "raw"], erase: ["archive", "刪除檔案", "erase"],
};
/**
 * 讀懂一句話，拿出分配要用的東西：
 *   deeds 叫你去做、又收不回來的事 { kind, text: 哪一段 }｜no 有沒有叫你不要做什麼｜text 拿掉「不要做的」之後剩下的話
 */
const ONE_CUST = `(?:那個|這個|那位)?(?:客人|顧客|買家|會員|${PERSON.source}|他|她)(?!們|群)`;
const SAY_TO = new RegExp(`((?:(?:跟|和|向|對|回覆?|給)\\s*${ONE_CUST}\\s*(?:說|講|[:：])|(?:告訴|轉告|回覆|通知|私訊|提醒|line|賴)\\s*${ONE_CUST}\\s*(?:說|講|[:：])?))\\s*([^，,。；;！!？?\\n]+)`, "gi");
const TOLD_THAT = /先|不要|不用|等|明天|後天|今天|今晚|明晚|下午|早上|晚上|中午|下?週|下?周|禮拜|星期|月底|已經|了$|會|可以|不能|不行|沒有?|還沒|賣完|缺貨|到了|\d|[一二兩三四五六七八九十]+(?:點|天|件|塊|元)|不好意思|抱歉|謝謝/;
/** 要講給一個客人聽的話拿掉（那不是要做的事），留下「跟客人說」。told＝有這種話 */
function untold(text) {
  let told = false;
  const rest = String(text || "").replace(SAY_TO, (m, head, content) => { if (!TOLD_THAT.test(content)) return m; told = true; return head; });
  return { text: rest, told };
}
function hear(text) {
  const said = untold(text), raw = said.text, heard = readSay(raw), no = heard.filter((x) => x.mood === "not");
  const cut = no.length || heard.some((x) => x.hush);
  return { raw, told: said.told, heard, no, text: cut ? heard.filter((x) => x.mood !== "not").map((x) => x.text.replace(x.hush, "")).join("，") : raw,
    deeds: heard.filter((x) => x.mood === "do").flatMap((x) => [...x.risk].map((kind) => ({ kind, text: x.text, words: x.words }))) };
}

/** 湊單、拼單只是拿來查、拿來講（「湊單滿了沒」「把湊單進度發到社團」），不是要叫貨 */
function justLooks({ heard, deeds }) {
  const on = heard.filter((x) => keyModules(x.text).includes("pool"));
  return !!on.length && !deeds.some((d) => ["order", "pay"].includes(d.kind)) && on.every((x) => ["desk", "ask"].includes(x.mood) || (x.mood === "do" && x.words.some((w) => !w.in && ["send", "post", "tell"].includes(w.r))));
}

function stepText(mod, say) {
  const is = (...k) => say.deeds.some((d) => k.includes(d.kind));
  if (mod.id === "post") {
    const ps = PLATFORMS.filter(([, re]) => re.test(say.text)).map(([n]) => n);
    return ps.length ? `發到 ${ps.join("、")}` : "發到平台";
  }
  if (mod.id === "archive" && is("erase")) return "整理後刪掉不要的檔案";
  if (mod.id === "pool" && justLooks(say)) return "整理湊單進度";
  if (mod.id === "pool" && is("pay") && !is("order") && !keyModules(say.text).includes("pool")) return "準備付款";
  if (mod.id === "recon" && is("back", "cost")) return (/對帳|核對|後五碼|收款|入帳/.test(say.text) ? "核對匯款，" : "") + (is("back") ? "準備退款" : "準備付款");
  return mod.does;
}

/* 一站可能同時有好幾種事要問（把原檔發到社團＝發文＋外傳原檔）：一種一筆放在 gate.parts，
   畫面用的 text、hard 從裡面算出來；有收不回來的就只寫收不回來的那幾件 */
function asGate(rows) {
  if (!rows.length) return undefined;
  const parts = rows.map(({ kind, text, hard }) => ({ kind, text, hard: !!hard }));
  const hard = rows.filter((p) => p.hard), show = hard.length ? hard : rows, by = hard.length ? "" : show.find((p) => p.by)?.by;
  return { text: [...new Set(show.map((p) => p.text))].join("、"), hard: hard.length > 0, parts, ...(by ? { skill: by } : {}) };
}
/** 這個功能自己平常做的事，算哪一種 */
const mineOf = (mod) => (mod.gate ? { ...mod.gate } : { kind: mod.id, text: mod.does, hard: false });
const OLD_GATES = { "付款／退款": ["cost", "back"], "付款或訂貨": ["buy"] };
/** 這一站的關卡在問哪幾種事（代號）。以前存的沒有記，就從字認 */
export function kindsOf(step) {
  const g = step?.gate;
  if (!g) return [];
  if (g.parts?.length) return g.parts.map((p) => p.kind);
  if (OLD_GATES[g.text]) return OLD_GATES[g.text];
  const known = ASKS.filter((a) => g.text?.includes(a.text)).map((a) => a.id);
  return known.length ? known : [BY_ID.get(step.module) ? mineOf(BY_ID.get(step.module)).kind : step.module];
}

/** 這一站平常要不要先問老闆（收不回來的事另外看，見 stepsFor） */
function gateFor(mod, text) {
  return mod.gate && !(mod.id === "pool" && justLooks(hear(text))) ? { ...mod.gate } : null;
}

const RECON_WORDS = /對帳|核對|後五碼|收款|入帳|退款|付款了沒/;
const LISTING = /(?:^|[^下])上架/;                        // 上架＝客人看得到了，跟發出去一樣
/** 會對外的站（對外發送，或預設要先問才送出去的） */
const outward = (s) => { const m = BY_ID.get(s.module); return !!m && !!(m.out || m.gate); };

/**
 * 派給哪些模組：先看關鍵字，再看整句話的意思。
 *   叫你不要做的那幾段不派；只是提到「全部客人」「付給廠商的收據」，不會派去群發、找廠商
 *   收不回來的事，交給真的在做它的模組：訂貨、付錢給廠商 → 拼單；付其他的錢、退款 → 對帳；通知每一個客人 → 群發
 */
function route({ text, heard, deeds, told }, why) {
  const low = text.toLowerCase(), found = jobModules(text);
  let mods = [...found];
  const is = (...k) => deeds.some((d) => k.includes(d.kind));
  const only = (id, words) => !BY_ID.get(id).keywords.some((k) => !words.includes(k) && low.includes(k.toLowerCase()));      // 只因為這幾個字才派到的
  const drop = (id) => { mods = mods.filter((x) => x !== id); };
  const put = (id, after) => { if (!mods.includes(id)) { const i = mods.indexOf(after); mods.splice(i >= 0 ? i + 1 : mods.length, 0, id); } };
  const says = (note, f) => { const was = mods.join(); f(); if (mods.join() !== was) why.push(note); };
  if (!is("every")) drop("blast");
  if (!is("order", "pay") && only("pool", ["追加", "跟廠商訂"])) drop("pool");
  if (!is("erase") && mods.length > 1 && only("archive", ["刪除", "刪掉"])) drop("archive");
  // 「把付給廠商的收據歸檔」：廠商只是在形容那張收據
  const paidTo = (x) => x.words.every((w) => w.r !== "vendor" || w.in) && x.words.some((w) => w.in && ["pay", "back", "get"].includes(w.r));
  if (mods.length > 1 && heard.filter((x) => keyModules(x.text).includes("vendor")).every(paidTo)) drop("vendor");
  if (is("order", "pay")) says("要向廠商下單或付款 → 交給「拼單」", () => {
    put("pool", "vendor");
    // 另外還要去找廠商、問廠商的，才留著「找廠商」；「匯款給廠商」是付錢出去，不是核對客人的匯款
    if (!heard.some((x) => ["do", "desk", "ask"].includes(x.mood) && keyModules(x.text).includes("vendor") && !x.risk.has("order") && !x.risk.has("pay"))) drop("vendor");
    if (!is("cost", "back") && !RECON_WORDS.test(text)) drop("recon");
  });
  if (is("deal")) put("vendor");
  if (is("cost", "back")) says(`要${is("back") ? "退錢給客人" : "付錢出去"} → 交給「對帳」`, () => put("recon"));
  if (is("every")) says("要發給所有客人 → 交給「群發」", () => {
    put("blast", "cs");
    if (only("cs", ["私訊"])) drop("cs");                  // 只是因為「私訊」才派給客服的：這是一次發給所有人，交給群發就好
  });
  if (is("erase")) put("archive");
  const raw = deeds.find((d) => d.kind === "raw");
  if (raw && !mods.some((id) => outward({ module: id }) || ["cs", "catalog"].includes(id))) put(raw.words.some((w) => w.r === "cust") ? "cs" : /商品頁|賣場|官網|商城|蝦皮|網站/.test(raw.text) ? "catalog" : "post");
  if (told && !mods.includes("cs") && !mods.includes("blast")) says("要跟客人講一聲 → 交給「客服」", () => mods.unshift("cs"));
  if (is("deal", "cost")) why.push("這件事會付錢或訂貨，先跟你確認");
  return mods;
}

/** 內容一定照「文案 → 圖 → 發出去」的順序 */
const RANK = { copy: 1, poster: 2, post: 3, blast: 3 };
function inOrder(mods) {
  const content = mods.filter((id) => RANK[id]).sort((a, b) => RANK[a] - RANK[b]);
  let ci = 0;
  return mods.map((id) => (RANK[id] ? content[ci++] : id));
}

/** 收不回來的這件事，關卡要放在哪幾站：真的在做它的那一站；被改派走了，就是那一段話點名的站和最後一站 */
function stopsAt({ kind, text }, steps) {
  const own = steps.filter((s) => s.module === HANDS[kind][0]), last = steps[steps.length - 1];
  if (own.length) return own;
  const words = new Set(jobModules(text)), named = steps.filter((s) => words.has(s.module));
  if (kind !== "raw") return [...new Set([...named, last])];
  // 廠商的原檔：放在把它送出去的那一站；分不出是哪一站，就每個對外發送的站都問
  const outs = steps.filter((s) => BY_ID.get(s.module).out || s.module === "catalog"), sure = outs.filter((s) => words.has(s.module));
  if (outs.length) return sure.length ? sure : outs;
  return [named.filter(outward).pop() || last];
}

/**
 * 照模組順序排出每一站，連「做之前要不要先問」一起（還沒套技能）。
 * 分配方案、改派、設定頁都用這一個，要問的事才不會漏。net＝false：只看模組平常要不要問，不看句子裡有沒有收不回來的事（設定頁用）
 */
export function stepsFor(mods, text, { net = true } = {}) {
  const mind = remindOf(text);
  if (mind && mods.length === 1 && mods[0] === "archive") return [{ id: "s1", module: "archive", text: `提醒你：${mind}`, minutes: 1, state: "todo" }];
  const say = hear(net ? text : "");
  const steps = mods.map((id, i) => {
    const mod = BY_ID.get(id);
    const s = { id: "s" + (i + 1), module: id, text: stepText(mod, say), minutes: mod.minutes, state: "todo" };
    const g = gateFor(mod, say.raw);
    if (g) s.gate = asGate([g]);
    return s;
  });
  for (const d of steps.length ? say.deeds : []) for (const s of stopsAt(d, steps)) {
    const [, text, kind] = HANDS[d.kind], had = s.gate?.parts || [];
    if (!had.some((p) => p.kind === kind)) s.gate = asGate([...had, { kind, text, hard: true }]);      // 同一站有兩件收不回來的事：兩件都寫出來
  }
  return steps;
}

export const AUTO_NOTE = "照你的技能，不用問你", ONCE_NOTE = "你說這件不用問";
const SKIPS = "你說過：";                                    // 「你說過：不發 FB」：不用停下來問，做的時候跳過就好
/** 備註是照規矩自動寫的（規矩變了就跟著改），不是你自己交代的 */
export const ruleNote = (n) => n === AUTO_NOTE || n === ONCE_NOTE || String(n || "").startsWith(SKIPS);
/**
 * 交代的時候就說了「這一件」要不要先問：{ ask: true } 先給我看過再發、這筆等我確認再退
 *   ｜{ free: "all" } 不用問我、我看過了、這筆直接付就好 ｜{ free: "soft" } 直接發（收不回來的還是照平常）｜null 沒說
 * 「顏色你決定」「尺寸都可以」是在講東西，不是在講要不要問。
 */
export function onceOf(text) {
  const parts = askParts(String(text || "").split(/([，,。；;\n])/).filter((x) => !askedRule(x)).join("").replace(QUOTED, "").replace(/老闆/g, "〇〇")), bare = (p) => !plainWords(p.near || "");
  if (parts.some((p) => p.effect === "ask" && !p.odd && /我|本人/.test(p.tone))) return { ask: true };
  const free = parts.filter((p) => p.effect === "auto").map((p) => (/我|本人|問/.test(p.tone) ? "all" : /直接/.test(p.tone) ? (/這[筆次篇張件個則批]/.test(p.near || "") || /就(?:好|行|可以)/.test((p.did || "") + (p.post || "")) ? "all" : "soft") : bare(p) && /自動|決定|處理|看著辦|交給/.test(p.tone) ? "soft" : ""));
  return free.includes("all") ? { free: "all" } : free.includes("soft") ? { free: "soft" } : null;
}
const inTime = (a, b) => (a.at || 0) - (b.at || 0) || (a.seq || 0) - (b.seq || 0);
/** 這條規則的例外。以前存的「只有…這類不能反悔的才問」沒有另外記，從原本那句話認 */
function exOf(k) {
  const raw = k.raw || "", head = raw.split(EXCEPT)[0] || raw, said = !k.hand && k.effect === "auto" && billOf(k).ask.length > 0;
  const base = k.except || (!k.hand && NO_UNDO.test(raw.slice(head.length)) ? { scope: [], topics: [], hard: true } : null);
  return base || said ? { scope: [], topics: [], ...base, said } : null;
}
/** 收不回來的事全部都還是要問（「只有這類不能反悔的才問」）：這種不算開著自動執行 */
const keepsHard = (k) => { const no = exOf(k); return !!no && (!!no.hard || HARD_KINDS.every((id) => billOf(k).ask.some((x) => x.kinds.has(id) && !x.limit && !x.words.length))); };
const HARD_KINDS = ASKS.filter((a) => a.hard).map((a) => a.id);
/**
 * 「直接做」的規則放得行哪幾種事：
 *   all 全部（連收不回來的）｜soft 收得回來的都可以｜kinds 只有點名的這幾種
 * 收不回來的事要講明白才放行：全部同意、自動執行，或直接說是哪一件（以後跟廠商下單都直接下）。
 * 另外記著：deeds 點名了哪幾種收不回來的事（「先問我」也用）｜near 其中只在它點名的功能那件事裡才算的（到貨就通知客人：不是每一次群發）
 *           only 只點名了那幾種，沒有另外說哪個功能（以後退款都先問我：不是每次對帳都問）｜sends 講的是「直接發出去」｜cond 只管哪一種情況（退貨）
 */
const FILL = /客人們?|顧客|買家|如果|要是|只要|凡是|每次|以後|下次|全部|所有|每個?|什麼|任何|事情?|工作|任務|東西|交代|交待|吩咐|一般|平常|普通|想要?|要|有|的話|的時候|時候|時|的|跟|把|對|在|是|我們?|你|妳|都|就|做好|弄好|寫好|排好|算好|建好|好了?|完了?|[\s，,、]/g;
const DEED_WORDS = /(?:(?:跟|向|和|找|給)?(?:廠商|供應商|工廠)(?:那邊)?)?(?:付款|付錢|付清|匯款|匯錢|轉帳|下單|叫貨|訂貨|進貨|補貨|結帳)(?:給(?:廠商|供應商|工廠))?|退款|退費|退錢|群發|刪(?:除|掉)?(?:檔案?)?|(?:廠商)?(?:原始?檔案?|原圖)/g;
const reaches = new WeakMap();
function reachOf(k) {
  if (reaches.has(k)) return reaches.get(k);
  const raw = k.raw || "", head = raw.split(EXCEPT)[0] || raw;
  // 「直接做」照一段一段讀的算；「先問我」兩種讀法有一種這樣說就算，寧可多問
  const bill = billOf(k)[k.effect] || [], told = new Set(bill.flatMap((x) => [...x.kinds].filter((id) => ASK_BY_ID.get(id)?.hard)));
  const kinds = new Set(k.scope || []), deeds = k.hand || k.kinds ? new Set() : k.effect === "ask" ? new Set([...deedsOf(raw, true), ...told]) : bill.length ? told : deedsOf(head);
  // 在編輯畫面自己挑的功能：那個功能會問的每一種都算；用說的，就看那句話講的是哪一件
  if (k.hand) for (const id of k.scope || []) { const m = BY_ID.get(id); if (m) kinds.add(mineOf(m).kind); for (const a of ASKS) if (a.home.includes(id)) kinds.add(a.id); }
  for (const x of deeds) kinds.add(x);
  const named = kinds.size > 0, about = topicsIn(k.when).length > 0 || !!k.who;
  const all = !named && (k.hand ? k.effect !== "auto" : about && !onlySends(head) && !SMALL.test(head));
  const plain = new Set(bill.filter((x) => !x.scope.length).flatMap((x) => [...x.kinds]));
  const near = new Set([...deeds].filter((x) => { const { home } = ASK_BY_ID.get(x); return !plain.has(x) && k.scope?.length && home.length && !home.some((h) => k.scope.includes(h)); }));
  const only = (k.effect === "ask" && bill.length ? told.size : deeds.size) > 0 && !(k.scope || []).some((id) => keyModules(raw.replace(DEED_WORDS, "")).includes(id));
  const strip = (t) => veil(t).replace(FREE_ALL, "").replace(new RegExp(PART, "g"), "").replace(FILL, "");
  const cond = named || about || k.hand || k.kinds || SMALL.test(head) ? "" : [k.when === "每次" ? "" : strip(k.when).replace(ALL_WORDS, ""), strip((k.then || "").split(EXCEPT)[0]).replace(ALL_WORDS, "").replace(/[發貼寄傳回送報出丟上下。.!！；;～~]|通知|po/gi, "")].find((x) => x.length >= 2) || "";
  const got = { all, soft: !named && !all, kinds, deeds, only, near, sends: !k.hand && onlySends(head), cond };
  reaches.set(k, got);
  return got;
}
const allows = (k, row) => {
  if (k.kinds) return k.kinds === "all" || k.kinds.includes(row.kind);
  const r = reachOf(k);
  return r.all || r.kinds.has(row.kind) || (r.soft && !row.hard);
};
// 講得越細的越後面套（蓋過講得粗的）：有講是哪一種事（新品…）＞有點名模組＞全部；一樣細的，後說的蓋過先說的（同一刻說的看 seq）
// 有條件的（超過三千、熟客的）也算講得細
const fineOf = (k) => (topicsIn(k.when).length || k.who || (!k.kinds && picky(k)) ? 2 : 0) + (k.scope?.length || (k.effect === "ask" && k.who) || (!k.kinds && ["ask", "auto"].includes(k.effect) && reachOf(k).deeds.size) ? 1 : 0);
/**
 * 照套用的順序排好。「全部直接做，只有新品才問」拆成兩段：直接做那段照原本的粗細；
 * 例外那段（ex）講的是新品、或某個模組，比較細，照它自己的粗細排——所以先說、或說得比較粗的「直接做」蓋不掉它。
 */
function inTurn(skills) {
  // 「以後都同意」「自動執行」「設定頁的開關」（kinds）：從那一刻起重新算，先套；在它之前說的「先問我、直接做」對這幾種事都不算了，之後說的照樣算
  // 「以後不要群發」最後才套：之後打開「自動執行」是叫你不用問，不是叫你去做他說過不要做的
  const fresh = skills.filter((k) => k.kinds && !k.never).sort(inTime).flatMap((k) => { const ex = k.effect === "auto" && exOf(k); return [{ k }, ...(ex ? [{ k, ex }] : [])]; });
  const turns = [];
  for (const k of skills) {
    if (k.kinds) continue;
    turns.push({ k, fine: fineOf(k) });
    const no = k.effect === "auto" ? exOf(k) : null;
    if (!no) continue;
    const { scope = [], topics = [], kinds = [], hard = false, said = false } = no;
    if (scope.length || kinds.length || hard || said) turns.push({ k, fine: Math.max(fineOf(k), 1), ex: { scope, topics: [], kinds, hard, said } });
    if (topics.length) turns.push({ k, fine: 2 + (k.scope?.length ? 1 : 0), ex: { scope: [], topics } });
  }
  return [...fresh, ...turns.sort((a, b) => a.fine - b.fine || inTime(a.k, b.k)), ...skills.filter((k) => k.never).map((k) => ({ k }))];
}

/**
 * 把技能套到每一站上（會直接改 steps）。分配方案、改派、固定排程開新的一件、設定頁，全部走這一個。
 * 回傳 { applied: 用到的技能 id, why: 給老闆看的說明, by: { 站 id: 決定這一站「問不問」的技能 id } }
 * 本來要問、現在不用問的站會記在 step.freed（{ text 什麼事, hard, by 哪一條技能 }），做完會寫進「自動做了什麼」。
 */
export function applySkills(steps, skills, text, { now = Date.now() } = {}) {
  const raw = String(text || "");
  const low = raw.toLowerCase();
  const applied = [], why = [], by = {}, skips = new Map();
  const modOf = (s) => BY_ID.get(s.module);
  // 每一站要問的事一種一筆：ask 現在問不問｜was 本來就要問的｜by 哪一條規則改的｜since 哪一條「以後都…」重新算的
  const books = new Map(steps.map((s) => {
    const rows = kindsOf(s).map((kind, i) => ({ ...(s.gate.parts?.[i] || { kind, text: s.gate.text, hard: s.gate.hard }), ask: true, was: true }));
    let own = rows.find((r) => r.kind === mineOf(modOf(s)).kind);
    if (!own) rows.push(own = { kind: s.module, text: modOf(s).does, hard: false, ask: false, was: false });
    return [s.id, { rows, own }];
  }));
  const stale = (k, row) => !!row.since && row.since !== k && inTime(row.since, k) > 0;
  const covers = (k, row) => k.kinds === "all" || k.kinds.includes(row.kind);
  // 收不回來的事：後說的、點名講到它的那一條，把之前說過的都蓋掉（講得細的也一樣）
  const reset = (k, row) => { if ((row.hard || (!k.hand && /全部|全都|通通|統統|所有|不管|無論|不論/.test(k.raw || "") && !/全部(?:的)?(?:客人|會員)|所有(?:的)?(?:客人|會員)/.test(k.raw))) && !k.kinds && (!row.since || inTime(row.since, k) < 0) && (reachOf(k).deeds.has(row.kind) || (!row.hard && k.scope?.includes(row.kind)) || fineOf(k) === 0) && !picky(k)) row.since = k; };
  const hush = (s) => { if (s.note === AUTO_NOTE) delete s.note; };
  for (const { k, ex } of inTurn((skills || []).filter((x) => x.on !== false))) {
    const scoped = !k.kinds && !!k.scope?.length;
    // 沒點名模組的：做法／備註只套在給客人看的站；「某個時段不做」只管對外發送的站；其他的每一站都算
    const hit = (s) => (scoped ? k.scope.includes(s.module) : k.tell ? false : k.effect === "prefer" || k.effect === "note" ? facing(modOf(s)) : k.effect === "time" && k.avoid ? !!modOf(s).out : true);
    // 點名的是哪一種收不回來的事（跟廠商下單、退款）：那件事在哪一站做，就管到哪一站
    const { deeds, near, sends, only } = (k.effect === "ask" || k.effect === "auto") && !k.kinds ? reachOf(k) : { deeds: new Set(), near: new Set() };
    const here = scoped && steps.some((s) => k.scope.includes(s.module));
    const does = (s) => books.get(s.id).rows.some((r) => deeds.has(r.kind) && (here || !near.has(r.kind)));
    if (!steps.some((s) => hit(s) || does(s))) continue;
    // 「不要發 FB」「不要發給小安」，這件沒點名 FB、是群發給所有客人的：不用停下來問，跳過就好
    const pass = !k.never ? [] : k.places?.length ? (placesIn(raw).length ? [] : steps.filter((s) => books.get(s.id).rows.some((r) => r.kind === "post")))
      : k.who && !skillFits(k, raw) && k.kinds.includes("every") ? steps.filter((s) => books.get(s.id).rows.some((r) => r.kind === "every")) : [];
    if (pass.length) {
      const what = k.places?.length ? `不發 ${k.places.join("、")}` : `不發給${k.who}`;
      for (const s of pass) skips.set(s.id, [...(skips.get(s.id) || []), what]);
      if (!applied.includes(k.id)) applied.push(k.id);
      why.push(`「${modOf(pass[0]).name}」${what}`);
      continue;
    }
    if (!skillFits(k, raw)) continue;                      // 「以後新品都…」不管新品以外的事（每一種技能都一樣）
    let used = false;
    const kept = [];
    // 例外：點名的功能、講到的那種事或那個人（退款給小安這種不是對外發送的也算）、同一句話裡說要先問的
    const exempt = (e, s, row) => (e.scope?.includes(s.module) && !(row?.hard && e.kinds?.length)) || ((outward(s) || row?.was) && (!!e.topics?.some((w) => low.includes(w.toLowerCase()))
      || (!!e.said && !!row && billOf(k).ask.some((x) => tellsOf(x, row, s) && meets(x, row, raw) !== 0))));
    /** 直接做：把這條規則放得行的那幾種拿掉 */
    const lift = () => {
      const no = exOf(k), from = steps.findIndex(hit), lanes = new Set((k.scope || []).map((id) => BY_ID.get(id)?.lane));
      for (const [i, s] of steps.entries()) {
        // 「宣傳圖做好就直接發」：圖是從後面的發文那一站出去的，那一站也不用問
        const out = sends && scoped && from >= 0 && i > from && outward(s) && lanes.has(modOf(s).lane);
        if (!k.kinds && !hit(s) && !does(s) && !out) continue;
        const { rows, own } = books.get(s.id);
        let some = false;
        for (const row of rows) {
          if (stale(k, row)) continue;
          if (k.kinds && covers(k, row)) row.since = k;
          if (!(allows(k, row) || (out && row === own && !row.hard)) || (no && (exempt(no, s, row) || (row.hard && (no.hard || no.kinds?.includes(row.kind)))))) continue;
          if (!grants(k, row, s, raw)) { row.doubt = doubtOf(k, row, s, raw); continue; }
          reset(k, row);
          if (!row.ask) continue;
          row.ask = false; row.by = k.id; some = true;
        }
        if (!some) continue;
        by[s.id] = k.id; used = true;
        if (!rows.some((r) => r.ask)) s.note = AUTO_NOTE;
      }
    };
    if (k.effect === "ask" && k.kinds) {
      // 設定頁按「先問我」：這幾種事從現在起先問，之前說過的「直接做」不算
      for (const s of steps) for (const row of books.get(s.id).rows) {
        if (!covers(k, row) || (!k.never && stale(k, row)) || (k.sends && row.kind === "cs" && answers(raw, k.who))) continue;
        if (!k.never) row.since = k;
        // 「以後全部都要先問我」：對外發出去的站，平常不問的（寄件）也要問
        if (!row.was && !k.never && !(k.kinds === "all" && outward(s) && row === books.get(s.id).own)) continue;
        row.ask = true; row.by = k.id; by[s.id] = k.id; used = true; hush(s);
      }
    } else if (k.effect === "ask" && only) {
      // 只點名某一種收不回來的事（以後付錢都要先問我）：只管那一種，不會連發文、寄件都停下來
      for (const s of steps) for (const row of books.get(s.id).rows) {
        if (!deeds.has(row.kind) || !row.was || stale(k, row) || spares(k, row, raw)) continue;
        reset(k, row);
        if (row.ask) continue;
        row.ask = true; row.by = k.id; by[s.id] = k.id; used = true; hush(s);
      }
    } else if (k.effect === "ask") {
      // 停在對外發出去的那一站之前（做好的東西給你看過才出去），不是每一站都停下來問
      const from = steps.findIndex(hit);
      const lanes = new Set((k.scope || []).map((id) => BY_ID.get(id)?.lane));
      const named = (s) => scoped && k.scope.includes(s.module);
      // 點名了模組的（例：宣傳圖）：只攔同一類的對外站（發文、群發），不會去攔不相干的報價、寄件。
      // 點名的是客服：回覆本身就是送到客人那邊，所以它自己也要停
      // 只是在準備的站（做圖、寫文案、整理報表）沒有東西送出去，做好放著給你看，不會停下來問
      const people = !scoped && billOf(k).ask.some((x) => !x.kinds.size && !x.scope.length && BUYER.test(x.words.join("、")));      // 「新的客人都先問我」：回訊息也是在跟客人說話
      const reach = (s) => (outward(s) && (!scoped || named(s) || lanes.has(modOf(s).lane))) || (people && s.module === "cs") || (named(s) && (s.module === "cs" || (s.module === "catalog" && LISTING.test(raw))));
      const targets = askStop(k) === "out" ? steps.slice(from).filter(reach) : steps.filter(hit);
      for (const s of steps) {
        const { rows, own } = books.get(s.id), aim = targets.includes(s);
        if (!aim && !hit(s) && !does(s)) continue;
        const known = rows.some((r) => r.hard && r.ask);
        let moved = false;
        // 之前放行過的（自動執行、以後都同意），這條後說的把它要回來：退款、刪檔這種不是對外發送的也算
        for (const r of rows) if (r.was && !stale(k, r) && (aim || hit(s) || deeds.has(r.kind)) && !spares(k, r, raw)) { reset(k, r); if (!r.ask) { r.ask = true; r.by = k.id; moved = true; } }
        if (aim && !stale(k, own) && !spares(k, own, raw)) { own.ask = true; if (!own.hard) own.by = k.id; moved = true; }
        if (!moved) continue;
        hush(s);
        if (known) continue;                               // 本來就有收不回來的事要問，不用再多說一條
        by[s.id] = k.id; used = true;
      }
    } else if (k.effect === "auto" && ex) {
      // 例外（「只有發文、報價才問」「只有新品才問」「只有付款才問」）：這一站照樣先問。前面的技能已經改成不用問的、本來沒有要問的，都幫你加回來
      for (const s of steps) {
        if (!hit(s)) continue;
        const { rows, own } = books.get(s.id);
        let back = false;
        for (const row of rows) if (row.was && row.hard && !row.ask && !stale(k, row) && (ex.hard || ex.kinds?.includes(row.kind) || exempt(ex, s, row))) { row.ask = true; row.by = k.id; back = true; }
        if (back) { hush(s); by[s.id] = k.id; kept.push(s); continue; }
        if (rows.some((r) => r.hard && r.ask) || !exempt(ex, s, own) || stale(k, own)) continue;
        if (!own.ask) { own.ask = true; own.by = k.id; }
        hush(s);
        by[s.id] = own.by || k.id; kept.push(s);
      }
    } else if (k.effect === "auto") lift();
    else {
      if (k.free) lift();                                  // 「每天晚上八點自動群發」：時間照樣算，也不用問
      for (const s of steps) {
        if (!hit(s)) continue;
        if (k.effect === "time" && k.avoid) { s.avoid = [...(s.avoid || []), [k.avoid.from, k.avoid.to, ...(k.avoid.days ? [k.avoid.days] : [])]]; used = true; }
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
  // 交代的時候就說了這一件要不要問：只算這一件，比平常的規矩優先（開著自動執行，說了「先給我看」照樣停）
  const once = onceOf(raw);
  if (once) for (const s of steps) {
    const { rows, own } = books.get(s.id);
    if (once.ask) { for (const r of rows) if (r.was || (r === own && outward(s))) { r.ask = true; r.by = "once"; } if (rows.some((r) => r.ask)) hush(s); }
    else { for (const r of rows) if (r.ask && (once.free === "all" || !r.hard)) { r.ask = false; r.by = "once"; } if (rows.some((r) => r.was) && !rows.some((r) => r.ask) && rows.some((r) => r.by === "once")) s.note = ONCE_NOTE; }
  }
  // 帳算完了，寫回每一站：還有要問的就留一個關卡；本來要問、現在都不用問的，記下是哪一條技能放行的
  for (const s of steps) {
    const { rows } = books.get(s.id), left = rows.filter((r) => r.ask), gate = asGate(left), gone = rows.filter((r) => r.was && !r.ask), doubt = left.find((r) => r.doubt)?.doubt;
    if (gate) s.gate = { ...gate, ...(doubt ? { doubt } : {}), ...(once?.ask ? { once: true } : {}) }; else delete s.gate;
    if (gone.length && !gate) s.freed = { text: [...new Set(gone.map((r) => r.text))].join("、"), hard: gone.some((r) => r.hard), by: gone.at(-1).by }; else delete s.freed;
  }
  for (const s of steps) if (skips.has(s.id)) s.note = `${SKIPS}${skips.get(s.id).join("、")}${s.note && !ruleNote(s.note) ? `。${s.note}` : ""}`;
  return { applied, why, by };
}

const MAX_TITLE = 30;                                      // 手機上兩行剛好
const cleanTitle = (text) => {
  const t = String(text || "").replace(/^(請|麻煩|幫我|幫忙|可以|能不能|你)+/g, "").replace(/(一下|好嗎|謝謝|感謝|拜託)[。.!！\s]*$/g, "").replace(/[。.!！\s]+$/g, "").trim();
  return t.length > MAX_TITLE ? t.slice(0, MAX_TITLE - 1) + "…" : t;
};

/**
 * 調度員：把一句話變成分配方案。
 * planTask("把這週新品發到 FB 和 IG", { skills, modulesOn, now })
 *   → { title, kind, modules, steps, priority, due, recur?, startAt?, applied, why, minutes }
 */
export function planTask(text, { skills = [], modulesOn = {}, now = Date.now(), window = [9, 22] } = {}) {
  const raw = String(text || "").trim();
  const why = [], moved = [], say = hear(raw);
  // 整句都在說先不要做什麼（「先不要跟廠商下單」「廠商說缺貨，先別訂」）：沒有事情要派
  const held = say.no.length > 0 && !say.heard.some((x) => x.mood === "do" || (["desk", "ask"].includes(x.mood) && jobModules(x.text).length));
  const mind = remindOf(raw);
  let mods = held || mind ? [] : route(say, moved);
  const said = mods.map((id) => BY_ID.get(id).name);
  let jot = "";                                            // 沒有模組要動手：「歸檔」只是把話記下來，那一站要老實寫
  if (mind) {
    jot = `提醒你：${mind}`;
    why.push("這是你自己要做的事：時間到了提醒你，不會派 bot 去做");
  } else if (held) {
    jot = `記下來：${cleanTitle(raw)}`;
    why.push("你是說先不要做：已經記下來，沒有送出去任何東西", "現在沒有這種事在跑；有的話會直接停下來");
  } else if (!mods.length && jobModules(say.text).length) {
    jot = "找出之前的紀錄";
    why.push("你在查之前的事，沒有東西會發出去 → 交給「歸檔」找紀錄");
  } else if (!mods.length) {
    jot = "先記下來";
    why.push("沒看到我認得的關鍵字，先記下來；你可以在下面改派給別的功能");
  }
  if (jot) mods = ["archive"];
  else {
    why.push(`看到跟「${said.join("」「")}」有關 → 派給${said.length > 1 ? "這幾個功能" : "這個功能"}`);
    why.push(...moved);
    if (say.no.length) why.push(`記著你說的：${say.no.map((x) => x.text).join("、")}`);
  }
  // 補上一定要先做的站；有提到圖就先做圖。你說不用寫、不用做的不補
  const spared = say.no.map((x) => x.text).join(), noPic = /(?:做|附|放|配|加|用|要)[^，,]{0,3}?(?:圖|海報)/.test(spared);
  if (mods.includes("post") && /圖|海報|圖卡/.test(raw) && !noPic && !mods.includes("poster")) mods.splice(mods.indexOf("post"), 0, "poster");
  for (const id of [...mods]) {
    for (const need of PRE[id] || []) {
      if (!mods.includes(need) && !jobModules(spared).includes(need)) { mods.splice(mods.indexOf(id), 0, need); why.push(`${BY_ID.get(id).name}之前要先有${BY_ID.get(need).name}，幫你補上`); }
    }
  }
  mods = inOrder(mods);

  const priority = triage(raw, { now });
  const recur = held ? null : parseRecur(say.text, now), once = held || recur ? "" : oddCycle(say.text);
  // 什麼時候開始：講了幾點（明天下午三點）｜多久以後（半小時後、晚一點）｜只講哪一天、早上下午（明天、後天早上）
  // 期限（九點前要好、最晚週五）、要跟客人講的內容、在描述別的事的半句（週五結單，…）都不是開始時間，先拿掉再讀
  let startAt = null, whole = false, exact = false;        // whole＝整件事到那時才開始
  if (!recur && !held) {
    const src = startSource(say.text);
    const after = parseAfter(src);
    const at = parseClock(src, now);
    if (at && !at.vague) {
      startAt = clockAt(parseDay(src, now) ?? now, at); exact = true;
      if (startAt + MIN <= now) startAt += DAY;            // 只看到分鐘：20:10:30 說的「20:10」還是今天
    } else if (after != null) { startAt = now + after; whole = true; }
    else startAt = dayStart(src, now, window);
  }

  const steps = stepsFor(mods, raw);
  if (jot) steps[0].text = jot;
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
    if (modulesOn[s.module] === false) why.push(`「${BY_ID.get(s.module).name}」現在關著，這一站會卡住；先打開或改派`);
  }
  why.push(priority.reason);
  if (recur) why.push(`這是固定會做的事（${recur.text}），放進排程`);
  if (once) why.push(`「${once}」我還不會自動重複，這次先做一次。要固定的話，說每天、每週幾、隔週幾或每月幾號`);

  // 指定了開始時間的：期限就是「那個時間做完」，不是那個時間以前（只講哪一天的，那天做完就好）
  const minutes = steps.reduce((n, s) => n + s.minutes, 0);
  const due = !startAt ? priority.due : exact ? startAt + HOUR : whole ? startAt + Math.max(HOUR, minutes * 2 * MIN) : Math.max(startAt + HOUR, Math.min(priority.due, atTime(startAt, 22)));
  return { title: cleanTitle(raw), raw, kind: recur || startAt ? "scheduled" : "given", modules: mods, steps, priority: { ...priority, due }, due, recur: recur || undefined, once: once || undefined,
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
  for (let i = 0; i < 16; i++) {
    let next = at;
    for (const [from, to, days] of step.avoid || []) {
      const day0 = atTime(next, 0), min = (next - day0) / MIN;
      if (min >= from && min < to && (!days || days.includes(new Date(next).getDay()))) next = day0 + to * MIN;
    }
    if (out) next = intoWindow(next, window);
    if (next === at) break;
    at = next;
  }
  return at;
}

/** 這一站做完的時候要記下的結果。到貨：貨隨時可以點，但通知客人是對外的，不在可以發送的時段就等早上再通知 */
export function doneText(mod, at, window = [9, 22], step) {
  const what = step?.text || "";
  if (isJot(step)) return what.startsWith("先") ? "只是先記下來，還沒有人去做" : "記下來了";
  if (what === "找出之前的紀錄") return "紀錄找出來了";
  if (what.startsWith("提醒你：")) return "提醒過你了";
  if (/準備(?:付款|退款)$/.test(what)) return `${what.endsWith("退款") ? "退款" : "付款"}單準備好了`;
  if (mod?.id === "arrive" && intoWindow(at, window) > at) return `到貨點完；客人等 ${String(window[0]).padStart(2, "0")}:00 再通知`;
  return mod?.done || "完成";
}

const LV = { P1: 1, P2: 2, P3: 3, P4: 4 };
/** 這一站只是把話記下來（叫你先不要做的、聽不懂的），沒有真的去做事 */
export const isJot = (step) => /^先?記下來/.test(step?.text || "");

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
  for (const t of list) for (const s of t.steps) if (s.state === "run" && s.end) for (const m of [s.module, s.fix?.who]) if (m) free[m] = Math.max(free[m] || 0, s.end);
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
        if (s.state === "run" && s.end) {
          const end = s.end + (s.fix ? (s.minutes || mod?.minutes || 10) * MIN : 0);      // 正在排除問題的：解決之後還要做它本來的事
          slots.push({ taskId: t.id, stepId: s.id, module: s.module, start: s.start, end }); done = Math.max(done, end); continue;
        }
        const start = earliestStart(s, Math.max(cur, free[s.module] || 0, s.notBefore || 0), windows.out);
        const end = start + (s.minutes || mod?.minutes || 10) * MIN;
        const slot = { taskId: t.id, stepId: s.id, module: s.module, start, end };
        if (s.state === "wait" || (s.gate && !s.approved)) slot.needsYou = true;
        slots.push(slot);
        free[s.module] = end; done = Math.max(done, end);
        if (s.state === "stuck" && !s.soon && !blocked) blocked = `卡在「${mod?.name}」：${s.why || "需要你看一下"}`;
        if (modulesOn[s.module] === false && !blocked) blocked = `「${mod?.name}」關著，這件事走不下去`;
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
  q3: { level: "P3", name: "急・不重要", hint: "交給 bot 快做" },
  q4: { level: "P4", name: "不急・不重要", hint: "有空再做" },
};

/* ---------- 樹狀圖的資料 ---------- */

/** 一件事現在整體的狀態（看每一站） */
export function taskState(t) {
  if (["draft", "paused", "cancelled"].includes(t.state)) return t.state;
  const steps = t.steps || [];
  if (steps.length && steps.every((s) => s.state === "done")) return "done";
  if (steps.some((s) => s.state === "stuck" && !s.soon)) return "stuck";      // soon＝來幫忙的 bot 手上的事做完就來，不用找你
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
  const cur = steps.find((s) => s.state === { waiting: "wait", stuck: "stuck", running: "run" }[st]) || turn.find((s) => s.state === "stuck") || turn[0];
  const mod = cur ? BY_ID.get(cur.module) : null;
  if (!cur || !mod) return "";
  if (st === "running" && run.length > 1) return `${run.map((s) => `「${BY_ID.get(s.module)?.name || s.module}」`).join("")}同時在做`;
  if (cur.state === "wait") return `等你同意：${cur.gate?.text || cur.text}`;
  if (cur.state === "stuck") return cur.soon ? `「${mod.name}」遇到問題，等有空的 bot 來一起解決` : `卡在「${mod.name}」：${cur.why || "需要你看一下"}`;
  if (cur.state === "run") return cur.fix ? fixText(cur) : `「${mod.name}」正在${cur.text}`;
  if (ctx.modulesOn && ctx.modulesOn[cur.module] === false) return `「${mod.name}」關著，打開它或改派才會繼續`;
  if (cur.notBefore && cur.notBefore > now) return `「${mod.name}」${rel(cur.notBefore, now)}開始`;
  if (cur.avoid?.length && earliestStart(cur, now) > now) return `你說這個時段不做，「${mod.name}」${rel(earliestStart(cur, now, ctx.window), now)}繼續`;
  if (mod.out && ctx.window) {
    const open = intoWindow(now, ctx.window);
    if (open > now) return `安靜時段不對外發送，「${mod.name}」${rel(open, now)}繼續`;
  }
  return `排隊中，下一站「${mod.name}」`;
}

/** 正在排除問題的那一站，一句話：「找廠商」在幫「到貨」：拿叫貨單跟廠商核對 */
export function fixText(step) {
  const me = BY_ID.get(step.module)?.name, who = BY_ID.get(step.fix.who)?.name;
  return `${step.fix.who === step.module ? `「${me}」正在` : `「${who}」在幫「${me}」`}${step.fix.who === step.module ? "" : "："}${step.fix.how}`;
}

/** 這一站做到幾成（0～1） */
export const pctOf = (s, now) => (s.state === "done" ? 1 : s.state === "run" && s.end > s.start ? Math.min(1, Math.max(0, (now - s.start) / (s.end - s.start))) : 0);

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
    return { id: s.id, module: s.module, mono: mod.mono, name: mod.name, tone: mod.tone, text: s.text + (s.note ? `（${s.note}）` : ""), state: s.soon ? "todo" : s.state, soon: !!s.soon,
      gate: !!s.gate && s.state !== "done", gateText: s.gate?.text, hard: !!s.gate?.hard, freed: !!s.freed, fix: s.fix ? { ...s.fix, text: fixText(s) } : null, fixed: s.fixed || [], pct: pctOf(s, now), when, out: s.out || (s.state === "stuck" ? s.why : "") };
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
  const fixing = views.filter((v) => v.steps.some((s) => s.fix)).length;
  const dispatcher = summary.waiting ? `有 ${summary.waiting} 件事在等你同意${summary.stuck ? `，${summary.stuck} 件卡住了` : ""}`
    : summary.stuck ? `有 ${summary.stuck} 件事卡住了，等你看一下` : fixing ? `${fixing} 件遇到問題，bot 在解決` : busy ? `在線・正在分配 ${busy} 件事` : "在線・目前沒有事情在排隊";
  return {
    branches: [
      { id: "given", label: "交代的任務", short: "交代", hint: "你說的", icon: "chat", tasks: given },
      { id: "scheduled", label: "排程任務", short: "排程", hint: "固定會做的", icon: "clock", tasks: sched },
    ],
    summary, dispatcher,
  };
}

export { MIN, HOUR, DAY };
