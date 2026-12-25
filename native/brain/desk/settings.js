// 設定：要不要問你、什麼時候可以對外發、顏色。寫什麼字、按了會怎樣，都在 app/js/console/cset.js（跟網頁同一份）。
import { ASKS, getModule } from "../../../app/js/data/dispatch.js";
import { chiefName } from "../../../app/js/data/crew.js";
import { clockNow, desk } from "../../../app/js/data/console.js";
import { clockText, isLive } from "../../../app/js/console/view.js";
import { feedOf } from "../../../app/js/console/inbox.js";
import { askOf, flipAsk } from "../../../app/js/console/askrow.js";
import * as S from "../../../app/js/console/cset.js";
import { at } from "../../../app/js/live/api.js";
import { chiefFace, facesOf } from "./kit.js";

const { SET } = S;
const part = ([title, sub]) => ({ title, sub });

/** 對外發送的時段：兩頭各能調到幾點、現在在哪裡、排著幾件要送 */
function hours(now) {
  const h = S.hourFacts(now);
  return {
    ...part(SET.hours), from: h.from, to: h.to, can: SET.can, ok: h.ok, state: h.state, at: Math.round(h.at * 1e4) / 1e4, now: h.now, say: h.say, note: S.outNote(now), quiet: SET.quiet, who: SET.who, ...facesOf(S.outMods()), names: S.outMods().map((id) => getModule(id).name).join("、"),
    ends: [["from", SET.from, h.fromText], ["to", SET.to, h.toText]].map(([id, name, text]) => ({ id, name, text, less: h.can[id][0], more: h.can[id][1] })),
  };
}
/** 示範時間：走多快、暫停（正式版照真的時間走，沒有這一段） */
function demo(now) {
  const { i, note } = S.speedNow(), playing = !!desk.get().playing;
  return { ...part(SET.demo), clock: clockText(now), playing, ...S.playText(playing), speeds: S.SPEEDS.map((x) => ({ id: String(x.v), name: x.name })), at: String(S.SPEEDS[i].v), note };
}
/** 最下面那一區：示範版是重設，正式版是清空 */
function wipe() {
  const [title, sub] = isLive ? S.wipeNow() : ["", ""], [btn, text] = isLive ? SET.empty : SET.reset;
  return { title, sub, btn, text, bring: S.canBring() ? SET.bring : "" };
}

export function cset() {
  const now = clockNow(), [kick, go] = S.chiefSay(), autos = S.autoRows();
  return {
    title: SET.title, sub: SET.sub, chief: { face: chiefFace(), kick, name: chiefName(), go },
    autos: autos.map((x) => ({ id: x.id, name: x.title, text: x.text, say: x.say, on: x.on, lock: x.lock })), lead: S.leadNow(),
    asks: { ...part(SET.asks), rows: ASKS.map((a) => askOf(a)) },
    did: { title: SET.did, none: SET.didNone, rows: S.didRows().map((f) => ({ id: f.id, ...feedOf(f) })) },
    brain: { title: SET.brain, rows: S.brainRows().map(([id, icon, title, text]) => ({ id, icon, title, text })) },
    hours: hours(now), color: { title: SET.color[0], text: SET.color[1] }, demo: isLive ? null : demo(now), wipe: wipe(), law: isLive ? { name: SET.law[0], url: at(SET.law[1]) } : null,
  };
}

export const settingActs = {
  /** 最上面那四個開關 */
  auto: ({ id, on }) => { S.flipAuto[id]?.(!!on); return !!S.autoRows().find((x) => x.id === id)?.on; },
  /** 哪一種事直接做、先問你（每個功能那一頁也用） */
  askOn: ({ id, on }) => { flipAsk(id, !!on); return !!ASKS.some((a) => a.id === id && askOf(a).on); },
  hour: ({ id, by }) => S.stepHour(id === "to" ? "to" : "from", by < 0 ? -1 : 1),
  speed: ({ id }) => { if (S.SPEEDS.some((x) => String(x.v) === id)) S.pickSpeed(Number(id)); },
  /** 重設示範資料（正式版：清空 bot 的事）；關掉 app 之前都拿得回來 */
  wipe: () => S.wipe(globalThis.ZO_CHANGED),
  bring: () => S.bring(globalThis.ZO_CHANGED),
};
