// ZOARÉ 調度台 — AI 與 bot 的名單：誰是誰、誰負責什麼、什麼顏色；還有調度員叫什麼名字
//
// 三層：AI（Grok Bot、Claude、ChatGPT、Muse…）→ 底下的 bot → bot 負責的功能（dispatch.js 的模組）。
// 每個功能一定剛好有一個 bot 負責；一個 bot 可以負責好幾個功能，也可以先不分工作（待命）。
// 交代一件事時，調度員照功能分配站，畫面上看到的就是負責那個功能的 bot 出動。
//
// Claude、ChatGPT 每開一個新專案、新 Code，就自己加進來算一個 bot（checkIn）。它記得自己是哪個專案（from）、
// 會幫忙哪些功能（also）：講到它的名字就派給它；負責的 bot 正在忙，也會分給它一起做。
//
// 每個 bot 有自己的角色：造型＋材質＋顏色（造型清單在 figures.js），也可以放自己的圖（pic）；調度員也有。
// 名單可以改：改名、換角色、換顏色、換到別的 AI、加新的 bot、把功能交給別人。存在這台裝置。
// 功能的開關還是在調度台（desk.modulesOn），這裡不另外記一份，兩邊才不會打架。

import { createStore } from "../core/store.js";
import { MODULES, getModule, matchModules } from "./dispatch.js";
import { askParts, plainWords } from "./asking.js";
import { BOT_COLORS, isBotColor } from "./palette.js";
import { LOOKS, isLook, isMat, isPic } from "./figures.js";
import { MINE } from "./crew-mine.js";

export const CHIEF_NAME = "調度員";          // 還沒取名字之前的稱呼
export const CHIEF_IDEAS = ["總管", "店長", "小助手", "阿財", "Jarvis"];
const CHIEF_MAX = 8, BOT_MAX = 8, AI_MAX = 12;

/** AI 小標誌的形狀：一家一種，不看顏色也分得出來是哪一家的 */
export const SHAPES = [{ id: "square", name: "方形" }, { id: "arch", name: "拱形" }, { id: "round", name: "圓形" }, { id: "hex", name: "盾形" }];

const AIS = [
  { id: "grok", name: "Grok Bot", shape: "square", color: "ice", hint: "很多 bot 一起跑，每天的例行工作" },
  { id: "claude", name: "Claude", shape: "arch", color: "coral", hint: "網站、商品資料、報表和檔案" },
  { id: "chatgpt", name: "ChatGPT", shape: "round", color: "mint", hint: "寫文案、做圖" },
  { id: "muse", name: "Muse", shape: "hex", color: "violet", hint: "自己上網海巡、找客人" },
];
// 功能預設給誰、什麼顏色、什麼角色（分工照老闆現在的用法：圖和文字給 ChatGPT、網站和資料給 Claude、海巡給 Muse，其他給 Grok Bot 的一群 bot）
const HOME = {
  cs: ["grok", "ice", "bubble", "matte"], quote: ["grok", "amber", "drop", "jelly"], order: ["grok", "blue", "bear", "matte"], recon: ["grok", "leaf", "owl", "matte"],
  vendor: ["grok", "orange", "fox", "matte"], pool: ["grok", "violet", "clover", "aurora"], arrive: ["grok", "teal", "whale", "jelly"], ship: ["grok", "sea", "rocket", "matte"],
  catalog: ["claude", "coral", "robo", "matte"], copy: ["chatgpt", "pink", "cat", "matte"], poster: ["chatgpt", "orchid", "bloom", "aurora"], post: ["grok", "grape", "bird", "matte"],
  patrol: ["muse", "lime", "orbit", "matte"], blast: ["grok", "rose", "signal", "jelly"], member: ["grok", "lemon", "heart", "matte"], report: ["claude", "mint", "chip", "matte"],
  archive: ["claude", "silver", "squircle", "holo"], stock: ["grok", "slate", "shark", "metal"], gig: ["grok", "orange", "bunny", "jelly"],
  code: ["claude", "violet", "screen", "matte"],
};
const CHIEF_LOOK = { look: "phones", mat: "aurora", color: "", pic: "" };       // color 空的＝跟著調度台的主色
/** 沒指定角色的 bot：先用它負責的功能的，再從還沒人用的造型裡照順序拿 */
const SPARE = ["orb", "spark", "burst", "cloud", "astro", "gem", "dino", "hexa", "koala", "flame", "wisp", "frog", "capsule", "bulb", "leaf", "octo", "screen", "arch", "unicorn", "stack", "pebble", "dog", "cursor", "plus", "aster", "ring", "tilt", "duo", "dome", "tri"];
function dress(b, used, i = 0) {
  const home = HOME[b.mods?.[0]] || HOME[b.id];
  const look = isLook(b.look) ? b.look : home && !used.has(home[2]) ? home[2] : SPARE.find((x) => !used.has(x)) || LOOKS[i % LOOKS.length].id;
  used.add(look);
  return { ...b, look, mat: isMat(b.mat) ? b.mat : home?.[3] || "matte", pic: isPic(b.pic) ? b.pic : "" };
}
const LANE_ORDER = ["cs", "ops", "content", "data"];
const BY_LANE = [...MODULES].sort((a, b) => LANE_ORDER.indexOf(a.lane) - LANE_ORDER.indexOf(b.lane));

/** 自己加進來的：哪一種、原本的全名、在做什麼、什麼時候來的、最近一次什麼時候來領工作。不是的就是 null */
const fromOf = (f) => (f && typeof f.key === "string" && f.key && typeof f.full === "string" && f.full ? { key: f.key, kind: f.kind === "code" ? "code" : "project", full: f.full, about: String(f.about || ""), at: Number(f.at) || 0, seen: Number(f.seen) || 0 } : null);
const alsoOf = (b, mods) => [...new Set((Array.isArray(b.also) ? b.also : []).filter((m) => getModule(m) && !mods.includes(m)))];

/** 一個 bot 的功能清單：認得的、還沒被別人拿走的、不重複；拿到的記進 taken */
const own1 = (mods, taken) => (Array.isArray(mods) ? mods : []).filter((m) => getModule(m) && !taken.has(m) && taken.add(m));

/**
 * 做出一份名單。給了 mine 就照它的：
 *   { chief?: "名字", chiefLook?: { look, mat, color, pic }, ais?: [{ id, name, shape, color, hint }], bots: [{ id?, name, ai, color?, look?, mat?, mods?: [功能代號], note? }] }
 * mine 沒提到的功能，照預設各配一個 bot（名字就是功能名）。
 */
export function build(mine = null) {
  const ais = (mine?.ais?.length ? mine.ais : AIS).map((a) => ({ hint: "", shape: "hex", color: "silver", ...a }));
  const known = new Set(ais.map((a) => a.id));
  const taken = new Set();
  const own = (mine?.bots || []).map((b, i) => {
    const mods = own1(b.mods, taken);
    return { id: b.id || `b${i + 1}`, name: b.name, ai: known.has(b.ai) ? b.ai : ais[0].id, color: b.color || HOME[mods[0]]?.[1] || BOT_COLORS[(i * 5) % BOT_COLORS.length].id, look: b.look, mat: b.mat, pic: b.pic, mods, note: b.note || "" };
  });
  const rest = BY_LANE.filter((m) => !taken.has(m.id)).map((m) => ({ id: m.id, name: m.name, ai: known.has(HOME[m.id]?.[0]) ? HOME[m.id][0] : ais[0].id, color: HOME[m.id]?.[1] || "ice", mods: [m.id], note: "" }));
  const used = new Set(own.map((b) => b.look).filter(isLook));
  return { gone: {}, chief: { name: mine?.chief || CHIEF_NAME, named: !!mine?.chief, ...CHIEF_LOOK, ...mine?.chiefLook }, ais, bots: [...own, ...rest].map((b, i) => dress(b, used, i)) };          // 自己取了名字的排前面
}

/** 存下來的名單先整理過：每個功能剛好一個 bot 負責、bot 都屬於一個還在的 AI、名字不空、都有角色 */
function clean(s) {
  const ais = s.ais.filter((a) => a && typeof a.id === "string" && a.name);
  if (!ais.length) return build(MINE);
  const ids = new Set(ais.map((a) => a.id)), seen = new Set(), used = new Set();
  const bots = s.bots.filter((b) => b && typeof b.id === "string" && b.name && !used.has(b.id) && used.add(b.id)).map((b) => {
    const mods = own1(b.mods, seen), { from, also, ...rest } = b, f = fromOf(from);
    return { ...rest, mods, ai: ids.has(b.ai) ? b.ai : ais[0].id, ...(f ? { from: f, also: alsoOf(b, mods) } : {}) };
  });
  // 沒人負責的功能：補回它預設的 bot
  for (const m of BY_LANE) if (!seen.has(m.id)) {
    const old = bots.find((b) => b.id === m.id);
    if (old) old.mods.push(m.id); else bots.push({ id: m.id, name: m.name, ai: ids.has(HOME[m.id]?.[0]) ? HOME[m.id][0] : ais[0].id, color: HOME[m.id]?.[1] || "ice", mods: [m.id], note: "" });
  }
  const worn = new Set(bots.map((b) => b.look).filter(isLook)), c = s.chief || {};
  const chief = { name: c.name || CHIEF_NAME, named: !!c.named, look: isLook(c.look) ? c.look : CHIEF_LOOK.look, mat: isMat(c.mat) ? c.mat : CHIEF_LOOK.mat, color: isBotColor(c.color) ? c.color : "", pic: isPic(c.pic) ? c.pic : "" };
  return { ...s, chief, ais, bots: bots.map((b, i) => dress({ ...b, color: isBotColor(b.color) ? b.color : "ice" }, worn, i)) };
}

export const crew = createStore("crew", build(MINE), { version: 1, clean });
const S = () => crew.get();
const uid = () => "x" + Math.random().toString(36).slice(2, 8);
const tidy = (x, max) => [...String(x || "").trim().replace(/\s+/g, " ")].slice(0, max).join("");
/** bot 的名字最多 8 個中文字；英文、數字比較窄，12 個字母也放得下（zoare-images 不會被切掉） */
const wide = (x) => [...x].reduce((n, c) => n + (/[ -~]/.test(c) ? 2 : 3), 0);
const cutName = (x, max = BOT_MAX) => { let out = ""; for (const c of tidy(x, 40)) { if (wide(out + c) > max * 3) break; out += c; } return out.trim(); };

/* ------------------------------------------------------------------ 調度員 */

export const chiefName = () => S().chief.name || CHIEF_NAME;
export const chiefNamed = () => !!S().chief.named;
/** 幫調度員取名字（最多 8 個字）；給空的就變回「調度員」。回傳現在的名字 */
export function nameChief(name) {
  const n = tidy(name, CHIEF_MAX);
  crew.set((s) => ({ ...s, chief: { ...s.chief, name: n || CHIEF_NAME, named: !!n && n !== CHIEF_NAME } }));
  return chiefName();
}

/** 調度員的角色：{ look, mat, color, pic }；color 空的＝跟著調度台的主色 */
export const chiefLook = () => { const { look, mat, color, pic } = S().chief; return { look, mat, color, pic }; };
export function dressChief({ look, mat, color, pic } = {}) {
  crew.set((s) => ({ ...s, chief: { ...s.chief, look: isLook(look) ? look : s.chief.look, mat: isMat(mat) ? mat : s.chief.mat, color: color === "" || isBotColor(color) ? color : s.chief.color, pic: pic === "" || isPic(pic) ? pic : s.chief.pic } }));
  return chiefLook();
}

/* ------------------------------------------------------------------ 看名單 */

export const listAis = () => S().ais;
export const getAi = (id) => S().ais.find((a) => a.id === id);
export const listBots = (ai) => (ai ? S().bots.filter((b) => b.ai === ai) : S().bots);
export const getBot = (id) => S().bots.find((b) => b.id === id);
/** 這個功能是哪個 bot 負責（一定有一個） */
export const botOf = (moduleId) => S().bots.find((b) => b.mods.includes(moduleId)) || null;
/** 這一站是哪個 bot 在做：有指定的（你點名的、分給專案一起做的）就是它；它不在了，還是負責那個功能的 bot */
export const whoDoes = (step) => (step?.bot && getBot(step.bot)) || botOf(step?.module);
export const aiOf = (moduleId) => getAi(botOf(moduleId)?.ai) || null;
const modText = (mods) => mods.map((m) => getModule(m).name).join("、");
/** bot 名字旁邊要不要多寫功能：名字跟功能一樣的（「客服」負責客服）就不用重複 */
export const dutyText = (bot) => (bot.mods.length ? modText(bot.mods) : bot.also?.length ? `幫忙${modText(bot.also)}` : bot.from ? "講到它就派給它" : "還沒分工作");
/** 畫面上的順序：照 AI 的順序，一個 AI 接一個 */
export const seatOrder = () => S().ais.flatMap((a) => S().bots.filter((b) => b.ai === a.id));

/* ------------------------------------------------------------------ 改名單 */

const sameName = (name, id) => S().bots.some((b) => b.id !== id && b.name === name);

/**
 * 新增或修改一個 bot。mods 給了就照給的分工：這些功能改由它負責，原本負責的 bot 少掉這幾項。
 * 它放掉的功能（原本有、這次沒勾）不能沒人做：交給 dropTo 那個 bot；沒給就交給同一個 AI 手上最少的，再不行就別的 AI。
 */
export function saveBot({ id, name, ai, color, look, mat, pic, mods, note } = {}, dropTo) {
  const old = id ? getBot(id) : null;
  const n = cutName(name ?? old?.name);
  if (!n) throw new Error("幫這個 bot 取個名字");
  if (sameName(n, old?.id)) throw new Error(`已經有一個 bot 叫「${n}」了，換個名字才分得出來`);
  const home = getAi(ai ?? old?.ai);
  if (!home) throw new Error("選一個 AI");
  const bot = { id: old?.id || uid(), name: n, ai: home.id, color: isBotColor(color) ? color : old?.color || "ice",
    look: isLook(look) ? look : old?.look || nextLook(), mat: isMat(mat) ? mat : old?.mat || "matte", pic: pic === "" || isPic(pic) ? pic : old?.pic || "", mods: old ? [...old.mods] : [], note: note != null ? tidy(note, 40) : old?.note || "",
    ...(old?.from ? { from: old.from, also: old.also || [] } : {}) };
  let bots = old ? S().bots.map((b) => (b.id === old.id ? bot : b)) : [...S().bots, bot];
  if (mods) {
    const want = [...new Set(mods)].filter((m) => getModule(m));
    const dropped = bot.mods.filter((m) => !want.includes(m));
    bot.mods = want;
    if (bot.from) bot.also = alsoOf(bot, want);
    bots = bots.map((b) => (b.id === bot.id ? bot : { ...b, mods: b.mods.filter((m) => !want.includes(m)) }));
    if (dropped.length) {
      const to = heirOf(bots, bot, dropTo);
      if (!to) throw new Error("至少要有一個別的 bot 可以接手，才能拿掉這個功能");
      bots = bots.map((b) => (b.id === to.id ? { ...b, mods: [...b.mods, ...dropped] } : b));
    }
  }
  crew.set({ bots });
  return getBot(bot.id);
}
/** 還沒有人用的造型（加新 bot 時先幫它挑一個） */
export const nextLook = () => { const used = new Set([S().chief.look, ...S().bots.map((b) => b.look)]); return [...SPARE, ...LOOKS.map((l) => l.id)].find((x) => !used.has(x)) || LOOKS[0].id; };
/** 誰來接手：指定的優先；不然同一個 AI 裡手上功能最少的（待命的先），再來才是別的 AI */
function heirOf(bots, from, prefer) {
  const others = bots.filter((b) => b.id !== from.id);
  const asked = others.find((b) => b.id === prefer);
  if (asked) return asked;
  const least = (xs) => [...xs].sort((a, b) => a.mods.length - b.mods.length)[0];
  return least(others.filter((b) => b.ai === from.ai)) || least(others) || null;
}
/** 刪掉這個 bot 的話，它的功能會交給誰（先給畫面說清楚） */
export const heirIf = (id, prefer) => { const b = getBot(id); return b ? heirOf(S().bots, b, prefer) : null; };

/** 刪掉一個 bot；它負責的功能交給別人。回傳可以拿去 restoreCrew 的原本名單 */
export function removeBot(id, dropTo) {
  const b = getBot(id);
  if (!b) return null;
  const to = heirOf(S().bots, b, dropTo);
  if (!to) throw new Error("至少要留一個 bot");
  const before = S().bots, gone = b.from ? { gone: Object.fromEntries([[b.from.key, Date.now()], ...Object.entries(S().gone).filter(([k]) => k !== b.from.key)].slice(0, 80)) } : {};      // 你刪掉的專案：它下次再報到才會回來
  crew.set({ ...gone, bots: before.filter((x) => x.id !== id).map((x) => (x.id === to.id ? { ...x, mods: [...x.mods, ...b.mods] } : x)) });
  return before;
}
export const restoreCrew = (bots) => { if (Array.isArray(bots) && bots.length) crew.set({ bots }); };

/** 把一個功能交給另一個 bot */
export function moveModule(moduleId, botId) {
  const to = getBot(botId);
  if (!to || !getModule(moduleId) || to.mods.includes(moduleId)) return to || null;
  crew.set({ bots: S().bots.map((b) => (b.id === botId ? { ...b, mods: [...b.mods, moduleId] } : { ...b, mods: b.mods.filter((m) => m !== moduleId) })) });
  return getBot(botId);
}
/* ------------------------------------------------------------------ 新專案、新 Code 自己加進來 */

/** 這是哪一種：Claude 的叫 Code，ChatGPT 的叫 Codex，其他都是專案 */
export const kindName = (bot) => (bot?.from?.kind !== "code" ? "專案" : /gpt/i.test(getAi(bot.ai)?.name || "") ? "Codex" : "Code");
/** 自己加進來的（專案、Code），最近來的排前面 */
export const listJoined = (ai) => listBots(ai).filter((b) => b.from).sort((a, b) => b.from.at - a.from.at);
/** 還可以幫忙做這個功能的專案（負責的那個 bot 不算），手上功能少的先 */
export const matesOf = (moduleId) => S().bots.filter((b) => b.from && b.also?.includes(moduleId)).sort((a, b) => a.also.length - b.also.length);

// 名字縮短的時候先拿掉的字：「ZOARÉ 商城改版專案」→「商城改版」。英文的整個留著（zoare-images 是一個名字）
const PLAIN_NAME = /^(?:zoar[eé]|qbi\s*bot)[\s\-_:：｜|]*(?=[\u4e00-\u9fff])|[\s\-_:：｜|]*(?:專案|project|repo)$/gi;
function shortName(full, kind) {
  const base = cutName(full.replace(PLAIN_NAME, "")) || cutName(full) || (kind === "code" ? "新 Code" : "新專案");
  for (let i = 1; i < 99; i++) { const n = i === 1 ? base : `${cutName(base, BOT_MAX - String(i).length)}${i}`; if (!sameName(n)) return n; }
  return uid();
}
/** 看名字和在做什麼，猜它可以幫忙哪些功能。Code 一定會寫程式 */
export const guessHelp = (text, kind = "project") => [...new Set([...(kind === "code" ? ["code"] : []), ...Object.keys(DUTY).filter((id) => DUTY[id].test(plainDuty(text)))])].slice(0, 4);
/** 顏色：同一個 AI 底下還沒用過的先 */
function freshColor(ai) { const used = new Set(S().bots.filter((b) => b.ai === ai).map((b) => b.color)), n = BOT_COLORS.length, at = (k) => BOT_COLORS[(S().bots.length * 5 + k * 7) % n]; for (let k = 0; k < n; k++) if (!used.has(at(k).id)) return at(k).id; return at(0).id; }
/** 名單上的哪一個 AI：給代號、名字、簡稱都認得（claude、「Claude Code」「Codex」「GPT」） */
export function aiNamed(x) {
  const t = String(x || "").trim();
  return getAi(t) || (t && S().ais.find((a) => new RegExp(`^(?:${nameOfAi(a)})`, "i").test(/codex/i.test(t) ? "ChatGPT" : t))) || null;
}
/**
 * 一個專案、一個 Code 來報到：第一次來就變成一個 bot（名字、角色、顏色先幫它挑好，之後都能改）；來過的只更新在做什麼、什麼時候來的。
 *   ai 哪一家｜kind project 專案、code Code｜name 它原本的名字｜about 在做什麼｜ref 它自己的代號（同一個專案改了名字也認得）
 * 回傳 { bot, fresh 是不是第一次來 }
 */
export function checkIn({ ai, kind = "project", name, about = "", ref = "", at = Date.now(), seen = at, also } = {}) {
  const home = aiNamed(ai), full = tidy(name, 40), what = kind === "code" ? "code" : "project";
  if (!home) throw new Error("名單上沒有這個 AI");
  if (!full) throw new Error("它叫什麼名字");
  const key = ref ? `${home.id}/${tidy(ref, 80)}` : `${home.id}/${what}/${full}`, old = S().bots.find((b) => b.from?.key === key), text = tidy(about, 120);
  const can = (mods) => [...new Set((also || guessHelp(`${full}，${text}`, what)).filter((m) => getModule(m) && !mods.includes(m)))];
  if (old) {
    const bot = { ...old, from: { ...old.from, full, about: text || old.from.about, seen: Math.max(seen, old.from.seen || 0) }, also: also || text ? can(old.mods) : old.also || [] };
    crew.set({ bots: S().bots.map((b) => (b.id === old.id ? bot : b)) });
    return { bot: getBot(old.id), fresh: false };
  }
  const bot = { id: uid(), name: shortName(full, what), ai: home.id, color: freshColor(home.id), look: nextLook(), mat: "matte", pic: "", mods: [], note: "", from: { key, kind: what, full, about: text, at, seen }, also: can([]) };
  crew.set({ bots: [...S().bots, bot] });
  return { bot: getBot(bot.id), fresh: true };
}
/** 多久沒動靜就先收起來：Code 對話做完就不會再回去，專案留久一點。再報到就會回來 */
const QUIET = { code: 14 * 864e5, project: 60 * 864e5 };
/**
 * 伺服器那邊報到過的（live/bots.js 拿回來）整批放進名單：新的加進來，來過的更新；你刪掉的、太久沒動靜的不加；加過、太久沒動靜又沒有分工作的先收起來。
 * rows＝[{ code 代號, ai, k 哪一種, n 名字, r repo, d 在做什麼, can 做得來的, a 第一次, s 最近一次 }]。回傳這次新加的 [bot]
 */
export function joinIn(rows, now = Date.now()) {
  const fresh = [], old = (kind, at) => now - at > QUIET[kind === "code" ? "code" : "project"];
  for (const x of rows || []) {
    const key = `${x?.ai}/${x?.code}`, have = S().bots.find((b) => b.from?.key === key);
    if (!x?.code || !x.n || !getAi(x.ai) || old(x.k, x.s) || (have ? have.from.seen >= x.s : S().gone[key] >= x.s)) continue;
    const got = checkIn({ ai: x.ai, kind: x.k, name: x.n, about: x.d, ref: x.code, at: x.a, seen: x.s, also: x.can?.length ? x.can : undefined });
    if (got.fresh) fresh.push(got.bot);
  }
  const keep = S().bots.filter((b) => !b.from || b.mods.length || !old(b.from.kind, b.from.seen));
  if (keep.length !== S().bots.length) crew.set({ bots: keep });
  return fresh;
}
/** 它又來領工作了：記下時間 */
export function sawBot(id, at = Date.now()) { const b = getBot(id); if (b?.from) crew.set({ bots: S().bots.map((x) => (x.id === id ? { ...x, from: { ...x.from, seen: Math.max(at, x.from.seen || 0) } } : x)) }); }
/** 改它可以幫忙哪些功能 */
export function setHelp(id, mods) { const b = getBot(id); if (b?.from) crew.set({ bots: S().bots.map((x) => (x.id === id ? { ...x, also: alsoOf({ also: mods }, x.mods) } : x)) }); return getBot(id); }

// 跟功能同名的（「文案」專案）：平常講文案不是在叫它，後面有「專案、Code」才是
const isPlainWord = (name) => MODULES.some((m) => m.name === name || m.keywords.some((k) => k.toLowerCase() === name.toLowerCase()));
/** 話裡點名了哪一個專案、Code：「商城改版的首頁字放大」「叫商城改版那個 Code…」。名字長的先認；沒有就是 null */
export function calledIn(text) {
  const t = String(text || "").toLowerCase().replace(/\s+/g, ""), said = (n) => { const x = String(n || "").toLowerCase().replace(/\s+/g, ""); return x.length >= 2 && t.includes(x) && (!isPlainWord(n) || new RegExp(`${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[」』]?(?:的|那個|這個)?(?:專案|code|codex)`).test(t)) ? x.length : 0; };
  return S().bots.filter((b) => b.from).map((b) => ({ b, n: Math.max(said(b.name), said(b.from.full)) })).filter((x) => x.n).sort((x, y) => y.n - x.n || y.b.from.seen - x.b.from.seen)[0]?.b || null;
}

/** 給分配方案用的：點名了誰、它會做什麼（planTask 的 named）；沒點名就是 null */
export const namedIn = (text) => { const b = calledIn(text); return b ? { id: b.id, name: b.name, can: [...b.mods, ...(b.also || [])] } : null; };
/** 每個功能還有誰可以一起做：{ 功能: [bot 代號…] }（schedule、advance 用） */
export const matesByModule = () => { const out = {}; for (const b of S().bots) for (const m of (b.from && b.also) || []) out[m] ||= matesOf(m).map((x) => x.id); return out; };

/* ------------------------------------------------------------------ 「以後文案都給 Claude 寫」 */

const DUTY = { copy: /寫?文案|寫文(?![件案])|貼文內容|文章|寫稿|寫貼文/, poster: /圖(?!書)(?:片|卡|檔)?|美編|美術|海報|封面|設計|畫/, cs: /客服|回(?:覆)?(?:客人|訊息|私訊)|客人的?(?:訊息|私訊|問題|留言)/, quote: /報價單?|估價/, ship: /出貨|寄件|寄貨|包貨|理貨/, blast: /群發|推播/, post: /發文|貼文(?!內容)|社群|小編|(?:發到?)?(?:fb|ig|threads|臉書|社團|粉專)/i, report: /(?:銷售|業績|營業)?報表|業績|統計|數字/, recon: /[對記查]帳|帳(?!號)|核對匯款/, patrol: /海巡|找客源/,
  stock: /庫存/, member: /會員/, pool: /叫貨|湊單|拼單|下單|訂貨|補貨/, vendor: /廠商|貨源/, catalog: /上架|商品資料|型錄|建檔/, arrive: /點貨|到貨|驗貨/, gig: /接案|提案/, archive: /歸檔|備份|檔案/, order: /查?訂單|查單/, code: /寫程式|程式|網站|網頁|\bapps?\b|後台/i };
const ON = "(?:(?:fb|ig|threads|臉書|社團|粉專|限動|貼文|社群|商品|產品)的?)*";
/** 「IG 的圖」「社群圖」「商品文案」說的是那張圖、那篇文案，不是發文；「貼文給他寫」說的是寫，不是發 */
const plainDuty = (t) => { const x = t.replace(new RegExp(`${ON}(?:製|做|作|修|畫|宣傳|倒數|廣告|主視覺|行銷|活動)*圖(?!書)`, "gi"), "圖").replace(new RegExp(`${ON}(?:文案|文章)`, "gi"), "文案"); return /寫/.test(x) && !/發/.test(x) ? x.replace(/貼文(?!內容)/g, "文案") : x; };
const GIVE_TO = "(?:交給|改給|換給|派給|轉給|改由|改成|換成|給|叫|讓|由|請|換|派|找|用|歸)";
const FROM_NOW = /以後|往後|今後|從?(?:現在|今天)(?:起|開始)|都|改(?:給|由|成)|換(?:給|成)?|交給|負責|專門|歸/, THIS_ONE = /[這那](?:篇|張|件|個|次|批|則|一)|今天(?!起|開始)|明天|剛剛|剛才|幫我|[嗎?？]/, NOT_TO = /不要|不用|不能|不准|別|不給/;
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*");
const AI_ALSO = [[/grok/i, "grok\\s*(?:bot)?|gork\\s*(?:bot)?"], [/gpt/i, "chat\\s*gpt|gpt"], [/claude/i, "claude|克勞德"], [/gemini/i, "gemini"], [/muse/i, "(?:meta\\s*)?muse"]];
/** 名單上的名字 → 一條規則。AI 的簡稱也認得（grok、GPT） */
const nameOfAi = (a) => [esc(a.name), ...AI_ALSO.filter(([re]) => re.test(a.name)).map(([, x]) => x)].join("|");
/** 這個功能交給這個 AI 的話，給它底下哪一個 bot：做同一類事的先，自己加進來的專案、Code 排後面，再來是手上最少的 */
export function seatIn(aiId, moduleId) {
  const lane = getModule(moduleId).lane, kin = (b) => b.mods.filter((m) => getModule(m)?.lane === lane).length;
  return [...S().bots.filter((b) => b.ai === aiId)].sort((a, b) => (kin(b) > 0) - (kin(a) > 0) || !!a.from - !!b.from || a.mods.length - b.mods.length)[0] || null;
}
/** 「以後全部交給 Claude」「以後只用 Claude」：整個換成一家｜「換回原本的分工」：換回去。不是在說這個就是 null */
const EVERY = "(?:全部|全都|通通|統統|一律|所有(?:的)?(?:事情?|工作|東西|bot)?|什麼(?:事情?)?都|每一?件(?:事情?)?|事情?|工作|bot)", TO_BACK = /^(?:那|就|先|都|全部|幫我|把|請|\s)*(?:分工|分配|bot)?(?:換回|改回|恢復|變回)(?:成|到)?(?:原本|原來|本來|之前)的?(?:分工|分配|安排|bot|樣子)?[了吧喔。!！\s]*$/i;
function wholeTo(c, anyAi) {
  if (TO_BACK.test(c)) return S().bots.some((b) => b.had && b.had !== b.ai && getAi(b.had)) ? { all: true, home: true } : null;
  if (THIS_ONE.test(c) || NOT_TO.test(c) || !/以後|往後|今後|現在|今天起|只|全|所有|通通|統統|什麼|每/.test(c)) return null;
  const m = new RegExp(`^(?:那|就|我要|我想|請|把|之後|以後|往後|今後|從?(?:現在|今天)(?:起|開始)?|\\s)*((?:${EVERY}|\\s)*)(?:都|就|全部|也|\\s)*(只)?(?:要|能|可以)?${GIVE_TO}\\s*(${anyAi})\\s*(${EVERY}|一個|一家|做|來|處理|負責|就好|就可以|就行|全部|都|了|吧|喔|\\s)*[。!！]*$`, "i").exec(c.trim());
  return m && (/全|所有|通通|統統|一律|什麼|每/.test(`${m[1]}${m[4] || ""}`) || m[2]) ? { all: true, name: m[3] } : null;
}
/**
 * 話裡有沒有「哪個功能以後給誰做」：「以後文案都給 Claude 寫」「客服交給 Grok 的小安」「ChatGPT 負責做圖」。只看懂，不會動到名單。
 * 回傳 { moves: [{ module, ai, bot, was }], rest: 拿掉這幾句之後剩下的話 }。bot 是空的＝那個 AI 底下還沒有 bot；was＝原本是誰（一樣就是本來就這樣）
 * 有別的條件（新品的文案才給 Claude）、只講這一次（這篇叫 Claude 寫）、叫它不要的，都不算
 */
export function takeDuty(text) {
  const bits = String(text || "").split(/([，,。；;！!\n]+)/), moves = [];
  let about = "";                 // 「圖都給 ChatGPT 做，不用問我」：後半句沒說是哪一種，講的還是圖
  let rest = "", on = false;      // on＝上一句才說了誰負責什麼：「以後文案給 Claude 寫，圖給 ChatGPT 做」後半句也算以後
  const ais = S().ais.map((a) => ({ ai: a, re: nameOfAi(a) })), bots = S().bots.map((b) => ({ bot: b, re: esc(b.name) })).sort((a, b) => b.bot.name.length - a.bot.name.length);
  const anyAi = ais.map((x) => x.re).join("|"), anyBot = bots.map((x) => x.re).join("|");
  const to = new RegExp(`${GIVE_TO}\\s*(?:(${anyAi})\\s*(?:的)?\\s*(${anyBot})?|(${anyBot}))`, "i"), does = new RegExp(`(${anyAi})\\s*(?:以後|往後)?(?:都|就|來|去|要|專門)*(?:負責|專門|管)`, "i"), same = (re, x) => new RegExp(`^(?:${re})$`, "i").test(String(x || "").trim());
  for (let i = 0; i < bits.length; i += 2) {
    const big = wholeTo(bits[i] || "", anyAi);
    if (big) { const ai = big.home ? null : ais.find((x) => same(x.re, big.name))?.ai; moves.push({ module: "", all: true, home: !!big.home, ai, bot: null, was: null, left: big.home ? 1 : S().bots.filter((b) => b.ai !== ai.id && b.mods.length).length }); continue; }
    const c = bits[i] || "", m = (on || FROM_NOW.test(c)) && !THIS_ONE.test(c) && !NOT_TO.test(c) ? to.exec(c) || does.exec(c) : null, sep = bits[i + 1] || "";
    const ai = m && m[1] ? ais.find((x) => same(x.re, m[1]))?.ai : null, named = m && (m[2] || m[3]) ? bots.find((x) => same(x.re, m[2] || m[3]) && (!ai || x.bot.ai === ai.id))?.bot : null;
    const others = m ? plainDuty(c.replace(m[0], " ")) : "", ids = m ? Object.keys(DUTY).filter((id) => DUTY[id].test(others)) : [], mods = ids.length ? ids : m ? matchModules(others) : [];
    // 還剩別的字：有條件的（新品的文案…），名單上記不了，當成一般的規矩
    const more = others.replace(FROM_NOW, " ").replace(new RegExp(Object.values(DUTY).map((x) => x.source).join("|"), "gi"), " ").replace(/以後|往後|今後|從?(?:現在|今天)(?:起|開始)|專門|負責|處理|所有|全部|一律|[都就也把的來去做寫畫弄發回算管跑查找和跟與及、會要請了吧喔啦好寄件貨單客人它他她\s]/g, "");
    on = !!m && !!mods.length && !!(ai || named) && !more;
    if (!on) { rest += (about && stillThat(c) ? `以後${about}${c.trim().replace(/^(?:以後|往後|今後)/, "")}` : c) + sep; if (!stillThat(c)) about = ""; else if (about) about = " "; continue; }
    about = [...new Set(mods.map((id) => DUTY[id]?.exec(others)?.[0] || getModule(id).name))].join("、");
    for (const module of mods) { const was = botOf(module), bot = named || (was?.ai === ai.id ? was : seatIn(ai.id, module)); moves.push({ module, ai: ai || getAi(named.ai), bot, was }); }
  }
  return { moves, rest: moves.length ? rest.replace(/^[，,。；;！!\s]+|[，,；;\s]+$/g, "") : String(text || "") };
}
/** 接在「…給 Claude 做」後面、只說要不要問的半句：不用問我｜寫好先給我看｜不要直接發。有說「全部、什麼都」的是另外一件事 */
const WIDER = /全部|全都|通通|統統|所有|一切|什麼|任何|每一?件|其他|其餘/;
const stillThat = (c) => { const ps = WIDER.test(c) ? [] : askParts(c); return ps.length > 0 && ps.every((p) => !plainWords(p.what.replace(/^(?:以後|往後|今後)?(?:寫|做|畫|弄|回|用|處理|發|排|整理|算)(?:好|完)(?:了|之後|以後|後)?/, ""))); };
/** 照 takeDuty 看懂的換人做。那個 AI 底下還沒有 bot 的，幫它開一個。回傳 { moves, back: 復原用的（undoDuty） } */
export function giveDuty(moves) {
  const done = [], back = [];
  for (const x of moves) {
    if (x.all) {      // 整個換成一家：bot 的名字、樣子都不動，只換背後是哪一個 AI；原本是誰記著（had），說「換回原本的分工」就回去
      const was = S().bots.filter((b) => b.mods.length && (x.home ? b.had && getAi(b.had) : !b.from && b.ai !== x.ai.id)).map((b) => ({ id: b.id, ai: b.ai, had: b.had || "" }));
      const away = x.home ? [] : S().bots.filter((b) => b.from && b.ai !== x.ai.id).flatMap((b) => b.mods);      // 別家的專案、Code 換不了家：手上的工作移過去
      crew.set({ bots: S().bots.map((b) => (!was.some((w) => w.id === b.id) ? b : x.home ? { ...b, ai: b.had, had: "" } : { ...b, ai: x.ai.id, had: b.had || b.ai })) });
      if (was.length) back.unshift({ seats: was });
      const rest = giveDuty(away.map((module) => ({ module, ai: x.ai, bot: seatIn(x.ai.id, module), was: botOf(module) })));
      back.unshift(...rest.back);
      done.push({ ...x, left: was.length + away.length });
      continue;
    }
    if (sameSeat(x)) { done.push({ ...x, bot: x.was }); continue; }
    const name = getModule(x.module).name, bot = x.bot ? moveModule(x.module, x.bot.id) : saveBot({ name: [name, `${name}2`].find((n) => !sameName(n)) || x.ai.name, ai: x.ai.id, mods: [x.module] });
    back.unshift({ module: x.module, from: x.was?.id || "", made: x.bot ? "" : bot.id });
    done.push({ ...x, bot });
  }
  return { moves: done, back };
}
const sameSeat = ({ ai, bot, was }) => !!was && (bot ? was.id === bot.id : was.ai === ai.id);
/** 換人做的復原：功能還給原本的 bot，為了這件事開的 bot 收掉 */
export function undoDuty(back = []) {
  for (const x of back) { if (x.seats) { crew.set({ bots: S().bots.map((b) => { const w = x.seats.find((y) => y.id === b.id); return w ? { ...b, ai: w.ai, had: w.had } : b; }) }); continue; } if (getBot(x.from)) moveModule(x.module, x.from); if (x.made && getBot(x.made) && !getBot(x.made).mods.length) removeBot(x.made); }
}
/** 換人做這件事，用說的：「以後「寫文案」給 Claude 的「…」做」 */
export function dutySay({ module, ai, bot, was, all, home, left }) {
  if (home) return { text: "換回原本的分工", hint: "每個 bot 回到原本的 AI", icon: "swap" };
  if (all) return left ? { text: `以後全部都給 ${ai.name} 做`, hint: "bot 的名字和樣子都不變。要換回來就說「換回原本的分工」", icon: "swap" } : { text: `本來就全部是 ${ai.name} 在做`, hint: "不用換", icon: "check" };
  const what = getModule(module).name, who = bot ? `${ai.name} 的「${bot.name}」` : ai.name;
  if (sameSeat({ ai, bot, was })) return { text: `「${what}」本來就是 ${ai.name} 的「${was.name}」在做`, hint: "不用換", icon: "check" };
  return { text: `以後「${what}」給 ${who}做`, hint: was ? `原本是 ${getAi(was.ai)?.name || ""} 的「${was.name}」；到「bot」可以再換` : "到「bot」可以再換", icon: "swap" };
}

/** 把 bot 換到別的 AI（之後它做的事算那個 AI 的用量） */
export const setBotAi = (botId, aiId) => { if (getAi(aiId)) crew.set({ bots: S().bots.map((b) => (b.id === botId ? { ...b, ai: aiId } : b)) }); };

/** 新增或修改一個 AI（名字、顏色、標誌的形狀） */
export function saveAi({ id, name, color, shape, hint } = {}) {
  const old = id ? getAi(id) : null;
  const n = tidy(name ?? old?.name, AI_MAX);
  if (!n) throw new Error("幫這個 AI 取個名字");
  if (S().ais.some((a) => a.id !== old?.id && a.name === n)) throw new Error(`已經有「${n}」了`);
  const ai = { id: old?.id || uid(), name: n, color: isBotColor(color) ? color : old?.color || "silver", shape: SHAPES.some((x) => x.id === shape) ? shape : old?.shape || "hex", hint: hint != null ? tidy(hint, 24) : old?.hint || "" };
  crew.set({ ais: old ? S().ais.map((a) => (a.id === ai.id ? ai : a)) : [...S().ais, ai] });
  return ai;
}
/** 拿掉一個 AI：它底下的 bot 要先搬走（還有 bot 就不能拿掉） */
export function removeAi(id) {
  if (S().ais.length <= 1) throw new Error("至少要留一個 AI");
  const n = listBots(id).length;
  if (n) throw new Error(`它底下還有 ${n} 個 bot，先換到別的 AI`);
  crew.set({ ais: S().ais.filter((a) => a.id !== id) });
}
export const resetCrew = () => crew.reset();

/* ------------------------------------------------------------------ 一個案子有幾個 bot */

const RANK = { run: 0, stuck: 1, wait: 2, todo: 3, done: 4 };

/**
 * 一件事（案子）派了哪些 bot，照上場的順序；同一個 bot 做兩站只列一次。有站卡住、來幫忙解決的 bot 也算在裡面。
 * 回傳 [{ bot, ai, state, texts: [做什麼…], gate, hard }]
 *   state：它在這個案子裡現在的樣子 run 在做｜stuck 卡住｜wait 等你同意｜todo 還沒輪到｜done 做完了
 */
export function teamOf(task) {
  const seen = new Map();
  const add = (bot, state, text, asks = false, hard = false) => {
    if (!bot) return;
    const row = seen.get(bot.id) || { bot, ai: getAi(bot.ai), state: "done", texts: [], gate: false, hard: false };
    if (RANK[state] < RANK[row.state]) row.state = state;
    row.texts.push(text);
    row.gate = row.gate || asks;
    row.hard = row.hard || (asks && hard);
    seen.set(bot.id, row);
  };
  for (const x of task?.steps || []) {
    const asks = !!x.gate && !x.approved && x.state !== "done";
    add(whoDoes(x), x.state, x.text, asks, !!x.gate?.hard);
    for (const f of [...(x.fixed || []), ...(x.fix ? [x.fix] : [])]) if (f.who !== x.module) add(botOf(f.who), f === x.fix ? "run" : "done", f.how);
  }
  return [...seen.values()];
}

/** 這個案子的 bot 數：{ total, run, wait, stuck, todo, done, byAi: [{ ai, n }] } */
export function teamCount(task) {
  const team = teamOf(task);
  const n = (st) => team.filter((x) => x.state === st).length;
  const byAi = S().ais.map((ai) => ({ ai, n: team.filter((x) => x.bot.ai === ai.id).length })).filter((x) => x.n);
  return { total: team.length, run: n("run"), wait: n("wait"), stuck: n("stuck"), todo: n("todo"), done: n("done"), byAi };
}
/** 「4 個 bot・2 個正在做」：案子卡片上的一句話 */
export function teamText(task) {
  const c = teamCount(task);
  if (!c.total) return "";
  const now = c.run ? `${c.run} 個正在做` : c.stuck ? `${c.stuck} 個卡住` : c.wait ? `${c.wait} 個等你同意` : c.todo && !c.done ? "等著上場" : c.todo ? `還有 ${c.todo} 個沒上場` : "都做完了";
  return `${c.total} 個 bot・${now}`;
}
/** 「Grok Bot 3・ChatGPT 1」：這個案子每個 AI 出幾個 bot */
export const teamByAi = (task) => teamCount(task).byAi.map((x) => `${x.ai.name} ${x.n}`).join("・");
