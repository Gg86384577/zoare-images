// ZOARÉ 調度台 — 用講的交代：聽到一句話之後的事（純邏輯：不碰畫面，也不存任何東西）
//
//   cleanSay、sayFromUrl  外面帶進來的字先洗乾淨：一律當純文字、限長度、拿掉看不見的控制字元
//   understand            先看懂、不動手。跟打字交代（data/console.js 的 give）同一套規則，但什麼都不存；
//                         按了「照這樣做」才真的 give。所以取消不會留下東西，外面的連結也不能偷偷存規則或開始做事。
//                         （測試會拿一堆句子跟 give 比，兩邊不一樣就會抓到）
//   readBack              把看懂的事說回來：大字一句、幾個重點、唸出來的整段
//   sayAddress            iPhone 捷徑要貼的網址

import { getModule, matchModules, detectSkill, splitSay, justPolite, planTask, stepsFor, applySkills, parseRecur, recurJob, nextRun, schedule, treeOf, effectHint, MIN, DAY } from "./dispatch.js";
import { stagesOf } from "./stages.js";
import { chiefName, teamOf, teamCount } from "./crew.js";
import { dur } from "../core/format.js";

export const SAY_MAX = 300;             // 一次最多幾個字，跟打字的上限一樣

/* ------------------------------------------------------------------ 外面帶進來的字 */

/** 洗乾淨：換行當句號；看不見的控制字元（包含會把字倒過來排的那種）拿掉；太長就切掉 */
export function cleanSay(text) {
  const t = String(text ?? "").normalize("NFC")
    .replace(/\s*[\r\n\u2028\u2029]+\s*/g, "。").replace(/\s+/g, " ").replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}]/gu, "")
    .replace(/。{2,}/g, "。").replace(/^[\s。，,、；;.]+/, "");
  return [...t].slice(0, SAY_MAX).join("").replace(/[\s。]+$/, "");
}

/** 網址裡的 %E6%96%87 換回字。有缺角的（網址被切斷）留下還看得懂的；「+1」的加號留著，其他的加號是空格 */
function decode(s) {
  const once = (x) => x.replace(/(?:%[0-9a-f]{2})+(?:%[0-9a-f]?$)?/gi, (run) => new TextDecoder().decode(Uint8Array.from(run.match(/[0-9a-f]{2}/gi), (h) => parseInt(h, 16))).replace(/\uFFFD/g, ""));
  const out = once(s.replace(/\+(?!\d)/g, " "));
  return /(?:%[0-9a-f]{2}){3}/i.test(out) ? once(out) : out;      // 有的捷徑會編碼兩次
}

/**
 * 網址裡有沒有帶一句話。兩種寫法都認：
 *   index.html#console?say=…   say= 後面全部都是那句話（這種不會送到網站主機，建議用這種）
 *   index.html?say=…#console
 * 有的話回傳 { text, clean }：洗乾淨的那句話、把它拿掉之後的網址；沒有就是 null
 */
export function sayFromUrl(href) {
  const [front, ...tail] = String(href || "").split("#");
  const hash = tail.join("#"), inHash = /^([^?&]*)[?&]say=([^]*)$/i.exec(hash);
  const [path, query = ""] = front.split(/\?([^]*)/);
  const pairs = query.split("&").filter(Boolean), isSay = (p) => /^say=/i.test(p);
  const inQuery = pairs.find(isSay);
  if (!inHash && inQuery == null) return null;
  const rest = pairs.filter((p) => !isSay(p)).join("&"), at = inHash ? inHash[1] : hash;
  return { text: cleanSay(decode(inHash ? inHash[2] : inQuery.slice(4))), clean: path + (rest ? "?" + rest : "") + (at ? "#" + at : "") };
}

/** iPhone 捷徑要打開的網址，後面接你說的話。why 有東西＝這個網址不能拿去用：frame 在預覽框裡｜local 只在這台電腦上 */
export function sayAddress(loc, inFrame = false) {
  const host = loc?.hostname || "";
  const local = loc?.protocol !== "https:" || !host || /^(?:localhost|127\.|10\.|192\.168\.|\[)|\.local$/i.test(host);
  return { url: `${loc?.origin || ""}${loc?.pathname || ""}#console?say=`, why: inFrame ? "frame" : local ? "local" : "" };
}

/* ------------------------------------------------------------------ 這句話像什麼 */

/** 這句話聽不聽得懂（跟打字那一頁同一個標準）：太短、只有符號、同一個字一直重複、或沒有中文又沒提到任何模組 → 聽不懂 */
export function makesSense(text) {
  const core = String(text || "").replace(/[\s\p{P}\p{S}\d]/gu, "");
  if (core.length < 2 || /^(.)\1+$/u.test(core)) return false;
  return /\p{Script=Han}/u.test(core) || matchModules(text).length > 0 || !!detectSkill(text);
}

const TIME_WORD = "以後|往後|每天|每週|每個?月|今天|今晚|明天|明早|明晚|後天|凌晨|早上|上午|中午|下午|傍晚|晚上|等一下|待會|(?:\\d{1,2}|[一二兩三四五六七八九十]{1,3})\\s*點半?";
const CUT = new RegExp(`(?:然後|還有|順便|接著|另外|而且|或者?|跟|和|把|幫我|幫忙|麻煩你?|先|再|因為|所以|如果|要是|給|(?:發|寄|送|傳|貼|放|改|加|丟)到|[、，,])$|^(?:幫我)?把(?:這週|這批|今天|昨天)?的?(?:新品|貨|圖|商品|訂單)$|^(?:${TIME_WORD}|的|[\\s，,])+$`);
/** 只說了一半：停在「把、然後、發到」後面，只說了「把新品」，或只說了時間 */
export const seemsCut = (text) => CUT.test(String(text || "").trim());

const POLITE_ASK = /^(?:你|妳)?(?:可不可以|能不能|可以|可否|方便|能)/;
const PLEASE = /幫我|幫忙|麻煩|拜託|一下|然後|順便|^\s*(?:請|把|去|叫|跟|給|查|看|問|找|確認|通知|提醒)/;      // 一定是在叫人做事
const START = /^\s*(?:再|先|要|做|寫|發|寄|回|算|整理|更新|準備|上架|下架|記)/;                              // 動詞開頭：「發一篇文」是交代，「發文了沒」是在問
const ASKING = /[?？]\s*$|(?:嗎|呢)[\s。.]*$|(?:了|好|完|過)沒有?[\s。.]*$|什麼|哪[些裡個一位]|到哪|誰|幾[點個件張筆天位]|多少|多久|為什麼|怎麼|是不是|有沒有|進度/;
const IS_DONE = /(?:了|好|完|過)(?:沒有?|嗎)[\s?？。.]*$/;
/** 是在問事情，不是叫人去做（「可以幫我查訂單嗎」是客氣的交代，不算問） */
export function isQuestion(text) {
  const t = String(text || "").replace(POLITE_ASK, "");
  return ASKING.test(text) && !PLEASE.test(t) && (IS_DONE.test(t) || !START.test(t));
}

const ABOUT_DESK = /(?:做|忙|弄|處理|進行)到哪|進度|(?:等|要)我(?!們)|在(?:忙|做)什麼|卡住|幾件事|做完了?幾|還有(?:什麼|哪些)事/;
const LOOKS_UP = new Set(["order", "recon", "report", "member", "stock"]);      // 本來就是去查、去對的：問「好了沒」就是叫它去查
/**
 * 在問調度員，不是要交代事情：desk 問現在做得怎麼樣（「做到哪了」「文案好了沒」）｜other 問別的（「現在幾點」）｜"" 不是在問
 * 「今天有幾張訂單？」這種查得到的，照樣是一件事：派人去查
 */
function asksChief(text) {
  if (!isQuestion(text)) return "";
  const mods = matchModules(text.replace(/(?:做|忙|弄|處理|進行)到哪了?/g, ""));
  if (!mods.length) return ABOUT_DESK.test(text) || IS_DONE.test(text) ? "desk" : "other";
  return IS_DONE.test(text) && mods.some((m) => !LOOKS_UP.has(m)) ? "desk" : "";
}

/* ------------------------------------------------------------------ 看懂，但先不動手 */

const sameSkill = (a, b) => (a.when || "每次") === (b.when || "每次") && a.then === b.then && (a.scope || []).join() === (b.scope || []).join();
const sameRule = (a, b) => !!a && !!b && a.kind === b.kind && a.at === b.at && (a.days || []).join() === (b.days || []).join() && (a.day || 0) === (b.day || 0);

/** 聽不出要交給誰、他自己指定了：換成那個功能，再套一次規則（跟 console.js 的 reassign 一樣） */
function handTo(task, moduleId, skills, now) {
  const [old] = task.steps, steps = stepsFor([moduleId], task.raw), [s] = steps;
  if (task.startAt > now && (old.notBefore >= task.startAt || s.gate || getModule(moduleId).out)) s.notBefore = task.startAt;
  return { ...task, steps, applied: applySkills(steps, skills, task.raw, { now }).applied };
}

/**
 * 看懂一句話。state＝調度台現在的狀態（desk.get()）。
 * asJob＝他說了「這是要交代的事」，就不當成問題；pick＝聽不出要交給誰的時候，他指定的功能。
 * 回傳 { kind, text, skills, task, ask, lookup }
 *   kind   job 要做的事（可能順便有規則）｜rule 只有規則｜unsure 聽不出要交給誰｜ask 在問我｜huh 聽不懂
 *   skills 聽到的規則，again＝本來就記著了；task 分配好的草稿（還沒存），already＝這個固定排程本來就有
 */
export function understand(text, state, now, { asJob = false, pick = "" } = {}) {
  const raw = cleanSay(text);
  const out = { kind: "huh", text: raw, skills: [], task: null, ask: "", lookup: false };
  if (!makesSense(raw)) return out;

  // 規則歸規則、要做的事歸要做的事；規則先假裝存好，這件事才套得到
  const found = [], rest = [];
  for (const p of splitSay(raw)) { const k = detectSkill(p); if (k) found.push(k); else rest.push(p); }
  const todo = found.length ? rest.filter((p) => !justPolite(p)) : rest;
  let skills = state.skills || [], seq = skills.reduce((n, k) => Math.max(n, k.seq || 0), 0);
  for (const k of found) {
    const old = skills.find((x) => sameSkill(x, k));
    const kept = old ? { ...old, on: true, at: now, seq: ++seq } : { id: `say${seq + 1}`, ...k, at: now, seq: ++seq, on: true, uses: 0 };
    skills = old ? skills.map((x) => (x.id === old.id ? kept : x)) : [kept, ...skills];
    out.skills.push({ ...kept, again: !!old });
  }
  const recurText = found.map((k) => k.raw).find((r) => parseRecur(r) && matchModules(r).length);
  const job = todo.join("，") || recurText || "";
  if (job.length >= 3) {
    const p = planTask(job, { skills, modulesOn: state.modulesOn, now, window: state.settings.window });
    out.task = { id: "say", kind: p.kind, title: p.title, raw: job, at: now, due: p.due, priority: p.priority, steps: p.steps, state: "draft", applied: p.applied, why: p.why, recur: p.recur, startAt: p.startAt };
    const old = p.recur && (state.recurring || []).find((x) => sameRule(x.rule, p.recur) && recurJob(x.text) === recurJob(job));
    if (old) out.task.already = old.on === false ? "off" : "on";
  }

  const known = out.task && matchModules(out.task.raw).length > 0;
  out.ask = !asJob && out.task && !out.skills.length ? asksChief(raw) : "";
  out.lookup = !!known && !out.ask && isQuestion(raw);
  out.kind = out.ask ? "ask" : out.task ? (known ? "job" : "unsure") : out.skills.length ? "rule" : "huh";
  if (out.kind === "unsure" && getModule(pick)) { out.task = handTo(out.task, pick, skills, now); out.kind = "job"; }
  return out;
}

/* ------------------------------------------------------------------ 說回來 */

const dayDiff = (t, now) => Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / DAY);
const partOfDay = (h) => (h < 5 ? "凌晨" : h < 12 ? "早上" : h < 13 ? "中午" : h < 18 ? "下午" : "晚上");
const oclock = (h, m) => `${partOfDay(h)} ${h % 12 || 12} 點${m === 30 ? "半" : m ? ` ${m} 分` : ""}`;
/** 用說的時間：「下午 3 點 10 分」「明天早上 9 點」「12 月 25 號晚上 8 點半」 */
export function sayTime(t, now) {
  const d = new Date(t), n = dayDiff(t, now);
  return `${n === 0 ? "" : n === 1 ? "明天" : n === 2 ? "後天" : `${d.getMonth() + 1} 月 ${d.getDate()} 號`}${oclock(d.getHours(), d.getMinutes())}`;
}
/** 用說的固定時間：「每天早上 9 點」「每週二、五中午 12 點」 */
function sayRule(rule) {
  const [h, m] = rule.at.split(":").map(Number);
  const every = rule.kind === "weekly" ? `每週${(rule.days || [1]).map((d) => "日一二三四五六"[d]).join("、")}` : rule.kind === "monthly" ? `每月 ${rule.day || 1} 號` : "每天";
  return `${every}${oclock(h, m)}`;
}

/** 他說的「先問我」，換調度員唸回去就是「先問你」 */
const toYou = (text) => String(text || "").replace(/我(?!們)/g, "你");
/** 一條規則：「以後新品，先給你看過再發」 */
function sayRuleOf(k) {
  const then = toYou(k.then).replace(/^都/, "");
  return k.when && k.when !== "每次" ? `以後${toYou(k.when)}，${then}` : /^(?:以後|往後|每)/.test(then) ? then : `以後都${then}`;
}

/** 做什麼、照什麼順序：「先寫文案，同時做宣傳圖，都好了再發到 IG」。要等到某個時間的，時間寫在那一段前面（固定排程開頭就說過時間了，不用） */
function sayOrder({ steps, recur }, now) {
  const stages = stagesOf(steps).map((st) => st.map((i) => steps[i]));
  let told = 0;
  return stages.map((st, i) => {
    const wait = (!recur && st.map((s) => s.notBefore || 0).find((t) => t > now && t !== told)) || 0;
    if (wait) told = wait;
    const link = stages.length === 1 ? "" : i === 0 ? "先" : i === 1 || (!wait && stages[i - 1].length > 1) ? "再" : i === stages.length - 1 ? "最後" : "接著";
    const ready = i > 0 && !wait && stages[i - 1].length > 1 ? "都好了" : "";
    return `${wait ? sayTime(wait, now) : ready}${link}${st[0].text}${st.length > 1 ? `，同時${st.slice(1).map((s) => s.text).join("、")}` : ""}`;
  }).join("，");
}

/** 派誰去：只有一個、又有自己名字的就叫名字；不然說幾個、是哪一家的 */
function sayTeam(task) {
  const n = teamCount(task), [{ bot, ai }] = teamOf(task);
  const name = (/^\w/.test(bot.name) ? " " : "") + bot.name + (/\w$/.test(bot.name) ? " " : "");      // 英文名字前後空一格，中文名字不用
  if (n.total === 1) return task.steps.some((s) => getModule(s.module).name === bot.name) ? `派 1 個 bot，是 ${ai.name} 的` : `派 ${ai.name} 的${name}去做`;
  return n.byAi.length === 1 ? `派 ${n.total} 個 bot，都是 ${n.byAi[0].ai.name} 的` : `派 ${n.total} 個 bot，${n.byAi.map((x) => `${x.ai.name} ${x.n} 個`).join("、")}`;
}

/** 哪些事會停下來先問他：不能反悔的說「一定」 */
function sayAsks(task) {
  const names = (hard) => [...new Set(task.steps.filter((s) => s.gate && !!s.gate.hard === hard).map((s) => s.gate.text))];
  const hard = names(true), soft = names(false).filter((x) => !hard.includes(x));
  const list = (xs) => (xs.length > 1 ? xs.map((x) => `「${x}」`).join("") : xs[0]);
  return [hard.length ? `${list(hard)}之前，一定先問你` : "", soft.length ? `${list(soft)}之前，會先問你` : ""].filter(Boolean);
}

/** 什麼時候好（照現在排隊的情況算）：{ at, late 晚幾分鐘, off 關著的模組 }；固定排程是下一次什麼時候開始 */
function timing(task, state, now) {
  const off = [...new Set(task.steps.filter((s) => state.modulesOn?.[s.module] === false).map((s) => getModule(s.module).name))];
  if (task.recur) return { at: nextRun(task.recur, now), late: 0, off };
  const p = schedule([{ ...task, state: "queued" }, ...state.tasks], { now, windows: { out: state.settings.window }, modulesOn: state.modulesOn });
  const at = p.eta[task.id] || now;
  return { at, late: Math.max(0, Math.round((at - (task.due || at)) / MIN)), off };
}

/** 現在調度台怎麼樣 */
function deskNow(state, now) {
  const n = treeOf(state, { now }).summary, busy = n.running + n.queued;
  const open = [n.waiting ? `${n.waiting} 件事在等你同意` : "", n.stuck ? `${n.stuck} 件卡住了` : "", busy ? `${busy} 件在做` : ""].filter(Boolean);
  return { text: `現在${open.length ? `有 ${open.join("，")}` : "沒有事情在做"}${n.doneToday ? `，今天做完 ${n.doneToday} 件` : ""}`, go: n.waiting + n.stuck ? "inbox" : busy ? "overview" : "" };
}
/** 他問的那種事做得怎麼樣（「文案好了沒」）：看最近交代的、有這一站的那件 */
function stepNow(mods, state, now) {
  const has = (t) => t.steps.find((s) => mods.includes(s.module));
  const t = [...state.tasks].filter((x) => !["draft", "cancelled"].includes(x.state) && has(x)).sort((a, b) => (b.at || 0) - (a.at || 0))[0];
  if (!t) return null;
  const s = has(t), name = getModule(s.module).name;
  const how = { done: "做好了", run: s.end ? `正在做，大約${sayTime(s.end, now)}好` : "正在做", wait: "在等你同意", stuck: "卡住了，要你看一下" }[s.state] || "還沒輪到";
  return { text: `${name}${how}`, note: `最近交代的：「${t.title}」`, taskId: t.id };
}

/**
 * 把看懂的事說回來。回傳
 *   title 大字那一句｜note 補一句小字｜rules 規則（[{ text, hint, again }]）｜say 唸出來的整段
 *   asks 會先問他的事（[文字]，hard＝有不能反悔的）｜when { at 幾點好, tone, stop 會停在哪, lateBy 會晚多久 }
 *   go 可以去哪裡看（inbox 有事等他｜overview 有事在做）｜taskId 他問的那件事
 */
export function readBack(u, state, now) {
  const me = chiefName();
  const rules = u.skills.map((k) => ({ text: sayRuleOf(k), hint: effectHint(k), again: k.again }));
  const told = rules.map((r) => r.text + (r.again ? "，這條本來就記著" : "")).join("；");
  const out = { title: "", note: "", rules, asks: [], hard: false, when: null, go: "", taskId: "", say: "" };
  // 唸的時候不唸引號；每一句後面都要有標點，聲音才會停頓
  const say = (...parts) => ({ ...out, say: parts.filter(Boolean).map((x) => x.replace(/[「」]/g, "").replace(/／/g, "或").replace(/[。.]*$/, (e) => (/[？?]$/.test(x) ? e : "。"))).join("") });

  if (u.kind === "huh") { out.title = "這句我聽不出要做什麼"; out.note = "直接說要做的事就好；想讓我記住規矩，就說「以後…都…」。"; return say(out.title, "再說一次好嗎？"); }
  if (u.kind === "ask") {
    const d = (u.ask === "desk" && stepNow(matchModules(u.text), state, now)) || deskNow(state, now);
    out.go = d.go || ""; out.taskId = d.taskId || "";
    out.title = u.ask === "desk" ? d.text : "這句比較像在問我";
    out.note = u.ask === "desk" ? d.note || "要派人去做的話，直接說要做什麼。" : `不是要交代的事，所以我沒有派人。${d.text}。`;
    return u.ask === "desk" ? say(d.text) : say("這句比較像在問我，不是要交代的事", d.text);
  }
  if (u.kind === "rule") {
    out.title = rules.length === 1 ? rules[0].text : `${rules.length} 條規矩，我都記住`;
    out.note = rules.length === 1 ? (rules[0].again ? "這條本來就記著了，按一下就照這條做。" : rules[0].hint) : "";
    return say(`${me}聽到了`, told, "要這樣記住嗎？");
  }
  if (u.kind === "unsure") {
    const keep = u.task.recur ? "排進固定排程" : "記下來";
    out.title = "這句我沒聽出要交給誰";
    out.note = `「${u.task.title}」可以先${keep}${u.task.recur ? `（${sayRule(u.task.recur)}）` : ""}，或你選一個來做。`;
    return say(told, out.title, `可以先${keep}，或是你選一個來做`);
  }

  const t = u.task, w = timing(t, state, now), order = sayOrder(t, now);
  out.asks = sayAsks(t); out.hard = t.steps.some((s) => s.gate?.hard);
  out.title = t.recur ? `${sayRule(t.recur)}，${order}` : u.lookup ? `我派人去看：${order}` : order;
  if (t.already) out.note = t.already === "on" ? "這個固定排程本來就有了，不會多排一次。" : "這個固定排程之前關掉了，會幫你重新打開。";
  const stop = w.off.length ? `${w.off.map((x) => `「${x}」`).join("")}現在關著，做到那裡會停下來` : "";
  const lateBy = w.late ? `會晚${dur(w.late).replace("約", "大約")}` : "";
  out.when = { at: w.at, tone: stop ? "need" : lateBy ? "late" : "", stop, lateBy };
  return say(`${me}聽到了`, told, out.title, sayTeam(t), ...out.asks,
    stop ? `不過${stop}` : t.recur ? `下一次是${sayTime(w.at, now)}` : `${out.asks.length ? "你馬上同意的話，" : ""}大約${sayTime(w.at, now)}做完${lateBy ? `，${lateBy}` : ""}`, "這樣可以嗎？");
}
