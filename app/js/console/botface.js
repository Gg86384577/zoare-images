// 調度台 — bot 的臉。每個 bot 一張：頭的形狀看它是哪一家的 AI，顏色是它自己的（可以改），
// 眼睛和頭上的燈說它現在在幹嘛：
//   idle 待命（慢慢眨眼）｜work 在做事（眼睛來回看、手在動）｜wait 等你同意（眼睛睜大、舉牌）
//   stuck 卡住（眼睛打叉）｜next 等著上場（往旁邊看）｜off 關著（閉眼）｜done 做完（笑）
// 臉只是裝飾，旁邊一定有名字，所以旁白不唸。

import { html } from "../core/dom.js";
import { getAi } from "../data/crew.js";
import { botColor } from "../data/palette.js";

/** 每個 bot 眨眼的時間錯開（看代號決定，每次畫都一樣） */
const phase = (id) => [...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) % 9;

function Head() {
  return html`<i class="bf-head"><i class="bf-visor"><i class="bf-eyes"><i></i><i></i></i></i></i>`;
}

/**
 * BotFace(bot, { state, size })
 * bot＝crew.js 的一個 bot（要有 id、name、ai、color）；size："xs" 只有頭｜"sm"｜""｜"lg"
 */
export function BotFace(bot, { state = "idle", size = "", cls = "" } = {}) {
  const c = botColor(bot.color), shape = bot.shape || getAi(bot.ai)?.shape || "hex";
  return html`<span class="bf bf-${shape} is-${state} ${size ? `bf-${size}` : ""} ${cls}" style=${`--a:${c.a};--b:${c.b};--k:${phase(bot.id)}`} data-face=${bot.id} aria-hidden="true">
    <i class="bf-ant"></i><i class="bf-body">${[...bot.name][0] || ""}</i>${Head()}
  </span>`;
}

/** 調度員的臉：戴耳機，顏色跟著調度台的主色 */
export function ChiefFace({ state = "idle", size = "", cls = "" } = {}) {
  return html`<span class="bf bf-chief is-${state} ${size ? `bf-${size}` : ""} ${cls}" style="--k:2" data-chief aria-hidden="true">
    <i class="bf-ant"></i><i class="bf-body"></i>${Head()}<i class="bf-mic"></i>
  </span>`;
}

/** AI 的小標誌：那一家的頭形＋顏色（bot 的顏色可以各自不同，這個是整家的） */
export function AiMark(ai, cls = "") {
  const c = botColor(ai.color);
  return html`<span class="ai-mark bf-${ai.shape} ${cls}" style=${`--a:${c.a};--b:${c.b}`} aria-hidden="true"><i></i><i></i></span>`;
}
