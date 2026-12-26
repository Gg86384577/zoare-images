// ZOARÉ 調度台 — 有一站卡住的時候，bot 自己互相幫忙：看是哪一種問題，找對的 bot（優先找另一家 AI 的）一起解決
//
// 找不到人幫、試了 MAX_TRY 次還是不行，才會停下來找老闆；你關掉的功能不會被叫去幫忙。
// 這裡只決定「找誰、怎麼做、解決之後記住什麼」，不碰畫面、不存東西；真的動手的是 console.js 的 advance。
// 解決過的做法會記進共用記憶（memory.js），下次遇到同一種，直接照著做、快一半。

import { getModule, handOf } from "./dispatch.js";
import { botOf, whoDoes } from "./crew.js";

export const MAX_TRY = 3;

/* re 看到什麼字就是這一種｜who 找哪些功能來幫、各自怎麼幫（最對口的排前面）｜done 解決之後寫什麼｜learn 記進共用記憶的那一句 */
const CASES = [
  { id: "said", re: /^你退回了/, self: "照你的意見改", done: "照你的意見改好了", minutes: 8 },
  { id: "count", re: /箱數|件數|數量|對不上|短少|缺件|少了|少\s*\d/, who: { vendor: "拿叫貨單跟廠商核對", archive: "翻出叫貨單，一箱一箱對", order: "看少的是哪幾張訂單的貨" }, done: "核對過了，照實際到的先做，少的請廠商補",
    learn: "到貨數量對不上：先拿叫貨單跟廠商核對，照實際到的先做，少的請廠商補" },
  { id: "picture", re: /圖|比例|尺寸|解析度|檔案太大|格式/, who: { poster: "把圖重新裁成平台要的大小", catalog: "換一張大小對的商品圖" }, done: "圖換成對的大小了",
    learn: "平台說圖不合：照那個平台要的比例重裁一張，不要硬放大" },
  { id: "words", re: /文案|違規|敏感|被擋|被退|字數|太長/, who: { copy: "改掉被擋的那幾個字", cs: "換成客人平常的講法" }, done: "被擋的字換掉了",
    learn: "貼文被平台擋：找出被擋的字換個說法，再發一次" },
  { id: "missing", re: /找不到|查不到|沒有資料|缺資料|不知道|不確定/, who: { archive: "去專案裡找上次的紀錄", report: "從報表裡把那筆資料翻出來", order: "從訂單裡找那筆資料" }, done: "在專案裡找到了，補上去",
    learn: "資料找不到：先去同一個專案找上次的紀錄，再問別的 bot" },
  { id: "link", re: /連不上|連線|逾時|沒回應|登入|失敗|斷/, who: { patrol: "換一條路再試一次", archive: "先把做好的存起來，再重新連一次" }, done: "換一條路，通了",
    learn: "平台連不上：先等五分鐘，換一條路再試，還是不行才停" },
];
const TOGETHER = "一起看是哪裡出問題，換個做法";
const ANY = { id: "other", who: { archive: TOGETHER, report: TOGETHER, cs: TOGETHER, vendor: TOGETHER }, done: "換了做法，可以繼續了", learn: "" };
const kindOf = (why) => CASES.find((c) => c.re.test(why || "")) || ANY;

/**
 * 這一站卡住了，找誰來幫、怎麼做。step＝卡住的那一站（why 為什麼卡住、tries 來試過的功能）；
 * on＝功能有沒有開著、busy＝正在忙的功能、solved＝這一種解決過幾次。
 * 回傳 { id, who, how, done, learn, minutes, again }；都試過了、或沒有人能幫 → null（要老闆看）；能幫的都在忙 → { wait: true }
 */
export function helpFor(step, { on = {}, busy = new Set(), solved = {} } = {}) {
  const c = kindOf(step.why), tries = step.tries || [];
  if (tries.length >= MAX_TRY) return null;
  const again = (solved[c.id] || 0) > 0 && !!c.learn, minutes = Math.round((c.minutes || 12) / (again ? 2 : 1));
  const job = (who) => { const how = c.self || c.who[who] || TOGETHER; return { id: c.id, who, how: again ? `照上次的做法，${how}` : how, done: c.done, learn: c.learn || "", minutes, again }; };
  if (c.self) return busy.has(handOf(step)) ? { wait: true } : tries.includes(step.module) ? null : job(step.module);
  const home = whoDoes(step), can = (id) => id !== step.module && !tries.includes(id) && !!getModule(id) && on[id] !== false && botOf(id)?.id !== home?.id;
  const mine = Object.keys(c.who), fit = [...new Set([...mine, ...Object.keys(ANY.who)])].filter(can);
  if (!fit.length) return null;
  const free = fit.filter((id) => !busy.has(id));
  if (!free.length) return { wait: true };
  // 對口的那幾個裡面，先找另一家 AI 的：換個腦袋看，比較容易解開
  const best = free.filter((id) => mine.includes(id)), other = (id) => botOf(id)?.ai !== home?.ai;
  return job(best.find(other) || best[0] || free.find(other) || free[0]);
}
