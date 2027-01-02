import { isUid, isLine } from "./who-id.js";
import { brandLogoDark as brandLogo, brandMotion } from "./brand-visuals.js";
// ZOARÉ 商家後台：老闆在 LINE 傳「後台」取得專屬連結（只有綁定的老闆帳號能開）
import { PAY_LINK, costFactors, lineCostReal, canMerge, fillLineImgs, listBatches, arrivalState, orderMfrs, computePools, mfrOf, mfrStatusSync, cartList, cartTrack, TIER_NAME, sign, allOrders, lineCost, situation, OPEN, payDiff, shopOwnerCommand, SHOP_BASE, setMembership, fmtDay, platOf, isSg, CLR_MFR, verOf, staleText } from "./shop.js";
import { loadDgOrders, dgView, DG_PAID, loadDgProducts, dgProfit } from "./admin-daigou.js";
import { getMany, readMany } from "./kv-read.js";
import { pubGroup } from "./mask.js";
import { bookNotes } from "./catalog-lock.js";
import { wishList, wishAdmin } from "./app-wish.js";
import { handleBag } from "./app-bag.js";
import { botsAdmin, wakeClaude } from "./app-bots.js";
import { pushApi } from "./app-push.js";

export async function adminLink(env, uid) {
  return `${SHOP_BASE}/admin?t=${uid}.${await sign(env, "admin:" + uid)}`;
}
async function isOwner(env, t) {
  const [uid, sig] = String(t || "").split(".");
  if (!isLine(uid) || !sig) return false;                       // 後台、QBI bot 只認老闆的 LINE
  const owner = await env.SESSIONS.get("owner");
  return uid === owner && sig === (await sign(env, "admin:" + uid));
}
const tw = () => new Date(Date.now() + 8 * 3600e3);

// 商品照片：訂單裡有存就直接用；沒有的只給鑰匙，網頁打開後再另外補（/admin/api/imgs），不讓讀整份型錄拖住後台
const pic = (l) => (l.img || l.mem ? { img: l.img || "" } : { img: "", ik: [l.k || "", l.jan || ""] });

// 每一組要跟誰叫、要注意什麼（調度台的後台會寫出來）。code＝客人在 app 上看到的代號，客人問「MO1 什麼時候滿」才對得起來
const sourceOf = (m) => (m === CLR_MFR ? { from: "分貨廠商", tip: "不用湊單，付款就調貨" } : isSg(m) ? { from: "北倉茂", tip: "週一、週四上午收單，先付 20% 訂金" } : { from: "原本的貨源", tip: "" });

async function poolData(env, orders, allBatches) {
  const P = await computePools(env, { orders });
  const byId = new Map(orders.map((o) => [o.id, o]));
  const list = Object.entries(P.pools).map(([m, p]) => {
    const items = {};
    for (const id of p.orders) {
      const o = byId.get(id); if (!o) continue;
      for (const l of o.lines || []) {
        if (l.mem || (l.m || mfrOf(l.b)) !== m) continue;
        const k = l.jan || l.k || l.n, it = (items[k] = items[k] || { n: l.n, jan: l.jan || "", q: 0, ...pic(l), ids: [] });
        it.q += l.q; if (!it.ids.includes(id)) it.ids.push(id);
      }
    }
    const ords = p.orders.map((id) => byId.get(id)).filter(Boolean).map((o) => ({ id: o.id, name: o.lineName, tier: TIER_NAME[o.tier] || "非會員", at: o.paidAt || o.at, ans: o.ask && o.ask[m] ? o.ask[m].ans || "未回覆" : "" }));
    return { m, nt: p.nt, pct: p.pct, ready: p.nt >= (p.need || P.need), need: p.need || P.need, sg: isSg(m), ...sourceOf(m), ...(isSg(m) || m === CLR_MFR ? {} : { code: pubGroup(m) }), since: p.since, orders: ords, items: Object.values(items).sort((a, b) => b.q - a.q) };
  }).sort((a, b) => b.nt - a.nt);
  const waiting = [];
  for (const o of orders) if (o.status === "已付款") for (const x of mfrStatusSync(o, P.pools, P.need)) if (x.k === "po") waiting.push({ id: o.id, name: o.lineName, m: x.m, at: o.po[x.m].at, paid: o.paidAt || o.at, items: o.lines.filter((l) => !l.mem && (l.m || mfrOf(l.b)) === x.m).map((l) => ({ n: l.n, q: l.q })) });
  waiting.sort((x, y) => (x.m + x.paid).localeCompare(y.m + y.paid));
  const batches = allBatches.slice(0, 40).map((b) => ({ ...b, n: b.orders.length }));
  const ready = [], hold = [];
  for (const o of orders) {
    if (o.status !== "已付款") continue;
    const st = arrivalState(o);
    if (!st.arrived.length) continue;
    const row = { id: o.id, name: o.lineName, tier: TIER_NAME[o.tier] || "非會員", arrived: st.arrived, waiting: st.waiting, choice: st.choice, paid: o.paidAt || o.at, items: o.lines.filter((l) => !l.mem && st.arrived.includes(l.m || mfrOf(l.b))).map((l) => ({ n: l.n, q: l.q, jan: l.jan || "", ...pic(l) })) };
    (st.ready ? ready : hold).push(row);
  }
  ready.sort((x, y) => String(x.paid).localeCompare(String(y.paid)));
  return { need: P.need, rate: P.rate, list, waiting, P: P.pools, batches, ready, hold };
}
// 讀不到的時候，用老闆看得懂的話說原因
export function adminErr(e) {
  const m = String((e && e.message) || e);
  if (/limit exceeded for the day|\b429\b/i.test(m)) return "今天的資料庫用量用完了，早上 8 點會自動恢復";
  if (/too many (api requests|subrequests)/i.test(m)) return "資料太多，一次讀不完";
  return "系統暫時出錯";
}
// 舊訂單可能少欄位，先補齊，一張不完整的訂單不會讓整頁打不開
const tidy = (o) => ({ ...o, lines: (Array.isArray(o.lines) ? o.lines : []).filter(Boolean).map((l) => ({ ...l, n: String(l.n || ""), q: Number(l.q) || 0, price: Number(l.price) || 0, sub: Number(l.sub) || 0 })), form: o.form || {}, at: String(o.at || ""), total: Number(o.total) || 0, notes: Array.isArray(o.notes) ? o.notes : [] });

// 傳過訊息的好友：名單每次都重新列（新好友馬上看得到），名字對到的帳號幾乎不會變，10 分鐘內不重讀
let FR = { of: null, at: 0, map: new Map() };
async function friendList(env) {
  const keys = (await env.SESSIONS.list({ prefix: "n:" })).keys.slice(0, 300).map((k) => k.name);
  if (FR.of !== env.SESSIONS || Date.now() - FR.at > 600e3) FR = { of: env.SESSIONS, at: Date.now(), map: new Map() };
  const memo = FR.map, miss = keys.filter((k) => !memo.get(k));
  if (miss.length) for (const [k, v] of await getMany(env, miss)) memo.set(k, v);
  return keys.map((k) => ({ name: k.slice(2), uid: memo.get(k) })).filter((x) => x.uid);
}
// 會員：只有買過會員的人才有 tier:，先列出是哪幾位再讀，不用每位客人都查一次
async function memberMap(env) {
  const uids = [], out = new Map(); let cursor;
  do { const r = await env.SESSIONS.list({ prefix: "tier:", cursor }); uids.push(...r.keys.map((k) => k.name.slice(5))); cursor = r.list_complete === false ? r.cursor : null; } while (cursor);
  const got = await getMany(env, uids.flatMap((u) => ["tier:" + u, "tx:" + u]));
  for (const u of uids) out.set(u, { tier: got.get("tier:" + u) || "none", tx: Number(got.get("tx:" + u)) || 0 });
  return out;
}

export async function buildData(env) {
  // 訂單是後台的主體：讀不到就整頁報錯（顯示 0 筆會讓人以為沒有訂單）
  // 索引是最近 200 張，後面接更舊但還沒完成的（見 shop.js 的 addToIndex），所以要整份讀，不能只讀前 200 張
  const orders = (await allOrders(env, 500)).map(tidy);
  // 其他的一區一區讀：哪一區讀不到就只少那一區，並寫在 warn 給老闆看
  const warn = [];
  const part = async (name, fn, empty) => { try { return await fn(); } catch (e) { console.log("admin 讀不到", name, String((e && e.stack) || e).slice(0, 400)); warn.push(name + "（" + adminErr(e) + "）"); return empty; } };
  const [dgs, dgProducts, batches, carts, friends, members, cfg, wishes] = await Promise.all([
    part("代購訂單", async () => (await loadDgOrders(env, 200)).map(tidy), []), // 代購（/daigou）訂單：另外讀 dg:orders，不混進批發的 orders 索引
    part("代購商品", () => loadDgProducts(env), {}),
    part("叫貨批次", () => listBatches(env, 200), []),
    part("購物車", () => cartList(env), []),
    part("好友名單", () => friendList(env), []),
    part("會員等級", () => memberMap(env), new Map()),
    part("設定", () => getMany(env, ["owner", "bank", "linepay", "news"]), new Map()),
    part("許願", () => wishList(env), []), // 客人在 app 許願的商品（app-wish.js）；舊的後台網頁不顯示，新的後台（QBI bot）有一頁
  ]);
  const CF = await costFactors(env, batches);
  const mk = (o) => o.uid + "|" + platOf(o); // 女裝和日本批發分開寄，不建議合併在一起
  const mgroups = {}; for (const o of orders) if (canMerge(o)) (mgroups[mk(o)] = mgroups[mk(o)] || []).push(o.id);
  const today = tw().toISOString().slice(0, 10), month = today.slice(0, 7);
  const wk = new Date(tw()); wk.setUTCDate(wk.getUTCDate() - ((wk.getUTCDay() + 6) % 7)); const week = wk.toISOString().slice(0, 10);
  const Z = () => ({ n: 0, rev: 0, profit: 0, pcs: 0, dgProfit: 0, dgMissing: 0, shipRev: 0 });
  const st = { today: Z(), week: Z(), month: Z(), all: Z() };
  const daily = {}, items = {}, cust = {};
  const mem = { vip: { q: 0, amt: 0, m: 0, mamt: 0 }, member: { q: 0, amt: 0, m: 0, mamt: 0 } };
  for (let i = 13; i >= 0; i--) { const d = new Date(tw()); d.setUTCDate(d.getUTCDate() - i); daily[d.toISOString().slice(0, 10)] = 0; }
  const counts = { 待付款: 0, 已回報匯款: 0, 待確認: 0, 已付款: 0, 已出貨: 0, 已取消: 0 };
  for (const o of orders) {
    counts[o.status] = (counts[o.status] || 0) + 1;
    const c = (cust[o.uid] = cust[o.uid] || { uid: o.uid, name: o.lineName, orders: 0, spent: 0, last: o.at });
    c.orders++;
    if (o.status === "已付款" || o.status === "已出貨") {
      c.spent += o.total;
      const d = (o.paidAt || o.at).slice(0, 10);
      const profit = Math.round(o.lines.reduce((a, l) => a + (l.price - lineCostReal(o, l, CF)) * l.q, 0)), pcs = o.lines.reduce((a, l) => a + l.q, 0);
      const add = (x) => { x.n++; x.rev += o.total; x.profit += profit; x.pcs += pcs; };
      add(st.all); if (d.startsWith(month)) add(st.month); if (d >= week) add(st.week); if (d === today) add(st.today);
      if (d in daily) daily[d] += o.total;
      for (const l of o.lines) if (l.mem && mem[l.mem]) { mem[l.mem].q += l.q; mem[l.mem].amt += l.sub; if (d.startsWith(month)) { mem[l.mem].m += l.q; mem[l.mem].mamt += l.sub; } }
      if (d.startsWith(month)) for (const l of o.lines) { const it = (items[l.n] = items[l.n] || { n: l.n, q: 0, amt: 0 }); it.q += l.q; it.amt += l.sub; }
    }
  }
  // 代購訂單：算進訂單數／客人／銷售額，也計入淨利（運費補款淨利 0；限購款＝代購費全額；代買款＝實收−原價×下單匯率）
  const dgProfits = {};
  const dgMissingList = [];
  const dgPend = { buy: 0, pack: 0, refund: 0, fee: 0 };
  for (const o of dgs) dgProfits[o.id] = dgProfit(o, dgProducts);
  for (const o of dgs) {
    counts[o.status] = (counts[o.status] || 0) + 1;
    const c = (cust[o.uid] = cust[o.uid] || { uid: o.uid, name: o.lineName, orders: 0, spent: 0, last: o.at });
    c.orders++; if (String(o.at || "") > String(c.last || "")) c.last = o.at;
    if (o.status === "已付款" && o.mode !== "self") dgPend.buy++;
    if (o.status === "已付款" && o.mode === "self" && !o.packSent) dgPend.pack++;
    if (o.status === "沒搶到-待退款") dgPend.refund++;
    if (o.status === "已到貨-待收運費") dgPend.fee++;
    if (!DG_PAID.includes(o.status)) continue;
    c.spent += o.total;
    const d = String(o.paidAt || o.at).slice(0, 10), pcs = o.qty || 0;
    const pf = dgProfits[o.id];
    if (pf.missing) dgMissingList.push({ id: o.id, pid: o.pid || "", pname: o.pname || "" });
    const add = (x) => { x.n++; x.rev += o.total; x.pcs += pcs; x.dgN = (x.dgN || 0) + 1; x.dgRev = (x.dgRev || 0) + o.total; if (pf.missing) x.dgMissing++; else { x.profit += pf.profit; x.dgProfit += pf.profit; } if (pf.mode === "ship") x.shipRev += o.total; };
    add(st.all); if (d.startsWith(month)) add(st.month); if (d >= week) add(st.week); if (d === today) add(st.today);
    if (d in daily) daily[d] += o.total;
    if (d.startsWith(month)) for (const l of o.lines) { const it = (items[l.n] = items[l.n] || { n: l.n, q: 0, amt: 0 }); it.q += l.q; it.amt += l.sub; }
  }
  // 客人名單：下過單的＋傳過訊息的
  for (const { name, uid } of friends) if (!cust[uid]) cust[uid] = { uid, name, orders: 0, spent: 0, last: "" };
  const owner = cfg.get("owner"), cs = Object.values(cust).filter((c) => c.uid !== owner);
  const custList = cs.map((c) => { const { tier, tx } = members.get(c.uid) || { tier: "none", tx: 0 }; c.name = String(c.name || ""); c.tier = tx && tx < Date.now() ? "none" : tier; c.until = c.tier !== "none" && tx ? fmtDay(tx) : ""; return c; });
  custList.sort((a, b) => b.spent - a.spent || (b.last || "").localeCompare(a.last || ""));
  const pools = await part("叫貨進度", () => poolData(env, orders, batches), { need: 20000, list: [], err: "1" });
  const one = (o, fn) => { try { return fn(); } catch (e) { console.log("admin 訂單資料不完整", o.id, String(e).slice(0, 200)); warn.push("訂單 " + o.id + "（資料不完整）"); return null; } };
  let news = []; try { news = JSON.parse(cfg.get("news") || "[]"); } catch (e) { news = []; }
  const data = {
    carts, pools, stats: st, daily, counts,
    members: { ...mem, active: { vip: custList.filter((c) => c.tier === "vip").length, member: custList.filter((c) => c.tier === "member").length } },
    top: Object.values(items).sort((a, b) => b.q - a.q).slice(0, 20),
    orders: [...orders.map((o) => one(o, () => ({ id: o.id, v: verOf(o), plat: platOf(o), uid: o.uid, name: o.lineName, at: o.at, status: o.status, situation: situation(o), memo: o.memo || "",
      total: o.total, qty: o.qty, pay: o.form.pay || "轉帳", paid5: o.paid5 || "", track: o.track || "", tier: TIER_NAME[o.tier], diff: payDiff(o).trim(), memOnly: (o.lines || []).length > 0 && o.lines.every((l) => l.mem), mst: mfrStatusSync(o, (pools && pools.P) || {}, pools && pools.need), shipDue: o.shipDue || 0, intlPend: Object.values(o.sh || {}).some((v) => v.fee && v.fee.intl === null),
      mergeWith: canMerge(o) && (mgroups[mk(o)] || []).length > 1 ? mgroups[mk(o)] : [], lines: o.lines.map((l) => ({ n: l.n, q: l.q, price: l.price, sub: l.sub, jan: l.jan, ...pic(l), ...(l.mem ? {} : { m: l.m || mfrOf(l.b) }), sh: !!(o.sh && o.sh[l.m || mfrOf(l.b)]) })), form: o.form, notes: o.notes }))), ...dgs.map((o) => one(o, () => ({ ...dgView(o, dgProfits[o.id]), v: verOf(o) })))].filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at))),
    dg: dgPend, dgMissingList,
    customers: custList, wishes,
    settings: cfg.size ? { bank: cfg.get("bank") || "", linepay: cfg.get("linepay") || PAY_LINK, news: Array.isArray(news) ? news : [] } : null, // 沒讀到就給 null，網頁不會顯示空白欄位讓人誤存
  };
  if (warn.length) data.warn = warn;
  return data;
}

export async function handleAdmin(request, env, ctx, deps) {
  const url = new URL(request.url);
  if (url.pathname === "/admin" || url.pathname === "/admin/") return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  // 不管哪裡出錯，都回一句看得懂的話；以前出錯時什麼都沒回，網頁就一直停在「載入中…」
  try { return await adminApi(request, env, deps, url); }
  catch (e) {
    const msg = String((e && e.stack) || e).slice(0, 600);
    console.log("admin error", url.pathname, msg);
    try { await env.SESSIONS.put("adminerr", tw().toISOString().slice(0, 16) + " " + url.pathname + " " + msg, { expirationTtl: 30 * 86400 }); } catch (x) {}
    return Response.json({ ok: false, error: adminErr(e), detail: String((e && e.message) || e).slice(0, 160) }, { status: 500 });
  }
}
// 新的後台按按鈕的時候，會把畫面上那張單的樣子（v）一起送過來。跟現在的不一樣（客人剛付款、剛取消，或在別的地方改過）
// 就先不做，回一句現在是什麼樣子，請他看過再決定。舊的後台、LINE 傳的指令沒有送這個，照原本的做
async function changed(env, expect) {
  const list = (Array.isArray(expect.orders) ? expect.orders : []).filter((x) => x && x.id && x.v).slice(0, 100);
  const now = new Map(list.length ? (await readMany(env, list.map((x) => "o:" + x.id))).map((o) => [o.id, o]) : []);
  const off = list.filter((x) => !now.has(x.id) || verOf(now.get(x.id)) !== x.v);
  if (off.length) return staleText(now.get(off[0].id), list.length > 1 ? "訂單 " + off[0].id : "這張單");
  if (expect.cart) {
    const c = await cartTrack(env, expect.cart);
    if (!c || !(c.lines || []).length) return "他剛剛結帳了，或把購物車清空了，不用提醒了。";
    if (c.reminded) return "剛剛已經提醒過他了。";
  }
  return "";
}
// 進價表：要看、要備份就從這裡拿。只有老闆的後台連結打得開
const cell = (v) => { let s = String(v ?? ""); if (typeof v !== "number" && /^[=+\-@\t]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export async function costSheet(env, deps, csv) {
  const L = await deps.loadCatalog(env);
  if (!csv) return Response.json({ ok: true, all: L.length, open: L.filter((x) => x.c0 != null).length, plain: deps.plain ? deps.plain() : 0, notes: bookNotes() }, { headers: { "cache-control": "no-store" } });
  const rows = [["貨源", "品名", "品番", "條碼", "幣別", "原價", "折扣", "實際折扣", "一盒幾個", "進價（台幣）", "一般價", "VIP 價", "狀態"]];
  for (const x of L) { const p = x.pb || {}; rows.push([x.b || "", x.n || "", x.code || "", x.jan || "", { JPY: "日幣", CNY: "人民幣" }[p.c] || "", p.y ?? p.a ?? "", p.d ?? "", p.cd ?? "", p.n ?? "", x.c0 ?? "", x.inq ? "私訊詢價" : x.g ?? "", x.inq ? "私訊詢價" : x.v ?? "", x.st || ""]); }
  const day = tw().toISOString().slice(0, 10);
  return new Response("\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "no-store", "content-disposition": `attachment; filename="cost-${day}.csv"; filename*=UTF-8''${encodeURIComponent(`進價表-${day}.csv`)}` } });
}
async function adminApi(request, env, deps, url) {
  const t = request.headers.get("x-admin") || url.searchParams.get("t");
  if (!(await isOwner(env, t))) return Response.json({ ok: false, link: true, error: "沒有權限，請在 LINE 傳「後台」重新取得連結" }, { status: 401 });
  if (url.pathname === "/admin/api/data") return Response.json({ ok: true, ...(await buildData(env)) }, { headers: { "cache-control": "no-store" } });
  if (url.pathname === "/admin/api/bag") return handleBag(request, env, "desk", String(t).split(".")[0]);      // 調度台裝到手機時，交代過的事一起帶過去
  if (url.pathname === "/admin/api/push" && request.method === "POST") return pushApi(request, env, "boss");      // QBI bot 的手機通知：打開、關掉這一台
  if (url.pathname === "/admin/api/bots") {      // QBI bot：分配表放上去、AI 的回報拿下來。放好就看有沒有事輪到 Claude，有就馬上叫它
    const r = await botsAdmin(request, env, url);
    if (request.method !== "GET" && r.ok && deps.later) deps.later(wakeClaude(env));
    return r;
  }
  if (url.pathname === "/admin/api/cost" || url.pathname === "/admin/api/cost.csv") return costSheet(env, deps, url.pathname.endsWith(".csv"));
  // 舊訂單沒存照片的，網頁打開後才來補；補不到只是少照片，不影響後台
  if (request.method === "POST" && url.pathname === "/admin/api/imgs") {
    const { keys } = await request.json();
    const lines = (Array.isArray(keys) ? keys : []).slice(0, 600).map((k) => ({ k: String((k && k[0]) || ""), jan: String((k && k[1]) || "") }));
    await fillLineImgs(env, deps, [{ lines }]);
    return Response.json({ ok: true, imgs: lines.map((l) => l.img || "") });
  }
  if (request.method === "POST" && url.pathname === "/admin/api/cmd") {
    const { text, expect } = await request.json();
    const no = (error) => Response.json({ ok: false, stale: true, error }, { status: 409 });
    const was = expect ? await changed(env, expect) : "";
    if (was) return no(was);
    let r;
    try { r = await shopOwnerCommand(env, String(text || "").slice(0, 2000), expect ? { ...deps, expect } : deps); }
    catch (e) { if (e && e.stale) return no(e.message); throw e; }
    return Response.json({ ok: !!r, result: Array.isArray(r) ? r.join("\n\n") : r || "指令沒有執行" });
  }
  if (url.pathname === "/admin/api/wish" || url.pathname === "/admin/api/wishpic") return wishAdmin(request, env, deps, url);
  if (request.method === "POST" && url.pathname === "/admin/api/tier") {
    const { uid, tier } = await request.json();
    if (!isUid(uid)) return Response.json({ ok: false });
    const r = await setMembership(env, uid, tier === "vip" || tier === "member" ? tier : "none", { months: 1 }, false);
    return Response.json({ ok: true, result: `已設定為 ${TIER_NAME[r.tier] || "非會員"}${r.until ? `，有效到 ${fmtDay(r.until)}` : ""}` });
  }
  return new Response("Not found", { status: 404 });
}

const PAGE = String.raw`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>ZOARÉ 商家後台</title>
<style>
:root{--bg:#eceef0;--ink:#161616;--sub:#6b6f75;--line:#dcdfe3;--red:#9e1b1b;--green:#1f6b33}
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}[hidden]{display:none!important}
body{font-family:-apple-system,"PingFang TC","Noto Sans TC",sans-serif;background:var(--bg);color:var(--ink);padding-bottom:84px}
header{position:sticky;top:0;z-index:5;background:#161616;color:#fff;padding:14px 16px;display:flex;align-items:center;justify-content:space-between}
.logo{font-family:Georgia,serif;letter-spacing:5px;font-size:20px;color:#d5d8dc}.logo small{font-family:inherit;letter-spacing:1px;font-size:12px;color:#9a9da1;margin-left:8px}
.rf{border:0;background:#2a2c30;color:#fff;border-radius:10px;padding:7px 12px;font-size:13px}
nav{position:fixed;left:0;right:0;bottom:0;z-index:6;background:#161616;display:flex;padding-bottom:env(safe-area-inset-bottom)}
nav button{flex:1;border:0;background:none;color:#8d9096;padding:10px 0 12px;font-size:12px;display:flex;flex-direction:column;align-items:center;gap:3px}
nav button b{font-size:19px;font-weight:400}nav button.on{color:#fff}
main{padding:12px;max-width:900px;margin:0 auto}
.k{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}@media(min-width:640px){.k{grid-template-columns:repeat(4,1fr)}}
.kc{background:#fff;border-radius:14px;padding:12px}.kc small{color:var(--sub);font-size:12px}.kc b{display:block;font-size:22px;margin-top:2px}.kc i{font-style:normal;font-size:12px;color:var(--green)}
.card{background:#fff;border-radius:14px;padding:14px;margin-top:12px}.card h3{font-size:15px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center}
.seg{display:flex;gap:6px;flex-wrap:wrap}.seg button{border:1px solid var(--line);background:#fff;border-radius:16px;padding:6px 12px;font-size:13px;color:var(--ink)}.seg button.on{background:var(--ink);color:#fff;border-color:var(--ink)}
.bars{display:flex;align-items:flex-end;gap:4px;height:120px}.bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%}.bar div{width:100%;background:#2a2c30;border-radius:4px 4px 0 0;min-height:2px}.bar span{font-size:9px;color:var(--sub);margin-top:3px}
.row{display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid #f0f1f2;font-size:13.5px}.row:first-of-type{border-top:0}
.chips{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}.chips::-webkit-scrollbar{display:none}
.chip{flex:none;border:1px solid var(--line);background:#fff;border-radius:16px;padding:6px 12px;font-size:13px}.chip.on{background:var(--ink);color:#fff;border-color:var(--ink)}
input.f,textarea.f,select.f{width:100%;border:1px solid var(--line);border-radius:10px;padding:10px;font-size:16px;font-family:inherit;background:#fff;color:var(--ink)}
.o{background:#fff;border-radius:14px;padding:12px 14px;margin-top:10px}
.o .hd{display:flex;justify-content:space-between;align-items:center;gap:8px}.o .hd b{font-size:15px}
.st{border-radius:10px;padding:2px 9px;font-size:12px;font-weight:600;background:#eee;white-space:nowrap}
.s-待付款,.s-待確認{background:#fff1d6;color:#8a5a00}.s-已回報匯款,.s-已付款{background:#e3effc;color:#1d4f8f}.s-已出貨{background:#e2f4e6;color:#1f6b33}.s-已採購,.s-已到貨-待收運費{background:#e0f2f1;color:#0f6b6b}.s-沒搶到-待退款{background:#fde8e8;color:#9e1b1b}.s-已退款{background:#eee;color:#888}.s-已取消{background:#eee;color:#888}
.meta{font-size:12.5px;color:var(--sub);margin-top:3px}.sit{font-size:13px;margin-top:6px}.memo{font-size:13px;background:#fff9e6;border-radius:8px;padding:6px 9px;margin-top:6px}
.diff{font-size:13px;color:var(--red);margin-top:4px}
.it{display:flex;align-items:center;gap:8px;padding:6px 0;border-top:1px dashed #eee;font-size:13px}.it .n{flex:1}.it input{width:64px;padding:6px;font-size:15px;border:1px solid var(--line);border-radius:8px;text-align:center}
.btns{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}.btns button,.btn{border:0;border-radius:10px;padding:9px 12px;font-size:13.5px;background:#f0f1f2;color:var(--ink)}
.btn.dark,.btns .dark{background:var(--ink);color:#fff}.btns .del{background:#fff0f0;color:var(--red)}
details summary{font-size:13px;color:var(--sub);margin-top:8px}
.toast{position:fixed;left:50%;bottom:96px;transform:translateX(-50%);background:#161616;color:#fff;padding:10px 16px;border-radius:12px;font-size:13.5px;z-index:20;max-width:90%;white-space:pre-wrap}
.cu{display:flex;align-items:center;gap:10px;background:#fff;border-radius:14px;padding:12px 14px;margin-top:8px}.cu .n{flex:1}.cu .n small{display:block;color:var(--sub);font-size:12px}.cu select{width:auto;padding:6px 8px;font-size:14px}
.err{padding:60px 20px;text-align:center;color:var(--sub);line-height:1.8}.err b{display:block;color:var(--ink);font-size:17px}.err small{display:block;margin-top:14px;font-size:12px;word-break:break-all}.err .btn{margin-top:14px;min-height:44px;padding:10px 26px;font-size:15px}
.warn{background:#fff6db;border:1px solid #f0d58a;border-radius:12px;padding:10px 12px;margin-bottom:12px;font-size:13px;line-height:1.6}.rf:disabled{opacity:.6}
label.l{display:block;font-size:12.5px;color:var(--sub);margin:10px 0 4px}
</style></head><body>
<header><div class="logo"><img class="zoare-cat-logo" src="${brandLogo}" alt="ZOARÉ"><small>商家後台</small></div><button class="rf" id="rf">↻ 更新</button></header>
<main id="m"><div class="err">載入中…</div></main>
<nav id="nav"><button data-v="home" class="on"><b>◫</b>總覽</button><button data-v="orders"><b>☰</b>訂單</button><button data-v="cust"><b>☺</b>客人</button><button data-v="pools"><b>📦</b>叫貨</button><button data-v="carts"><b>🛒</b>購物車</button><button data-v="sales"><b>↗</b>銷售</button><button data-v="set"><b>⚙</b>設定</button></nav>
<script id="guard">window.onerror=function(m){var e=document.getElementById("m");if(e&&e.textContent.indexOf("載入中")===0)e.innerHTML='<div class="err"><b>這個瀏覽器打不開後台</b>請把 LINE 更新到最新版，或改用 Safari／Chrome 打開<small>'+String(m).replace(/</g,"&lt;")+'</small></div>'}</script>
<script>
const T=new URLSearchParams(location.search).get("t")||"";
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=n=>"NT$"+Number(n||0).toLocaleString();
let D=null,V="home",OF="進行中",OQ="",SP="month",PF="all";
const PN={all:"全部平台",jp:"🗾 日本批發",women:"👗 女裝",daigou:"🛍️ 代購"};
const OP=["待付款","已回報匯款","待確認","已付款","已採購","沒搶到-待退款","已到貨-待收運費"];
const DGS=["待付款","已回報匯款","待確認","已付款","已採購","沒搶到-待退款","已退款","已到貨-待收運費","已出貨","已取消"];
function platCard(k){const L=D.orders.filter(o=>o.plat===k&&o.status!=="已取消"),mo=new Date(Date.now()+8*36e5).toISOString().slice(0,7),M=L.filter(o=>String(o.at).startsWith(mo)),op=L.filter(o=>OP.includes(o.status));return '<div class="row" onclick="PF=\''+k+'\';goOrders(\'進行中\')"><span><b>'+PN[k]+'</b><br><small class="meta">本月 '+M.length+' 筆・'+fmt(M.reduce((a,o)=>a+o.total,0))+'</small></span><b>進行中 '+op.length+' 筆 ›</b></div>'}
// 不管伺服器當機、斷線還是等太久，都會回一個 {ok:false,error}，畫面不會卡在「載入中…」
async function api(p,body,ms){const c=typeof AbortController==="function"?new AbortController():null,k=setTimeout(()=>c&&c.abort(),ms||40000);
  try{const r=await fetch(p,{method:body?"POST":"GET",headers:{"x-admin":T,"content-type":"application/json"},body:body?JSON.stringify(body):undefined,signal:c?c.signal:undefined}),x=await r.text();
    try{const j=JSON.parse(x);if(j&&typeof j==="object")return j}catch(e){}
    const n=(x.match(/error(?: code)?:? *(1\d{3})/i)||[])[1];return {ok:false,lost:true,error:n==="1102"?"伺服器一次處理不完":"伺服器沒有正常回應",detail:"HTTP "+r.status+(n?"／"+n:"")}
  }catch(e){return {ok:false,lost:true,error:e&&e.name==="AbortError"?"等太久沒有回應":"連不上網路",detail:String(e&&e.message||e).slice(0,120)}}
  finally{clearTimeout(k)}}
function toast(t){const d=document.createElement("div");d.className="toast";d.textContent=t;document.body.appendChild(d);setTimeout(()=>d.remove(),3500)}
let SEQ=0;
async function load(){const n=++SEQ,b=$("#rf");b.disabled=true;b.textContent="更新中…";const r=await api("/admin/api/data");if(n!==SEQ)return;b.disabled=false;b.textContent="↻ 更新";
  if(!r.ok){if(D&&!r.link)toast("沒有更新成功："+r.error+"。現在看到的是剛剛的資料");else fail(r);return}
  $("#nav").hidden=false;D=r;render();pics()}
function fail(r){$("#nav").hidden=true;$("#m").innerHTML='<div class="err"><b>'+(r.link?"需要重新取得連結":"後台暫時打不開")+'</b>'+esc(r.error||"系統暫時出錯")+(r.link?'':'<br><button class="btn dark" id="again">再試一次</button><small>一直不行的話，把這個畫面截圖給 Claude<br>'+esc(r.detail||"")+'</small>')+'</div>';if(!r.link)$("#again").onclick=()=>{$("#m").innerHTML='<div class="err">載入中…</div>';load()}}
// 沒收到結果時不能說「完成」：可能已經執行、也可能沒有，請老闆先看更新後的畫面
const said=r=>r.lost?"沒有收到結果："+r.error+"。先看更新後的畫面有沒有改到，再決定要不要重按":r.result||r.error||"完成";
async function cmd(text,reload=true){const r=await api("/admin/api/cmd",{text},90000);toast(said(r));if(reload)await load();return r}
// 商品照片：訂單沒存照片的，後台打開之後才補上
const PIC={},pk=k=>k?k.join("|"):"",img=(l,css)=>{const u=l.img||PIC[pk(l.ik)]||"";return u||l.ik?'<img '+(u?'src="'+esc(u)+'"':'hidden data-ik="'+esc(pk(l.ik))+'"')+' loading="lazy" style="'+css+'">':''};
async function pics(){const P=D.pools||{},want={};[].concat(D.orders.flatMap(o=>o.lines),(P.list||[]).flatMap(p=>p.items),(P.ready||[]).flatMap(p=>p.items)).forEach(l=>{const k=pk(l.ik);if(k&&!l.img&&PIC[k]===undefined)want[k]=l.ik});
  const ks=Object.keys(want).slice(0,600);if(!ks.length)return;const r=await api("/admin/api/imgs",{keys:ks.map(k=>want[k])});if(!r.ok)return;
  ks.forEach((k,i)=>{PIC[k]=(r.imgs||[])[i]||""});document.querySelectorAll("img[data-ik]").forEach(e=>{const u=PIC[e.dataset.ik];if(u){e.src=u;e.hidden=false}})}
$("#rf").onclick=load;
$("#nav").onclick=e=>{const b=e.target.closest("button");if(!b)return;V=b.dataset.v;document.querySelectorAll("nav button").forEach(x=>x.classList.toggle("on",x===b));render();scrollTo(0,0)};
function render(){try{({home,orders,cust,sales,set,carts,pools})[V]();if(V==="pools"||V==="carts")$("#m").insertAdjacentHTML("afterbegin",dgNote())}
  catch(e){$("#m").innerHTML='<div class="err"><b>這一頁的資料有問題</b>先看其他頁，或按「↻ 更新」<small>把這個畫面截圖給 Claude<br>'+esc(String(e&&e.message||e).slice(0,160))+'</small></div>'}
  if(D.warn&&D.warn.length)$("#m").insertAdjacentHTML("afterbegin",'<div class="warn">⚠️ 這幾項這次沒讀到，數字會少算：'+D.warn.slice(0,8).map(esc).join("、")+(D.warn.length>8?" 等 "+D.warn.length+" 項":"")+'。按「↻ 更新」再試一次</div>')}
function dgNote(){const g=D.dg||{};return '<div class="card"><h3>🛍️ 代購</h3><p class="meta">'+(V==="pools"?'代購不走批發叫貨湊單，這頁只管批發與女裝。':'代購沒有購物車，客人在 /daigou 直接登記下單。')+'代購訂單請到「訂單」選「🛍️ 代購」處理。</p><div class="row" onclick="PF=\'daigou\';goOrders(\'進行中\')"><span>待代買（不限購、已付款）</span><b>'+(g.buy||0)+' 筆 ›</b></div><div class="row" onclick="PF=\'daigou\';goOrders(\'已付款\')"><span>限購款還沒傳資源包</span><b>'+(g.pack||0)+' 筆 ›</b></div><div class="row" onclick="PF=\'daigou\';goOrders(\'沒搶到-待退款\')"><span>沒搶到、待退款</span><b>'+(g.refund||0)+' 筆 ›</b></div><div class="row" onclick="PF=\'daigou\';goOrders(\'已到貨-待收運費\')"><span>已到貨、待收運費</span><b>'+(g.fee||0)+' 筆 ›</b></div></div>'}
function ago(t){const m=Math.floor((Date.now()-t)/6e4);return m<60?m+" 分鐘前":m<1440?Math.floor(m/60)+" 小時前":Math.floor(m/1440)+" 天前"}
function pools(){const P=D.pools||{list:[]},L=(P.list||[]).slice().sort((a,b)=>(a.sg?1:0)-(b.sg?1:0)),R=L.filter(p=>p.ready);
  $("#m").innerHTML='<div class="card"><h3>廠商叫貨進度（門檻 NT$'+(P.need||20000).toLocaleString()+'）</h3><p class="meta">每一筆都標了要跟誰叫：<b>整箱</b>跟原本貨源叫（同廠商一起湊）；<b>少量</b>跟北倉茂叫（每款自己湊，門檻較低）。</p><p class="meta">只算「已付款」還沒向日本叫貨的訂單，以進價計算（人民幣 4,000 元換算，最低 NT$20,000，匯率高時跟著調高）。同一廠商不同 IP／系列、不同客人的訂單都合併計算，先付款先寄。滿門檻會自動 LINE 通知你；叫完貨按「標記已叫貨」，這批訂單會變成一個「批次」（NT$20,000 一個單位），貨備好再到下面按「這批到貨了」。</p>'+(R.length?'<p style="margin:8px 0 0"><b style="color:#b8954a">✅ 可以叫貨：'+R.map(p=>esc(p.m)).join("、")+'</b></p>':'<p class="meta" style="margin-top:8px">目前沒有廠商湊滿</p>')+'</div>'+
  (L.length?L.map(p=>'<div class="card"><div class="row" style="cursor:default"><span><b>'+esc(p.m)+'</b>　<small class="meta">'+p.orders.length+' 筆訂單</small></span><b style="color:'+(p.ready?'#b8954a':'inherit')+'">NT$'+p.nt.toLocaleString()+'／'+(p.need||P.need||20000).toLocaleString()+'</b></div><div style="margin-top:4px"><span style="display:inline-block;font-size:12px;font-weight:700;border-radius:999px;padding:2px 10px;color:#fff;background:'+(p.sg?'#c2410c':'#475569')+'">'+(p.sg?'✨ 跟北倉茂叫（少量）':'📦 跟原本貨源叫（整箱）')+'</span>'+(p.sg?' <small class="meta">週一、週四上午收單・先付 20% 訂金</small>':'')+'</div><div style="height:8px;border-radius:4px;background:#eee;overflow:hidden;margin:6px 0"><div style="height:100%;width:'+Math.min(100,p.pct)+'%;background:'+(p.ready?'#b8954a':'#999')+'"></div></div><div class="meta">'+(p.ready?'已湊滿，可以叫貨':'湊單中 '+p.pct+'%，還差 NT$'+Math.max(0,(p.need||P.need||20000)-p.nt).toLocaleString())+'</div>'+
  '<details style="margin-top:8px"'+(p.ready?' open':'')+'><summary class="meta" style="cursor:pointer">要出貨的訂單（'+p.orders.length+'，依付款先後）／商品（'+p.items.length+' 款）</summary><div style="margin:6px 0">'+p.orders.map((o,i)=>'<div class="meta" style="padding:2px 0">'+(i+1)+'. <b>'+esc(o.id)+'</b>　'+esc(o.name||"")+'　'+esc(o.tier)+'　'+esc((o.at||"").slice(5,16).replace("T"," "))+(o.ans?'　<b style="color:'+(o.ans==="出貨"?'#1f6b33':o.ans==="順延"?'#9e1b1b':'#8a5a00')+'">'+(o.ans==="出貨"?'✅ 確認出貨':o.ans==="順延"?'⏸ 順延':'⏳ 未回覆')+'</b>':'')+'</div>').join("")+'</div>'+
  p.items.map(i=>'<div style="display:flex;gap:8px;align-items:center;padding:4px 0;border-top:1px solid #eee">'+(img(i,"width:44px;height:44px;object-fit:cover;border-radius:6px")||'<span style="width:44px"></span>')+'<span style="flex:1;font-size:13px">'+esc(i.n)+'<br><small class="meta">JAN '+esc(i.jan||"—")+'</small></span><b>×'+i.q+'</b></div>').join("")+'</details>'+
  (!p.ready&&!p.sg?'<button class="btn" style="margin-top:8px" onclick="invite(\''+esc(p.m).replace(/'/g,"")+'\')">📣 提醒買家一起湊</button>':'')+(p.ready?'<button class="btn" style="margin-top:8px" onclick="poDone(\''+esc(p.m).replace(/'/g,"")+'\')">標記已叫貨</button>':'')+'</div>').join(""):'<div class="card"><p class="meta">目前沒有已付款待叫貨的訂單</p></div>')+
  '<div class="card"><h3>📦 批次（每批＝同廠商湊滿 NT$'+(P.need||20000).toLocaleString()+' 叫的一次貨）</h3><p class="meta">貨備好／到貨就按「這批到貨了」。訂單只有這家的商品、或其他廠商也都到了 → 直接進「待出貨」；還有其他廠商沒到 → 系統 LINE 問客人要先寄（付一次 $38）還是等齊再寄。</p></div>'+
  ((P.batches||[]).filter(b=>b.status!=="已到貨"||!b.cost).map(b=>'<div class="card"><div class="row" style="cursor:default"><span><b>'+esc(b.m)+'</b>　<small class="meta">'+esc(b.id)+'・叫貨 '+esc((b.at||"").slice(5,10))+'・'+b.n+' 筆・估 NT$'+(b.nt||0).toLocaleString()+(b.status==="已到貨"?'・已到貨':'')+'</small></span>'+(b.status!=="已到貨"?'<button class="btn" style="background:#161616;color:#fff" onclick="arrB(\''+esc(b.id)+'\')">📦 這批到貨了</button>':'')+'</div><div class="meta" style="display:flex;gap:8px;align-items:center;margin-top:6px"><span style="flex:1">'+(b.cost?'💴 實際成本 <b>NT$'+b.cost.nt.toLocaleString()+'</b>（¥'+Number(b.cost.jpy||0).toLocaleString()+'×'+(b.cost.rate||'?')+(b.cost.ship?'＋運費 $'+b.cost.ship.toLocaleString():'')+'）':'<span style="color:#9e1b1b">還沒填實際進價（淨利先用估算）</span>')+'</span><button class="btn" style="padding:5px 9px;font-size:12px" onclick="costB(\''+esc(b.id)+'\')">'+(b.cost?'改進價':'💴 填實際進價')+'</button></div></div>').join("")||'<div class="card"><p class="meta">目前沒有等到貨的批次</p></div>')+
  '<div class="card"><h3>🚚 待出貨（'+(P.ready||[]).length+'）</h3><p class="meta">已到貨的商品，依付款先後。按「出貨」會把這張訂單已到貨的商品一次寄出（算一次運費），寄出的商品會在訂單裡劃掉。</p></div>'+
  ((P.ready||[]).length?'<div class="card"><h3>📦 批次填賣貨便寄件代碼</h3><p class="meta">1. 按「複製寄件資料」，到 7-11 賣貨便建單（客人填的取貨門市就在資料裡）<br>2. 拿到寄件代碼後，一行一張貼回來：<b>訂單編號 寄件代碼</b>（要收國際運費就加「國際220」）<br>3. 按「全部出貨」，系統會改成已出貨並通知客人</p><button class="btn" onclick="copyShip()">📋 複製寄件資料</button><textarea id="bulkship" rows="5" style="width:100%;margin-top:8px;font-size:14px;padding:8px;border:1px solid #ddd;border-radius:8px" placeholder="'+esc((P.ready||[]).slice(0,2).map(r=>r.id+" E6304567890"+(r===P.ready[0]?"1":"2")).join("\n"))+'"></textarea><button class="btn" style="background:#161616;color:#fff;margin-top:6px" onclick="bulkShip()">🚚 全部出貨</button></div>':'')+
  (P.ready||[]).map(r=>'<div class="card"><div class="row" style="cursor:default"><span><b>'+esc(r.name||"")+'</b>　<small class="meta">'+esc(r.id)+'・'+esc(r.tier)+(r.waiting.length?'・客人選先寄（還在等 '+esc(r.waiting.join("、"))+'）':'')+'</small></span><button class="btn" style="background:#161616;color:#fff" onclick="shipM(\''+r.id+'\',\'已到貨\')">🚚 出貨</button></div><div class="meta">寄：'+esc(r.arrived.join("、"))+'</div>'+r.items.map(i=>'<div style="display:flex;gap:8px;align-items:center;padding:3px 0;border-top:1px solid #eee">'+img(i,"width:36px;height:36px;object-fit:cover;border-radius:6px")+'<span style="flex:1;font-size:13px">'+esc(i.n)+'</span><b>×'+i.q+'</b></div>').join("")+'</div>').join("")+
  ((P.hold||[]).length?'<div class="card"><h3>⏳ 已到貨、留著等齊（'+P.hold.length+'）</h3>'+P.hold.map(r=>'<div class="meta" style="padding:4px 0;border-top:1px solid #eee"><b>'+esc(r.id)+'</b>　'+esc(r.name||"")+'<br>已到：'+esc(r.arrived.join("、"))+'　還在等：'+esc(r.waiting.join("、"))+'　'+(r.choice==="等齊"?'<b>客人選等齊再寄</b>':'<b style="color:#8a5a00">等客人回覆</b>')+' <button class="btn" style="padding:4px 8px;font-size:12px" onclick="shipM(\''+r.id+'\',\'已到貨\')">還是先寄</button></div>').join("")+'</div>':'')}
window.arrB=async b=>{if(!confirm("確定批次 "+b+" 的貨已經備好／到貨？\n會通知需要的客人"))return;await cmd("到貨 "+b)};
window.invite=async m=>{if(!confirm("發 LINE 給全部買家，邀請一起湊 "+m+" ？"))return;await cmd("湊單提醒 "+m)};
window.cartAll=async()=>{if(!confirm("發 LINE 提醒全部購物車客人結帳？"))return;await cmd("購物車提醒 全部")};
window.cartOne=async u=>{await cmd("購物車提醒 "+u)};
window.mergeO=async ids=>{if(!confirm("把這些訂單合併成一張？\n"+ids.replace(/ /g,"、")+"\n\n會併入最早的那張、通知客人，被併入的訂單會移除"))return;await cmd("合併 "+ids)};
window.poDone=
async m=>{if(!confirm("確定 "+m+" 已向日本叫貨？這些訂單會標記為已叫貨"))return;await cmd("叫貨 "+m+" 完成")};
function carts(){const L=D.carts||[];
  $("#m").innerHTML='<div class="card"><h3>購物車還沒結帳（'+L.length+' 位）</h3>'+(L.length?'<button class="btn" style="background:#161616;color:#fff;margin:6px 0 8px" onclick="cartAll()">📣 全部發結帳提醒</button>':'')+'<p class="meta">只記錄用專屬連結進商城的客人。放超過 6 小時沒結帳，機器人會在 11:00～21:00 自動提醒一次（LINE 傳「購物車提醒 關」可以關掉）。</p></div>'+
  (L.length?L.map(c=>'<div class="card"><div class="row" style="cursor:default"><span><b>'+esc(c.name||"（未知）")+'</b>　<small class="meta">'+esc(c.tier==="vip"?"VIP":c.tier==="member"?"一般會員":"非會員")+'・'+ago(c.at)+'更新'+(c.reminded?'・已提醒':'')+'</small></span><b>'+fmt(c.total)+'</b></div>'+c.lines.map(l=>'<div class="meta" style="padding:2px 0">・'+esc(l.n)+' ×'+l.q+'　'+fmt(l.price*l.q)+'</div>').join("")+'<div class="meta" style="margin-top:6px">共 '+c.lines.length+' 款 '+c.qty+' 件</div><button class="btn" style="margin-top:8px" onclick="cartOne(\''+c.uid+'\')">📣 提醒他結帳</button></div>').join(""):'<div class="card"><p class="meta">目前沒有客人的購物車有東西</p></div>')}
function kc(t,v,s){return '<div class="kc"><small>'+t+'</small><b>'+v+'</b>'+(s?'<i>'+s+'</i>':'')+'</div>'}
function home(){const s=D.stats,c=D.counts;const max=Math.max(1,...Object.values(D.daily));
  $("#m").innerHTML='<div class="k">'+kc("今日銷售額",fmt(s.today.rev),"淨利 "+fmt(s.today.profit))+kc("本月銷售額",fmt(s.month.rev),"淨利 "+fmt(s.month.profit))+kc("本月訂單",s.month.n+" 筆",s.month.pcs+" 件")+kc("待處理",OP.reduce((a,k)=>a+(c[k]||0),0)+" 筆","待出貨 "+c["已付款"]+" 筆")+'</div>'+
  ((D.dgMissingList||[]).length?'<div class="card"><h3 style="color:#9e1b1b">⚠️ 代購缺原價</h3>'+D.dgMissingList.map(m=>'<div class="row"><span>'+esc(m.id)+'　'+esc(m.pname)+'</span><b>缺原價</b></div>').join("")+'</div>':'')+'<div class="card"><h3>三個平台</h3>'+platCard("jp")+platCard("women")+platCard("daigou")+'</div>'+'<div class="card"><h3>近 14 天銷售額</h3><div class="bars">'+Object.entries(D.daily).map(([d,v])=>'<div class="bar" title="'+d+' '+fmt(v)+'"><div style="height:'+Math.round(v/max*100)+'%"></div><span>'+d.slice(8)+'</span></div>').join("")+'</div></div>'+
  '<div class="card"><h3>需要處理</h3>'+[["待確認","付款截圖對不上，要人工確認"],["已付款","已付款，等出貨"],["待付款","等客人付款"],["已回報匯款","客人回報後五碼，等截圖"],["沒搶到-待退款","代購沒搶到，要全額退款"],["已採購","代購已搶到，等到貨"],["已到貨-待收運費","代購已到貨，等客人付運費"]].filter(([k])=>["待確認","已付款","待付款","已回報匯款"].includes(k)||(c[k]||0)>0).map(([k,t])=>'<div class="row" onclick="PF=\'all\';goOrders(\''+k+'\')"><span>'+t+'</span><b>'+(c[k]||0)+' 筆 ›</b></div>').join("")+'</div>'}
window.goOrders=f=>{OF=f;V="orders";document.querySelectorAll("nav button").forEach(x=>x.classList.toggle("on",x.dataset.v==="orders"));render()};
const FILTERS=["進行中","待付款","待確認","已付款","已出貨","已取消","全部"];
function orders(){
  const FL=(PF==="jp"||PF==="women")?FILTERS:FILTERS.slice(0,6).concat(["已採購","沒搶到-待退款","已到貨-待收運費","已退款"],["全部"]);
  const list=D.orders.filter(o=>(PF==="all"||o.plat===PF)&&(OF==="全部"||(OF==="進行中"?OP.includes(o.status):o.status===OF))&&(!OQ||(o.id+o.name+o.form.name+o.form.phone+o.lines.map(l=>l.n).join("")).toLowerCase().includes(OQ.toLowerCase())));
  $("#m").innerHTML='<input class="f" id="oq" placeholder="搜尋客人、訂單編號、商品" value="'+esc(OQ)+'"><div class="chips" style="margin-top:8px">'+Object.keys(PN).map(k=>'<button class="chip'+(k===PF?" on":"")+'" data-p="'+k+'">'+PN[k]+'</button>').join("")+'</div><div class="chips" style="margin-top:6px">'+FL.map(f=>'<button class="chip'+(f===OF?" on":"")+'" data-f="'+f+'">'+f+'</button>').join("")+'</div>'+
  '<div class="meta" style="margin-top:8px">共 '+list.length+' 筆　'+fmt(list.reduce((a,o)=>a+o.total,0))+'</div>'+(list.map(ocard).join("")||'<div class="err">沒有訂單</div>');
  $("#oq").oninput=e=>{OQ=e.target.value;clearTimeout(window._t);window._t=setTimeout(()=>{orders();const i=$("#oq");i.focus();i.setSelectionRange(i.value.length,i.value.length)},400)};
  document.querySelectorAll(".chip[data-f]").forEach(b=>b.onclick=()=>{OF=b.dataset.f;orders()});
  document.querySelectorAll(".chip[data-p]").forEach(b=>b.onclick=()=>{PF=b.dataset.p;orders()});
}
function dgProfitLine(o){if(o.profitMissing)return '<div class="meta" style="color:#9e1b1b">淨利：缺原價（請補商品原價）</div>';if(typeof o.profit!=="number")return "";const g=o.dg||{};return '<div class="meta">淨利 '+fmt(o.profit)+(g.mode==="ship"?'（運費補款，代收代付）':g.mode==="self"?'（只收代購費，全額算淨利）':'（實收－原價×下單匯率）')+'</div>'}
function dgcard(o){const g=o.dg||{},i=o.id,v=(s)=>esc(s||"");
  const quick=(["待付款","已回報匯款","待確認"].includes(o.status)?'<button class="dark" onclick="dgPaid(\''+i+'\')">✓ 確認已付款</button>':'')+(["已付款","已採購","已到貨-待收運費"].includes(o.status)?'<button class="dark" onclick="dgShip(\''+i+'\')">🚚 出貨</button>':'')+(o.status!=="已取消"&&o.status!=="已出貨"&&o.status!=="已退款"?'<button onclick="dgCancel(\''+i+'\')">取消訂單</button>':'');
  return '<div class="o" data-id="'+i+'"><div class="hd"><b>'+esc(o.name)+'</b><span class="st s-'+esc(o.status)+'">'+esc(o.status)+'</span></div>'+
  '<div class="meta"><b style="color:#0f6b6b">🛍️ 代購</b>｜'+i+'｜'+esc(o.at)+'｜'+o.qty+' 件｜'+esc(o.pay)+'｜'+(g.mode==="self"?'只收'+esc(g.feeName)+'（有限購）':'收商品全額（代買）')+'</div>'+
  '<div style="font-size:13px;margin-top:4px">'+esc(g.pname)+'</div><div style="font-size:18px;font-weight:700;margin-top:4px">'+fmt(o.total)+'</div>'+dgProfitLine(o)+
  '<div class="sit">狀況：'+esc(o.situation.split("\n")[0])+'</div>'+(o.memo?'<div class="memo">📝 '+esc(o.memo)+'</div>':'')+(g.fee?'<div class="memo">🚚 運費通知：'+esc(g.fee)+'</div>':'')+
  '<details><summary>品項・收件資料・修改</summary>'+o.lines.map(l=>'<div class="it">'+img(l,"width:52px;height:52px;object-fit:cover;border-radius:8px;flex:none")+'<span class="n">'+esc(l.n)+'<br><small style="color:#888">'+fmt(l.price)+' × '+l.q+' = '+fmt(l.sub)+'</small></span></div>').join("")+
  '<div class="meta" style="margin-top:8px;color:#333">收件人：'+esc(o.form.name)+'　'+esc(o.form.phone)+'<br>寄送：'+esc(o.form.ship)+'　'+esc(o.form.addr)+(o.form.note?'<br>備註：'+esc(o.form.note):'')+(o.paid5?'<br>後五碼：'+esc(o.paid5):'')+'</div>'+
  '<label class="l">狀態</label><select class="f" id="dgs-'+i+'">'+DGS.map(s=>'<option'+(s===o.status?' selected':'')+'>'+s+'</option>').join("")+'</select>'+
  '<label class="l">物流單號</label><input class="f" id="dgt-'+i+'" value="'+v(o.track)+'">'+
  '<label class="l">運費通知內容（狀態選「已到貨-待收運費」時會傳給客人）</label><textarea class="f" id="dgf-'+i+'" rows="2">'+v(g.fee)+'</textarea>'+
  '<label class="l">備註</label><input class="f" id="dgm-'+i+'" value="'+v(o.memo)+'">'+
  '<div class="btns"><button onclick="dgSave(\''+i+'\',false)">儲存</button><button class="dark" onclick="dgSave(\''+i+'\',true)">儲存並通知客人</button></div></details>'+
  (quick?'<div class="btns">'+quick+'</div>':'')+'</div>'}
function ocard(o){if(o.plat==="daigou")return dgcard(o);return '<div class="o" data-id="'+o.id+'"><div class="hd"><b>'+esc(o.name)+'</b><span class="st s-'+esc(o.status)+'">'+esc(o.status)+'</span></div>'+
  '<div class="meta">'+(o.plat==="women"?'<b style="color:#8a5a2b">👗 女裝</b>｜':'')+o.id+'｜'+esc(o.at)+'｜'+o.qty+' 件｜'+esc(o.pay)+'｜'+esc(o.tier)+'價</div><div style="font-size:18px;font-weight:700;margin-top:4px">'+fmt(o.total)+'</div>'+
  ((o.mergeWith||[]).length>1?'<div style="margin-top:8px;background:#fff6db;border:1px solid #f0d58a;border-radius:10px;padding:8px 10px;font-size:13px;display:flex;align-items:center;gap:8px"><span style="flex:1">🔗 這位客人有 <b>'+o.mergeWith.length+' 張</b>還沒出貨的訂單（'+o.mergeWith.map(esc).join("、")+'），要合併嗎？</span><button class="btn" style="background:#161616;color:#fff;padding:6px 10px" onclick="mergeO(\''+o.mergeWith.join(" ")+'\')">合併</button></div>':'')+
  '<div class="sit">狀況：'+esc(o.situation.split("\n")[0])+'</div>'+((o.mst||[]).length&&o.status!=="已取消"?'<div style="margin-top:6px">'+o.mst.map(z=>'<div class="meta" style="display:flex;gap:6px;align-items:center;padding:3px 0"><span style="flex:1">🏭 <b>'+esc(z.m)+'</b>：'+esc(z.s)+'</span>'+(z.k!=="sh"&&o.status==="已付款"?'<button class="btn" style="padding:5px 9px;font-size:12px" onclick="shipM(\''+o.id+'\',\''+esc(z.m).replace(/'/g,"")+'\')">🚚 這家已出貨</button>':'')+'</div>').join("")+'</div>':'')+(o.shipDue||o.intlPend?'<div class="memo">🚚 已出貨運費要收 NT$'+o.shipDue.toLocaleString()+(o.intlPend?'　<b style="color:#9e1b1b">國際運費待填</b> <button class="btn" style="padding:4px 8px;font-size:12px" onclick="intlFee(\''+o.id+'\')">填國際運費</button>':'')+'</div>':'')+(o.memo?'<div class="memo">📝 '+esc(o.memo)+'</div>':'')+(o.diff?'<div class="diff" style="display:flex;gap:8px;align-items:center"><span style="flex:1">'+esc(o.diff)+'</span><button class="btn" style="padding:5px 9px;font-size:12px" onclick="cmd(\''+o.id+' 差額已處理\')">✅ 已處理</button></div>':'')+
  '<details><summary>品項・收件資料・修改</summary>'+o.lines.map((l,i)=>'<div class="it">'+img(l,"width:52px;height:52px;object-fit:cover;border-radius:8px;flex:none")+'<span class="n"'+(l.sh?' style="color:#999"':'')+'>'+(l.sh?'✅ <s>'+esc(l.n)+'</s> 已出貨':esc(l.n))+'<br><small style="color:#888">'+fmt(l.price)+' × '+l.q+' = '+fmt(l.sub)+'</small></span><input type="number" min="0" value="'+l.q+'" data-i="'+i+'"><button class="btn" onclick="setQ(\''+o.id+'\','+i+',this)">改</button></div>').join("")+
  '<div class="meta" style="margin-top:8px;color:#333">收件人：'+esc(o.form.name)+'　'+esc(o.form.phone)+'<br>寄送：'+esc(o.form.ship)+'　'+esc(o.form.addr)+(o.form.note?'<br>備註：'+esc(o.form.note):'')+(o.paid5?'<br>後五碼：'+esc(o.paid5):'')+(o.track?'<br>物流單號：'+esc(o.track):'')+'</div>'+
  (o.notes.length?'<div class="meta" style="color:#8c2a1f;margin-top:6px">'+o.notes.map(esc).join("<br>")+'</div>':'')+
  '<div class="btns"><button onclick="addItem(\''+o.id+'\')">＋ 加商品</button><button onclick="memo(\''+o.id+'\')">📝 備註</button><button class="del" onclick="delO(\''+o.id+'\')">🗑 刪除訂單</button></div></details>'+
  '<div class="btns">'+(o.status!=="已取消"&&o.status!=="已出貨"?'<button onclick="editO(\''+o.id+'\')">✏️ 改數量</button>':'')+(["待付款","已回報匯款","待確認"].includes(o.status)?'<button class="dark" onclick="st(\''+o.id+'\',\'已付款\')">✓ 確認已付款</button>':'')+(o.status==="已付款"?(o.memOnly?'<button class="dark" onclick="cmd(\''+o.id+' 分批出貨 全部\')">✓ 會員費・標記完成</button>':'<button class="dark" onclick="ship(\''+o.id+'\')">🚚 出貨</button>'):'')+(o.status!=="已取消"&&o.status!=="已出貨"?'<button onclick="st(\''+o.id+'\',\'取消\')">取消訂單</button>':'')+'</div></div>'}
const ord=id=>D.orders.find(o=>o.id===id);
window.dgSet=async(id,patch,notify)=>{const r=await fetch("/daigou/admin/api/order",{method:"POST",headers:{"x-admin":T,"content-type":"application/json"},body:JSON.stringify(Object.assign({id:id,notify:!!notify},patch))}).then(x=>x.json()).catch(()=>({ok:false,error:"網路錯誤"}));toast(r.ok?(r.sent?"已更新，並通知客人":"已更新"):(r.error||"更新失敗"));if(r.ok)await load()};
window.dgPaid=async id=>{if(!confirm("確認 "+id+" 已收到款項？會通知客人"))return;await dgSet(id,{status:"已付款"},true)};
window.dgShip=async id=>{const t=prompt("7-11 賣貨便物流單號（可空白）",ord(id).track||"");if(t===null)return;await dgSet(id,{status:"已出貨",track:t},true)};
window.dgCancel=async id=>{if(!confirm("確定取消 "+id+"？"))return;await dgSet(id,{status:"已取消"},false)};
window.dgSave=async(id,notify)=>{const g=k=>document.getElementById(k+"-"+id).value;if(notify&&!confirm("儲存後會依狀態傳 LINE 通知客人，確定？"))return;await dgSet(id,{status:g("dgs"),track:g("dgt"),fee:g("dgf"),memo:g("dgm")},notify)};
window.st=async(id,s)=>{if(s==="取消"&&!confirm("確定取消 "+id+"？會通知客人"))return;await cmd(id+" "+s)};
window.shipM=async(id,m)=>{const t=prompt(m+" 的商品已出貨\n7-11 賣貨便寄件代碼（可空白）","");if(t===null)return;const v=prompt("這次國際運費要收多少？（NT$，每公斤 $300，未滿 5 公斤每公斤 $400）\n客人有國際運費券會自動折抵；還不知道可空白，之後再填","");if(v===null)return;await cmd(id+" 分批出貨 "+m+(t?" "+t:"")+(v&&Number(v)>0?" 國際"+Math.round(Number(v)):""))};
window.intlFee=async id=>{const v=prompt("國際運費金額（NT$）","");if(!v||!(Number(v)>=0))return;await cmd(id+" 國際運費 "+Math.round(Number(v)))};
window.ship=async id=>shipM(id,"全部");
window.copyShip=async()=>{const R=(D.pools&&D.pools.ready)||[];const ords=D.orders||[];const t=R.map(r=>{const o=ords.find(x=>x.id===r.id)||{};const f=o.form||{};return [r.id,f.name||r.name||"",f.phone||"",f.ship||"",f.addr||"",r.items.reduce((a,i)=>a+(i.q||0),0)+"件"].join("\t")}).join("\n");try{await navigator.clipboard.writeText(t);toast("已複製 "+R.length+" 筆寄件資料")}catch(e){const a=document.getElementById("bulkship");a.value=t;a.select();toast("請長按複製")}};
window.bulkShip=async()=>{const v=document.getElementById("bulkship").value.trim();if(!v)return toast("先貼上「訂單編號 代碼」");if(!confirm("確定把這 "+v.split(/\n+/).filter(Boolean).length+" 筆標記出貨並通知客人？"))return;const r=await cmd("批次出貨\n"+v);alert(said(r))};
window.costB=async id=>{const j=prompt("這批實際付給廠商多少日圓？（含稅總額，例如 93291）","");if(!j)return;const r=prompt("付款時的匯率（空白＝用今天的台銀牌告）","");if(r===null)return;const s=prompt("國際運費＋其他費用（NT$，沒有就空白）","");if(s===null)return;await cmd("進價 "+id+" ¥"+j.replace(/[^0-9]/g,"")+(r&&Number(r)>0?" 匯率"+Number(r):"")+(s&&Number(s)>0?" 運費"+Math.round(Number(s)):""))};
window.memo=async id=>{const t=prompt("備註（空白＝清除）",ord(id).memo||"");if(t===null)return;await cmd(id+" 備註 "+t)};
window.delO=async id=>{if(!confirm("確定刪除訂單 "+id+"？刪除後無法復原"))return;await cmd("刪除 "+id)};
window.setQ=async(id,i,btn)=>{const q=Math.floor(Number(btn.previousElementSibling.value));if(!(q>=0))return;const l=ord(id).lines[i];if(q===l.q)return toast("數量沒有變");if(q===0&&!confirm("數量 0 會把「"+l.n+"」從訂單移除，確定？"))return;await cmd(id+" #"+(i+1)+" 改 "+q)};
window.editO=id=>{const d=document.querySelector('.o[data-id="'+id+'"] details');if(d){d.open=true;d.scrollIntoView({behavior:"smooth",block:"start"})}};
window.addItem=async id=>{const k=prompt("輸入 JAN 碼或商品名稱");if(!k)return;const q=prompt("數量","1");if(!q)return;await cmd(id+" 加 "+k+" "+q)};
function cust(){const L=D.customers;
  $("#m").innerHTML='<input class="f" id="cq" placeholder="搜尋客人">'+'<div id="cl"></div>';
  const draw=q=>{$("#cl").innerHTML=L.filter(c=>!q||c.name.includes(q)).slice(0,200).map(c=>'<div class="cu"><div class="n"><b>'+esc(c.name)+'</b><small>'+c.orders+' 筆訂單｜消費 '+fmt(c.spent)+(c.last?'｜最近 '+esc(c.last.slice(0,10)):'')+(c.until?'｜會員到 '+esc(c.until):'')+'</small></div><select data-u="'+c.uid+'">'+[["none","非會員"],["member","一般會員"],["vip","VIP 會員"]].map(([v,t])=>'<option value="'+v+'"'+(c.tier===v?" selected":"")+'>'+t+'</option>').join("")+'</select></div>').join("")||'<div class="err">還沒有客人</div>';
    document.querySelectorAll("select[data-u]").forEach(s=>s.onchange=async()=>{const c=L.find(x=>x.uid===s.dataset.u),r=await api("/admin/api/tier",{uid:s.dataset.u,tier:s.value});toast(r.ok?r.result||"完成":"沒有改成功："+(r.error||"請再試一次"));if(r.ok){if(c)c.tier=s.value}else if(c)s.value=c.tier})};
  draw("");$("#cq").oninput=e=>draw(e.target.value.trim())}
function sales(){const P={today:"今天",week:"本週",month:"本月",all:"累計"};const s=D.stats[SP];
  $("#m").innerHTML='<div class="seg">'+Object.entries(P).map(([k,t])=>'<button class="'+(k===SP?"on":"")+'" data-p="'+k+'">'+t+'</button>').join("")+'</div>'+
  '<div class="k" style="margin-top:12px">'+kc("銷售額",fmt(s.rev))+kc("淨利",fmt(s.profit),(s.rev-(s.shipRev||0))?"毛利率 "+Math.round(s.profit/(s.rev-(s.shipRev||0))*100)+"%":"")+kc("已付款訂單",s.n+" 筆")+kc("銷售件數",s.pcs+" 件")+'</div>'+(s.dgN?'<div class="card"><h3>🛍️ 其中代購</h3><div class="row"><span>代購已付款訂單</span><b>'+s.dgN+' 筆　'+fmt(s.dgRev)+'</b></div><div class="row"><span>代購淨利</span><b>'+fmt(s.dgProfit||0)+'</b></div>'+(s.dgMissing?'<div class="row"><span style="color:#9e1b1b">缺原價、未計入淨利</span><b>'+s.dgMissing+' 筆</b></div>':'')+'</div>':'')+
  (D.members?'<div class="card"><h3>👑 會員方案</h3><div class="row"><span>VIP NT$1,000｜本月 '+D.members.vip.m+' 份</span><b>'+fmt(D.members.vip.mamt)+'</b></div><div class="row"><span>一般 NT$100｜本月 '+D.members.member.m+' 份</span><b>'+fmt(D.members.member.mamt)+'</b></div><div class="row"><span>累計賣出 VIP '+D.members.vip.q+' 份・一般 '+D.members.member.q+' 份</span><b>'+fmt(D.members.vip.amt+D.members.member.amt)+'</b></div><div class="row"><span>目前有效會員</span><b>VIP '+D.members.active.vip+'｜一般 '+D.members.active.member+'</b></div></div>':'')+
  '<div class="card"><h3>本月品項銷量</h3>'+(D.top.map((t,i)=>'<div class="row"><span>'+(i+1)+'. '+esc(t.n)+'</span><b style="white-space:nowrap">×'+t.q+'　'+fmt(t.amt)+'</b></div>').join("")||'<div class="meta">還沒有銷售</div>')+'</div>'+
  '<p class="meta" style="margin-top:10px">淨利＝售價－成本：已在「叫貨」頁填實際進價的批次用實際成本（含運費），其他用報價公式估算；未扣收款手續費；會員費全額算淨利。只統計已付款／已出貨的線上訂單；代購也計入淨利：限購款（只收代購費）＝收到的代購費全額；代買款（收商品全額）＝實收－商品原價×下單當時匯率×件數；運費補款為代收代付，淨利 0；缺原價的代購訂單不計入並標示「缺原價」。</p>';
  document.querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{SP=b.dataset.p;sales()})}
function set(){const S=D.settings;if(!S){$("#m").innerHTML='<div class="err"><b>設定這次沒讀到</b>按「↻ 更新」再試一次</div>';return}
  $("#m").innerHTML='<div class="card"><h3>🏦 轉帳資料</h3><p style="margin:0 0 8px;font-size:13px">新訂單只收 LINE Pay。這裡留給以前選轉帳、還沒付完的訂單。</p><textarea class="f" id="bank" rows="4">'+esc(S.bank)+'</textarea><button class="btn dark" style="margin-top:8px" id="sb">儲存</button></div>'+
  '<div class="card"><h3>💚 LINE Pay 資料</h3><textarea class="f" id="lp" rows="3">'+esc(S.linepay)+'</textarea><button class="btn dark" style="margin-top:8px" id="sl">儲存</button></div>'+
  '<div class="card"><h3>📢 公告（客人點「商品動態」會看到）</h3>'+(S.news.map((n,i)=>'<div class="row"><span>'+esc(n.d)+'　'+esc(n.t)+'</span><button class="btn" onclick="delNews('+(i+1)+')">刪</button></div>').join("")||'<div class="meta">目前沒有公告</div>')+
  '<textarea class="f" id="nw" rows="2" placeholder="新增公告內容" style="margin-top:8px"></textarea><button class="btn dark" style="margin-top:8px" id="sn">發布公告</button></div>'+
  '<div class="card"><h3>🔒 進價</h3><div id="ct"><div class="meta">讀取中…</div></div></div>';
  api("/admin/api/cost").then(r=>{const b=$("#ct");if(!b)return;const N=n=>Number(n).toLocaleString();
    b.innerHTML='<p style="font-size:14px;line-height:1.7">'+(!r.ok?"這次沒讀到，按「↻ 更新」再試一次。":!r.open?"現在讀不到進價：淨利和湊單進度會不準。":r.plain?"還有 "+N(r.plain)+" 款沒收好。把這一句貼給 Claude 處理：「商品檔還沒收好」":N(r.open)+" 款的進價都收好了，只有這裡看得到。")+'</p>'+
      (r.notes?'<details><summary>計價規則</summary><p class="meta" style="white-space:pre-wrap">'+esc(r.notes)+'</p></details>':"")+
      (r.open?'<a class="btn dark" style="display:inline-flex;align-items:center;min-height:44px;margin-top:10px;text-decoration:none" href="/admin/api/cost.csv?t='+encodeURIComponent(T)+'&openExternalBrowser=1">下載進價表</a><p class="meta" style="margin-top:8px">這張表有全部的進價，自己留著就好，不要轉傳。</p>':"")});
  $("#sb").onclick=()=>cmd("轉帳資料\n"+$("#bank").value);$("#sl").onclick=()=>cmd("LINE Pay資料\n"+$("#lp").value);
  $("#sn").onclick=()=>{const v=$("#nw").value.trim();if(v)cmd("公告 "+v)}}
window.delNews=n=>{if(confirm("刪除這則公告？"))cmd("刪除公告 "+n)};
if(!T)$("#m").innerHTML='<div class="err">請在 LINE 傳「後台」取得專屬連結</div>';else load();
</script>${brandMotion}</body></html>`;
