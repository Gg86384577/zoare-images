// 商城設定：店名、LINE ID、介紹、營業中／休息、這次開團的結單日（長相在「裝潢」改）；
// 給客人的取貨方式和運費（小賣家自己的數字）；我在哪些平台賣、各收多少手續費；
// 商城守則（客人可以檢舉、封鎖）；搬到別支手機；重新體驗開店。
// 改了就存（示範版存在這台裝置），不用另外按儲存。
// 排法：最上面那一塊只有一件事——今天開不開店；下面一節一節往下填；裝潢那一格放自己店面的縮小照。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { isLive } from "../data/session.js";
import { Screen, nav } from "../core/app.js";
import { No } from "../core/print.js";
import { confirmSheet, toast } from "../core/sheet.js";
import { shake } from "../core/motion.js";
import { SectionHead } from "../shop/parts.js";
import { LIMIT, seller, updateStore, setDeadline, setPickup, resetSeller, linkedRows } from "../data/seller.js";
import { mallsync, keepLinked } from "../data/mallsync.js";
import { MiniFace, shopNow } from "./face.js";
import { ready, Loading, PlatDot, feeText, NumStep, editPlatform, tellNow } from "./kit.js";

/* ---------- 這一頁寫的字：網頁和手機 app 共用 ---------- */
export const openSay = (on) => ({ word: on ? "營業中" : "休息中", text: on ? "客人可以看到商品、可以喊單。" : "客人看到的是「休息中」，不能喊單。", done: on ? "開店了，客人可以喊單" : "先休息，客人不能喊單" });
export const feeLine = (p) => (p.feePct || p.feeFix ? `手續費 ${feeText(p)}` : "免手續費");
export const RULES = [
  "可以上架兩種：向 ZOARÉ 叫過、付款確認的貨，和你自己的商品。",
  "自己的商品由你負責，照片和介紹要是真的，不能賣仿冒品。",
  "店名、介紹不能寫不實的內容；從國外寄來的，不能寫成台灣現貨。",
  "客人可以檢舉或封鎖商城，ZOARÉ 會看過並處理。",
  "確認違規的商品會下架，嚴重的會停用商城。",
];
/** 清掉重來之前問的那一段：會清掉什麼、什麼會留著 */
export function restartSay(live) {
  const { listings, own } = seller.get(), links = live ? linkedRows().length : 0;
  return { title: live ? "清掉商城，重新開店？" : "重新體驗開店？",
    text: `會清掉這台裝置上的商城資料：店名、裝潢、${listings.length ? `上架的 ${listings.length} 款商品、` : ""}${own.length ? `你自己的 ${own.length} 款商品和照片、` : ""}自己改過的公式和喊單紀錄。${links ? `客人從連結下的 ${links} 張單會留在喊單頁，你才聯絡得到他。` : ""}向 ZOARÉ 叫貨的訂單不會動。清掉之後不能復原。` };
}
/**
 * 清掉重來。正式版的順序：先收一次單（連不上的話什麼都還沒動）→ 把網路上那一份關掉（不然客人還能一直下單）→ 再收最後的單 → 才清。
 * 卡在哪一步就丟出那一句話（known），商城還在
 */
export async function restartMall() {
  if (isLive()) {
    const stop = (text) => { throw Object.assign(new Error(text), { known: true }); };
    let live, shut = false;
    try { live = await import("../live/mall.js"); await live.sync({ full: true }); } catch { stop("現在連不上，先沒有清，商城跟原本一樣。等一下再試一次。"); }
    try { shut = await live.closeNow(); } catch { stop("你的商城連結還關不掉，先沒有清，商城跟原本一樣。等一下再試一次。"); }
    try { await live.sync({ full: true }); } catch { stop(`${shut ? "商城先關了，可是" : ""}最後的單還沒收完，所以還沒清。等一下再按一次「清掉商城」。`); }
    keepLinked();
  } else mallsync.reset();
  resetSeller();
}

export default function MallSettings() {
  if (!ready()) return Loading("商城設定");
  const S = () => seller.get();
  if (!S().store.name) {
    return Screen({ title: "商城設定", back: true, className: "sl", body: html`<div class="section"><div class="empty">${icon("store")}<p class="t-title">還沒開店</p><p class="t-caption">先幫商城取個名字，才有東西可以設定。</p>
      <button class="btn btn-soft" type="button" @click=${() => nav.tab("mall")}>去開店</button></div></div>` });
  }
  const store = S().store;
  let nameField, nameHint, openBox, openWord, openText, countEl, platHost;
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
    const say = openSay(S().store.open);
    openWord.textContent = say.word;
    openText.textContent = say.text;
  };
  const open = html`<div class="ms-open">
    <span class="col grow g1"><b class="t-h1" aria-live="polite" ref=${(x) => { openWord = x; }}></b><span class="t-caption t-2" ref=${(x) => { openText = x; }}></span></span>
    <label class="switch"><input type="checkbox" checked=${!!store.open} aria-label="營業中" ref=${(x) => { openBox = x; }} @change=${(e) => { updateStore({ open: e.currentTarget.checked }); paintOpen(); tellNow(e.currentTarget.checked); toast(openSay(e.currentTarget.checked).done, { icon: e.currentTarget.checked ? "play" : "pause" }); }}><i></i></label>
  </div>`;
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
  const deco = html`<section class="section ms-deco"><button class="panel pg-lemon" type="button" @click=${() => nav.push("decorate")}>
    <span class="panel-b"><span class="t-h1">裝潢我的商城</span><span class="t-caption">風格、顏色、招牌、封面、商品怎麼排</span><span class="panel-go">去裝潢${icon("chev-r", "ic-xs")}</span></span>
    <span class="sl-proof" aria-hidden="true">${MiniFace(shopNow({ samples: true }), 0.3, { peek: true })}</span>
  </button></section>`;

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
  const PlatRow = (p) => html`<button class="ms-plat ${p.on ? "" : "is-off"}" type="button" aria-label=${`${p.name}：${p.on ? `有在賣，${feeLine(p)}` : "沒在賣"}。點了可以改`} @click=${() => editPlatform(p.id, paintPlats)}>
    ${PlatDot(p, "is-lg")}
    <b class="t-name grow">${p.name}</b>
    ${!p.on ? html`<span class="t-caption t-2">沒在賣</span>` : p.feePct && !p.feeFix ? html`<span class="t-caption t-2">手續費</span><b class="t-name num">${p.feePct}%</b>` : html`<span class="t-caption t-2 num">${feeLine(p)}</span>`}${icon("chev-r", "chev")}
  </button>`;
  function paintPlats() { mount(platHost, S().platforms.map(PlatRow)); }
  const plats = html`<div class="ms-rows" ref=${(x) => { platHost = x; }}></div>`;
  paintPlats();

  /* ---------- 商城守則：客人可以檢舉、封鎖 ---------- */
  const rules = html`<ol class="ms-rules">${RULES.map((t, i) => html`<li>${No(i + 1)}<span>${t}</span></li>`)}</ol>
    <button class="btn btn-soft btn-block" type="button" @click=${() => nav.push("storefront")}>${icon("eye")}看客人看到的樣子</button>`;

  /* ---------- 搬到別支手機：打包放在雲端等，新手機打開「我的商城」按「搬過來」（live/bag.js） ---------- */
  let moveBtn, moveNote;
  async function moveOut() {
    if (!isLive()) { toast("這是預覽，正式上線後才能搬", { icon: "info" }); return; }
    moveBtn.disabled = true; mount(moveBtn, "正在打包…");
    try {
      const { mallBag } = await import("../live/shop.js");
      await mallBag.pack(true);
      moveNote.textContent = "打包好了，放三天。用新手機登入，打開「我的商城」，按「搬過來」。";
      toast("打包好了，去新手機打開「我的商城」", { icon: "check", ms: 4200 });
    } catch (e) { toast(e.known ? e.message : "現在連不上，等一下再試一次。", { icon: "alert", ms: 4200 }); }
    moveBtn.disabled = false; mount(moveBtn, MOVE());
  }
  const MOVE = () => html`${icon("phone")}搬到別支手機`;
  const moving = html`<div class="col g3"><button class="btn btn-soft btn-block" type="button" ref=${(x) => { moveBtn = x; }} @click=${moveOut}>${MOVE()}</button>
    <p class="t-caption t-2" role="status" ref=${(x) => { moveNote = x; }}>商城、購物車、收藏一起打包，放在雲端三天，搬好就刪掉。</p></div>`;

  /* ---------- 重新體驗開店 ---------- */
  let resetBtn;
  /** 清掉重來要跟伺服器講三次話，網路慢的時候會等一下：按鈕上說正在做什麼，也不會按兩次 */
  const working = (on) => { resetBtn.disabled = on; mount(resetBtn, on ? "正在收最後的單、關掉連結…" : RESET()); };
  const RESET = () => html`${icon("refresh")}${isLive() ? "清掉商城，重新開店" : "重新體驗開店"}`;
  async function restart() {
    if (!(await confirmSheet({ ...restartSay(isLive()), yes: "清掉重來", no: "先留著" }))) return;
    if (isLive()) working(true);
    try { await restartMall(); } catch (e) {
      working(false); openBox.checked = !!S().store.open; paintOpen();   // 商城可能已經先關了：上面那顆開關跟著變
      toast(e.known ? e.message : "沒有清成功，等一下再試一次。", { icon: "alert", ms: 5200 });
      return;
    }
    toast("清掉了，重新幫商城取個名字吧", { icon: "refresh" });
    nav.tab("mall");
  }

  const Part = (title, sub, content) => html`<section class="section part">${SectionHead(title, { sub })}${content}</section>`;
  const body = html`
    ${Part("商城資料", "客人看得到", basics)}
    ${deco}
    ${Part("這次開團", "", round)}
    ${Part("取貨方式", "運費是你跟客人收的", pickups)}
    ${Part("我在哪裡賣", "點進去可以改手續費", html`${plats}<p class="t-caption t-2">手續費是你自己的數字，照平台實際的費率填；套公式時會自動把它補進售價。</p>`)}
    ${Part("商城守則", "", rules)}
    ${Part("換手機", "", moving)}
    <section class="section part ms-last">
      <button class="btn btn-plain ms-reset" type="button" ref=${(x) => { resetBtn = x; }} @click=${restart}>${RESET()}</button>
      <p class="t-caption t-2">${isLive() ? "商城的資料存在這支手機裡。換手機、刪掉 app 之前，先按上面的「搬到別支手機」。" : "示範版：商城資料只存在這台裝置。"}</p>
    </section>`;

  return Screen({
    title: "商城設定", sub: "改了就存，不用按儲存", mast: open, pg: "pink", back: true, className: "sl sl-set", body,
    right: html`<button class="icon-btn" type="button" aria-label="預覽我的商城" @click=${() => nav.push("storefront")}>${icon("eye")}</button>`,
  });
}
