// 後台「動手前的確認」：每一張面板寫什麼、要填什麼、按下去做什麼、做好了說什麼。網頁（office-ui.js）和 iPhone（native/brain/desk/office.js）用同一份，
// 錢和通知的事只有一種說法。
//
// 一張面板：{ title, kv, text, pre, note, fields, small, line, yes, no, stop, go, done, leave }
//   text：**字** 是粗體，中英文之間會自動空一格（raw＝不要動，商品名稱、廠商名用）｜pre：照他打的換行寫｜note：黃色的提醒｜box：引用他寫的｜small：最下面的小字
//   line：會不會傳 LINE 給客人（true｜false｜一句話，「不會」開頭的＝不會傳；不寫就不提）
//   fields：{ id, kind, label, eg, hint, value, live, when }，kind＝code 寄件代碼｜fee 國際運費（多記一個 kg）｜pick 選一個｜step 加減幾件｜text 一行字｜area 好幾行
//     live(v) → { hint, bad }：邊填邊變的那句小字｜when(v)：什麼時候才出現｜quiet：格子上面不寫名字
//   stop(v)：還不能送 → { at 哪一格, why 寫在那一格下面的字 }、{ say 跳一句提示 } 或 { next [該改開哪一張面板] }（東西照舊）；可以送＝null
//   go(v)：做的事，回傳 act() 那種 Promise｜done(r, v)：做好之後說的話｜leave(r)：這張單（這組）不在了，要離開哪一頁

import { md, nt, num, rel, sp } from "../core/format.js";
import { shipFee } from "../data/rules.js";
import {
  CMD, TIERS, UNPAID, act, actDg, cleanCode, dueOf, feeChoices, half, isFee, leftOf, lookup, ms, numIn, office, orderOf, parseCodes, poolName, refOf, remindCarts, replyWish, setTier, shipAll,
} from "../data/office.js";
import { WISH_LIMIT, checkReply, planText } from "../data/wishrules.js";

const data = () => office.get().data, isDg = (o) => o.plat === "daigou";

/** 做好了，順便說客人知不知道：LINE 有時候傳不出去（這個月的則數用完、客人封鎖了），要讓老闆知道得自己說 */
export const heard = (r, text) => (r.told ? `${text}，也通知客人了` : `${text}。LINE 沒有傳到客人，要自己跟他說`);
/** 會不會傳 LINE → 要寫的字、是不是真的會傳 */
export function lineSay(v, demo) {
  const text = typeof v === "string" ? v : v ? "會傳 LINE 通知客人" : "不會傳訊息給客人", sends = !text.startsWith("不會");
  return { sends, text: `${text}${sends && demo ? "（示範不會真的傳）" : ""}` };
}
/** 送不出去的時候。lost＝不確定做了沒、stale＝這張單剛剛變了：先看過再說，不能照舊的畫面再按一次 */
export const FAIL = { say: "沒有成功，請再試一次。", look: "我先看一下", busy: "上一個動作還在處理，等一下", doing: "處理中…", done: "處理好了", no: "先不要" };
export const failSay = (e) => (e?.known ? e.message : FAIL.say);
/** 一兩句用提示就好；很多行、很長的要開一張面板給他看 */
export const isLong = (text) => text.split("\n").length > 2 || text.length > 46;
export const tidy = (text) => sp(String(text || "好了"));

/* ------------------------------------------------------------------ 要填的格子 */

/** 寄件代碼 */
const codeBox = (hint = "還沒拿到可以先空著。") => ({ id: "code", kind: "code", label: "賣貨便寄件代碼", eg: "E63000000000", hint });

/** 出貨時會員的運費券會自動用掉（一般會員抵國內、VIP 國內國際都抵），用掉的那一段就不收 */
const couponNote = (tier) => (/VIP/.test(tier || "") ? "VIP 有運費券會自動抵掉" : /一般會員/.test(tier || "") ? "有運費券，國內會自動抵掉" : "");
/** 出貨後伺服器說運費是用券抵的 */
function couponUsed(text) {
  const m = /國內 (\S+?)・國際 (\S+)/.exec(text || "");
  const used = m ? [m[1] === "用券" ? "國內" : "", m[2].startsWith("用券") ? "國際" : ""].filter(Boolean) : [];
  return used.length ? `。${used.join("、")}運費用券抵掉了` : "";
}
/** 填的國際運費：空著＝null（還不知道） */
export const feeIn = (v) => { const s = half(v?.intl).replace(/[^\d]/g, "").slice(0, 5); return s === "" ? null : Number(s); };
/** 打幾公斤 → 幫他算好的金額 */
export const feeOf = (kg) => { const n = Number(half(kg).replace(/[^\d.]/g, "").slice(0, 5)); return n > 0 ? String(shipFee({ kind: "intl", kg: n })) : ""; };
/** 國際運費：直接填金額，或秤多重幫他算。tier：客人的會員等級（有運費券的要先講） */
function feeBox({ must = false, tier = "" } = {}) {
  const dom = shipFee();
  return { id: "intl", kind: "fee", label: "國際運費", live(v) {
    const n = feeIn(v), say = n === null ? (must ? "填金額，或打幾公斤幫你算。" : "先空著也可以，之後再填、再通知客人。") : `跟客人收：國內 ${dom}＋國際 ${num(n)}＝${nt(dom + n)}`, more = couponNote(tier);
    return { hint: more ? `${say.replace(/。$/, "")}。${more}` : say };
  } };
}
const needFee = (v) => (feeIn(v) === null ? { at: "intl" } : null);

/* ------------------------------------------------------------------ 每一張面板 */

export const ASK = {
  /* ---- 收錢、退錢 ---- */
  paid(o) {
    const self = isDg(o) && o.dg?.mode === "self", fee = isFee(o), known = fee && orderOf(data(), refOf(o));
    return {
      title: `收到 ${nt(o.total)} 了？`,
      kv: [["客人", o.name], ["付款方式", o.pay || "轉帳"], ["後五碼", o.paid5], ["補哪一張", known ? known.dg?.pname || known.id : ""]],
      text: self ? "按了就把代購的資源包傳給客人，他就能自己下單。" : fee ? (known ? "運費收到了，接著把包裹寄出去。" : "客人沒寫是補哪一張的，收到之後再選。") : isDg(o) ? "按了就變成「要去買」。" : o.memOnly ? "按了會員就開通。" : "按了就開始湊單，先付款的先寄。",
      line: self ? "會傳 LINE：付款收到了，附上資源包" : "會傳 LINE：付款收到了",
      yes: "收到了",
      go: () => (isDg(o) ? actDg(o, { status: "已付款" }) : act(CMD.paid(o.id), { on: o, now: "已付款" })),
      done: (r) => heard(r, `${o.name}的錢收到了`),
    };
  },
  refund: (o) => ({
    title: "錢退給他了？", text: `${nt(o.total)} 退給${o.name}之後再按。`, line: "會傳 LINE：已經全額退款", yes: "退了",
    go: () => actDg(o, { status: "已退款" }), done: (r) => heard(r, "記好了"),
  }),
  /** 這筆運費是補哪一張的：客人沒寫、寫錯的時候，老闆從他的代購單裡選。金額剛好對得上的先幫他選好，還是要他按 */
  match(o) {
    const d = data(), { paid } = lookup(d), list = feeChoices(d, o), same = list.filter((g) => g.status === "已到貨-待收運費" && !paid.has(g.id) && dueOf(g) === o.total);
    const word = (g) => (g.status === "已出貨" ? "寄出了" : paid.has(g.id) ? "運費收過了" : dueOf(g) ? `在等運費 ${nt(dueOf(g))}` : "在等運費");
    return {
      title: `${nt(o.total)} 是補哪一張？`,
      fields: [{ id: "pick", kind: "pick", value: same.length === 1 ? same[0].id : "", list: list.map((g) => ({ id: g.id, name: g.dg?.pname || g.id, text: `${word(g)}・${md(ms(g.at))} 下單` })) }],
      line: false, yes: "就是這張",
      stop: (v) => (v.pick ? null : { say: "先選是哪一張" }),
      go: (v) => actDg(o, { ref: v.pick }, false),
      done: (r, v) => (orderOf(data(), v.pick)?.status === "已到貨-待收運費" ? "對好了，那張可以寄了" : "對好了"),
    };
  },
  diff: (o) => ({
    title: "差額處理好了？", text: `${diffSay(o)}。補收或退掉之後再按。`, line: false, yes: "處理好了", go: () => act(CMD.diff(o.id), { on: o }), done: () => "記好了",
  }),

  /* ---- 寄貨 ---- */
  /** 寄出批發／女裝的貨。who：「全部」「已到貨」或廠商名 */
  ship(o, who = "全部") {
    const part = who === "全部" ? null : who === "已到貨" ? leftOf(o).filter((g) => g.k === "arr").map((g) => g.m).join("、") : who;
    const rest = part && leftOf(o).filter((g) => (who === "已到貨" ? g.k !== "arr" : g.m !== who)).length;
    return {
      title: `寄給${o.name}`,
      text: part ? `這次寄：**${part}**${rest ? `，還有 ${rest} 家之後再寄。` : "。"}` : "", raw: true,
      fields: [codeBox(), feeBox({ tier: o.tier })],
      line: "會傳 LINE：寄出了、寄件代碼、運費多少", yes: "寄出",
      go: (v) => act(CMD.ship(o.id, who, { code: cleanCode(v.code), intl: feeIn(v) }), { on: o, now: rest ? null : "已出貨" }),
      done: (r) => heard(r, `${o.name}的貨寄出了`) + couponUsed(r.text),
    };
  },
  /** 之後才知道的國際運費 */
  intl: (o) => ({
    title: "國際運費多少？", fields: [feeBox({ must: true })], line: "會傳 LINE：這次的運費合計", yes: "填好了",
    stop: needFee, go: (v) => act(CMD.intl(o.id, feeIn(v)), { on: o }), done: (r) => heard(r, `${o.name}的運費填好了`),
  }),
  /** 代購到貨：跟客人說要付多少運費。寫法要讓客人的 app 看得出總數（＝438） */
  arrived: (o) => ({
    title: "到貨了，跟客人收運費", fields: [feeBox({ must: true })], line: "會傳 LINE：到貨了，請客人付運費", yes: "通知客人",
    stop: needFee,
    go(v) { const n = feeIn(v), kg = Number(half(v.kg)) || 0, dom = shipFee(); return actDg(o, { status: "已到貨-待收運費", fee: `國際運費${kg ? ` ${kg} 公斤` : ""} NT$${num(n)}＋賣貨便 ${dom}＝${num(n + dom)}` }); },
    done: (r) => heard(r, `${o.name}的運費填好了`),
  }),
  /** 代購寄出。運費還沒在這裡收到的（客人用別的方式付），先提醒要收多少 */
  dgShip(o) {
    const due = dueOf(o), owed = o.status === "已到貨-待收運費" && !lookup(data()).paid.has(o.id);
    return {
      title: `寄給${o.name}`, note: owed ? `${due ? `運費 ${nt(due)} ` : "運費"}收到了再寄。` : "", fields: [codeBox()], line: "會傳 LINE：寄出了、寄件代碼", yes: "寄出",
      go: (v) => actDg(o, { status: "已出貨", track: cleanCode(v.code) }), done: (r) => heard(r, `${o.name}的代購寄出了`),
    };
  },
  /** 寄的時候沒填代碼的，之後補上 */
  code: (o) => ({
    title: "補寄件代碼", fields: [codeBox("從賣貨便拿到的那一串。")], line: isDg(o) ? "不會傳 LINE，客人在 app 的「我的」看得到" : "會傳 LINE：寄出了、寄件代碼", yes: "補好了",
    stop: (v) => (cleanCode(v.code) ? null : { at: "code" }),
    go: (v) => (isDg(o) ? actDg(o, { track: cleanCode(v.code) }, false) : act(CMD.track(o.id, cleanCode(v.code)), { on: o })),
    done: (r) => (isDg(o) ? "代碼補好了" : heard(r, "代碼補好了")),
  }),
  /** 整批貼代碼：一行一張「訂單編號 寄件代碼 國際運費」 */
  many() {
    const eg = (data()?.pools?.ready || []).slice(0, 2).map((r, i) => `${r.id} E6300000012${i + 1} 400`).join("\n") || "ZO2612221234 E63000000121 400", empty = (v) => !String(v.many || "").trim();
    return {
      title: "整批貼寄件代碼",
      fields: [{ id: "many", kind: "area", label: "一行一張", eg, rows: 6, code: true, live(v) {
        const { rows, bad } = parseCodes(v.many || "");
        return { hint: empty(v) ? "訂單編號、寄件代碼、國際運費，中間空一格。運費還不知道就不用打。" : bad.length ? `有 ${bad.length} 行看不懂：${bad[0].slice(0, 24)}` : `看懂了，${rows.length} 張`, bad: !!bad.length };
      } }],
      line: "會傳 LINE 給每一位：寄出了、寄件代碼、運費多少", yes: "全部寄出",
      stop: (v) => (empty(v) ? { at: "many", why: "先把代碼貼上來" } : parseCodes(v.many).bad.length ? { at: "many" } : null),
      go: (v) => shipAll(parseCodes(v.many).rows), done: (r) => r.text,
    };
  },

  /* ---- 代購 ---- */
  bought: (o) => ({
    title: "買到了？", text: `${o.dg?.pname || "這張代購"}，${o.name}要 ${num(o.qty)} 件。`, line: "會傳 LINE：買到了，等到貨", yes: "買到了", go: () => actDg(o, { status: "已採購" }), done: (r) => heard(r, "記好了"),
  }),
  nobuy: (o) => ({
    title: "沒買到？", text: `會變成「要退款」，你再把 ${nt(o.total)} 退給${o.name}。`, line: "會傳 LINE：沒買到，會全額退款", yes: "沒買到", go: () => actDg(o, { status: "沒搶到-待退款" }), done: (r) => heard(r, "記好了"),
  }),
  pack: (o) => ({
    title: "傳資源包？", text: `把「${o.dg?.pname || "這張代購"}」的購買資料傳給${o.name}，他就能自己下單。商品沒填資源包內容的話會傳不出去，先到代購後台補上。`, line: "會傳 LINE：資源包", yes: "傳給他",
    go: () => actDg(o, { status: "已付款" }).then((r) => (r.told ? r : { ok: false, text: "沒有傳出去：這個代購商品還沒填資源包內容，到代購後台補上再試一次。" })), done: () => "資源包傳給客人了",
  }),

  /* ---- 改這張單 ---- */
  mem: (o) => ({
    title: "標記完成？", text: "會員費沒有東西要寄，收到錢就算完成。", line: false, yes: "完成", go: () => act(CMD.ship(o.id, "全部"), { on: o, now: "已出貨" }), done: () => "這張完成了",
  }),
  /** 改數量。只剩這一樣的時候改成 0，伺服器會把整張單刪掉，客人什麼都不知道：這種改走「取消」，錢要退也會提醒 */
  qty(o, i) {
    const l = o.lines[i], only = o.lines.length === 1;
    return {
      title: "改數量", text: l.n, raw: true,
      fields: [{ id: "n", kind: "step", label: "幾件", value: l.q, max: 9999, live: (v) => ({ hint: v.n ? "改成 0 就是拿掉這一樣" : only ? "只有這一樣，拿掉就是取消整張單" : "這一樣會拿掉" }) }],
      line: "會傳 LINE：新的內容和金額", yes: "改好了",
      stop: (v) => (v.n === l.q ? { say: "數量沒有變" } : !v.n && only ? { next: ["cancel"] } : null),
      go: (v) => act(CMD.qty(o.id, i, v.n), { on: o }), done: (r, v) => heard(r, v.n ? "改好了" : "拿掉了"),
    };
  },
  /** 加一樣：打名字或 JAN。對到好幾款的時候，伺服器會列出來，面板留著讓他打清楚一點。女裝多一格尺寸 */
  add(o) {
    const women = o.plat === "women", count = (v) => Math.round(numIn(v.q));
    return {
      title: "加一樣商品",
      fields: [{ id: "name", kind: "text", label: "品名或 JAN 碼" }, ...(women ? [{ id: "size", kind: "text", label: "尺寸", eg: "例如 M", hint: "只有一種尺寸的可以不填。", caps: true }] : []), { id: "q", kind: "text", label: "幾件", keys: "numeric", value: women ? "2" : "6" }],
      line: "會傳 LINE：新的內容和金額", yes: "加進去",
      stop: (v) => (!String(v.name || "").trim() ? { at: "name" } : !(count(v) > 0) ? { at: "q" } : null),
      go: (v) => act(CMD.add(o.id, v.name.trim(), count(v), v.size || ""), { on: o }),
      done: (r) => `${heard(r, "加好了")}${/沒有寫尺寸/.test(r.text) ? "。這款沒寫尺寸，記得跟客人確認" : ""}`,
    };
  },
  memo: (o) => ({
    title: "備註", fields: [{ id: "memo", kind: "area", label: "備註", quiet: true, eg: "只有你看得到", rows: 3, value: o.memo || "" }], line: false, yes: "記下來",
    go(v) { const t = String(v.memo || "").trim().slice(0, 200); return isDg(o) ? actDg(o, { memo: t }, false) : act(CMD.memo(o.id, t)); }, done: () => "備註記好了",
  }),
  merge: (o) => ({
    title: `合併 ${o.mergeWith.length} 張單？`, text: `${o.name}有 ${o.mergeWith.length} 張還沒叫貨的單，合成最早的那一張。`, line: "會傳 LINE：訂單合併了", yes: "合併",
    go: () => act(CMD.merge(o.mergeWith), { on: o.mergeWith.map((id) => orderOf(data(), id)) }), done: (r) => heard(r, "合併成一張了"), leave: () => (orderOf(data(), o.id) ? "" : "order"),
  }),
  /** 取消整張單 */
  cancel: (o) => ({
    title: "取消這張單？", text: `${o.name}的 ${nt(o.total)}。${UNPAID.includes(o.status) ? "" : "他付過錢了，記得退給他。"}`, line: isDg(o) ? "不會傳訊息，記得自己跟客人說" : "會傳 LINE：訂單取消了", yes: "取消訂單", no: "留著",
    go: () => (isDg(o) ? actDg(o, { status: "已取消" }) : act(CMD.cancel(o.id), { on: o, now: "已取消" })), done: (r) => (isDg(o) ? "取消了，記得跟客人說" : heard(r, "取消了")),
  }),
  remove: (o) => ({
    title: "刪掉這張單？", text: "整張單會不見，找不回來。不刪也沒關係，它不會算進營業額。", line: false, yes: "刪掉", no: "留著", go: () => act(CMD.remove(o.id), { on: o }), done: () => "刪掉了", leave: () => "order",
  }),

  /* ---- 叫貨 ---- */
  ordered: (p) => ({
    title: "叫好貨了？", text: `${poolName(p.m)}這 ${num(p.orders.length)} 筆訂單會變成「等到貨」，新的單另外湊下一批。`, note: p.ready ? "" : `還沒湊滿，只到 ${p.pct}%。確定先叫？`, line: false, yes: "叫好了",
    go: () => act(CMD.ordered(p.m), { pool: p.orders.map((o) => o.id) }), done(r) { const n = /共 (\d+) 筆/.exec(r.text)?.[1]; return `${poolName(p.m)}叫好了${n ? `，${n} 筆訂單` : ""}。到貨再按「到貨了」`; }, leave: () => "pool",
  }),
  invite: (p) => ({
    title: "請大家一起湊？", text: `${p.m}湊到 ${p.pct}% 了，問大家要不要一起湊。下過單的、傳過訊息的、購物車裡有東西的客人都會收到。`, line: "會傳 LINE 給這些客人，傳出去收不回來", yes: "傳出去",
    go: () => act(CMD.invite(p.m)), done(r) { const n = /共 (\d+) 位/.exec(r.text)?.[1]; return n ? `傳給 ${n} 位客人了` : r.text; },
  }),
  here: (b) => ({
    title: `${poolName(b.m)} 到貨了？`, text: `這批有 ${num(b.n)} 筆訂單。東西都到齊的，會出現在「寄貨」；還有別家沒到的，會問客人要不要先寄。`, line: "會傳 LINE：問還有別家沒到的客人，要不要先寄", yes: "到貨了",
    go: () => act(CMD.arrived(b.id), { touch: b.orders || [] }),
    done(r) {
      const [ok, asked] = ["可以直接出貨", "要不要先寄"].map((k) => Number(new RegExp(`${k}：(\\d+)`).exec(r.text)?.[1] || 0)), quiet = /LINE 沒有傳到，要自己問：(.+)/.exec(r.text)?.[1];
      return `${poolName(b.m)} 到貨了${ok ? `，${ok} 筆可以寄` : ""}${asked ? `，${asked} 筆在問客人要不要先寄` : ""}${quiet ? `。\nLINE 沒有傳到，要自己問他們要不要先寄：\n${quiet.split("、").join("\n")}` : ""}`;
    },
  }),
  /** 這批實際花多少：日圓、匯率、運費 → 這批的成本，營業額的淨利會跟著準 */
  cost: (b) => ({
    title: "這批花了多少？",
    fields: [{ id: "jpy", label: "付給廠商的日圓", hint: "含稅的總額", unit: "日圓", value: b.cost?.jpy }, { id: "rate", label: "匯率", hint: "空著就用今天台銀的匯率", unit: "", value: b.cost?.rate }, { id: "ship", label: "國際運費和其他費用", hint: "", unit: "元", value: b.cost?.ship }]
      .map((f) => ({ ...f, kind: "text", keys: "decimal", value: String(f.value || "") })),
    line: false, yes: "記下來", stop: (v) => (numIn(v.jpy) > 0 ? null : { at: "jpy" }),
    go: (v) => act(CMD.cost(b.id, { jpy: numIn(v.jpy), rate: numIn(v.rate), ship: numIn(v.ship) })), done: () => "記好了，淨利會照這個算",
  }),

  /* ---- 客人 ---- */
  /** 改會員：選好按下去就生效，不會通知客人 */
  tier: (c) => ({
    title: `${c.name}的會員`, fields: [{ id: "pick", kind: "pick", value: c.tier, list: TIERS.map(([id, name]) => ({ id, name, text: TIER_NOTE[id] })) }], small: "設成會員，從今天算一個月。", line: false, yes: "改好了",
    go: (v) => setTier(c.uid, v.pick), done: (r, v) => `${c.name}改成${tierName(v.pick)}了`,
  }),
  cart: (c) => ({
    title: `提醒${c.name}結帳？`, text: `購物車裡有 ${num(c.qty)} 件，${nt(c.total)}，${rel(c.at)}放的。`, line: "會傳 LINE：購物車還有東西沒結帳", yes: "提醒他", go: () => act(CMD.cart(c.uid), { cart: c.uid }), done: () => `提醒${c.name}了`,
  }),
  /** 還沒提醒過的，一次全部提醒 */
  carts: (list) => ({
    title: `提醒 ${list.length} 位結帳？`, text: `${list.slice(0, 5).map((c) => c.name).join("、")}${list.length > 5 ? `，還有 ${list.length - 5} 位` : ""}。提醒過的、剛放進購物車不到一小時的，不會再傳。`, line: "會傳 LINE 給這幾位，傳出去收不回來", yes: "提醒他們",
    go: () => remindCarts(list), done: (r) => r.text,
  }),
  /** 回一筆許願。先選結果，下面才寫會不會傳 LINE；選「上架了」才要貼是哪一個商品 */
  wish: (w) => ({
    title: `回${w.name}的許願`, box: { text: w.text, b: planText(w) },
    fields: [
      { id: "st", kind: "pick", label: "結果", two: true, value: w.st === "new" ? "" : w.st, list: WISH_PICKS },
      { id: "pid", kind: "text", label: "是哪一個商品", keys: "url", eg: "貼商品連結", hint: "在商城打開那個商品，按右上角的分享、複製連結，貼在這裡。", value: w.pid || "", when: (v) => v.st === "listed" },
      { id: "reply", kind: "area", label: "跟他說什麼（可以不寫）", eg: "例如：下週開放下單", rows: 3, max: WISH_LIMIT.reply, value: w.reply || "" },
    ],
    line: (v) => WISH_LINE[v.st], yes: "送出回覆",
    stop(v) { const c = checkReply({ st: v.st, reply: v.reply, pid: v.st === "listed" ? v.pid : "" }); return c.ok ? null : { at: c.field, why: c.error }; },
    go: (v) => replyWish(w, checkReply({ st: v.st, reply: v.reply, pid: v.st === "listed" ? v.pid : "" }).reply),
    done: (r) => (r.wish?.st === "look" ? `記下來了，${w.name}打開 app 會看到「在找了」` : r.told ? `回覆了，也用 LINE 告訴${w.name}了` : `回覆了。LINE 沒有傳到${w.name}，他打開 app 才看得到`),
  }),

  /* ---- 收款資料、公告 ---- */
  pay: (id, text) => ({
    title: `${PAY[id].label}改成這樣？`, pre: text.trim(), small: "之後下單的客人會看到這個。再看一次帳號有沒有打錯。", line: false, yes: "存起來", go: () => act(PAY[id].cmd(text)), done: () => `${PAY[id].label}改好了`,
  }),
  news: () => ({
    title: "寫一則公告", fields: [{ id: "news", kind: "area", label: "公告", quiet: true, rows: 3, eg: "例如：年底出貨到 12/30，1/4 恢復", hint: "日期會自動加上。最多留 10 則，舊的會自己不見。" }], line: "不會傳 LINE；客人打開商城就看得到", yes: "貼出去",
    stop(v) {
      const text = String(v.news || ""), size = CMD.news(text).length - 3;      // 「公告 」三個字不算
      return !text.trim() ? { at: "news", why: "先寫公告的內容。" } : size > 300 ? { at: "news", why: `一則最多 300 個字，現在 ${size} 個字，刪短一點。` } : null;
    },
    go: (v) => act(CMD.news(v.news.trim())), done: () => "公告貼好了",
  }),
  newsOff: (i, x) => ({ title: "拿掉這則公告？", text: x.t, line: false, yes: "拿掉", no: "留著", go: () => act(CMD.newsOff(i), { news: x.t }), done: () => "拿掉了" }),
};

/** 差額那一句（伺服器前面會放一個警告的符號，畫面上另外畫） */
export const diffSay = (o) => String(o.diff || "").replace(/^⚠️\s*/, "");
export const tierName = (id) => (TIERS.find((t) => t[0] === id) || TIERS[0])[1];
const TIER_NOTE = { none: "批發一次要滿 NT$3,000", member: "NT$100 一個月，21 件起", vip: "NT$1,000 一個月，價格最低" };
/** 許願的狀態，老闆這邊看到的（客人那邊「新的」寫的是「已送出」） */
export const WISH_WORD = { new: "新的", look: "在找了", found: "找到了", listed: "上架了", none: "找不到" };
const WISH_PICKS = [["look", "在找了", "先跟他說一聲"], ["found", "找到了", "可以訂了"], ["listed", "上架了", "貼上商品"], ["none", "找不到", "這次沒有"]].map(([id, name, text]) => ({ id, name, text }));
/** 每一種結果會不會傳 LINE（「不會」開頭的＝不傳） */
const WISH_LINE = { look: "不會傳 LINE，他打開 app 看得到「在找了」", found: "會傳 LINE：你許願的商品找到了", listed: "會傳 LINE：上架了，附上商品連結", none: "會傳 LINE：這次找不到" };
/** 收款資料：現在收 LINE Pay；轉帳的留給以前的單 */
export const PAY = {
  bank: { label: "轉帳資料", hint: "新訂單只收 LINE Pay。這一格只給以前選轉帳、還沒付的客人看。", save: "存轉帳資料", cmd: CMD.bank },
  linepay: { label: "LINE Pay", hint: "收款人的名字要跟客人截圖上看到的一樣。", save: "存 LINE Pay", cmd: CMD.linepay },
};

/** 每一格一開始的內容 */
export const startOf = (spec) => Object.fromEntries((spec.fields || []).map((f) => [f.id, f.value ?? ""]));
/** 現在這樣填，每一格下面寫什麼、是不是有問題 */
export const liveOf = (f, v) => ({ hint: f.hint || "", bad: false, ...(f.live?.(v) || {}) });
