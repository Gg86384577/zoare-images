// 我自己的商品：加一個、改一個、刪掉（可以復原）。
// 最上面左邊是照片，右邊是客人會看到的商品卡，填什麼就跟著變；往下照「賣多少、賺多少、什麼時候寄、有幾件、分類和介紹」一段一段填。
// 照片從手機選，沒有照片就用一張畫好的小卡；進貨價只有自己看得到，填了才算得出賺多少，也能請公式幫忙算售價。
// 新的存好馬上上架，跟批發商品一起出現在商城、喊單、文案裡，但永遠不會算進要向 ZOARÉ 叫的貨。已經下架的改了再存，還是下架的，要上架在「上架商品」那一頁按。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, pct } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { bump, shake, afterPress } from "../core/motion.js";
import { tidy } from "../core/number.js";
import { Yen } from "../core/print.js";
import { confirmSheet, toast } from "../core/sheet.js";
import { applyFormula } from "../data/formula.js";
import { WHERE, arriveText, badgeFor, copyIsClean } from "../data/copy.js";
import { SectionHead } from "../shop/parts.js";
import { isLive } from "../data/session.js";
import { LIMIT, seller, getFormula, getOwn, newOwnId, listOne, listingOf, picOf, dropPic, saveOwn, savePic, removeOwn, restoreOwn } from "../data/seller.js";
import { keepLost, dropLost } from "../data/mallsync.js";
import { Loading, Seg, lightOnly, pickFormula, ready, reveal, undoToast } from "./kit.js";
import { pickPhoto } from "./photo.js";
import { sizeText } from "../data/size.js";
import { DimFields, ChartFields, specToSave, say } from "./sizeform.js";
import { OWN_CATS, tileOf } from "./tile.js";

// 新商品的分類先放最後一個「其他」，不幫他挑一個他沒選的（以前預設第一個「吊飾・鑰匙圈」，沒去改分類的毛衣，貼文就帶了 #吊飾鑰匙圈）
export const BLANK = { name: "", price: "", cost: "", stock: null, kind: "now", from: "tw", shipText: "3 天內", desc: "", cat: OWN_CATS[OWN_CATS.length - 1], colors: [], sizes: [], material: "" };
export const SHIP = { now: ["1 天內", "3 天內", "一週內"], pre: ["約 2 週後", "約 3 週後", "約 1 個月後"] };

/* ---------- 這一頁寫的字和規則：網頁和手機 app 共用 ---------- */
/** 客人會看到的那張卡：哪裡寄、多久到、剩幾件 */
export function cardSay(d) {
  const it = { own: true, stock: d.kind, origin: d.from, shipText: String(d.shipText || "").trim() }, badge = badgeFor(it).text, when = arriveText(it);
  return { badge, when, left: d.stock === null ? "" : d.stock ? `剩 ${d.stock} 件` : "已完售", ship: `客人會看到：${badge}・${when}` };
}
/** 一個賺多少：有填售價和進貨價才算。n＝多少（沒得算是 null），bad＝不賺或賠 */
export function gainSay(price, cost) {
  const gain = price - cost;
  return cost && price ? { title: `一個${gain < 0 ? "賠" : "賺"}`, sub: gain <= 0 ? "這樣賣會賠錢" : `利潤 ${pct(gain / price)}`, n: Math.abs(gain), bad: gain <= 0 }
    : { title: "一個賺多少", sub: cost ? "填了售價就算得出來" : "填了進貨價就算得出來", n: null, bad: false };
}
/** 顏色、尺寸那兩格打的字 → 一個一個（頓號、逗號、空白都能隔開） */
export const wordsOf = (typed) => typed.split(/[、,，/／;；\s]+/).map((w) => [...w.trim()].slice(0, LIMIT.ownKind).join("")).filter(Boolean);
export const addWords = (list, typed) => [...new Set([...list, ...wordsOf(typed)])].slice(0, LIMIT.ownKinds);
export const kindsSay = (n) => (n >= LIMIT.ownKinds ? `最多 ${LIMIT.ownKinds} 個` : "沒有就不用填");
/** 寬深高和尺寸表只存一種：另一種會留著還是會換掉，先講清楚 */
export function keepSay(d, wear) {
  const { other } = specToSave({ wear, size: d.size, chart: d.chart, sizes: d.sizes }), theirs = wear ? `寬深高（${sizeText(d.size)}）` : "尺寸表";
  return other === "keep" ? `這邊沒填的話，另一邊填的${theirs}會留著。` : other === "drop" ? `寬深高和尺寸表只會存一種。這邊有填，存的時候另一邊的${theirs}會拿掉。` : "";
}
export const DESC_WARN = "裡面有「進貨價」「批發」這類的字，客人看得到，確定要寫嗎？";
/** 存好之後說的話。put＝照片存得進去嗎（{ ok, why }） */
export const savedSay = (own, isNew, put) => (!put.ok ? `商品存好了，但照片沒存進去：${put.why}` : isNew ? `「${own.name}」上架了` : listingOf(own.id) ? "改好了" : "改好了，這款現在沒有上架");
/** 存：商品、照片；新的存好馬上上架。沒填好會丟出錯誤（error.field＝哪一格）。回傳 { own, put } */
export function saveItem(d, { pic = "", wear = false, isNew = false } = {}) {
  const spec = specToSave({ wear, size: d.size, chart: d.chart, sizes: d.sizes });
  const own = saveOwn({ ...d, cost: d.cost || 0, size: spec.size, chart: spec.chart });
  const put = pic === picOf(own.id) ? { ok: true } : pic ? savePic(own.id, pic) : (dropPic(own.id), { ok: true });
  if (isNew) listOne(own.id);
  return { own, put };
}
const rowsOf = (id) => seller.get().plusOnes.filter((p) => p.listingId === listingOf(id)?.id && p.state !== "cancelled");
/** 刪掉之前問的那一段 */
export function dropItemSay(id) {
  const rows = rowsOf(id), n = rows.filter((p) => !p.link).reduce((a, p) => a + p.qty, 0), links = rows.filter((p) => p.link).length;
  return `會從你的商城拿掉${n ? `，你記下的 ${n} 件喊單也會一起清掉` : ""}。${links ? `客人從連結下的 ${links} 張單不會不見，會移到喊單頁的「商品已經下架」那一區，聯絡方式還在。` : ""}只是暫時不賣，把上架關掉就好。`;
}
/** 刪掉。連結下的單不跟著消失：客人以為訂到了，店家要聯絡得到他。回傳「復原」要做的事 */
export function dropItem(id) {
  const name = getOwn(id).name, linked = rowsOf(id).filter((p) => p.link), pack = removeOwn(id), moved = keepLost(linked, name);
  return () => { if (restoreOwn(pack)) moved.forEach(dropLost); };
}

export default function OwnItemScreen({ params }) {
  if (!ready()) return Loading("我自己的商品");
  const had = params.id ? getOwn(params.id) : null;
  if (params.id && !had) {
    return Screen({ title: "我自己的商品", back: true, className: "sl", body: html`<div class="section"><div class="empty">${icon("box")}<p class="t-title">這個商品已經刪掉了</p>
      <button class="btn btn-soft" type="button" @click=${() => nav.replace("library", { zone: "own" })}>看我自己的商品</button></div></div>` });
  }
  const d = had ? { ...had, price: String(had.price), cost: had.cost ? String(had.cost) : "" } : { ...BLANK, id: newOwnId() };
  let pic = had ? picOf(had.id) : "", saved = false;
  const first = JSON.stringify([d, pic]), dirty = () => !saved && JSON.stringify([d, pic]) !== first;
  let photoEl, photoBtns, cardEl, profitEl, askEl, shipEl, shipInput, shipChips, stockHost, descNote, countEl, specHost, chartEl, keepEl;
  let wear = !!d.chart || (!d.size && d.cat === "衣服");           // 尺寸怎麼填：衣服填尺寸表，其他填寬深高
  const fields = {}, pending = [];                                  // pending：顏色、尺寸那兩格「打了字還沒加上」的，存之前要收進來

  /* ---------- 照片 ---------- */
  /** 旁邊那張商品卡：客人在店裡會看到的樣子 */
  const paintCard = () => {
    const say = cardSay(d), name = d.name.trim(), price = Number(d.price);
    mount(cardEl, html`<span class="t-over">${say.badge}</span>${Yen(price || 0, { size: 32, cls: price ? "" : "is-blank" })}
      <b class="t-name clamp-2 ${name ? "" : "is-blank"}">${name || "商品名稱"}</b><span class="t-micro clamp-2">${say.when}</span>${say.left ? html`<span class="t-micro t-strong">${say.left}</span>` : null}`);
  };
  const paintPhoto = () => {
    mount(photoEl, html`<img src=${pic || tileOf(d)} alt="">`);
    mount(photoBtns, html`<button class="btn btn-soft" type="button" @click=${(e) => {
      const b = e.currentTarget;
      pickPhoto("item", { busy: (on) => { b.disabled = on; photoEl.classList.toggle("is-busy", on); }, done: (url) => { pic = url; paintPhoto(); bump(photoEl); }, fail: (why) => toast(why, { icon: "alert", ms: 3600 }) });
    }}>${icon("camera")}${pic ? "換一張" : "選照片"}</button>
      ${pic ? html`<button class="btn btn-plain" type="button" @click=${() => { const old = pic; pic = ""; paintPhoto(); undoToast("照片拿掉了", () => { pic = old; paintPhoto(); }, { icon: "trash" }); }}>不用照片</button>` : null}`);
  };

  /* ---------- 一格文字 ---------- */
  const Text = (key, label, { hint = "", max, money = false, placeholder = "", onInput } = {}) => {
    let hintEl;
    const input = html`<input id=${`own-${key}`} class="input ${money ? "sl-money" : ""}" value=${d[key]} maxlength=${money ? null : max} placeholder=${placeholder} autocomplete="off" enterkeyhint="done" inputmode=${money ? "numeric" : null}
      @input=${(e) => {
        d[key] = money ? tidy(e.currentTarget, { max, last: d[key] }) : e.currentTarget.value; box.classList.remove("is-error"); hintEl.textContent = hint; onInput?.(); paintCard();
      }}>`;
    const box = html`<div class="field"><label for=${`own-${key}`}>${label}</label>${money ? html`<div class="input-affix">${input}<span class="affix">元</span></div>` : input}<p class="field-hint" ref=${(x) => { hintEl = x; }}>${hint}</p></div>`;
    fields[key] = { input, fail: (text) => { box.classList.add("is-error"); hintEl.textContent = text; reveal(box, { center: true }); shake(box); input.focus({ preventScroll: true }); } };
    return box;
  };

  /* ---------- 賺多少：有填進貨價才算 ---------- */
  const paintProfit = (jump) => {
    const cost = Number(d.cost), g = gainSay(Number(d.price), cost);
    mount(profitEl, html`<span class="col grow"><b class="t-title">${g.title}</b><span class=${`t-caption ${g.bad ? "t-warn" : "t-2"}`}>${g.sub}</span></span>${g.n === null ? null : Yen(g.n, { size: 34 })}`);
    askEl.disabled = !cost;
    if (jump) bump(profitEl);
  };
  const askFormula = () => pickFormula({ title: "用哪個公式算售價", note: "只是幫你算一個數字，之後還是可以自己改。", cost: Number(d.cost), onPick: (id) => {
    d.price = String(applyFormula(getFormula(id), { cost: Number(d.cost) }).price);
    fields.price.input.value = d.price; paintProfit(true); paintCard(); bump(fields.price.input);
    toast(`售價填好了：${nt(Number(d.price))}`, { icon: "calc" });
  } });

  /* ---------- 什麼時候寄 ---------- */
  const paintShip = () => {
    paintCard();
    shipEl.textContent = cardSay(d).ship;
    mount(shipChips, SHIP[d.kind].map((t) => html`<button class="chip ${d.shipText === t ? "is-on" : ""}" type="button" aria-pressed=${String(d.shipText === t)} @click=${() => { d.shipText = t; shipInput.value = t; paintShip(); }}>${t}</button>`));
  };

  /* ---------- 庫存 ---------- */
  const paintStock = () => {
    const none = d.stock === null;
    let out, minus;
    const set = (n) => { d.stock = Math.min(LIMIT.qty, Math.max(0, n)); out.value = String(d.stock); minus.disabled = !d.stock; paintCard(); };
    mount(stockHost, none ? null : html`<span class="stepper sl-count-step" role="group" aria-label="庫存"><button type="button" aria-label="少一件" ref=${(x) => { minus = x; }} @click=${() => { set(d.stock - 1); bump(out); }}>${icon("minus")}</button>
      <input class="input" type="text" inputmode="numeric" aria-label="庫存幾件" value=${d.stock} ref=${(x) => { out = x; }} @input=${(e) => { d.stock = Number(tidy(e.currentTarget, { max: 4, last: String(d.stock) }) || 0); minus.disabled = !d.stock; paintCard(); }} @blur=${() => set(d.stock)}>
      <button type="button" class="is-plus" aria-label="多一件" @click=${() => { set(d.stock + 1); bump(out); }}>${icon("plus")}</button></span>`);
  };

  /* ---------- 顏色、尺寸：打一個加一個，用頓號隔開可以一次加好幾個 ---------- */
  // 打了字沒按「加上」就去點別的東西：字一離開輸入框就先收進資料（take），畫面等手指放開、那一下點完才更新（show）。
  // 兩件事不能綁在一起做：馬上畫的話，籌碼長出來把下面的東西往下推一排，正要點的那一下會點空；
  // 等放開才收的話，「存」那一下跑得比它早，剛打的字就沒存到。
  const Words = (key, label, placeholder, onChange) => {
    let host, input, hint;
    const text = () => { hint.textContent = kindsSay(d[key].length); };
    const paint = () => { mount(host, d[key].map((w) => html`<button class="chip is-soft" type="button" @click=${() => { d[key] = d[key].filter((x) => x !== w); paint(); }}><span class="sr-only">拿掉</span>${w}${icon("x")}</button>`)); host.hidden = !d[key].length; text(); onChange?.(); };
    /** 把輸入框裡的字收進資料，畫面先不動。回傳收了哪一段字（沒有可以收的回空字串） */
    const take = () => {
      const typed = input.value;
      if (!wordsOf(typed).length) return "";
      d[key] = addWords(d[key], typed);
      return typed;
    };
    /** 收好的字畫成籌碼、輸入框清空（這中間又打了別的字就不清） */
    const show = (typed) => { if (input.value === typed) input.value = ""; paint(); };
    const add = () => { const typed = take(); if (typed) show(typed); return !!typed; };
    pending.push(add);
    const el = html`<div class="field"><label for=${`own-${key}`}>${label}</label>
      <div class="chips" role="group" aria-label=${`已經加的${label}`} ref=${(x) => { host = x; }}></div>
      <div class="row g3"><input id=${`own-${key}`} class="input grow" placeholder=${placeholder} autocomplete="off" enterkeyhint="done" ref=${(x) => { input = x; }} @keydown=${(e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (!add()) shake(input); } }}
        @blur=${() => { const typed = take(); if (typed) setTimeout(() => afterPress(() => show(typed)), 0); }}>
        <button class="btn btn-ghost" type="button" @mousedown=${(e) => e.preventDefault()} @click=${() => { if (!add()) shake(input); }}>加上</button></div>
      <p class="field-hint" ref=${(x) => { hint = x; }}></p></div>`;
    paint();
    return el;
  };
  /** 顏色、尺寸打了字還沒按「加上」的，現在就收進來、畫出來（存、離開之前都先做） */
  const addPending = () => { for (const add of pending) add(); };

  /* ---------- 尺寸規格：衣服填尺寸表（一個尺寸一列），其他填寬深高；兩種只會存一種 ---------- */
  // 存哪一種：現在選的這一種有填數字就存它；這一種沒填，另一種填過的照舊留著（specToSave）。會留著還是會換掉，先寫在切換鈕下面。
  const paintKeep = () => say(keepEl, keepSay(d, wear));
  const paintSpec = () => {
    chartEl = wear ? ChartFields({ sizes: () => d.sizes, value: d.chart, onChange: (v) => { d.chart = v; paintKeep(); } }) : null;
    mount(specHost, wear ? chartEl : DimFields({ value: d.size, onChange: (v) => { d.size = v; paintKeep(); } }));
    paintKeep();
  };
  const pickSpec = (id) => { wear = id === "wear"; paintSpec(); };

  /* ---------- 介紹：客人看得到，寫到進貨價之類的字就提醒 ---------- */
  const paintDesc = () => { countEl.textContent = `${[...d.desc].length}／${LIMIT.ownDesc}`; descNote.hidden = copyIsClean(`${d.name}\n${d.desc}`); };

  /* ---------- 存、刪 ---------- */
  function save() {
    addPending();
    let did;
    try { did = saveItem(d, { pic, wear, isNew: !had }); } catch (err) { (fields[err.field] || fields.name).fail(err.message); return; }
    saved = true;
    // 照片放不下：商品還是存好了，先用小卡，把原因講清楚
    toast(savedSay(did.own, !had, did.put), did.put.ok ? { icon: "check" } : { icon: "alert", ms: 5200 });
    nav.pop();
  }
  async function remove() {
    if (!(await confirmSheet({ title: `刪掉「${had.name}」？`, text: dropItemSay(had.id), yes: "刪掉", no: "先不要" }))) return;
    const back = dropItem(had.id);
    saved = true;
    nav.pop();
    undoToast("刪掉了", back, { icon: "trash" });
  }
  const leave = async () => { addPending(); if (!dirty() || (await confirmSheet({ title: "還沒存，要離開嗎？", text: "剛剛填的不會留下來。", yes: "離開", no: "繼續填" }))) nav.pop(); };

  const Head = (title, sub) => SectionHead(title, { sub });
  const top = html`<div class="sl-own-first">
      <div class="sl-own-photo">
        <span class="sl-own-pic" ref=${(x) => { photoEl = x; }}></span>
        <div class="sl-own-card" aria-hidden="true" ref=${(x) => { cardEl = x; }}></div>
      </div>
      <div class="row g3 wrap" ref=${(x) => { photoBtns = x; }}></div>
      <p class="t-caption t-2">沒有照片也可以，先用這張小卡。${isLive() ? "放了照片，客人點你的連結就看得到。" : "照片只存在這台裝置。"}</p>
    </div>`;
  const body = html`
    <section class="section part">${Head("賣多少")}
      <div class="col g5">
        ${Text("name", "商品名稱", { max: LIMIT.ownName, placeholder: "例：手縫毛線小熊", hint: "客人會看到的名字", onInput: () => { if (!pic) paintPhoto(); paintDesc(); } })}
        ${Text("price", "售價", { max: 5, money: true, placeholder: "0", hint: "新台幣", onInput: () => paintProfit() })}
      </div></section>
    <section class="section part">${Head("賺多少", "只有你看得到")}
      <div class="col g4">
        <div class="soft-box sl-own-gain" aria-live="polite" ref=${(x) => { profitEl = x; }}></div>
        ${Text("cost", "進貨價（可以不填）", { max: 5, money: true, placeholder: "0", hint: "材料費、別處進貨的價格都算", onInput: () => paintProfit() })}
        <button class="btn btn-soft sl-own-ask" type="button" ref=${(x) => { askEl = x; }} @click=${askFormula}>${icon("calc")}用公式算售價</button>
      </div></section>
    <section class="section part">${Head("什麼時候寄")}
      <div class="col g4">
        ${Seg([{ id: "now", name: "現貨" }, { id: "pre", name: "預購" }], d.kind, (id) => { d.kind = id; d.shipText = SHIP[id][1]; shipInput.value = d.shipText; paintShip(); }, "現貨還是預購")}
        <div class="field"><span class="field-label" id="own-from">從哪裡寄</span><div class="chips" role="group" aria-labelledby="own-from">${Object.entries(WHERE).map(([id, name]) => html`<button class="chip ${d.from === id ? "is-on" : ""}" type="button" aria-pressed=${String(d.from === id)} @click=${(e) => { d.from = id; lightOnly(e.currentTarget); paintShip(); }}>${name}</button>`)}</div></div>
        <div class="field"><label for="own-ship">多久會寄出</label><input id="own-ship" class="input" maxlength=${LIMIT.ownShip} autocomplete="off" enterkeyhint="done" value=${d.shipText} ref=${(x) => { shipInput = x; }} @input=${(e) => { d.shipText = e.currentTarget.value; paintShip(); }}>
          <div class="chips" role="group" aria-label="常用的時間" ref=${(x) => { shipChips = x; }}></div><p class="t-caption t-2" aria-live="polite" ref=${(x) => { shipEl = x; }}></p></div>
      </div>
    </section>
    <section class="section part">${Head("有幾件")}
      <div class="col g3"><div class="row between g3"><span class="col grow"><span class="t-name t-strong">不限量</span><span class="t-caption t-2">關掉就能填幾件，賣完會自動顯示「已完售」</span></span>
        <label class="switch"><input type="checkbox" checked=${d.stock === null} aria-label="不限量" @change=${(e) => { d.stock = e.currentTarget.checked ? null : 1; paintStock(); paintCard(); }}><i></i></label></div><div ref=${(x) => { stockHost = x; }}></div></div>
    </section>
    <section class="section part">${Head("分類和介紹")}
      <div class="col g5">
        <div class="field"><span class="field-label" id="own-cat">分類</span><div class="chips" role="group" aria-labelledby="own-cat">${OWN_CATS.map((c) => html`<button class="chip ${d.cat === c ? "is-on" : ""}" type="button" aria-pressed=${String(d.cat === c)} @click=${(e) => { d.cat = c; lightOnly(e.currentTarget); if (!pic) paintPhoto(); }}>${c}</button>`)}</div></div>
        <div class="field"><label for="own-desc">介紹（可以不填）</label><textarea id="own-desc" class="textarea" rows="3" maxlength=${LIMIT.ownDesc} placeholder="一行寫一個重點，例：手工縫的，高約 12 公分" ref=${(x) => { x.value = d.desc; }} @input=${(e) => { d.desc = e.currentTarget.value; paintDesc(); }}></textarea>
          <p class="field-hint row between g3"><span>前三行會放在商品頁和文案裡</span><span class="num" ref=${(x) => { countEl = x; }}></span></p>
          <div class="notice notice-need" ref=${(x) => { descNote = x; }}>${icon("alert")}<span>${DESC_WARN}</span></div></div>
        ${Words("colors", "顏色", "例：奶茶、雪白")}
        ${Words("sizes", "尺寸", "例：S、M、L", () => { chartEl?.refresh(); if (keepEl) paintKeep(); })}
      </div>
    </section>
    <section class="section part">${Head("尺寸規格", "可以不填")}
      <div class="col g5 sl-own-spec">
        <div>${Seg([{ id: "box", name: "一般商品" }, { id: "wear", name: "衣服" }], wear ? "wear" : "box", pickSpec, "尺寸怎麼填")}<p class="field-hint sl-own-keep" aria-live="polite" ref=${(x) => { keepEl = x; }}></p></div>
        <div ref=${(x) => { specHost = x; }}></div>
        ${Text("material", "材質", { max: LIMIT.ownMaterial, placeholder: "例：棉、毛線", hint: "客人會在店面和文案看到" })}
      </div>
      ${had ? html`<div class="sl-own-end"><button class="btn btn-plain sl-danger" type="button" @click=${remove}>${icon("trash")}刪掉這個商品</button></div>` : null}
    </section>`;

  const el = Screen({ title: had ? "改商品" : "加我自己的商品", back: true, pg: "pink", mast: top, onBack: leave, className: "sl sl-ownitem", body, cta: html`<button class="btn btn-primary btn-lg" type="button" @click=${save}>${had ? "存起來" : "存好並上架"}</button>` });
  paintPhoto(); paintProfit(); paintShip(); paintStock(); paintDesc(); paintSpec();
  return el;
}
