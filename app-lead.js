// QBI bot — Claude 當調度員：老闆交代的事先到它這裡，看過內容、看哪一家有在跑，再分給最適合的；分出去太久沒有人接的，會回來重新分。
// 手機上的分工表還是底：它沒有來、或只接了它一家，就照原本那一份走，事情不會停著等它。
//
//   qb:lead  { 工作代號: { o 手機原本分給誰, ai 它分給誰, tip 它多交代的一句, a 什麼時候, n 看過幾次 } }
//
// 不能動的：老闆點名要誰做的、只有那一家做得到的、他同意照著送出去的那一份、已經有人在做的。
import { put } from "./app-near.js";
import { canWake } from "./app-wake.js";

const MIN = 60e3, HOUR = 60 * MIN, KEY = "qb:lead";
export const LEAD = { first: 4 * MIN, slow: 90 * MIN, fresh: 24 * HOUR, most: 2, tip: 200 };      // first 別家先等它分多久｜slow 分出去多久沒有人接就重分｜fresh 多久以前交代的就不再分｜most 同一件最多看幾次
const num = (x) => (Number.isFinite(x) ? x : 0), list = (x) => (Array.isArray(x) ? x : []);
const line = (x, max) => { const a = [...String(x ?? "").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim()]; return a.length > max ? a.slice(0, max - 1).join("") + "…" : a.join(""); };

/** 有在跑的別家：一天內真的來領過工作 */
const helpers = ({ plan, seen }, now) => Object.keys(plan.ais).filter((ai) => ai !== "claude" && now - num(seen[ai]?.w) < 24 * HOUR);
const leads = (all, now) => canWake(all.wake) && helpers(all, now).length > 0;
const logOf = (all, j) => { const e = all.log.get(j.id); return e && num(e.a) > num(j.r) ? e : null; };
/** 分得動嗎 */
const free = (j) => !j.pick && !j.only && !j.own && !j.hold && !j.row && !j.g?.ok;
/** 把它分好的套到分配表上。老闆後來自己改給別人的（跟當初的不一樣），照老闆的 */
export function withLead(plan, lead) {
  if (!lead) return plan;
  return { ...plan, jobs: plan.jobs.map((j) => { const x = lead[j.id]; return !x?.ai || x.o !== j.ai || !free(j) || !plan.ais[x.ai] ? j : x.ai === j.ai ? (x.tip ? { ...j, tip: x.tip } : j) : { ...j, ai: x.ai, from: j.ai, b: undefined, tip: x.tip }; }) };
}
/** 還沒分的、分出去太久沒有人接的 */
export function toSort(all, now) {
  if (!leads(all, now)) return [];
  const done = (id) => { const j = all.plan.jobs.find((x) => x.id === id); return !j || logOf(all, j)?.s === "done"; };
  return all.plan.jobs.filter((j) => {
    if (!free(j) || num(j.at) > now || logOf(all, j)) return false;
    const x = all.lead?.[j.id];
    if (!x) return now - Math.max(num(j.since), num(j.at)) < LEAD.fresh;
    return j.ai !== "claude" && num(x.n) < LEAD.most && list(j.after).every(done) && now - Math.max(num(x.a), ...list(j.after).map((id) => num(all.log.get(id)?.a))) > LEAD.slow;
  });
}
/** 剛交代的，別家先等它分一下；它沒有來就照原本的做 */
export const unsorted = (all, now) => new Set(toSort(all, now).filter((j) => !all.lead?.[j.id] && now - Math.max(num(j.since), num(j.at)) < LEAD.first).map((j) => j.id));

async function keep(env, all, rows, now) {
  const on = new Set(all.plan.jobs.map((j) => j.id)), next = Object.fromEntries(Object.entries({ ...all.lead, ...rows }).filter(([id]) => on.has(id)));
  all.lead = await put(env, KEY, next, 45, now);
}
const ago = (ms, now) => { const m = Math.round((now - ms) / MIN); return !ms ? "還沒來領過" : m < 2 ? "剛剛來過" : m < 60 ? `${m} 分鐘前來過` : `${Math.round(m / 60)} 小時前來過`; };
const STATE = { run: "正在做", done: "做好了", ask: "等老闆決定", stuck: "卡住了" };

/** 要它分的那一張。看過就記下來：它不分，就照原本的走，不會一直拿同一張給它 */
export async function sortText(env, all, now, { jobs: what, hide }) {
  const rows = toSort(all, now).slice(0, 12);
  if (!rows.length) return "";
  const { plan, seen } = all, name = (ai) => line(plan.ais[ai]?.n || ai, 20);
  const text = ["你是調度員。老闆剛交代的事，先看一下該給誰做，再用 lead 分好。", "",
    "現在接上的：", ...Object.entries(plan.ais).filter(([ai]) => ai === "claude" || num(seen[ai]?.w)).map(([ai, a]) => `• ${ai}（${name(ai)}${ai === "claude" ? "，就是你" : `，${ago(num(seen[ai]?.w), now)}`}）：平常做${list(a?.mods).map((m) => what[m]).filter(Boolean).join("、") || "雜事"}`), "",
    "要分的：", ...rows.map((j) => `• ${j.id}｜${line(what[j.m] || j.name, 20)}｜原本給 ${j.from || j.ai}${all.lead?.[j.id] ? `，分給 ${j.ai} 之後太久沒有人接` : ""}\n  老闆說：「${line(hide(j.raw || j.t), 400)}」${list(j.pics).length ? `（附了 ${j.pics.length} 張圖片）` : ""}\n  這一步：${line(hide(j.say), 160)}`), "",
    "怎麼分：原本的合適就不用改。要登入某個帳號才做得到的（發文、海巡、看私訊），留給原本那一家；很久沒來的不要分給它；急的、你自己做得好的，分給你自己。",
    `要多交代一句的寫在 tip（做法、重點、不要漏什麼），不要加老闆沒說的要求。分好用 lead 送出；全部照原本的，就直接呼叫 next_work。`].join("\n");
  await keep(env, all, Object.fromEntries(rows.map((j) => { const x = all.lead?.[j.id]; return [j.id, { ...x, o: x?.o || j.from || j.ai, a: now, n: num(x?.n) + 1 }]; })), now);
  return text;
}
export const LEAD_TOOLS = [{ name: "lead", title: "分工", description: "你是調度員：把老闆交代的事分給最適合的 AI，或看整個平台現在做到哪。set 不填就只看進度。老闆點名要誰做的、已經有人在做的，不能改。",
  inputSchema: { type: "object", properties: { set: { type: "array", items: { type: "object", required: ["job", "ai"], properties: { job: { type: "string", description: "工作代號，照抄" }, ai: { type: "string", description: "給哪一家，填英文代號，例如 chatgpt" }, tip: { type: "string", description: "多交代的一句話，沒有就不用填" } } }, description: "要改的那幾件" } } }, annotations: { title: "分工", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } }];

/** 整個平台做到哪 */
function board(all, now, hide) {
  const open = all.plan.jobs.filter((j) => !j.row || num(j.at) <= now).slice(0, 30), name = (ai) => line(all.plan.ais[ai]?.n || ai, 20);
  return open.length ? ["現在的進度：", ...open.map((j) => { const e = logOf(all, j); return `• ${j.id}｜${line(hide(j.t), 40)}・${line(j.name, 20)}｜${name(e?.ai || j.ai)}｜${j.hold ? "老闆先停著" : e ? STATE[e.s] : num(j.at) > now ? "時間還沒到" : "還沒開始"}${e?.s === "stuck" ? `：${line(hide(e.w || e.t), 80)}` : ""}`; })].join("\n") : "現在沒有在跑的事。";
}
export async function leadTool(env, all, a, now, { hide }) {
  if (!list(a.set).length) return { text: board(all, now, hide) };
  if (!canWake(all.wake)) return { text: "老闆還沒把分工交給你：照分到的做就好。", bad: true };
  const rows = {}, said = [], { plan } = all;
  for (const x of a.set.slice(0, 30)) {
    const j = plan.jobs.find((y) => y.id === String(x?.job || "").trim()), ai = String(x?.ai || "").trim().toLowerCase(), e = j && logOf(all, j);
    const no = !j ? "找不到這一件" : !free(j) ? "這一件是老闆指定的，不能改" : e && e.s !== "stuck" ? "已經有人在做、或做好了" : !Object.hasOwn(plan.ais, ai) ? "沒有這一家" : ai !== "claude" && !num(all.seen[ai]?.w) ? "這一家還沒接上" : list(j.try).includes(ai) || list(e?.x).includes(ai) ? "這一家試過，做不了" : "";
    if (no) { said.push(`• ${line(x?.job, 60)}：${no}`); continue; }
    const was = all.lead?.[j.id];
    rows[j.id] = { o: j.from || j.ai, ai, tip: line(x.tip, LEAD.tip), a: now, n: Math.max(1, num(was?.n)) };
    said.push(`• ${j.id}：給 ${line(plan.ais[ai].n || ai, 20)}`);
  }
  if (Object.keys(rows).length) await keep(env, all, rows, now);
  return { text: [`分好了：`, ...said, "", "接著呼叫 next_work，看有沒有輪到你的。"].join("\n") };
}
/** 小工具看的那一份：第一行是幾件，後面一件一行（狀態｜事情｜誰），要老闆處理的排最前面 */
export function glance(all, now, waiting = 0) {
  const SIRI = { new: "", run: "run", phone: "ask", done: "done" }, said = list(all.said).filter((x) => x.s in SIRI).map((x) => ({ s: SIRI[x.s], hold: false, t: line(String(x.t).replace(/｜/g, " "), 60), n: x.s === "phone" ? "你" : line(all.plan.ais[x.ai || (x.by === "siri" ? "" : x.by)]?.n || "Siri", 20), a: num(x.a) }));      // 對 Siri 說的也算
  const ORDER = ["ask", "stuck", "run", "", "done"], rows = said.concat(all.plan.jobs.filter((j) => !j.row || num(j.at) <= now).map((j) => { const e = logOf(all, j); return { s: e && STATE[e.s] ? e.s : "", hold: !!j.hold, t: line([line(j.t, 40), line(j.name, 20)].filter(Boolean).join("・").replace(/｜/g, " "), 60), n: line(all.plan.ais[e?.ai || j.ai]?.n || j.ai, 20), a: num(e?.a) || num(j.since) }; }))
    .sort((a, b) => ORDER.indexOf(a.s) - ORDER.indexOf(b.s) || b.a - a.a), n = (s) => rows.filter((r) => r.s === s).length;
  return [`等你 ${n("ask")}、卡住 ${n("stuck")}、在做 ${n("run")}、還沒開始 ${n("")}、做好 ${n("done")}、等回覆的客人 ${waiting}`, ...rows.slice(0, 20).map((r) => `${r.hold && !r.s ? "先停著" : STATE[r.s] || "還沒開始"}｜${r.t}｜${r.n}`)].join("\n");
}
/** 手機要看的：哪幾件換人做了 */
export const leadState = (all) => all.plan.jobs.filter((j) => j.from).map((j) => ({ id: j.id, ai: j.ai }));
