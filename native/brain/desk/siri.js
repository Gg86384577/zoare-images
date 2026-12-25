// 「嘿 Siri」：不用打開 app 就能交代事情、問做到哪、同意、叫它現在去做。聽和唸是 Siri 的事（QBI/Voice/Hey.swift）；該回哪一句、要不要動手在這裡。
//
// 每一個動作都回一樣的東西：
//   how   done 說完就好｜sure 要他點頭（yes、no＝兩個回答的字）｜again 沒聽懂，再問一次｜open 要打開 app 才能接著做（go＝去哪一頁；空的就是把這句話攤開給他看）
//   say   Siri 整句唸出來的話
//   card  同一件事的小卡片：{ kick 小標, title 大字, rows: [{ k 哪一種顏色, t }] }
//
// 會花錢的、傳給很多人的、收不回來的，不管怎麼說都不能用講的同意。
import { clockNow, confirmPlan, desk, inbox, isReal } from "../../../app/js/data/console.js";
import { chiefName } from "../../../app/js/data/crew.js";
import { DAILY, dailyNow, dailyOf, listDaily } from "../../../app/js/data/daily.js";
import { handOver } from "../../../app/js/data/handover.js";
import { kindsOf } from "../../../app/js/data/dispatch.js";
import { deskNow, spoken } from "../../../app/js/data/say.js";
import { link, linkNote } from "../../../app/js/data/work.js";
import { sync } from "../../../app/js/live/bots.js";
import { sp } from "../../../app/js/core/format.js";
import { toHant } from "../../../app/js/core/hant.js";
import { nowSay, pickNow } from "../../../app/js/console/everyday.js";
import { SIRI, SIRI_HARD, SIRI_LOCKED, examples, readSaid, voice } from "../../../app/js/console/heard.js";
import { afterOf, agree, callHelp, canCall, draftOf, needKey, sortNeeds, stuckTip, stuckWhy } from "../../../app/js/console/inbox.js";
import { itemOf } from "./kit.js";

/* ---------------------------------------------------------------- 跟伺服器對一次 */

const WAIT = 8000, SOON = 6000;            // Siri 一次只等幾十秒：收訊不好就用手上有的
const met = (opt, ms) => (isReal() ? Promise.race([sync(opt), new Promise((ok) => setTimeout(() => ok(false), ms))]) : Promise.resolve(true));
/** 剛剛交代的、同意的馬上送出去（app 在背後，等一下可能就睡著了）。送不出去的話要說的那一句 */
async function sent() {
  if (await met({ look: false }, SOON)) { const n = linkNote(); return n && n.go !== "mine" ? "" : n ? "不過現在是另一支手機在分配工作，這裡的還不會動" : ""; }
  return link.get().error === "login" ? "不過後台還沒連上，打開 QBI bot 連好才會開始" : "不過現在連不上網路，打開 QBI bot 的時候會再送一次";
}

/* ---------------------------------------------------------------- 一、交代事情 */

const row = (k, t) => ({ k, t });
const done = (say, card) => ({ how: "done", say, yes: "", no: "", key: "", go: "", card });
const card = (kick, title, rows = []) => ({ kick, title: sp(title), rows: rows.filter((x) => x?.t && x.t !== title).slice(0, 3) });

/** 聽懂了嗎、會怎麼做。還沒動手 */
function heard(said) {
  const { u, r } = readSaid(said), kick = `${chiefName()}聽到了`;
  if (["huh", "vague"].includes(u.kind)) return { u, how: "again", say: spoken(r.title, "再說一次好嗎？"), card: card(kick, r.title) };
  if (u.kind === "ask") return { u, how: "done", say: r.say, card: card("回你一句", r.title) };
  if (u.kind === "unsure") return { u, how: "open", say: spoken("這句我沒聽出要交給誰", "先幫你記下來了，打開 QBI bot 選一個來做"), card: card(kick, r.title) };
  if (u.kind === "open") return { u, how: "open", say: "打開 QBI bot 就帶你去看。", card: card(kick, r.title) };
  return { u, how: u.alone ? "go" : "sure", say: r.say, card: card(kick, r.title, [row("need", r.asks), row("done", r.free), ...r.rules.map((x) => row("done", x.text))]) };
}
const YES = { yes: "開始", no: "先不要" };
/** 一句話從聽到做完。sure＝他點頭了 */
async function siriTell({ said = "", sure = false }) {
  const x = heard(said), out = { yes: "", no: "", key: "", go: "", say: x.say, card: x.card };
  if (x.how === "again" || x.how === "done" || x.how === "open") return { ...out, how: x.how };
  if (x.how === "sure" && !sure) return { ...out, ...YES, how: "sure" };
  const got = handOver(said);
  if (got.task) confirmPlan(got.task.id);
  return { ...out, how: "done", say: spoken(sure ? "收到，這就去做" : x.say, await sent()) };
}

/* ---------------------------------------------------------------- 二、做到哪了 */

const shortOf = (x) => dailyOf(x.r)?.short || x.title;
function progress(now = clockNow()) {
  const d = deskNow(desk.get(), now), first = sortNeeds(inbox())[0], ran = listDaily(now).filter((x) => x.on && x.n), n = linkNote();
  const top = first ? `最急的是「${first.task.title}」，${first.kind === "approve" ? "等你同意" : "卡住了"}` : "", did = ran.length ? `今天${ran.map((x) => `${shortOf(x)} ${x.n} 次`).join("、")}` : "";
  return done(spoken(sp(d.text), top, sp(did), n && n.go !== "mine" ? `${n.b}，${n.t}` : ""), card("現在", d.text.replace(/^現在/, ""), [first ? row(first.kind === "approve" ? "need" : "stuck", first.task.title) : null, row("done", sp(did))]));
}
async function siriNow() {
  await met({}, WAIT);
  return progress();
}

/* ---------------------------------------------------------------- 三、有什麼等我 */

/** 草稿唸前面一段：小點、網址、井字號不唸 */
function sample(d, max = 70) {
  const all = d.lines.map((x) => x.replace(/https?:\/\/\S+/g, "").replace(/[#＃]\S+/g, "").replace(/^[\s・•📌*\-–—]+/u, "").trim()).filter(Boolean).join("，"), t = [...all];
  if (t.length <= max) return all;
  const cut = t.slice(0, max).join(""), at = Math.max(...["，", "。", "！", "；", "、"].map((c) => cut.lastIndexOf(c)));
  return `${at > max / 2 ? cut.slice(0, at) : cut}，後面還有`;
}
/** 可以用講的決定的：發文、回客人、報價這種收得回來的，還有叫別的 bot 來解決。其他的（花錢、群發、刪檔、改網站、寄貨…）一定要看過。AI 自己說要先問的，裡面提到錢也要看過 */
const SAYABLE = new Set(["post", "quote", "cs", "patrol", "member", "copy", "poster", "catalog"]), MONEY = /付款|付錢|匯款|轉帳|下單|退款|退錢|刪除|刪掉/;
const bySay = ({ kind, step, task }) => (kind === "stuck" ? canCall({ step, task }) : !step.gate?.hard && kindsOf(step).every((k) => SAYABLE.has(k)) && !(step.asked && MONEY.test(toHant(step.draft || ""))));
/** 說一件，問他要不要 */
function askOne(it, before, left) {
  const { task, step } = it, key = needKey(it), more = left > 1 ? `一共 ${left} 件在等你` : "";
  const out = { how: "sure", key, go: "" };
  if (it.kind === "stuck") return { ...out, yes: "叫別的 bot 解決", no: "先放著", say: spoken(before, sp(more), `「${task.title}」，卡住了`, stuckWhy(step), "要叫別的 bot 來解決嗎？"), card: card("卡住了", task.title, [row("stuck", stuckWhy(step)), row("", stuckTip(step, task.round))]) };
  const d = draftOf(task, step), text = sample(d), facts = d.facts.slice(0, 2).map(([k, v]) => `${k}：${v}`).join("，"), what = `${d.label.replace(/（草稿）$/, "")}`;
  return { ...out, yes: "同意", no: "先放著", say: spoken(before, sp(more), `「${task.title}」，等你同意`, text ? `${what}：${text}` : facts, afterOf(it).text, "要同意嗎？"), card: card("等你同意", task.title, [row("need", what), row("", text || facts)]) };
}
/** 還有沒說完的、要打開 app 看的：最後說的那一句 */
function restOf(before, skip) {
  const all = sortNeeds(inbox()), look = all.filter((it) => !bySay(it)), later = all.length - look.length;
  if (!all.length) return done(spoken(before, before ? "都處理好了" : "現在沒有事情在等你", before ? "" : sp(deskNow(desk.get(), clockNow()).text)), card("等你處理", before ? "都處理好了" : "沒有事情在等你"));
  const say = [later ? `先放著的有 ${later} 件，想好了再說一次` : "", look.length ? `${later || before ? "另外" : ""}有 ${look.length} 件要看過才能按，打開 QBI bot 就看得到` : ""];
  return { ...done(spoken(before, ...say.map(sp)), card("等你處理", `還有 ${all.length} 件`, all.map((it) => row(it.kind === "approve" ? "need" : "stuck", it.task.title)))), how: look.length ? "open" : "done", go: look.length ? "inbox" : "" };
}
/** 下一件。first＝剛開始（先跟伺服器對一次）；yes＝上一件他點頭了；skip＝他說先放著的 */
async function siriNext({ first = false, yes = "", skip = [], stop = false } = {}) {
  let before = "";
  if (first) await met({}, WAIT);
  if (yes) {
    let it = null;
    try { it = itemOf(yes); } catch { before = "這一件已經處理好了"; }
    if (it && !bySay(it)) return restOf("", skip);      // 說到一半變成要花錢的：不能用講的
    if (it) {
      if (it.kind === "stuck") { callHelp(it); before = "好，叫別的 bot 去看了"; } else before = agree(it) ? "好，同意了" : "這一件已經處理好了";
      before = [before, await sent()].filter(Boolean).join("。");
    }
  }
  const list = sortNeeds(inbox()).filter((it) => bySay(it) && !skip.includes(needKey(it)));
  return stop || !list.length ? restOf(before, skip) : askOne(list[0], before, first ? inbox().length : 0);
}

/* ---------------------------------------------------------------- 四、現在就去做 */

/** what＝cs 回客人、patrol 海巡、order 看訂單、news 看新品 */
async function siriChore({ what }) {
  const got = pickNow(what), name = DAILY.find((d) => d.key === what)?.short || "";
  if (!got) return done(spoken(`找不到${name || "這一件"}`), card(name || "每天做的事", "找不到"));
  const say = nowSay(got);
  return done(spoken(say, got.made ? await sent() : ""), card(name, say));
}

export const siriActs = { siriTell, siriNow, siriNext, siriChore };

/* ---------------------------------------------------------------- 「嘿 Siri」那一頁 */

const me = (t) => ({ me: true, t }), it = (t) => ({ me: false, t });
/** 點一句，看 Siri 會怎麼回：照現在真的情況說，什麼都不會動 */
function sampleTalk(id, what) {
  const s = SIRI.find((x) => x.id === id) || SIRI[0], name = DAILY.find((d) => d.key === what)?.short || "海巡", ask = me(`嘿 Siri，${s.id === "go" ? `叫 QBI bot 去${name}` : s.say}`);
  if (s.id === "tell") { const said = examples()[0].text; return [ask, it(s.ask), me(said), it(heard(said).say)]; }
  if (s.id === "now") return [ask, it(progress().say)];
  if (s.id === "go") { const got = dailyNow(what || "patrol", { dry: true }); return [ask, it(got ? spoken(nowSay(got)) : "找不到這一件。")]; }
  const all = sortNeeds(inbox()), one = all.find(bySay);
  if (!one) return [ask, it(restOf("", []).say)];
  const q = askOne(one, "", all.length);
  return [ask, it(q.say), me(q.yes), it(one.kind === "stuck" ? "好，叫別的 bot 去看了。" : "好，同意了。")];
}
/** 整頁要寫的。id＝正在看哪一句；what＝第四句換成哪一件 */
export function siri({ id = "tell", what = "patrol" } = {}) {
  return {
    title: "手沒空，用講的就好", sub: "裝好就能說，不用打開 QBI bot。", name: chiefName(),
    says: SIRI.map((x) => ({ id: x.id, say: x.say, does: x.does })), at: id, chores: DAILY.map((d) => ({ id: d.key, name: d.short })), what,
    talk: sampleTalk(id, what), note: "點一句，看 Siri 會怎麼回。這裡只是看看，什麼都不會動。",
    locked: SIRI_LOCKED, hard: SIRI_HARD, aloud: voice.get().aloud, eg: examples().map((x) => ({ text: x.text, note: x.note })),
    faq: [
      { q: "Siri 聽不懂「QBI」", a: "三個字母分開唸，或改說「調度員」：「嘿 Siri，叫調度員去海巡」一樣可以。" },
      { q: "不想喊 Siri", a: "有動作按鈕的 iPhone：到「設定」，點「動作按鈕」，滑到「捷徑」，選 QBI bot 的「交代事情」。以後按住側邊那顆就能講。" },
      { q: "說錯了怎麼辦", a: "再叫一次，說「剛剛那件取消」。或打開 QBI bot，點那件事，按「取消」。已經送出去的收不回來。" },
      { q: "會不會錄音", a: "不會。聲音由 iPhone 變成文字，QBI bot 只收到文字。" },
    ],
  };
}
