// 調度台的共用記憶：東西放哪、帶給別的 AI 時拿掉什麼、關掉再說一次、貼進來的清單、找東西
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as K from "../js/data/console.js";
import * as M from "../js/data/memory.js";
import { MODULES, DAY, fileRules, effectHint } from "../js/data/dispatch.js";
import { understand, readBack, sayNotes } from "../js/data/say.js";
import { handOver, takeBack } from "../js/data/handover.js";

const NOW = new Date(2026, 11, 24, 10).getTime(), HOUR = 3600e3;
const clean = () => { K.resetDesk(); M.memory.reset(); K.desk.set({ clock: NOW, playing: false, seeded: true, tasks: [], skills: [], recurring: [], modulesOn: Object.fromEntries(MODULES.map((m) => [m.id, true])) }); M.memory.set({ projects: [], notes: [], seen: [], met: [], seeded: true }); K.setAuto(true); };
beforeEach(clean);
const hear = (say) => understand(say, K.desk.get(), K.clockNow()), names = () => M.listProjects().map((p) => p.name);
const place = (n) => M.getProject(n.project)?.name, notes = () => M.memory.get().notes.map((n) => [place(n), n.text, n.on]);
/** 交代、做完、歸檔 → 每一站做好的東西放在哪個專案 */
const finish = (say) => { const g = handOver(say); K.confirmPlan(g.task.id); for (let i = 0; i < 40; i++) { K.tick(HOUR); M.fileAway(); } return Object.fromEntries(M.memory.get().notes.filter((n) => n.kind === "made" && n.task === g.task.id).map((n) => [n.module, place(n)])); };

test("「以後…都放在某某專案」：讀得出什麼東西、放到哪；說不要放的、只是提到專案的不算", () => {
  for (const [say, what, to] of [
    ["以後宣傳圖都放在社群專案", "宣傳圖", "社群"], ["以後把聖誕的圖放到聖誕專案", "聖誕的圖", "聖誕"], ["以後做好的圖都存到「聖誕節」專案裡", "圖", "聖誕節"], ["以後小安的東西都歸到小安專案", "小安", "小安"],
    ["以後做好的東西都放在社群專案", "", "社群"], ["以後關於春裝的都收在春裝專案", "春裝", "春裝"], ["以後文案寫好放文案專案", "文案", "文案"], ["每次做好的圖都要放到製圖專案", "圖", "製圖"],
  ]) assert.deepEqual(fileRules(say), [{ what, to }], say);
  assert.deepEqual(fileRules("以後聖誕的圖都放聖誕專案，貼文放社群專案").map((x) => x.to), ["聖誕", "社群"]);
  for (const say of ["以後圖不要放社群專案", "以後專案做好都跟我說", "以後發文都直接發"]) assert.deepEqual(fileRules(say), [], say);
});

test("說了放哪，做好就真的放那裡：方案、樹狀圖、「在哪」都說同一個地方；沒說到的照舊", () => {
  for (const [rules, job, module, home, ask] of [
    [["以後宣傳圖都放在社群專案"], "幫我做聖誕襪的宣傳圖", "poster", "社群", "聖誕襪的宣傳圖在哪"],
    [["以後聖誕的圖都放聖誕專案"], "幫我做聖誕襪的宣傳圖", "poster", "聖誕", "聖誕襪的宣傳圖在哪"],
    [["以後聖誕的圖都放聖誕專案"], "幫我做春裝的宣傳圖", "poster", "製圖", "春裝的宣傳圖在哪"],
    [["以後做好的圖都放到聖誕專案", "以後圖改放在製圖專案"], "幫我做聖誕襪的宣傳圖", "poster", "製圖", ""],      // 「聖誕」專案裡也看得到（提到它的都收），所以問在哪兩個都對
    [["以後做好的東西都放在社群專案"], "寫一篇聖誕襪的文案", "copy", "社群", "聖誕襪的文案在哪"],
    [["以後圖不要放社群專案"], "幫我做聖誕襪的宣傳圖", "poster", "製圖", "聖誕襪的宣傳圖在哪"],
  ]) {
    clean(); for (const r of rules) handOver(r);
    const plan = hear(job).task; assert.deepEqual(M.homesOf(plan.steps, plan), [home], `${rules}｜${job}：方案上寫的`);
    assert.equal(finish(job)[module], home, `${rules}｜${job}`);
    if (ask) assert.match(M.whereIs(ask)?.text || "", new RegExp(`「${home}」`), ask);
  }
  clean(); const g = handOver("以後聖誕的圖都放聖誕專案");
  assert.deepEqual([names().includes("聖誕"), effectHint(g.skills[0])], [true, "「聖誕的圖」做好會放進「聖誕」專案"], "專案還沒有的順便開");
  takeBack(g); assert.deepEqual([names().includes("聖誕"), K.desk.get().skills.some((k) => /聖誕/.test(k.raw))], [false, false], "復原：規矩和專案都收回");
});

test("名字在很後面才講到的專案，做好一樣放進去", () => {
  handOver("開一個專案叫母親節");
  finish("幫我做一張宣傳圖，主角是粉色圍巾配白色手套還有毛帽，背景米白，字大一點清楚一點不要太滿，這張是母親節要用的");
  const p = M.listProjects().find((x) => x.name === "母親節");
  assert.ok(M.notesOf(p.id).length > 0); assert.match(M.whereIs("母親節的圖在哪").text, /母親節/);
});

test("帶給別的 AI 的那一份：客人的地址、IG、微信帳號拿掉，自己店的留著，平常的字不動", () => {
  for (const x of ["小安住台北市信義區松仁路100號5樓", "小安地址是台中市西屯區台灣大道三段99號", "陳小姐住新北市板橋區文化路一段 188 巷 5 弄 3 號 2 樓"]) { const y = M.forOthers(x); assert.match(y, /（地址不帶出去）/, x); assert.doesNotMatch(y, /路|段|號|樓/, x); }
  for (const x of ["ig: annie_shop88", "微信 wx_annie", "小美的 IG 是 mei.mei"]) assert.match(M.forOthers(x), /（帳號不帶出去）/, x);
  for (const x of ["IG 發文用正方形圖", "IG story 用直式", "Threads 語氣輕鬆一點", "微信 群發要先問", "小安喜歡粉色 100 號", "小安都寄 7-11 松仁門市", "圖要放 logo"]) assert.equal(M.forOthers(x), x, x);
  handOver("記住小安住台北市信義區松仁路100號5樓"); handOver("記住圖都要用米白色底");
  assert.match(M.memory.get().notes.map((n) => n.text).join(), /松仁路100號5樓/, "自己的調度台還是看得到，才寄得出去");
  const out = M.carryText(); assert.doesNotMatch(out, /松仁路/); assert.match(out, /米白色底/);
});

test("自己開的專案滿 20 個：先講清楚沒開成，不會說開好了", () => {
  for (let i = 0; i < 20; i++) M.openProject(`專案${"甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉"[i]}號`);
  const u = hear("開一個專案叫春裝"), r = readBack(u, K.desk.get(), NOW), g = handOver("開一個專案叫春裝");
  assert.deepEqual([u.projects, u.noRoom, g.projects.length, g.noRoom], [[], ["春裝"], 0, ["春裝"]]);
  assert.match(`${r.title}${r.note}`, /「春裝」專案還沒開.*最多 20 個/);
  assert.equal(M.canOpen("專案甲號"), true, "已經有的，照樣找得到");
});

test("關掉的那條又說一次：打開它，說得出是又打開；指定別的專案的另外記一條；復原回到關著", () => {
  handOver("記住寄件只用 7-11 賣貨便"); const id = M.memory.get().notes[0].id; M.editNote(id, { on: false });
  const u = hear("記住寄件只用 7-11 賣貨便"); assert.match(sayNotes(u, { will: true })[0].hint, /會再打開/);
  const g = handOver("記住寄件只用 7-11 賣貨便"); assert.deepEqual([M.memory.get().notes.length, M.getNote(id).on], [1, true]); assert.match(sayNotes(g)[0].hint, /又打開/);
  takeBack(g); assert.equal(M.getNote(id).on, false);
  clean(); handOver("在文案專案記住不要一直用驚嘆號"); handOver("在製圖專案記住不要一直用驚嘆號");
  assert.deepEqual(notes().map(([p]) => p).sort(), ["文案", "製圖"].sort());
  handOver("在製圖專案記住不要一直用驚嘆號"); assert.equal(notes().length, 2, "同一個專案再說一次，不會多一條");
});

test("從別的 AI 貼進來：❌ 下面的是不要、✅ 下面的是要；簡體標題也看得懂；一整段的一句一句拆開，不會切掉一半", () => {
  const bring = (text) => { clean(); const r = M.bringIn("chatgpt", text); return { ...r, texts: M.memory.get().notes.map((n) => n.text) }; };
  const no = (list) => list.filter((x) => /不要|不喜歡|不能|別/.test(x)).length;
  let r = bring("❌ 不要做的事\n• 用網路用語\n\n✅ 要做的事\n• 先講價格\n• 附尺寸"); assert.deepEqual([r.added.length, no(r.texts)], [3, 1]); assert.ok(r.texts.some((x) => /先講價格/.test(x) && !/不/.test(x)));
  r = bring("不喜欢的东西：\n- 太多表情符号\n- 业配感太重"); assert.deepEqual([r.added.length, no(r.texts)], [2, 2]); assert.ok(r.texts.every((x) => !/[业欢东]/.test(x)));
  r = bring("❌ 一直用驚嘆號\n✅ 先講價格\n❌ 不要業配"); assert.deepEqual([r.added.length, no(r.texts)], [3, 2]);
  const long = "你經營 ZOARÉ，做日本批發、韓國代購和女裝批發，客人多半是團媽和小賣家。你喜歡貼文排版乾淨，標題自己一行，重點一行一個，不要擠在一起，也不要一直用驚嘆號。宣傳圖喜歡米白色底，字要大，每個商品都要標自己的價格。寄件只用 7-11 賣貨便。你說過不要在貼文裡寫成本。";
  r = bring(long); assert.ok(r.added.length >= 4, `拆成 ${r.added.length} 條`); for (const w of ["女裝批發", "驚嘆號", "米白色底", "賣貨便", "成本"]) assert.ok(r.texts.some((x) => x.includes(w)), w);
  const again = M.bringIn("chatgpt", long); assert.deepEqual([again.added.length, again.same], [0, r.added.length], "貼第二次不會重複");
  M.editNote(M.memory.get().notes[0].id, { on: false }); assert.equal(M.bringIn("chatgpt", long).off, 1, "你關掉的，貼進來也照樣關著");
});

test("找報表：問哪一份就說哪一份；沒有那一份就老實說，不會拿別的充數", () => {
  const made = (id, text, at) => ({ id, project: "books", kind: "made", text, at, on: true, n: 1, module: "report", by: "bot", ai: "", bot: "" });
  M.memory.set({ projects: [{ id: "books", name: "報表", at: 1, by: "auto" }], notes: [made("a", "更新匯率", NOW - 1000), made("b", "上個月的營收報表", NOW - 12 * DAY)] });
  assert.match(M.whereIs("上個月的營收報表在哪").text, /營收報表/); assert.match(M.whereIs("匯率在哪").text, /更新匯率/);
  M.memory.set((s) => ({ ...s, notes: s.notes.slice(0, 1) })); assert.doesNotMatch(M.whereIs("營收報表在哪").text, /更新匯率/);
});

test("專案改名：新名字、舊名字提到的都收進去；自己寫了算哪些字的，照你寫的", () => {
  handOver("開一個春裝專案"); const id = M.memory.get().projects[0].id;
  M.editProject(id, { name: "春夏裝", words: M.getProject(id).words });
  assert.deepEqual(["春夏裝", "春裝"].map((w) => M.getProject(id).words.includes(w) || M.getProject(id).name === w), [true, true]);
  handOver("記住春夏裝要多拍上身照"); handOver("記住春裝主打淺色"); assert.deepEqual(M.notesOf(id).length, 2);
  M.editProject(id, { name: "春夏裝", words: ["洋裝"] }); assert.deepEqual(M.getProject(id).words, ["洋裝"]);
});
