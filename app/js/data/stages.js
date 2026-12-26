// ZOARÉ 調度台 — 一件事裡，哪幾站可以同時做
//
// 大部分的站要一站接一站（查完訂單才能回客人）。但有些站彼此不用等：寫文案和做宣傳圖可以同時開工，
// 兩個都好了才發文；發到社群和群發給客人也是各送各的。這裡把一件事的站分成一段一段：
// 同一段裡的一起做，整段都做完，下一段才開始。
// 只看模組的順序、不看狀態，所以同一件事永遠分得一樣。

// 可以同時做的（兩兩一組，順序不拘）
const TOGETHER = new Set(["copy+poster", "blast+post", "report+stock", "gig+stock", "gig+report", "catalog+patrol", "copy+patrol", "patrol+poster"]);
const free = (a, b) => TOGETHER.has([a, b].sort().join("+"));

/** 把站分成一段一段：[[0], [1, 2], [3]]（數字是第幾站）。只把「排在一起、而且彼此都不用等」的放進同一段 */
export function stagesOf(steps) {
  const out = [];
  (steps || []).forEach((x, i) => {
    const last = out[out.length - 1];
    if (last && last.every((j) => free(steps[j].module, x.module))) last.push(i); else out.push([i]);
  });
  return out;
}

/** 現在輪到哪一段（第一段還沒全部做完的）裡還沒做完的站：[第幾站…]；全部做完回傳空的 */
export function activeOf(steps) {
  for (const stage of stagesOf(steps)) { const left = stage.filter((i) => steps[i].state !== "done"); if (left.length) return left; }
  return [];
}

/** 這一站前面那一段（要等它們做完才輪到這一站）；第一段回傳空的 */
export function beforeOf(steps, i) {
  const stages = stagesOf(steps), k = stages.findIndex((s) => s.includes(i));
  return k > 0 ? stages[k - 1] : [];
}
