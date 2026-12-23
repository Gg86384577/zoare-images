// 商城設定：店名、LINE ID、介紹、營業中／休息、這次開團的結單日（長相在「裝潢」改）；
// 給客人的取貨方式和運費（小賣家自己的數字）；我在哪些平台賣、各收多少手續費；
// 商城守則（客人可以檢舉、封鎖）；重新體驗開店。
// 改了就存（示範版存在這台裝置），不用另外按儲存。
// 排法：第一頁只有一件事——今天開不開店（關店整頁變黑，像鐵門拉下來）；下面照編號一節一節，左邊是項目、右邊是格子；
// 裝潢那一頁貼著自己的店面縮小照。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { isLive } from "../data/session.js";
import { Screen, nav } from "../core/app.js";
import { No } from "../core/print.js";
import { confirmSheet, toast } from "../core/sheet.js";
import { shake } from "../core/motion.js";
import { LIMIT, seller, updateStore, setDeadline, setPickup, resetSeller } from "../data/seller.js";
import { MiniFace, shopNow } from "./face.js";
import { ready, Loading, PlatDot, feeText, NumStep, editPlatform } from "./kit.js";

export default function MallSettings() {
  if (!ready()) return Loading("商城設定");
  const S = () => seller.get();
  if (!S().store.name) {
    return Screen({ title: "商城設定", back: true, className: "sl", body: html`<div class="section"><div class="empty">${icon("store")}<p class="t-title">還沒開店</p><p class="t-caption">先幫商城取個名字，才有東西可以設定。</p>
      <button class="btn btn-soft" type="button" @click=${() => nav.tab("mall")}>去開店</button></div></div>` });
  }
  const store = S().store;
  let nameField, nameHint, openPage, openWord, openText, countEl, platHost;
  const saved = (what) => toast(`${what}存好了`, { icon: "check", ms: 1600 });

  /* ---------- 商城的基本資料 ---------- */
  const saveName = (input) => {
    const v = input.value.trim().slice(0, LIMIT.name);
    if (!v) {                                   // 店名不能空：放回原本的，並說清楚
      nameField.classList.add("is-error");
      nameHint.textContent = "店名不能空白，已經幫你放回原本的名字。";
      input.value = S().store.name;
      shake(nameField);
      return;
    }
    if (v === S().store.name) return;
    updateStore({ name: v });
    saved("店名");
  };
  const saveText = (key, label, input) => {
    const v = input.value.trim().slice(0, LIMIT[key]);
    if (v === (S().store[key] || "")) return;
    updateStore({ [key]: v });
    saved(label);
  };
  const paintOpen = () => {
    const on = S().store.open;
    openPage.classList.toggle("pg-sky", on); openPage.classList.toggle("pg-ink", !on);
    openWord.textContent = on ? "營業中" : "休息中";
    openText.textContent = on ? "客人可以看到商品、可以喊單。" : "客人看到的是「休息中」，不能喊單。";
  };
  const open = html`<section class="section grain ms-open" ref=${(x) => { openPage = x; }}>
    <h2 class="ms-word" aria-live="polite" ref=${(x) => { openWord = x; }}></h2>
    <div class="row between g4"><span class="t-name grow" ref=${(x) => { openText = x; }}></span>
      <label class="switch ms-switch"><input type="checkbox" checked=${!!store.open} aria-label="營業中" @change=${(e) => { updateStore({ open: e.currentTarget.checked }); paintOpen(); toast(e.currentTarget.checked ? "開店了，客人可以喊單" : "先休息，客人不能喊單", { icon: e.currentTarget.checked ? "play" : "pause" }); }}><i></i></label></div>
  </section>`;
  paintOpen();

  const basics = html`<div class="ms-form">
    <div class="field" ref=${(x) => { nameField = x; }}>
      <label for="ms-name">店名</label>
      <input id="ms-name" class="input" maxlength=${LIMIT.name} autocomplete="off" enterkeyhint="done" value=${store.name}
        @input=${() => { nameField.classList.remove("is-error"); nameHint.textContent = `最多 ${LIMIT.name} 個字。`; }}
        @change=${(e) => saveName(e.currentTarget)}>
      <p class="field-hint" ref=${(x) => { nameHint = x; }}>最多 ${LIMIT.name} 個字。</p>
    </div>
    <div class="field">
      <label for="ms-line">LINE ID</label>
      <input id="ms-line" class="input" maxlength=${LIMIT.lineId} autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="例：@mei123" value=${store.lineId || ""}
        @change=${(e) => saveText("lineId", "LINE ID", e.currentTarget)}>
      <p class="field-hint">客人私訊、喊單用，會自動放進開團公告。</p>
    </div>
    <div class="field">
      <label for="ms-intro">商城介紹</label>
      <textarea id="ms-intro" class="textarea" rows="2" maxlength=${LIMIT.intro} placeholder="例：日本、韓國小物團購，每週開團。" ref=${(x) => { x.value = store.intro || ""; }}
        @input=${(e) => { countEl.textContent = `${e.currentTarget.value.length}／${LIMIT.intro}`; }}
        @change=${(e) => saveText("intro", "商城介紹", e.currentTarget)}></textarea>
      <p class="field-hint row between g3"><span>一句話就好，客人進店第一眼看到。</span><span class="num" ref=${(x) => { countEl = x; }}>${(store.intro || "").length}／${LIMIT.intro}</span></p>
    </div>
  </div>`;

  /* ---------- 裝潢：貼著自己店面的縮小照 ---------- */
  const deco = html`<button class="ms-deco pg-lemon grain" type="button" @click=${() => nav.push("decorate")}>
    <span class="col g3"><span class="t-h1">裝潢<br>我的商城</span><span class="t-name">換風格、顏色、招牌、封面、商品排法</span><span class="ms-go">${icon("arrow-r")}</span></span>
    <span class="ms-photo" aria-hidden="true">${MiniFace(shopNow({ samples: true }), 0.46, { peek: true })}</span>
  </button>`;

  /* ---------- 這次開團 ---------- */
  const round = html`<div class="ms-form">
    <div class="field">
      <label for="ms-dead">結單時間</label>
      <input id="ms-dead" class="input" maxlength=${LIMIT.deadline} autocomplete="off" enterkeyhint="done" placeholder="例：週日 23:59" value=${S().deadlineText || ""}
        @change=${(e) => { const v = e.currentTarget.value.trim(); if (v === (S().deadlineText || "")) return; setDeadline(v); saved("結單時間"); }}>
      <p class="field-hint">會寫進開團公告和每一款的文案。結單後整理喊單，手上不夠的再向 ZOARÉ 叫。</p>
    </div>
  </div>`;

  /* ---------- 取貨方式（小賣家自己給客人的，運費是自己的數字） ---------- */
  const PickRow = (p) => {
    let row;
    row = html`<li class="ms-pick ${p.on ? "" : "is-off"}">
      <label class="switch"><input type="checkbox" checked=${!!p.on} aria-label=${`提供${p.name}`} @change=${(e) => { setPickup(p.id, { on: e.currentTarget.checked }); row.classList.toggle("is-off", !e.currentTarget.checked); }}><i></i></label>
      <span class="col grow"><b class="t-name">${p.name}</b><span class="t-caption t-2">${p.id === "meet" ? "通常不收運費" : "跟客人收的運費"}</span></span>
      ${NumStep({ value: p.fee, step: 5, max: 300, money: true, label: `${p.name}的運費`, onChange: (v) => setPickup(p.id, { fee: v }) })}
    </li>`;
    return row;
  };
  const pickups = html`<ul class="ms-rows">${S().pickups.map(PickRow)}</ul>`;

  /* ---------- 我在哪些平台賣 ---------- */
  const feeLine = (p) => (p.feePct || p.feeFix ? `手續費 ${feeText(p)}` : "免手續費");
  const PlatRow = (p) => html`<button class="ms-plat ${p.on ? "" : "is-off"}" type="button" aria-label=${`${p.name}：${p.on ? `有在賣，${feeLine(p)}` : "沒在賣"}。點了可以改`} @click=${() => editPlatform(p.id, paintPlats)}>
    ${PlatDot(p, "is-lg")}
    <b class="t-name grow">${p.name}</b>
    ${!p.on ? html`<span class="t-caption">沒在賣</span>` : p.feePct && !p.feeFix ? html`<span class="t-caption">手續費</span><b class="fat">${p.feePct}%</b>` : html`<b class="t-caption num">${feeLine(p)}</b>`}${icon("chev-r", "chev")}
  </button>`;
  function paintPlats() { mount(platHost, S().platforms.map(PlatRow)); }
  const plats = html`<div class="ms-rows" ref=${(x) => { platHost = x; }}></div>`;
  paintPlats();

  /* ---------- 商城守則：客人可以檢舉、封鎖 ---------- */
  const rules = html`<ol class="ms-rules">${[
    "可以上架兩種：向 ZOARÉ 叫過、付款確認的貨，和你自己的商品。",
    "自己的商品由你負責，照片和介紹要是真的，不能賣仿冒品。",
    "店名、介紹不能寫不實的內容；從國外寄來的，不能寫成台灣現貨。",
    "客人可以檢舉或封鎖商城，ZOARÉ 會看過並處理。",
    "確認違規的商品會下架，嚴重的會停用商城。",
  ].map((t, i) => html`<li>${No(i + 1)}<span>${t}</span></li>`)}</ol>
    <button class="btn btn-ghost btn-block" type="button" @click=${() => nav.push("storefront")}>${icon("eye")}看客人看到的樣子</button>`;

  /* ---------- 重新體驗開店 ---------- */
  async function restart() {
    const n = S().listings.length, own = S().own.length;
    const ok = await confirmSheet({
      title: isLive() ? "清掉商城，重新開店？" : "重新體驗開店？",
      text: `會清掉這台裝置上的商城資料：店名、裝潢、${n ? `上架的 ${n} 款商品、` : ""}${own ? `你自己的 ${own} 款商品和照片、` : ""}自己改過的公式和喊單紀錄。向 ZOARÉ 叫貨的訂單不會動。清掉之後不能復原。`,
      yes: "清掉重來", no: "先留著",
    });
    if (!ok) return;
    resetSeller();
    toast("清掉了，重新幫商城取個名字吧", { icon: "refresh" });
    nav.tab("mall");
  }

  /** 一節：大大的編號、明體標題，下面一條粗線 */
  const Part = (n, title, sub, content, pg = "paper") => html`<section class="section pg-${pg} ${pg === "paper" ? "" : "grain"} ms-part">
    <div class="ms-head"><b class="fat" aria-hidden="true">${n}</b><h2 class="t-heading">${title}</h2>${sub ? html`<span class="t-caption">${sub}</span>` : null}</div>${content}</section>`;
  const body = html`
    ${open}
    ${Part(1, "商城資料", "客人看得到", basics)}
    ${deco}
    ${Part(2, "這次開團", "", round)}
    ${Part(3, "取貨方式", "運費是你跟客人收的", pickups)}
    ${Part(4, "我在哪裡賣", "點了改手續費", html`${plats}<p class="t-caption t-2">手續費是你自己的數字，照平台實際的費率填；套公式時會自動把它補進售價。</p>`)}
    ${Part(5, "商城守則", "", rules, "pink")}
    <section class="section pg-paper ms-last">
      <button class="btn btn-plain ms-reset" type="button" @click=${restart}>${icon("refresh")}${isLive() ? "清掉商城，重新開店" : "重新體驗開店"}</button>
      <p class="t-caption t-2">${isLive() ? "商城的資料存在這支手機裡。換手機、刪掉 app 之後要重新設定。" : "示範版：商城資料只存在這台裝置。"}</p>
    </section>`;

  return Screen({
    title: "商城設定", sub: "改了就存，不用按儲存", pg: "pink", back: true, className: "sl sl-set", body,
    right: html`<button class="icon-btn" type="button" aria-label="預覽我的商城" @click=${() => nav.push("storefront")}>${icon("eye")}</button>`,
  });
}
