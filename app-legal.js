// 公開的說明頁：隱私權政策 /app/privacy（商城）、/desk/privacy（QBI bot），客服 /app/support（商城）
//
// App Store 每一個 app、Google 登入的設定都要填一個公開的隱私權網址；App Store 還要一個客服網址，上面要真的找得到我們。
// 每一個天數、交給誰、刪掉什麼，都是照程式現在真的怎麼做寫的，不是範本：改了保存多久、多接了一家服務，
// 這裡要跟著改（app-legal.test.mjs 會拿 shop.js、daigou.js、worker.js… 裡真的數字來對）。
// 原本的 /privacy 是 Threads 海巡用的那一份，兩邊各自獨立（worker.js 的 legalPage）。

import { INBOX } from "./app-inbox.js";
import { BAG } from "./app-bag.js";

export const LEGAL = {
  at: "2027-01-02",
  /** 保存幾天。左邊是資料庫裡的哪一種（給測試對） */
  days: { order: 180, daigou: 400, cart: 30, tier: 7, wishPic: 180, mall: 120, mallOrder: 60, note: INBOX.days, name: 400, talk: 1, asked: 90, tags: 180, move: BAG.days, job: 45, row: 7 },
  /** 收到要求之後，幾天內處理 */
  answer: 15,
  line: "https://line.me/R/ti/p/%40475fizio",
  /** 公開的客服信箱（要不要放、放哪一個，由老闆決定）；空的就不寫 */
  mail: "",
};
const D = LEGAL.days, day = (n) => `${n} 天`;

/** 一段：h 標題、p 一段一段、li 一條一條（[粗的, 說明]）、rows 兩欄的表 */
const SHOP = {
  title: "ZOARÉ 商城 隱私權政策",
  sum: "我們只收出貨和聯絡你用得到的資料。不賣給別人、不放廣告、不追蹤你在別的 app 或網站做什麼。",
  parts: [
    { h: "這一份管哪裡", p: ["ZOARÉ 是台灣的批發和代購。這一份適用 ZOARÉ 商城的 app 和網站，還有 ZOARÉ 的 LINE 官方帳號。"] },
    { h: "收集什麼，拿來做什麼", li: [
      ["登入", "你選 LINE、Google 或 Apple 登入時，它們給我們一組代號和你的顯示名稱，用來認得是你。我們拿不到你的密碼，也不會讀你的信箱、聯絡人或好友名單。"],
      ["訂單", "收件人、手機、取貨門市、備註、買了什麼、金額、付款後五碼。用來出貨、對帳、通知你。"],
      ["購物車、許願、會員", "你放進購物車的、你許願的內容和附的照片、會員等級和到期日。只用來做這幾個功能。"],
      ["我的商城（VIP）", "你放上去給客人看的店名、介紹、LINE ID、商品、售價、照片。成本和公式平常只留在你的手機。"],
      ["裝到手機、換手機", "你打開「裝到手機」，或要搬到別支手機的時候，購物車、收藏和整個商城（連成本、公式、客人的單）會暫存一份在伺服器，讓另一邊接過去，拿走就刪。"],
      ["手機通知", "你打開「手機通知」，會記下這支手機的通知代號，付款、到貨、出貨的時候才跳得出來。關掉、登出、刪除帳號就刪掉。"],
      ["在 VIP 的商城下單", "你留的名字、聯絡方式、取貨方式和買了什麼，會交給那一家店的老闆處理。"],
      ["LINE 官方帳號", "你傳來的文字和照片，用來回覆你。也會記下你問過哪些商品和系列，有相關的新品時通知你。"],
    ], p: ["不收集：位置、通訊錄、廣告識別碼。照片只有你自己選的那幾張。信用卡資料不會經過我們。", "瀏覽器和 app 裡只記登入、購物車和你的設定，沒有追蹤用的。"] },
    { h: "會交給誰", li: [
      ["Cloudflare", "網站和資料放在它的伺服器，機器可能在台灣以外的地方。它也會留幾天的連線紀錄，網站壞掉的時候用來找原因。"],
      ["LINE、Google、Apple", "你選哪一家登入，就跟哪一家確認是你。LINE 也用來傳訂單的消息給你。"],
      ["手機系統的通知服務", "打開「手機通知」的話，通知會經過你手機系統的公司（Apple、Google 等）送到你的手機。內容有加密，它們看不到。"],
      ["Anthropic（Claude）", "LINE 官方帳號的自動回覆用它來看懂你在問什麼：你的 LINE 名字、傳來的文字、商品照片和付款截圖會交給它判斷；問到自己的訂單時，訂單的品項、金額和進度也會給它看，不含電話和地址。"],
      ["Grok Bot（主機是 Cursor）", "客服的小幫手。有開著的時候，你傳到 LINE 官方帳號的文字也會給它看，幫忙回覆，不會漏掉你的訊息。"],
      ["GitHub 這類照片的主機", "商品照片和安卓版的安裝檔放在那裡。打開照片、下載的時候，它看得到你的網路位址，看不到你是誰、買了什麼。"],
      ["7-ELEVEN 賣貨便", "寄貨要用的收件人、手機、門市。"],
      ["政府機關", "只有法律要求的時候。"],
    ], p: ["就這些。它們只拿得到做那件事要用的資料，保護的標準跟我們一樣。不會賣給別人，也不會拿去投廣告。"] },
    { h: "放多久", rows: [
      ["批發、女裝的訂單", `${day(D.order)}，之後自動刪除`], ["代購的訂單", `${day(D.daigou)}，之後自動刪除`], ["購物車", `${day(D.cart)}沒有動就刪除`], ["會員等級", `到期後 ${day(D.tier)}`],
      ["許願", `留到你拿掉為止；附的照片 ${day(D.wishPic)}`], ["我的商城", `${day(D.mall)}沒有更新就刪除`], ["從 VIP 商城下的單", day(D.mallOrder)], ["app 裡的通知", day(D.note)],
      ["你的名字", `最後一次登入之後 ${day(D.name)}；跟我們在 LINE 說過話的，暱稱留到你刪除帳號`], ["LINE 的對話", `給自動回覆看的最近幾句 ${day(D.talk)}；你問過什麼 ${day(D.asked)}；問過哪些系列 ${day(D.tags)}`], ["裝到手機、換手機的暫存", `拿走就刪，沒拿走 ${day(D.move)}`],
    ], p: ["法律規定要留的帳，照法律規定的時間留。"] },
    { h: "你可以做的事", li: [
      ["刪除帳號", "在 app「我的」最下面按「刪除帳號」。名字、收件資料、購物車、許願、會員、商城和 LINE 的對話紀錄馬上刪除；買過的紀錄只留金額和品項對帳，看不出是誰。還沒付款的訂單會一起取消；付過錢、還沒寄出的，先登記，全部寄出兩個星期後（讓你來得及取貨）自動刪除，在那之前可以反悔。"],
      ["查詢、更正、要一份、停止使用", `傳 LINE 官方帳號跟我們說，${day(LEGAL.answer)}內處理並回覆你。`],
      ["不想給資料", "沒有收件資料就不能寄貨，其他的可以不填。"],
    ] },
    { h: "怎麼保護", p: ["連線全部加密。登入資料存在手機裡，iPhone 放在系統的鑰匙圈，安卓 app 用手機系統的金鑰加密。訂單只有你自己和 ZOARÉ 看得到；在 VIP 的商城下的單，那一家店也看得到。"] },
    { h: "未成年", p: ["這個 app 不是給 13 歲以下的孩子用的。未滿 18 歲請先跟家長說。"] },
    { h: "內容有改的時候", p: ["會改最上面的日期；有大的改變，會在 app 或 LINE 告訴你。"] },
  ],
  en: ["ZOARÉ is a wholesale and personal-shopping service in Taiwan. This policy covers the ZOARÉ shop app and website and our LINE Official Account.",
    "What we collect: an identifier and display name from the sign-in provider you choose (LINE, Google or Apple); order details (recipient name, phone, pick-up store, items, amounts, last five digits of the transfer account); cart, wish requests and the photo you attach; membership status; the shop content VIP members choose to publish (shop name, introduction, LINE ID, products, prices and photos); and messages you send to our LINE Official Account. We do not collect location, contacts or advertising identifiers, we do not show ads and we do not track you across apps or websites. We request only basic profile information from Google and Apple and never read your email.",
    "Who receives it: Cloudflare (hosting), LINE, Google and Apple (sign-in; LINE messages), Anthropic (its Claude model reads your LINE display name and the messages, product photos and payment screenshots you send to our LINE account, and the items, amount and status of your own orders when you ask about them, so we can reply), Grok Bot (hosted by Cursor; when enabled, it reads the text of messages sent to our LINE account to help us reply), GitHub and similar image hosts (product photos and the Android app file load from them, so they see your IP address, but not who you are or what you buy), 7-ELEVEN (delivery), the owner of a VIP member's shop if you order from that shop, and authorities where the law requires it. We never sell your data.",
    `Retention: wholesale orders ${D.order} days, personal-shopping orders ${D.daigou} days, cart ${D.cart} days, shop orders ${D.mallOrder} days, notifications ${D.note} days, display name ${D.name} days after the last sign-in.`,
    `Deletion: in the app, open 我的 (Me) and tap 刪除帳號 (Delete account). Your name, delivery details, cart, wishes, membership, shop and LINE chat records are deleted at once; past purchases keep only items and amounts and can no longer be linked to you. Unpaid orders are cancelled. If a paid order has not shipped yet, the deletion is registered and completes by itself two weeks after the last parcel ships, so you can still pick it up; until then you can change your mind. For any other request, message our LINE Official Account; we reply within ${LEGAL.answer} days.`],
};

const DESK = {
  title: "QBI bot 隱私權政策",
  sum: "QBI bot 是 ZOARÉ 自己人用的工作 app。沒有廣告，不追蹤，資料不賣給別人。",
  parts: [
    { h: "誰看得到", p: ["真的訂單和客人資料，只有 ZOARÉ 老闆本人的鑰匙打得開。"] },
    { h: "收集什麼，拿來做什麼", li: [
      ["交代的事", "你打的字、分配給哪個 bot、排程和記憶，存在這支手機上。接上 AI 之後，要給它們做的工作會放一份在我們的伺服器。"],
      ["裝到手機", "在網頁版打開「裝到手機」的時候，交代過的事、規矩和記憶會暫存一份在伺服器，讓手機上的 app 接過去，拿走就刪。"],
      ["聲音", "按了麥克風才會聽。聲音由 iPhone 的語音辨識變成文字，QBI bot 不錄音、不保存聲音。"],
      ["後台", "訂單、客人和收件資料，只用來對帳、叫貨、寄貨。客人的權利寫在 ZOARÉ 商城的隱私權政策。"],
      ["小工具、嘿 Siri", "只用這支手機上的資料。鎖定畫面的小工具只寫有幾件，不寫內容。"],
    ], p: ["不收集：位置、通訊錄、廣告識別碼。"] },
    { h: "會交給誰", li: [
      ["Cloudflare", "網站和資料放在它的伺服器，機器可能在台灣以外的地方。它也會留幾天的連線紀錄。"],
      ["你自己接上的 AI", "在「接上 AI」按了接上的那幾家（Claude、ChatGPT、Grok、Muse），才領得到你交代的工作。換一家 AI 接手時，電話、電子信箱、帳號和證件號碼會先遮掉，商品網址、條碼、訂單編號這些做事要用的會留著；你同意照著送出去的那一份，會原樣交給它。Claude 當調度員的時候，看得到你交代的每一件事，才分得了工，別家的電話、帳號一樣先遮掉。分給 Claude 回客人的時候，它還看得到客人的 LINE 名字、問的問題、最近的對話和訂單進度，看不到電話和地址。跟訂單有關的工作分給別家的時候，會附上訂單的編號、品項、金額、進度和物流單號，不含客人的名字、電話和地址。對 Siri 說的話會交給 Claude 看懂再回答。交代的時候附的圖片，放在我們的伺服器 30 天，只給做那一件事的 AI 看。"],
      ["LINE", "做好了、要你決定的、時間到的提醒，會傳到你自己的 LINE。"],
      ["Apple", "iPhone 的語音辨識和 Siri，照你在 iPhone 裡的設定。"],
    ] },
    { h: "放多久", rows: [["手機上的", "留到你清掉，或刪掉 app"], ["要給 AI 做的工作", "伺服器上只留最新的一份"], ["裝到手機的暫存", `拿走就刪，沒拿走 ${day(D.move)}`], ["AI 做完的結果", `伺服器上 ${day(D.job)}；每天自動做的 ${day(D.row)}`], ["訂單和客人", "跟 ZOARÉ 商城的隱私權政策一樣"]] },
    { h: "你可以做的事", li: [["停掉一家 AI", "在「接上 AI」點那一家，按「先不要接」，它的網址馬上不能用。"], ["清掉手機上的資料", "在「設定」最下面按「清空 bot 的事」。刪掉 app，手機上的就不見了；重新裝的時候要再登入一次。"]] },
    { h: "內容有改的時候", p: ["會改最上面的日期。"] },
  ],
  en: ["QBI bot is an internal work app used by ZOARÉ to manage orders and assign work to AI assistants. Real orders and customer data can be opened only with the owner's own key.",
    `Tasks, schedules and notes are kept on the device; work meant for a connected AI service is also placed on our server. When the owner moves from the web version to the phone app, a copy is held on our server for up to ${D.move} days so the app can pick it up, and is deleted once collected. Speech is captured only after the microphone button is tapped and is turned into text by iOS speech recognition; audio is never recorded or stored. Order and customer data is used only for bookkeeping, purchasing and shipping. We do not collect location, contacts or advertising identifiers, show ads or track users.`,
    `Data is hosted on Cloudflare. Work is shared only with the AI services the owner connects (Claude, ChatGPT, Grok, Muse). When a different service takes a task over, phone numbers, e-mail addresses, and account and ID numbers are removed first (product links, barcodes and order numbers stay, because the work needs them), except in text the owner has approved to be sent as written. Order-related work includes order numbers, items, amounts, status and tracking numbers, without the customer's name, phone or address. Photos attached to a task are kept on our server for 30 days and given to the AI that does that task. Sentences dictated to Siri are read by Claude to answer them. Their results are kept on the server for ${D.job} days.`],
};

/** 客服頁。說的規矩跟 app 裡「怎麼買」（app/js/shop/help.js）、「我的」同一套 */
const HELP = {
  title: "ZOARÉ 商城 客服",
  sum: "訂單、付款、寄貨、帳號，或 app 有問題，都可以找我們。",
  parts: [
    { h: "找我們", li: [
      ["LINE 官方帳號", "ID 是 @475fizio。訂單的事，把訂單編號一起傳來，找得比較快。"],
      ...(LEGAL.mail ? [["電子信箱", LEGAL.mail]] : []),
      ["app 有問題、想要什麼功能", "跟我們說你用哪一支手機，附上畫面的截圖。"],
    ] },
    { h: "訂單和付款", li: [
      ["怎麼付", "用 LINE Pay。付完到那張訂單裡回報交易號碼後五碼，我們對好帳會通知你。"],
      ["現在到哪了", "打開「我的」，每一張訂單都寫著現在哪一步、湊單湊到幾 %。"],
      ["多久會到", "日本的批發商品，同一組湊滿叫貨後約 2–3 週到台灣。韓國、中國的現貨，付款後約 1–2 週。預購照商品上寫的時間。"],
      ["運費", "貨到台灣秤重之後才知道，會先通知你金額。用 7-11 賣貨便寄到你選的門市。"],
      ["取消", "還沒付款的，打開那張訂單就可以自己取消。付過款的，用 LINE 跟我們說。"],
      ["收到有問題", "收到 3 天內用 LINE 跟我們說，附上開箱影片，我們幫你處理。"],
    ] },
    { h: "帳號", li: [
      ["刪除帳號", "打開「我的」，最下面按「刪除帳號」。會刪掉什麼、要多久，寫在隱私權政策裡。"],
      ["檢舉商城", "VIP 自己開的商城，最下面都有「檢舉這家店」。我們會看過並處理，不會告訴店家是誰檢舉的。"],
    ] },
  ],
  en: [`ZOARÉ is a wholesale and personal-shopping service in Taiwan. For help with an order, a payment, a delivery, your account or the app itself, message our LINE Official Account, ID @475fizio${LEGAL.mail ? `, or e-mail ${LEGAL.mail}` : ""}. Please include your order number, or your phone model and a screenshot if the app is not working.`,
    "Orders: payment is by LINE Pay, and parcels are delivered to the 7-ELEVEN store you choose in Taiwan. 我的 (Me) shows where every order is. An unpaid order can be cancelled on its own page; for a paid one, message us. If something arrives damaged or wrong, tell us within 3 days and attach an unboxing video.",
    "Account: to delete your account, open 我的 (Me) and tap 刪除帳號 (Delete account). To report a shop opened by one of our VIP members, tap 檢舉這家店 (Report this shop) at the bottom of that shop's page."],
};
/** 每個 app 有哪幾頁（網址最後那一段） */
const PAGES = { app: { privacy: SHOP, support: HELP }, desk: { privacy: DESK } };
const EN = { privacy: "Privacy policy (English summary)", support: "Support (English summary)" };

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const part = ({ h, p = [], li, rows }) => `<section><h2>${esc(h)}</h2>${li ? `<dl>${li.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>` : ""}${
  rows ? `<table>${rows.map(([a, b]) => `<tr><th scope="row">${esc(a)}</th><td>${esc(b)}</td></tr>`).join("")}</table>` : ""}${p.map((t) => `<p>${esc(t)}</p>`).join("")}</section>`;
const CSS = `:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#fff;color:#14110f;font:16px/1.75 -apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;-webkit-text-size-adjust:100%}
main{max-width:680px;margin:auto;padding:32px 20px 64px}img{display:block;height:30px;width:auto;margin:0 0 28px}h1{font-size:26px;line-height:1.35;margin:0 0 6px}h2{font-size:18px;line-height:1.4;margin:36px 0 10px}
p,dd,td{text-wrap:pretty}p{margin:10px 0}.at{color:#5c5752;font-size:14px;margin:0}.sum{font-size:17px;font-weight:600;margin:20px 0 0}dl{margin:0}dl div{padding:12px 0;border-top:1px solid #e6e3df}dt{font-weight:700}dd{margin:2px 0 0}
table{width:100%;border-collapse:collapse}th,td{padding:11px 0;border-top:1px solid #e6e3df;text-align:left;vertical-align:top;font-weight:400}th{width:42%;padding-right:14px;font-weight:700}
.ask{margin:36px 0 0}.ask.near{margin-top:14px}.ask a{display:inline-flex;align-items:center;min-height:48px;padding:0 22px;border-radius:12px;background:#14110f;color:#fff;font-weight:700;text-decoration:none}.law a{display:inline-flex;align-items:center;min-height:44px;color:#14110f}
.en{margin-top:52px;padding-top:28px;border-top:1px solid #14110f;font-size:15px;line-height:1.65}.en h2{margin-top:0}`;

/** 這一頁的 HTML。kind＝"app"｜"desk"；page＝"privacy"｜"support" */
export function legalHtml(kind, page = "privacy") {
  const v = PAGES[kind][page], help = page === "support", ask = `<p class="ask${help ? " near" : ""}"><a href="${LEGAL.line}">用 LINE 問我們</a></p>`, [first, ...rest] = v.parts.map(part);
  return `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(v.title)}</title><style>${CSS}</style></head>
<body><main>${kind === "desk" ? "" : '<img src="/media/logo-cat.png" alt="ZOARÉ">'}<h1>${esc(v.title)}</h1><p class="at">最後更新：${LEGAL.at}</p><p class="sum">${esc(v.sum)}</p>
${[first, ...(help ? [ask] : []), ...rest].join("\n")}
${help ? `<p class="law"><a href="/${kind}/privacy">隱私權政策</a></p>` : ask}
<div class="en" lang="en"><h2>${EN[page]}</h2>${v.en.map((t) => `<p>${esc(t)}</p>`).join("")}</div>
</main></body></html>`;
}

/** /app/privacy、/app/support、/desk/privacy 回那一頁，其他的回 null */
export function legal(kind, path) {
  const page = /^\/([a-z]+)\/?$/.exec(path)?.[1];
  if (!page || !Object.hasOwn(PAGES[kind], page)) return null;
  return new Response(legalHtml(kind, page), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff", "referrer-policy": "same-origin", ...(kind === "desk" ? { "x-robots-tag": "noindex" } : {}) } });
}
