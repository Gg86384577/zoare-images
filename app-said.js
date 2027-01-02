// 對 iPhone 內建的 Siri 交代事情：「嘿 Siri，交代事情」→ 捷徑聽寫 → 把那句話送到 /bot/siri/<鑰匙> → Siri 唸出這裡回的話。不用打開 QBI bot。
//
//   qb:said  { list: [{ i 代號, t 說了什麼, a 什麼時候, s, u 做到什麼時候算沒回報, r 成果或建議 }] }（最多 30 句，3 天）
//     s：new 還沒有人接｜run Claude 在做｜done 做好了｜phone 等老闆打開 QBI bot｜over 手機收走了、看過了
//
// 誰來做：叫得醒 Claude 就馬上叫它。要先問老闆的、要別家做的、「以後都…」這種規矩，留給手機：打開 QBI bot 的時候跟平常交代一樣分配、一樣會問。
import { read, put } from "./app-near.js";

const MIN = 60e3, HOUR = 60 * MIN, KEY = "qb:said";
export const SAID = { keep: 30, days: 3, text: 300, run: 40 * MIN, first: 4 * MIN };
const num = (x) => (Number.isFinite(x) ? x : 0), rows = (x) => (Array.isArray(x?.list) ? x.list.filter((y) => y && typeof y.i === "string" && typeof y.t === "string") : []);
const clean = (x, n) => [...String(x ?? "").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim()].slice(0, n).join("");

export const saidOf = async (env, now) => rows((await read(env, [KEY], now)).get(KEY));
const save = (env, list, now) => put(env, KEY, { list: list.filter((x) => now - num(x.a) < SAID.days * 24 * HOUR).slice(0, SAID.keep) }, SAID.days + 1, now);
const edit = async (env, i, fn, now) => { const list = await saidOf(env, now), x = list.find((y) => y.i === i); if (!x) return null; const y = fn(x); if (y !== x) await save(env, list.map((z) => (z === x ? y : z)), now); return y; };

/** 還沒有人接的、領走了一直沒回報的：第一句 */
export const openSaid = (list, now) => [...list].reverse().find((x) => x.s === "new" || (x.s === "run" && num(x.u) < now)) || null;
const RULE = /以後|往後|以后|往后|從現在開始|从现在开始|記住|记住|每天|每週|每周|每個月|每个月|每小時|每小时/, ASK = /做到哪|進度|进度|還有幾件|还有几件|等我(?:處理|处理|決定|决定|同意)|現在.{0,4}狀況|现在.{0,4}状况/;

/** 捷徑送來的那句話。POST 的 { text }、整段純文字，或網址上的 ?say= 都收 */
async function words(request, url) {
  let t = url.searchParams.get("say") || "";
  if (!t && request.method === "POST" && Number(request.headers.get("content-length") || 0) < 8000) {
    const body = (await request.text()).slice(0, 8000);
    try { const v = JSON.parse(body); t = typeof v === "string" ? v : v?.text ?? v?.say ?? ""; } catch { t = /^(?:text|say)=/.test(body) ? new URLSearchParams(body).get(/^text=/.test(body) ? "text" : "say") : body; }
  }
  return clean(t, SAID.text);
}
const speak = (text, status = 200) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/** state：app-bots.js 讀好的 { plan, log }；wake()：叫 Claude，回傳叫到了沒 */
export async function hearSiri(request, env, url, { now, state, wake }) {
  if (!["GET", "POST"].includes(request.method)) return speak("這樣不行", 405);
  const t = await words(request, url);
  if (!t) return speak("沒有聽到你說什麼，再說一次好嗎？");
  if (ASK.test(t) && [...t].length < 24) {
    const all = await state(), on = [...all.log.values()].filter((e) => e?.s === "run" && num(e.u) > now).length, ask = [...all.log.values()].filter((e) => e?.s === "ask").length, mine = (await saidOf(env, now)).filter((x) => x.s === "phone").length;
    return speak([on ? `有 ${on} 件正在做` : "現在沒有正在做的事", ask + mine ? `${ask + mine} 件在等你決定，打開 QBI bot 就看得到` : "沒有在等你決定的事"].join("，") + "。");
  }
  const list = await saidOf(env, now), twice = list.find((x) => x.t === t && now - num(x.a) < 2 * MIN);
  if (twice) return speak("這句剛剛收到了，不用再說一次。");
  const rule = RULE.test(t), row = { i: now.toString(36) + Math.floor(Math.random() * 1296).toString(36).padStart(2, "0"), t, a: now, s: rule ? "phone" : "new" };
  await save(env, [row, ...list], now);
  if (rule) return speak(`收到：${t}。打開 QBI bot 就會記住、排好。`);
  const ok = await wake();
  return speak(ok ? `收到：${t}。Claude 現在去做，做好會通知你。` : `收到：${t}。先排好了，打開 QBI bot 就會派人去做。`);
}

/** Claude 領走一句 */
export async function takeSaid(env, now, know = []) {
  const x = openSaid(await saidOf(env, now), now);
  if (!x) return "";
  const again = x.s === "run";
  await edit(env, x.i, (y) => ({ ...y, s: "run", u: now + SAID.run }), now);
  return ["老闆剛剛用 Siri 交代的", `工作代號：say:${x.i}`, "", `老闆說：「${x.t}」`, "（用講的，可能有同音字，照意思看）",
    ...(again ? ["注意：這一句你之前領走過，沒有收到回報。先看是不是做過了，做過就直接回報。"] : []), ...know, "",
    "你自己做得來、收得回來的（查資料、整理、寫東西）：現在就做完，用 report 回報，state 填 done，text 直接寫成果。",
    "下面這幾種先不要做，state 填 ask，text 寫你建議怎麼做：付款、下單、群發、刪東西、要傳給客人或發文的、要別家 AI 做的（宣傳圖、海巡）、聽不懂的。他打開 QBI bot 就會照平常的方式分配、問他同意。",
    "做不了就填 stuck，說缺什麼。"].join("\n");
}
/** Claude 回報。回傳 { say 跟它說的, news 要通知老闆的 }；不是這一種的代號回 null */
export async function saidReport(env, job, state, text, now) {
  const m = /^say:([0-9a-z]{6,16})$/.exec(job);
  if (!m) return null;
  let was = "";
  const x = await edit(env, m[1], (y) => { was = y.s; return y.s === "run" ? { ...y, s: state === "done" ? "done" : "phone", r: clean(text, 1500), e: now } : y; }, now);
  if (!x) return { say: "找不到這一句，不用再做了。" };
  if (was !== "run") return { say: was === "over" ? "老闆已經在手機上接手了，不用再做。" : "這一句剛剛就回報過了。" };
  const short = (s, n) => ([...s].length > n ? [...s].slice(0, n - 1).join("") + "…" : s), what = short(x.t, 60);
  return state === "done" ? { say: "收到，記下來了。", news: { head: `✅ 做好了：${what}`, text: short(String(text).trim(), 600) } }
    : { say: "收到，已經拿去給老闆看。現在先不要做。", news: { head: `🙋 要你看一下：${what}`, text: short(String(text).trim(), 400), open: true } };
}

/** 給手機看的。Claude 馬上會來拿的（剛說、叫得醒它）先不給手機，才不會兩邊都做 */
export const saidState = (list, now, awake) => list.filter((x) => x.s === "phone" || x.s === "done" || (x.s === "new" && !(awake && now - num(x.a) < SAID.first)) || (x.s === "run" && num(x.u) < now)).map(({ i, t, a, s, r }) => ({ i, t, a, s: s === "done" ? "done" : "todo", ...(r ? { r } : {}) })).reverse();
/** 手機收走了。只回真的收到的那幾句：兩支手機同時打開，也只有一支會做 */
export async function saidGone(env, ids, now) {
  const list = await saidOf(env, now), mine = list.filter((x) => ids.includes(x.i) && (["phone", "done", "new"].includes(x.s) || (x.s === "run" && num(x.u) < now)));
  if (mine.length) await save(env, list.map((x) => (mine.includes(x) ? { ...x, s: "over" } : x)), now);
  return mine.map((x) => x.i);
}
