// ZOARÉ app — 店裡的付款資料（老闆在後台打的一段字）→ 一行一行好複製（純函式）
//
//   「銀行：示範銀行（000）\n帳號：0000-0000-0000-00\n戶名：示範」
//   → [{ k: "銀行", v: "示範銀行（000）" }, { k: "帳號", v: "0000-0000-0000-00", copy: "00000000000000" }, { k: "戶名", v: "示範" }]
// copy：帳號這種長的號碼，複製時只要數字；href：付款連結，直接開。看不懂的行照原樣放。

const LINK = /https?:\/\/[^\s，。、）)」]+/;

export function payRows(text) {
  return String(text || "").split(/\r?\n/).map((t) => t.trim()).filter(Boolean).map((line) => {
    const url = LINK.exec(line)?.[0];
    if (url) return { k: line.replace(url, "").replace(/[：:，。、\s]+$/, "").trim(), v: "", href: url };
    const m = /^([^：:]{1,10})[：:]\s*(.+)$/.exec(line), k = m ? m[1].trim() : "", v = m ? m[2].trim() : line;
    // 10 個數字以上才當帳號（中間可以有空格、-）；電話之類的短號碼不算
    const no = /\d(?:[\s-]?\d){9,}/.exec(v)?.[0];
    if (!no) return { k, v };
    const own = /^\d{3}[\s-]+(\d(?:[\s-]?\d){9,})$/.exec(no)?.[1];      // 「000-123456789012」前面三碼是銀行代碼，要貼的帳號只有後面那一段
    return { k, v, copy: (own || no).replace(/\D/g, "") };
  });
}
