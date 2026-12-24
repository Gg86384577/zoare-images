// ZOARÉ app — 我的商城：各平台的開團文案（純函式）
// 排版規則：標題自己一行、段落之間空一行、重點一行一個、LINE ID 自己一行。
// 只寫給小賣家的客人看的字：新台幣售價、出貨國、交期。不會出現進貨價、廠商名。

import { badgeOf, leadText } from "./rules.js";
import { specRows, sizeLines, chartOf, sizeOf, sizeText } from "./size.js";

const nt = (n) => "NT$" + Math.round(n).toLocaleString("en-US");
const tag = (s) => "#" + String(s || "").replace(/[\s・×（）()／/]+/g, "");
/** 分類的標籤。「其他」不算分類（自己的商品沒選分類也是放在「其他」），印成「#其他」沒有人會搜，不放 */
const typeTag = (item) => (item.type && item.type !== "其他" ? tag(item.type) : "");

/** 有授權的角色商品（批發那條線）才能寫「正版」；女裝、代購、小賣家自己的商品都不寫 */
const licensed = (item) => item.line === "jp";

/** 從哪裡出貨。ZOARÉ 的商品只有日韓中；小賣家自己的商品照他填的 */
export const WHERE = { tw: "台灣", jp: "日本", kr: "韓國", cn: "中國", th: "泰國", us: "美國" };
/** 徽章：「台灣現貨」只有小賣家自己的商品才可能有，ZOARÉ 的商品照共用的規則 */
export function badgeFor(item) {
  if (!item?.own) return badgeOf(item);
  const pre = item.stock === "pre";
  return { kind: pre ? "pre" : "now", text: `${WHERE[item.origin] || WHERE.tw}${pre ? "預購" : "現貨"}` };
}
/** 要從國外寄來的（文案要寫清楚不是台灣現貨） */
const abroad = (item) => !(item.own && item.origin === "tw");

/**
 * 給小賣家的客人看的交期（小賣家要多留寄給客人的時間）。
 * 批發商品是「廠商湊滿才叫貨」，所以從向日本訂貨算起，不從結單算起（「叫貨」是批發的話，客人看不懂，也不該看到）。
 * 小賣家自己的商品：現貨寫付款後幾天寄、預購寫什麼時候出貨，都照他填的。
 */
export function arriveText(item) {
  if (item.own) return item.stock === "pre" ? `預購，${item.shipText || "之後"}出貨` : item.shipText ? `付款後 ${item.shipText}寄出` : "付款後盡快寄出";
  if (item.line === "daigou") return "代購商品，買到後約 2–4 週到貨";
  if (item.stock === "pre") return `預購，${item.shipText || "之後"}出貨，到貨再通知`;
  if (item.line === "jp" && item.pool && !item.clr) return `${item.origin === "jp" ? "日本正版，向日本" : ""}訂貨後約 3–4 週到貨`;
  return "結單後約 2–3 週到貨";
}
const arrive = arriveText;
// 徽章已經寫了「日本預購」「韓國代購」，後面接交期時就不再重複「預購，」「代購商品，」
const arriveAfter = (item, badge) => arrive(item).replace(/^預購，/, /預購/.test(badge) ? "" : "預購，").replace(/^代購商品，/, /代購/.test(badge) ? "" : "代購商品，");
// 蝦皮、賣貨便的文案沒有結單日，交期改從下單算起
const arriveNoClose = (item, badge) => arriveAfter(item, badge).replace(/^結單後/, "下單後");

// ZOARÉ 自己的批發條件（幾件起批、整箱叫貨、拍賣專區…）是寫給小賣家看的，不能印給小賣家的客人
const WHOLESALE = /批發|叫貨|整箱|一箱|專區|拍賣|售完為止|滿\s*\d+\s*[件個]|[件個]起|起訂|起批|最低訂購|拆賣|混搭|湊|進貨|廠商|會員價|VIP/i;
/**
 * 衣服的尺寸表，只留客人買得到的那幾列（賣完、沒進的不列）；一列都不剩回 null。have＝客人可以選的款式，沒給就整張表。
 * 尺寸的名字整個拿來比，只去掉前後空白，不拆開、不猜：「L-XL」「2xl」「S*」「加大」都是一個尺寸；表裡的「F」印出來是「單一尺寸」，比的時候還是「F」。
 * have 的每一項可能就是尺寸（自己的商品填的「M」），也可能是女裝叫貨的款式「顏色・尺寸」（「黑・M」：最後一個「・」後面那段是尺寸；尺寸自己有「・」的，整段結尾對得上也算）。
 */
export function soldChart(item, have = []) {
  const c = chartOf(item);
  if (!c) return null;
  const names = have.map((x) => String(x).trim());
  const sold = (size) => { const s = String(size).trim(); return names.some((t) => t === s || t.endsWith(`・${s}`) || t.slice(t.lastIndexOf("・") + 1).trim() === s); };
  // have 裡一個尺寸都認不出來（沒給，或只有顏色、款式）：不知道哪幾個買得到，整張表照寫
  if (![...(item.sizes || []), ...c.rows.map((r) => r.size)].some(sold)) return c;
  const rows = c.rows.filter((r) => sold(r.size));
  return rows.length ? { ...c, rows } : null;
}
/** 尺寸表寫成文字，一個尺寸一行 */
const wearLines = (item, have) => { const chart = soldChart(item, have); return chart ? sizeLines({ ...item, chart }) : []; };

/**
 * 一組好幾件、每件不一樣大的（三件組）：全部列出來，那一行會長到沒人看完。
 * most＝最多寫幾種；超過就只寫前面幾種，後面接「…等 3 種大小」。沒超過（或 most 是 0）回空字串，照原本的寫。
 */
function fewSizes(item, most) {
  const s = sizeOf(item), seen = new Set();
  // 一件一件看印出來長怎樣：印不出來的不算，印出來一模一樣的算同一種（「等 3 種」不能把一樣大的數兩次）
  const kinds = s ? [s, ...(s.also || [])].filter((x) => { const t = sizeText({ ...x, also: [] }); return t && !seen.has(t) && seen.add(t); }) : [];
  return most > 0 && kinds.length > most ? `${sizeText({ ...kinds[0], also: kinds.slice(1, most) })}…等 ${kinds.length} 種大小` : "";
}
/** 貼文裡一組最多寫幾種大小（店面的商品介紹、商品頁不限，全部列出來） */
const POST_SIZES = 2;

/**
 * 給客人看的規格，一行一個重點：「尺寸：約寬 8 × 深 5 × 高 12 公分」「材質：聚酯纖維」；衣服的尺寸表一個尺寸一行「M：衣長 60、胸圍 96 公分」。
 * short＝短貼文（LINE、IG、Threads）只帶尺寸和容量；have＝客人真的買得到的款式（有寫的話，尺寸表只留那幾個尺寸）；
 * most＝一組好幾種大小的最多寫幾種（貼文給 2，沒給就全部寫）。講批發條件的字會拿掉。
 */
export function specLines(item, { short = false, have = [], most = 0 } = {}) {
  const keep = (v) => String(v).split("、").filter((x) => x && !WHOLESALE.test(x)).join("、");
  const rows = specRows(item).map(([k, v]) => [k, keep((k === "尺寸" && fewSizes(item, most)) || v)]).filter(([k, v]) => v && (!short || k === "尺寸" || k === "容量"));
  // 有「尺寸：S、M」可以選的商品，量出來的那一行叫「大小」，貼文裡才不會有兩行都叫「尺寸」（跟 size.js 的 sizeLines 一樣）
  const name = (k) => (k === "尺寸" && item?.sizes?.length ? "大小" : k);
  return [...wearLines(item, have), ...rows.map(([k, v]) => `${name(k)}：${v}`)];
}

const closing = (l) => (l.deadlineText ? `結單：${l.deadlineText}` : "結單：__/__");
/** 小賣家自己寫的商品介紹：一行一個重點，最多三行 */
export const notesOf = (item) => String(item?.desc || "").split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, 3);
/** 顏色、尺寸、款式：「顏色：紅、藍」 */
const choiceLines = (choices) => (choices || []).map((c) => `${c.label}：${c.options.join("、")}`);

/**
 * 一個商品在某個平台的文案。
 * listing：{ item, price, deadlineText?, choices?（客人可以選的顏色、尺寸、款式） }；platform：{ id, name, style }；store：{ name, lineId }
 */
export function postCopy(listing, platform, store = {}) {
  const { item, price } = listing;
  if (!item) return "";
  const badge = badgeFor(item).text;
  const style = platform?.style || platform?.id || "line";
  const shop = store.name || "我的小店";
  const lineId = store.lineId || "";
  const kinds = choiceLines(listing.choices), notes = notesOf(item);
  const have = (listing.choices || []).flatMap((c) => c.options);
  // 女裝沒有寫他叫了哪幾款的時候，至少把有哪些顏色寫出來
  const colors = !kinds.length && item.packText && item.line === "women" && item.colors?.length ? [`顏色：${item.colors.join("、")}`] : [];
  const points = (mark) => [...notes, ...specLines(item, { have, most: POST_SIZES }), ...colors, ...kinds].map((x) => `${mark} ${x}`);
  // LINE、IG、Threads 的貼文短：介紹、尺寸、款式自己一段（沒有就不空行），材質那些不放
  const extra = [...notes, ...specLines(item, { short: true, have, most: POST_SIZES }), ...kinds].map((x) => `• ${x}`);
  const block = extra.length ? ["", ...extra] : [];
  const idLines = lineId ? ["LINE ID", lineId] : [];
  // 這個商品的連結（正式版才有）：LINE、FB、Threads 的貼文最後放一段，客人點了直接下單
  const linkLines = listing.link ? ["", "直接下單", listing.link] : [];

  if (style === "shopee" || style === "myship") {
    return [
      `【${badge}】${item.name}`,
      "",
      `售價：${nt(price)}`,
      "",
      `📌 ${badge}，${arriveNoClose(item, badge)}`,
      ...points("📌"),
      licensed(item) ? "📌 正版商品，收到有問題請先拍照聯絡" : "📌 收到有問題請先拍照聯絡",
      "📌 下單前可以先聊聊確認數量",
      "",
      [tag(item.series), typeTag(item), licensed(item) ? "#正版" : "", "#" + badge].filter((t) => t.length > 1).join(" "),
    ].join("\n");
  }
  if (style === "ig") {
    return [
      `${item.name}`,
      "",
      nt(price),
      "",
      `📌 ${badge}・${arriveAfter(item, badge)}`,
      `📌 ${closing(listing)}`,
      ...block,
      "",
      "留言「+1」或私訊喊單",
      ...(idLines.length ? ["", ...idLines] : []),
      "",
      [tag(item.series), typeTag(item), "#團購", "#" + badge].filter((t) => t.length > 1).join(" "),
    ].join("\n");
  }
  if (style === "threads") {
    return [
      `${item.name}`,
      "",
      `${nt(price)}`,
      `${badge}・${arriveAfter(item, badge)}`,
      `${closing(listing)}`,
      ...block, ...(block.length ? [""] : []),
      "留言 +1",
      ...(idLines.length ? ["", ...idLines] : []),
      ...linkLines,
    ].join("\n");
  }
  if (style === "fb") {
    return [
      `【${shop}開團】${item.name}`,
      "",
      `售價 ${nt(price)}`,
      "",
      `📌 ${badge}${abroad(item) ? "（不是台灣現貨）" : ""}`,
      `📌 ${arrive(item)}`,
      ...points("📌"),
      `📌 ${closing(listing)}`,
      "",
      "喊單方式：留言「+1」或「+數量」，例：+2",
      "要取消請留言「取消」",
      ...(idLines.length ? ["", ...idLines] : []),
      ...linkLines,
    ].join("\n");
  }
  // LINE 社群（預設）
  return [
    item.name,
    "",
    nt(price),
    "",
    `📌 ${badge}・${arriveAfter(item, badge)}`,
    `📌 ${closing(listing)}`,
    ...block,
    "",
    "回覆「+1」喊單，要幾個就 +幾",
    ...(idLines.length ? ["", ...idLines] : []),
    ...linkLines,
  ].join("\n");
}

/** 這一批商品從哪裡來：全部國外、有國外有台灣、全部台灣，講法不一樣（「不是台灣現貨」要講清楚，也不能把台灣的講成國外的） */
export function whereText(items) {
  const far = (items || []).filter(abroad).length;
  if (!far) return "到貨時間看各商品說明";
  return far === items.length ? "都不是台灣現貨，到貨時間看各商品說明" : "有些從國外來，不是台灣現貨，到貨時間看各商品說明";
}

/** 一則群組公告：把這次開團的商品整理成一則 */
export function groupNotice(listings, store = {}, { url = "" } = {}) {
  const rows = (listings || []).filter((l) => l && l.item);
  const head = `${store.name ? store.name + " " : ""}本週開團（${rows.length} 款）`;
  return [
    head,
    "",
    ...rows.map((l, i) => `${i + 1}. ${l.item.name}｜${nt(l.price)}`),
    "",
    `📌 ${closing(rows[0] || {})}`,
    `📌 ${whereText(rows.map((l) => l.item))}`,
    "",
    "回覆「+1＋品名」或私訊喊單",
    ...(store.lineId ? ["", "LINE ID", store.lineId] : []),
    ...(url ? ["", "直接下單", url] : []),
  ].join("\n");
}

// 按鈕上寫什麼，分享的文字就請客人怎麼做
const HOW = { plus: "看到喜歡的，回覆「+1＋品名」就好", dm: "看到喜歡的，私訊我下單", want: "看到喜歡的，私訊我說要買哪一款" };

/**
 * 分享整個商城的文字：店名、介紹、有幾款、結單、怎麼買、LINE ID、商城連結。
 * url 只放真的連結（正式版發布好才有）；示範網址不寫進要貼出去的文字，免得有人以為點得開。
 */
export function shareText({ store = {}, count = 0, deadlineText = "", word = "plus", url = "" } = {}) {
  return [
    store.name || "我的小店",
    ...(store.intro ? ["", store.intro] : []),
    "",
    `📌 現在有 ${count} 款可以買`,
    ...(deadlineText ? [`📌 結單：${deadlineText}`] : []),
    `📌 ${HOW[word] || HOW.plus}`,
    ...(store.lineId ? ["", "LINE ID", store.lineId] : []),
    ...(url ? ["", "直接逛、直接下單", url] : []),
  ].join("\n");
}

/**
 * 檢查文案：不能出現不該給客人看的字（測試用，也可以在畫面上提醒）。
 * skip：小賣家自己取的店名、LINE ID、商品名——裡面剛好有「批發」「專區」這種字不算（店名叫「小美批發」不該一直跳提醒）。
 */
export function copyIsClean(text, { skip = [] } = {}) {
  const t = String(text || "");
  if (/日幣|日圓|人民幣|匯率|進價|進貨價|成本|利潤|品番|JAN|¥|￥|RMB/.test(t)) return false;
  const body = skip.filter(Boolean).reduce((x, own) => x.split(String(own)).join(" "), t);
  return !WHOLESALE.test(body);
}

export { leadText };
