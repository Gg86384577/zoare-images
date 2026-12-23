// 調度台 — 後台｜一張訂單：最上面是現在輪到誰、多少錢、走到第幾站；下面是每一組的狀況、買了什麼、寄到哪、帳
// 最下面只有一顆黑的：這一步該做的事。其他能改的（改數量、加一樣、備註、合併、取消）收在各自的地方。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { toast } from "../core/sheet.js";
import { copyText } from "../core/copy.js";
import { SectionHead } from "../core/section.js";
import { mdhm, nt, num, rel } from "../core/format.js";
import { Yen, fitYen, Stamp } from "../core/print.js";
import { Pic } from "../core/shot.js";
import { office, orderOf, stageOf, lookup, STAGES, CMD, act, actDg, ms, platName, isFee, isDirect, lineOf, directOf, refOf, roadOf, feeChoices, pctOf, dateIn, codeIn, numIn, UNPAID } from "../data/office.js";
import { live, blank, FreshBtn, DemoTag, ask, heard, askPaid, askShip, askIntl, askArrived, askDgShip, askMatch, CodeField } from "./office-ui.js";
import { StateTag } from "./treeview.js";
import { paint } from "./inbox.js";

/* ------------------------------------------------------------------ 這一步該做什麼 */

/** 現在的狀況，一句話 */
function sayOf(o, stage, d) {
  const when = rel(ms(o.at));
  switch (stage) {
    case "unpaid": return `${when}下單，還沒付款`;
    case "check": return o.status === "待確認" ? "付款截圖對不上，要你自己確認一次" : `客人說付了${o.paid5 ? `，後五碼 ${o.paid5}` : ""}`;
    case "refund": return "沒買到，把錢退給客人";
    case "match": return refOf(o) ? `客人付了運費，寫的 ${refOf(o)} 找不到` : "客人付了運費，沒寫是哪一張的";
    case "ship": return o.plat === "daigou" ? "運費收到了，可以寄" : "貨到齊了，可以寄";
    case "direct": return "不用湊單：跟廠商調貨，到了就寄";
    case "buy": return `客人付款了，去幫他買${o.dg?.closeAt ? `（${o.dg.closeAt.slice(5)} 截止）` : ""}`;
    case "pack": return "客人付了代購費，在等資源包";
    case "mem": return "會員費，沒有東西要寄";
    case "pool": return "在湊單，湊滿就叫貨";
    case "coming": return o.plat === "daigou" ? "買到了，等商品到貨" : "跟廠商叫貨了，等到貨";
    case "hold": return (d.pools?.hold || []).find((x) => x.id === o.id)?.choice === "等齊" ? "有一部分到了，客人說等到齊再寄" : "有一部分到了，等客人說要不要先寄";
    case "away": return "資源包傳了，等他買的包裹到";
    case "fee": return "到貨了，等客人付運費";
    case "done": return isFee(o) ? "運費收到了" : o.track ? `寄出了，${o.track}` : "寄出了";
    default: return o.status === "已退款" ? "錢退給客人了，不算進營業額" : "這張不寄，也不算進營業額";
  }
}

/** 底下那一顆：[字, 做什麼]；沒有要做的就沒有 */
function mainOf(o, stage) {
  if (o.intlPend) return ["填國際運費", () => askIntl(o)];
  if (stage === "check" || stage === "unpaid") return [`收到 ${nt(o.total)} 了`, () => askPaid(o)];
  if (stage === "refund") return ["錢退給他了", () => ask({ title: "錢退給他了？", body: `${nt(o.total)} 退給${o.name}之後再按。`, line: "會傳 LINE：已經全額退款", yes: "退了", go: () => actDg(o, { status: "已退款" }), done: (r) => heard(r, "記好了") })];
  if (stage === "match") return ["選是哪一張", () => askMatch(o)];
  if (stage === "fee") return ["運費收到了，寄出", () => askDgShip(o)];
  if (stage === "ship") return ["寄出", () => (o.plat === "daigou" ? askDgShip(o) : askShip(o, (o.mst || []).some((g) => g.k === "arr") ? "已到貨" : "全部"))];
  if (stage === "direct") return ["寄出", () => askShip(o, directOf(o))];
  if (stage === "buy") return ["買到了", () => ask({ title: "買到了？", body: `${o.dg?.pname || "這張代購"}，${o.name}要 ${num(o.qty)} 件。`, line: "會傳 LINE：買到了，等到貨", yes: "買到了", go: () => actDg(o, { status: "已採購" }), done: (r) => heard(r, "記好了") })];
  if (stage === "pack") return ["傳資源包給客人", () => ask({ title: "傳資源包？", body: `把「${o.dg?.pname || "這張代購"}」的購買資料傳給${o.name}，他就能自己下單。商品沒填資源包內容的話會傳不出去，先到代購後台補上。`, line: "會傳 LINE：資源包", yes: "傳給他", go: () => actDg(o, { status: "已付款" }).then((r) => (r.told ? r : { ok: false, text: "沒有傳出去：這個代購商品還沒填資源包內容，到代購後台補上再試一次。" })), done: "資源包傳給客人了" })];
  if (stage === "mem") return ["標記完成", () => ask({ title: "標記完成？", body: "會員費沒有東西要寄，收到錢就算完成。", line: false, yes: "完成", go: () => act(CMD.ship(o.id, "全部"), { on: o, now: "已出貨" }), done: "這張完成了" })];
  if (o.plat === "daigou" && (stage === "coming" || stage === "away")) return ["到貨了，通知運費", () => askArrived(o)];
  const full = stage === "pool" && (o.mst || []).find((g) => g.k === "pool" && !isDirect(g) && pctOf(g) >= 100);
  if (full) return ["去叫貨", () => nav.push("pool", { m: full.m })];
  return null;
}

/* ------------------------------------------------------------------ 每一段 */

const Part = (title, body, { n = "", more = null } = {}) => html`<section class="section part"><div class="section-head"><h2 class="t-h1">${title}${n ? html`<span class="cx-n">${n}</span>` : null}</h2>${more}</div>${body}</section>`;

/** 最上面那塊：輪到誰、誰的單、多少錢、一句話、走到第幾站。stamp：剛剛按了寄出，蓋一個章 */
function Top(o, stage, d, stamp) {
  const st = STAGES[stage], road = roadOf(o, stage), kind = isFee(o) ? "補運費" : o.memOnly ? "會員" : platName(o.plat);
  return html`<header class="mast pg-cover grain of-top">
    <div class="of-top-k">${StateTag(st.cls, st.label)}<span>${kind}${stage === "unpaid" ? "" : `・${rel(ms(o.at))}`}</span></div>
    <h1 class="mast-t" data-title>${o.name}</h1>
    ${Yen(o.total, { size: fitYen(o.total, 320, 50) })}
    <p class="of-top-t">${sayOf(o, stage, d)}</p>
    ${road ? html`<ol class="of-road" aria-label="走到哪">${road.steps.map((word, i) => html`<li class=${i < road.at ? "is-done" : i === road.at ? "is-now" : ""}><span class="progress ${i === road.at ? "is-live" : ""}" aria-hidden="true"><i style=${`--v:${i < road.at ? 100 : i === road.at ? 46 : 0}`}></i></span><span>${word}<span class="sr-only">${i < road.at ? "，好了" : i === road.at ? "，現在在這一站" : "，還沒到"}</span></span></li>`)}</ol>` : null}
    ${stamp ? Stamp(stamp, { size: "sm", ink: true, slam: true, tilt: -5 }) : null}
  </header>`;
}

/** 一組一列：湊到幾成、叫了沒、到了沒、寄了沒。分好幾組的，還沒寄的可以點開來先寄這一組；只有一組就用底下那顆，不重複放 */
function Steps(o) {
  const can = o.status === "已付款" && o.mst.length > 1;
  return html`<div class="list">${o.mst.map((g) => {
    const pct = pctOf(g), code = codeIn(g.s), row = html`<span class="col grow"><b class="t-name">${g.m}</b><span>${{ wait: isDirect(g) ? "現貨，付款就調" : `付款後開始湊，現在 ${pct}%`, pool: isDirect(g) ? "現貨，付款就調" : pct >= 100 ? "湊滿了，等你叫貨" : `湊單中 ${pct}%`, po: `叫貨了${dateIn(g.s) && `，${dateIn(g.s)}`}`, arr: `到貨了${dateIn(g.s) && `，${dateIn(g.s)}`}`, sh: `寄出了${dateIn(g.s) && `，${dateIn(g.s)}`}${code && `　${code}`}`, x: "取消了", defer: "這一批不等，下一批再寄" }[g.k] || g.s}</span>
      ${["wait", "pool"].includes(g.k) && !isDirect(g) ? html`<span class="progress"><i style=${`--v:${pct}`}></i></span>` : null}</span>`;
    return can && (["arr", "po"].includes(g.k) || isDirect(g) && g.k === "pool")      // 還在湊的，貨都還沒叫，不放「先寄」
      ? html`<button class="list-row of-step" type="button" @click=${() => askShip(o, g.m)}>${row}<span class="cx-go">先寄${icon("arrow-r", "ic-xs")}</span></button>`
      : html`<div class="list-row of-step">${row}${g.k === "sh" ? icon("check") : null}</div>`;
  })}</div>`;
}

/** 買了什麼。批發、女裝還沒寄的，點一列可以改數量、拿掉 */
function Lines(o) {
  const can = o.plat !== "daigou" && !["已取消", "已出貨"].includes(o.status);
  return html`<div class="list of-lines">${o.lines.map((l, i) => {
    const { name, size } = lineOf(l);
    const inside = html`${l.img || l.id ? Pic(l) : html`<span class="thumb of-nopic">${icon(o.memOnly ? "crown" : "box")}</span>`}
      <span class="col grow"><b class="t-name clamp-2">${name}</b><span>${size ? html`<b>尺寸 ${size}</b>` : null}${size ? "　" : ""}${nt(l.price)} × ${num(l.q)}${l.sh ? "　寄了" : ""}</span></span><b class="t-name nowrap">${nt(l.sub)}</b>`;
    return can && !l.sh ? html`<button class="list-row" type="button" @click=${() => askQty(o, i)}>${inside}<span class="sr-only">，改數量</span></button>` : html`<div class="list-row">${inside}</div>`;
  })}</div>`;
}

/** 改數量。只剩這一樣的時候改成 0，伺服器會把整張單刪掉，客人什麼都不知道：這種改走「取消」，錢要退也會提醒 */
function askQty(o, i) {
  const l = o.lines[i], only = o.lines.length === 1;
  let q = l.q, out, minus, note;
  const set = (n) => { q = Math.max(0, Math.min(9999, n)); out.textContent = q; minus.disabled = q <= 0; note.textContent = q ? "改成 0 就是拿掉這一樣" : only ? "只有這一樣，拿掉就是取消整張單" : "這一樣會拿掉"; };
  return ask({
    title: "改數量",
    body: html`<p class="t-body">${l.n}</p><div class="row g4"><span class="stepper"><button type="button" aria-label="少一件" ref=${(x) => { minus = x; }} @click=${() => set(q - 1)}>${icon("minus")}</button><output aria-live="polite" ref=${(x) => { out = x; }}>${q}</output><button type="button" aria-label="多一件" @click=${() => set(q + 1)}>${icon("plus")}</button></span><span class="t-caption" ref=${(x) => { note = x; }}>改成 0 就是拿掉這一樣</span></div>`,
    line: "會傳 LINE：新的內容和金額",
    yes: "改好了",
    go: () => { if (q === l.q) { toast("數量沒有變", { icon: "info" }); return null; } if (!q && only) return () => askCancel(o); return act(CMD.qty(o.id, i, q), { on: o }); },
    done: (r) => heard(r, q ? "改好了" : "拿掉了"),
  });
}

/** 加一樣：打名字或 JAN。對到好幾款的時候，伺服器會列出來，面板留著讓他打清楚一點。女裝多一格尺寸 */
function askAdd(o) {
  const women = o.plat === "women";
  let name, qty, size;
  return ask({
    title: "加一樣商品",
    body: html`<div class="field"><label for="of-add">品名或 JAN 碼</label><input class="input" id="of-add" type="text" autocomplete="off" ref=${(x) => { name = x; }}></div>
      ${women ? html`<div class="field"><label for="of-adds">尺寸</label><input class="input" id="of-adds" type="text" autocomplete="off" autocapitalize="characters" placeholder="例如 M" ref=${(x) => { size = x; }}><p class="field-hint">只有一種尺寸的可以不填。</p></div>` : null}
      <div class="field"><label for="of-addq">幾件</label><input class="input" id="of-addq" type="text" inputmode="numeric" autocomplete="off" value=${women ? 2 : 6} ref=${(x) => { qty = x; }}></div>`,
    line: "會傳 LINE：新的內容和金額",
    yes: "加進去",
    go: () => {
      const n = Math.round(numIn(qty.value)), bad = !name.value.trim() ? name : !(n > 0) ? qty : null;
      for (const x of [name, qty]) x.parentNode.classList.toggle("is-error", x === bad);
      if (bad) { bad.focus(); return null; }
      return act(CMD.add(o.id, name.value.trim(), n, size?.value || ""), { on: o });
    },
    done: (r) => `${heard(r, "加好了")}${/沒有寫尺寸/.test(r.text) ? "。這款沒寫尺寸，記得跟客人確認" : ""}`,
  });
}

function askMemo(o) {
  let t;
  return ask({
    title: "備註",
    body: html`<div class="field"><label class="sr-only" for="of-memo">備註</label><textarea class="textarea" id="of-memo" rows="3" placeholder="只有你看得到" ref=${(x) => { t = x; x.value = o.memo; }}></textarea></div>`,
    line: false,
    yes: "記下來",
    go: () => (o.plat === "daigou" ? actDg(o, { memo: t.value.trim().slice(0, 200) }, false) : act(CMD.memo(o.id, t.value.trim().slice(0, 200)))),
    done: "備註記好了",
  });
}

/** 取消整張單 */
function askCancel(o) {
  const dg = o.plat === "daigou";
  return ask({ title: "取消這張單？", body: `${o.name}的 ${nt(o.total)}。${UNPAID.includes(o.status) ? "" : "他付過錢了，記得退給他。"}`, line: dg ? "不會傳訊息，記得自己跟客人說" : "會傳 LINE：訂單取消了", yes: "取消訂單", no: "留著", go: () => (dg ? actDg(o, { status: "已取消" }) : act(CMD.cancel(o.id), { on: o, now: "已取消" })), done: (r) => (dg ? "取消了，記得跟客人說" : heard(r, "取消了")) });
}

/** 寄的時候沒填代碼的，之後補上 */
function askCode(o) {
  const code = CodeField({ hint: "從賣貨便拿到的那一串。" }), dg = o.plat === "daigou";
  return ask({ title: "補寄件代碼", body: code.node, line: dg ? "不會傳 LINE，客人在 app 的「我的」看得到" : "會傳 LINE：寄出了、寄件代碼", yes: "補好了",
    go: () => { if (!code.read()) { code.node.classList.add("is-error"); code.node.querySelector("input").focus(); return null; } return dg ? actDg(o, { track: code.read() }, false) : act(CMD.track(o.id, code.read()), { on: o }); },
    done: (r) => (dg ? "代碼補好了" : heard(r, "代碼補好了")) });
}
const noCode = (o) => !isFee(o) && !o.memOnly && !o.track && !(o.mst || []).some((g) => codeIn(g.s));

/** 其他動作：不常用、或做了收不回來的 */
function moreOf(o, stage, d) {
  const dg = o.plat === "daigou", gone = stage === "off", out = [];
  if (stage === "done" && noCode(o)) out.push(["truck", "補寄件代碼", "寄的時候沒填的", () => askCode(o)]);
  if (isFee(o) && !gone && stage !== "match" && feeChoices(d, o).some((g) => g.id !== refOf(o))) out.push(["receipt", refOf(o) ? "改成補別張的" : "選是補哪一張", "客人沒寫、寫錯的時候", () => askMatch(o)]);
  if (stage === "buy") out.push(["x", "沒買到", "變成要退款，會通知客人", () => ask({ title: "沒買到？", body: `會變成「要退款」，你再把 ${nt(o.total)} 退給${o.name}。`, line: "會傳 LINE：沒買到，會全額退款", yes: "沒買到", go: () => actDg(o, { status: "沒搶到-待退款" }), done: (r) => heard(r, "記好了") })]);
  if (!dg && !gone && stage !== "done") out.push(["plus", "加一樣商品", "打品名或 JAN 碼", () => askAdd(o)]);
  if (!dg && ["pool", "coming", "hold"].includes(stage)) out.push(["truck", "不等了，整張先寄", "你手上本來就有貨的時候", () => askShip(o, "全部")]);
  if (o.mergeWith?.length > 1) out.push(["layers", `合併他的 ${o.mergeWith.length} 張單`, "變成一張，運費只算一次", () => ask({ title: `合併 ${o.mergeWith.length} 張單？`, body: `${o.name}有 ${o.mergeWith.length} 張還沒叫貨的單，合成最早的那一張。`, line: "會傳 LINE：訂單合併了", yes: "合併", go: () => act(CMD.merge(o.mergeWith), { on: o.mergeWith.map((id) => orderOf(d, id)) }), done: (r) => { if (!orderOf(office.get().data, o.id)) nav.pop(); return heard(r, "合併成一張了"); } })]);
  if (!gone && !["done", "ship"].includes(stage)) out.push(["trash", "取消這張單", dg ? "要自己跟客人說" : "會通知客人", () => askCancel(o)]);
  if (gone && !dg) out.push(["trash", "刪掉這張單", "刪了就找不回來", () => ask({ title: "刪掉這張單？", body: "整張單會不見，找不回來。不刪也沒關係，它不會算進營業額。", line: false, yes: "刪掉", no: "留著", go: () => act(CMD.remove(o.id), { on: o }), done: () => { nav.pop(); return "刪掉了"; } })]);
  return out;
}

/* ------------------------------------------------------------------ 畫面 */

const Kv = (rows) => html`<dl class="cc-kv">${rows.filter((x) => x[1]).map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`;

export default function OrderScreen({ params }) {
  let top, host, foot, was = "", stamp = "";
  const cta = html`<div class="of-cta" ref=${(x) => { foot = x; }}></div>`;
  const el = Screen({ title: "訂單", mast: "own", pg: "cover", back: true, className: "of-order", right: html`${DemoTag()}${FreshBtn()}`, body: html`<div ref=${(x) => { top = x; }}></div><div ref=${(x) => { host = x; }}></div>`, cta });
  const bar = cta.closest(".cta-bar");
  bar.hidden = true;

  function draw(d) {
    const o = orderOf(d, params.id);
    if (!o) {
      bar.hidden = true;
      el.classList.remove("has-cta");
      if (host.__sig !== "gone") blank({ top, host }, { sig: "gone", title: "找不到這張單", text: "可能刪掉了，或併到別張去了。", body: html`<button class="btn btn-soft" type="button" @click=${() => nav.pop()}>回上一頁</button>` });
      return;
    }
    const stage = stageOf(o, lookup(d)), main = mainOf(o, stage), more = moreOf(o, stage, d), known = isFee(o) && !!orderOf(d, refOf(o)), f = o.form || {};
    if (was && was !== stage) stamp = stage === "done" ? (isFee(o) ? "收到了" : "寄出了") : "";      // 剛剛在這一頁按的才蓋章，本來就寄出的不用
    was = stage;
    bar.hidden = !main;
    el.classList.toggle("has-cta", !!main);
    paint(foot, JSON.stringify([main?.[0]]), () => (main ? html`<button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => mainOf(orderOf(office.get().data, o.id), stage)?.[1]()}>${main[0]}</button>` : ""));
    paint(top, JSON.stringify([o, stage, stamp]), () => Top(o, stage, d, stamp));
    paint(host, JSON.stringify([o, stage, known, more.map((x) => x[1])]), () => html`
      ${o.diff ? html`<section class="section part"><div class="soft-box pg-lemon of-diff"><p class="t-name">${o.diff.replace(/^⚠️\s*/, "")}</p><button class="btn btn-soft" type="button" @click=${() => ask({ title: "差額處理好了？", body: `${o.diff.replace(/^⚠️\s*/, "")}。補收或退掉之後再按。`, line: false, yes: "處理好了", go: () => act(CMD.diff(o.id), { on: o }), done: "記好了" })}>處理好了</button></div></section>` : null}
      ${o.mst?.length && !o.memOnly && stage !== "off" ? Part("走到哪", Steps(o)) : null}
      ${o.dg?.fee && stage !== "off" ? Part("運費", html`<p class="t-body">${o.dg.fee}</p>`) : null}
      ${isFee(o) ? Part("補哪一張的運費", known ? html`<div class="list"><button class="list-row" type="button" @click=${() => nav.push("order", { id: refOf(o) })}><b class="grow t-name num">${refOf(o)}</b>${icon("chev-r", "chev")}</button></div>` : html`<p class="t-body t-2">${refOf(o) ? `客人寫的是 ${refOf(o)}，找不到這張` : "客人沒有寫是哪一張"}</p>`)
        : Part(o.memOnly ? "會員費" : "買了什麼", Lines(o), { n: o.memOnly ? "" : `${num(o.qty)} 件` })}
      ${o.memOnly || isFee(o) ? null : Part("寄到哪", Kv([["收件人", f.name], ["電話", f.phone], ["取貨門市", f.addr], ["客人備註", f.note]]), { more: html`<button class="sec-more of-h-more" type="button" aria-label="複製收件資料" @click=${() => copyText([f.name, f.phone, f.addr].filter(Boolean).join("\n"), "收件資料複製好了")}>${icon("copy", "ic-xs")} 複製</button>` })}
      ${Part("帳", Kv([["訂單編號", o.id], ["下單", mdhm(ms(o.at))], ["付款方式", f.pay || o.pay], ["後五碼", o.paid5], ["會員", o.tier], ["要收的運費", o.shipDue ? `${nt(o.shipDue)}${o.intlPend ? "，國際還沒填" : ""}` : ""], ["淨利約", o.profitMissing ? "這個代購沒填原價" : typeof o.profit === "number" && !isFee(o) ? nt(o.profit) : ""]]))}
      <section class="section part"><button class="soft-box of-memo" type="button" @click=${() => askMemo(o)}><span class="col grow"><b class="t-title">${o.memo ? "備註" : "寫備註"}</b><span class=${o.memo ? "t-body" : "t-caption t-2"}>${o.memo || "只有你看得到"}</span></span>${icon("edit")}</button></section>
      ${more.length ? html`<section class="section part of-rows">${SectionHead("其他可以做的")}<div class="list">${more.map(([ic, label, text, go]) => html`<button class="list-row" type="button" @click=${go}>${icon(ic)}<span class="col grow"><b class="t-name">${label}</b><span class="t-caption t-2">${text}</span></span></button>`)}</div></section>` : null}`);
  }
  return live(el, host, draw, { top });
}
