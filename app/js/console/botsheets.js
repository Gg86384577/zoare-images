// 調度台 — bot 的面板：看一個 bot、改它（名字、角色、哪一家 AI、負責什麼）、看一家 AI、幫調度員取名字換角色
// bot 區、任務頁、樹狀圖都會打開這幾個面板；名單存在 data/crew.js。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nav } from "../core/app.js";
import { openSheet, confirmSheet, toast } from "../core/sheet.js";
import { shake, retrigger } from "../core/motion.js";
import { desk, clockNow, toggleModule } from "../data/console.js";
import { MODULES, LANES, getModule } from "../data/dispatch.js";
import { BOT_COLORS } from "../data/palette.js";
import { crew, SHAPES, CHIEF_IDEAS, CHIEF_NAME, chiefName, chiefNamed, nameChief, listAis, listBots, getAi, getBot, botOf, dutyText, saveBot, removeBot, restoreCrew, heirIf, saveAi, removeAi, nextLook, chiefLook, dressChief } from "../data/crew.js";
import { floorOf, ZONES } from "../data/floor.js";
import { BotFace, ChiefFace, AiMark } from "./botface.js";
import { LookSheet, randomLook } from "./lookpick.js";
import { AiTag } from "./team.js";
import { ModuleMono } from "./view.js";

const now = (id) => floorOf(desk.get(), { now: clockNow() }).bots.find((b) => b.id === id);

/* ------------------------------------------------------------------ 看一個 bot */

export function BotSheet(id) {
  const bot = getBot(id);
  if (!bot) return null;
  let host, s;

  function Body() {
    const b = now(id), me = getBot(id);
    const say = b.zone === "idle" ? "待命中，隨時可以出動" : b.zone === "off" ? "關著，先不接事" : b.zone === "spare" ? "還沒分工作給它。按「改它」選它要負責什麼" : b.job.title;
    return html`
      <div class="bt-me">
        <button class="bt-face-btn" type="button" aria-label="換角色" @click=${() => DressBot(id)}>${BotFace(me, { state: b.zone, size: "lg" })}</button>
        <div class="col grow g2">
          <p class="t-heading">${me.name}</p>
          <p>${AiTag(getAi(me.ai))}</p>
          <p class="t-caption t-2">負責${me.mods.length ? "：" : ""}${dutyText(me)}</p>
        </div>
      </div>
      ${b.job ? html`<button class="bt-me-job card-flat is-${b.zone}" type="button" @click=${() => { s.close(); nav.push(b.zone === "wait" || b.zone === "stuck" ? "inbox" : "task", { id: b.job.taskId }); }}>
          <span class="col grow g1"><span class="t-caption t-strong bt-me-zone">${ZONES[b.zone].label}：${b.job.text}</span><span class="t-name clamp-2">${say}</span><span class="t-caption t-2 num">${b.job.note}</span></span>${icon("chev-r", "ic-sm chev")}</button>`
        : html`<p class="notice">${icon(b.zone === "off" ? "pause" : "check")}<span>${say}</span></p>`}
      ${b.held ? html`<p class="notice notice-need">${icon("alert")}<span>有 ${b.held} 站在等它，打開那個功能才會接著做。</span></p>` : null}
      ${me.mods.length ? html`<div class="col g3"><p class="field-label">它負責的功能</p><div class="card-flat list">${me.mods.map((m) => {
        const mod = getModule(m), on = desk.get().modulesOn[m] !== false;
        return html`<div class="list-row bt-fn">
          <button class="bt-fn-main" type="button" @click=${() => { s.close(); nav.push("module", { id: m }); }}>${ModuleMono(m, "mono-sm", { deco: true })}<span class="col grow"><span class="t-name t-strong">${mod.name}</span><span class="t-caption t-2 clamp-1">${mod.desc}</span></span></button>
          <label class="switch"><input type="checkbox" checked=${on} aria-label=${`${mod.name}開著`} @change=${(e) => {
            toggleModule(m);
            toast(e.currentTarget.checked ? `「${mod.name}」打開了` : `「${mod.name}」關掉了，先不派事給它`, { icon: e.currentTarget.checked ? "play" : "pause" });
          }}><i></i></label>
        </div>`;
      })}</div></div>` : null}`;
  }
  s = openSheet({
    title: "bot",
    body: html`<div class="col g5" ref=${(x) => { host = x; }}>${Body()}</div>`,
    foot: html`<button class="btn btn-soft" type="button" @click=${() => { s.close(); BotEditor(id); }}>${icon("edit")}改它</button>`,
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
  return b && LookSheet({ name: b.name, value: b, avoid: wornBy(id), onPick: (v) => { saveBot({ id, ...v }); toast(`「${b.name}」換好了`, { icon: "check" }); } });
}

/* ------------------------------------------------------------------ 改一個 bot（或加一個新的） */

/** 選 AI 顏色的那排圓點 */
function Dots(value, onPick) {
  return html`<div class="bt-dots" role="group" aria-label="顏色">${BOT_COLORS.map((c) => html`<button class="bt-dot ${c.id === value ? "is-on" : ""}" type="button" aria-label=${c.name} aria-pressed=${String(c.id === value)} @click=${() => onPick(c.id)}><i style=${`background:linear-gradient(160deg, ${c.a}, ${c.b})`}></i></button>`)}</div>`;
}

export function BotEditor(id, { ai } = {}) {
  const old = id ? getBot(id) : null;
  const d = { name: old?.name || "", ai: old?.ai || ai || listAis()[0].id, mods: new Set(old?.mods || []),
    look: old?.look || nextLook(), mat: old?.mat || "matte", color: old?.color || BOT_COLORS[(listBots().length * 5) % BOT_COLORS.length].id, pic: old?.pic || "" };
  let face, homes, duties, note, nameEl, field, s;

  const drawFace = (v) => { if (v) Object.assign(d, v); mount(face, BotFace({ ...d, id: old?.id || "new" }, { size: "xl" })); if (v) retrigger(face.firstElementChild, "is-land"); };
  const others = wornBy(old?.id);
  const dress = () => LookSheet({ name: nameEl.value.trim() || "新的 bot", value: d, avoid: others, onPick: drawFace });
  const drawHomes = () => mount(homes, listAis().map((a) => html`<button class="chip ${d.ai === a.id ? "is-on" : ""}" type="button" aria-pressed=${String(d.ai === a.id)} @click=${() => { d.ai = a.id; drawHomes(); }}>${AiMark(a)}${a.name}</button>`));
  function drawDuties() {
    mount(duties, Object.entries(LANES).map(([lane, name]) => html`<div class="col g2"><p class="t-caption t-2">${name}</p><div class="chips">${MODULES.filter((m) => m.lane === lane).map((m) => html`
      <button class="chip ${d.mods.has(m.id) ? "is-on" : ""}" type="button" aria-pressed=${String(d.mods.has(m.id))} @click=${() => { d.mods.has(m.id) ? d.mods.delete(m.id) : d.mods.add(m.id); drawDuties(); }}>${m.name}</button>`)}</div></div>`));
    // 誰的工作會換人，先說清楚
    const take = [...d.mods].filter((m) => botOf(m)?.id !== old?.id);
    const drop = (old?.mods || []).filter((m) => !d.mods.has(m));
    const lines = [
      ...take.map((m) => `「${getModule(m).name}」現在是「${botOf(m).name}」在做，存好之後換它做。`),
      ...(drop.length ? [`${drop.map((m) => `「${getModule(m).name}」`).join("")}會交給「${heirIf(old.id)?.name || "別的 bot"}」。`] : []),
    ];
    mount(note, lines.map((t) => html`<p class="t-caption t-2">${t}</p>`));
  }

  function save() {
    try {
      const b = saveBot({ id: old?.id, name: nameEl.value, ai: d.ai, look: d.look, mat: d.mat, color: d.color, pic: d.pic, mods: [...d.mods] });
      s.close();
      toast(old ? `「${b.name}」改好了` : `「${b.name}」加進來了`, { icon: "check" });
    } catch (e) {
      field.classList.add("is-error");
      field.querySelector(".field-hint").textContent = e.message;
      shake(nameEl);
      nameEl.focus();
    }
  }
  async function del() {
    const to = heirIf(old.id);
    const ok = await confirmSheet({ title: `拿掉「${old.name}」？`, text: old.mods.length ? `它負責的${old.mods.map((m) => `「${getModule(m).name}」`).join("")}會交給「${to?.name}」。做到一半的事不會不見。` : "它沒有負責什麼，拿掉不影響任何事。", yes: "拿掉", no: "先留著" });
    if (!ok) return;
    const before = removeBot(old.id);
    s.close();
    undoToast(`「${old.name}」拿掉了`, () => restoreCrew(before));
  }

  s = openSheet({
    title: old ? "改這個 bot" : "加一個 bot",
    body: html`
      <div class="bt-stage">
        <button class="bt-face-btn" type="button" aria-label="換角色" ref=${(x) => { face = x; }} @click=${dress}></button>
        <div class="row g3"><button class="btn btn-soft" type="button" @click=${dress}>換角色</button><button class="btn btn-ghost" type="button" @click=${() => drawFace(randomLook(others))}>${icon("dice")}隨機</button></div>
      </div>
      <div class="field" ref=${(x) => { field = x; }}><label for="bt-name">名字</label>
        <input id="bt-name" class="input" maxlength="8" value=${d.name} placeholder="例如：設計總監" autocomplete="off" ref=${(x) => { nameEl = x; }} @input=${() => { field.classList.remove("is-error"); field.querySelector(".field-hint").textContent = "最多 8 個字"; }}>
        <p class="field-hint">最多 8 個字</p></div>
      <div class="field"><p class="field-label">它是哪一家的</p><div class="chips" ref=${(x) => { homes = x; }}></div></div>
      <div class="field"><p class="field-label">負責什麼（可以選好幾個，也可以先不選）</p><div class="col g4" ref=${(x) => { duties = x; }}></div><div class="col g1" ref=${(x) => { note = x; }}></div></div>
      ${old && listBots().length > 1 ? html`<button class="btn btn-plain cc-danger" type="button" @click=${del}>${icon("trash")}拿掉這個 bot</button>` : null}`,
    foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>取消</button><button class="btn btn-primary" type="button" @click=${save}>${old ? "存好" : "加進來"}</button>`,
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
  const work = bots.filter((b) => b.zone === "work").length;
  let s;
  s = openSheet({
    title: ai.name,
    body: html`
      <p class="t-body">${bots.length ? html`<b class="num">${bots.length}</b> 個 bot，現在 <b class="num t-action">${work}</b> 個正在做。` : "還沒有 bot。"}${ai.hint ? html`<br><span class="t-caption t-2">${ai.hint}</span>` : null}</p>
      <div class="bt-seats">${bots.map((b) => Seat(b, () => { s.close(); BotSheet(b.id); }))}${AddSeat(() => { s.close(); BotEditor(null, { ai: id }); })}</div>`,
    foot: html`<button class="btn btn-ghost" type="button" @click=${() => { s.close(); AiEditor(id); }}>${icon("edit")}改名字、顏色</button>
      <button class="btn btn-soft" type="button" @click=${() => { s.close(); nav.push("usage", { ai: id }); }}>看這個月用量</button>`,
  });
  return s;
}

/** 名單上的一個座位：臉、名字、現在在幹嘛（出動中的才寫） */
export function Seat(b, onTap) {
  const out = ["work", "wait", "stuck", "next"].includes(b.zone);
  return html`<button class="bt-seat is-${b.zone}" type="button" data-seat=${b.id} aria-label=${`${b.name}，${ZONES[b.zone].label}。負責${b.duty}`} @click=${onTap}>
    ${BotFace(b, { state: b.zone })}<span class="bt-seat-name clamp-2">${b.name}</span><span class="bt-seat-st">${out || b.zone !== "idle" ? ZONES[b.zone].label : ""}</span></button>`;
}
export const AddSeat = (onTap) => html`<button class="bt-seat is-add" type="button" @click=${onTap}><span class="bt-add-ico">${icon("plus")}</span><span class="bt-seat-name">加一個 bot</span><span class="bt-seat-st"></span></button>`;

export function AiEditor(id) {
  const old = id ? getAi(id) : null;
  const d = { color: old?.color || "silver", shape: old?.shape || "hex" };
  let nameEl, field, colors, shapes, face, s;
  const drawFace = () => mount(face, AiMark(d, "ai-mark-xl"));
  const drawColors = () => mount(colors, Dots(d.color, (c) => { d.color = c; drawColors(); drawFace(); }));
  const drawShapes = () => mount(shapes, SHAPES.map((x) => html`<button class="chip ${d.shape === x.id ? "is-on" : ""}" type="button" aria-pressed=${String(d.shape === x.id)} @click=${() => { d.shape = x.id; drawShapes(); drawFace(); }}>${x.name}</button>`));
  function save() {
    try {
      const a = saveAi({ id: old?.id, name: nameEl.value, color: d.color, shape: d.shape });
      s.close();
      if (old) toast(`「${a.name}」改好了`, { icon: "check" }); else BotEditor(null, { ai: a.id });
    } catch (e) { field.classList.add("is-error"); field.querySelector(".field-hint").textContent = e.message; shake(nameEl); }
  }
  async function del() {
    try { removeAi(old.id); s.close(); toast(`「${old.name}」拿掉了`, { icon: "trash" }); } catch (e) { toast(e.message, { icon: "alert" }); }
  }
  s = openSheet({
    title: old ? `改「${old.name}」` : "加一個 AI",
    body: html`
      <div class="bt-stage" ref=${(x) => { face = x; }}></div>
      <div class="field" ref=${(x) => { field = x; }}><label for="ai-name">名字</label><input id="ai-name" class="input" maxlength="12" value=${old?.name || ""} placeholder="例如：Gemini" autocomplete="off" ref=${(x) => { nameEl = x; }} @input=${() => { field.classList.remove("is-error"); drawFace(); }}><p class="field-hint">最多 12 個字</p></div>
      <div class="field"><p class="field-label">標誌的形狀</p><div class="chips" ref=${(x) => { shapes = x; }}></div></div>
      <div class="field"><p class="field-label">顏色（用量圖也用這個顏色）</p><div ref=${(x) => { colors = x; }}></div></div>
      ${old && listAis().length > 1 ? html`<button class="btn btn-plain cc-danger" type="button" @click=${del}>${icon("trash")}拿掉這個 AI</button>` : null}`,
    foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>取消</button><button class="btn btn-primary" type="button" @click=${save}>${old ? "存好" : "下一步：加 bot"}</button>`,
  });
  drawShapes(); drawColors(); drawFace();
  return s;
}

/* ------------------------------------------------------------------ 幫調度員取名字 */

export function ChiefSheet() {
  let nameEl, face, chips, s;
  const d = chiefLook(), others = listBots().map((b) => b.look);
  const drawFace = (v) => { if (v) Object.assign(d, v); mount(face, ChiefFace({ size: "xl", as: d })); if (v) retrigger(face.firstElementChild, "is-land"); };
  const dress = () => LookSheet({ name: nameEl.value.trim() || chiefName(), value: d, follow: true, avoid: others, onPick: drawFace });
  const drawIdeas = () => mount(chips, CHIEF_IDEAS.map((n) => html`<button class="chip ${nameEl.value.trim() === n ? "is-on" : ""}" type="button" @click=${() => { nameEl.value = n; drawIdeas(); retrigger(face.firstElementChild, "is-land"); }}>${n}</button>`));
  function save(name) {
    const was = chiefName(), n = nameChief(name);
    dressChief(d);
    s.close();
    toast(n === was ? "換好了" : chiefNamed() ? `好，以後就叫「${n}」` : "改回「調度員」了", { icon: "check" });
  }
  s = openSheet({
    title: "你的調度員",
    body: html`
      <div class="bt-stage">
        <button class="bt-face-btn" type="button" aria-label="換角色" ref=${(x) => { face = x; }} @click=${dress}></button>
        <div class="row g3"><button class="btn btn-soft" type="button" @click=${dress}>換角色</button><button class="btn btn-ghost" type="button" @click=${() => drawFace(randomLook(others))}>${icon("dice")}隨機</button></div>
      </div>
      <p class="t-body t-2 t-center">你交代的每件事都先給它，它再派 bot 去做。</p>
      <div class="field"><label for="chief-name">名字</label><input id="chief-name" class="input" maxlength="8" value=${chiefNamed() ? chiefName() : ""} placeholder=${CHIEF_NAME} autocomplete="off" ref=${(x) => { nameEl = x; }} @input=${() => drawIdeas()} @keydown=${(e) => { if (e.key === "Enter" && !e.isComposing) save(nameEl.value); }}><p class="field-hint">最多 8 個字，隨時可以改</p></div>
      <div class="chips" ref=${(x) => { chips = x; }}></div>
      ${chiefNamed() ? html`<button class="btn btn-plain" type="button" @click=${() => save("")}>${icon("undo")}改回「調度員」</button>` : null}`,
    foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>取消</button><button class="btn btn-primary" type="button" @click=${() => save(nameEl.value)}>存好</button>`,
  });
  drawIdeas(); drawFace();
  return s;
}
