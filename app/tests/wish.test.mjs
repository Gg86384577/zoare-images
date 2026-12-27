// 許願（客人這一邊）：先問數量和時間、再問想要什麼；示範版的上限跟正式版一樣；回覆看過了就不再提醒
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ready, NOW, HOUR, DAY, ROOT, FORBIDDEN, SIMPLIFIED } from "./helpers.mjs";
import { listItems, getItem } from "../js/data/catalog.js";
import * as R from "../js/data/wishrules.js";
import * as W from "../js/data/wish.js";

await ready();
const GOOD = { zone: "jp", from: "jp", text: "吉伊卡哇 冬季限定 毛絨吊飾", qty: "30", when: "week", link: "", pic: "" };
const fresh = () => { W.useWishRemote(null); W.wishes.reset(); };
const fails = async (draft, field, re, now = NOW) => { await assert.rejects(() => W.sendWish(draft, now), (e) => { assert.equal(e.known, true); if (field) assert.equal(e.field, field); assert.match(e.message, re); return true; }); };

test("老闆 12/24：先問「大概想批幾個」「預計什麼時候訂」，兩題都要答才送得出去；再問想要什麼", () => {
  // 什麼都沒填：先擋數量，再擋時間，最後才是想要什麼（跟畫面由上到下一樣）
  assert.deepEqual(R.checkWish({ zone: "jp" }), { ok: false, field: "qty", error: "請填大概想批幾個" });
  assert.deepEqual(R.checkWish({ zone: "jp", text: GOOD.text }), { ok: false, field: "qty", error: "請填大概想批幾個" }, "寫了想要什麼，沒填數量一樣不行");
  assert.deepEqual(R.checkWish({ zone: "jp", qty: "30" }), { ok: false, field: "when", error: "請選預計什麼時候訂" });
  assert.deepEqual(R.checkWish({ zone: "jp", qty: "30", text: GOOD.text }), { ok: false, field: "when", error: "請選預計什麼時候訂" });
  assert.deepEqual(R.checkWish({ zone: "jp", qty: "30", when: "week" }), { ok: false, field: "text", error: "請寫想要的商品（品名、IP、款式都可以）" });
  assert.deepEqual(R.checkWish(GOOD), { ok: true, wish: { zone: "jp", from: "", text: GOOD.text, qty: 30, when: "week", link: "" } });
  // 代購問「想買幾個」，其他問「想批幾個」
  assert.equal(R.checkWish({ zone: "daigou" }).error, "請填大概想買幾個"); assert.equal(R.checkWish({ zone: "women" }).error, "請填大概想批幾個");
  assert.equal(R.qtyAsk("daigou"), "大概想買幾個？"); assert.equal(R.qtyAsk("jp"), "大概想批幾個？"); assert.equal(R.qtyAsk("women"), "大概想批幾個？");
  // 數量：1～9999 的整數。0、負的、小數、亂打的字、空白都不算
  for (const q of ["", " ", "0", "-3", "1.5", "abc", "10000", "３０個", null, undefined, 0, -1, 2.5, NaN, Infinity, [], {}, true]) assert.equal(R.checkWish({ ...GOOD, qty: q }).field, "qty", `數量 ${JSON.stringify(q)}`);
  for (const [q, n] of [["1", 1], ["9999", 9999], [" 12 ", 12], [6, 6], ["007", 7]]) assert.equal(R.checkWish({ ...GOOD, qty: q }).wish.qty, n);
  // 時間：只收這五個
  assert.deepEqual(R.WISH_WHEN.map((x) => x[0]), ["now", "week", "month", "later", "unsure"]);
  for (const w of R.WISH_WHEN) assert.equal(R.checkWish({ ...GOOD, when: w[0] }).ok, true);
  for (const w of ["", "soon", "一週內", null, 3, "Week"]) assert.equal(R.checkWish({ ...GOOD, when: w }).field, "when", `時間 ${JSON.stringify(w)}`);
  // 哪一區：一定要是三區之一；哪一國只有代購才記
  for (const z of ["", "tw", "dg", null, undefined, 1]) assert.equal(R.checkWish({ ...GOOD, zone: z }).field, "zone");
  assert.equal(R.checkWish({ ...GOOD, zone: "daigou", from: "kr" }).wish.from, "kr"); assert.equal(R.checkWish({ ...GOOD, zone: "daigou", from: "us" }).wish.from, "");
  assert.equal(R.checkWish({ ...GOOD, zone: "women", from: "kr" }).wish.from, "", "批發不記哪一國");
  assert.deepEqual(R.WISH_ZONES, [["jp", "IP批發"], ["women", "女裝批發"], ["daigou", "各國代購"]], "三區的名字、順序跟 LINE 選單一樣");
});

test("想要什麼、連結：太短、太長、怪字、不是網址的都擋；收進來的字整理乾淨", () => {
  for (const t of ["", " ", "a", "　貓　", "\n\n", null, undefined, 5, {}]) assert.equal(R.checkWish({ ...GOOD, text: t }).field, "text", `字 ${JSON.stringify(t)}`);
  assert.equal(R.checkWish({ ...GOOD, text: "貓".repeat(200) }).ok, true); assert.deepEqual(R.checkWish({ ...GOOD, text: "貓".repeat(201) }), { ok: false, field: "text", error: "最多 200 個字" });
  assert.equal(R.checkWish({ ...GOOD, text: "  庫洛米\u200b 吊飾\u0000\n\n\n粉色  " }).wish.text, "庫洛米 吊飾\n粉色", "看不到的控制字元拿掉、空行收成一行、頭尾空白拿掉");
  for (const [l, want] of [["", ""], ["  ", ""], ["example.com/a?b=1", "https://example.com/a?b=1"], ["HTTP://Example.com", "http://example.com/"], ["https://shop.example/商品/1", "https://shop.example/%E5%95%86%E5%93%81/1"], ["https://www.instagram.com/p/abc/", "https://www.instagram.com/p/abc/"], ["https://exa mple.com/a\nb", "https://example.com/ab"]])
    assert.equal(R.checkWish({ ...GOOD, link: l }).wish.link, want, `連結 ${l}`);
  for (const l of ["not a link", "javascript:alert(1)", "ftp://example.com/x", "https://user:pw@example.com/", "localhost", "http://x", "data:text/html,hi", "x".repeat(301), "mailto:a@example.com"])
    assert.deepEqual(R.checkWish({ ...GOOD, link: l }), { ok: false, field: "link", error: "連結看起來不對，請貼完整的網址（或先不填）" }, `連結 ${l.slice(0, 30)}`);
  for (const l of ["5", "192.168.1.1/a", "http://[::1]/x", "shop.123"]) assert.equal(R.checkWish({ ...GOOD, link: l }).field, "link", `連結 ${l}`);
  // 蝦皮、淘寶那種帶中文品名的長網址：整條收下來（以前超過 300 個字會被輸入框切掉，或被說「看起來不對」）
  const cjk = "https://shop.example/" + "吉伊卡哇冬季限定毛絨吊飾".repeat(6) + "-i.123456.7890123?sp_atk=abc", sent = R.checkWish({ ...GOOD, link: cjk });
  assert.equal(sent.ok, true); assert.equal(sent.wish.link, new URL(cjk).href); assert.ok(sent.wish.link.length > 600);
  assert.equal(R.checkWish({ ...GOOD, link: sent.wish.link }).wish.link, sent.wish.link, "整理過的再檢查一次還是同一條");
  // 真的太長：說得出是太長，不是「看起來不對」
  for (const l of ["https://shop.example/" + "a".repeat(R.WISH_LIMIT.link), "https://shop.example/" + "貓".repeat(170), "shop.example/" + "a".repeat(R.WISH_LIMIT.linkRaw)])
    assert.deepEqual(R.checkWish({ ...GOOD, link: l }), { ok: false, field: "link", error: "連結太長了，請貼短一點的網址（或先不填）" }, `連結 ${l.slice(0, 30)}…`);
  assert.equal(R.checkWish({ ...GOOD, link: "https://shop.example/" + "a".repeat(R.WISH_LIMIT.link - 21) }).ok, true, "剛好到上限的收");
  assert.equal(R.hostOf("https://www.example.com/a/b"), "example.com"); assert.equal(R.hostOf("亂寫"), "");
});

test("給人看的字：哪一區、大概幾個・什麼時候訂、狀態", () => {
  assert.equal(R.whereText({ zone: "daigou", from: "kr" }), "各國代購・韓國"); assert.equal(R.whereText({ zone: "daigou", from: "" }), "各國代購"); assert.equal(R.whereText({ zone: "jp", from: "kr" }), "IP批發");
  assert.equal(R.planText({ qty: 30, when: "week" }), "大概 30 個・一週內訂"); assert.equal(R.planText({ qty: 2, when: "now" }), "大概 2 個・找到就訂");
  assert.equal(R.planText({ qty: 6, when: "month" }), "大概 6 個・這個月內訂"); assert.equal(R.planText({ qty: 100, when: "later" }), "大概 100 個・下個月以後訂");
  assert.equal(R.planText({ qty: 12, when: "unsure" }), "大概 12 個・還不確定什麼時候訂"); assert.equal(R.planText({ qty: 0, when: "" }), "", "很舊、沒問過的許願不亂寫");
  assert.deepEqual(Object.keys(R.WISH_STATE), ["new", "look", "found", "listed", "none"]);
  assert.equal(R.isOpen({ st: "new" }), true); assert.equal(R.isOpen({ st: "look" }), true); for (const st of ["found", "listed", "none"]) assert.equal(R.isOpen({ st }), false);
  assert.equal(R.isOpen(null), false); assert.equal(R.stateOf({ st: "怪" }).label, "已送出"); assert.equal(R.stateOf({ st: "listed" }).good, true); assert.equal(!!R.stateOf({ st: "none" }).good, false);
  const words = JSON.stringify([R.WISH_ZONES, R.WISH_FROM, R.WISH_WHEN, R.WISH_STATE]) + readFileSync(ROOT + "js/shop/wish.js", "utf8").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(words, FORBIDDEN); assert.doesNotMatch(words, SIMPLIFIED);
});

test("老闆回覆前的檢查：要選結果；上架了要有商品（貼連結或打代號都可以）", () => {
  assert.equal(R.checkReply({}).field, "st"); assert.equal(R.checkReply({ st: "new" }).field, "st", "不能改回「剛送出」");
  assert.deepEqual(R.checkReply({ st: "look" }), { ok: true, reply: { st: "look", reply: "", pid: "" } });
  assert.deepEqual(R.checkReply({ st: "found", reply: "  找得到，1 月出貨  " }), { ok: true, reply: { st: "found", reply: "找得到，1 月出貨", pid: "" } });
  assert.deepEqual(R.checkReply({ st: "listed" }), { ok: false, field: "pid", error: "上架了要貼是哪一個商品，客人才點得到" });
  assert.deepEqual(R.checkReply({ st: "listed", pid: "https://shop.example/app/?p=R01" }).reply, { st: "listed", reply: "", pid: "R01" });
  assert.equal(R.checkReply({ st: "listed", pid: " d01 " }).reply.pid, "d01"); assert.equal(R.checkReply({ st: "found", pid: "https://x.example/app/?z=jp&p=K_1-2#top" }).reply.pid, "K_1-2");
  assert.equal(R.checkReply({ st: "listed", pid: "商品 一" }).field, "pid"); assert.equal(R.checkReply({ st: "listed", pid: "https://shop.example/app/?z=jp" }).field, "pid");
  assert.equal(R.checkReply({ st: "none", pid: "R01", reply: "廠商停產了" }).reply.pid, "", "找不到的不帶商品");
  assert.equal(R.checkReply({ st: "found", reply: "字".repeat(201) }).field, "reply"); assert.equal(R.checkReply({ st: "found", reply: "字".repeat(200) }).ok, true);
  assert.equal(R.pidIn(""), ""); assert.equal(R.pidIn("a".repeat(41)), null); assert.equal(R.pidIn("?p=abc&x=1"), "abc");
  // 貼的是「分享」出來的那兩行（品名＋連結）、沒寫 https 的、/app/index.html：都讀得到
  for (const [text, want] of [["史努比 冬季 吊飾\nhttps://shop.example/app/?p=p029", "p029"], ["shop.example/app/?p=p029", "p029"], ["/app/?p=p029", "p029"], ["https://shop.example/app/index.html?p=p029&z=jp", "p029"], ["p 029", "p029"]]) assert.equal(R.pidIn(text), want, text);
  // 不是商城自己的商品連結：VIP 自己商城的連結（那個 p 是別人店裡的上架代號）、別的網站剛好也有 p=、不是 /app/ 的網址，都不收
  for (const bad of ["https://shop.example/app/?m=abcdefghjkmn&p=Labc1234", "?m=abcdefghjkmn&p=Labc1234", "https://shopee.tw/item?sp=1&p=5", "https://shop.example/shop/?p=p029", "https://shop.example/app/?p=a.b", "https://shop.example/app/?z=jp", "W:12", "a/b"]) assert.equal(R.pidIn(bad), null, bad);
  assert.equal(R.checkReply({ st: "listed", pid: "https://shop.example/app/?m=abcdefghjkmn&p=Labc1234" }).field, "pid");
});

test("示範版：送出、排在最上面、一天 5 個、同時 10 個還沒回、拿掉", async () => {
  fresh();
  await fails({ ...GOOD, qty: "" }, "qty", /想批幾個/); await fails({ ...GOOD, when: "" }, "when", /什麼時候訂/); await fails({ ...GOOD, text: "" }, "text", /想要的商品/);
  assert.equal(W.listWishes().length, 0, "沒過的不會存");
  const a = await W.sendWish({ ...GOOD, link: "example.com/x" }, NOW);
  assert.match(a.id, /^W[A-Z2-9]{7}$/); assert.deepEqual({ ...a, id: "" }, { id: "", at: NOW, zone: "jp", from: "", text: GOOD.text, link: "https://example.com/x", qty: 30, when: "week", pic: 0, st: "new", reply: "", rat: 0, pid: "" });
  const b = await W.sendWish({ zone: "daigou", from: "kr", text: "韓國限定 聖誕杯", qty: 2, when: "now", pic: "data:image/jpeg;base64,AAAA" }, NOW + 1000);
  assert.deepEqual(W.listWishes().map((w) => w.id), [b.id, a.id], "新的在最上面"); assert.equal(b.from, "kr"); assert.equal(b.pic, 1); assert.equal(W.wishPic(b), "data:image/jpeg;base64,AAAA"); assert.equal(W.wishPic(a), "");
  assert.equal(W.waitingWishes().length, 2); assert.equal(W.unreadWishes().length, 0, "還沒回覆的不算新回覆");
  for (let i = 0; i < 3; i++) await W.sendWish({ ...GOOD, text: `第 ${i} 個` }, NOW + 2000 + i);
  await fails(GOOD, "", /一天最多許願 5 個/, NOW + 5000); assert.equal(W.listWishes().length, 5);
  for (let i = 0; i < 5; i++) await W.sendWish({ ...GOOD, text: `隔天第 ${i} 個` }, NOW + DAY + i);
  assert.equal(W.listWishes().length, 10);
  await fails(GOOD, "", /有 10 個許願還在等回覆/, NOW + 2 * DAY);
  await W.dropWish(a.id); assert.equal(W.listWishes().length, 9); assert.equal(W.listWishes().some((w) => w.id === a.id), false);
  const c = await W.sendWish(GOOD, NOW + 2 * DAY); assert.equal(W.listWishes()[0].id, c.id, "拿掉一個就能再許");
  await W.dropWish("沒有這個"); assert.equal(W.listWishes().length, 10);
  fresh();
});

test("示範的許願只放一次：一個剛送出、一個找到了、一個上架了（點得到真的商品）；正式版不放", () => {
  fresh();
  assert.equal(W.seedWishes(NOW, listItems({ line: "daigou" })), true);
  const list = W.listWishes();
  assert.deepEqual(list.map((w) => w.st), ["new", "found", "listed"]); assert.equal(list.every((w) => w.qty > 0 && w.when), true, "示範的也都有數量和時間");
  const item = getItem(list[2].pid); assert.equal(!!item, true, "上架了那一個點得到商品"); assert.equal(item.line, "daigou"); assert.equal(list[2].zone, "daigou");
  assert.doesNotMatch(JSON.stringify(list), FORBIDDEN); assert.doesNotMatch(JSON.stringify(list), SIMPLIFIED);
  assert.equal(W.unreadWishes().length, 2); W.readWishes(); assert.equal(W.unreadWishes().length, 0);
  assert.equal(W.seedWishes(NOW, listItems({ line: "daigou" })), false, "放過了不會再放"); assert.equal(W.listWishes().length, 3);
  for (const w of [...W.listWishes()]) W.dropWish(w.id);
  assert.equal(W.seedWishes(NOW, []), false, "自己拿掉的不會又長出來");
  fresh(); assert.equal(W.seedWishes(NOW, []), true); assert.deepEqual(W.listWishes().map((w) => w.st), ["new", "found"], "沒有代購商品可以當例子，就不放「上架了」");
  fresh(); W.useWishRemote({ send: async () => ({}), drop: async () => {}, pic: () => "" }); assert.equal(W.seedWishes(NOW, []), false, "正式版不放示範的"); assert.equal(W.listWishes().length, 0);
  fresh();
});

test("伺服器給的清單：壞掉的列不收、欄位對過格式；看過哪些回覆照舊記著，新的回覆會再提醒", () => {
  fresh();
  const row = (id, more = {}) => ({ id, at: NOW, zone: "jp", from: "", text: "商品 " + id, link: "", qty: 6, when: "week", pic: 0, st: "new", reply: "", rat: 0, pid: "", ...more });
  W.setWishes([row("WAAAAAAA", { st: "found", reply: "找到了", rat: NOW + HOUR }), row("WBBBBBBB"), row("bad"), null, "x", row("WCCCCCCC", { st: "怪" }), row("WDDDDDDD", { zone: "tw" }), { id: "WEEEEEEE" },
    row("WFFFFFFF", { link: "javascript:alert(1)", qty: -3, when: "soon", pid: "a b", pic: 1, text: "x".repeat(500), reply: "y".repeat(500), uid: "U1", name: "客人", rid: "abc12345" })]);
  const list = W.listWishes();
  assert.deepEqual(list.map((w) => w.id), ["WAAAAAAA", "WBBBBBBB", "WFFFFFFF"]);
  const f = list[2]; assert.equal(f.link, ""); assert.equal(f.qty, 0); assert.equal(f.when, ""); assert.equal(f.pid, ""); assert.equal(f.text.length, 200); assert.equal(f.reply.length, 200);
  assert.deepEqual(Object.keys(f).sort(), ["at", "from", "id", "link", "pic", "pid", "qty", "rat", "reply", "st", "text", "when", "zone"], "多的欄位（誰送的、重送編號）不留");
  assert.deepEqual(W.unreadWishes().map((w) => w.id), ["WAAAAAAA"]); W.readWishes(); assert.equal(W.unreadWishes().length, 0);
  W.setWishes([row("WAAAAAAA", { st: "found", reply: "找到了", rat: NOW + HOUR }), row("WBBBBBBB")]); assert.equal(W.unreadWishes().length, 0, "同一則回覆不會再提醒");
  W.setWishes([row("WAAAAAAA", { st: "listed", reply: "上架了", rat: NOW + 2 * HOUR, pid: "d01" }), row("WBBBBBBB", { st: "look", rat: NOW + 2 * HOUR })]);
  assert.deepEqual(W.unreadWishes().map((w) => w.id), ["WAAAAAAA", "WBBBBBBB"], "又回了一次（或改成在找了）會再提醒");
  W.readWishes(); W.setWishes([row("WBBBBBBB")]); assert.deepEqual(Object.keys(W.wishes.get().read).sort(), ["WAAAAAAA", "WBBBBBBB"], "清單裡暫時沒有的，看過的記號也留著");
  // 伺服器一時讀不到、回了空清單（或清單晚一步回來）：看過的回覆不會又變回「還沒看」
  const replied = [row("WAAAAAAA", { st: "listed", reply: "上架了", rat: NOW + 2 * HOUR, pid: "d01" }), row("WBBBBBBB", { st: "look", rat: NOW + 2 * HOUR })];
  W.setWishes(replied); assert.equal(W.unreadWishes().length, 0);
  W.setWishes([]); W.setWishes(replied); assert.equal(W.unreadWishes().length, 0, "中間空了一次：還是看過的");
  W.wishes.load(JSON.parse(JSON.stringify(W.wishes.get()))); assert.equal(W.unreadWishes().length, 0, "關掉 app 再打開也一樣");
  // 記號不會越記越多：只留最近的 120 個，壞的不留
  W.wishes.load({ list: [], read: { ...Object.fromEntries(Array.from({ length: 200 }, (_, i) => ["WAAAAA" + "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[i >> 5] + "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[i & 31], NOW + i])), 亂寫: 5, WZZZZZZZ: "x", WYYYYYYY: -1 } });
  const kept = Object.entries(W.wishes.get().read);
  assert.equal(kept.length, 120); assert.equal(Math.min(...kept.map((x) => x[1])), NOW + 80, "留的是最近看的");
  // 很長的連結（伺服器收到 1,500 個字）：整條留著，不會被切一半變成打不開的網址；超過的整條不要
  const long = "https://shopee.tw/" + "%E4%B8%AD".repeat(160) + "-i.1.2", tooLong = "https://shopee.tw/" + "a".repeat(1500);
  assert.ok(long.length > 400 && long.length <= R.WISH_LIMIT.link);
  W.setWishes([row("WAAAAAAA", { link: long }), row("WBBBBBBB", { link: tooLong }), row("WCCCCCCC", { link: "javascript:alert(1)" })]);
  assert.deepEqual(W.listWishes().map((w) => w.link), [long, "", ""]); assert.equal(decodeURIComponent(W.listWishes()[0].link).includes("中".repeat(160)), true);
  W.setWishes("亂給"); assert.equal(W.listWishes().length, 0);
  W.setWishes(Array.from({ length: 40 }, (_, i) => row("W" + String(i).padStart(7, "2").replace(/[01]/g, "A")))); assert.equal(W.listWishes().length <= 30, true, "最多留 30 個");
  fresh();
});

test("正式版：檢查過才送到伺服器；同一份內容重送帶同一個編號；照片跟伺服器拿", async () => {
  fresh();
  const calls = [];
  W.useWishRemote({ send: async (w) => { calls.push(w); return { id: "WSERVER2", ...w }; }, drop: async (id) => { calls.push({ drop: id }); }, pic: (id) => `/shop/wish/pic?id=${id}` });
  await fails({ ...GOOD, qty: "" }, "qty", /想批幾個/); assert.equal(calls.length, 0, "沒填好的不會送");
  await W.sendWish({ ...GOOD, link: "example.com", pic: "data:image/jpeg;base64,AAAA", rid: "abcdefgh1234", extra: "不該帶" });
  assert.deepEqual(calls[0], { zone: "jp", from: "", text: GOOD.text, qty: 30, when: "week", link: "https://example.com/", pic: "data:image/jpeg;base64,AAAA", rid: "abcdefgh1234" });
  await W.sendWish({ ...GOOD, rid: "不合格的編號" }); assert.match(calls[1].rid, /^[a-z0-9]{8,24}$/, "沒有編號就自己編一個");
  await W.sendWish({ ...GOOD, pic: "x".repeat(R.WISH_LIMIT.pic + 1) }); assert.equal(calls[2].pic, "", "太大的照片不送");
  assert.equal(W.listWishes().length, 0, "清單等伺服器給，自己不先加");
  await W.dropWish("WSERVER2"); assert.deepEqual(calls[3], { drop: "WSERVER2" });
  assert.equal(W.wishPic({ id: "WSERVER2", pic: 1 }), "/shop/wish/pic?id=WSERVER2"); assert.equal(W.wishPic({ id: "WSERVER2", pic: 0 }), "");
  fresh();
});

test("畫面真的照這個順序問，而且三個入口都接著（首頁每一區、找不到商品、我的）", () => {
  const src = (f) => readFileSync(ROOT + "js/" + f, "utf8");
  const page = src("shop/wish.js"), form = page.slice(page.indexOf('const formEl = html`'), page.indexOf("const ctaBtn"));
  const at = (k) => form.indexOf("${" + k + "}");
  for (const k of ["zoneBox", "qtyBox", "whenBox", "textBox", "linkBox", "picBox"]) assert.notEqual(at(k), -1, k);
  assert.equal(at("zoneBox") < at("qtyBox") && at("qtyBox") < at("whenBox") && at("whenBox") < at("textBox") && at("textBox") < at("linkBox") && at("linkBox") < at("picBox"), true, "先問數量、時間，再問想要什麼；連結和照片在最後");
  assert.match(page, /checkWish\(d\)/); assert.match(page, /no: 2[^\n]*\n?/); assert.match(src("main-shop.js"), /\bwish: \(\) => import\("\.\/shop\/wish\.js"\)/);
  assert.match(src("shop/home.js"), /nav\.push\("wish", \{ zone: line, \.\.\.more\(\) \}\)/); assert.match(src("shop/browse.js"), /End\(\w+, \(\) => \(memo\.q \? \{ q: memo\.q \} : \{\}\)\)/); assert.match(src("shop/me.js"), /nav\.push\("wish", all \? \{ tab: "mine" \} : \{\}\)/);
  assert.match(src("live/shop.js"), /useWishRemote\(wishRemote\)/); assert.match(src("live/shop.js"), /setWishesIf\(wishMark\(\), j\.wishes, j\.ver\)/); assert.match(src("live/shop.js"), /setWishesIf\(mark, j\.wishes, j\.wishVer\)/); assert.match(src("live/shop.js"), /seen: wishSeen\(\)/); assert.match(src("shop/boot.js"), /seedWishes\(/);
});

test("背景更新拿回來的舊清單不會把剛送出的許願蓋掉；之後才開始的更新照常用", async () => {
  const W = await import("../js/data/wish.js");
  const row = (id, at) => ({ id, at, zone: "jp", from: "", text: "吉伊卡哇 吊飾", link: "", qty: 30, when: "week", pic: 0, st: "new", reply: "", rat: 0, pid: "" });
  const old = row("WAAAAAA2", NOW - HOUR), fresh = row("WBBBBBB2", NOW);
  let server = [old], hold = null;
  W.useWishRemote({
    send: async () => { await new Promise((r) => { hold = r; }); server = [fresh, ...server]; W.setWishes(server); return fresh; },
    drop: async (id) => { server = server.filter((w) => w.id !== id); W.setWishes(server); },
    pic: () => "",
  });
  try {
    W.setWishes(server);
    const before = W.wishMark(), stale = [...server];           // 背景更新開始：伺服器這時候算好的是舊的
    const sending = W.sendWish({ zone: "jp", text: "吉伊卡哇 吊飾", qty: 30, when: "week" });
    const during = W.wishMark();                                  // 送到一半又開始一次更新
    assert.notEqual(during, before, "送出一開始就記一次");
    while (!hold) await new Promise((r) => setTimeout(r, 0));
    hold(); await sending;
    assert.deepEqual(W.listWishes().map((w) => w.id), ["WBBBBBB2", "WAAAAAA2"]);
    assert.equal(W.setWishesIf(before, stale), false, "送出之前開始的更新：不用");
    assert.equal(W.setWishesIf(during, stale), false, "送到一半開始的更新：也不用");
    assert.deepEqual(W.listWishes().map((w) => w.id), ["WBBBBBB2", "WAAAAAA2"], "剛送出的還在");
    assert.equal(W.setWishesIf(W.wishMark(), server), true, "送完之後才開始的更新：照常用");
    // 拿掉也一樣
    const mark = W.wishMark(), had = [...server];
    await W.dropWish("WAAAAAA2");
    assert.equal(W.setWishesIf(mark, had), false);
    assert.deepEqual(W.listWishes().map((w) => w.id), ["WBBBBBB2"], "拿掉的不會又跑回來");
    // 送失敗也算動過（伺服器可能其實收了）
    W.useWishRemote({ send: async () => { throw Object.assign(new Error("沒連上"), { known: true }); }, drop: async () => {}, pic: () => "" });
    const m2 = W.wishMark();
    await assert.rejects(W.sendWish({ zone: "jp", text: "吉伊卡哇 吊飾", qty: 30, when: "week" }));
    assert.equal(W.setWishesIf(m2, []), false);
    assert.equal(W.listWishes().length, 1);
  } finally { W.useWishRemote(null); W.wishes.reset(); }
});

test("伺服器給的許願清單帶著版本：兩分鐘內拿到比手上還舊的不用；過了就照伺服器的；送出、拿掉都帶著手上是哪一版", async () => {
  const W = await import("../js/data/wish.js"), T = 1.8e12;
  const row = (id) => ({ id, at: T, zone: "jp", from: "", text: "吉伊卡哇 吊飾", link: "", qty: 30, when: "week", pic: 0, st: "new", reply: "", rat: 0, pid: "" }), ids = () => W.listWishes().map((w) => w.id).join();
  try {
    W.wishes.reset(); assert.equal(W.wishSeen(), 0);
    W.setWishes([row("WBBBBBB2"), row("WAAAAAA2")], T, T); assert.equal(W.wishSeen(), T);
    // 別的機房還沒看到最新的那一份
    assert.equal(W.setWishesIf(W.wishMark(), [row("WAAAAAA2")], T - 5000, T + 30e3), false); assert.equal(ids(), "WBBBBBB2,WAAAAAA2", "剛許的那個不會閃不見");
    assert.equal(W.setWishesIf(W.wishMark(), [], 0, T + 30e3), false, "還沒有任何許願的那一份也一樣");
    assert.equal(W.setWishesIf(W.wishMark(), [row("WBBBBBB2"), row("WAAAAAA2")], T, T + 30e3), true, "同一版：照常用");
    assert.equal(W.setWishesIf(W.wishMark(), [row("WCCCCCC2")], T + 9000, T + 30e3), true); assert.deepEqual([ids(), W.wishSeen()], ["WCCCCCC2", T + 9000]);
    assert.equal(W.setWishesIf(W.wishMark(), [row("WAAAAAA2")], T, T + 30e3 + 121e3), true, "兩分鐘後還是這樣：照伺服器的"); assert.equal(ids(), "WAAAAAA2");
    // 存起來再打開：版本還記得；亂七八糟的版本不收
    W.wishes.load(JSON.parse(JSON.stringify(W.wishes.get()))); assert.equal(W.wishSeen(), T + 9000);
    W.setWishes([row("WAAAAAA2")], "x"); assert.equal(W.wishSeen(), T + 9000);
  } finally { W.wishes.reset(); }
});

test("連續拿掉兩個（第一個還沒回來就按第二個）：排隊一個一個送，第二個送出時手上已經是最新的那一版；前一個失敗，後面的照樣做", async () => {
  const W = await import("../js/data/wish.js"), T = Date.now();
  const row = (id) => ({ id, at: T, zone: "jp", from: "", text: "吉伊卡哇 吊飾", link: "", qty: 30, when: "week", pic: 0, st: "new", reply: "", rat: 0, pid: "" });
  let server = ["WAAAAAA2", "WBBBBBB2", "WCCCCCC2"].map(row), ver = T, now = 0, most = 0, broken = "";
  const log = [];
  W.useWishRemote({ send: async () => null, pic: () => "", drop: async (id) => {
    log.push([id, W.wishSeen()]); now++; most = Math.max(most, now);
    const read = [...server]; await new Promise((r) => setTimeout(r, 15)); now--;      // 讀到的是送出那一刻的；寫回去的時候照讀到的寫
    if (id === broken) throw Object.assign(new Error("沒連上"), { known: true });
    server = read.filter((w) => w.id !== id); W.setWishesIf(W.wishMark(), server, ++ver);
  } });
  try {
    W.wishes.reset(); W.setWishes(server, T);
    await Promise.all([W.dropWish("WAAAAAA2"), W.dropWish("WBBBBBB2")]);
    assert.deepEqual(server.map((w) => w.id), ["WCCCCCC2"], "兩個都真的拿掉了（以前第一個會跑回來）");
    assert.equal(most, 1, "一次只送一個"); assert.deepEqual(log, [["WAAAAAA2", T], ["WBBBBBB2", T + 1]], "第二個帶的是第一個回來之後的版本");
    server = ["WAAAAAA2", "WCCCCCC2"].map(row); broken = "WAAAAAA2";
    const [x, y] = await Promise.allSettled([W.dropWish("WAAAAAA2"), W.dropWish("WCCCCCC2")]);
    assert.deepEqual([x.status, y.status, server.map((w) => w.id)], ["rejected", "fulfilled", ["WAAAAAA2"]]);
  } finally { W.useWishRemote(null); W.wishes.reset(); }
});

test("老闆貼商品連結，後面接著品名、價格（沒有 https:// 的也一樣）：只看連結那一段，不會黏在一起", () => {
  for (const [text, id] of [["s.tw/app/?p=ab1 NT280", "ab1"], ["?p=ab1 New", "ab1"], ["這款 /app/?p=ab1 有貨", "ab1"], ["https://s.tw/app/?p=ab1 NT280", "ab1"], [" ab1 ", "ab1"], ["https://s.tw/app/?m=abcdefghijkm&p=ab1 x", null], ["s.tw/other/?p=ab1 x", null]]) assert.equal(R.pidIn(text), id, text);
});
