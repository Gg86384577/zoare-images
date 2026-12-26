// 調度台：老闆真的會說的幾百句話，一句一句對答案（said-*.txt）。每一句手動、自動執行都跑一次
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as K from "../js/data/console.js";
import * as M from "../js/data/memory.js";
import { MODULES, autoRule, isJot } from "../js/data/dispatch.js";
import { understand } from "../js/data/say.js";
import { handOver } from "../js/data/handover.js";

const NOW = new Date(2026, 11, 24, 15, 0).getTime(), HOUR = 3600e3;      // 2026/12/24（四）15:00
const cases = (name) => readFileSync(new URL(name, import.meta.url), "utf8").split("\n").filter((x) => x.trim() && !x.startsWith("#")).map((x) => x.split("=>").map((y) => y.trim()));
const clean = (auto) => {
  K.resetDesk(); M.memory.reset();
  K.desk.set({ clock: NOW, playing: false, seeded: true, tasks: [], skills: [], recurring: [], modulesOn: Object.fromEntries(MODULES.map((m) => [m.id, true])) });
  if (auto) K.setAuto(true);
};
const hear = (say) => understand(say, K.desk.get(), K.clockNow());
/** 說一句：聽得懂就開始的，直接開始 */
const tell = (say) => { const u = hear(say), g = handOver(say); if (g.task?.state === "draft" && u.alone) K.confirmPlan(g.task.id); return g; };
const start = (say) => { const g = handOver(say); if (g.task?.state === "draft") K.confirmPlan(g.task.id); return g.task.id; };
const real = (t) => !!t && !t.steps.every(isJot), order = (s) => [...s].sort().join("") || "-";
const wrong = [];
/** 有不對的一次列出來，不用一句一句修 */
const settle = (n) => { const list = wrong.splice(0); assert.equal(list.length, 0, `${n} 題裡有 ${list.length} 題不對：\n${list.slice(0, 30).join("\n")}`); };
beforeEach(() => { wrong.length = 0; });

const DESK = { 圖: "把這件外套的照片發到 IG", 美: "退款 800 元給小美", 價: "報價給小安，30 個吊飾", 群: "把特價訊息群發給全部客人", 哲: "退款 500 元給阿哲", 明: "匯 12000 元貨款給阿明", 電: "繳這個月的水電費 2300 元", 刪: "把重複的檔案刪掉", 房: "付這個月的房租 18000 元" };
for (const auto of [false, true]) test(`叫停、先放著、等我看過、只剩哪幾件：該停的停、不該停的照做（${auto ? "自動執行" : "手動"}）`, () => {
  const list = cases("said-stop.txt");
  for (const [say, want] of list) {
    clean(auto);
    const id = Object.fromEntries(Object.entries(DESK).map(([k, x]) => [k, start(x)])), g = tell(say), state = (k) => K.getTask(id[k])?.state || "gone";
    const asked = new Set(g.stopped.filter((h) => h.how === "ask").map((h) => h.id)), held = Object.keys(id).filter((k) => ["paused", "cancelled", "gone"].includes(state(k)) || asked.has(id[k]));
    const got = `${order(held)}${g.skills.length ? " +規" : ""}${real(g.task && K.getTask(g.task.id)) ? " +事" : ""}`, hope = `${order(want.match(/^[^+\s-]*/)[0])}${/\+規/.test(want) ? " +規" : ""}${/\+事/.test(want) ? " +事" : ""}`;
    if (got !== hope) wrong.push(`「${say}」要 ${hope}，得 ${got}`);
    if (!auto) continue;
    K.tick(12 * HOUR);      // 半天後：停住的還是停著，沒叫停的都做完了
    const late = Object.keys(id).filter((k) => (held.includes(k) ? state(k) === "done" : !g.skills.length && state(k) !== "done"));
    if (late.length) wrong.push(`「${say}」半天後 ${late.map((k) => `${k}：${state(k)}`).join("、")}`);
  }
  settle(list.length);
});

const KINDS = { 發: "把這件外套的照片發到 IG", 價: "報價給小安，30 個吊飾", 群: "把特價訊息群發給全部客人", 貨: "向廠商下單 20 件洋裝", 雜: "繳這個月的水電費", 退: "退款 800 元給小美", 原: "把廠商原檔傳給小安", 刪: "把重複的檔案刪掉" };
for (const auto of [false, true]) test(`以後都…、不用問我、先問我、改口、收回：放行的只有說到的那幾種，該先問的一種都不能少（${auto ? "自動執行" : "手動"}）`, () => {
  const list = cases("said-rule.txt");
  for (const [says, want] of list) {
    clean(auto);
    const tasks = [];
    for (const say of says.split("｜")) if (!["huh", "vague", "ask"].includes(hear(say).kind)) { const g = tell(say); if (g.task) tasks.push(K.getTask(g.task.id) || g.task); }
    const st = { ...K.desk.get(), tasks: [] }, got = Object.keys(KINDS).filter((k) => understand(KINDS[k], st, NOW).task.steps.some((s) => s.gate) === auto).join("");
    const hope = (want.match(auto ? /問:([^\s-]*)/ : /放:([^\s-]*)/) || ["", ""])[1], more = tasks.some(real);
    if (order(got) !== order(hope) || more !== /\+事/.test(want)) wrong.push(`「${says}」${auto ? "先問" : "放行"} 要 ${order(hope)}${/\+事/.test(want) ? " +事" : ""}，得 ${order(got)}${more ? " +事" : ""}`);
  }
  settle(list.length);
});

for (const auto of [false, true]) test(`先等等、等我對完帳再付、聽說的、在問的：不會自己把收不回來的事做掉（${auto ? "自動執行" : "手動"}）`, () => {
  const list = cases("said-job.txt");
  for (const [say, want] of list) {
    clean(auto);
    const g = tell(say); K.tick(30 * HOUR);
    const t = g.task && K.getTask(g.task.id), got = !real(t) ? (g.skills.length || g.auto !== null ? "rule" : "none") : t.steps.some((s) => s.state === "wait") ? "ask" : t.state === "done" ? "run" : t.state;
    const each = want.split(/[/\s]+/).filter(Boolean), hope = each.length > 1 ? each[+auto] : each[0];
    if (hope && got !== hope) wrong.push(`「${say}」要 ${hope}，得 ${got}`);
  }
  settle(list.length);
});

test("「記住…」一口氣說好幾句是同一件：整段記下來、放對專案，不會自己跑去做；真的另外交代的那一件照做", () => {
  const list = cases("said-note.txt");
  for (const [say, want] of list) {
    clean(false); handOver(say);
    const body = say.replace(/^(?:記住|記得|記一下)/, ""), whole = (x, all) => (x === all ? "整句" : x), d = K.desk.get();
    const got = [...M.memory.get().notes].reverse().map((n) => `記 ${M.getProject(n.project).name}〈${whole(n.text, body)}〉`).concat(d.skills.map((k) => `規 ${k.effect}〈${whole(k.raw, say)}〉`), d.tasks.map((t) => `事 ${t.steps.map((x) => x.module).join(">")}`));
    if (got.join(" ／ ") !== want) wrong.push(`「${say}」要 ${want}，得 ${got.join(" ／ ") || "沒有"}`);
  }
  settle(list.length);
});

test("自動執行開著、關著，都不會因為這幾百句話自己變了", () => {
  for (const file of ["said-stop.txt", "said-job.txt"]) for (const [say] of cases(file)) {
    clean(true); tell(say);
    if (!autoRule(K.desk.get().skills)) wrong.push(`「${say}」把自動執行關掉了`);
    clean(false); tell(say);
    if (autoRule(K.desk.get().skills)) wrong.push(`「${say}」把自動執行打開了`);
  }
  settle(1);
});
