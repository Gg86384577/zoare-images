// ZOARÉ app — 店裡的付款資料（老闆在後台打的一段字）→ 一行一行好複製（純函式）
//
//   「銀行：示範銀行（000）\n帳號：0000-0000-0000-00\n戶名：示範」
//   → [{ k: "銀行", v: "示範銀行（000）" }, { k: "帳號", v: "0000-0000-0000-00", copy: "00000000000000" }, { k: "戶名", v: "示範" }]
// copy：帳號這種長的號碼，複製時只要數字；href：付款連結，直接開。看不懂的行照原樣放。

const LINK = /https?:\/\/[^\s，。、）)」]+/;
// 文字裡寫明的銀行代碼：「（822）」「代碼 822」；都沒寫的時候，前三碼是這些才當成銀行代碼（000 是示範用的）
const CODE = /(?:代碼|代號)\s*[：:]?\s*(\d{3})(?!\d)|[（(]\s*(\d{3})\s*[)）]/g;
const BANKS = new Set("000 004 005 006 007 008 009 011 012 013 016 017 018 021 048 050 052 053 054 081 101 102 103 108 118 147 700 803 805 806 807 808 809 810 812 815 816 822 823 824 826".split(" "));

const half = (s) => s.replace(/[０-９－]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)), TEL = /(?:電話|手機|TEL)\s*[：:]?\s*\d[\d\s-]*/gi;

export function payRows(text) {
  const codes = [...String(text || "").matchAll(CODE)].map((m) => m[1] || m[2]), isBank = (c) => (codes.length ? codes.includes(c) : BANKS.has(c));
  return String(text || "").split(/\r?\n/).map((t) => t.trim()).filter(Boolean).map((line) => {
    const url = LINK.exec(line)?.[0];
    if (url) return { k: line.replace(url, "").replace(/[：:，。、\s]+$/, "").trim(), v: "", href: url };
    const m = /^([^：:]{1,10})[：:]\s*(.+)$/.exec(line), k = m ? m[1].trim() : "", v = m ? m[2].trim() : line;
    // 10 個數字以上才當帳號（中間可以有空格、-，全形的數字也認得）；前面寫著電話、手機的不算
    const no = /\d(?:[\s-]?\d){9,}/.exec(half(v).replace(TEL, ""))?.[0];
    if (!no) return { k, v };
    // 「822-123456789012」前面三碼是銀行代碼，要貼的帳號只有後面那一段；帳號本來就分好幾段的（123-018-0001234）整串都要
    const two = /^(\d{3})[\s-]+(\d(?:[\s-]?\d){9,})$/.exec(no);
    return { k, v, copy: (two && isBank(two[1]) ? two[2] : no).replace(/\D/g, "") };
  });
}
