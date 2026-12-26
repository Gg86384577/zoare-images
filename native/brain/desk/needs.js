// 等你處理：要你同意的、卡住的。同意、以後都同意、退回、再試一次、叫 bot 解決，總覽、樹狀圖、任務那幾頁也用這裡的。
import { getTask } from "../../../app/js/data/console.js";
import { chiefName } from "../../../app/js/data/crew.js";
import { KINDS, againWords, agree, agreeAll, agreeFromNow, backWords, callHelp, inboxOf, needShop, sendItBack, tryAgain, wasSent } from "../../../app/js/console/inbox.js";
import { chiefFace, itemOf, need } from "./kit.js";

/** only＝只看哪一種（那一種沒有了就看全部） */
export function needs({ only = "all" } = {}) {
  needShop(globalThis.ZO_CHANGED);
  const x = inboxOf(only), n = { all: x.all.length, approve: x.asks.length, stuck: x.stucks.length };
  return {
    only: x.only, tiles: KINDS.map(([id, cls, label]) => ({ id, k: cls.replace("is-", ""), label, n: n[id] })), sub: x.sub, list: x.items.map((it) => need(it, true)),
    tip: x.tip, empty: x.empty, chief: chiefFace("idle"), sum: x.sum, go: x.asks.length ? x.go : "", name: chiefName(),
  };
}
/** 退回那個面板要寫的字 */
export const back = ({ key }) => backWords(itemOf(key));
/** 再試一次之前補一句的那個面板；不用補的是 null（直接試） */
export const again = ({ key }) => againWords(itemOf(key));

const did = (ok) => { if (!ok) throw new Error("沒有成功，請再試一次"); return true; };
export const needActs = {
  agree: ({ key }) => did(agree(itemOf(key))),
  /** 以後都同意：key＝這一站；只給 task＝這件事裡等你的全部 */
  always: ({ key, task }) => did(agreeFromNow(key ? itemOf(key) : { task: getTask(task) })),
  agreeAll: () => did(agreeAll()),
  sendBack: ({ key, why = "" }) => did(sendItBack(itemOf(key), why)),
  tryAgain: ({ key, more = "" }) => tryAgain(itemOf(key), String(more).slice(0, 200)),
  callHelp: ({ key }) => callHelp(itemOf(key)),
  /** 領走了沒有回報的：看過了，其實已經送出去了 */
  wasSent: ({ key }) => wasSent(itemOf(key)),
};
