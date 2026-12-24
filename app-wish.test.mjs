// 許願：客人說想要什麼（代購、批發）→ 老闆在後台看、回覆 → 客人看到結果
import { test } from "node:test";
import assert from "node:assert/strict";
import { handleWishApi, wishAdmin, wishList, wishesOf, linkOf, linkLong, WISH_LIMITS, WISH_ZONES, WISH_FROM, WISH_WHEN, WISH_STATES } from "./app-wish.js";
import { handleAppApi } from "./app-live.js";
import { handleAdmin } from "./admin.js";
import { sign } from "./shop.js";
console.log = console.error;

const A = "U" + "a".repeat(32), B = "U" + "b".repeat(32), OWNER = "U" + "d".repeat(32);
const U = (n) => "U" + n.toString(16).padStart(32, "0");
const PIC = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const HOUR = 3600e3;

/**
 * 假的資料庫：會數讀寫次數，list 帶 metadata（跟 Cloudflare 的一樣）。
 * rate＝學真的資料庫「同一個名字一秒只能寫一次」（第二次會丟錯誤）；fail(名字)＝這個名字寫不進去；gap＝伺服器等多久再寫同一個名字（測試預設不等）
 */
function setup(extra = {}, { rate = false, fail = null, gap = 0 } = {}) {
  const m = new Map(Object.entries({ owner: OWNER, ["wn:" + A]: "小晴", ...extra })), meta = new Map(), ops = { get: 0, put: 0, del: 0, list: 0, refused: 0 }, last = new Map();
  const env = { LINE_CHANNEL_SECRET: "test", SESSIONS: {
    get: async (k) => { ops.get++; return Array.isArray(k) ? new Map(k.map((x) => [x, m.get(x) ?? null])) : m.get(k) ?? null; },
    put: async (k, v, o = {}) => {
      ops.put++;
      if ((fail && fail(k)) || (rate && Date.now() - (last.get(k) || 0) < 1000)) { ops.refused++; throw new Error("KV PUT failed: 429 Too Many Requests"); }
      last.set(k, Date.now()); m.set(k, String(v)); if (o.metadata) meta.set(k, o.metadata); else meta.delete(k);
    },
    delete: async (k) => { ops.del++; m.delete(k); meta.delete(k); },
    list: async ({ prefix }) => { ops.list++; return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name, metadata: meta.get(name) })), list_complete: true }; },
  } };
  const sent = [], jobs = [], ctx = { waitUntil: (p) => jobs.push(p) };
  const deps = { displayName: async () => "LINE 上的名字", lineApi: async (e, path, body) => { sent.push({ to: body.to, text: body.messages[0].text }); return { ok: true }; }, base: "https://shop.example", gap };
  const tok = async (uid) => uid + "." + (await sign(env, uid));
  const out = async (r) => { await Promise.all(jobs.splice(0)); return (r.headers.get("content-type") || "").includes("json") ? { status: r.status, ...(await r.json()) } : { status: r.status, type: r.headers.get("content-type"), cache: r.headers.get("cache-control"), bytes: new Uint8Array(await r.arrayBuffer()).length }; };
  /** 客人：有 body 就是送資料 */
  const call = async (path, body, uid) => {
    const t = uid ? await tok(uid) : "bad.token";
    const r = await handleWishApi(new Request("https://x" + path + (body ? "" : (path.includes("?") ? "&" : "?") + "t=" + t), body ? { method: "POST", body: JSON.stringify({ t, ...body }) } : {}), env, ctx, deps);
    return r ? out(r) : null;
  };
  /** 老闆 */
  const boss = async (path, body) => out(await wishAdmin(new Request("https://x" + path, body ? { method: "POST", body: JSON.stringify(body) } : {}), env, deps, new URL("https://x" + path)));
  const rec = (uid) => JSON.parse(m.get("ws:" + uid) || "null");
  return { m, meta, env, ops, sent, deps, ctx, call, boss, tok, rec };
}
const WISH = (more = {}) => ({ zone: "jp", text: "吉伊卡哇 冬季限定 吊飾", qty: 30, when: "week", rid: "r" + Math.random().toString(36).slice(2, 12), ...more });

test("要登入才能許願；不是這裡管的網址不接", async () => {
  const s = setup();
  assert.equal((await s.call("/shop/wish", WISH())).status, 401);
  assert.equal((await s.call("/shop/wish", WISH())).login, true);
  assert.equal((await s.call("/shop/wish/pic?id=WABCDEFG")).status, 401);
  assert.equal(await handleWishApi(new Request("https://x/shop/order", { method: "POST", body: "{}" }), s.env, s.ctx, s.deps), null);
  assert.equal(await handleWishApi(new Request("https://x/shop/wishlist"), s.env, s.ctx, s.deps), null);
  assert.equal((await s.call("/shop/wish/nothing", {}, A)).status, 404);
  assert.equal((await handleWishApi(new Request("https://x/shop/wish"), s.env, s.ctx, s.deps)).status, 404, "GET /shop/wish 沒有這個");
  assert.equal((await handleWishApi(new Request("https://x/shop/wish", { method: "POST", body: "不是 JSON" }), s.env, s.ctx, s.deps)).status, 400);
  assert.equal((await handleWishApi(new Request("https://x/shop/wish", { method: "POST", body: "[1]" }), s.env, s.ctx, s.deps)).status, 400);
  assert.equal((await handleWishApi(new Request("https://x/shop/wish", { method: "POST", body: JSON.stringify({ x: "x".repeat(WISH_LIMITS.body) }) }), s.env, s.ctx, s.deps)).status, 413);
  assert.equal(s.ops.put, 0, "都沒有寫進資料庫");
});

test("許願一定要先說大概想批幾個、預計什麼時候訂（老闆 12/24）；哪一區、想要什麼也要有", async () => {
  const s = setup();
  for (const [bad, why] of [
    [{ qty: undefined }, /大概想批幾個/], [{ qty: 0 }, /大概想批幾個/], [{ qty: "" }, /大概想批幾個/], [{ qty: -3 }, /大概想批幾個/], [{ qty: 10000 }, /大概想批幾個/], [{ qty: "很多" }, /大概想批幾個/],
    [{ zone: "daigou", qty: null }, /大概想買幾個/],
    [{ when: undefined }, /什麼時候訂/], [{ when: "" }, /什麼時候訂/], [{ when: "someday" }, /什麼時候訂/], [{ when: "constructor" }, /什麼時候訂/],
    [{ zone: "" }, /哪一區/], [{ zone: "tw" }, /哪一區/], [{ zone: "__proto__" }, /哪一區/],
    [{ text: "" }, /想要的商品/], [{ text: " \n " }, /想要的商品/], [{ text: "a" }, /想要的商品/], [{ text: "字".repeat(WISH_LIMITS.text + 1) }, /最多 200 個字/],
    [{ link: "javascript:alert(1)" }, /連結看起來不對/], [{ link: "data:text/html,<b>" }, /連結看起來不對/], [{ link: "https://user:pw@example.com/a" }, /連結看起來不對/], [{ link: "localhost" }, /連結看起來不對/], [{ link: "https://example.com/" + "a".repeat(WISH_LIMITS.link) }, /連結太長了/], [{ link: "example.com/" + "貓".repeat(WISH_LIMITS.linkRaw) }, /連結太長了/], [{ link: 5 }, /連結看起來不對/],
    [{ pic: "data:text/html;base64,PGI+" }, /照片放不上來/], [{ pic: "https://example.com/a.png" }, /照片放不上來/], [{ pic: "data:image/png;base64," + "A".repeat(WISH_LIMITS.pic) }, /照片放不上來/],
  ]) {
    const r = await s.call("/shop/wish", WISH(bad), A);
    assert.equal(r.status, 400, JSON.stringify(bad).slice(0, 60)); assert.match(r.error, why, JSON.stringify(bad).slice(0, 60));
  }
  assert.equal(s.ops.put, 0, "不合格的都沒有存");
  assert.deepEqual(Object.keys(WISH_WHEN), ["now", "week", "month", "later", "unsure"]);
  assert.deepEqual(Object.keys(WISH_ZONES), ["jp", "women", "daigou"], "跟 LINE 選單、app 一樣三區");
});

test("送出：存一筆、回他自己的清單、LINE 告訴老闆（一小時最多一次）；欄位只有該有的", async () => {
  const s = setup();
  const r = await s.call("/shop/wish", WISH({ zone: "daigou", from: "kr", text: "  韓國 便利商店限定\u200b 聖誕抱枕\n\n\n要紅色  ", link: "www.example.com/item?id=1", pic: PIC }), A);
  assert.equal(r.status, 200); assert.equal(r.ok, true);
  const w = r.wish;
  assert.match(w.id, /^W[A-Z2-9]{7}$/);
  assert.deepEqual({ ...w, id: "", at: 0 }, { id: "", at: 0, zone: "daigou", from: "kr", text: "韓國 便利商店限定 聖誕抱枕\n要紅色", link: "https://www.example.com/item?id=1", qty: 30, when: "week", pic: 1, st: "new", reply: "", rat: 0, pid: "" });
  assert.deepEqual(r.wishes, [w]);
  assert.ok(!("rid" in w) && !("uid" in w) && !("name" in w), "給客人的沒有內部用的欄位");
  // 資料庫：一筆許願（上面有標籤）、一張照片
  assert.equal(s.rec(A).name, "小晴"); assert.equal(s.rec(A).list.length, 1);
  assert.deepEqual(s.meta.get("ws:" + A), { n: 1, at: w.at });
  assert.equal(s.m.get(`wsp:${A}:${w.id}`), PIC);
  // 老闆收到一則，寫得出是誰、哪一區、多少個、什麼時候訂
  assert.equal(s.sent.length, 1); assert.equal(s.sent[0].to, OWNER);
  for (const part of ["小晴", "各國代購・韓國", "聖誕抱枕", "大概 30 個・一週內", "有附連結", "有附照片", "QBI bot"]) assert.ok(s.sent[0].text.includes(part), part);
  // 一小時內第二個：存了，但不再傳 LINE
  const r2 = await s.call("/shop/wish", WISH({ text: "第二個許願", from: "kr" }), A);
  assert.equal(r2.ok, true); assert.equal(r2.wish.from, "", "不是代購就不記哪一國"); assert.equal(s.sent.length, 1);
  assert.deepEqual(r2.wishes.map((x) => x.text), ["第二個許願", "韓國 便利商店限定 聖誕抱枕\n要紅色"], "新的在前面");
  // 過了一小時（提醒的記號沒了）才會再傳
  s.m.delete("wsn");
  await s.call("/shop/wish", WISH({ text: "第三個許願" }), A);
  assert.equal(s.sent.length, 2);
  // 沒有 LINE 名字的：去問 LINE；問到「老闆」這種預設字就留空
  await s.call("/shop/wish", WISH(), B);
  assert.equal(s.rec(B).name, "LINE 上的名字");
});

test("同一次送出重送（沒收到回應又按一次）：只會有一個", async () => {
  const s = setup(), body = WISH({ rid: "sameone12345" });
  const a = await s.call("/shop/wish", body, A), b = await s.call("/shop/wish", body, A);
  assert.equal(a.wish.id, b.wish.id); assert.equal(b.wishes.length, 1); assert.equal(s.rec(A).list.length, 1); assert.equal(s.sent.length, 1);
  assert.equal(s.rec(A).n, 1, "重送不算進今天的次數");
});

test("上限：一天 5 個；同時 10 個還沒回；放滿 30 個時先丟回過的、最舊的，還沒回的不會被擠掉", async () => {
  const s = setup();
  for (let i = 0; i < WISH_LIMITS.perDay; i++) assert.equal((await s.call("/shop/wish", WISH({ text: "許願 " + i }), A)).ok, true, String(i));
  const over = await s.call("/shop/wish", WISH(), A);
  assert.equal(over.status, 429); assert.match(over.error, /一天最多許願 5 個/); assert.equal(s.rec(A).list.length, 5);
  // 換一天：又可以了；累積到 10 個沒回的就要等
  const days = (rec, d) => { rec.day = d; s.m.set("ws:" + A, JSON.stringify(rec)); };
  days(s.rec(A), "2020-01-01");
  for (let i = 0; i < 5; i++) assert.equal((await s.call("/shop/wish", WISH({ text: "隔天 " + i }), A)).ok, true);
  days(s.rec(A), "2020-01-02");
  const full = await s.call("/shop/wish", WISH(), A);
  assert.equal(full.status, 429); assert.match(full.error, /10 個許願還在等回覆/);
  // 老闆回了幾個之後又能許願；放到 30 個以上：留下來的一定包含所有還沒回的
  const rec = s.rec(A);
  rec.list = [...rec.list.slice(0, 4), ...Array.from({ length: 26 }, (_, i) => ({ id: "W" + String(i).padStart(7, "2").replace(/[01]/g, "A"), at: 1000 + i, zone: "jp", from: "", text: "很久以前回過的 " + i, link: "", qty: 3, when: "now", pic: 0, st: "none", reply: "", rat: 2000 + i, pid: "" }))];
  days(rec, "2020-01-03");
  const more = await s.call("/shop/wish", WISH({ text: "最新的" }), A);
  assert.equal(more.ok, true);
  const kept = s.rec(A).list;
  assert.equal(kept.length, WISH_LIMITS.kept);
  assert.equal(kept.filter((w) => w.st === "new").length, 5, "4 個舊的沒回的＋剛許的都在");
  assert.equal(kept[0].text, "最新的");
  assert.ok(!kept.some((w) => w.text === "很久以前回過的 0"), "被擠掉的是回過的、最舊的那個");
});

test("自己的清單只有自己的；照片只有本人拿得到", async () => {
  const s = setup();
  const a = (await s.call("/shop/wish", WISH({ pic: PIC }), A)).wish, b = (await s.call("/shop/wish", WISH({ text: "別人的許願" }), B)).wish;
  assert.deepEqual((await wishesOf(s.env, A)).map((w) => w.id), [a.id]);
  assert.deepEqual((await wishesOf(s.env, B)).map((w) => w.id), [b.id]);
  assert.deepEqual(await wishesOf(s.env, U(999)), []);
  const mine = await s.call(`/shop/wish/pic?id=${a.id}`, null, A);
  assert.equal(mine.status, 200); assert.equal(mine.type, "image/png"); assert.match(mine.cache, /private/); assert.ok(mine.bytes > 20);
  assert.equal((await s.call(`/shop/wish/pic?id=${a.id}`, null, B)).status, 404, "別人拿不到");
  assert.equal((await s.call(`/shop/wish/pic?id=${b.id}`, null, B)).status, 404, "沒附照片的");
  assert.equal((await s.call("/shop/wish/pic?id=../../owner", null, A)).status, 404);
  // 跟會員、訂單一起拿（/shop/app）
  const deps = { ...s.deps, loadCatalog: async () => [] };
  const app = await (await handleAppApi(new Request("https://x/shop/app?t=" + (await s.tok(A))), s.env, s.ctx, deps)).json();
  assert.deepEqual(app.wishes.map((w) => [w.id, w.qty, w.when, w.st]), [[a.id, 30, "week", "new"]]);
  assert.ok(!JSON.stringify(app.wishes).includes(B), "沒有別人的東西");
});

test("老闆的清單：還沒回的在前面，帶客人的名字；平常只讀目錄和有許願的人，不翻整個資料庫", async () => {
  const s = setup();
  const a1 = (await s.call("/shop/wish", WISH({ text: "A 的第一個" }), A)).wish;
  const b1 = (await s.call("/shop/wish", WISH({ text: "B 的", zone: "women", qty: 12, when: "now" }), B)).wish;
  const a2 = (await s.call("/shop/wish", WISH({ text: "A 的第二個" }), A)).wish;
  s.ops.list = 0;
  const first = await wishList(s.env);
  assert.equal(s.ops.list, 1, "第一次：照標籤建目錄");
  assert.deepEqual(first.map((w) => w.text).sort(), ["A 的第一個", "A 的第二個", "B 的"]);
  assert.deepEqual(first.find((w) => w.id === b1.id), { ...b1, uid: B, name: "LINE 上的名字" });
  assert.equal(first.find((w) => w.id === a1.id).name, "小晴");
  // 之後：不用再翻（list 0 次），讀的次數很少
  s.ops.list = 0; s.ops.get = 0;
  const again = await wishList(s.env);
  assert.equal(s.ops.list, 0); assert.ok(s.ops.get <= 2, `讀了 ${s.ops.get} 次`); assert.equal(again.length, 3);
  // 新的許願、回覆、拿掉，目錄跟著改（不用等 6 小時）
  const c = (await s.call("/shop/wish", WISH({ text: "C 的" }), U(7))).wish;
  assert.ok((await wishList(s.env)).some((w) => w.id === c.id)); assert.equal(s.ops.list, 0);
  await s.boss("/admin/api/wish", { uid: A, id: a1.id, st: "none", reply: "日本那邊停產了" });
  const after = await wishList(s.env);
  assert.deepEqual(after.map((w) => w.st), ["new", "new", "new", "none"], "回過的排後面");
  assert.equal(after[3].id, a1.id); assert.equal(after[3].reply, "日本那邊停產了");
  await s.call("/shop/wish/drop", { id: a2.id }, A);
  assert.ok(!(await wishList(s.env)).some((w) => w.id === a2.id));
  // 目錄少記一位（兩個人同一秒送出時可能發生）：6 小時後照標籤重建就補回來
  const idx = JSON.parse(s.m.get("wsx")); idx.rows = idx.rows.filter((r) => r[0] !== B); s.m.set("wsx", JSON.stringify(idx));
  assert.ok(!(await wishList(s.env)).some((w) => w.uid === B), "這時候看不到");
  assert.ok((await wishList(s.env, Date.now() + 6 * HOUR + 1)).some((w) => w.uid === B), "重建之後補回來");
  // 目錄壞掉：重建
  s.m.set("wsx", "{壞掉"); assert.equal((await wishList(s.env)).length, 3);
  // 沒有任何許願
  assert.deepEqual(await wishList(setup().env), []);
});

test("老闆回覆：找到了、上架了、找不到會用 LINE 告訴客人；在找了不傳；客人看得到回覆", async () => {
  const s = setup();
  const w = (await s.call("/shop/wish", WISH({ text: "吉伊卡哇 <b>冬季</b> 吊飾" }), A)).wish;
  s.sent.length = 0;
  for (const [bad, code, why] of [
    [{ st: "new" }, 400, /請選一個結果/], [{ st: "done" }, 400, /請選一個結果/], [{}, 400, /請選一個結果/],
    [{ st: "found", reply: "字".repeat(WISH_LIMITS.reply + 1) }, 400, /回覆最多 200 個字/],
    [{ st: "listed" }, 400, /要填是哪一個商品/], [{ st: "found", pid: "a b/c" }, 400, /商品代號看起來不對/],
    [{ st: "found", id: "WZZZZZZZ" }, 409, /不在了/], [{ st: "found", uid: "U123" }, 404, /找不到這個許願/], [{ st: "found", id: "x" }, 404, /找不到這個許願/],
    [{ st: "found", was: "look|0" }, 409, /剛剛有變動/],
  ]) {
    const r = await s.boss("/admin/api/wish", { uid: A, id: w.id, ...bad });
    assert.equal(r.status, code, JSON.stringify(bad)); assert.match(r.error, why, JSON.stringify(bad));
  }
  assert.equal(s.sent.length, 0); assert.equal(s.rec(A).list[0].st, "new");
  // 在找了：改狀態，不傳 LINE
  const look = await s.boss("/admin/api/wish", { uid: A, id: w.id, st: "look", was: "new|0" });
  assert.equal(look.ok, true); assert.equal(look.sent, false); assert.equal(s.sent.length, 0);
  assert.deepEqual(s.meta.get("ws:" + A).n, 1, "在找了還是算沒回完");
  // 找到了：傳 LINE，帶打開許願的連結
  const found = await s.boss("/admin/api/wish", { uid: A, id: w.id, st: "found", reply: "  找得到，一個大概 NT$280\n30 個可以直接開團  ", was: `look|${look.wish.rat}` });
  assert.equal(found.ok, true); assert.equal(found.sent, true);
  assert.deepEqual({ st: found.wish.st, reply: found.wish.reply, uid: found.wish.uid, name: found.wish.name }, { st: "found", reply: "找得到，一個大概 NT$280\n30 個可以直接開團", uid: A, name: "小晴" });
  assert.equal(s.sent.at(-1).to, A);
  for (const part of ["找到了", "吉伊卡哇 <b>冬季</b> 吊飾", "NT$280", "https://shop.example/app/?go=wish"]) assert.ok(s.sent.at(-1).text.includes(part), part);
  assert.equal(s.meta.get("ws:" + A).n, 0);
  // 客人的清單看得到
  const mine = (await wishesOf(s.env, A))[0];
  assert.equal(mine.st, "found"); assert.match(mine.reply, /NT\$280/); assert.ok(mine.rat > 0);
  // 上架了：連結直接到那個商品
  const listed = await s.boss("/admin/api/wish", { uid: A, id: w.id, st: "listed", pid: "p1a2b3c4", reply: "上架囉" });
  assert.equal(listed.wish.pid, "p1a2b3c4"); assert.ok(s.sent.at(-1).text.includes("https://shop.example/app/?p=p1a2b3c4")); assert.match(s.sent.at(-1).text, /上架了/);
  // 找不到：商品代號清掉；說好不通知就不傳
  const n = s.sent.length, none = await s.boss("/admin/api/wish", { uid: A, id: w.id, st: "none", reply: "", notify: false });
  assert.equal(none.wish.pid, ""); assert.equal(none.sent, false); assert.equal(s.sent.length, n);
  await s.boss("/admin/api/wish", { uid: A, id: w.id, st: "none" });
  assert.match(s.sent.at(-1).text, /這次找不到/);
  // LINE 傳不出去（封鎖、則數用完）：照樣改好，但要讓老闆知道沒傳到
  const quiet = setup(), q = (await quiet.call("/shop/wish", WISH(), A)).wish;
  quiet.deps.lineApi = async () => ({ ok: false });
  const r = await quiet.boss("/admin/api/wish", { uid: A, id: q.id, st: "found" });
  assert.equal(r.ok, true); assert.equal(r.sent, false); assert.equal(quiet.rec(A).list[0].st, "found");
  // 不是這裡的網址
  assert.equal((await s.boss("/admin/api/wish")).status, 404, "GET 不行");
  assert.equal((await s.boss("/admin/api/other", {})).status, 404);
});

test("客人把許願拿掉：清單少一個、照片一起刪、老闆那邊也不見；拿不到別人的", async () => {
  const s = setup();
  const a = (await s.call("/shop/wish", WISH({ pic: PIC }), A)).wish, a2 = (await s.call("/shop/wish", WISH({ text: "留著的" }), A)).wish, b = (await s.call("/shop/wish", WISH(), B)).wish;
  assert.equal((await s.call("/shop/wish/drop", { id: b.id }, A)).wishes.length, 2, "別人的編號：自己的清單不變");
  assert.equal(s.rec(B).list.length, 1);
  assert.equal((await s.call("/shop/wish/drop", { id: "亂打" }, A)).status, 404);
  const r = await s.call("/shop/wish/drop", { id: a.id }, A);
  assert.deepEqual(r.wishes.map((w) => w.id), [a2.id]);
  assert.equal(s.m.has(`wsp:${A}:${a.id}`), false, "照片刪掉了");
  assert.equal((await s.call("/shop/wish/drop", { id: a.id }, A)).ok, true, "再按一次也沒事");
  assert.ok(!(await wishList(s.env)).some((w) => w.id === a.id));
  // 全部拿掉：清單空了，目錄也沒有他、老闆那邊看不到；那一筆只留著記「今天送過幾個」
  await s.call("/shop/wish/drop", { id: a2.id }, A);
  assert.deepEqual([s.rec(A).list.length, s.rec(A).n], [0, 2]);
  assert.ok(!JSON.parse(s.m.get("wsx")).rows.some((x) => x[0] === A));
  assert.ok(!(await wishList(s.env)).some((w) => w.uid === A));
  assert.deepEqual(await wishesOf(s.env, A), []);
  // 老闆這時候才要回：說不在了
  assert.equal((await s.boss("/admin/api/wish", { uid: A, id: a2.id, st: "found" })).status, 409);
});

test("後台：要老闆的鑰匙；資料裡有許願；看得到客人附的照片", async () => {
  const s = setup({ bank: "測試銀行", news: "[]", orders: "[]", carts: "[]" });
  const w = (await s.call("/shop/wish", WISH({ pic: PIC }), A)).wish;
  const key = OWNER + "." + (await sign(s.env, "admin:" + OWNER)), deps = { lineApi: s.deps.lineApi };
  const open = (path, init = {}, t = key) => handleAdmin(new Request("https://x" + path, { ...init, headers: { "x-admin": t } }), s.env, {}, deps);
  assert.equal((await open("/admin/api/wish", { method: "POST", body: "{}" }, "a.b")).status, 401);
  assert.equal((await open(`/admin/api/wishpic?u=${A}&id=${w.id}`, {}, await s.tok(A))).status, 401, "客人的登入代號不是後台的鑰匙");
  const data = await (await open("/admin/api/data")).json();
  assert.equal(data.ok, true);
  assert.deepEqual(data.wishes.map((x) => [x.id, x.uid, x.name, x.qty, x.when, x.st, x.pic]), [[w.id, A, "小晴", 30, "week", "new", 1]]);
  assert.ok(!data.warn, JSON.stringify(data.warn));
  const pic = await open(`/admin/api/wishpic?u=${A}&id=${w.id}`);
  assert.equal(pic.status, 200); assert.equal(pic.headers.get("content-type"), "image/png");
  assert.equal((await open(`/admin/api/wishpic?u=${B}&id=${w.id}`)).status, 404);
  const r = await (await open("/admin/api/wish", { method: "POST", body: JSON.stringify({ uid: A, id: w.id, st: "found", reply: "有" }) })).json();
  assert.equal(r.ok, true); assert.equal(r.sent, true);
  assert.equal((await (await open("/admin/api/data")).json()).wishes[0].st, "found");
  // 許願那一區壞掉：只少那一區，後台照樣打得開，而且寫明沒讀到
  s.env.SESSIONS.list = async ({ prefix }) => { if (prefix === "ws:") throw new Error("壞了"); return { keys: [], list_complete: true }; };
  s.m.delete("wsx");
  const broken = await (await open("/admin/api/data")).json();
  assert.equal(broken.ok, true); assert.deepEqual(broken.wishes, []); assert.ok(broken.warn.some((x) => x.startsWith("許願")));
});

test("連結只收 http、https 的網址；狀態就是那五種", () => {
  assert.equal(linkOf(""), ""); assert.equal(linkOf(null), ""); assert.equal(linkOf("   "), "");
  assert.equal(linkOf("example.com/a b"), "https://example.com/ab");
  assert.equal(linkOf("HTTP://Example.com/x"), "http://example.com/x");
  for (const bad of ["javascript:alert(1)", "ftp://example.com/a", "file:///etc/passwd", "https://a:b@example.com", "https://", "abc", "http://localhost/x", "//example", "mailto:a@example.com", 5, "5", "192.168.1.1/x", "http://[::1]/", "example.123"]) assert.equal(linkOf(bad), null, String(bad));
  // 蝦皮、淘寶那種帶中文品名的長網址：整條收下來，不會被切掉
  const cjk = "https://shop.example/" + "吉伊卡哇冬季限定毛絨吊飾".repeat(6) + "-i.123456.7890123?sp_atk=abc&xptdk=def", enc = new URL(cjk).href;
  assert.ok(cjk.length < 150 && enc.length > 600, `原本 ${cjk.length} 個字，整理後 ${enc.length} 個字`);
  assert.equal(linkOf(cjk), enc); assert.equal(linkOf(enc), enc, "整理過的再送一次還是同一條");
  assert.equal(linkOf("https://例子.台灣/商品"), new URL("https://例子.台灣/商品").href, "中文網域也可以");
  // 真的太長的不收，而且說得出是太長
  const long = "https://shop.example/" + "a".repeat(WISH_LIMITS.link), huge = "https://shop.example/" + "a".repeat(WISH_LIMITS.linkRaw);
  assert.deepEqual([linkOf(long), linkLong(long), linkOf(huge), linkLong(huge)], [null, true, null, true]);
  assert.deepEqual([linkLong("not a link"), linkLong(cjk), linkLong("")], [false, false, false]);
  const edge = "https://shop.example/" + "a".repeat(WISH_LIMITS.link - 21);
  assert.equal(linkOf(edge).length, WISH_LIMITS.link, "剛好到上限的收");
  assert.deepEqual(WISH_STATES, ["new", "look", "found", "listed", "none"]);
  assert.deepEqual(Object.keys(WISH_FROM), ["jp", "kr", "other"]);
});

test("app 的規則跟伺服器是同一套：上限、三區、時間、連結一樣；app 放行的伺服器會收，app 擋的伺服器也擋（同一句話）", async () => {
  const R = await import("./app/js/data/wishrules.js");
  assert.deepEqual(Object.fromEntries(R.WISH_ZONES), WISH_ZONES); assert.deepEqual(Object.fromEntries(R.WISH_FROM), WISH_FROM); assert.deepEqual(Object.fromEntries(R.WISH_WHEN), WISH_WHEN);
  assert.deepEqual(Object.keys(R.WISH_STATE), WISH_STATES);
  for (const k of Object.keys(R.WISH_LIMIT)) assert.equal(R.WISH_LIMIT[k], WISH_LIMITS[k], k);
  for (const z of Object.keys(WISH_ZONES)) assert.equal(Array.isArray(R.WISH_QUICK[z]) && R.WISH_QUICK[z].every((n) => Number.isInteger(n) && n >= 1 && n <= WISH_LIMITS.qty), true, "快選的數量都是收得進去的：" + z);
  for (const l of ["", " ", "example.com/a?b=1", "HTTP://Example.com", "https://shop.example/商品/1", "not a link", "javascript:alert(1)", "ftp://example.com/x", "https://user:pw@example.com/", "localhost", "http://x", "//example.com", "x".repeat(301), "https://exa mple.com/a\nb", null, undefined, 5, {},
    "192.168.1.1", "https://例子.台灣/商品", "https://shop.example/" + "貓".repeat(160), "https://shop.example/" + "貓".repeat(170), "https://shop.example/" + "a".repeat(1479), "https://shop.example/" + "a".repeat(1480), "https://shop.example/" + "a".repeat(2100), " https://shop.example/a\tb c "]) {
    assert.equal(R.fixLink(l), linkOf(l), "連結 " + String(l).slice(0, 30));
    assert.equal(R.linkLong(l), linkLong(l), "太長？ " + String(l).slice(0, 30));
  }
  // 一樣的草稿，兩邊結論一樣
  const drafts = [
    { zone: "jp", text: "吉伊卡哇 吊飾", qty: "30", when: "week" }, { zone: "daigou", from: "kr", text: "韓國限定杯", qty: 2, when: "now", link: "example.com/x" },
    { zone: "women", text: "  短版外套\n\n\n米白  ", qty: " 6 ", when: "unsure" }, { zone: "jp", text: "貓".repeat(200), qty: 9999, when: "later" },
    { zone: "", text: "吉伊卡哇", qty: 1, when: "now" }, { zone: "jp", text: "吉伊卡哇", qty: "", when: "now" }, { zone: "daigou", text: "吉伊卡哇", qty: 0, when: "now" },
    { zone: "jp", text: "吉伊卡哇", qty: 10000, when: "now" }, { zone: "jp", text: "吉伊卡哇", qty: 3, when: "" }, { zone: "jp", text: "吉伊卡哇", qty: 3, when: "soon" },
    { zone: "jp", text: "x", qty: 3, when: "now" }, { zone: "jp", text: "貓".repeat(201), qty: 3, when: "now" }, { zone: "jp", text: "吉伊卡哇", qty: 3, when: "now", link: "not a link" },
    { zone: "jp", text: 12345, qty: 3, when: "now" }, { zone: "jp", text: ["吉伊卡哇"], qty: 3, when: "now" },
  ];
  let i = 0;
  for (const d of drafts) {
    const c = R.checkWish(d), s = setup(), r = await s.call("/shop/wish", { ...d, rid: "ridmirror" + String(i++).padStart(3, "0") }, A);
    assert.equal(c.ok, r.ok, JSON.stringify(d).slice(0, 80));
    if (c.ok) { for (const k of ["zone", "from", "text", "qty", "when", "link"]) assert.equal(r.wish[k], c.wish[k], k + "：" + JSON.stringify(d).slice(0, 60)); }
    else if (c.field !== "text" || d.qty) assert.equal(typeof r.error, "string");
  }
  // 只缺一樣的時候，兩邊說的是同一句話
  for (const d of [{ zone: "", text: "吉伊卡哇", qty: 1, when: "now" }, { zone: "jp", text: "吉伊卡哇", qty: "", when: "now" }, { zone: "daigou", text: "吉伊卡哇", qty: "", when: "now" }, { zone: "jp", text: "吉伊卡哇", qty: 3, when: "" },
    { zone: "jp", text: "x", qty: 3, when: "now" }, { zone: "jp", text: "貓".repeat(201), qty: 3, when: "now" }, { zone: "jp", text: "吉伊卡哇", qty: 3, when: "now", link: "ftp://x.example/a" },
    { zone: "jp", text: "吉伊卡哇", qty: 3, when: "now", link: "https://shop.example/" + "貓".repeat(170) }, { zone: "jp", text: "吉伊卡哇", qty: 3, when: "now", link: "https://shop.example/" + "a".repeat(2100) }]) {
    const s = setup(), r = await s.call("/shop/wish", d, A);
    assert.equal(r.error, R.checkWish(d).error, JSON.stringify(d).slice(0, 60));
  }
  // 老闆回覆：app 整理好的，伺服器會收；app 擋的（上架了沒給商品、回覆太長），伺服器也擋
  const s = setup(); const w = (await s.call("/shop/wish", WISH(), A)).wish;
  const was = (x) => `${x.st}|${x.rat}`;
  for (const d of [{ st: "listed" }, { st: "found", reply: "字".repeat(201) }, { st: "new" }, { st: "listed", pid: "商品 一" }]) {
    assert.equal(R.checkReply(d).ok, false); assert.equal((await s.boss("/admin/api/wish", { uid: A, id: w.id, was: was(w), ...d })).ok, false, JSON.stringify(d).slice(0, 40));
  }
  const good = R.checkReply({ st: "listed", reply: " 上架了，直接下單 ", pid: "https://shop.example/app/?p=d01" });
  const r = await s.boss("/admin/api/wish", { uid: A, id: w.id, was: was(w), ...good.reply });
  assert.equal(r.ok, true); assert.equal(r.wish.st, "listed"); assert.equal(r.wish.pid, "d01"); assert.equal(r.wish.reply, "上架了，直接下單");
});

/* ------------------------------------------------------------------ 複查後補的 */

test("一天 5 個的上限繞不過去：送出→拿掉→再送，拿掉的也算今天送過的；隔天重新算", async () => {
  const s = setup();
  for (let i = 0; i < 12; i++) {
    const r = await s.call("/shop/wish", WISH({ text: "反覆許願 " + i }), A);
    if (i < WISH_LIMITS.perDay) { assert.equal(r.ok, true, "第 " + (i + 1) + " 個"); assert.equal((await s.call("/shop/wish/drop", { id: r.wish.id }, A)).wishes.length, 0); }
    else { assert.equal(r.status, 429, "第 " + (i + 1) + " 個"); assert.match(r.error, /一天最多許願 5 個/); }
  }
  assert.deepEqual([s.rec(A).list.length, s.rec(A).n], [0, 5]);
  assert.equal(s.meta.get("ws:" + A).e, 1, "空的那一筆有記號，重建目錄的時候不會把他算進去");
  s.m.delete("wsx");
  assert.deepEqual(await wishList(s.env), []); assert.deepEqual(JSON.parse(s.m.get("wsx")).rows, []);
  // 隔天：重新算；而且前一天的空紀錄不用再留
  const rec = s.rec(A); rec.day = "2020-01-01"; s.m.set("ws:" + A, JSON.stringify(rec));
  const next = await s.call("/shop/wish", WISH({ text: "隔天的" }), A);
  assert.equal(next.ok, true);
  rec.day = "2020-01-02"; rec.list = s.rec(A).list; s.m.set("ws:" + A, JSON.stringify(rec));
  await s.call("/shop/wish/drop", { id: next.wish.id }, A);
  assert.equal(s.m.has("ws:" + A), false, "不是今天送的：拿掉最後一個就整筆刪掉");
});

test("照片：內容解不開的不收；資料庫裡萬一有壞的，回找不到，不會整個出錯（客人、老闆兩邊都一樣）", async () => {
  const s = setup();
  for (const bad of ["data:image/png;base64,A", "data:image/png;base64,AAA=A", "data:image/svg+xml;base64,AAAA", "https://shop.example/a.png", 5, ["x"]]) {
    const r = await s.call("/shop/wish", WISH({ pic: bad }), A);
    if (typeof bad === "string") { assert.equal(r.status, 400, String(bad)); assert.match(r.error, /照片放不上來/); } else assert.equal(r.wish.pic, 0, "不是字的當成沒附照片");
  }
  const w = (await s.call("/shop/wish", WISH({ pic: PIC }), B)).wish;
  s.m.set(`wsp:${B}:${w.id}`, "data:image/png;base64,A");                // 假裝存進去的那張壞了
  assert.equal((await s.call(`/shop/wish/pic?id=${w.id}`, null, B)).status, 404);
  assert.equal((await s.boss(`/admin/api/wishpic?u=${B}&id=${w.id}`)).status, 404);
  s.m.set(`wsp:${B}:${w.id}`, PIC);
  assert.equal((await s.call(`/shop/wish/pic?id=${w.id}`, null, B)).type, "image/png");
});

test("送出代號要是字：塞數字、陣列的當成沒給（不會拿去跟別的許願比對）", async () => {
  const s = setup();
  const a = await s.call("/shop/wish", WISH({ rid: 12345678 }), A), b = await s.call("/shop/wish", WISH({ rid: 12345678 }), A), c = await s.call("/shop/wish", WISH({ rid: ["abcdefgh12"] }), A);
  assert.deepEqual([a.ok, b.ok, c.ok], [true, true, true]);
  assert.equal(new Set([a.wish.id, b.wish.id, c.wish.id]).size, 3);
  assert.ok(s.rec(A).list.every((w) => w.rid === undefined));
});

test("資料庫同一個名字一秒只能寫一次：兩位客人同一秒許願都成立、不會回錯誤，目錄兩位都在；老闆只收到一則通知", async () => {
  const s = setup({ ["wn:" + B]: "阿貓" }, { rate: true, gap: 1100 });
  await wishList(s.env);                                                 // 老闆開過後台：有目錄了
  await new Promise((r) => setTimeout(r, 1050));
  const [a, b] = await Promise.all([s.call("/shop/wish", WISH({ text: "甲的許願" }), A), s.call("/shop/wish", WISH({ text: "乙的許願" }), B)]);
  assert.deepEqual([a.status, b.status], [200, 200]);
  assert.ok(s.ops.refused >= 1, "真的有一次被資料庫擋下來（然後重寫成功）");
  assert.deepEqual(JSON.parse(s.m.get("wsx")).rows.map((r) => r[0]).sort(), [A, B]);
  assert.deepEqual((await wishList(s.env)).map((w) => w.text).sort(), ["乙的許願", "甲的許願"]);
  assert.equal(s.sent.length, 1);
  // 同一位客人一秒內送出又拿掉（寫同一筆兩次）：也不會出錯
  const c = await s.call("/shop/wish", WISH({ text: "馬上拿掉的" }), A), d = await s.call("/shop/wish/drop", { id: c.wish.id }, A);
  assert.deepEqual([c.status, d.status, d.wishes.length], [200, 200, 1]);
});

test("資料庫寫不進去（額度用完、暫時壞掉）：回「等幾秒再試」，不留照片、不通知老闆；好了之後同一次送出重送只會有一個", async () => {
  let broken = true;
  const s = setup({}, { fail: (k) => broken && k.startsWith("ws:") }), wish = WISH({ pic: PIC });
  const bad = await s.call("/shop/wish", wish, A);
  assert.deepEqual([bad.status, bad.ok, bad.busy], [503, false, true]); assert.match(bad.error, /等幾秒再試/);
  assert.equal([...s.m.keys()].filter((k) => k.startsWith("wsp:") || k.startsWith("ws:")).length, 0);
  assert.equal(s.sent.length, 0);
  broken = false;
  const ok = await s.call("/shop/wish", wish, A), again = await s.call("/shop/wish", wish, A);
  assert.deepEqual([ok.ok, again.ok, again.wish.id, again.wishes.length], [true, true, ok.wish.id, 1]);
  // 老闆回覆的時候寫不進去：也是一句看得懂的話
  broken = true;
  const r = await s.boss("/admin/api/wish", { uid: A, id: ok.wish.id, st: "look" });
  assert.deepEqual([r.status, r.busy], [503, true]);
  assert.equal(s.rec(A).list[0].st, "new");
});
