// 每月 AI 用量：數字從哪個月看都對得上、建議按了真的換人（也換得回來）、官方用量填錯說得出哪一格
import test from "node:test";
import assert from "node:assert/strict";
import { DESK, phone } from "./phone.mjs";

const open = async (kept = {}) => { const p = phone({ pack: DESK, kept }); await p.boot(); return p; };
const toast = (p) => p.told.filter((x) => x.name === "toast").at(-1);
const undo = (p) => p.act("toastTap", { id: toast(p).id });
const over = (p) => { assert.deepEqual(p.errors(), []); p.off(); };
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

test("每一個月：佔比加起來剛好 100、件數對得上、圖和數字版一樣；頭尾的月份不能再往前往後", async () => {
  const p = await open(); let u = p.view("usage"), n = 0; assert.equal(u.head.after, "", "這個月就是最後一個月");
  for (;;) {
    n++;
    if (!u.share) { assert.equal(n, 1, "只有月初那一兩天、這個月還沒有兩家開始做，才沒有佔比"); u = p.view("usage", { month: u.head.before }); continue; }
    const col = u.trend.cols.find((c) => c.id === u.key), row = u.trend.rows.find((r) => r.id === u.key); assert.equal(sum(u.share.rows.map((r) => r.pct)), 100); assert.equal(sum(u.share.rows.map((r) => r.n)), Number(u.share.nums[0].n.replace(/,/g, "")));
    assert.equal(col.n, row.sum); assert.equal(col.n, u.share.nums[0].n); assert.equal(sum(row.list.map((x) => Number(x.replace(/,/g, "")))), Number(row.sum.replace(/,/g, ""))); assert.ok(u.trend.cols.every((c) => c.h + c.ghost <= 100.01)); assert.equal(u.trend.ticks.at(-1).y, 100);
    assert.deepEqual(u.bots.rows.map((b) => b.no), u.bots.rows.map((_, i) => i + 1)); assert.equal(u.bots.rows[0].pct, 100); if (!u.head.before) break; u = p.view("usage", { month: u.head.before });
  }
  assert.ok(n >= 6); assert.equal(p.view("usage", { month: "1999-01" }).key, p.view("usage").key, "沒有的月份就看這個月"); over(p);
});
test("看過上個月，月報就不再跳出來", async () => {
  const p = await open(), last = p.view("usage").head.before; assert.equal(p.view("usage").seen, ""); assert.equal(p.view("usage", { month: last }).seen, last); await p.act("digestSeen", { month: last }); assert.equal(p.view("overview").digest, null); over(p);
});
test("把一個功能換過去：真的換人、換回來；先不要：那一個不再出現", async () => {
  const p = await open(), t = p.view("usage").tips.list.find((x) => x.move), who = () => p.view("module", { id: t.id.split("/")[1] }).one.who.name, was = who(); assert.ok(t.move.lead && t.move.rows[1].pct > t.move.rows[0].pct && Number(t.move.gain) > 0);
  await p.act("tipDo", { id: t.id }); assert.equal(who(), t.move.to.name); assert.match(p.view("usage").tips.moved.title, new RegExp(t.move.to.ai.name)); await undo(p); assert.equal(who(), was); assert.equal(p.view("usage").tips.moved, null);
  await p.act("tipDo", { id: t.id }); await p.act("moveOk"); assert.equal(p.view("usage").tips.moved, null); assert.equal(who(), t.move.to.name, "知道了：只是收起來，不會換回去"); await p.act("moveBack"); over(p);
  const q = await open(); await q.act("tipSkip", { id: t.id }); assert.ok(!q.view("usage").tips.list.some((x) => x.id === t.id)); await q.act("tipSkip", { id: "沒有這個" }); await q.act("tipDo", { id: "沒有這個" }); over(q);
});
test("填官方用量：填錯說哪一格、什麼都不存；填對馬上換成你的數字；剩下幾 % 會換算；只改月費也可以", async () => {
  const p = await open(), one = (id) => p.view("usage").ais.list.find((a) => a.id === id), save = (ai, x) => p.act("useSave", { ai, form: { ...p.view("useLook", { ai }).form, ...x } }), was = one("claude");
  assert.equal(was.demo, "示範"); assert.equal(p.view("useLook", { ai: "claude" }).form.pct, "", "示範的數字不會幫他填好"); assert.equal(p.view("useLook", { ai: "沒有這家" }), null);
  for (const [x, at] of [[{ pct: "300", days: 2 }, "pct"], [{ pct: "40" }, "reset"], [{ pct: "40", days: 2, fee: "9999999" }, "fee"], [{ pct: "" }, "pct"]]) { const r = await save("claude", x); assert.equal(r.at, at, JSON.stringify(x)); assert.ok(r.why); } assert.equal(one("claude").used, was.used);
  const now = p.view("useNow", { form: { ...p.view("useLook", { ai: "claude" }).form, pct: "40", days: 2 } }); assert.equal(now.used, 40); assert.ok(now.state.t && now.mark > 0 && now.say); assert.equal(p.view("useNow", { form: {} }).used, null);
  assert.equal((await save("claude", { pct: "40", days: 2 })).why, ""); assert.equal(one("claude").used, 40); assert.equal(one("claude").demo, ""); assert.equal(p.view("useLook", { ai: "claude" }).form.pct, "40"); assert.equal(p.view("useLook", { ai: "claude" }).form.days, 2);
  assert.ok(p.view("useLook", { ai: "chatgpt" }).form.left, "ChatGPT 那一頁寫的是還剩下幾 %"); await save("chatgpt", { pct: "30", days: 3 }); assert.equal(one("chatgpt").used, 70); await save("grok", { pct: "10", cycle: "month", day: 5 }); assert.equal(one("grok").used, 10);
  assert.equal((await save("muse", { fee: "700" })).why, ""); assert.match(one("muse").fee.text, /^月費 NT\$700$/); assert.equal(one("muse").demo, "示範", "只改月費，用量還是示範的"); over(p);
});
test("示範數字收起來：只留數到的和你填的，再放回來", async () => {
  const p = await open(), b = () => p.view("usage").note.btn, had = !!p.view("usage").share; assert.ok(b().on); await p.act("demoShow", { on: false }); await p.act("demoShow", { on: false }); assert.ok(!b().on); assert.ok(p.view("usage").ais.list.every((a) => a.used === null && a.fill)); await p.act("demoShow", { on: true }); assert.ok(b().on); assert.equal(!!p.view("usage").share, had); over(p);
});
