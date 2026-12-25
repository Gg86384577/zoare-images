// QBI bot 的每一頁走一遍：大腦給的內容放不放得進 Swift 的 struct。示範（desk.test）和正式（desk-live.test）用同一份。
import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { misfit, structs } from "./swift.mjs";

const IOS = resolve(dirname(fileURLToPath(import.meta.url)), "../../ios");
export const ALL = structs(`${IOS}/Common`, `${IOS}/Shared`, `${IOS}/QBIGlance`, `${IOS}/QBI`);
/** 每一頁 → Swift 的哪一個 struct */
export const FIT = {
  theme: "Theme.Raw", overview: "Overview", doneList: "DoneSheet.Page", needs: "NeedsView.Page", back: "BackSheet.Words", tree: "TreePage", task: (v) => (v.gone ? null : "TaskPage"),
  step: (v) => (v ? "StepSheet.Page" : null), levels: (v) => (v ? "LevelSheet.Page" : null), moves: (v) => (v ? "MoveSheet.Page" : null),
  give: "GivePage", adjust: (v) => (v ? "AdjustSheet.Page" : null), picks: "PickSheet.Page", skill: (v) => (v ? "SkillSheet.Page" : null), mic: "MicPage", ear: "EarText", hear: "Understood", hearOther: "Heard",
  bots: "BotsPage", bot: (v) => (v ? "BotSheet.Page" : null), ai: (v) => (v ? "AiSheet.Page" : null), botEdit: (v) => (v ? "BotEditSheet.Page" : null), aiEdit: (v) => (v ? "AiEditSheet.Page" : null), looks: "LookSheet.Book", wearing: "Outfit", chief: "ChiefSheet.Page", tint: "ColorPick.Tint",
  again: (v) => (v ? "AgainSheet.Words" : null), schedule: "SchedulePage", job: (v) => (v ? "JobSheet.Page" : null), quad: "QuadSheet.Page", repeat: (v) => (v ? "TurnSheet.Page" : null), every: (v) => (v ? "EverySheet.Page" : null), link: "LinkPage", siri: "SiriPage",
  cset: "SettingsPage", modules: "ModulesPage", module: "ModulePage", movers: (v) => (v ? "MoverSheet.Page" : null), projects: "ProjectsPage", project: "ProjectPage", mind: "MindPage",
  noteEdit: (v) => (v ? "NoteSheet.Page" : null), projectEdit: (v) => (v ? "FolderSheet.Page" : null), bring: "BringSheet.Page", bringSee: "BringForm.See", carry: "CarrySheet.Page",
  glance: "Glance",
  // 後台：外面一層都一樣（on＝有沒有資料、d＝那一頁）
  officeKey: "OfficeKey", office: "OfficeBox", orders: "OrdersBox", order: "OrderBox", pools: "PoolsBox", pool: "PoolBox", ship: "ShipBox", people: "PeopleBox", person: (v) => (v ? "PersonPage" : null), wishes: "WishesBox", sales: "SalesBox", payset: "PaySetBox",
  officeAsk: (v) => (v ? "AskPage" : null), officeNow: (v) => (v ? "AskState" : null),
  usage: "UsagePage", useTeam: (v) => (v ? "UseTeamSheet.Page" : null), useLook: (v) => (v ? "UseLookSheet.Page" : null), useNow: "UseLookForm.Now",
};

/** 這一份裡面的每一顆後台按鈕：開確認面板的、換頁的 */
export const presses = (v, out = []) => { if (v && typeof v === "object") { if ("ask" in v && "more" in v && "params" in v) out.push(v); else for (const x of Object.values(v)) presses(x, out); } return out; };
const OFFICE = new Set(["orders", "order", "pools", "pool", "ship", "people", "wishes", "sales", "payset"]);
let no = 1000;

/** bad＝放不進去的欄位；seen＝看過哪幾頁；said＝畫面上出現過的每一句話 */
export function walker() {
  const bad = new Set(), seen = {}, said = new Set(), kinds = new Set(), hear = (v) => { if (typeof v === "string") said.add(v); else if (v && typeof v === "object") for (const x of Object.values(v)) hear(x); };
  const walk = (p) => {
    const see = (name, args = {}) => { const v = p.view(name, args), fit = typeof FIT[name] === "function" ? FIT[name](v) : FIT[name]; seen[name] = 1; hear(v); if (fit) for (const x of misfit(ALL, fit, v)) bad.add(x.replace(/\[\d+\]/g, "[]")); return v; };
    see("theme"); see("glance"); see("overview"); see("doneList"); see("tree"); see("mic"); see("picks", { taken: ["copy"] }); see("adjust", { id: "沒有這張" }); see("skill", { id: "沒有這條" }); see("ear", { before: "", parts: ["好"] }); see("hear", { said: "今天有幾件訂單" }); see("hearOther", { kind: "half" });
    for (const c of see("give").list) { if (c.plan) see("adjust", { id: c.id }); if (c.skill) see("skill", { id: c.skill.id }); }
    for (const only of ["", "approve", "stuck"]) for (const n of see("needs", { only }).list) if (n.ask) see("back", { key: n.key });
    const all = p.view("tree", { open: ["-"] }).branches.flatMap((b) => b.tasks); see("tree", { open: all.map((t) => t.id) }); see("task", { id: "沒有這件" });
    for (const t of all) { see("levels", { id: t.id }); see("moves", { id: t.id }); for (const s of see("task", { id: t.id }).tree.stages.flatMap((x) => x.nodes)) { see("step", { id: t.id, step: s.id }); see("moves", { id: t.id, step: s.id }); } }
    // bot 區：三種看法、每個 bot、每家 AI 的面板
    see("bots", { view: "work" }); see("bots", { view: "cases" }); const every = see("bots", { view: "all" }).all; see("chief"); see("looks", { chief: true }); see("looks"); see("tint", { id: "c:210:vivid", mode: "dark" }); see("tint", { id: "tomato", mode: "light" });
    for (const id of ["沒有這個", ...every.groups.flatMap((g) => g.seats.map((s) => s.id))]) { see("bot", { id }); see("botEdit", { id, ai: "" }); } for (const id of ["沒有這家", "", ...every.groups.map((g) => g.id)]) { see("ai", { id }); see("aiEdit", { id }); see("botEdit", { id: "", ai: id }); }
    see("wearing", { look: "prism", mat: "holo", color: "c:20:soft", pic: "", id: "" });
    // 排程：三種看法、每一格、每一條、每一件每天做的
    const jam = p.view("needs", { only: "stuck" }).list[0]; if (jam) see("again", { key: jam.key });
    for (const q of see("schedule").matrix.quads) for (const x of see("quad", { id: q.id }).list) see("job", { id: x.id }); see("job", { id: "沒有這件" });
    see("schedule", { view: "timeline" }); see("schedule", { view: "timeline", older: true }); const r = see("schedule", { view: "recur" }).recur;
    for (const id of ["沒有這條", ...r.rows.map((x) => x.id)]) see("repeat", { id }); for (const id of ["沒有這件", ...r.every.rows.map((x) => x.id)]) see("every", { id });
    // 接上 AI、嘿 Siri
    for (const ai of ["沒有這家", ...see("link").all.rows.map((x) => x.id)]) see("link", { ai });
    for (const s of see("siri").says) for (const c of see("siri", { id: s.id }).chores) assert.ok(see("siri", { id: s.id, what: c.id }).talk.every((x) => x.t), `${s.id} ${c.id}`);
    // 設定、功能與技能、專案與記憶
    see("cset"); see("modules", { tab: "skills" }); for (const id of ["沒有這個", ...see("modules").works.lanes.flatMap((l) => l.mods.map((m) => m.id))]) { see("module", { id }); see("movers", { id }); }
    const file = see("projects"); see("projectEdit"); see("bringSee", { text: "- 標題短一點\n好的，以下是整理：" }); see("bringSee"); see("carry");
    for (const id of ["沒有這個", "all", ...file.folders.map((f) => f.id)]) { const { one } = see("project", { id }); see("projectEdit", { id }); see("carry", { id }); for (const n of ["沒有這件", ...(one?.notes.rows || []).map((x) => x.id)]) see("noteEdit", { id: n }); }
    for (const ai of ["沒有這家", ...file.ais.rows.map((x) => x.id)]) { see("mind", { ai }); see("bring", { ai }); }
    // 後台：每一頁、每一張單、每一組湊單、每一顆按鈕開出來的確認面板
    const done = new Set(), press = (v) => {
      for (const x of presses(v)) {
        const key = [x.ask, x.at, x.more, x.go].join("|"); if (done.has(key)) continue; done.add(key);
        if (!x.ask) { assert.ok(OFFICE.has(x.go), `按鈕要去的「${x.go}」沒有這一頁`); continue; }
        kinds.add(x.ask); const a = see("officeAsk", { no: ++no, kind: x.ask, at: x.at, more: x.more }); assert.ok(a, `${key} 開不出來`); assert.ok(a.title && a.yes && a.no, key); assert.deepEqual(see("officeNow", { no, form: a.start }), a.now, `${key}：一打開跟邊填邊變的要一樣`);
      }
      return v;
    }, box = (name, args) => press(see(name, args)).d;
    see("officeKey"); box("office"); box("order", { id: "沒有這張" }); box("pool", { m: "沒有這組" }); see("person", { uid: "沒有這位" }); see("officeAsk", { no: ++no, kind: "paid", at: "沒有這張", more: "" }); see("officeNow", { no: 1, form: {} });
    const book = box("orders", { shown: 500 }); if (book) press({ ask: "news", at: "", more: "", go: "", params: {} }); if (book) for (const x of book.plats) for (const c of box("orders", { plat: x.id, stage: x.stage }).chips) box("orders", { plat: x.id, stage: c.id }); box("orders", { q: "沒有這個人" });
    for (const x of book?.rows || []) { box("order", { id: x.id }); box("order", { id: x.id, was: "ready" }); }
    for (const x of (box("pools")?.parts || []).flatMap((y) => y.rows)) box("pool", { m: x.m }); box("ship"); box("people", { tab: "carts" }); box("people", { q: "沒有這個人" });
    for (const x of box("people", { shown: 500 })?.rows || []) press(see("person", { uid: x.uid })); box("wishes"); box("wishes", { tab: "done" }); box("payset"); for (const x of box("sales")?.periods || []) box("sales", { period: x.id });
    // 用量：這個月、每一個以前的月份、每一家的面板
    let u = see("usage"); for (const a of ["沒有這家", ...u.ais.list.map((x) => x.id)]) { see("useTeam", { ai: a }); const x = see("useLook", { ai: a }); if (x) for (const f of [x.form, { ...x.form, pct: "40", cycle: "week", days: 2 }, { ...x.form, pct: "300" }, { ...x.form, pct: "90", cycle: "month", day: 31 }]) see("useNow", { form: f }); }
    while (u.head.before) { u = see("usage", { month: u.head.before }); for (const a of u.ais.list) see("useTeam", { ai: a.id, month: u.key }); }
    assert.deepEqual(p.errors(), []);
  };
  return { walk, bad, seen, said, kinds };
}
