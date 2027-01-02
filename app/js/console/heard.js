// 調度台 — 用講的交代：每一種畫面上寫什麼、有哪些按鈕（只有資料，沒有畫面）。
// 網頁版在 voice.js 畫，手機版的 app 用自己的原生畫面畫；字、順序、按下去做什麼都照這一份，兩邊才不會講不一樣的話。
//
//   一張畫面 = { phase 聲音記號的樣子, now 名字下面那行小字, said 最上面要不要放他說的那句（"redo"＝旁邊多一顆「再說一次」）,
//               kick 小標, level 輕重緩急, title 大字, note 補充一句, tip 一句提示, paper 淡灰的一塊 { label, task, skill, facts }, tries 示範句 { title, list },
//               lines 一行一行, also 他順便問的 { kick, title, note }, asides 內容裡的連結, acts 最下面的按鈕, hint 點聲音記號會怎樣 }
//   按鈕 = { text, kind, icon, run, arg }。run：again 再說一次｜more 接著說｜type 改用打字｜think 就這些｜go 照這樣做｜pick 指定 bot｜
//          tip 改說 arg 那一句（聽完直接給看）｜say 改說 arg 那一句（重新想一次）｜job 這是要交代的事｜way 去 arg 那一頁 { route 或 tab, params }｜see 去看 bot 開工｜undo 復原｜close 好了

import { createStore } from "../core/store.js";
import { sp } from "../core/format.js";
import { clockNow, desk, isAuto, slips } from "../data/console.js";
import { getProject } from "../data/memory.js";
import { HALT_ALL, RULE_TIPS, noRoomSay, readBack, sayChanges, sayNotes, understand } from "../data/say.js";
import { dayTime } from "./modules.js";

/** 要不要把調度員的話唸出來（記在這台裝置上；「嘿 Siri」那一頁也用這個開關） */
export const voice = createStore("voice", { aloud: true, key: "", deaf: 0 }, { version: 1 });

/** 示範句：麥克風不能用的時候，點一句就會像真的在說一樣，一個字一個字跑出來，再給你看會怎麼做（還沒有真的做）。說明那一行照「自動執行」開著沒有 */
export const examples = () => [
  { text: "客人在催了，馬上查訂單到哪了，然後回覆客人", note: "急的事，幾步一次說完", icon: "bolt", tone: "hot" },
  { text: "把這週新品寫文案、做宣傳圖，發到 FB 和 IG", note: isAuto() ? "兩個 bot 一起做，做好直接發" : "兩個 bot 一起做，發文前先問你", icon: "layers", tone: "action" },
  { text: "每天早上九點給我昨天的報表", note: "固定的事，時間到自動做", icon: "refresh", tone: "pre" },
  { text: "以後發文都直接發，不用問我", note: "說一次就記住，不再問你", icon: "book", tone: "ok" },
  { text: "跟廠商叫貨，湊單滿了的那一組", note: isAuto() ? "開著自動執行，直接下單" : "花錢的事，下單前先問你", icon: "shield", tone: "need" },
];

/** 手機 app 裝好就能對 Siri 說的四句（Apple 規定每一句都要有 app 的名字）。say＝怎麼說，does＝會怎樣，ask＝Siri 接著問的 */
export const SIRI = [
  { id: "tell", say: "用 QBI bot 交代事情", does: "Siri 問你要做什麼，說完就派 bot 去做", ask: "要交代什麼事？" },
  { id: "now", say: "QBI bot 做到哪了", does: "幾件在做、幾件等你、今天做完幾件，說給你聽" },
  { id: "wait", say: "QBI bot 有什麼等我", does: "一件一件說，用講的就能同意，或先放著" },
  { id: "go", say: "叫 QBI bot 去海巡", does: "不等下一次，現在就去。也能換成回客人、看訂單、看新品" },
];
/** 鎖著的時候：只有交代可以先記下來，其他的會唸出生意上的事，要先解鎖 */
export const SIRI_LOCKED = "手機鎖著的時候，交代的事 Siri 會先記下來，打開以後你看過再開始。其他三句會說到生意上的事，要先解鎖。";
/** 哪些不能用講的同意 */
export const SIRI_HARD = "會花錢的、要傳給很多人的、收不回來的，不能用講的同意，一定要打開 QBI bot 看過再按。";

/** 不出聲的時候，直接開始的那張停多久給他看（毫秒） */
export const LOOK = 2600;
/** 在聽的時候寫的字 */
export const HEARING = {
  empty: "說吧，我在聽", ready: "準備聽你說…", on: "在聽，說完停一下就好", ask: "手機問能不能聽，按「允許」就好", allow: "先按「允許」，就能說", demo: "示範：假裝你正在說", think: "想一下…",
  tip: "例如「查一下今天的訂單，然後回覆客人」", more: "接著剛剛的說。說完點一下上面的圓也可以",
};
/** 他說的那句上面的提醒 */
export const CAUTION = {
  demo: "這是示範的句子，還沒開始做。要照這句做，再按下面的按鈕",
  link: (left) => `這句是別人的連結帶進來的，你按了才會開始${left > 0 ? `。後面還有 ${left} 句` : ""}`,
  locked: (left) => `這句是手機鎖著的時候說的，你按了才會開始${left > 0 ? `。後面還有 ${left} 句` : ""}`,        // 鎖著的時候誰都可以對著手機說
  look: (kinds) => `${lookWord(kinds)}，看過再按`,
};
/** 為什麼要看過再按：「會花錢」「會傳給很多人、收不回來」。kinds＝哪幾種事（dispatch.js 的 ASKS） */
export function lookWord(kinds) {
  const word = { buy: "會花錢", cost: "會花錢", back: "會花錢", every: "會傳給很多人" };
  return [...new Set(kinds.map((k) => word[k] || "收不回來"))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).join("、");
}
const ORDER = ["會花錢", "會傳給很多人", "收不回來"];
/**
 * 沒聽完整的那一句，一定要他看過再按，不能自己去做。see＝他說的那句上面的提醒，say＝唸的時候先說一聲。
 * full 字滿了｜long 聽太久了，先收到這裡｜lost 說到一半斷了（網路斷、麥克風被別的 app 拿去用、換了耳機），後面的沒聽到｜slow 按了「說完了」，最後幾個字等不到
 */
export const SHORT = {
  full: { see: "有點長，先收到這裡。後面的等一下再說一次", say: "有點長，我先聽到這裡。" },
  long: { see: "先聽到這裡，後面的按「接著說」", say: "有點長，我先聽到這裡。" },
  lost: { see: "中間斷了一下，只聽到這裡。後面的按「接著說」", say: "中間斷了一下，我只聽到這裡。" },
  slow: { see: "最後幾個字可能沒聽到，看一下對不對", say: "最後幾個字我可能沒聽到。" },
};

const act = (text, kind, run, icon = "", arg = null) => ({ text, kind, icon, run, arg });
const AGAIN = act("再說一次", "soft", "again", "mic"), GO = act("照這樣做", "ink", "go", "check"), TYPE = act("改用打字", "soft", "type", "edit");
const fact = (icon, tone, text, hint, key = "") => ({ icon, tone, text, hint, key });
const screen = (phase, x) => ({ phase, now: "", said: null, kick: "", level: "", title: "", note: "", tip: "", paper: null, tries: null, lines: [], also: null, asides: [], acts: [], hint: "再說一次", ...x });

/**
 * 看懂一句話：u＝要做什麼（還沒動手），r＝怎麼說回去。ask＝一定要他按了才算（別人的連結、示範）。
 * look＝有「要看過再按」的事會因為這句話就這樣過去（哪幾種），沒有就是空的：
 *   點頭（「都可以」「可以退款」）用講的不算，攤開給他看，按了才算；
 *   規矩（「以後退款都直接退」）在 app 裡說的照平常直接記住，far（對 Siri 說的，沒在看畫面）也要按了才算。
 */
export function readSaid(said, { pick, asJob, ask = false, far = false } = {}, now = clockNow()) {
  const u = understand(said, desk.get(), now, { ...(pick ? { pick } : {}), ...(asJob ? { asJob } : {}), ask }), got = slips(u), look = got.yes || far ? got.kinds : [];
  if (look.length) u.alone = false;
  return { u, r: readBack(u, desk.get(), now), look };
}

const rulesOf = (r) => [...r.rules.map((k) => fact(k.icon || "book", "ok", k.text, k.again && !k.note ? "本來就記著了" : k.hint)), ...r.projects.map((x) => fact("folder", "ok", `開「${x}」專案`, "之後提到它的事，都收在一起"))];
/** 幾點好：大字＋一句補充 */
export function whenSay(u, r) {
  const w = r.when, at = w.come ? "" : dayTime(w.at);
  if (u.task.recur) return [sp(`下一次${at}`), w.stop || "時間到自動開始，不用再說一次"];
  if (w.stop) return ["做到一半會停下來", w.stop];
  if (w.come) return [w.come, r.asks ? "要你點頭的，會來問你" : "做到哪了，樹狀圖看得到"];      // 真的有 AI 在做：不猜幾點好
  return [sp(`大約${at}做完`), w.lateBy ? `照現在排的，${w.lateBy}` : r.asks ? "你馬上同意的話" : "照現在排隊的情況算"];
}
function whenFact(u, r) {
  const { tone } = r.when, [text, hint] = whenSay(u, r);
  return fact(tone === "need" ? "pause" : "clock", tone === "need" ? "need" : tone === "late" ? "hot" : "action", text, hint, "when");
}
/** 回答裡說的地方：有得去的才給按 */
const wayOf = (x) => (x.taskId ? { route: "task", params: { id: x.taskId } } : x.projectId && getProject(x.projectId) ? { route: "project", params: { id: x.projectId } } : ["inbox", "cset"].includes(x.go) ? { route: x.go } : x.go ? { tab: x.go } : null);

/* ---------- 聽懂了，說回來 ---------- */

function plan(u, r) {
  return screen("plan", {
    now: "你看這樣對不對", said: "", kick: "聽懂了", level: u.task.priority.level, title: r.title, note: r.note,
    paper: { label: "分配方案", task: u.task, skill: null, facts: [
      r.asks ? fact("eye", "need", r.asks, r.hard ? "做了收不回來，所以先給你看過" : "你點頭了才會送出去") : r.free ? null : fact("bolt", "ok", "中間不會停下來問你", "做完再告訴你"),
      r.free ? fact("bolt", "ok", r.free, "照你說過的規矩") : null,
      whenFact(u, r), ...rulesOf(r),
    ].filter(Boolean) },
    acts: [AGAIN, GO],
  });
}
/** 別人的連結帶來的規矩、專案，還有「都可以」這種點頭：他按了才算。他自己說的規矩不會走到這裡，直接記住（keptScreen） */
function rule(u, r) {
  const notes = u.notes.length > 0 && !u.skills.length, rules = u.skills.length > 0 || notes, what = notes ? "件要記的事" : "條規矩";
  const single = r.rules.length === 1 && !u.projects.length, one = single && u.skills.length === 1, old = rules && !u.projects.length && r.rules.every((k) => k.again), nods = u.stopped.length > 0 && u.stopped.every((h) => h.how === "yes");
  return screen("plan", {
    now: rules ? "要這樣記住嗎？" : "要這樣做嗎？", said: "", kick: old ? "這個記過了" : u.kind === "project" ? "要開專案" : !rules ? `按了才會${nods ? "同意" : "改"}` : `聽到${r.rules.length === 1 ? "一" : "幾"}${what}`,
    title: r.title, note: old || (notes && single) ? r.note : "",
    paper: notes && single ? null : { label: notes ? "要記住的事" : rules ? "要記住的規矩" : "要改的", task: null, skill: one ? u.skills[0] : null, facts: one ? [] : rulesOf(r) },
    asides: nods ? [act("一件一件看", "plain", "way", "arrow-r", { route: "inbox" })] : [],
    acts: [AGAIN, GO],
  });
}
const unsure = (u, r) => screen("ask", {
  now: "要問你一下", said: "redo", kick: "差一點", title: r.title, note: r.note,
  paper: r.rules.length + r.projects.length ? { label: "一起聽到的", task: null, skill: null, facts: rulesOf(r) } : null,
  acts: [act("先記下來", "soft", "go"), act("指定 bot", "ink", "pick")],
});
/** 別人的連結說要看某個專案：他按了才過去 */
const open = (u, r) => screen("ask", { now: "要打開嗎？", said: "", kick: "要去看專案", title: r.title, note: r.note, acts: [AGAIN, act("打開", "ink", "go")] });
/** 他在問我，不是要交代事情 */
function answer(u, r) {
  const to = wayOf(r);
  return screen("ask", {
    now: "回你一句", said: "", kick: { desk: "現在的狀況", where: "找到了", rule: "現在的規矩", private: "這個不能放" }[u.ask] || "先問你一下", title: r.title, note: r.note,
    asides: [r.tip ? act(`改成「${r.tip}」`, "plain", "tip", "swap", r.tip) : null, r.plain ? null : act("這是要交代的事", "plain", "job", "arrow-r")].filter(Boolean),
    acts: to ? [AGAIN, act(r.go === "cset" ? "到設定改" : "去看看", "ink", "way", "", to)] : [act("再說一次", "ink", "again", "mic")],
  });
}
const TALK_AGAIN = [TYPE, act("再說一次", "ink", "again", "mic")];
/** 是規矩，但聽不出在說哪一種事：什麼都沒改，請他講清楚 */
const vague = (u, r) => screen("huh", { now: "差一點", said: "redo", kick: "再說清楚一點", title: r.title, note: r.note, tries: { title: "可以這樣說", list: RULE_TIPS.map((text) => ({ text, note: "點一句看看" })) }, acts: TALK_AGAIN });
const huh = (u, r) => screen("huh", { now: "沒聽懂", said: "", kick: "再說一次好嗎", title: r.title, note: r.note, tries: { title: "可以這樣說", list: examples().slice(0, 3) }, acts: TALK_AGAIN });

const VIEW = { job: plan, rule, note: rule, project: rule, open, unsure, ask: answer, vague, huh };
/** 看懂之後那一張 */
export const heardScreen = (u, r) => VIEW[u.kind](u, r);
/** 這是示範、按了才會真的動的那幾種：上面要寫清楚「什麼都還沒動」 */
export const stillDemo = (u) => ["job", "rule", "note", "project", "open", "unsure"].includes(u?.kind);

/** 聽起來只說一半，或說到一半離開了 */
export const halfScreen = (away) => screen("half", {
  now: away ? "你剛剛離開了" : "好像還沒說完", tip: away ? "先記到這裡，要接著說嗎？" : "後面還有嗎？接著說，前面的不用重講",
  acts: [act("就這些", "soft", "think"), act("接著說", "ink", "more", "mic")], hint: "接著說",
});

/** 一個字都沒聽到：用一句話說清楚為什麼，後面一定有路走（再試、打字、看示範）。why＝這台裝置自己的說法 [大字, 補充] */
const FAIL = { empty: ["捷徑傳來的是空的", "可能還沒開口就結束了，再說一次就好"], silent: ["沒聽到聲音", "靠近手機一點，再說一次"], network: ["網路斷了一下", "聽懂說話要連網路。換個收訊好的地方再試一次"],
  tap: ["點一下，開始說", "從別的地方打開的，不會自己開始聽。你點了才算"] };      // tap＝別的 app、網頁叫出來的（手機 app）：麥克風不會自己打開
export function failScreen(kind, why = null) {
  const tap = kind === "tap", quiet = tap || kind === "silent" || kind === "empty", [title, note] = why || FAIL[kind] || FAIL.silent, off = kind === "unavailable";
  return screen("deaf", {
    now: tap ? "還沒開始聽" : quiet ? "沒聽到" : "改看示範，或用打字的", title, note, tries: { title: quiet ? "不知道怎麼說？點一句看看" : "點一句，看看會怎麼做", list: quiet ? examples().slice(0, 3) : examples() },
    acts: off ? [{ ...TYPE, kind: "ink" }] : [TYPE, act(tap ? "開始說" : quiet ? "再說一次" : "再試一次", "ink", "again", "mic")], hint: tap ? "開始說" : "再試一次",
  });
}
/** 改用打字。deaf＝這裡不能用麥克風 */
export const typeScreen = (deaf) => screen("type", {
  now: "用打的也一樣", title: "要做什麼事？", note: deaf ? "點手機鍵盤上的麥克風，一樣可以用講的" : "幾件事一起說也可以",
  acts: [deaf === "unavailable" ? act("看示範", "soft", "again", "play") : act("用講的", "soft", "again", "mic"), act("打好了", "ink", "done", "check")],
});
export const TYPE_EG = "例如：查一下今天的訂單，然後回覆客人";

/* ---------- 照這樣做 ---------- */

/** 開始做了。沒按就開始的：把派了什麼、幾點好、記住了什麼說一遍，說錯了馬上可以收回 */
export function doneScreen(got, u, r) {
  const c = got.started, alone = u.alone, fresh = got.skills.some((k) => !k.again), noted = got.notes.some((n) => !n.again);
  return screen("done", {
    now: alone ? "直接開始了" : "收到", title: c.recurring ? (c.was ? "改好了" : c.again ? "本來就有排了" : "排好了") : "收到，這就去做", note: alone ? r.title : fresh || noted ? `${fresh ? "你的規矩" : "要記的事"}也記住了` : "",
    lines: alone ? [whenSay(u, r)[0], r.asks, r.free, ...r.rules.map((k) => (k.icon && !k.note ? k.text : `記住了：${k.text}`)), ...r.projects.map((x) => `「${x}」專案開好了`)].filter(Boolean) : [],
    acts: alone ? [act("復原", "soft", "undo", "undo"), act("去看看", "ink", "see")] : [], hint: "收到了",
  });
}

/** 沒有要馬上做的事：記住了規矩、停下來了、開關換了、換人做了、專案開好了。改到什麼一條一條說清楚，說錯了按「復原」 */
export function keptScreen(got, u, r, now = clockNow()) {
  const rules = got.skills.length > 0, fresh = [...got.skills, ...got.notes].some((k) => !k.again), opened = got.projects.some((p) => p.isNew);
  const all = [...sayChanges(got, { now }), ...r.rules.filter((k) => !k.icon), ...sayNotes(got)], changed = all.filter((k) => k.icon && !k.note);      // 已經做好了：說「記在哪」「停下來了」，不說「會」
  const touched = got.stopped.length + got.drop.length + got.shut.length + (got.duty?.back.length || 0) > 0 || got.auto !== null || !!got.daily?.back, n = (got.back?.steps.length || 0) + (got.back?.begun?.length || 0);
  const title = !fresh && !touched && !opened && got.noRoom.length ? noRoomSay(got.noRoom).title : fresh ? "記住了" : got.stopped.length ? stopTitle(got.stopped) : got.auto !== null ? (got.auto ? "自動執行打開了" : "自動執行關掉了") : got.duty?.back.length ? "換好了" : got.daily?.back ? (got.daily.turns.every((x) => x.how === "off") ? "先關掉了" : "調好了") : got.drop.length ? "收回了" : got.shut.length ? "收掉了" : opened ? "開好了"
    : got.missed.length ? (got.missed.every((x) => x.nvm) ? (got.missed.some((x) => x.nvm !== "job") ? "好，那句不算" : `好，${got.missed.length > 1 ? "這幾件" : "這件"}不做`) : got.missed.some((x) => x.on) ? "好，照樣做" : got.missed.some((x) => x.doing?.length) ? "沒有停下任何一件" : got.missed.some((x) => x.idle) ? "沒有停著的事" : "沒有要停的") : rules || got.notes.length ? `這${rules ? "條" : "件"}本來就記著` : "本來就是這樣";
  const rows = [...all.filter((k) => !(changed.length === 1 && k === changed[0] && title === k.text)), ...got.projects.map((p) => ({ text: `「${p.project.name}」專案`, hint: "提到它的事，都收在一起" })), ...(got.noRoom.length ? [{ text: noRoomSay(got.noRoom).note, hint: "" }] : [])];
  const { also } = r;                   // 他順便問的那一句，回答放在下面
  return screen("kept", {
    now: fresh ? (rules ? "已存成技能" : "放進共用記憶了") : touched ? "改好了" : opened ? "專案開好了" : got.noRoom.length || got.missed.length ? "沒有動到任何東西" : "這個本來就有",
    title, note: rows.length === 1 ? rows[0].text : rows.length ? "" : changed.length < 2 ? changed[0]?.hint || "" : "",
    lines: [...(rows.length > 1 ? rows.map((k) => k.text) : rows[0]?.hint && !rules ? [rows[0].hint] : []), n ? `正在等你的 ${n} 件，也直接開始了` : ""].filter(Boolean),
    also: also ? { kick: u.asked.text, title: also.title, note: also.note } : null,
    asides: [all.some((k) => k.halt) ? act(`改說「${HALT_ALL}」`, "plain", "say", "pause", HALT_ALL) : null, seeOf(got, also, rules)].filter(Boolean),
    acts: [fresh || opened || touched ? act("復原", "soft", "undo", "undo") : act("再說一件", "soft", "again", "mic"), act("好了", "ink", "close")],
    hint: "再說一件",
  });
}
const stopTitle = (list) => (list.every((h) => h.how === "yes") ? "同意了" : list.every((h) => h.how === "go") ? "接著做了" : list.every((h) => h.how === "ask") ? "會先問你" : list.some((h) => ["move", "shift", "rule", "fix"].includes(h.how)) ? "改好了" : "停下來了");
function seeOf(got, also, rules) {
  const see = (text, icon, way) => act(text, "plain", "way", icon, way);
  if (also) { const to = wayOf(also); return to ? see("去看看", "arrow-r", to) : null; }
  if (got.stopped.length) return see("看進度", "branch", { tab: "tree" });
  if (got.shut.length) return see("看專案", "folder", { route: "projects" });
  if (got.auto !== null) return see("看設定", "sliders", { route: "cset" });
  if (got.duty) return see("看 bot", "bot", { tab: "bots" });
  if (got.daily) return see("看排程", "calendar", { tab: "schedule", params: { view: "recur" } });
  if (rules || got.drop.length) return see("看全部技能", "book", { route: "modules", params: { tab: "skills" } });
  if (got.notes.length && !got.projects.length) return see("打開專案", "folder", { route: "project", params: { id: got.notes[0].project } });
  return got.projects.length ? see("打開專案", "folder", { route: "project", params: { id: got.projects[0].project.id } }) : null;
}
/** 帶他去看 bot 開工；固定排程去看排程 */
export const seeWork = (started) => (started.recurring ? { tab: "schedule", params: { view: "recur" } } : { tab: "bots", params: { launch: started.task.id } });
/** 到了那一頁還要不要說一聲（沒按就開始的、順便記了規矩的，那一頁上可以復原） */
export const worthTelling = (got, u) => u.alone || [...got.skills, ...got.notes].some((k) => !k.again);
