// 樹狀圖：你 → 調度員 → 交代的事／排程的事 → 每件事走到哪一站。攤開哪幾件、只看哪一種由 Swift 記著，這裡每一件的樹都算好。
import { desk, getTask, inbox, tree as treeNow, viewCtx } from "../../../app/js/data/console.js";
import { floorOf } from "../../../app/js/data/floor.js";
import { chiefName } from "../../../app/js/data/crew.js";
import { linkNote } from "../../../app/js/data/work.js";
import { placeText } from "../../../app/js/data/memory.js";
import { FILTERS } from "../../../app/js/console/tree.js";
import { busyText, mapRow, mapRuns, openText } from "../../../app/js/console/treeview.js";
import { clockText, isLive } from "../../../app/js/console/view.js";
import { branch, chiefFace, job } from "./kit.js";

/** open＝攤開的那幾件（只有這幾件要給整棵樹） */
export function tree({ open = [] } = {}) {
  const data = treeNow(), all = data.branches.flatMap((b) => b.tasks), busy = floorOf(desk.get(), viewCtx()).zones.work, run = mapRuns(data.branches);
  const kinds = FILTERS.filter(([id]) => id !== "all"), first = all.find((t) => t.state === "waiting") || all.find((t) => t.state === "running");
  const row = (t) => {
    const raw = getTask(t.id) || t, wide = open.includes(t.id) || (!open.length && first?.id === t.id);
    return { ...job(t), kind: kinds.find(([, , fits]) => fits(t))?.[0] || "", raw: raw.raw || t.title, by: t.recur ? "固定排程" : "你說", ask: t.state === "waiting", go: openText(t), tree: wide ? branch(t, { look: (s) => placeText(s, raw) }) : null };
  };
  return {
    name: chiefName(), chief: chiefFace(run ? "work" : "idle"), run, say: data.dispatcher, busy: busyText(busy.length), clock: isLive ? "" : clockText(), playing: !!desk.get().playing, inbox: inbox().length, note: linkNote(),
    map: data.branches.slice(0, 2).map((b) => { const x = mapRow(b); return { id: b.id, name: x.name, n: x.n, dots: x.dots.map((c) => c.replace("is-", "")), more: x.more, say: x.say }; }),
    filters: FILTERS.map(([id, name, fits]) => ({ id, name, n: all.filter(fits).length })), first: first?.id || "",
    branches: data.branches.map((b) => ({ id: b.id, label: b.label, hint: b.hint, tasks: b.tasks.map(row) })),
  };
}
