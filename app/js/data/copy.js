// ZOARÉ app — 我的商城：各平台的開團文案（純函式）
// 排版規則：標題自己一行、段落之間空一行、重點一行一個、LINE ID 自己一行。
// 只寫給小賣家的客人看的字：新台幣售價、出貨國、交期。不會出現進貨價、廠商名。

import { badgeOf, leadText } from "./rules.js";

const nt = (n) => "NT$" + Math.round(n).toLocaleString("en-US");
const tag = (s) => "#" + String(s || "").replace(/[\s・×（）()／/]+/g, "");

/** 有授權的角色商品（批發那條線）才能寫「正版」；女裝、代購不寫 */
const licensed = (item) => item.line === "jp";

/**
 * 給小賣家的客人看的交期（小賣家要多留寄給客人的時間）。
 * 批發商品是「廠商湊滿才叫貨」，所以從叫貨算起，不從結單算起。
 */
export function arriveText(item) {
  if (item.line === "daigou") return "代購商品，買到後約 2–4 週到貨";
  if (item.stock === "pre") return `預購，${item.shipText || "之後"}出貨，到貨再通知`;
  if (item.line === "jp" && item.pool && !item.clr) return `${item.origin === "jp" ? "日本正版，" : ""}叫貨後約 3–4 週到貨`;
  return "結單後約 2–3 週到貨";
}
const arrive = arriveText;

const closing = (l) => (l.deadlineText ? `結單：${l.deadlineText}` : "結單：__/__");

/**
 * 一個商品在某個平台的文案。
 * listing：{ item, price, deadlineText? }；platform：{ id, name, style }；store：{ name, lineId }
 */
export function postCopy(listing, platform, store = {}) {
  const { item, price } = listing;
  if (!item) return "";
  const badge = badgeOf(item).text;
  const style = platform?.style || platform?.id || "line";
  const shop = store.name || "我的小店";
  const lineId = store.lineId || "";
  const spec = [item.spec, item.packText && item.line === "women" ? item.colors?.join("、") : ""].filter(Boolean).join("｜");
  const idLines = lineId ? ["LINE ID", lineId] : [];

  if (style === "shopee" || style === "myship") {
    return [
      `【${badge}】${item.name}`,
      "",
      `售價：${nt(price)}`,
      "",
      `📌 ${badge}，${arrive(item)}`,
      spec ? `📌 規格：${spec}` : null,
      licensed(item) ? "📌 正版商品，收到有問題請先拍照聯絡" : "📌 收到有問題請先拍照聯絡",
      "📌 下單前可以先聊聊確認數量",
      "",
      [tag(item.series), tag(item.type), licensed(item) ? "#正版" : "", "#" + badge].filter((t) => t.length > 1).join(" "),
    ].filter((x) => x !== null).join("\n");
  }
  if (style === "ig") {
    return [
      `${item.name}`,
      "",
      `💰 ${nt(price)}`,
      `📦 ${badge}・${arrive(item)}`,
      `⏰ ${closing(listing)}`,
      "",
      "👉 留言「+1」或私訊喊單",
      ...(idLines.length ? ["", ...idLines] : []),
      "",
      [tag(item.series), tag(item.type), "#團購", "#" + badge].filter((t) => t.length > 1).join(" "),
    ].join("\n");
  }
  if (style === "threads") {
    return [
      `${item.name}`,
      "",
      `${nt(price)}｜${badge}`,
      `${closing(listing)}，留言 +1`,
      ...(idLines.length ? ["", ...idLines] : []),
    ].join("\n");
  }
  if (style === "fb") {
    return [
      `【${shop}開團】${item.name}`,
      "",
      `💰 售價 ${nt(price)}`,
      "",
      `📌 ${badge}（不是台灣現貨）`,
      `📌 ${arrive(item)}`,
      spec ? `📌 規格：${spec}` : null,
      `📌 ${closing(listing)}`,
      "",
      "喊單方式：留言「+1」或「+數量」，例：+2",
      "要取消請留言「取消」",
      ...(idLines.length ? ["", ...idLines] : []),
    ].filter((x) => x !== null).join("\n");
  }
  // LINE 社群（預設）
  return [
    `📣 ${item.name}`,
    "",
    `💰 ${nt(price)}`,
    `📦 ${badge}・${arrive(item)}`,
    `⏰ ${closing(listing)}`,
    "",
    "👉 回覆「+1」喊單，要幾個就 +幾",
    ...(idLines.length ? ["", ...idLines] : []),
  ].join("\n");
}

/** 一則群組公告：把這次開團的商品整理成一則 */
export function groupNotice(listings, store = {}) {
  const rows = (listings || []).filter((l) => l && l.item);
  const head = `📣 ${store.name ? store.name + " " : ""}本週開團（${rows.length} 款）`;
  return [
    head,
    "",
    ...rows.map((l, i) => `${i + 1}. ${l.item.name}｜${nt(l.price)}`),
    "",
    `📅 ${closing(rows[0] || {})}`,
    "📦 都不是台灣現貨，到貨時間看各商品說明",
    "👉 回覆「+1＋品名」或私訊喊單",
    ...(store.lineId ? ["", "LINE ID", store.lineId] : []),
  ].join("\n");
}

/** 檢查文案：不能出現不該給客人看的字（測試用，也可以在畫面上提醒） */
export const copyIsClean = (text) => !/日幣|日圓|人民幣|匯率|進價|進貨價|成本|利潤|品番|JAN|¥|￥|RMB/.test(String(text || ""));

export { leadText };
