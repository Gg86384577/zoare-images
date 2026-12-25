// 調度台 — bot 的面板：看一個 bot、改它（名字、角色、哪一家 AI、負責什麼）、看一家 AI、幫調度員取名字換角色
// bot 區、任務頁、樹狀圖都會打開這幾個面板；名單存在 data/crew.js。
// 每個面板最上面是一塊淡色，角色站在上面；下面是白的。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nav } from "../core/app.js";
import { sp } from "../core/format.js";
import { openSheet, toast } from "../core/sheet.js";
import { shake, retrigger } from "../core/motion.js";
import { desk, clockNow, toggleModule } from "../data/console.js";
import { MODULES, LANES, getModule } from "../data/dispatch.js";
import { BOT_COLORS } from "../data/palette.js";
import { crew, SHAPES, CHIEF_IDEAS, CHIEF_NAME, chiefName, chiefNamed, nameChief, listAis, listBots, getAi, getBot, botOf, dutyText, kindName, saveBot, removeBot, restoreCrew, heirIf, saveAi, removeAi, nextLook, chiefLook, dressChief } from "../data/crew.js";
import { floorOf, ZONES } from "../data/floor.js";
import { homeOf, listProjects } from "../data/memory.js";
import { BotFace, ChiefFace, AiMark } from "./botface.js";
import { LookSheet, randomLook } from "./lookpick.js";
import { AiTag } from "./team.js";
import { ProjectRow, holdText } from "./memo.js";
import { StateTag } from "./treeview.js";
import { linkOf } from "./link.js";
import { dayTime } from "./modules.js";

/* ------------------------------------------------------------------ 寫什麼字、按了會怎樣（手機 app 也用這幾個） */

/** 看一個 bot：它現在怎樣（一句話） */
export const zoneSay = (b) => (b.zone === "idle" ? "待命中，隨時可以出動" : b.zone === "off" ? "關著，先不接事" : b.zone === "spare" ? "還沒分工作給它。按「改它」選它要負責什麼" : b.job.title);
export const dutyLine = (bot) => (bot.mods.length ? `負責：${dutyText(bot)}` : dutyText(bot));
/** 自己加進來的專案、Code：在做什麼、什麼時候來的 [是什麼, 內容] */
export function fromFacts(bot, now = clockNow()) {
  const f = bot.from;
  return !f ? [] : [...(f.full !== bot.name ? [["全名", f.full]] : []), ...(f.about ? [["在做", f.about]] : []), ["上次來", dayTime(f.seen || f.at, now)], ["加進來", dayTime(f.at, now)]];
}
export const NAME_HINT = "最多 8 個中文字";
export const callHim = (bot) => (bot.from ? `交代「${bot.name}」` : "");
/** 專案、Code 是在那一家開的，不能搬到別家 */
export const homeSay = (bot) => sp(`這是在 ${getAi(bot.ai)?.name || "AI"} 開的${kindName(bot)}，會一直在那裡。`);
export const heldSay = (n) => `有 ${n} 站在等它，打開那個功能才會接著做。`;
/** 它開工前要先看的專案 */
export const placesOf = (bot) => { const homes = new Set(bot.mods.map(homeOf)); return listProjects().filter((p) => homes.has(p.id)); };
/** 打開、關掉一個功能 */
export function flipDuty(m, on) {
  toggleModule(m);
  toast(on ? `「${getModule(m).name}」打開了` : `「${getModule(m).name}」關掉了，先不派事給它`, { icon: on ? "play" : "pause" });
}
export const dressSay = (b) => toast(`「${b.name}」換好了`, { icon: "check" });
/** 改 bot 的分工：誰的工作會換人，先說清楚。old＝原本的（加新的就沒有）、mods＝現在勾的 */
export function dutyNotes(old, mods) {
  const take = mods.filter((m) => botOf(m)?.id !== old?.id), drop = (old?.mods || []).filter((m) => !mods.includes(m));
  return [
    ...take.map((m) => `「${getModule(m).name}」現在是「${botOf(m).name}」在做，存好之後換它做。`),
    ...(drop.length ? [`${drop.map((m) => `「${getModule(m).name}」`).join("")}會交給「${heirIf(old.id)?.name || "別的 bot"}」。`] : []),
  ];
}
/** 加新的 bot 先幫它配一個顏色 */
export const nextColor = () => BOT_COLORS[(listBots().length * 5) % BOT_COLORS.length].id;
export function keepBot(old, x) { const b = saveBot({ id: old?.id, ...x }); toast(old ? `「${b.name}」改好了` : `「${b.name}」加進來了`, { icon: "check" }); return b; }
export function dropBot(old) {
  const to = old.mods.length ? heirIf(old.id)?.name : "", before = removeBot(old.id);
  undoToast(`「${old.name}」拿掉了${to ? `，工作交給「${to}」` : old.from ? "，它下次來報到會再出現" : ""}`, () => restoreCrew(before));
}
export const aiCount = (work, total) => (total ? `現在 ${work} 個正在做` : "還沒有 bot");
/** 型錄上的一格：會做什麼（一個功能就寫它的說明，好幾個就列出來）、出動中的寫現在在幹嘛 */
const SEAT_CLS = { work: "is-run", wait: "is-need", stuck: "is-stuck" };
export const seatDoes = (b) => (b.mods.length === 1 ? getModule(b.mods[0]).desc.replace(/-/g, "\u2060-\u2060") : b.duty);
export const seatTag = (b) => (b.zone !== "idle" ? [SEAT_CLS[b.zone] || "", ZONES[b.zone].label] : b.from ? ["", kindName(b)] : null);      // 待命的不用寫；自己加進來的寫它是專案還是 Code
/** 旁白唸的 */
export const seatSay = (b) => sp(`${b.name}${b.from ? `（${getAi(b.ai)?.name || "AI"}的${kindName(b)}）` : ""}，${ZONES[b.zone].label}。${dutyLine(b).replace("：", "")}`);
export function keepAi(old, x) { const a = saveAi({ id: old?.id, ...x }); if (old) toast(`「${a.name}」改好了`, { icon: "check" }); return a; }
export function dropAi(old) { removeAi(old.id); toast(`「${old.name}」拿掉了`, { icon: "trash" }); }
export const CHIEF_SAY = "你交代的每件事都先給它，它再派 bot 去做。";
/** 調度員的名字和角色一起存 */
export function keepChief(name, look) {
  const was = chiefName(), n = nameChief(name);
  dressChief(look);
  toast(n === was ? "換好了" : chiefNamed() ? `好，以後就叫「${n}」` : "改回「調度員」了", { icon: "check" });
}

/** 面板最上面那塊顏色：角色站在上面，旁邊放字 */
const Stage = (inner, cls = "") => html`<div class="bt-stage pg-cover ${cls}">${inner}</div>`;

const now = (id) => floorOf(desk.get(), { now: clockNow() }).bots.find((b) => b.id === id);

/* ------------------------------------------------------------------ 看一個 bot */

export function BotSheet(id) {
  const bot = getBot(id);
  if (!bot) return null;
  let host, s;

  function Body() {
    const b = now(id), me = getBot(id);
    const say = zoneSay(b), ai = getAi(me.ai), places = placesOf(me);
    return html`
      ${Stage(html`
        <button class="bt-face-btn" type="button" aria-label="換角色" @click=${() => DressBot(id)}>${BotFace(me, { state: b.zone, size: "" })}</button>
        <div class="bt-me"><b class="t-h1">${me.name}</b><span class="bt-me-ai">${AiTag(ai, me.name)}${me.from ? html`<span class="cx-tag">${kindName(me)}</span>` : null}</span><p>${dutyLine(me)}</p></div>`)}
      ${b.job ? html`<button class="soft-box bt-me-job ${{ wait: "pg-lemon", stuck: "pg-alt" }[b.zone] || ""}" type="button" @click=${() => { s.close(); nav.push(b.zone === "wait" || b.zone === "stuck" ? "inbox" : "task", { id: b.job.taskId }); }}>
          <span class="col grow g1"><span class="t-2">${ZONES[b.zone].label}</span><b class="t-title clamp-2">${b.job.text}</b><span class="t-2">${say}，${b.job.note}</span></span>${icon("chev-r", "ic-sm")}</button>`
        : html`<p class="t-body">${say}</p>`}
      ${me.from ? html`<dl class="cc-kv">${fromFacts(me).map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>` : null}
      ${b.held ? html`<p class="notice notice-need">${icon("alert")}<span>${heldSay(b.held)}</span></p>` : null}
      ${me.mods.length ? html`<div class="col g3"><p class="field-label">它負責的功能</p><div class="list">${me.mods.map((m) => {
        const mod = getModule(m), on = desk.get().modulesOn[m] !== false;
        return html`<div class="list-row">
          <button class="bt-fn-main" type="button" @click=${() => { s.close(); nav.push("module", { id: m }); }}><span class="col grow"><b class="t-name">${mod.name}</b><span class="t-caption t-2 clamp-1">${mod.desc}</span></span></button>
          <label class="switch"><input type="checkbox" checked=${on} aria-label=${`${mod.name}開著`} @change=${(e) => flipDuty(m, e.currentTarget.checked)}><i></i></label>
        </div>`;
      })}</div></div>` : null}
      ${places.length ? html`<div class="col g3"><p class="field-label">開工前先看哪裡</p><div class="list">${places.map((p) => ProjectRow(p, holdText(p), () => { s.close(); nav.push("project", { id: p.id }); }))}</div></div>` : null}`;
  }
  s = openSheet({
    title: "bot",
    body: html`<div class="col g5" ref=${(x) => { host = x; }}>${Body()}</div>`,
    foot: bot.from ? html`<button class="btn btn-soft" type="button" @click=${() => { s.close(); BotEditor(id); }}>改它</button><button class="btn btn-primary" type="button" @click=${() => { s.close(); nav.tab("give", { prefill: `叫${getBot(id)?.name || bot.name}` }); }}>${callHim(bot)}</button>`
      : html`<button class="btn btn-primary" type="button" @click=${() => { s.close(); BotEditor(id); }}>改它</button>`,
    onClose: () => offs.forEach((f) => f()),
  });
  // 面板開著的時候事情還在往前走：跟著更新
  let rev = desk.get().rev;
  const offs = [desk.subscribe((x) => { if (x.rev !== rev) { rev = x.rev; if (getBot(id)) mount(host, Body()); } }), crew.subscribe(() => { if (getBot(id)) mount(host, Body()); })];
  return s;
}

/** 只換一個 bot 的角色（不用進「改它」） */
export const wornBy = (id) => [chiefLook().look, ...listBots().filter((b) => b.id !== id).map((b) => b.look)];
export function DressBot(id) {
  const b = getBot(id);
  return b && LookSheet({ name: b.name, value: b, avoid: wornBy(id), onPick: (v) => { saveBot({ id, ...v }); dressSay(b); } });
}

/* ------------------------------------------------------------------ 改一個 bot（或加一個新的） */

/** 選 AI 顏色的那幾排色票 */
function Dots(value, onPick) {
  return html`<div class="bt-dots" role="group" aria-label="顏色">${BOT_COLORS.map((c) => html`<button class="bt-dot ${c.id === value ? "is-on" : ""}" type="button" aria-label=${c.name} aria-pressed=${String(c.id === value)} @click=${() => onPick(c.id)}><i style=${`background:${c.a}`}>${icon("check")}</i></button>`)}</div>`;
}

export function BotEditor(id, { ai } = {}) {
  const old = id ? getBot(id) : null;
  const d = { name: old?.name || "", ai: old?.ai || ai || listAis()[0].id, mods: new Set(old?.mods || []),
    look: old?.look || nextLook(), mat: old?.mat || "matte", color: old?.color || nextColor(), pic: old?.pic || "" };
  let face, homes, duties, note, nameEl, field, s;

  const drawFace = (v) => { if (v) Object.assign(d, v); mount(face, BotFace({ ...d, id: old?.id || "new" }, { size: "" })); if (v) retrigger(face.firstElementChild, "is-land"); };
  const others = wornBy(old?.id);
  const dress = () => LookSheet({ name: nameEl.value.trim() || "新的 bot", value: d, avoid: others, onPick: drawFace });
  const drawHomes = () => mount(homes, old?.from ? html`<p class="t-body t-2">${homeSay(old)}</p>` : listAis().map((a) => html`<button class="chip ${d.ai === a.id ? "is-on" : ""}" type="button" aria-pressed=${String(d.ai === a.id)} @click=${() => { d.ai = a.id; drawHomes(); }}>${AiMark(a)}${a.name}</button>`));
  function drawDuties() {
    mount(duties, Object.entries(LANES).map(([lane, name]) => html`<div class="bt-lane"><p>${name}</p><div class="chips">${MODULES.filter((m) => m.lane === lane).map((m) => html`
      <button class="chip ${d.mods.has(m.id) ? "is-on" : ""}" type="button" aria-pressed=${String(d.mods.has(m.id))} @click=${() => { d.mods.has(m.id) ? d.mods.delete(m.id) : d.mods.add(m.id); drawDuties(); }}>${m.name}</button>`)}</div></div>`));
    mount(note, dutyNotes(old, [...d.mods]).map((t) => html`<p class="t-caption t-2">${t}</p>`));
  }

  function save() {
    try {
      keepBot(old, { name: nameEl.value, ai: d.ai, look: d.look, mat: d.mat, color: d.color, pic: d.pic, mods: [...d.mods] });
      s.close();
    } catch (e) {
      field.classList.add("is-error");
      field.querySelector(".field-hint").textContent = e.message;
      shake(nameEl);
      nameEl.focus();
    }
  }
  function del() { s.close(); dropBot(old); }

  s = openSheet({
    title: old ? "改這個 bot" : "加一個 bot",
    body: html`
      ${Stage(html`
        <button class="bt-face-btn" type="button" aria-label="換角色" ref=${(x) => { face = x; }} @click=${dress}></button>
        <div class="bt-stage-acts"><button class="btn btn-soft" type="button" @click=${dress}>換角色</button><button class="btn btn-soft" type="button" @click=${() => drawFace(randomLook(others))}>${icon("dice")}隨機</button></div>`)}
      <div class="field" ref=${(x) => { field = x; }}><label for="bt-name">名字</label>
        <input id="bt-name" class="input" maxlength="12" value=${d.name} placeholder="例如：設計總監" autocomplete="off" ref=${(x) => { nameEl = x; }} @input=${() => { field.classList.remove("is-error"); field.querySelector(".field-hint").textContent = NAME_HINT; }}>
        <p class="field-hint">${NAME_HINT}</p></div>
      <div class="field"><p class="field-label">它是哪一家的</p><div class="chips" ref=${(x) => { homes = x; }}></div></div>
      <div class="field"><p class="field-label">負責什麼（可以選好幾個，也可以先不選）</p><div class="bt-lanes" ref=${(x) => { duties = x; }}></div><div class="col g1" ref=${(x) => { note = x; }}></div></div>
      ${old && listBots().length > 1 ? html`<button class="btn btn-plain cc-danger" type="button" @click=${del}>${icon("trash")}拿掉這個 bot</button>` : null}`,
    foot: html`<button class="btn btn-soft" type="button" @click=${() => s.close()}>取消</button><button class="btn btn-primary" type="button" @click=${save}>${old ? "存好" : "加進來"}</button>`,
  });
  drawHomes(); drawDuties(); drawFace();
  return s;
}

/** 可以按「復原」的提示 */
export function undoToast(text, undo) {
  toast(text, { icon: "check", action: "復原", onAction: () => { undo(); toast("復原了", { icon: "undo" }); } });
}

/* ------------------------------------------------------------------ 看一家 AI */

export function AiSheet(id) {
  const ai = getAi(id);
  if (!ai) return null;
  const bots = floorOf(desk.get(), { now: clockNow() }).bots.filter((b) => b.ai === id);
  const work = bots.filter((b) => b.zone === "work").length, on = linkOf(id);
  let s;
  s = openSheet({
    title: ai.name,
    body: html`
      ${Stage(html`<b class="fat">${bots.length}</b><p><b class="t-title">個 bot</b><br>${aiCount(work, bots.length)}</p>${AiMark(ai, "ai-mark-xl")}`, "is-count")}
      ${ai.hint ? html`<p class="t-body t-2">${ai.hint}</p>` : null}
      <div class="list"><button class="list-row" type="button" @click=${() => { s.close(); nav.push("link", { ai: id }); }}>${icon("link")}<span class="col grow"><b class="t-title">怎麼接上</b><span class="t-caption t-2">${on.line}</span></span>${StateTag(...on.tag)}${icon("chev-r", "ic-sm chev")}</button></div>
      <div class="bt-seats">${bots.map((b) => Seat(b, () => { s.close(); BotSheet(b.id); }))}${AddSeat(() => { s.close(); BotEditor(null, { ai: id }); })}</div>`,
    foot: html`<button class="btn btn-soft" type="button" @click=${() => { s.close(); AiEditor(id); }}>改名字、顏色</button>
      <button class="btn btn-primary" type="button" @click=${() => { s.close(); nav.push("usage", { ai: id }); }}>看這個月用量</button>`,
  });
  return s;
}

/** 型錄上的一格：臉、名字、會做什麼、出動中的寫現在在幹嘛 */
export function Seat(b, onTap) {
  const st = seatTag(b);
  return html`<button class="bt-seat is-${b.zone}" type="button" data-seat=${b.id} aria-label=${seatSay(b)} @click=${onTap}>
    <span class="bt-seat-i">${BotFace(b, { state: b.zone, size: "" })}${st ? StateTag(...st) : null}</span><b class="bt-seat-name clamp-2">${b.name}</b><span class="bt-seat-do clamp-2">${seatDoes(b)}</span></button>`;
}
export const AddSeat = (onTap) => html`<button class="bt-seat is-add" type="button" @click=${onTap}><span class="bt-seat-i">${icon("plus")}</span><b class="bt-seat-name">加一個 bot</b></button>`;

export function AiEditor(id) {
  const old = id ? getAi(id) : null;
  const d = { color: old?.color || "silver", shape: old?.shape || "hex" };
  let nameEl, field, colors, shapes, face, s;
  const drawFace = () => mount(face, AiMark(d, "ai-mark-xl"));
  const drawColors = () => mount(colors, Dots(d.color, (c) => { d.color = c; drawColors(); drawFace(); }));
  const drawShapes = () => mount(shapes, SHAPES.map((x) => html`<button class="chip ${d.shape === x.id ? "is-on" : ""}" type="button" aria-pressed=${String(d.shape === x.id)} @click=${() => { d.shape = x.id; drawShapes(); drawFace(); }}>${x.name}</button>`));
  function save() {
    try {
      const a = keepAi(old, { name: nameEl.value, color: d.color, shape: d.shape });
      s.close();
      if (!old) BotEditor(null, { ai: a.id });
    } catch (e) { field.classList.add("is-error"); field.querySelector(".field-hint").textContent = e.message; shake(nameEl); }
  }
  async function del() {
    try { dropAi(old); s.close(); } catch (e) { toast(e.message, { icon: "alert" }); }
  }
  s = openSheet({
    title: old ? `改「${old.name}」` : "加一個 AI",
    body: html`
      ${Stage(html`<div ref=${(x) => { face = x; }}></div>`, "is-mark")}
      <div class="field" ref=${(x) => { field = x; }}><label for="ai-name">名字</label><input id="ai-name" class="input" maxlength="12" value=${old?.name || ""} placeholder="例如：Gemini" autocomplete="off" ref=${(x) => { nameEl = x; }} @input=${() => { field.classList.remove("is-error"); drawFace(); }}><p class="field-hint">最多 12 個字</p></div>
      <div class="field"><p class="field-label">標誌的形狀</p><div class="chips" ref=${(x) => { shapes = x; }}></div></div>
      <div class="field"><p class="field-label">顏色（用量圖也用這個顏色）</p><div ref=${(x) => { colors = x; }}></div></div>
      ${old && listAis().length > 1 ? html`<button class="btn btn-plain cc-danger" type="button" @click=${del}>${icon("trash")}拿掉這個 AI</button>` : null}`,
    foot: html`<button class="btn btn-soft" type="button" @click=${() => s.close()}>取消</button><button class="btn btn-primary" type="button" @click=${save}>${old ? "存好" : "下一步：加 bot"}</button>`,
  });
  drawShapes(); drawColors(); drawFace();
  return s;
}

/* ------------------------------------------------------------------ 幫調度員取名字 */

export function ChiefSheet() {
  let nameEl, face, chips, s;
  const d = chiefLook(), others = listBots().map((b) => b.look);
  const drawFace = (v) => { if (v) Object.assign(d, v); mount(face, ChiefFace({ size: "", as: d })); if (v) retrigger(face.firstElementChild, "is-land"); };
  const dress = () => LookSheet({ name: nameEl.value.trim() || chiefName(), value: d, follow: true, avoid: others, onPick: drawFace });
  const drawIdeas = () => mount(chips, CHIEF_IDEAS.map((n) => html`<button class="chip ${nameEl.value.trim() === n ? "is-on" : ""}" type="button" @click=${() => { nameEl.value = n; drawIdeas(); retrigger(face.firstElementChild, "is-land"); }}>${n}</button>`));
  function save(name) { keepChief(name, d); s.close(); }
  s = openSheet({
    title: "你的調度員",
    body: html`
      ${Stage(html`
        <button class="bt-face-btn" type="button" aria-label="換角色" ref=${(x) => { face = x; }} @click=${dress}></button>
        <div class="bt-stage-acts"><button class="btn btn-soft" type="button" @click=${dress}>換角色</button><button class="btn btn-soft" type="button" @click=${() => drawFace(randomLook(others))}>${icon("dice")}隨機</button></div>`)}
      <p class="t-body t-2">${CHIEF_SAY}</p>
      <div class="field"><label for="chief-name">名字</label><input id="chief-name" class="input" maxlength="8" value=${chiefNamed() ? chiefName() : ""} placeholder=${CHIEF_NAME} autocomplete="off" ref=${(x) => { nameEl = x; }} @input=${() => drawIdeas()} @keydown=${(e) => { if (e.key === "Enter" && !e.isComposing) save(nameEl.value); }}><p class="field-hint">最多 8 個字，隨時可以改</p></div>
      <div class="chips" ref=${(x) => { chips = x; }}></div>
      ${chiefNamed() ? html`<button class="btn btn-plain" type="button" @click=${() => save("")}>${icon("undo")}改回「調度員」</button>` : null}`,
    foot: html`<button class="btn btn-soft" type="button" @click=${() => s.close()}>取消</button><button class="btn btn-primary" type="button" @click=${() => save(nameEl.value)}>存好</button>`,
  });
  drawIdeas(); drawFace();
  return s;
}
