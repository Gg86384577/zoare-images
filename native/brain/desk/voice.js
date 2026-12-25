// 用講的交代：聽到一句話 → 這張面板上要寫什麼、按了會怎樣。字和順序都在 app/js/console/heard.js（跟網頁同一份）。
// 聽、唸、聲音記號怎麼動是 Swift 的事（QBI/Voice）；這裡只管文字：把聽到的接起來、看懂、真的去做、收回。
import { cleanSay, seemsCut, SAY_MAX } from "../../../app/js/data/say.js";
import { handOver, takeBack } from "../../../app/js/data/handover.js";
import { confirmPlan } from "../../../app/js/data/console.js";
import { joinHeard, unfinished } from "../../../app/js/core/speech.js";
import { toast } from "../../../app/js/core/sheet.js";
import * as H from "../../../app/js/console/heard.js";
import { LEVEL, tellStarted, viewOf } from "../../../app/js/console/view.js";
import { listAis, teamCount, teamText } from "../../../app/js/data/crew.js";
import { MODULES } from "../../../app/js/data/dispatch.js";
import { listProjects } from "../../../app/js/data/memory.js";
import { aiMark, branch, chiefFace, chiefName } from "./kit.js";
import { factBlock } from "./give.js";

const go = (w) => (w ? { route: w.route || w.tab, params: w.params || {} } : null);
const btn = (x) => ({ text: x.text, kind: x.kind, icon: x.icon, run: x.run, say: typeof x.arg === "string" ? x.arg : "", go: x.arg && typeof x.arg === "object" ? go(x.arg) : null });
const says = (list) => list.map((x) => ({ text: x.text, note: x.note }));

/** heard.js 的一張畫面 → 手機要畫的東西 */
function draw(x) {
  const p = x.paper, t = p?.task, n = t ? teamCount(t) : null;
  return {
    phase: x.phase, now: x.now, said: x.said !== null, redo: x.said === "redo", kick: x.kick, level: x.level ? { k: x.level === "P1" ? "stuck" : "", t: (LEVEL[x.level] || LEVEL.P4).label } : null,
    title: x.title, note: x.note, tip: x.tip, lines: x.lines, hint: x.hint,
    paper: p ? { label: p.label, tree: t ? branch(viewOf(t), { ready: true }) : null, team: n?.total ? teamText(t) : "", ais: n?.total ? n.byAi.map((a) => ({ ai: aiMark(a.ai), n: n.byAi.length > 1 ? a.n : 0 })) : [], skill: p.skill ? factBlock(p.skill) : null, facts: p.facts } : null,
    tries: x.tries ? { title: x.tries.title, list: says(x.tries.list) } : null,
    also: x.also ? { kick: x.also.kick, title: x.also.title, note: x.also.note || "" } : null,
    asides: x.asides.map(btn), acts: x.acts.map(btn),
  };
}

/** 常講、又容易聽成別的字的詞：先告訴 iPhone 的語音辨識 */
const hints = () => [...new Set([chiefName(), ...MODULES.map((m) => m.name), ...listAis().map((x) => x.name), ...listProjects().map((x) => x.name), "以後都", "叫貨", "湊單", "拼單", "上架", "下架", "結單", "代購", "批發", "女裝", "現貨", "預購", "賣貨便", "後五碼", "宣傳圖", "文案", "吉伊卡哇", "三麗鷗", "史努比", "寶可夢", "Threads", "IG", "FB", "LINE"])].slice(0, 100);
/** 打開面板先要知道的：調度員叫什麼、唸不唸出來、在聽的時候寫的字、唸完停多久 */
export const mic = () => ({ name: chiefName(), chief: chiefFace("idle"), aloud: H.voice.get().aloud, words: H.HEARING, full: H.CAUTION.full, cut: H.CAUTION.cut, long: H.LONG_SAY, look: H.LOOK, eg: H.TYPE_EG, max: SAY_MAX, hints: hints() });
/** 聽到的字一段一段接起來。before＝接著說的前半句；parts＝辨識分幾次給的。more＝聽起來還沒說完，多等一下 */
export function ear({ before = "", parts = [] }) {
  const text = [...cleanSay(joinHeard([before, ...parts]))].slice(0, SAY_MAX).join("");
  return { text, more: unfinished(text), cut: seemsCut(text), full: [...text].length >= SAY_MAX };
}
/** 不能確定是他自己說的：一定要他按了才算 */
const must = (from) => ["demo", "link", "locked"].includes(from);
/** 說的時候沒在看 QBI bot 的畫面：會花錢、群發、收不回來的，也要按了才算 */
const away = (from) => ["link", "locked", "siri"].includes(from);
/**
 * 看懂這句話，還沒動手。from：demo 示範｜link 別人的連結帶來的｜locked 手機鎖著的時候說的｜siri 對 Siri 說的。alone＝不用按，直接去做（接著叫 hearGo）；left＝後面還有幾句在等。
 * cut＝說太久、說到滿了，後面的沒聽到：一定要他看過再按
 */
export function hear({ said = "", pick = "", asJob = false, from = "", left = 0, cut = false }) {
  const { u, r, look } = H.readSaid(said, { pick, asJob, ask: must(from) || !!cut, far: away(from) });
  const warn = from === "demo" ? (H.stillDemo(u) ? H.CAUTION.demo : "") : must(from) ? H.CAUTION[from](left) : "";
  return { alone: !!u.alone, say: r.say, screen: draw(H.heardScreen(u, r)), warn: [warn && { icon: { demo: "eye", locked: "lock" }[from] || "link", text: warn }, look.length && from !== "demo" && { icon: "shield", text: H.CAUTION.look(look) }].filter(Boolean) };
}
/** 其他幾張：half 只說一半、fail 聽不到、type 改用打字 */
export function hearOther({ kind, why = "" }) {
  if (kind === "half") return draw(H.halfScreen(why === "away"));
  if (kind === "type") return draw(H.typeScreen(why));
  const PHONE = {        // 手機 app 自己的說法：權限在 iPhone 的「設定」裡開
    denied: ["還沒讓我用麥克風", "到 iPhone 的「設定」找到 QBI bot，打開「麥克風」和「語音辨識」，再回來按「再試一次」"],
    unavailable: ["現在用不了語音辨識", "看看 iPhone 的「設定」→「一般」→「鍵盤」，「啟用聽寫」有沒有打開。也可以點一句看示範，或用打字的"],
  };
  return draw(H.failScreen(why, PHONE[why]));
}

let last = null;               // 剛剛做的那一句：{ got, u }（復原、到了那一頁再說一聲用）

export const voiceActs = {
  /** 到這裡才真的交代：規矩存起來、專案開好、方案排好、開始做 */
  hearGo({ said = "", pick = "", asJob = false, from = "", cut = false }) {
    const { u, r } = H.readSaid(said, { pick, asJob, ask: must(from) || !!cut, far: away(from) });
    if (u.kind === "open") return { screen: null, go: { route: "project", params: { id: u.open } }, alone: false };
    const got = handOver(said, pick, { asJob });
    got.started = got.task ? confirmPlan(got.task.id) : null;
    last = { got, u };
    if (!got.started) return { screen: draw(H.keptScreen(got, u, r)), go: null, alone: false };
    return { screen: draw(H.doneScreen(got, u, r)), go: go(H.seeWork(got.started)), alone: !!u.alone };
  },
  /** 帶他去看 bot 開工了（或沒等到就關掉）：沒按就開始的、順便記了規矩的，說一聲，讓他可以收回 */
  hearSeen({ closed = false } = {}) {
    if (last?.got.started && (closed || H.worthTelling(last.got, last.u))) tellStarted(last.got);
    last = null;
  },
  hearUndo() {
    if (!last) throw new Error("這一句已經收不回來了");
    toast(takeBack(last.got), { icon: "undo" });
    last = null;
  },
  /** 要不要唸出來 */
  aloud: ({ on }) => { H.voice.set({ aloud: !!on }); },
};
