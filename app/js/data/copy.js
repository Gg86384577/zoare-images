// ZOARÉ app — 我的商城：各平台的開團文案（純函式）
// 排版規則：標題自己一行、段落之間空一行、重點一行一個、LINE ID 自己一行。
// 只寫給小賣家的客人看的字：新台幣售價、出貨國、交期。不會出現進貨價、廠商名。

import { badgeOf, leadText } from "./rules.js";
import { specRows, sizeLines, chartOf } from "./size.js";

const nt = (n) => "NT$" + Math.round(n).toLocaleString("en-US");
const tag = (s) => "#" + String(s || "").replace(/[\s・×（）()／/]+/g, "");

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
/** 規格只留尺寸、材質這種客人用得到的；講批發條件的那幾段拿掉，都拿掉就整行不寫 */
export const specOf = (item) => String(item.spec || "").split("・").map((x) => x.trim()).filter((x) => x && !WHOLESALE.test(x)).join("・");
/**
 * 給客人看的規格，一行一個重點：「尺寸：約寬 8 × 深 5 × 高 12 公分」「材質：聚酯纖維」；衣服的尺寸表一個尺寸一行「M：衣長 60、胸圍 96 公分」。
 * short＝短貼文（LINE、IG、Threads）只帶尺寸和容量；have＝客人真的買得到的款式（有寫的話，尺寸表只留那幾個尺寸）。講批發條件的字會拿掉。
 */
export function specLines(item, { short = false, have = [] } = {}) {
  const keep = (v) => String(v).split("、").filter((x) => x && !WHOLESALE.test(x)).join("、");
  const rows = specRows(item).map(([k, v]) => [k, keep(v)]).filter(([k, v]) => v && (!short || k === "尺寸" || k === "容量"));
  let wear = chartOf(item) ? sizeLines(item) : [];
  const mine = wear.filter((line) => { const size = line.split("：")[0]; return have.some((x) => String(x).split(/[\s・／/、,，x×*-]+/).includes(size)); });
  if (mine.length) wear = mine;
  return [...wear, ...rows.map(([k, v]) => `${k}：${v}`)];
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
  const points = (mark) => [...notes, ...specLines(item, { have }), ...colors, ...kinds].map((x) => `${mark} ${x}`);
  // LINE、IG、Threads 的貼文短：介紹、尺寸、款式自己一段（沒有就不空行），材質那些不放
  const extra = [...notes, ...specLines(item, { short: true, have }), ...kinds].map((x) => `• ${x}`);
  const block = extra.length ? ["", ...extra] : [];
  const idLines = lineId ? ["LINE ID", lineId] : [];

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
      [tag(item.series), tag(item.type), licensed(item) ? "#正版" : "", "#" + badge].filter((t) => t.length > 1).join(" "),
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
      [tag(item.series), tag(item.type), "#團購", "#" + badge].filter((t) => t.length > 1).join(" "),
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
  ].join("\n");
}

/** 這一批商品從哪裡來：全部國外、有國外有台灣、全部台灣，講法不一樣（「不是台灣現貨」要講清楚，也不能把台灣的講成國外的） */
export function whereText(items) {
  const far = (items || []).filter(abroad).length;
  if (!far) return "到貨時間看各商品說明";
  return far === items.length ? "都不是台灣現貨，到貨時間看各商品說明" : "有些從國外來，不是台灣現貨，到貨時間看各商品說明";
}

/** 一則群組公告：把這次開團的商品整理成一則 */
export function groupNotice(listings, store = {}) {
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
  ].join("\n");
}

// 按鈕上寫什麼，分享的文字就請客人怎麼做
const HOW = { plus: "看到喜歡的，回覆「+1＋品名」就好", dm: "看到喜歡的，私訊我下單", want: "看到喜歡的，私訊我說要買哪一款" };

/**
 * 分享整個商城的文字：店名、介紹、有幾款、結單、怎麼買、LINE ID、網址。
 * 網址只是示範（正式版才有自己的網址），那一行一定要寫明，不能讓人以為點得開。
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
    ...(url ? ["", "商城網址（示範，還不能打開）", url] : []),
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
