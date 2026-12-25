// 我的商城 — 客人在店裡下單的整段流程：點商品 → 選款式、件數 → 填名字、聯絡方式、怎麼取貨 → 送出 → 訂單編號。
// 兩個地方共用，所以賣家預覽的跟客人點連結看到的一模一樣：
//   seller/storefront.js  賣家自己的預覽（預覽版送出會記一張示範的單；正式版只給看，不會真的送出）
//   seller/visit.js       客人點連結看到的店（真的送到伺服器，店家收到通知）
// 客人不用登入、不用下載：留名字和聯絡方式，店家自己跟他確認付款和取貨。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { shake } from "../core/motion.js";
import { openSheet, toast } from "../core/sheet.js";
import { lineUrl } from "../shop/lineapp.js";
import { dress, openItemSheet } from "./itemsheet.js";
import { ridFor, newRid, willSend, didSend } from "../data/sendonce.js";
import { copyText, lightOnly } from "./kit.js";

const ME = "zo/visit/me";
/** 這支手機上次填的名字和聯絡方式（只存在客人自己的手機上，下次不用再打） */
function readMe() {
  try { const x = JSON.parse(localStorage.getItem(ME) || "null"); if (x && typeof x === "object") return { name: String(x.name || "").slice(0, 20), contact: String(x.contact || "").slice(0, 40) }; } catch { /* 讀不到就當作第一次 */ }
  return { name: "", contact: "" };
}
const saveMe = (me) => { try { localStorage.setItem(ME, JSON.stringify(me)); } catch { /* 存不了就下次再打一次 */ } };
const DEMO = [["小晴", "@sunny-demo"], ["阿凱", "0912-000-111"], ["Momo", "@momo-demo"], ["雯雯", "@wen-demo"]];        // 示範客人（虛構）
let demoAt = 0;
/** 示範版先幫他填好的名字和聯絡方式，一次換一位 */
export const demoGuest = () => { const [name, contact] = DEMO[demoAt++ % DEMO.length]; return { name, contact }; };
export const REASONS = ["假貨或仿冒品", "跟圖片、說明不一樣", "收了錢沒有出貨", "騷擾或不當的內容", "其他"];
/** 送出前看一次：缺哪一格、那一格寫什麼。都好了就是 null */
export const formMiss = ({ name, contact, how }, pickups) => (!name ? { field: "name", text: "請填名字，店家才知道是誰訂的" }
  : contact.length < 3 ? { field: "contact", text: "請留 LINE ID 或電話，店家才找得到你" }
    : pickups.length && !how ? { field: "how", text: "請選怎麼取貨" } : null);
export const fineSay = ({ store, deadlineText }) => `你填的資料只會交給「${store.name}」處理這張訂單。${deadlineText ? `${deadlineText} 結單。` : ""}付款方式店家會再跟你說。`;
/** 賣完了，問店家什麼時候補貨的那段話 */
export const askText = (name) => `你好，想問「${name}」還會補貨嗎？\n會的話幫我留 1 件，謝謝！`;

/** 客人點連結看到的店：都是直接下單，所以選「私訊下單」的店，按鈕上的字換成「我要買」（私訊還是可以，LINE ID 就在店裡） */
export const linkShop = (shop) => (shop.look.word === "dm" ? { ...shop, look: { ...shop.look, word: "want" } } : shop);

/**
 * buyFlow({ shop, m, mode, roomOf, kindsOf, infoOf, send, sync }) → { live, openItem }
 *   shop：這家店（face.js 的 shopNow()，或伺服器給的那一份）　m：商城代號（檢舉時帶著）
 *   mode："real" 客人真的在買｜"demo" 預覽版示範（名字先幫他填假的）｜"mine" 店家看自己的店（不會真的送出）
 *   roomOf(v) → { left, promised }　kindsOf(v) → 可以選的款式　infoOf(v) → 帶著尺寸的商品
 *   send({ v, qty, pick, picks, name, contact, how, note, rid }) → 訂單（{ id, name, pick, qty, price, total, how, store, changed }）；不行就丟錯誤
 *     changed＝上一次其實已經送到了，店家收到的是上一次填的內容（跟這次填的不一樣）
 *   sync()：件數變了，請店面重畫「剩幾件」
 * live 直接交給 Face(shop, { live })
 */
export function buyFlow({ shop, m = "", mode = "real", roomOf, kindsOf, infoOf = (v) => v.item, send, sync = () => {} }) {
  const { store, look, pickups } = shop;

  /* ---------- 訂單送出了 ---------- */
  function openDone(o) {
    const fee = o.how?.fee || 0;
    const s = dress(openSheet({
      title: "訂單送出了",
      body: html`<div class="store-done">
        <p>「${store.name}」收到你的訂單了。店家會用你留的聯絡方式，跟你確認付款和取貨。</p>
        ${o.changed ? html`<div class="notice notice-hot">${icon("info")}<span>你上一次其實已經送出了，店家收到的是下面這一張，不是剛剛改的內容。要改請直接跟店家說；還要再買，回店裡再按一次就好。</span></div>` : null}
        <dl class="store-bill">
          <div><dt>訂單編號</dt><dd>${o.id}</dd></div>
          <div><dt>${o.name}${o.pick ? `（${o.pick}）` : ""} × ${o.qty}</dt><dd>${nt(o.total)}</dd></div>
          ${o.how ? html`<div><dt>${o.how.name}</dt><dd>${fee ? nt(fee) : "免運費"}</dd></div>` : null}
          <div class="is-total"><dt>一共</dt><dd>${nt(o.total + fee)}</dd></div>
        </dl>
        <p class="store-fine">把這個畫面截圖留著，之後找店家比較方便。</p>
        ${store.lineId ? html`<div class="store-line"><span class="store-line-id"><small>店家的 LINE ID</small><b>${store.lineId}</b></span><button class="store-line-copy" type="button" aria-label=${`複製 LINE ID：${store.lineId}`} @click=${() => copyText(store.lineId, { done: "LINE ID 複製好了" })}>${icon("copy")}<span>複製</span></button></div>` : null}
        ${mode === "demo" ? html`<div class="notice">${icon("eye")}<span>這是示範：這張單已經記進你的「整理喊單」，回去就看得到客人留的聯絡方式。</span></div>` : null}
      </div>`,
      foot: html`<button class="store-buy" type="button" @click=${() => s.close()}><span>好</span></button>`,
    }), look);
  }

  /* ---------- 填名字、聯絡方式、怎麼取貨 ---------- */
  function openOrder(v, { qty, pick, picks }) {
    const me = mode === "demo" ? demoGuest() : readMe();
    // 這張表單從頭到尾用同一個代號：伺服器說不行的，改好再送就是照新的收；其實已經收到的，不會變兩張。
    // 只有一種要換新的：收了又退掉（跟別人搶輸了，fresh），那個代號已經用掉了
    const key = `${m}|${v.listing.id}`;
    let how = pickups.length === 1 ? pickups[0].id : "", rid = ridFor(key), busy = false;
    let nameEl, contactEl, noteEl, feeRow, sumEl, errEl, btn, btnText, nameField, contactField, howField;
    const feeOf = () => pickups.find((p) => p.id === how) || null;
    const paintSum = () => {
      const f = feeOf();
      feeRow.hidden = !f;
      if (f) { feeRow.firstElementChild.textContent = f.name; feeRow.lastElementChild.textContent = f.fee ? nt(f.fee) : "免運費"; }
      sumEl.textContent = nt(v.price * qty + (f?.fee || 0));
    };
    const bad = (field, text) => {
      field.classList.add("is-error");
      const hint = field.querySelector(".field-hint");
      hint.textContent = text; hint.hidden = false;
      shake(field); field.querySelector("input, button")?.focus({ preventScroll: true });
      field.scrollIntoView({ block: "center", behavior: "smooth" });
    };
    const clear = (field) => { field.classList.remove("is-error"); const h = field.querySelector(".field-hint"); if (h.dataset.keep == null) h.hidden = true; else h.textContent = h.dataset.keep; };
    const submit = async () => {
      if (busy) return;
      const name = nameEl.value.trim(), contact = contactEl.value.trim(), note = noteEl.value.trim();
      [nameField, contactField, howField].forEach((f) => f && clear(f)); errEl.hidden = true;
      const miss = formMiss({ name, contact, how }, pickups);
      if (miss) return bad({ name: nameField, contact: contactField, how: howField }[miss.field], miss.text);
      busy = true; btn.disabled = true; btnText.textContent = "送出中…";
      try {
        if (mode === "real") willSend(key, rid);
        const o = await send({ v, qty, pick, picks, name, contact, how, note, rid });
        if (mode === "real") { didSend(key); saveMe({ name, contact }); }
        s.close(); sync();
        openDone({ ...o, store: o.store || { name: store.name, lineId: store.lineId } });
      } catch (e) {
        busy = false; btn.disabled = false; btnText.textContent = "送出訂單";
        const d = e.data || {}, field = { name: nameField, contact: contactField, how: howField }[d.field];
        if (field) bad(field, e.message);
        else { errEl.lastElementChild.textContent = e.known || d.left != null ? e.message : "沒有送出去，請再試一次。"; errEl.hidden = false; shake(btn); }
        if (d.fresh) { didSend(key); rid = newRid(); }
        if (d.left != null) sync();
      }
    };
    const s = dress(openSheet({
      title: "填資料，送出訂單", className: "store-form",
      body: html`
        <dl class="store-bill">
          <div><dt>${v.item.name}${pick ? `（${pick}）` : ""} × ${qty}</dt><dd>${nt(v.price * qty)}</dd></div>
          <div ref=${(x) => { feeRow = x; }} hidden><dt></dt><dd></dd></div>
          <div class="is-total"><dt>一共</dt><dd ref=${(x) => { sumEl = x; }}></dd></div>
        </dl>
        <div class="field" ref=${(x) => { nameField = x; }}>
          <label for="vo-name">名字</label>
          <input id="vo-name" class="input" maxlength="20" autocomplete="name" enterkeyhint="next" placeholder="店家怎麼稱呼你" value=${me.name} ref=${(x) => { nameEl = x; }} @input=${() => clear(nameField)}>
          <p class="field-hint" hidden></p>
        </div>
        <div class="field" ref=${(x) => { contactField = x; }}>
          <label for="vo-contact">LINE ID 或電話</label>
          <input id="vo-contact" class="input" maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="next" placeholder="例：@abc123 或 0912-345-678" value=${me.contact} ref=${(x) => { contactEl = x; }} @input=${() => clear(contactField)}>
          <p class="field-hint" data-keep="店家會用這個聯絡你，跟你確認付款和取貨。">店家會用這個聯絡你，跟你確認付款和取貨。</p>
        </div>
        ${pickups.length ? html`<div class="field" ref=${(x) => { howField = x; }}>
          <span class="field-label" id="vo-how">怎麼取貨</span>
          <div class="store-ways" role="radiogroup" aria-labelledby="vo-how">${pickups.map((p) => html`<button class="store-cat ${how === p.id ? "is-on" : ""}" type="button" role="radio" aria-checked=${String(how === p.id)} @click=${(e) => {
            how = p.id; lightOnly(e.currentTarget, "aria-checked"); clear(howField); paintSum();
          }}>${p.name}<small>${p.fee ? nt(p.fee) : "免運費"}</small></button>`)}</div>
          <p class="field-hint" hidden></p>
        </div>` : null}
        <div class="field">
          <label for="vo-note">備註<small>（可以不填）</small></label>
          <input id="vo-note" class="input" maxlength="100" autocomplete="off" enterkeyhint="done" placeholder="例：要包裝、晚上才方便取貨" ref=${(x) => { noteEl = x; }}>
        </div>
        <p class="store-fine">${fineSay(shop)}</p>
        ${mode === "demo" ? html`<div class="notice">${icon("eye")}<span>這是示範，名字和聯絡方式先幫你填了假的。送出後會記成一張示範的單。</span></div>` : null}
        ${mode === "mine" ? html`<div class="notice">${icon("eye")}<span>你正在看自己的店，不會真的送出。客人看到的就是這個畫面。</span></div>` : null}
        <div class="notice notice-hot" role="alert" hidden ref=${(x) => { errEl = x; }}>${icon("alert")}<span></span></div>`,
      foot: html`<button class="store-buy" type="button" disabled=${mode === "mine"} ref=${(x) => { btn = x; }} @click=${submit}><span ref=${(x) => { btnText = x; }}>送出訂單</span></button>`,
    }), look);
    paintSum();
    return s;
  }

  /* ---------- 賣完了問補貨、檢舉 ---------- */
  function openAsk(v) {
    const text = askText(v.item.name);
    let box;
    dress(openSheet({
      title: "問什麼時候補貨",
      body: html`<p class="t-body">複製下面這段話，到 LINE 貼給店家。</p>
        <pre class="sl-copy" ref=${(x) => { box = x; }}>${text}</pre>
        ${store.lineId ? html`<div class="store-line"><span class="store-line-id"><small>LINE ID</small><b>${store.lineId}</b></span><button class="store-line-copy" type="button" aria-label=${`複製 LINE ID：${store.lineId}`} @click=${() => copyText(store.lineId, { done: "LINE ID 複製好了" })}>${icon("copy")}<span>複製</span></button></div>`
          : html`<div class="notice notice-need">${icon("alert")}<span>${mode === "real" ? "店家沒有留 LINE ID，請用你平常找他的方式問。" : "你還沒填 LINE ID，客人不知道要傳去哪裡。到「裝潢」的「內容」填一下。"}</span></div>`}`,
      foot: html`<button class="store-buy" type="button" @click=${() => { copyText(text, { box, done: "訊息複製好了" }); }}>${icon("copy")}<span>複製訊息</span></button>`,
    }), look);
  }
  function openReport() {
    let why = "", go;
    const real = mode === "real", text = () => ["我要檢舉一家商城", `店名：${store.name}`, ...(m ? [`代號：${m}`] : []), `原因：${why}`].join("\n");
    const s = openSheet({
      title: `檢舉「${store.name}」`,
      body: html`
        <p class="t-body">發生什麼事？選一個原因${real ? "，再用 LINE 告訴平台（ZOARÉ）。我們會看過並處理，不會告訴店家是誰檢舉的。" : "，我們會看過並處理，不會告訴店家是誰檢舉的。"}</p>
        <div class="choices" role="radiogroup" aria-label="檢舉原因">${REASONS.map((r) => html`<button class="choice" type="button" role="radio" aria-checked="false" @click=${(e) => {
          why = r; lightOnly(e.currentTarget, "aria-checked");
          if (go) go.href = lineUrl(text());
        }}><span class="t-name t-strong">${r}</span></button>`)}</div>
        ${real ? null : html`<div class="notice">${icon("eye")}<span>你正在預覽，按了不會真的送出。客人按的話，會打開 LINE 把檢舉傳給平台。</span></div>`}`,
      foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>取消</button>
        ${real ? html`<a class="btn btn-primary" href=${lineUrl("我要檢舉一家商城")} target="_blank" rel="noopener" ref=${(x) => { go = x; }} @click=${(e) => { if (!why) { e.preventDefault(); shake(e.currentTarget); toast("先選一個原因", { icon: "flag" }); } else s.close(); }}>用 LINE 告訴平台</a>`
          : html`<button class="btn btn-primary" type="button" @click=${(e) => { if (!why) { shake(e.currentTarget); toast("先選一個原因", { icon: "flag" }); return; } s.close(); toast("這是預覽，沒有真的送出檢舉", { icon: "eye", ms: 3200 }); }}>送出檢舉</button>`}`,
    });
  }

  /* ---------- 商品面板 ---------- */
  function openItem(v) {
    const room = roomOf(v);
    return openItemSheet(v, { store, look, room, kinds: room.left === 0 ? [] : kindsOf(v), info: infoOf(v), notes: v.notes, specs: v.specs, ask: () => openAsk(v),
      say: (n) => `下單・${n} 件 ${nt(v.price * n)}`, go: (picked) => openOrder(v, picked) });
  }

  return { openItem, live: { open: openItem, buy: (v) => openItem(v), ask: openAsk, copyLine: () => copyText(store.lineId, { done: "LINE ID 複製好了" }), report: openReport, room: roomOf } };
}
