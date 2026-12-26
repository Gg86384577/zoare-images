// 還有幾張照片沒做過：0 張就不用裝去背的工具，兩分鐘收工。算法跟 cut.py 的 main 一樣：每一組做到夠了就停
/** wants＝want.mjs 列的；had＝上次的結果（app/media/week/list.json）；rules＝現在的規矩第幾版（改過的話，以前沒過的要再試） */
export function left(wants, had, rules) {
  const cuts = had?.cuts || {}, no = had?.rules === rules ? had?.no || {} : {}, todo = new Set();
  for (const w of wants) {
    const who = new Set();
    let good = 0;
    for (const it of w.items) {
      if (good >= w.need || (w.one && who.has(it.who))) continue;
      const c = cuts[it.id]?.[2] === it.key ? cuts[it.id] : null;
      if (!c) { if (no[it.id]?.[1] !== it.key) todo.add(it.id); continue; }
      if (!w.fit || (c[3] && c[0] / c[1] >= w.fit[0] && c[0] / c[1] <= w.fit[1])) { good += 1; who.add(it.who); }
    }
  }
  return todo.size;
}
