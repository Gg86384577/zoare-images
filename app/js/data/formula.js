// ZOARÉ app — 我的商城：定價公式（純函式）
// 「公式」是小賣家自己的定價方式。貨源決定基本加價，平台再把手續費補回去。
// 這裡的「進貨價」是小賣家向 ZOARÉ 買的價格，「利潤」是小賣家自己的利潤。

const nt = (n) => "NT$" + Math.round(n).toLocaleString("en-US");

export const ROUNDS = {
  up10: { name: "進位到 10 元", hint: "448 → 450" },
  end9: { name: "尾數 9", hint: "448 → 449" },
  end90: { name: "尾數 90", hint: "448 → 490" },
  none: { name: "不調整", hint: "448 → 448" },
};
export const MODES = {
  times: { name: "乘倍率", unit: "倍", hint: "進貨價 × 倍率", min: 1, max: 5, step: 0.05 },
  plus: { name: "固定加價", unit: "元", hint: "進貨價 ＋ 固定金額", min: 0, max: 2000, step: 10 },
  margin: { name: "目標利潤", unit: "%", hint: "售價的幾 % 是利潤", min: 1, max: 80, step: 1 },
};

/** 預設的公式、平台、貨源對照（都可以改；平台手續費是示範數字，要照自己的實際費率填） */
export const DEFAULT_FORMULAS = [
  { id: "f-std", name: "基本款", mode: "times", value: 1.4, round: "end9", minProfit: 40 },
  { id: "f-thin", name: "預購薄利", mode: "plus", value: 60, round: "up10" },
  { id: "f-women", name: "女裝", mode: "margin", value: 30, round: "end90" },
];
export const DEFAULT_PLATFORMS = [
  { id: "line", name: "LINE 社群", on: true, feePct: 0, feeFix: 0, style: "line" },
  { id: "fb", name: "FB 社團", on: true, feePct: 0, feeFix: 0, style: "fb" },
  { id: "ig", name: "IG", on: true, feePct: 0, feeFix: 0, style: "ig" },
  { id: "threads", name: "Threads", on: false, feePct: 0, feeFix: 0, style: "threads" },
  { id: "shopee", name: "蝦皮", on: true, feePct: 12, feeFix: 0, style: "shopee" },
  { id: "myship", name: "7-11 賣貨便", on: false, feePct: 0, feeFix: 0, style: "myship" },
];
export const DEFAULT_SOURCES = [
  { id: "jp-now", name: "日本現貨", formulaId: "f-std" },
  { id: "jp-pre", name: "日本預購", formulaId: "f-thin" },
  { id: "kr", name: "韓國現貨", formulaId: "f-std" },
  { id: "cn", name: "中國現貨", formulaId: "f-std" },
  { id: "women", name: "女裝", formulaId: "f-women" },
  { id: "daigou", name: "代購", formulaId: "f-thin" },
];

/** 這個商品算哪一種貨源 */
export function sourceOf(item) {
  if (!item) return "jp-now";
  if (item.line === "women") return "women";
  if (item.line === "daigou") return "daigou";
  if (item.origin === "kr") return "kr";
  if (item.origin === "cn") return "cn";
  return item.stock === "pre" ? "jp-pre" : "jp-now";
}

function roundPrice(p, how) {
  const up = Math.ceil(p - 1e-9);
  if (how === "up10") return Math.ceil(up / 10) * 10;
  if (how === "end9") return Math.ceil((up + 1) / 10) * 10 - 1;
  if (how === "end90") return Math.ceil((up + 10) / 100) * 100 - 10;
  return up;
}

/** 公式用一句話說 */
export function formulaText(f) {
  if (!f) return "";
  const base = f.mode === "times" ? `進貨價 × ${f.value}` : f.mode === "plus" ? `進貨價 ＋ ${nt(f.value)}` : `利潤 ${f.value}%`;
  return `${base}・${ROUNDS[f.round]?.name || ROUNDS.none.name}`;
}

/**
 * 套公式算售價。
 * applyFormula(formula, { cost: 320, platform })
 *   → { price, cost, fee, profit, margin, steps: ["進貨價 NT$320 × 1.4 = NT$448", …], warn? }
 */
export function applyFormula(formula, { cost, platform } = {}) {
  const c = Math.max(0, Number(cost) || 0);
  const f = formula || DEFAULT_FORMULAS[0];
  const steps = [];
  let base;
  if (f.mode === "plus") {
    base = c + f.value;
    steps.push(`進貨價 ${nt(c)} ＋ ${nt(f.value)} = ${nt(base)}`);
  } else if (f.mode === "margin") {
    const m = Math.min(95, Math.max(0, f.value)) / 100;
    base = c / (1 - m);
    steps.push(`進貨價 ${nt(c)} ÷ (1 − ${f.value}%) = ${nt(base)}（售價的 ${f.value}% 是利潤）`);
  } else {
    base = c * f.value;
    steps.push(`進貨價 ${nt(c)} × ${f.value} = ${nt(base)}`);
  }
  if (f.minProfit && base - c < f.minProfit) {
    base = c + f.minProfit;
    steps.push(`每個至少要賺 ${nt(f.minProfit)} → ${nt(base)}`);
  }
  const pct = platform ? Math.max(0, Number(platform.feePct) || 0) : 0;
  const fix = platform ? Math.max(0, Number(platform.feeFix) || 0) : 0;
  let raw = base;
  if (pct || fix) {
    raw = (base + fix) / (1 - Math.min(90, pct) / 100);
    steps.push(`${platform.name}手續費 ${pct}%${fix ? ` ＋ ${nt(fix)}` : ""}，把它補回去 → ${nt(raw)}`);
  }
  const price = roundPrice(raw, f.round);
  if (price !== Math.round(raw) || f.round !== "none") steps.push(`${ROUNDS[f.round]?.name || "取整數"} → ${nt(price)}`);
  return finish(price, c, platform, steps);
}

/** 已經有售價（例如自己改的價），算手續費和利潤 */
export function profitAt(price, { cost, platform } = {}) {
  return finish(Math.max(0, Math.round(Number(price) || 0)), Math.max(0, Number(cost) || 0), platform, [`你自己訂的售價 ${nt(price)}`]);
}

function finish(price, cost, platform, steps) {
  const pct = platform ? Math.max(0, Number(platform.feePct) || 0) : 0;
  const fix = platform ? Math.max(0, Number(platform.feeFix) || 0) : 0;
  const fee = Math.round((price * pct) / 100 + fix);
  const profit = price - fee - cost;
  const margin = price > 0 ? profit / price : 0;
  const out = { price, cost, fee, profit, margin, steps };
  if (profit <= 0) out.warn = "這樣賣會賠錢，調高倍率或加價";
  else if (margin < 0.15) out.warn = `利潤只有 ${Math.round(margin * 100)}%，扣掉包材和時間可能不划算`;
  return out;
}
