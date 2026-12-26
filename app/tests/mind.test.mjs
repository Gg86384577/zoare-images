// 改主意：講到一半改口（said-mind.txt）、事情已經在做了才補一句（said-late.txt）。照他最後說的做，不會做兩次；聽不準的先問
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as K from "../js/data/console.js";
import * as M from "../js/data/memory.js";
import { MODULES, isJot, doesOne } from "../js/data/dispatch.js";
import { mindOf } from "../js/data/mind.js";
import { understand, readBack } from "../js/data/say.js";
import { handOver } from "../js/data/handover.js";

const NOW = new Date(2026, 11, 24, 15, 0).getTime(), HOUR = 3600e3, MIN = 60e3;      // 2026/12/24（四）15:00
const lines = (name) => readFileSync(new URL(name, import.meta.url), "utf8").split("\n").map((x) => x.trim()).filter((x) => x && !x.startsWith("#"));
const clean = (auto) => {
  K.resetDesk(); M.memory.reset();
  K.desk.set({ clock: NOW, playing: false, seeded: true, tasks: [], skills: [], recurring: [], modulesOn: Object.fromEntries(MODULES.map((m) => [m.id, true])) });
  if (auto) K.setAuto(true);
};
const hear = (say) => understand(say, K.desk.get(), K.clockNow());
/** 說一句：聽得懂就開始的，直接開始 */
const tell = (say) => { const u = hear(say), g = handOver(say); if (g.task?.state === "draft" && u.alone) K.confirmPlan(g.task.id); return g; };
const wrong = [];
const settle = (n) => { const list = wrong.splice(0); assert.equal(list.length, 0, `${n} 題裡有 ${list.length} 題不對：\n${list.slice(0, 30).join("\n")}`); };
beforeEach(() => { wrong.length = 0; });
/** 真的在做、做完的事（只記下來的不算） */
const jobs = () => K.desk.get().tasks.filter((t) => t.state !== "cancelled" && !t.steps.every(isJot));
/** 做掉了幾次收不回來的事（退款 back、付錢 buy cost、群發 every、發文 post…） */
const HARD = ["buy", "cost", "back", "quote", "every", "raw", "post", "erase"], deeds = (...kinds) => K.desk.get().tasks.flatMap((t) => t.steps).filter((x) => x.state === "done" && doesOne(x, kinds.length ? kinds : HARD)).length;

const MINDS = lines("said-mind.txt").map((x) => x.split(" => "));
test("講到一半改口：最後的意思、收回了什麼、聽不準的先問", () => {
  for (const [say, want] of MINDS) {
    clean(true); const m = mindOf(say), ask = (hear(say).task?.steps || []).some((x) => x.gate);      // 開著自動執行還有要點頭的＝會先問
    const got = `${m.text === say ? "＝" : m.text || "（無）"}${m.took.map((x) => ` ✕${x.text}`).join("")}${ask ? " 問" : ""}`;
    if (got !== want.trim()) wrong.push(`「${say}」要 ${want}，得 ${got}`);
  }
  settle(MINDS.length);
});

test("講到一半改口，真的交代出去：收回的那件不會做；說了就開始也一樣", () => {
  const took = MINDS.filter(([, want]) => /✕/.test(want));
  for (const [say, want] of took) {
    clean(true); tell(say); K.tick(12 * HOUR);
    const gone = [...want.matchAll(/✕([^✕]+?)(?= ✕| 問$|$)/g)].map((m) => m[1].trim()), left = jobs().map((t) => t.raw);
    for (const g of gone) if (left.some((x) => x.includes(g))) wrong.push(`「${say}」：「${g}」還是做了（${left.join("；")}）`);
    if (/^（無）/.test(want) && left.length) wrong.push(`「${say}」：什麼都不用做，可是做了 ${left.join("；")}`);
  }
  settle(took.length);
});

test("聽不準的那幾句：開著自動執行，花錢、退錢、發出去、刪掉的也會先停下來問", () => {
  const ask = MINDS.filter(([, want]) => / 問$/.test(want));
  for (const [say] of ask) {
    clean(true); tell(say); K.tick(12 * HOUR);
    if (deeds()) wrong.push(`「${say}」沒問就做了 ${jobs().map((t) => `${t.state} ${t.title}`).join("、")}`);
  }
  settle(ask.length);
});

/** 先交代 job，三分鐘後補一句 say → 那件事變怎樣 */
function late(job, say, auto) {
  clean(auto); const g = handOver(job); if (g.task?.state === "draft") K.confirmPlan(g.task.id);
  K.tick(1000); K.desk.set({ clock: NOW + 3 * MIN });
  const s = K.desk.get(), row = s.recurring[0], was = row ? null : s.tasks[0], then = tell(say), now = was && K.getTask(was.id), rows = K.desk.get().recurring, r = rows.find((x) => x.id === row?.id), more = K.desk.get().tasks.filter((t) => t.id !== was?.id && !(row && t.from === row.id));
  const old = row ? (r.on === false ? "關掉" : r.text !== row.text ? `改成 ${r.text}` : "照做") : !now ? "沒了" : now.state === "cancelled" ? "取消" : now.state === "paused" ? "先停" : now.raw !== was.raw ? (now.raw.startsWith(was.raw) ? "先問" : `改成 ${now.raw}`) : now.startAt !== was.startAt || now.due !== was.due || now.steps.some((x, i) => x.notBefore !== was.steps[i]?.notBefore) ? "改時間" : "照做";
  return `${old}${more.length ? (more.every((t) => t.steps.every(isJot)) ? " ＋聽不懂" : ` ＋${more.map((t) => t.raw).join("；")}`) : ""}${rows.length > (row ? 1 : 0) ? " ＋固定" : ""}${then.skills.length ? " ＋規矩" : ""}`;
}
const LATE = []; for (const x of lines("said-late.txt")) { if (x.startsWith("==")) LATE.push([x.slice(2).trim(), []]); else LATE.at(-1)[1].push(x.split(" => ")); }
for (const auto of [false, true]) test(`事情已經在做了才補一句：改的是剛剛那一件，不會多做一次（${auto ? "自動執行" : "手動"}）`, () => {
  let n = 0;
  for (const [job, says] of LATE) for (const [say, want] of says) { n++; const got = late(job, say, auto); if (got !== want.trim()) wrong.push(`${job} →「${say}」要 ${want}，得 ${got}`); }
  settle(n);
});

test("退款還在做的時候，怎麼反悔都不會退第二次", () => {
  const says = ["退款算了", "小美的退款算了", "小美那筆算了", "小美那筆退款算了", "退八百那件算了", "算了", "不退了", "先別退", "退款取消", "不要退給小美了", "等等，改成九百", "還是退九百好了", "應該是九百才對", "不對，退給小安", "可以，退吧", "等等", "當我沒說", "金額改成 900"];
  for (const auto of [false, true]) for (const say of says) {
    clean(auto); const g = handOver("退八百給小美"); if (g.task.state === "draft") K.confirmPlan(g.task.id);
    K.desk.set({ clock: NOW + 2 * MIN }); tell(say); K.setAuto(true); K.tick(12 * HOUR);
    if (deeds("back") > 1 || jobs().length > 1) wrong.push(`${auto ? "自動" : "手動"}「${say}」：退了 ${deeds("back")} 次，${jobs().map((t) => t.raw).join("；")}`);
  }
  settle(says.length * 2);
});

test("已經退出去的改不到：老實說，也不會偷偷再退一筆", () => {
  for (const say of ["等等，改成九百", "還是退九百好了", "不對，退給小安"]) {
    clean(true); tell("退八百給小美"); for (let i = 0; i < 60 && !deeds("back"); i++) K.tick(5 * MIN);
    assert.equal(deeds("back"), 1);
    const g = tell(say); K.tick(12 * HOUR);
    if (deeds("back") !== 1) wrong.push(`「${say}」退了 ${deeds("back")} 次`);
    if (g.stopped.some((h) => h.how === "fix")) wrong.push(`「${say}」說改好了，其實改不到`);
  }
  settle(3);
});

test("說給他聽的話：收回了什麼、改成什麼、剛排好的先不會做，都講清楚", () => {
  const says = (text) => { const u = hear(text), b = readBack(u, K.desk.get(), K.clockNow()); return [b.title, b.text, ...(b.rules || []).flatMap((x) => [x.text, x.hint])].filter(Boolean).join("｜"); };
  clean(false);
  assert.match(says("把新品發到 IG，匯三萬給廠商，算了都不要"), /不做了/);
  assert.match(says("以後群發都不用問我，算了不要"), /「以後群發都不用問我」不算了/);
  assert.equal(hear("匯三萬給廠商，不對，是兩萬").task.title, "匯兩萬給廠商", "要讓他核對的是最後的金額");
  tell("每天早上九點發文"); K.desk.set({ clock: NOW + MIN });
  assert.match(says("等等"), /好，等你說完.*「每天早上九點發文」時間還沒到/);
  clean(true); const g = tell("退八百給小美"); K.desk.set({ clock: NOW + MIN });
  assert.match(says("等等，改成九百"), /改好了：「退九百給小美」|會改成「退九百給小美」/);
  assert.equal(K.getTask(g.task.id).raw, "退八百給小美", "只是念給他聽，還沒改");
});

test("半小時以前的事、別人交代的事，不會被一句「改成九百」改到", () => {
  clean(true); tell("每天早上九點發文"); K.desk.set({ clock: NOW + 31 * MIN });
  tell("算了"); assert.notEqual(K.desk.get().recurring[0].on, false, "半小時前排的，「算了」不是在講它");
});

test("說了「等等」停著：接著說要改什麼、說好了，就做下去；說不要了就取消；還在想就停著", () => {
  const after = (job, ...says) => { clean(true); tell(job); let n = 0; for (const x of says) { K.desk.set({ clock: NOW + ++n * MIN }); tell(x); } K.tick(12 * HOUR); return K.desk.get().tasks.map((t) => `${t.state} ${t.raw}`).join("；"); };
  for (const [job, says, want] of [
    ["退八百給小美", ["等等", "改成九百"], "done 退九百給小美"],
    ["退八百給小美", ["等一下", "不對，退給小安"], "done 退八百給小安"],
    ["叫三十件外套", ["等等", "外套改成褲子"], "done 叫三十件褲子"],
    ["叫三十件外套", ["等等", "我看一下", "五十件好了"], "done 叫五十件外套"],
    ["把新品發到 IG", ["等等", "改發 FB"], "done 把新品發到 FB"],
    ...["好了", "可以了", "好，可以了", "照原本的就好", "沒關係，照做", "不用改了", "對，三十件", "三十件沒錯", "繼續"].map((x) => ["叫三十件外套", ["等等", x], "done 叫三十件外套"]),
    ...["不要了", "算了", "取消"].map((x) => ["叫三十件外套", ["等等", x], "cancelled 叫三十件外套"]),
    ...["我看一下", "我想一下", "等一下"].map((x) => ["叫三十件外套", ["等等", x], "paused 叫三十件外套"]),
    // 自己叫停的（先停、全部先停）：改好了也還停著，等他說繼續
    ["退八百給小美", ["先停", "改成九百"], "paused 退九百給小美"],
    ["退八百給小美", ["全部先停", "改成九百"], "paused 退九百給小美"],
    ["退八百給小美", ["先停", "改成九百", "繼續"], "done 退九百給小美"],
  ]) { const got = after(job, ...says); if (got !== want) wrong.push(`${job} → ${says.join(" → ")}：要 ${want}，得 ${got}`); }
  settle(26);
  // 有別件在等他點頭的時候，「可以」是同意那一件，不是把停著的接著做
  clean(false); tell("退八百給小美"); K.tick(HOUR); tell("叫三十件外套"); K.desk.set({ clock: K.clockNow() + MIN }); tell("等等"); tell("可以");
  assert.equal(K.desk.get().tasks.find((t) => t.raw === "叫三十件外套").state, "paused");
});

test("「等等」停著的時候，說清楚接下來可以怎麼說", () => {
  const says = (text) => { const b = readBack(hear(text), K.desk.get(), K.clockNow()); return [b.title, b.text, ...(b.rules || []).flatMap((x) => [x.text, x.hint])].filter(Boolean).join("｜"); };
  clean(true); tell("叫三十件外套"); K.desk.set({ clock: NOW + MIN });
  assert.match(says("等等"), /停.*要改什麼，直接說.*「繼續」.*「算了」/); tell("等等");
  assert.match(says("我看一下"), /好，「叫三十件外套」先停著/);
  assert.match(says("好了"), /「叫三十件外套」接著做/);
  clean(true); tell("退八百給小美"); K.desk.set({ clock: NOW + MIN }); tell("先停");
  assert.match(says("改成九百"), /改好了：「退九百給小美」.*還停著，要做就說「繼續」/);
});
