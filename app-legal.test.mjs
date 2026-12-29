// 隱私權政策：寫在網頁上的，要跟程式真的做的一樣。改了保存多久、多接一家服務，這裡會擋下來，提醒去改 app-legal.js
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LEGAL, legal, legalHtml } from "./app-legal.js";
import { serveApp } from "./app-live.js";
import { BOTS } from "./app-bots.js";
import { privacySay, settingsRows, LAW } from "./app/js/data/who.js";
import { SET } from "./app/js/console/cset.js";
import { LINE_ID } from "./app/js/shop/lineapp.js";
import { helpBook } from "./app/js/shop/help.js";
import { toHant } from "./app/js/core/hant.js";

const src = Object.fromEntries(["worker", "shop", "daigou", "women", "admin", "app-live", "app-mall", "app-wish", "app-bag", "app-who", "app-inbox", "app-bots", "who-id"].map((n) => [n, readFileSync(new URL(`./${n}.js`, import.meta.url), "utf8")]));
const text = (html) => html.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
/** 中文的那一半、英文的那一半：少寫一邊也要擋下來 */
const halves = (kind) => { const [zh, en] = text(legalHtml(kind)).split("Privacy policy (English summary)"); return [zh, en]; };
/** 程式裡把 key 開頭的東西存起來的每一行，寫的是幾天 */
const daysIn = (file, key) => src[file].split("\n").filter((l) => /\b(?:put|save)\(/.test(l) && (l.includes(`"${key}"`) || l.includes("`" + key))).map((l) => {
  const at = l.indexOf(key), m = /expirationTtl:\s*([\d_]+)(?:\s*\*\s*(86400))?/.exec(l.slice(at)); return m ? (m[2] ? Number(m[1]) : Number(m[1]) / 86400) : null;
}).filter((n) => n !== null);

test("每一頁都打得開：正常的網頁，HEAD 也可以；別的網址不受影響", async () => {
  const env = { ASSETS: { fetch: async () => new Response("<html lang=x><title>app</title></html>", { headers: { "content-type": "text/html" } }) } };
  for (const [kind, title, page = "privacy"] of [["app", "ZOARÉ 商城 隱私權政策"], ["desk", "QBI bot 隱私權政策"], ["app", "ZOARÉ 商城 客服", "support"]]) for (const tail of ["", "/"]) {
    const r = await serveApp(new Request(`https://x.example/${kind}/${page}${tail}`), env), t = await r.text();
    assert.equal(r.status, 200); assert.match(r.headers.get("content-type"), /^text\/html; charset=utf-8$/); assert.ok(t.startsWith("<!doctype html>")); assert.ok(t.includes(`<h1>${title}</h1>`)); assert.ok(t.includes(LEGAL.at));
    const h = await serveApp(new Request(`https://x.example/${kind}/${page}${tail}`, { method: "HEAD" }), env); assert.equal(h.status, 200); assert.equal(await h.text(), "");
  }
  for (const p of ["/privacy2", "/privacy/x", "/", "/index.html", "/js/privacy", "/support/x", "/constructor", "/toString"]) assert.equal(legal("app", p), null, p);
  assert.equal(legal("desk", "/support"), null, "QBI bot 是自己人用的，沒有客服頁");
  assert.match(await (await serveApp(new Request("https://x.example/app/"), env)).text(), /<title>app<\/title>/);
});

test("上面寫的每一個天數，都是程式真的存的天數", () => {
  const D = LEGAL.days, all = (files, key) => files.flatMap((f) => daysIn(f, key));
  const same = (got, want, name) => { assert.ok(got.length, `${name}：程式裡找不到`); assert.deepEqual([...new Set(got)], [want], name); };
  same(all(["shop"], "o:"), D.order, "批發、女裝訂單"); same(all(["daigou"], "o:"), D.daigou, "代購訂單");
  for (const f of ["app-live", "app-who"]) assert.ok(new RegExp(`daigou" \\? ${D.daigou} : ${D.order}\\) \\* 86400`).test(src[f]), f);
  same(all(["shop"], "ct:"), D.cart, "購物車"); same(all(["app-wish"], "wsp:"), D.wishPic, "許願的照片"); same(all(["app-mall"], "ml:"), D.mall, "我的商城"); same(all(["app-mall"], "mlp:"), D.mall, "商城的照片");
  assert.ok(new RegExp(`ORDER_DAYS = ${D.mallOrder}\\b`).test(src["app-mall"]), "從商城下的單"); assert.ok(src["app-who"].includes(`NAME_DAYS = ${D.name};`)); same(all(["shop"], "wn:"), D.name, "名字");
  same(all(["worker"], "s:"), D.talk, "LINE 最近幾句"); same(all(["worker"], "iq:"), D.asked, "問過什麼"); same(all(["worker"], "tg:"), D.tags, "問過哪些系列");
  assert.ok(src.shop.includes(`(until - Date.now()) / 1000) + ${D.tier} * 86400)`), "會員等級");
  assert.equal(BOTS.keep, D.job); assert.deepEqual([...new Set([...src["app-bots"].matchAll(/put\(env, D\([^\n]*?\}, (\d+), now\)/g)].map((m) => Number(m[1])))], [D.row], "每天自動做的");
  const shown = text(legalHtml("app")); for (const n of [D.order, D.daigou, D.cart, D.tier, D.wishPic, D.mall, D.mallOrder, D.note, D.name, D.asked, D.tags, D.move]) assert.ok(shown.includes(`${n} 天`), String(n));
  const own = text(legalHtml("desk")); for (const n of [D.job, D.row]) assert.ok(own.includes(`${n} 天`), String(n));
});

test("兩頁從頭到尾（中文、英文）和 app 裡的重點，都沒有漏換的記號、壞掉的數字；英文那一半寫的天數也是程式真的存的", () => {
  const D = LEGAL.days, broken = /\$\{|\bundefined\b|\bNaN\b|\[object|\bnull\b/;
  for (const kind of ["app", "desk"]) {
    assert.ok(!broken.test(legalHtml(kind)), `${kind} 整頁：${legalHtml(kind).match(broken)}`);
    const [zh, en] = halves(kind); assert.ok(zh.length > 300 && en.length > 300, `${kind}：中文、英文都要有`);
    for (const [, n] of en.matchAll(/(\d+)\s+days?\b/g)) assert.ok([...Object.values(D), LEGAL.answer].includes(Number(n)), `${kind} 英文寫 ${n} 天，程式裡沒有這個天數`);
  }
  for (const live of [true, false]) assert.ok(!broken.test(JSON.stringify(privacySay(live))), "商城 app 裡的重點"); assert.ok(!broken.test(JSON.stringify(SET.law)), "QBI bot 設定裡的連結");
  const [, shop] = halves("app"), [, desk] = halves("desk");
  for (const n of [D.order, D.daigou, D.cart, D.mallOrder, D.note, D.name]) assert.ok(shop.includes(`${n} days`), `商城英文少了 ${n} 天`);
  assert.ok(new RegExp(`within\\s+${LEGAL.answer}\\s+days`).test(shop), "幾天內回覆");
  assert.ok(desk.includes(`for up to ${D.move} days`), "搬到手機的暫存"); assert.ok(desk.includes(`for ${D.job} days`), "AI 做完的結果");
});

test("資料會到哪些地方：程式連出去的每一家，政策裡都有寫；新接一家要先來這裡", () => {
  // 右邊是政策裡的名字；null＝不會帶客人的資料（匯率、老闆自己帳號的貼文、宣傳文案）
  const KNOWN = { "api.anthropic.com": "Anthropic", "api.line.me": "LINE", "api-data.line.me": "LINE", "access.line.me": "LINE", "liff.line.me": "LINE", "line.me": "LINE", "accounts.google.com": "Google", "www.googleapis.com": "Google", "appleid.apple.com": "Apple",
    "api.openai.com": null, "graph.threads.net": null, "threads.com": null, "www.threads.com": null, "rate.bot.com.tw": null, "raw.githubusercontent.com": "GitHub" };
  const hosts = new Set(), both = halves("app"), says = (name, why = name) => both.forEach((t, i) => assert.ok(t.includes(name), `${i ? "英文" : "中文"}的沒有寫：${why}`));
  for (const s of Object.values(src)) for (const m of s.matchAll(/(?:fetch\(|Response\.redirect\(|\bgo\(|KEYS_AT|certs|jwks|keys:?\s)[^\n]{0,60}?["'`]https:\/\/([a-z0-9.-]+)\//g)) hosts.add(m[1]);
  assert.ok(hosts.has("api.anthropic.com") && hosts.has("api.line.me"), [...hosts].join(" "));
  for (const h of hosts) { assert.ok(h in KNOWN, `多接了一家：${h}，會帶客人的資料就要寫進 app-legal.js`); if (KNOWN[h]) says(KNOWN[h], h); }
  if (src.worker.includes("GROK_CS_WEBHOOK_URL")) says("Grok Bot", "客人的 LINE 訊息會轉給客服 bot");
  says("Cloudflare"); assert.ok(both[0].includes("賣貨便") && both[1].includes("7-ELEVEN"));
});

test("app 裡的重點跟整頁說的一樣；連結、LINE 都對；沒有簡體字、沒有內部的字", () => {
  const rows = privacySay(true).rows.map((r) => r.join("")).join(""), D = LEGAL.days;
  assert.ok(rows.includes(`${D.order} 天`) && rows.includes(`代購 ${D.daigou} 天`)); assert.equal(LAW.path, "/app/privacy"); assert.equal(SET.law[1], "/desk/privacy");
  assert.ok(legal("app", LAW.path.replace("/app", ""))); assert.ok(legal("desk", SET.law[1].replace("/desk", "")));
  assert.equal(LEGAL.line, `https://line.me/R/ti/p/${encodeURIComponent(LINE_ID)}`); assert.match(LEGAL.at, /^\d{4}-\d\d-\d\d$/);
  for (const kind of ["app", "desk"]) {
    const [t, en] = halves(kind); assert.ok(en.length > 300, kind);
    assert.equal(toHant(t), t, kind); assert.doesNotMatch(t, /undefined|NaN|\[object|進價|廠商|品番|KV|TTL|uid|worker/i);
  }
  for (const live of [true, false]) assert.deepEqual(Object.keys(privacySay(live)), ["title", "need", "lead", "rows"]); assert.equal(privacySay(true).need, ""); assert.ok(privacySay(false).need);
});

test("客服頁：真的找得到我們；說的規矩跟 app 裡「怎麼買」「我的」一樣；中英文都有，沒有簡體字和內部的字", () => {
  const html = legalHtml("app", "support"), [zh, en] = text(html).split("Support (English summary)"), book = helpBook();
  assert.ok(html.includes(`href="${LEGAL.line}"`) && html.includes('href="/app/privacy"')); for (const half of [zh, en]) assert.ok(half.includes(LINE_ID), "兩種話都寫得出 LINE ID");
  if (LEGAL.mail) for (const half of [zh, en]) assert.ok(half.includes(LEGAL.mail)); else assert.doesNotMatch(html, /電子信箱|e-mail/, "還沒決定信箱：不留空的一格");
  assert.ok(zh.includes("收到 3 天內") && book.defect[0][0] === "收到 3 天內說" && /within 3 days/.test(en)); const ways = book.pay.rows[0][0]; assert.ok(ways === "LINE Pay" && zh.includes(ways) && /LINE Pay/.test(en), "怎麼付：只有 LINE Pay"); assert.doesNotMatch(html, /轉帳|匯款|bank transfer/, "以前的付法不再寫");
  assert.ok(zh.includes("湊滿叫貨後約 2–3 週") && book.pool.rows.some(([a, b]) => a.startsWith("湊滿叫貨後") && b === "約 2–3 週")); assert.ok(zh.includes("付款後約 1–2 週") && JSON.stringify(book.stock).includes("付款後約 1–2 週"));
  const mine = settingsRows({ live: true }).map((r) => r.title); assert.ok(mine.includes("刪除帳號") && mine.at(-1) === "刪除帳號" && zh.includes("最下面按「刪除帳號」")); assert.ok(en.includes("刪除帳號 (Delete account)"));
  assert.equal(toHant(zh), zh); assert.doesNotMatch(zh, /undefined|NaN|\[object|進價|廠商|品番|KV|TTL|uid|worker/i); assert.ok(zh.length > 300 && en.length > 300); assert.doesNotMatch(html, /\$\{|\bnull\b/);
});
