// 接上 AI：Claude、ChatGPT、Grok、Muse 各接一次，之後它們自己來領工作；開新專案、新 Code 會自己報到，變成一個 bot。
// 步驟、每一句話都在 app/js/console/link.js（跟網頁同一份）。
//   link          每一家現在怎樣、自己加進來的 bot、常見問題
//   link {ai}     這一家怎麼接：一步一步照做，要貼的都有複製鈕
import { LIVE } from "../../../app/js/config.js";
import { sp } from "../../../app/js/core/format.js";
import { getAi } from "../../../app/js/data/crew.js";
import { link as store } from "../../../app/js/data/work.js";
import { FAQ, LINK, SURE, joinedRows, linkCheck, linkFresh, linkMine, linkOf, linkOff, linkRows, linkSay, linkSteps, linkTry, linkUrl, urlOf } from "../../../app/js/console/link.js";
import { aiMark, botFace, chiefFace, tag } from "./kit.js";

const row = (x) => ({ id: x.id, name: x.name, k: x.k, line: x.line, tag: tag(x.tag), ai: aiMark(x.ai) });
const sure = (x) => ({ title: x.title, text: x.text, yes: x.yes, no: "取消" });

function all() {
  const rows = linkRows(), say = linkSay(rows), got = joinedRows();
  return {
    title: say.title, sub: say.sub, chief: chiefFace(rows.some((x) => x.k === "on") ? "work" : "idle"), rows: rows.map(row), siri: { title: LINK.siri.name, text: LINK.siri.app },
    joined: LINK.joined, joinedSub: LINK.joinedSub, none: LINK.none, mine: got.slice(0, LINK.show).map((x) => ({ id: x.id, name: x.name, line: x.line, kind: x.kind, face: botFace(x.bot, "idle") })),
    more: got.length > LINK.show ? LINK.more(got.length) : "", sample: LIVE ? "" : LINK.tries[1], faq: FAQ.map(([q, a]) => ({ q, a })),
  };
}
function one(id) {
  const x = linkOf(id);
  if (!x) return null;
  const name = x.name, s = store.get();
  return {
    ...row(x), title: sp(`接上 ${name}`), url: LIVE ? urlOf(id) : "", live: !!LIVE, ready: !LIVE || !!urlOf(id), login: s.error === "login", demo: LIVE ? "" : LINK.demo,
    how: LINK.how, howSub: LINK.howSub, names: LINK.names, keep: LINK.keep, keepSub: LINK.keepSub, fresh: LINK.fresh, off: LINK.off, sureFresh: sure(SURE.fresh(name)), sureOff: sure(SURE.off(name)),
    wait: LINK.wait, fail: s.error === "login" ? LINK.login : LINK.fail, again: s.error === "login" ? LINK.enter : LINK.again,
    cta: x.k === "on" ? "" : LIVE ? LINK.check : LINK.tries[0],      // 接上、也來領過工作了，就不用再看
    steps: linkSteps(id).map((t) => ({ n: t.n, title: t.t, how: t.p, copy: t.copy, key: t.key, plain: t.url, label: t.label, hint: t.hint, bare: t.bare, ok: t.ok, can: !!LIVE || !t.key, site: t.open ? { label: t.open[0], url: t.open[1] } : null })),
  };
}
export const link = ({ ai = "" } = {}) => (ai && getAi(ai) ? { all: null, one: one(ai) } : { all: all(), one: null });

export const linkActs = {
  /** 先把這一家的網址準備好：回傳有沒有拿到 */
  linkUrl: ({ ai }) => linkUrl(ai),
  linkCheck: ({ ai }) => linkCheck(ai),
  linkFresh: ({ ai }) => linkFresh(ai),
  linkOff: ({ ai }) => linkOff(ai),
  /** 改用這一支手機分配工作 */
  linkMine: () => linkMine(),
  /** 預覽版：試試看開一個新的專案、新的 Code */
  linkTry: () => { linkTry(); },
  /** 安靜看一次（在「怎麼接」那一頁等它接上的時候，二十秒一次） */
  linkLook: async () => { if (LIVE) await (await import("../../../app/js/live/bots.js")).sync(); },
};
