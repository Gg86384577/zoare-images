// ZOARÉ 調度台 — 用講的交代：聽到一句話之後的事（純邏輯：不碰畫面，也不存任何東西）
//
//   cleanSay、sayFromUrl  外面帶進來的字先洗乾淨：一律當純文字、限長度、拿掉看不見的控制字元
//   understand            先看懂、不動手。跟打字交代（data/handover.js）同一套規則，但什麼都不存；真的要做的時候才 handOver。
//                         alone＝不用他按，直接去做：話裡有「以後都…」「記住…」、只是開專案，或開著「自動執行」。
//                         別人傳來的連結永遠要他按（ask），所以連結不能偷偷存規則或開始做事。
//                         （測試會拿一堆句子跟真的交代比，兩邊不一樣就會抓到）
//   readBack              把看懂的事說回來：大字一句、幾個重點、唸出來的整段
//   sayAddress            iPhone 捷徑要貼的網址

import { getModule, matchModules, detectSkill, planTask, stepsFor, applySkills, parseRecur, sameRule, monthText, recurJob, nextRun, schedule, treeOf, effectHint, learn, autoRule, MIN, DAY, sortSay, alikeOf, switchAuto, ASKS, askedRule, kindNoun, kindStateOf, dateWord, bySelf, opensAt, everyText } from "./dispatch.js";
import { eitherOf } from "./aside.js";
import { stagesOf } from "./stages.js";
import { takeProjects, takeNotes, whereIs, getProject, PLACES, goneIn, placesToOpen, canOpen } from "./memory.js";
import { chiefName, teamOf, teamCount, takeDuty, dutySay, namedIn, matesByModule } from "./crew.js";
import { takeDaily, dailySay } from "./dailysay.js";
import { mindOf, lateMind } from "./mind.js";
import { isReal, twinOf } from "./console.js";
import { onceHere } from "./work.js";
import { dur } from "../core/format.js";
import { toHant } from "../core/hant.js";

export const SAY_MAX = 300;             // 一次最多幾個字，跟打字的上限一樣

/* ------------------------------------------------------------------ 外面帶進來的字 */

/** 洗乾淨：換行當句號；看不見的控制字元（包含會把字倒過來排的那種）拿掉；太長就切掉 */
export function cleanSay(text) {
  const t = toHant(String(text ?? "").normalize("NFC"))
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
 *   desk.html#say=…            say= 後面全部都是那句話（這種不會送到網站主機，建議用這種）
 *   desk.html#k=密碼&say=…      他自己的捷徑：k 是這台手機的密碼，對得上才算是他說的（對不對由 main-desk.js 看）
 *   desk.html?say=…
 * 有的話回傳 { text, key, clean }：洗乾淨的那句話、帶來的密碼、把它們拿掉之後的網址；沒有就是 null
 */
export function sayFromUrl(href) {
  const [front, ...tail] = String(href || "").split("#");
  const hash = tail.join("#"), inHash = /^(?:([^?&]*)[?&])?say=([^]*)$/i.exec(hash);
  const [path, query = ""] = front.split(/\?([^]*)/);
  const pairs = query.split("&").filter(Boolean), isSay = (p) => /^say=/i.test(p);
  const inQuery = pairs.find(isSay);
  if (!inHash && inQuery == null) return null;
  const lead = inHash?.[1] || "", key = /^k=([\w-]{8,64})$/.exec(lead)?.[1] || "";
  const rest = pairs.filter((p) => !isSay(p)).join("&"), at = key ? "" : inHash ? lead : hash;
  return { text: cleanSay(decode(inHash ? inHash[2] : inQuery.slice(4))), key, clean: path + (rest ? "?" + rest : "") + (at ? "#" + at : "") };
}

/** iPhone 捷徑要打開的網址，後面接你說的話。key＝這台手機的密碼（有帶才不用再按一次）。why 有東西＝這個網址不能拿去用：frame 在預覽框裡｜local 只在這台電腦上 */
export function sayAddress(loc, inFrame = false, key = "") {
  const host = loc?.hostname || "";
  const local = loc?.protocol !== "https:" || !host || /^(?:localhost|127\.|10\.|192\.168\.|\[)|\.local$/i.test(host);
  return { url: `${loc?.origin || ""}${loc?.pathname || ""}#${key ? `k=${key}&` : ""}say=`, why: inFrame ? "frame" : local ? "local" : "" };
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
const PLEASE = /幫我|幫忙|麻煩|拜託|一下|然後|順便|問看看|問問看?|打聽|查查看?|^\s*(?:請|把|去|叫|跟|給|查|看|問|找|確認|通知|提醒)/;      // 一定是在叫人做事
const START = /^\s*(?:再|先|要|做|寫|發|寄|回|算|整理|更新|準備|上架|下架|記)/;                              // 動詞開頭：「發一篇文」是交代，「發文了沒」是在問
const ASKING = /[?？]\s*$|(?:嗎|呢)[\s。.]*$|(?:了|好|完|過)沒有?[\s。.]*$|什麼|哪(?:[些裡個一位]|(?=[\s?？。.]*$))|到哪|誰|幾[點個件張筆天位]|多少|多久|為什麼|怎麼|是不是|有沒有|進度|幹(?:嘛|什麼)/;
const IS_DONE = /(?:了|好|完|過)(?:沒有?|嗎)[\s?？。.]*$/;
const ORDERS = /[，,。；;！!]\s*(?:就|再|先|那|你|妳)*(?:請|把|將|去|叫|跟|給|幫|查|找|回|報|傳|寄|發|送|改|通知|提醒|告訴)/;      // 「小美在問外套多少錢，把報價傳給她」：後半句是在叫人做事
const SO_FAR = /^(?:你|妳|現在|目前|事情|工作|任務|進度|都|大家)*(?:做|忙|弄|處理|進行|跑)?到(?:哪(?:了|裡|邊|一步)?|什麼程度|第幾步)(?:了)?[\s?？。]*$/;      // 「做到哪了」
/** 是在問事情，不是叫人去做（「可以幫我查訂單嗎」是客氣的交代，不算問） */
export function isQuestion(text) {
  const t = String(text || "").replace(POLITE_ASK, "");
  if (SO_FAR.test(t)) return true;
  return ASKING.test(text) && !PLEASE.test(t) && !ORDERS.test(t) && (IS_DONE.test(t) || !START.test(t));
}

const ABOUT_DESK = /(?:做|忙|弄|處理|進行|寫|畫|整理|準備)到哪|進度|(?:等|要)我(?!們)|在(?:忙|做|跑|處理|幹)(?:什麼|嘛|哪)|卡住|(?:幾|多少)[件事]|做完了?幾|(?:什麼|哪些)(?:工作|任務|事)|(?:做|忙|完成|處理)了(?:什麼|哪些|幾|多少)|(?:目前|現在|今天|今日|整體)(?:的)?(?:工作)?(?:狀況|情況|情形|狀態)|(?:誰|哪[個隻幾些](?:\s*bot)?)[^，,]{0,6}在(?:忙|做|跑|工作)/i;
const LOOKS_UP = new Set(["order", "recon", "report", "member", "stock"]);      // 本來就是去查、去對的：問「好了沒」就是叫它去查
/**
 * 在問調度員，不是要交代事情：desk 問現在做得怎麼樣（「做到哪了」「文案好了沒」）｜other 問別的（「現在幾點」「昨天的貼文在哪」）｜"" 不是在問
 * 「今天有幾張訂單？」這種查得到的，照樣是一件事：派人去查。要寫、要發、要寄的不會因為一句問話就開始做，開著自動執行也一樣
 */
const WHETHER = /(要不要|該不該|能不能|可不可以|好不好|是不是|退不退|發不發|付不付|叫不叫|刪不刪|寄不寄|做不做|買不買|訂不訂)/, TELLING = /幫我|幫忙|麻煩|拜託|問(?:一下|看看|問看|他|她|小|客人|廠商)|確認|再說|再看|^(?:你|妳)?(?:能不能|可不可以|要不要)(?:幫|替|先|把|去|跟|給|現在|馬上|直接)/;
/** 「今天要不要群發」「這些照片要刪掉還是留著」：要他拿主意，不是要派人做 */
const undecided = (text) => !ORDERS.test(text) && (eitherOf(text) || (WHETHER.test(text) && !TELLING.test(text)));
export function asksChief(text) {
  if (undecided(text)) return "other";
  if (!isQuestion(text)) return "";
  const mods = matchModules(text.replace(/(?:做|忙|弄|處理|進行|進度|寫|畫|整理|準備|跑)到哪了?/g, ""));
  if (!mods.length) return ABOUT_DESK.test(text) || IS_DONE.test(text) ? "desk" : "other";
  if (mods.every((m) => LOOKS_UP.has(m))) return "";
  return IS_DONE.test(text) || ABOUT_DESK.test(text) || /誰|哪(?:個|一個|隻)/.test(text) ? "desk" : "other";
}

/** 這一段是在問我，不是一件要做的事 → { text, ask: rule 規矩怎麼樣｜where 東西在哪｜desk 做得怎麼樣｜other 別的, where, kinds 問的是哪幾種規矩 }；不是在問是 null */
export function askedIn(text) {
  const rule = text ? askedRule(text) : null, where = text && !rule ? whereIs(text) : null, ask = rule ? "rule" : where ? "where" : text ? asksChief(text) : "";
  return ask ? { text, ask, where, kinds: rule?.kinds || [], why: rule?.why || "" } : null;
}

/* ------------------------------------------------------------------ 看懂，但先不動手 */

/** 聽不出要交給誰、他自己指定了：換成那個功能，再套一次規則（跟 console.js 的 reassign 一樣） */
function handTo(task, moduleId, skills, now) {
  const [old] = task.steps, steps = stepsFor([moduleId], task.raw), [s] = steps;
  if (task.startAt > now && (old.notBefore >= task.startAt || s.gate || getModule(moduleId).out)) s.notBefore = task.startAt;
  return { ...task, steps, applied: applySkills(steps, skills, task.raw, { now, start: task.startAt }).applied };
}

/**
 * 看懂一句話。state＝調度台現在的狀態（desk.get()）。
 * asJob＝他說了「這是要交代的事」，就不當成問題；pick＝聽不出要交給誰的時候，他指定的功能；ask＝別人傳來的，一定要他按。
 * 回傳 { kind, text, projects, open, notes, skills, task, ask, where, lookup, alone }
 *   kind     job 要做的事（可能順便有規則）｜rule 只有規則（或收回規則、開關自動執行）｜note 只是叫我記住一件事｜project 只是開專案｜open 要看一個已經有的專案
 *            ｜unsure 聽不出要交給誰｜ask 在問我（ask：desk 做得怎麼樣｜rule 規矩怎麼樣，kinds 是哪幾種｜where 東西在哪｜private 只叫我記號碼，gone 是沒記的那幾種｜other 別的）｜vague 是規矩，但聽不出在說哪一種事｜huh 聽不懂
 *   asked    跟規矩、要記的事一起說的那個問題（askedIn）：不會變成一件事，另外回答
 *   projects 要開的專案（名字）；open 要打開的專案（代號）；notes 要記住的事 [{ project 放哪, text, again }]；where 東西在哪（memory.js 的 whereIs）；skills 聽到的規則，again＝本來就記著了；task 分配好的草稿（還沒存），already＝on｜off｜改成多久一次的那一句：這個固定排程本來就有
 *   noRoom   自己開的專案滿了，開不成的那幾個名字
 *   after    照這句話改過之後的規矩（問「會先問我嗎」的時候，照這份回答）
 *   alone    不用他按，直接去做（跟 console.js 的 goesAlone 一樣）
 */
export function understand(text, state, now, { asJob = false, pick = "", ask = false } = {}) {
  const raw = cleanSay(text), mind = mindOf(raw, { asJob }), { moves, rest: said0 } = takeDuty(mind.text), { turns, rest: said } = asJob || pick ? { turns: [], rest: said0 } : takeDaily(said0, state), { names, rest: told, open = "", shut = [], lost = [] } = takeProjects(said), { notes, rest: words, gone = [] } = takeNotes(told, { into: names.length ? "new" : "" });
  const out = { kind: "huh", text: raw, duty: moves, daily: turns, projects: names, open, shut, lost, notes, skills: [], task: null, ask: "", where: null, kinds: [], why: "", asked: null, lookup: false, alone: false, drop: [], auto: null, vague: [], stopped: [], missed: [] };
  // 規則歸規則、要做的事歸要做的事；規則先假裝存好，這件事才套得到
  const { found, todo: jobs, asks, drop, auto, vague, stopped, missed: left } = sortSay(words, { ...state, now, late: asJob || pick ? null : lateMind }), missed = [...mind.took, ...left], todo = asJob || pick ? [...jobs, ...asks] : jobs;
  if (!makesSense(raw) && !stopped.length && !missed.length && !shut.length && !lost.length && !moves.length && !turns.length && !notes.length && !gone.length) return out;
  const kept = state.skills.map((k) => (drop.includes(k) ? { ...k, on: false } : k));
  const { skills, saved } = learn(auto === null ? kept : switchAuto(kept, auto, now), found, now, (n) => `say${n}`);
  Object.assign(out, { skills: saved, after: skills, drop, auto, vague, stopped, missed, projects: [...new Set([...names, ...saved.flatMap(placesToOpen)])] });
  out.noRoom = out.projects.filter((x) => !canOpen(x)); out.projects = out.projects.filter(canOpen);
  const recurText = found.find((k) => !k.avoid && !k.never && parseRecur(k.raw) && (k.effect === "time" || matchModules(k.raw).length))?.raw;
  const changed = moves.length + turns.length + drop.length + stopped.length + missed.length + shut.length + lost.length > 0 || auto !== null;
  const only = !out.skills.length && !names.length && !notes.length && !open && !changed && !(asks.length && todo.length);      // only＝除了這一句，沒有別的
  const q = asJob || pick ? null : asks.length ? askedIn(asks[0]) : askedIn(only ? mind.text : todo.join("，"));
  if (!only) out.asked = q;
  const job = q && !asks.length && !only ? "" : todo.join("，") || recurText || "";
  if (job.length >= 3) {
    const p = planTask(job, { skills, modulesOn: state.modulesOn, now, window: state.settings.window, named: namedIn(job), alike: mind.doubt ? { why: mind.doubt, all: true } : alikeOf(job, state.tasks || [], now) });
    out.task = { id: "say", kind: p.kind, title: p.title, raw: job, at: now, due: p.due, priority: p.priority, steps: p.steps, state: "draft", applied: p.applied, why: p.why, recur: p.recur, once: p.once, startAt: p.startAt };
    const old = p.recur && (state.recurring || []).find((x) => sameRule(x.rule, p.recur) && recurJob(x.text) === recurJob(job));
    if (old) out.task.already = old.on === false ? "off" : "on";
    const twin = twinOf(state.recurring, p.recur, p.steps.map((x) => x.module));      // 「每 30 分鐘海巡一次」：改的是本來就在做的那一條
    if (twin) out.task.already = twin.on && twin.own && sameRule(twin.rule, p.recur) ? "on" : `${twin.on === false ? "這件事之前關掉了，會幫你打開" : `原本${twin.own ? `${everyText(twin.rule.every)}一次` : "看用量決定多久一次"}`}，改成固定${everyText(p.recur.every)}一次。`;
  }

  const known = out.task && matchModules(out.task.raw).length > 0;
  if (only && q && (q.where || q.ask === "rule" || out.task)) { out.ask = q.ask; out.where = q.where; out.kinds = q.kinds; out.why = q.why; }
  out.lookup = !!known && !out.ask && isQuestion(mind.text);
  if (gone.length) { if (only && !out.task && !vague.length) out.ask = "private"; else out.asked = out.asked || { text: raw, ask: "private", gone }; out.gone = gone; }
  out.kind = out.ask ? "ask" : out.task ? (known ? "job" : "unsure") : out.skills.length || changed ? "rule" : names.length ? "project" : notes.length ? "note" : open ? "open" : vague.length ? "vague" : "huh";
  if (out.kind === "unsure" && getModule(pick)) { out.task = handTo(out.task, pick, skills, now); out.kind = "job"; }
  const goes = state.settings.go !== false || out.skills.length > 0 || !!autoRule(skills);      // 順便叫我記一件事的，照設定：該先看方案的還是先看
  out.alone = !ask && (["rule", "note", "project", "open"].includes(out.kind) || (out.kind === "job" && goes && out.task.steps.every((x) => state.modulesOn?.[x.module] !== false)));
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
  if (rule.kind === "often") return `${rule.from ? `${dateWord(rule.from)}起` : ""}${rule.text.replace(/（[^）]*）$/, "").replace(/(\d+):(\d+)–(\d+):(\d+)/, (x, a, b, c, d) => `${oclock(+a, +b)}到${oclock(+c, +d)}`)}${rule.until ? `，做到${dateWord(rule.until - 1)}` : ""}`;
  const [h, m] = rule.at.split(":").map(Number);
  const every = rule.kind === "weekly" ? `${rule.every === 2 ? "隔週" : "每週"}${(rule.days || [1]).map((d) => "日一二三四五六"[d]).join("、")}`
    : rule.kind === "monthly" ? monthText(rule) : "每天";
  return `${rule.from ? `${dateWord(rule.from)}起` : ""}${every}${oclock(h, m)}${rule.until ? `，做到${dateWord(rule.until - 1)}` : ""}`;
}

/** 他說的「先問我」，換調度員唸回去就是「先問你」 */
const toYou = (text) => String(text || "").replace(/我(媽|爸)(?!\1)/g, "你$1$1").replace(/我(?!們)/g, "你");
// 前面已經說了是誰、是什麼事的（客人自付運費、退款不用問你、什麼事都直接做）：不用再加「都」
const HAS_WHO = /^(?:要是|如果|若是|萬一|只要|假如|遇到|碰到|客人|會員|廠商|大家|有人|我們|[小阿][\u4e00-\u9fff])|一律|^(?:全部|什麼|任何|所有|通通|統統|每[件種一]|只有|除了)|^(?![不直先自要給跟等用寫標加附放改把])[^，,]{2,10}?(?:都|全部|通通|不用|不要|不必|不准|先問|先給|先跟|要先|直接|自動|可以|才|要?問你|你(?:自己)?(?:來|處理|決定))/;
/** 一條規則：「以後新品，先給你看過再發」 */
function sayRuleOf(k) {
  const then = toYou(k.then).replace(/^都/, "");
  if ((k.until || k.from) && k.never) return then;
  if (k.until || k.from) return k.when && k.when !== "每次" ? `${toYou(k.when)}，${then}` : `${HAS_WHO.test(then) ? "" : "都"}${then.replace(/^(?:以後|往後)/, "")}`;      // 只到哪一天的：日子寫在下一行，不說「以後」
  if ((!k.when || k.when === "每次") && /^[^，,]{1,8}(?:跟|通知|告訴|提醒|回報|報告)(?:給)?你/.test(then)) return `以後${then.replace(/(的時候|時候)(?=通知|告訴|提醒|跟)/, "$1，")}`;      // 「以後出貨跟你說一聲」
  return k.when && k.when !== "每次" ? `${/^(?:這|今|明|後天|下)/.test(k.when) ? "" : "以後"}${toYou(k.when)}，${then}` : /^(?:以後|往後|每)/.test(then) ? then : HAS_WHO.test(then) ? `以後${then}` : `以後都${then}`;
}

/** 專案的名字；還沒開過的也說得出來（new＝同一句話剛要開的那一個） */
const placeOf = (id) => getProject(id) || PLACES.find((p) => p.id === id);
const placeName = (id, u) => placeOf(id)?.name || u.projects?.[0]?.project?.name || u.projects?.[0] || "";
/** 叫我記住的事，一件一列（跟規則排在一起說）。will＝還沒記，等他按了才記 */
export const sayNotes = (u, { will = false } = {}) => (u.notes || []).map((n) => ({ text: `「${n.text}」`, note: true, again: !!n.again, icon: placeOf(n.project)?.icon || "folder",
  hint: `${n.again ? "這件本來就記著了" : n.woke ? `之前關掉了，${will ? "會再" : "又"}打開，AI 又會照著做` : `${will ? "會" : ""}記在「${placeName(n.project, u)}」，${n.project === "all" ? "每個" : "做這種事的"} AI 都會先看`}${goneIn(n.text).length ? `。${goneIn(n.text).join("、").replace(/\w$/, "$& ")}沒有放進去` : ""}` }));

/** 自己開的專案滿了，沒開成的：說清楚為什麼、怎麼辦 */
export const noRoomSay = (names) => ({ title: `${names.map((x) => `「${x}」`).join("、")}專案還沒開`, note: "自己開的專案最多 20 個，已經滿了。到「專案與記憶」先收掉一個，再說一次。" });

/** 停下來的事、收回的規矩、開關自動執行：各是一句（跟規則排在一起說） */
const WILL = { yes: (t) => `同意「${t}」`, move: (t) => `「${t}」改時間`, shift: (t) => `「${t}」這一次改時間`, rule: (t) => `「${t}」改成別的時間`, miss: (t) => `「${t}」那一次不做`, go: (t) => `「${t}」接著做`, ask: (t) => `「${t}」先問你`, cancel: (t) => `取消「${t}」`, drop: (t) => `「${t}」不做了`, off: (t) => `「${t}」不再自動做`, pause: (t) => `先停下「${t}」` };
const STOPPED = { yes: ["同意了", "現在就去做"], go: ["接著做了", "按「復原」就再停下來"], ask: ["會先問你", ""], cancel: ["取消了", "按「復原」就接著做"], drop: ["不做了", "還沒開始，直接拿掉了"], off: ["不會再自動做了", "固定排程先關掉，要用再打開"], pause: ["停下來了", "按「復原」就接著做，或到「進度」打開它按「繼續」"] };
/** 「這禮拜不要發文」停下來的：哪天恢復 */
const backOnDay = (h) => (h.how === "miss" ? (h.hold ? "到時先停著，等你說可以再做；下一次照常" : "只有這一次，之後照常") : !h.back ? "" : h.once ? `${h.back}起，時間到照樣自動做` : `${h.back}自己接著做`);
const BEAT = "要改什麼，直接說。照原本的做就說「繼續」，不要了就說「算了」";
const BACK_ON = "固定排程，時間到也先不做。說「可以繼續了」就恢復，或到「排程」打開它";
const HOLDS = (h) => `${h.why || "你說先等等"}：能先準備的照做，送出去、付錢之前停下來等你`;
/** 叫停、但一件都沒有停到：老實說，正在做的有哪些列出來。halt＝給一顆「全部先停」 */
function missedSay({ text, on, idle, none, past, paid, nod, which, row, move, nvm, said, to, soon, still, doing = [] }) {
  if (still) return { text: `好，「${still}」先停著`, hint: BEAT, icon: "info" };
  if (soon) return { text: "好，等你說完", hint: `「${soon}」時間還沒到，不會先做。要改什麼，直接說就好；不要了就說「算了」`, icon: "info" };
  // 他自己說到一半改了主意（mind.js）：說清楚哪一句不算了
  if (nvm) return { text: `「${text}」${nvm === "job" ? "不做了" : "不算了"}`, hint: `你說「${toYou(said)}」，${to ? `改成「${to}」` : nvm === "job" ? "這件沒有交代出去" : "什麼都沒有改"}`, icon: "x" };
  if (move) return { text: "聽不出要改哪一條固定排程", hint: `現在開著的有：${row.slice(0, 3).map((x) => `「${x}」`).join("")}${row.length > 3 ? `等 ${row.length} 條` : ""}。連是哪一件一起說就好，像「發文改成每週三」`, icon: "info" };
  if (paid) return { text: "那件已經做完了，改不到", hint: `「${past}」已經送出去了。要補做或追回來，直接說要做什麼`, icon: "info" };
  if (row) return { text: row.length ? "沒有排這一條" : "現在沒有固定排程", hint: row.length ? `「${text}」對不上。現在開著的有：${row.slice(0, 3).map((x) => `「${x}」`).join("")}${row.length > 3 ? `等 ${row.length} 條` : ""}` : "沒有東西要關。要排新的，說「每天…」「每週…」就好", icon: "info" };
  if (which) return { text: `有 ${which.length} 件在等你點頭，聽不出是哪一件`, hint: `${which.slice(0, 3).map((x) => `「${x}」`).join("")}。說清楚是哪一件，或到「等你」按同意`, icon: "info" };
  if (nod) return { text: "沒有在等你點頭的事", hint: "這種事已經做完，或還沒交代。要做什麼，直接說清楚就好", icon: "info" };
  if (past) return { text: "那件已經做完了", hint: `「${past}」做完了，改不了時間。要再做一次，直接說要做什麼`, icon: "info" };
  if (none) return { text: "現在沒有規矩可以收回", hint: "沒有動到任何東西。規矩都在「技能」裡，要改哪一條，點開它就好", icon: "info" };
  if (on) return { text: "好，照樣做", hint: "沒有停下任何一件；要先問你的，還是會先問", icon: "check" };
  if (idle) return { text: "沒有停著的事", hint: "要做什麼，直接說就好", icon: "info" };
  if (/^(?:算了|不用了|不必了|沒事|免了|先不用)|當(?:作)?我?沒(?:說|講)/.test(text)) return { text: "好，那就不動", hint: doing.length ? `沒有動到任何東西。正在做的有：${doing.slice(0, 3).map((x) => `「${x}」`).join("")}${doing.length > 3 ? `等 ${doing.length} 件` : ""}，不要了就說是哪一件` : "沒有動到任何東西", icon: "check" };
  if (!doing.length) return { text: "現在沒有這種事在做", hint: `你說的「${text}」：已經做完、送出去的收不回來`, icon: "info" };
  return { text: "沒有停下任何一件", hint: `「${text}」對不上正在做的事。正在做的有：${doing.slice(0, 3).map((x) => `「${x}」`).join("")}${doing.length > 3 ? `等 ${doing.length} 件` : ""}`, icon: "info", halt: true };
}
/** 一件都沒停到的時候給他點的那一句 */
export const HALT_ALL = "全部先停";
/** will＝還沒做，等他按了才做：說「要做什麼」，不說成已經做好了 */
const RETIMED = ["move", "shift", "rule", "fix"];
const sayMove = (h, will, now) => (h.how === "fix" || h.swap ? { text: `${will ? "會改成" : "改好了："}「${h.name}」`, hint: `原本是「${h.title}」。${h.swap ? "之後都照新的做" : h.still ? "還停著，要做就說「繼續」" : "同一件照新的做，不會做兩次"}`, icon: "check" } : { text: h.how === "rule" ? `「${h.title}」${will ? "" : "已經"}改成${sayRule(h.rule)}` : `「${h.title}」${h.how === "shift" ? "這一次" : ""}改到${sayTime(h.at, now)}`, hint: h.how === "rule" ? "之後都照新的時間做" : h.how === "shift" ? "只有這一次，之後照原本的時間" : "到時自己做，不會重複做", icon: "clock" });
export const sayChanges = ({ drop = [], auto = null, stopped: moved = [], missed = [], duty = null, daily = null, shut = [], lost = [] }, { will = false, now = Date.now() } = {}) => { const stopped = moved.filter((h) => !["go", "yes"].includes(h.how) && !RETIMED.includes(h.how)), woke = moved.filter((h) => h.how === "go"); return [
  ...moved.filter((h) => h.how === "yes").map((h) => ({ text: will ? WILL.yes(h.title) : `「${h.title}」${STOPPED.yes[0]}`, hint: will ? "同意之後馬上做" : STOPPED.yes[1], icon: "check" })),
  ...moved.filter((h) => RETIMED.includes(h.how)).map((h) => sayMove(h, will, now)),
  ...((Array.isArray(duty) ? duty : duty?.moves) || []).map(dutySay),
  ...((Array.isArray(daily) ? daily : daily?.turns) || []).map((x) => dailySay(x, { will })),
  ...(woke.length > 3 ? [{ text: will ? `停著的 ${woke.length} 件接著做` : `停著的 ${woke.length} 件都接著做了`, hint: will ? "從停下來的地方接著做" : STOPPED.go[1], icon: "play" }] : woke.map((h) => ({ text: will ? WILL.go(h.title) : `「${h.title}」${STOPPED.go[0]}`, hint: will ? "從停下來的地方接著做" : STOPPED.go[1], icon: "play" }))),
  ...(will && stopped.length > 3 ? [{ text: stoppedText(stopped, true), hint: `${stopped.slice(0, 2).map((h) => `「${h.title}」`).join("")}等，都先停`, icon: "pause" }]
    : will ? stopped.map((h) => ({ text: h.how === "skip" ? `「${h.title}」不${h.what}` : h.once ? `「${h.title}」這次不做` : h.rid && h.all ? `「${h.title}」先停著` : WILL[h.how](h.title), hint: h.how === "ask" ? HOLDS(h) : h.beat ? BEAT : backOnDay(h) || (h.rid && h.all ? BACK_ON : "其他的照做"), icon: h.how === "skip" || h.how === "drop" ? "x" : "pause" }))
    : stopped.length > 3 ? [{ text: stoppedText(stopped), hint: "按「復原」就全部接著做；要一件一件來，到「進度」打開它按「繼續」", icon: "pause" }]
    : stopped.map((h) => (h.how === "skip" ? { text: `「${h.title}」不${h.what}了`, hint: "其他的照做", icon: "x" } : { text: `「${h.title}」${h.how === "miss" ? `${h.day}那次${h.hold ? "先停著" : "不做"}` : h.once ? "這次不做了" : h.held || (h.rid && h.all) ? "先停著" : STOPPED[h.how][0]}`, hint: h.how === "ask" ? HOLDS(h) : h.beat ? BEAT : backOnDay(h) || (h.rid && h.all ? BACK_ON : STOPPED[h.how][1]), icon: h.how === "drop" ? "x" : "pause" }))),
  ...missed.map(missedSay),
  ...shut.map((x) => (typeof x === "string" ? { name: getProject(x)?.name || "", n: 0 } : { name: x.project.name, n: x.notes.length })).map(({ name, n }) => ({ text: will ? `收掉「${name}」專案` : `「${name}」專案收掉了`, hint: will ? "裡面的東西也一起收，收了可以復原" : n ? `裡面的 ${n} 件也一起收起來，按「復原」就回來` : "要拿回來就按「復原」", icon: "folder" })),
  ...lost.map((name) => ({ text: `沒有「${name}」這個專案`, hint: "沒有收掉任何東西。現在有哪些，到「專案與記憶」看", icon: "info" })),
  ...drop.map((k) => ({ text: will ? `收回「${k.name}」` : `「${k.name}」收回了`, hint: "這條先關掉，要用再到技能裡打開", icon: "undo" })),
  ...(auto === null ? [] : [auto ? { text: will ? "打開自動執行" : "自動執行打開了", hint: "以後全部直接做，不再問你", icon: "bolt" } : { text: will ? "關掉自動執行" : "自動執行關掉了", hint: "該問的，先問你", icon: "pause" }]),
]; };
/** 一次停了好幾件：「6 件事都停下來了，3 條固定排程也先關掉」；will＝還沒停：「停下 6 件事，關掉 3 條固定排程」 */
function stoppedText(stopped, will = false) {
  const daily = stopped.filter((h) => h.rid).length, n = stopped.length - daily;
  if (will) return [n && `停下 ${n} 件事`, daily && `關掉 ${daily} 條固定排程`].filter(Boolean).join("，");
  return [n && `${n} 件事都停下來了`, daily && `${daily} 條固定排程${n ? "也" : ""}先關掉`].filter(Boolean).join("，");
}
/** 是規矩，但聽不出在說哪一種事：跟他說怎麼講 */
export const VAGUE = { title: "這句我對不上是在說哪一種事", note: "講清楚是哪一種，例：「以後發文都直接發」「發文那條取消」。要全部都不問，就說「打開自動執行」。" };
/** 聽不懂的時候，跟他說怎麼講 */
export const HUH = "直接說要做的事就好。想讓我記住，就說「記住…」或「以後都…」。";
/** 規矩可以這樣說：對不上的時候，給他點 */
export const RULE_TIPS = ["以後發文都直接發", "以後付款都先問我", "打開自動執行"];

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

const quoted = (xs) => (xs.length > 1 ? xs.map((x) => `「${x}」`).join("") : xs[0]);
/** 哪些事會停下來先問他；哪些本來要問、照他說過的規矩不用問了 */
const sayAsks = (task) => { const xs = [...new Set(task.steps.filter((s) => s.gate).map((s) => s.gate.text))]; return xs.length ? `${quoted(xs)}之前，會先問你` : ""; };
const sayFree = (task) => { const xs = [...new Set(task.steps.filter((s) => s.freed && !s.gate).map((s) => s.freed.text))]; return xs.length ? `${quoted(xs)}直接做，不用問你` : ""; };

/** 真的有 AI 在做的：幾點好要看它什麼時候來，所以說誰來了就開始。提醒你、記下來的，手機自己會做 */
function comeSay(task, state, now) {
  const x = task.steps.find((s) => !bySelf(s, task)), at = x ? opensAt(x, now, state.settings?.window) : 0;
  if (!x) return task.steps.some((s) => s.notBefore > now) ? "時間到就提醒你" : "馬上記好";
  return at > now ? `${sayTime(at, now)}以後，${onceHere(x, "開始")}` : onceHere(x, "開始");
}
/** 什麼時候好（照現在排隊的情況算）：{ at, late 晚幾分鐘, off 關著的模組, come 真的有 AI 在做的時候說這一句 }；固定排程是下一次什麼時候開始 */
function timing(task, state, now) {
  const off = [...new Set(task.steps.filter((s) => state.modulesOn?.[s.module] === false).map((s) => getModule(s.module).name))];
  if (task.recur) return { at: nextRun(task.recur, now), late: 0, off };
  if (isReal()) return { at: 0, late: 0, off, come: comeSay(task, state, now) };
  const p = schedule([{ ...task, state: "queued" }, ...state.tasks], { now, windows: { out: state.settings.window }, modulesOn: state.modulesOn, mates: matesByModule() });
  const at = p.eta[task.id] || now;
  return { at, late: Math.max(0, Math.round((at - (task.due || at)) / MIN)), off };
}

/** 幾句話接成唸出來的一段：不唸引號，金額、範圍換成唸得順的說法；每一句後面都要有標點，聲音才會停頓 */
export const spoken = (...parts) => parts.filter(Boolean).map((x) => x.replace(/[「」]/g, "").replace(/／/g, "或").replace(/｜/g, "，").replace(/NT\$\s*([\d,]+)/g, "$1 元").replace(/(\d)\s*[–～]\s*(\d)/g, "$1 到 $2").replace(/[。.]*$/, (e) => (/[？?]$/.test(x) ? e : "。"))).join("");
/** 現在調度台怎麼樣 */
export function deskNow(state, now) {
  const n = treeOf(state, { now }).summary, busy = n.running + n.queued;
  const open = [n.waiting ? `${n.waiting} 件事在等你同意` : "", n.stuck ? `${n.stuck} 件卡住了` : "", busy ? `${busy} 件在做` : ""].filter(Boolean);
  return { text: `現在${open.length ? `有 ${open.join("，")}` : "沒有事情在做"}${n.doneToday ? `，今天做完 ${n.doneToday} 件` : ""}`, go: n.waiting + n.stuck ? "inbox" : busy ? "overview" : "" };
}
/** 他問的規矩現在怎麼樣（「發文會先問我嗎」「自動執行開著嗎」）→ { title, note, tip 想改的話可以這樣說 } */
const WHY_NOT = { how: "想改的話，按下面那顆就好。", if: "你是在問「如果」，所以沒有改。", mull: "聽起來你還沒決定，所以先沒有改。", hearsay: "這是別人說的，我沒有照著改。", check: "聽起來是在跟我確認，所以沒有改。", later: "我算不出是哪一天，所以先沒有改。說日期就可以（例：1 月 1 號開始）。", once: "聽起來只有這一次，所以沒有改。說到哪一天，我就會自己停（例：到禮拜天為止都直接做）。", nag: "按一下，以後就不會再問。" };
function ruleNow(kinds, skills, why = "") {
  const d = rulesNow(kinds, skills), no = WHY_NOT[why];
  return !no || /^以後.*先問我$|^關掉/.test(d.tip) ? d : { ...d, note: no + d.note };
}
function rulesNow(kinds, skills) {
  const all = (kinds.length ? kinds : ASKS.map((a) => a.id)).map((id) => ({ id, name: kindNoun(id), ...kindStateOf(skills, id) })), asks = all.filter((x) => !x.auto), free = all.filter((x) => x.auto), names = (xs) => xs.map((x) => x.name).join("、");
  const odd = [...new Set(all.flatMap((x) => x.except.filter((e) => !e.mix && e.label).map((e) => `${e.label.replace(/的$/, "")}的${x.name}${e.auto ? "直接做" : "會先問你"}`)))].slice(0, 3);
  if (!kinds.length) {
    const on = autoRule(skills);
    return on ? { title: asks.length ? `自動執行開著，還有 ${asks.length} 種事會先問你` : "自動執行開著，全部直接做", note: [asks.length ? names(asks) : "", ...odd].filter(Boolean).join("；"), tip: "關掉自動執行" }
      : { title: asks.length ? `自動執行關著，有 ${asks.length} 種事會先問你` : "現在全部直接做，不會問你", note: [asks.length ? names(asks) : "", asks.length && free.length ? `${names(free)}直接做` : "", ...odd].filter(Boolean).join("；"), tip: "打開自動執行" };
  }
  const title = asks.length && free.length ? `${names(asks)}會先問你，${names(free)}直接做` : asks.length ? `${names(asks)}現在會先問你` : `${names(free)}現在直接做，不會問你`;
  return { title, note: odd.join("；"), tip: asks.length ? `以後${names(asks)}都直接做` : `以後${names(free)}都先問我` };
}
/** 他問的那種事做得怎麼樣（「文案好了沒」）：看最近交代的、有這一站的那件 */
function stepNow(mods, state, now) {
  const has = (t) => t.steps.find((s) => mods.includes(s.module));
  const t = [...state.tasks].filter((x) => !["draft", "cancelled"].includes(x.state) && has(x)).sort((a, b) => (b.at || 0) - (a.at || 0))[0];
  if (!t) return null;
  const s = has(t), name = getModule(s.module).name;
  const how = { done: "做好了", run: s.end && !isReal() ? `正在做，大約${sayTime(s.end, now)}好` : "正在做", wait: "在等你同意", stuck: "卡住了，要你看一下" }[s.state] || "還沒輪到";
  return { text: `${name}${how}`, note: `最近交代的：「${t.title}」`, taskId: t.id };
}

/**
 * 把看懂的事說回來。回傳
 *   title 大字那一句｜note 補一句小字｜rules 規則（[{ text, hint, again }]）｜projects 要開的專案（名字）｜say 唸出來的整段
 *   asks 會先問他什麼（hard＝裡面有收不回來的）｜free 不用問了的｜when { at 幾點好, tone, stop 會停在哪, lateBy 會晚多久 }
 *   go 可以去哪裡看（inbox 有事等他｜overview 有事在做｜cset 設定）｜tip 想改規矩的話可以這樣說｜taskId 他問的那件事｜projectId 他問的東西在哪個專案｜plain 不是在問，不給「這是要交代的事」｜also 順便問的那一句的回答（一樣是這種樣子）
 */
export function readBack(u, state, now) {
  const me = chiefName();
  const will = !u.alone && ["rule", "note", "project"].includes(u.kind);
  const rules = [...sayChanges(u, { will: will && u.kind === "rule", now }), ...u.skills.map((k) => ({ text: sayRuleOf(k), hint: effectHint(k), again: k.again })), ...sayNotes(u, { will })];
  const opens = u.projects.length ? `${u.projects.map((x) => `「${x}」`).join("、")}專案` : "";
  const told = [...rules.map((r) => (r.note ? `${will ? "要記住" : "記住"}：${toYou(r.text)}` : r.text) + (r.again ? `，這${r.note ? "件" : "條"}本來就記著` : "")), opens && u.kind !== "project" ? `開${opens}` : ""].filter(Boolean).join("；");
  const out = { title: "", note: "", rules, projects: u.projects, asks: "", free: "", hard: false, when: null, go: "", taskId: "", projectId: "", tip: "", also: null, say: "" };
  if (u.asked) out.also = readBack({ ...u, ...u.asked, kind: "ask", asked: null, skills: [], notes: [], projects: [], duty: [], daily: [], drop: [], stopped: [], missed: [], shut: [], lost: [], auto: null }, state, now);
  const say = (...parts) => ({ ...out, say: spoken(...parts, out.also?.say) });

  if (u.kind === "huh") { out.title = "這句我聽不出要做什麼"; out.note = HUH; return say(out.title, "再說一次好嗎？"); }
  if (u.kind === "vague") { Object.assign(out, VAGUE); return say(VAGUE.title, "再說清楚一點好嗎？"); }
  if (u.ask === "where") {
    const { text, project } = u.where, cut = text.indexOf("。") + 1;      // 「在「文案」專案。最近一份：…」：在哪放大字，哪一份放下面
    out.title = cut ? text.slice(0, cut - 1) : text; out.note = cut ? text.slice(cut) : "";
    out.projectId = project?.id || "";
    return say(...text.split("。"));
  }
  if (u.ask === "private") {
    out.title = `${u.gone.join("、").replace(/\w$/, "$& ")}沒有記`; out.note = "這份記憶每個 AI 都看得到，也能整份帶走，所以電話、帳號、密碼都不放進來。"; out.plain = true;
    return say(out.title, out.note);
  }
  if (u.ask === "rule") {
    const d = ruleNow(u.kinds, u.after || state.skills, u.why);
    Object.assign(out, { title: d.title, note: d.note, tip: d.tip, go: "cset" });
    return say(d.title, d.note, `想改的話，說：${d.tip}`);
  }
  if (u.kind === "open") {
    out.title = `打開「${placeName(u.open, u)}」專案`; out.projectId = u.open;
    return say(out.title);
  }
  if (u.kind === "ask") {
    const d = (u.ask === "desk" && stepNow(matchModules(u.text), state, now)) || deskNow(state, now);
    out.go = d.go || ""; out.taskId = d.taskId || "";
    out.title = u.ask === "desk" ? d.text : "這句比較像在問我";
    out.note = u.ask === "desk" ? d.note || "要派人去做的話，直接說要做什麼。" : `不是要交代的事，所以我沒有派人。${d.text}。`;
    return u.ask === "desk" ? say(d.text) : say("這句比較像在問我，不是要交代的事", d.text);
  }
  if (u.kind === "project" && !u.projects.length) {
    Object.assign(out, noRoomSay(u.noRoom));
    return say(out.title, out.note);
  }
  if (u.kind === "project") {
    out.title = u.alone ? `${opens}開好了` : `開${opens}`;
    out.note = "之後提到它的事、它的規矩，都會收在一起。";
    return u.alone ? say(out.title, told) : say(`${me}聽到了`, told, `要開${opens}嗎？`);
  }
  if (u.kind === "rule" || u.kind === "note") {
    const mine = u.skills.length + u.notes.length, kept = mine > 0;
    out.title = rules.length === 1 ? rules[0].text : !u.alone && rules.length === u.stopped.length && u.stopped.every((x) => x.how === "yes") ? `同意 ${rules.length} 件事` : kept && rules.length > mine ? `${rules.length} 件事，${u.alone ? "都照你說的改好了" : "一起改"}` : `${rules.length} ${u.skills.length && !u.notes.length ? "條規矩" : "件事"}${kept ? (u.alone ? "，我都記住" : "") : u.stopped.length === rules.length && u.stopped.every((x) => x.how === "pause") ? "都停下來了" : "，一起改"}`;
    out.note = rules.length !== 1 ? "" : rules[0].again && !rules[0].note ? "這條本來就記著了。" : rules[0].hint;
    return u.alone ? say(rules.every((x) => x.again) ? `${me}聽到了` : kept ? `${me}記住了` : "好", kept && rules.every((x) => x.note) ? told.replace(/(^|；)記住：/g, "$1") : told) : say(`${me}聽到了`, told, kept ? "要這樣記住嗎？" : "要這樣做嗎？");
  }
  if (u.kind === "unsure") {
    const keep = u.task.recur ? "排進固定排程" : "記下來";
    out.title = "這句我沒聽出要交給誰";
    out.note = `「${u.task.title}」可以先${keep}${u.task.recur ? `（${sayRule(u.task.recur)}）` : ""}，或你選一個來做。`;
    return say(told, out.title, `可以先${keep}，或是你選一個來做`);
  }

  const t = u.task, w = timing(t, state, now), order = sayOrder(t, now);
  out.asks = sayAsks(t); out.free = sayFree(t); out.hard = t.steps.some((s) => s.gate?.hard);
  out.title = t.recur ? `${sayRule(t.recur)}，${order}` : u.lookup ? `我派人去看：${order}` : order;
  if (t.already) out.note = t.already.length > 3 ? t.already : t.already === "on" ? "這個固定排程本來就有了，不會多排一次。" : "這個固定排程之前關掉了，會幫你重新打開。";
  const stop = w.off.length ? `${w.off.map((x) => `「${x}」`).join("")}現在關著，做到那裡會停下來` : "";
  const lateBy = w.late ? `會晚${dur(w.late).replace("約", "大約")}` : "";
  out.when = { at: w.at, tone: stop ? "need" : lateBy ? "late" : "", stop, lateBy, come: w.come || "" };
  return say(`${me}聽到了`, told, out.title, isReal() && t.steps.every((s) => bySelf(s, t)) ? "" : sayTeam(t), out.asks,
    stop ? `不過${stop}` : t.recur ? `下一次是${sayTime(w.at, now)}` : w.come || `${out.asks ? "你馬上同意的話，" : ""}大約${sayTime(w.at, now)}做完${lateBy ? `，${lateBy}` : ""}`,
    u.alone ? (t.recur ? "時間到就自己做" : "這就去做") : "這樣可以嗎？");
}
