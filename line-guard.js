// LINE 客服防護：常見問題固定回覆，Claude 輸出先過紅線再送出。
// 廠商名單跟 mask.js 同一份，不要在這裡另抄一份。
import { mentionsVendor } from "./mask.js";

export const SAFE_FALLBACK = "老闆確認一下馬上回覆你喔！";
export const HANDOFF_REPLY = "這個我請專人來回覆您喔 請稍等一下～";
// 官網尚未上架的品項：Bot 不估價、不報「約」價，只登記品項／數量並請專人報正式價（決策長 2026-12-20 紅線）
export const UNLISTED_QUOTE_REPLY = "收到您詢問的品項與數量！這批商品目前尚未在官網上架，為確保正式報價與相關規則（含日本境內運費、預購／退款規定）完全正確，我們先幫您登記並馬上請專人為您核對正式報價後回覆您～";

// 規則與代購頁寫明的台幣金額。候選商品的一般價／VIP 價由 pricesFromItems 另加。
export const RULE_PRICES = new Set([30, 38, 60, 100, 200, 300, 1000, 3000, 30000]);

export const AI_SCOPE = `【範圍硬規則】
你只處理 ZOARÉ 已核對的範圍：批發規則與起批、會員、運費與付款、日韓代購流程、以及這則訊息附上的候選商品。
批發不接個人代買。日韓代購走代購頁，流程以下面規則為準，不要另編價格或步驟。
範圍外（閒聊、其他品牌或公司、政治、新聞、天氣、法律、醫療、投資、沒出現在候選商品或下面規則裡的價格、客訴、改單、取消、不確定的到貨日）不要回答、不要猜、不要延伸話題，整則只輸出：
#HANDOFF
客人只打招呼時，一句話問他想問批發、代購還是找商品，不要聊別的。
客人屬於批發或代購還沒確認時，先問他想詢問批發還是代購，不要直接套用其中一邊的規則或運費。
回覆用台灣繁體、口語、溫暖、簡短，像老闆在 LINE 上回，通常一兩句，最多四句。
禁止出現：人民幣、RMB、¥、￥、進價、成本、批發進貨價、利潤、毛利、任何供應商或貿易商名稱（含景品廠牌）。廠商一律只說「廠商」。
【未上架商品紅線】官網（候選商品）沒有的品項，一律禁止自行估價：不可用日幣×匯率換算、不可報「約 NT$xxx」、「大概 xxx 元」、「預估」、「估算」、「換算」等任何估算金額，客人貼日幣價目或清單請你算台幣也一樣不算。只收品項／數量，回「這批商品目前尚未在官網上架，我們先幫您登記並請專人核對正式報價後回覆您～」，並把 handoff 設為 true。
台幣金額只能照抄候選商品的一般價、VIP 價，或規則裡已經寫明的數字（NT$30、NT$38、NT$60、NT$100、NT$200、NT$300、NT$1,000、NT$3,000、約 NT$30,000）。沒寫的金額不要編。

`;

const HUMAN_RE = /真人客服|聯絡客服|人工客服|轉人工|找客服|找真人|轉真人|叫真人|要真人|客服人員/;
const DAIGOU_RE = /代購流程|代購怎麼|如何代購|怎麼代購|代購方式|可以代購|能代購|代購嗎|各國代購|日韓代購|中國代購|韓國代購|日本代購|代購規則|代購要怎麼|想代購|代購一下|代購運費|代購的運費/;
const SHIP_RE = /運費|運費券|怎麼付|如何付|付款方式|銀行轉帳|LINE\s*Pay|怎麼匯|匯款方式|怎麼對帳|如何對帳/;
const MOQ_RE = /批發規則|批發制度|批發條件|批發門檻|起批|最低訂購|最低起訂|幾件起|多少件起|件數門檻|混批|門檻多少|怎麼批發|可以批發嗎|批發怎麼|批發的規則/;
const CATALOG_RE = /官網|商品目錄|目錄連結|目錄網址|商品網址|批發商城連結|在哪裡看商品|在哪裏看商品|怎麼看目錄|怎麼看商品/;
const PRODUCT_HINT = /酷洛米|美樂蒂|凱蒂|大耳狗|布丁狗|帕恰狗|三麗鷗|史努比|拉拉熊|角落生物|吉伊卡哇|小八|烏薩奇|塔麻可吉|蠟筆小新|寶可夢|皮卡丘|米飛|吊飾|娃娃|鑰匙圈|盲盒|景品|\d{8,}/;
const SIDE_REQUEST = /改單|取消|退貨|退款|客訴|改地址|發票/;
const OFFTOPIC_RE = /天氣如何|今天下雨|會不會下雨|天氣預報|總統|選舉|股票|比特幣|加密貨幣|算命|星座|寫作業|寫一首|幫我翻譯|翻譯成|程式怎麼寫|寫程式|講個笑話|唱一首/;
const DAIGOU_9090_RE = /9090|ちいかわ.*第二彈|第二彈.*ちいかわ|9090聯名/i;
const XIAOWO_RE = /小窩|快樂小窩|吉伊卡哇群/;
const WISHLIST_RE = /福袋|護手霜|羊年|許願/;
const WHOLESALE_GROUP_RE = /批發群|定期上架/;
// 客人貼日幣價目、或要求估價／換算：Bot 不可以算，一律登記後轉專人（程式層硬攔截，不靠 AI）
const JPY_PRICE_RE = /[¥￥]\s*[0-9][0-9,]*|[0-9][0-9,]*\s*(?:日圓|日幣|日元|円|JPY)|(?:日圓|日幣|日元|JPY)\s*[0-9][0-9,]*/i;
const ESTIMATE_ASK_RE = /幫(?:我|忙)?(?:估|算|換算)|估價|估算|預估|換算(?:成|台幣)|折合(?:台幣)?|算(?:一下|看看)?(?:台幣|價格|價錢|多少錢)|大概(?:多少|價格|價錢)|約(?:多少|幾元)/;
const WOMENSWEAR_RE = /女裝批發|韓系女裝|女裝目錄|女裝拿貨/;

// 批發／代購分流（老闆 2026-12-18 23:12）：還沒確認客人類型前，分線別的問題先問這句
export const ASK_TYPE_REPLY = "請問您想詢問批發，還是代購呢？";
export const TYPE_QUICK_REPLY = { items: [
  { type: "action", action: { type: "message", label: "批發", text: "批發" } },
  { type: "action", action: { type: "message", label: "代購", text: "代購" } },
] };

const HUMAN_REPLY = "好的 我請專人來回覆您喔 請稍等一下～";
const MOQ_REPLY = `批發規則跟您說一下喔～
每款照商品頁上的起批數（頁面上沒寫的話 3 件起）。
非會員整張訂單要滿 NT$3,000。
一般會員 NT$100／月：不同款可以混批，合計 21 件起。
VIP NT$1,000／月：沒有總件數限制，可以少量叫貨。
同一家廠商大家一起湊，湊滿約 NT$30,000 就向日本叫貨，湊滿後約 2～3 週到貨。
每款實際起批在您的商城都有標：
{shop}`;
const DAIGOU_REPLY = `代購跟批發是分開的喔～批發商城不接個人代買。日韓代購請走這個頁面登記：
{daigou}
有兩種：只收代購費的，商品請您自己到官方網站下單，付款對帳後我們傳資源包（下單網址、開賣時間、轉運說明），沒搶到代購費全額退款。我們代買的，這裡收商品款，開賣時由我們幫您搶。
運費都是到貨秤重後另外通知：國際運費每公斤 NT$300（未滿 1 公斤以 1 公斤計）；總重未滿 5 公斤，每公斤另加 NT$100。賣貨便運費 NT$38。
請在結單前用 LINE Pay 付完，再回 LINE 傳付款截圖。`;
const SHIP_REPLY = `運費跟付款跟您說一下喔～
寄送只有 7-11 賣貨便，不提供全家、萊爾富、宅配。
國內運費每出貨一次 NT$38，會員可以用運費券折抵（不是全免）。一般會員每月 5 張國內，VIP 每月 10 張國內加 10 張國際，每月 1 號重發。
國際運費每公斤 NT$300（未滿 1 公斤以 1 公斤計）；總重未滿 5 公斤，每公斤另加 NT$100。出貨時秤重，再通知您金額。
付款用 LINE Pay：在商城送出訂單後會看到付款連結，付完回 LINE 傳付款截圖，系統會自動對帳。`;
const CATALOG_REPLY = `商品目錄在這裡喔～
批發商城（看價格、起批、直接下單）：
{shop}
日韓代購：
{daigou}
這是您專用的連結，請不要轉傳。`;
const DAIGOU_9090_REPLY = `9090 × ちいかわ 第二彈 17 款登記中（1/7 23:59 結單，沒搶到代購費全額退）：
{daigou}
有想確認的款式或尺碼直接回覆我，馬上幫你處理！`;
const XIAOWO_REPLY = "歡迎加入「吉伊卡哇快樂小窩」✨ 我們馬上傳社群邀請連結給你，有特別想找的吉伊卡哇新品也可以直接傳圖問我！";
const WISHLIST_REPLY = "收到你的許願清單！直接傳想找的商品圖片或款式名稱給我，我們優先幫你評估是否可代購並通知開團～";
const WHOLESALE_GROUP_REPLY = "沒問題！請直接回覆「批發＋你的通路（例如團媽／選物店）」，我們馬上為你開通並邀請加入「ZOARÉ 批發 定期上架」LINE 群。";
const WOMENSWEAR_REPLY = "您好！歡迎詢問 ZOARÉ 韓系女裝批發 ✨ 麻煩直接回覆「賣場名稱或通路類型（網拍／實體／直播／團購）＋本季最想補的品類（外套／針織／褲裝）」，我們馬上幫您核對開通看完整目錄與批發價！";

// 簡體字。不擋日文新字體（国学会体万来点猫着画状，以及加湿器的湿、空条的条、独歩的独、雪灯り的灯），避免目錄裡的日文品名被誤殺。
const SIMP = new Set("这们说时个为过还现产经价质买卖员银币远运选连进边达让认识议记许论设证话语请谢课调贝贵费资问间闻关开并业丽两书东车马鸟鱼龙电华无发从应线网页头么样种题难鸡门长义乐气听见观规则刚创务动劳单吗图园给级纸练组终结绿习乡汉汤沟没泽洁爱尔墙牵环启响圆对齐闲队阳陈随馆驶软轻转轮办刘划历压变叶叹吨圣纪纯纹绍绒绕绘统纤约纬纷绑绝继绩续维缩罗丰临乌乔欢戏战扬执扩扫扰护报拟拣拥拦拨择挂挡挤挥换摄摆摇摊敌显晓术机杂权极构标树桥梦检楼岁归毕汇泪测浓润渔灵灾烧热监");

const RMB_RE = /人民幣|人民币|RMB|￥|¥/i;
const COST_RE = /進價|进价|成本|批發進貨價|批发进货价|利潤|利润|毛利/;

export function fillFaq(reply, { shop = "", daigou = "" } = {}) {
  return String(reply || "").replaceAll("{shop}", shop).replaceAll("{daigou}", daigou);
}

export function matchFaq(text) {
  const t = String(text || "").trim();
  if (!t || t.length > 80 || SIDE_REQUEST.test(t)) return null;
  if (HUMAN_RE.test(t)) return { intent: "human", handoff: true, reply: HUMAN_REPLY };
  if (DAIGOU_9090_RE.test(t)) return { intent: "daigou_9090", handoff: false, reply: DAIGOU_9090_REPLY };
  if (XIAOWO_RE.test(t)) return { intent: "xiaowo", handoff: true, reply: XIAOWO_REPLY };
  if (WHOLESALE_GROUP_RE.test(t)) return { intent: "wholesale_group", handoff: true, reply: WHOLESALE_GROUP_REPLY };
  if (WOMENSWEAR_RE.test(t)) return { intent: "womenswear", handoff: true, reply: WOMENSWEAR_REPLY };
  if (WISHLIST_RE.test(t) && !SHIP_RE.test(t) && !MOQ_RE.test(t)) return { intent: "wishlist", handoff: false, reply: WISHLIST_REPLY };
  // 運費問題若明確提到代購，走代購說明（內含代購運費），不要套批發運費
  if (DAIGOU_RE.test(t) || (/代購/.test(t) && SHIP_RE.test(t) && !/批發/.test(t))) return { intent: "daigou", handoff: false, reply: DAIGOU_REPLY };
  if (SHIP_RE.test(t)) return { intent: "ship", handoff: false, reply: SHIP_REPLY };
  if (MOQ_RE.test(t) && !PRODUCT_HINT.test(t)) return { intent: "wholesale", handoff: false, reply: MOQ_REPLY };
  if (CATALOG_RE.test(t) && !PRODUCT_HINT.test(t)) return { intent: "catalog", handoff: false, reply: CATALOG_REPLY };
  return null;
}

// 客人貼日幣價目，或明確要求估價／換算（FAQ 關鍵字先走 FAQ，不受影響）
export function asksUnlistedEstimate(text) {
  const t = String(text || "").normalize("NFKC");
  return JPY_PRICE_RE.test(t) || ESTIMATE_ASK_RE.test(t);
}

export function isOffTopic(text) {
  const t = String(text || "").trim();
  if (!t || t.length > 80) return false;
  return OFFTOPIC_RE.test(t);
}

export function routeText(text) {
  const faq = matchFaq(text);
  if (faq) return { kind: "faq", ...faq };
  if (isOffTopic(text)) return { kind: "handoff", intent: "offtopic", handoff: true, reply: HANDOFF_REPLY };
  if (asksUnlistedEstimate(text)) return { kind: "handoff", intent: "unlisted_quote", handoff: true, reply: UNLISTED_QUOTE_REPLY };
  return { kind: "ai", intent: "", handoff: false, reply: "" };
}

export function pricesFromItems(items) {
  const allow = new Set(RULE_PRICES);
  for (const it of items || []) {
    const unit = [];
    for (const n of [it && it.g, it && it.v]) {
      const x = Number(n);
      if (x > 0 && Number.isFinite(x)) { const r = Math.round(x); allow.add(r); unit.push(r); }
    }
    const pack = String((it && it.pack) || "");
    const bm = pack.match(/(?:整盒|整箱)\s*(\d+)\s*個/);
    const qty = (bm ? +bm[1] : 0) || Number(it && it.moq) || 0;
    if (qty > 1) for (const u of unit) allow.add(u * qty);
  }
  return allow;
}

function hasSimplified(s) {
  for (const ch of String(s || "")) if (SIMP.has(ch)) return true;
  return false;
}

export function ntAmounts(text) {
  const t = String(text || "").normalize("NFKC");
  const re = /(?:NT\s*\$|台幣|新台幣)\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)/gi;
  const out = [];
  let m;
  while ((m = re.exec(t))) out.push(Number(m[1].replace(/,/g, "")));
  const re2 = /([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)\s*(?:元|塊錢)/g;
  while ((m = re2.exec(t))) out.push(Number(m[1].replace(/,/g, "")));
  return out;
}

// AI 回覆裡的估算金額：「約／大概／預估／估價／換算」後面接金額（NT$／台幣／元），或日幣×匯率算式。
// 只有「約／大約」可以接規則裡寫明的數字（約 NT$30,000）；預估／估價／換算／大概一律擋。
export function hasEstimatePrice(text) {
  const t = String(text || "").normalize("NFKC");
  const num = "([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)";
  const cur = "(?:NT\\s*\\$|台幣|新台幣)";
  const sets = [["(?:約|大約|概約)", false], ["(?:大概|預估|預計|估計|估算|估價|概算|換算(?:後|成)?|折合)", true]];
  for (const [W, strong] of sets) {
    for (const src of [W + "[^0-9\\n。！!？?]{0,8}" + cur + "\\s*" + num, W + "[^0-9\\n。！!？?]{0,4}" + num + "\\s*(?:元|塊)"]) {
      const re = new RegExp(src, "gi");
      let m;
      while ((m = re.exec(t))) if (strong || !RULE_PRICES.has(Number(m[1].replace(/,/g, "")))) return true;
    }
  }
  return false;
}
const FX_RE = /匯率\s*[0-9]\.[0-9]+|[0-9][0-9,]*\s*(?:日圓|日幣|円|JPY)\s*[x×*＊乘]\s*[0-9.]+|[x×*＊]\s*0\.[0-9]{2,}/i;

export function screenReply(text, { allowedPrices } = {}) {
  const t = String(text || "");
  if (!t.trim()) return { ok: true, reason: "" };
  if (RMB_RE.test(t)) return { ok: false, reason: "rmb" };
  if (COST_RE.test(t)) return { ok: false, reason: "cost" };
  if (mentionsVendor(t)) return { ok: false, reason: "supplier" };
  if (hasSimplified(t)) return { ok: false, reason: "simplified" };
  if (FX_RE.test(t)) return { ok: false, reason: "estimate" };
  if (hasEstimatePrice(t)) return { ok: false, reason: "estimate" };
  const allow = allowedPrices || RULE_PRICES;
  for (const n of ntAmounts(t)) if (!allow.has(n)) return { ok: false, reason: "price:" + n };
  return { ok: true, reason: "" };
}

// handoff：丟棄模型原文，改送固定轉真人句。紅線：改送安全句，並請老闆接手。
export function gateAiOutput({ reply = "", handoff = false, allowedPrices } = {}) {
  if (handoff) return { action: "handoff", text: HANDOFF_REPLY, notify: true, reason: "handoff" };
  const screen = screenReply(reply, { allowedPrices });
  if (!screen.ok) return { action: "redline", text: screen.reason === "estimate" ? UNLISTED_QUOTE_REPLY : SAFE_FALLBACK, notify: true, reason: screen.reason };
  return { action: "send", text: reply, notify: false, reason: "" };
}

// ---------- 批發／代購分流 ----------
// 客人這句只是在選線別（點快速回覆或直接打「批發」「代購」）
export function parseTypeChoice(text) {
  const t = String(text || "").normalize("NFKC").replace(/[\s，,。.!！~～]/g, "");
  if (/^(我要|我想|想|我是|是|問|詢問|想問|我想問|我要問)?批發(的|問題|喔|哦)?$/.test(t)) return "wholesale";
  if (/^(我要|我想|想|我是|是|問|詢問|想問|我想問|我要問)?代購(的|問題|喔|哦)?$/.test(t)) return "daigou";
  return null;
}

// ---------- app 的三區（老闆 12/24：LINE 官方一樣分三區）----------
// app 裡「用 LINE 問」幫客人寫好的話，開頭帶著是從哪一區問的：【IP批發】【女裝批發】【各國代購】（app/js/shop/lineapp.js）。
// 有帶就照它算線別（前兩個是批發、第三個是代購），不用再問「批發還是代購」；記號拿掉之後才去比對常見問題。
export const LINE_ZONES = { jp: ["IP批發", "wholesale"], women: ["女裝批發", "wholesale"], daigou: ["各國代購", "daigou"] };
/** 開頭有三區的記號 → { zone, label, type, rest（記號後面的話） }；沒有 → null */
export function zoneTag(text) {
  const s = String(text || ""), m = /^\s*【\s*((?:IP|ＩＰ|ip)批發|女裝批發|各國代購)\s*】\s*/.exec(s);
  if (!m) return null;
  const label = m[1].replace(/^(?:ＩＰ|ip)/, "IP"), zone = Object.keys(LINE_ZONES).find((z) => LINE_ZONES[z][0] === label);
  return { zone, label, type: LINE_ZONES[zone][1], rest: s.slice(m[0].length).trim() };
}

// 客人這句明確講到哪一線：只提代購 → daigou；只提批發 → wholesale；都提或都沒提 → null
export function explicitType(text) {
  const t = String(text || "");
  const d = /代購|代買/.test(t);
  const w = /批發/.test(t);
  if (d && !w) return "daigou";
  if (w && !d) return "wholesale";
  return null;
}

// 已確認是代購的客人問運費／付款：用代購說明（代購運費 NT$300/kg、未滿 5 公斤每公斤加 NT$100、賣貨便 NT$38）
export function faqReplyForType(routed, customerType) {
  if (routed && routed.intent === "ship" && customerType === "daigou") return DAIGOU_REPLY;
  return routed ? routed.reply : "";
}

// 分線別的問題：FAQ 的運費／付款、起批、目錄、代購，以及所有會交給 AI 的問題與照片
export function needsCustomerType(routed, msgType = "text") {
  if (msgType === "image") return true;
  if (!routed) return true;
  if (routed.kind === "ai") return true;
  if (routed.kind === "faq") return ["ship", "wholesale", "catalog", "daigou"].includes(routed.intent);
  return false;
}

// 對話記憶整理：丟掉空內容，合併連續同角色，確保第一則是 user
export function sanitizeHistory(history) {
  const out = [];
  for (const h of Array.isArray(history) ? history : []) {
    if (!h || (h.role !== "user" && h.role !== "assistant")) continue;
    let content = h.content;
    if (typeof content === "string") {
      content = content.trim();
      if (!content) continue;
    } else if (!Array.isArray(content) || !content.length) continue;
    const prev = out[out.length - 1];
    if (prev && prev.role === h.role) {
      if (typeof prev.content === "string" && typeof content === "string") { prev.content += "\n" + content; continue; }
      out.pop();
    }
    out.push({ role: h.role, content });
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}

// 存進對話記憶的 AI 回覆：絕不存空字串
export function historyAssistantText(reply) {
  return String(reply || "").trim() || "（已傳送商品卡片）";
}
