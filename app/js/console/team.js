// 調度台 — 一件事的隊伍：每一站是哪個 bot 在做、做到哪。
// 樹狀圖、總覽、任務頁、交代的方案、排程、bot 區都用這一排，長得一樣才不用重新認：
//   臉＝誰在做（眼睛和角落的小牌子說它現在怎樣）｜字＝做什麼｜框在一起＝可以同時做｜中間的線變綠＝做完了

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { botOf, whoDoes, teamCount, teamText } from "../data/crew.js";
import { getModule } from "../data/dispatch.js";
import { BotFace, AiMark } from "./botface.js";

/** 一站的狀態 → 臉的表情 */
export const FACE = { run: "work", wait: "wait", stuck: "stuck", todo: "next", done: "done" };

/** 功能的代號 → 負責的 bot；一站 → 做這一站的 bot（可能是你點名的、分給它一起做的專案） */
const seatOf = (x) => (typeof x === "string" ? botOf(x) : whoDoes(x));
/** 是誰做的：「Q比（文案）」；名字跟功能一樣的（「客服」負責客服）只寫一次。給功能的代號或一站都可以 */
export function whoText(x) {
  const fn = getModule(x?.module || x)?.name || "這一站", bot = seatOf(x);
  return !bot || bot.name === fn ? fn : `${bot.name}（${fn}）`;
}
/** 那個 bot 的臉（state＝那一站的狀態）。給功能的代號或一站都可以 */
export const FaceOf = (x, { state = "todo", size = "sm", cls = "" } = {}) => {
  const bot = seatOf(x);
  return bot ? BotFace(bot, { state: FACE[state] || state, size, cls }) : null;
};

const BADGE = { done: () => icon("check", "ic-xs"), wait: () => "你", stuck: () => "!" };

/** 把站照「第幾段」分組：同一段的可以同時做 */
export function stagesIn(steps) {
  const out = [];
  steps.forEach((s, i) => { const k = s.stage ?? i; (out[k] ||= []).push(s); });
  return out.filter(Boolean);
}

/** 這一站卡住過、別的 bot 來幫忙的：誰、現在是不是還在幫。沒有就是 null（「3 個 bot」算進它，畫面上也要看得到它） */
export function mateOf(s) {
  const f = s.fix || (s.fixed || []).filter((x) => x.who !== s.module).pop(), bot = f && f.who !== s.module ? botOf(f.who) : null;
  return bot && bot.id !== whoDoes(s)?.id ? { who: f.who, bot, now: !!s.fix } : null;
}

/**
 * 一排隊伍。task＝viewOf() 的結果
 *   size  臉多大："xs"（卡片裡）｜"sm"（大一點）
 *   ready 還沒開始的方案：大家都是醒著等出動，不是「還沒輪到」
 *   name  下面寫什麼："fn" 做什麼（功能名）｜"bot" 誰（bot 的名字，跟功能不一樣的下面再補一行）
 *   note  名字下面再多寫一行（例：幾點做完）；給一個函式 (站) => 文字
 *   max   最多畫幾站，多的收成「+N」
 */
export function TeamStrip(task, { size = "xs", ready = false, name = "fn", note = null, max = 0, cls = "" } = {}) {
  let left = max || Infinity, cut = 0;
  const stages = stagesIn(task.steps).map((st) => { const keep = st.slice(0, Math.max(0, left)); left -= keep.length; cut += st.length - keep.length; return keep; }).filter((x) => x.length);
  const Mem = (s) => {
    const bot = whoDoes(s), fn = getModule(s.module)?.name || "";
    const state = ready ? "idle" : FACE[s.state] || "next";
    const mate = ready ? null : mateOf(s);
    const badge = !ready && BADGE[s.state] ? html`<b class="team-badge">${BADGE[s.state]()}</b>` : ready && s.gate ? html`<b class="team-badge is-ask">你</b>` : null;
    return html`<span class="team-mem is-${state}" data-step=${s.id}>
      <span class="team-face">${bot ? BotFace(bot, { state, size }) : null}${mate ? html`<span class="team-mate">${BotFace(mate.bot, { state: mate.now ? "work" : "done", size: "xs" })}</span>` : null}${badge}</span>
      <span class="team-name">${name === "bot" ? bot?.name || fn : fn}</span>
      ${name === "bot" && bot && bot.name !== fn ? html`<span class="team-fn">${fn}</span>` : null}
      ${note ? html`<span class="team-note num">${note(s)}</span>` : null}
    </span>`;
  };
  const done = (st) => st.every((s) => s.state === "done");
  return html`<span class="team ${size === "xs" ? "is-xs" : ""} ${cls}" role="img" aria-label=${sayTeam(task, ready)}>
    ${stages.map((st, i) => [i ? html`<i class="team-go ${done(stages[i - 1]) ? "is-done" : ""} ${done(stages[i - 1]) && st.some((s) => s.state === "run") ? "is-now" : ""}"></i>` : null,
      html`<span class="team-stage ${st.length > 1 ? "is-many" : ""}">${st.map(Mem)}</span>`])}
    ${cut ? html`<i class="team-go"></i><span class="team-mem is-more"><b class="team-more num">+${cut}</b><span class="team-name">還有</span></span>` : null}
  </span>`;
}

/** 旁白唸的：「4 站：訂單做完了，客服正在做…」 */
export function sayTeam(task, ready) {
  const w = { done: "做完了", run: "正在做", wait: "等你同意", stuck: "卡住了", todo: "還沒輪到" };
  return `${task.steps.length} 站：${task.steps.map((s) => (ready ? `${whoText(s)}${s.gate ? "要你同意" : ""}` : `${whoText(s)}${w[s.state] || ""}${mateOf(s) ? `（${whoText(mateOf(s).who)}來幫忙）` : ""}`)).join("，")}`;
}

/** 隊伍下面那一行：「3 個 bot・2 個正在做」＋每個 AI 出幾個 */
export function TeamLine(task, { ai = true, cls = "" } = {}) {
  const n = teamCount(task);
  if (!n.total) return null;
  const st = n.run ? "is-run" : n.stuck ? "is-stuck" : n.wait ? "is-need" : n.todo ? "is-wait" : "is-done";
  return html`<span class="team-line ${st} ${cls}"><b class="t-caption">${teamText(task)}</b>${ai ? n.byAi.map((x) => html`<span class="ai-tag">${AiMark(x.ai)}${x.ai.name}${n.byAi.length > 1 ? ` ${x.n}` : ""}</span>`) : null}</span>`;
}

/** AI 的名牌：頭形＋名字 */
export const AiTag = (ai, beside = "") => (ai ? html`<span class="ai-tag">${AiMark(ai)}${beside === ai.name ? null : ai.name}</span>` : null);      // beside＝旁邊已經寫的名字：同名就只放標誌
