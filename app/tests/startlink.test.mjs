// 開 app 的連結（?z= 哪一區、?p= 哪個商品、?go=wish 許願、?m= VIP 的商城）：看得懂、組得出來、亂帶的不收，打開之後真的到那裡
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ROOT, FORBIDDEN, ready } from "./helpers.mjs";
import * as S from "../js/data/session.js";
import { parseStart, startQuery, carryOf, fromCarry, startSay, zoneOf, START_KEYS, itemLink, shareText, lineShareUrl } from "../js/data/startlink.js";
import { listItems } from "../js/data/catalog.js";

await ready();

test("看懂連結：三區（LINE 選單、舊網址的叫法都收）、商品、許願、VIP 的商城", () => {
  for (const [q, want] of [
    ["?z=jp", { z: "jp" }], ["?z=ip", { z: "jp" }], ["?z=shop", { z: "jp" }], ["?z=women", { z: "women" }], ["?z=w", { z: "women" }], ["?z=daigou", { z: "daigou" }], ["?z=dg", { z: "daigou" }], ["?z=WOMEN", { z: "women" }], ["?z=%20dg%20", { z: "daigou" }],
    ["?p=p1a2b3c4", { p: "p1a2b3c4" }], ["?p=R01", { p: "R01" }], ["?p=AB12CD", { p: "AB12CD" }],
    ["?go=wish", { go: "wish" }], ["?go=wish&z=dg", { go: "wish", z: "daigou" }],
    ["?m=abcdefghjkmn", { m: "abcdefghjkmn" }], ["?m=abcdefghjkmn&p=Labc1234", { m: "abcdefghjkmn", p: "Labc1234" }],
    // 一起帶的時候：商城 > 商品 > 許願 > 哪一區
    ["?z=women&p=R01", { p: "R01" }], ["?go=wish&p=R01", { p: "R01" }], ["?m=abcdefghjkmn&z=jp&go=wish", { m: "abcdefghjkmn" }],
    // 別的字（登入代號、追蹤碼）不影響
    ["?t=Uabc.sig&z=jp&utm_source=line", { z: "jp" }],
  ]) assert.deepEqual(parseStart(q), want, q);
});

test("亂帶的一律當沒帶：不會被拿去拼網址、開畫面", () => {
  for (const q of ["", "?", "?z=", "?z=tw", "?z=jp2", "?p=", "?p=a/b", "?p=a.b", "?p=<script>", "?p=" + "a".repeat(41), "?p=a%20b", "?go=home", "?go=wish2", "?m=", "?m=a b", "?x=1", null, undefined, 12, {}])
    assert.equal(parseStart(q), null, String(q));
  // 商城代號不對，後面的商品代號還是當一般商品的連結（要登入）；兩個都不對就什麼都沒有
  assert.deepEqual(parseStart("?m=a/b&p=R01"), { p: "R01" });
  assert.equal(parseStart("?m=a/b&p=c/d"), null);
  assert.equal(zoneOf("__proto__"), ""); assert.equal(zoneOf("constructor"), ""); assert.equal(zoneOf(null), "");
});

test("組連結：順序固定，組出來的自己讀得回來；不認得的欄位不會跑進網址", () => {
  for (const [s, want] of [
    [{ z: "women" }, "?z=women"], [{ z: "dg" }, "?z=daigou"], [{ p: "R01" }, "?p=R01"], [{ go: "wish", z: "daigou" }, "?go=wish&z=daigou"], [{ go: "wish" }, "?go=wish"],
    [{ m: "abcdefghjkmn", p: "Labc1234" }, "?m=abcdefghjkmn&p=Labc1234"], [{ p: "Labc1234", m: "abcdefghjkmn" }, "?m=abcdefghjkmn&p=Labc1234"], [{ m: "abcdefghjkmn" }, "?m=abcdefghjkmn"],
    [{ z: "women", t: "Uabc.sig", evil: "https://x.example" }, "?z=women"], [{ p: "a/b" }, ""], [{ z: "nowhere" }, ""], [{}, ""], [null, ""], [undefined, ""],
  ]) {
    assert.equal(startQuery(s), want, JSON.stringify(s));
    if (want) assert.equal(startQuery(parseStart(want)), want, "讀回來再組一次要一樣");
  }
  assert.deepEqual(START_KEYS, ["z", "p", "go", "m", "b"]);
});

test("還沒登入就點了連結：要去哪變成一小段字交給伺服器，回來讀得出同一個地方；VIP 商城的連結不用登入，不帶", () => {
  for (const [s, text, back] of [
    [{ p: "p1a2b3c4" }, "p-p1a2b3c4", { p: "p1a2b3c4" }], [{ p: "R01" }, "p-R01", { p: "R01" }], [{ z: "women" }, "z-women", { z: "women" }], [{ z: "dg" }, "z-daigou", { z: "daigou" }],
    [{ go: "wish", z: "daigou" }, "wish-daigou", { go: "wish", z: "daigou" }], [{ go: "wish" }, "wish-all", { go: "wish" }],      // 沒指定區的許願（LINE 通知「打開 app 看」）：不硬塞一區，登入完看到的是回覆、不是空表單
  ]) { assert.equal(carryOf(s), text); assert.deepEqual(fromCarry(text), back); }
  for (const s of [null, undefined, {}, { m: "abcdefghjkmn" }, { m: "abcdefghjkmn", p: "Labc1234" }, { p: "a/b" }, { z: "tw" }]) assert.equal(carryOf(s), "", JSON.stringify(s));
  for (const t of ["", "p-", "p-a/b", "p-a.b", "x-1", "z-tw", "wish-tw", "z-women&t=1", "p-" + "a".repeat(41), "https://evil.example", null, undefined, 5]) assert.equal(fromCarry(t), null, String(t));
});

test("登入封面上那一句：說得出要帶他去哪；沒有要去哪就不說", () => {
  assert.match(startSay({ p: "R01" }), /商品/);
  assert.match(startSay({ go: "wish", z: "jp" }), /許願/);
  assert.equal(startSay({ z: "women" }), "登入後直接到「女裝批發」");
  assert.equal(startSay({ z: "jp" }), "登入後直接到「IP批發」");
  assert.equal(startSay({ z: "daigou" }), "登入後直接到「各國代購」");
  assert.equal(startSay(null), ""); assert.equal(startSay({}), "");
});

test("打開 app：帶著連結就直接到那裡，網址列清乾淨（重新整理不會再跳一次）；VIP 商城的連結留著", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });      // 「找不到這個商品」那句提示晚一點才跳，這裡沒有畫面：時間停著，不讓它跳
  const real = { location: globalThis.location, history: globalThis.history };
  let bar = "";
  globalThis.history = { state: null, replaceState: (_, __, u) => { bar = u; } };
  const boot = (await import("../js/shop/boot.js")).default;
  const open = async (search) => { globalThis.location = { search, pathname: "/app/", hash: "" }; bar = "(沒動)"; const r = await boot(); S.stopDemo(); return r; };
  try {
    // 某一區：切過去，留在首頁
    assert.equal(await open("?z=women"), null); assert.equal(S.session.get().line, "women"); assert.equal(bar, "/app/");
    assert.equal(await open("?z=dg&utm_source=line"), null); assert.equal(S.session.get().line, "daigou"); assert.equal(bar, "/app/?utm_source=line", "別的字留著");
    assert.equal(await open("?z=jp"), null); assert.equal(S.session.get().line, "jp");
    // 某個商品：切到它那一區，商品頁疊在首頁上面（按返回回得了首頁）
    assert.deepEqual(await open("?p=w01"), { push: { route: "wproduct", params: { id: "w01" } } }); assert.equal(S.session.get().line, "women"); assert.equal(bar, "/app/");
    assert.deepEqual(await open("?p=d01"), { push: { route: "dproduct", params: { id: "d01" } } }); assert.equal(S.session.get().line, "daigou");
    assert.deepEqual(await open("?p=p001"), { push: { route: "product", params: { id: "p001" } } }); assert.equal(S.session.get().line, "jp");
    // 商品下架了、代號亂打：留在首頁，不會開出空的商品頁
    assert.equal(await open("?p=p999999"), null); assert.equal(await open("?p=a/b"), null);
    // 許願
    assert.deepEqual(await open("?go=wish&z=daigou"), { push: { route: "wish", params: { zone: "daigou" } } }); assert.equal(S.session.get().line, "daigou");
    assert.deepEqual(await open("?go=wish"), { push: { route: "wish", params: { zone: "" } } });
    // 同一串網址不會讀兩次（不能改網址列的地方也一樣）：切回來不會又跳一次
    assert.equal(await open("?z=women"), null); S.setLine("jp");
    globalThis.history = { state: null, replaceState: () => { throw new Error("這裡不能改網址"); } };
    assert.equal(await open("?z=women"), null); assert.equal(S.session.get().line, "women", "不能改網址列還是到得了");
    S.setLine("jp"); const again = await boot(); S.stopDemo(); assert.equal(again, null); assert.equal(S.session.get().line, "jp", "同一串不會再跳一次");
    // VIP 的商城：不用登入，只有那家店（閘門畫面），網址不動（客人重新整理還是那家店）
    globalThis.history = { state: null, replaceState: (_, __, u) => { bar = u; } };
    assert.deepEqual(await open("?m=abcdefghjkmn&p=Labc1234"), { route: "visit", params: { m: "abcdefghjkmn", p: "Labc1234" } }); assert.equal(bar, "(沒動)");
    assert.deepEqual(await open("?m=abcdefghjkmn"), { route: "visit", params: { m: "abcdefghjkmn", p: "" } });
  } finally { S.stopDemo(); globalThis.location = real.location; globalThis.history = real.history; }
});

test("這幾個畫面真的有接：visit（客人點商城連結）、wish（許願）、三種商品頁；visit 不用 VIP、不用登入", () => {
  const main = readFileSync(ROOT + "js/main-shop.js", "utf8");
  for (const r of ["visit", "wish", "product", "dproduct", "wproduct"]) assert.match(main, new RegExp(`\\b${r}: \\(\\) => import\\(`), r);
  assert.match(main, /\bvisit: \(\) => import\("\.\/seller\/visit\.js"\)/, "visit 沒有包在 vip() 裡");
  // 客人點連結的那一頁不能把 ZOARÉ 的購物、會員畫面帶進來（他只認識那家店）
  const visit = readFileSync(ROOT + "js/seller/visit.js", "utf8");
  assert.ok(!/from "\.\.\/shop\//.test(visit), "visit.js 不該用到逛街的畫面");
});

test("每個商品都有自己的連結：三區的商品都組得出來、點開回到同一個商品；分享的字只有品名和連結，不寫價格", () => {
  const base = "https://shop.example";
  for (const line of ["jp", "women", "daigou"]) {
    const items = listItems({ line });
    assert.ok(items.length, line);
    for (const it of items) {
      const url = itemLink(base, it.id);
      assert.ok(url.startsWith(`${base}/app/?p=`), `${it.id} ${url}`);
      assert.deepEqual(parseStart(new URL(url).search), { p: it.id }, it.id);
      const text = shareText(it.name, url), [first, second, ...rest] = text.split("\n");
      assert.equal(second, url); assert.equal(rest.length, 0); assert.ok(first.length > 0);
      assert.ok(!/NT\$|\d{2,}\s*元|VIP|會員/.test(text), `分享的字不寫價格、不提會員：${text}`);
      assert.ok(!FORBIDDEN.test(text), `分享的字不能有不該給客人看的東西：${text}`);
    }
  }
  assert.equal(itemLink(base + "/", "p001"), `${base}/app/?p=p001`, "網站的根後面多一條斜線也一樣");
  for (const bad of ["", "a b", "../x", "<script>", "p".repeat(41), null, undefined]) assert.equal(itemLink(base, bad), "", String(bad));
  assert.equal(shareText("  A\n B  ", "u"), "A B\nu", "品名裡的換行收成一行");
  const line = lineShareUrl(shareText("吉伊卡哇 & 小八", `${base}/app/?p=p001`));
  assert.ok(line.startsWith("https://line.me/R/share?text="));
  assert.equal(decodeURIComponent(line.split("text=")[1]), `吉伊卡哇 & 小八\n${base}/app/?p=p001`);
  // 商品頁真的有掛分享
  for (const f of ["product", "dproduct", "wproduct"]) assert.match(readFileSync(ROOT + `js/shop/${f}.js`, "utf8"), /right: html`\$\{cartBtn\}\$\{ShareButton\(item\)\}\$\{SaveButton\(item\)\}`/, f);
});
