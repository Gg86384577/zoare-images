// 品名怎麼寫給客人看。店裡的品名是從廠商的表格轉來的，字中間有時候多一個空格、有時候帶著廠商自己的品番，這裡整理好再放到畫面上。
// 下單、湊單、分組都用商品代號，不看品名，所以這裡怎麼改都不會影響訂單。

/** 表格轉來的時候被切開的字：「多用途 夾」「造型掛 件」「透明收 納包」。只列真的看過的，本來就分開寫的不動 */
const TORN = /(用途) (?=夾)|(造型掛) (?=件)|(收) (?=納)|(亞) (?=克力)|(鑰匙) (?=扣)|(亞克力立) (?=牌)|(系) (?=列)/g;

/** 品名整理好：多的空格接回去（「美 樂蒂」「粉 色」「（星星款 ）」），廠商的品番拿掉 */
export function tidyName(name, series = "") {
  const s = String(name || "").replace(/\s*品番\S*(?:\s+[A-Z]{2,}\d+\S*)?/g, "").replace(/([（(「【])\s+/g, "$1").replace(/\s+([）)」】])/g, "$1").replace(/(^|[^\u4e00-\u9fff])([\u4e00-\u9fff]) 色/g, "$1$2色").replace(TORN, (m) => m.trim());
  return (/^[\u4e00-\u9fff]{2,}$/.test(series) ? s.replace(new RegExp([...series].join(" ?"), "g"), series) : s).trim() || String(name || "");
}

/**
 * 最後寫的是哪一款，前面已經寫過了：只寫一次。
 * 「小麥粉精靈 漂浮鑰匙扣 小麥粉精靈」→「小麥粉精靈 漂浮鑰匙扣」；前面那一串寫了好幾個，就只留這一款：「美樂蒂酷洛米甜夢小羊 毛絨鏡子 甜 夢小羊」→「甜夢小羊 毛絨鏡子」。
 */
export function onceName(name) {
  const w = name.trim().split(/\s+/), [first] = w;
  for (let k = Math.min(3, w.length - 2); k > 0; k--) {
    const end = w.slice(-k).join(""), mid = w.slice(1, -k), n = [...end].length;
    if (n < 3 || /\d/.test(end)) continue;
    while (/^[·・]$/.test(mid[mid.length - 1] || "")) mid.pop();
    if (mid.length && first.includes(end)) return [[...first].length >= n * 2.5 || /[與和＆&+＋]/.test(first) ? end : first, ...mid].join(" ");
    if (k > 1 && mid.includes(end)) return [...w.slice(0, -k), end].join(" ");      // 寫在中間：留著，只把多的空格接回去
  }
  return w.join(" ");
}
