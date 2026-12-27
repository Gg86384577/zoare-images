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
  if (item.own) return "own";                      // 小賣家自己的商品：售價他自己填，不走貨源對照表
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
  // 公式的數字只讀一次、一定當數字用：壞掉的值（空的、文字、負的）不能算出負的售價或 NaN
  let v = Number(f.value);
  if (f.mode === "plus") v = Number.isFinite(v) ? Math.max(0, v) : 0;
  else if (f.mode === "margin") v = Number.isFinite(v) ? Math.min(95, Math.max(0, v)) : 0;
  else v = Number.isFinite(v) ? Math.max(1, v) : 1;
  const least = Number(f.minProfit) > 0 ? Number(f.minProfit) : 0;
  const pct = platform ? Math.max(0, Number(platform.feePct) || 0) : 0;
  const fix = platform ? Math.max(0, Number(platform.feeFix) || 0) : 0;
  const keep = 1 - Math.min(90, pct) / 100;          // 扣掉平台抽成後，售價還剩幾成
  const how = ROUNDS[f.round] && f.round !== "none" ? f.round : "none";      // 尾數怎麼收
  const steps = [];
  let raw;
  if (f.mode === "margin" && (pct || fix)) {
    // 目標利潤遇到有手續費的平台：利潤要是「客人付的售價」的幾 %，所以手續費和利潤一起從售價裡扣
    const share = keep - v / 100;
    const feeWord = `${platform.name}手續費 ${pct}%`;
    if (share >= 0.05) {
      raw = (c + fix) / share;
      steps.push(`${fix ? `（進貨價 ${nt(c)} ＋ 固定費用 ${nt(fix)}）` : `進貨價 ${nt(c)} `}÷ (1 − ${v}% − ${feeWord}) = ${nt(raw)}（扣掉手續費，售價的 ${v}% 是利潤）`);
    } else {
      // 手續費加利潤快要等於（或超過）售價，照算會變成天價或負的：最多算到進貨價的 20 倍
      raw = (c + fix) / 0.05;
      steps.push(`${feeWord}${fix ? ` ＋ ${nt(fix)}` : ""}，再留 ${v}% 利潤已經超過售價，改用算得出來的最高價 → ${nt(raw)}`);
    }
    if (least && raw * keep - fix - c < least) {
      raw = (c + least + fix) / keep;
      steps.push(`每個至少要賺 ${nt(least)} → ${nt(raw)}`);
    }
  } else {
    let base;
    if (f.mode === "plus") {
      base = c + v;
      steps.push(`進貨價 ${nt(c)} ＋ ${nt(v)} = ${nt(base)}`);
    } else if (f.mode === "margin") {
      base = c / (1 - v / 100);
      steps.push(`進貨價 ${nt(c)} ÷ (1 − ${v}%) = ${nt(base)}（售價的 ${v}% 是利潤）`);
    } else {
      base = c * v;
      steps.push(`進貨價 ${nt(c)} × ${v} = ${nt(base)}`);
    }
    if (least && base - c < least) {
      base = c + least;
      steps.push(`每個至少要賺 ${nt(least)} → ${nt(base)}`);
    }
    raw = base;
    if (pct || fix) {
      // 從「不收手續費的地方賣多少」（尾數收好的那個價錢）往上補：這樣扣掉手續費，賺的不會比在 LINE 賣少
      const plain = roundPrice(base, how);
      if (how !== "none") steps.push(`${ROUNDS[how].name} → ${nt(plain)}（不收手續費的地方賣這個價）`);
      raw = (plain + fix) / keep;
      steps.push(`${platform.name}手續費 ${pct}%${fix ? ` ＋ ${nt(fix)}` : ""}，把它補回去 → ${nt(raw)}`);
    }
  }
  const rounded = roundPrice(raw, how);
  const price = Number.isFinite(rounded) ? Math.max(0, rounded) : 0;
  // 「不調整」其實還是會把小數進位成整數，所以這一步叫「取整數」，不能寫「不調整」又改了數字
  if (how !== "none") steps.push(`${ROUNDS[how].name} → ${nt(price)}`);
  else if (price !== Math.round(raw)) steps.push(`取整數 → ${nt(price)}`);
  return finish(price, c, platform, steps);
}

/** 已經有售價（例如自己改的價），算手續費和利潤 */
export function profitAt(price, { cost, platform } = {}) {
  const p = Math.max(0, Math.round(Number(price) || 0));   // 壞掉的數字當 0，算式裡也不會印出 NaN
  return finish(p, Math.max(0, Number(cost) || 0), platform, [`你自己訂的售價 ${nt(p)}`]);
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
