// 首頁自動換封面（tools/week）：做好的圖檢查過才放進網站，不對的整份不收；沒有變就不用再提交
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fair, put, webpSize, write, WHYS } from "./tools/week/put.mjs";
import { left } from "./tools/week/left.mjs";
import { photoKey, putCuts } from "./app/js/data/cut.js";

const AT = Date.UTC(2026, 11, 27);
/** 只有檔頭的透明 WebP：寬、高寫在裡面 */
function webp(w, h, extra = "") {
  const tail = Buffer.from(extra.padEnd(extra.length + (extra.length % 2) + 20, " ")), b = Buffer.alloc(30 + tail.length);
  b.write("RIFF", 0, "latin1"); b.writeUInt32LE(b.length - 8, 4); b.write("WEBPVP8X", 8, "latin1"); b.writeUInt32LE(10, 16); b[20] = 0x10;
  b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3); tail.copy(b, 30);
  return b;
}
function folder(list, pics) {
  const dir = mkdtempSync(join(tmpdir(), "week-"));
  mkdirSync(join(dir, "cut"));
  writeFileSync(join(dir, "list.json"), JSON.stringify(list));
  for (const [id, b] of Object.entries(pics)) writeFileSync(join(dir, "cut", `${id}.webp`), b);
  return dir;
}
const LIST = { at: AT, rules: 1, cuts: { p1abc: [400, 500, "1r3iwp6", 1], R01: [356, 900, "abc", 0] }, no: { p2xyz: ["商品裡面缺一塊", "zz9"] } }, PICS = { p1abc: webp(400, 500), R01: webp(356, 900) };

test("真的去背照：寬高讀得出來；不是透明的 WebP 不收", () => {
  const real = readFileSync(new URL("./app/media/cut/p001.webp", import.meta.url)), size = webpSize(real);
  assert.ok(size && size[0] > 100 && size[1] > 100);
  assert.deepEqual(webpSize(webp(321, 654)), [321, 654]);
  assert.equal(webpSize(readFileSync(new URL("./app/media/logo-cat.png", import.meta.url))), null);
  assert.equal(webpSize(webp(321, 654).subarray(0, 44)), null, "檔案斷掉的");
  assert.equal(webpSize(Buffer.from("<svg onload=alert(1)>".padEnd(60))), null);
});

test("放進網站：新的放、不用的拿掉、一樣的不動；第二次沒有變就說不用換", () => {
  const to = join(mkdtempSync(join(tmpdir(), "site-")), "media/week");
  assert.deepEqual(put(folder(LIST, PICS), to), { put: 2, drop: 0, same: false, total: 2 });
  assert.deepEqual(readdirSync(to).sort(), ["R01.webp", "list.json", "p1abc.webp"]);
  const first = readFileSync(join(to, "list.json"), "utf8");
  assert.deepEqual(JSON.parse(first), LIST);
  // 隔天：同一批、沒有新做的圖，只有時間不一樣
  assert.equal(put(folder({ ...LIST, at: AT + 86400000 }, {}), to).same, true);
  assert.equal(readFileSync(join(to, "list.json"), "utf8"), first, "沒有變就不要改檔案，不然每天都多一次提交");
  // 下一週：換掉一個
  const next = { ...LIST, at: AT + 7 * 86400000, cuts: { p1abc: LIST.cuts.p1abc, p9new: [300, 300, "k9", 1] } };
  assert.deepEqual(put(folder(next, { p9new: webp(300, 300) }), to), { put: 1, drop: 1, same: false, total: 2 });
  assert.ok(existsSync(join(to, "p1abc.webp")) && !existsSync(join(to, "R01.webp")));
});

test("不對的整份不收：奇怪的代號、寫的大小不一樣、沒有圖、別種檔案、原因亂寫", () => {
  const look = (id) => PICS[id] || null, no = (more, pics = look) => assert.throws(() => fair({ ...LIST, ...more }, pics));
  assert.doesNotThrow(() => fair(LIST, look));
  no({ cuts: { "../../worker": [400, 500, "a", 1] } });
  no({ cuts: { p1abc: [400, 501, "a", 1] } });
  no({ cuts: { p1abc: [400, 500, "<b>", 1] } });
  no({ cuts: { p1abc: [400, 500, "a", 1, "多的"] } }, () => webp(400, 499));
  no({ cuts: { nopic: [400, 500, "a", 1] } });
  no({}, () => Buffer.from("not a picture".padEnd(80)));
  no({}, () => webp(400, 500, "x".repeat(300 * 1024)));
  no({ no: { p2: ["照片上寫著別人的字", "a"] } });
  no({ at: 5 });
  assert.throws(() => fair(null, look));
  assert.deepEqual(Object.keys(JSON.parse(write(fair({ ...LIST, note: "多的不收", cuts: { p1abc: [400, 500, "a", 1, "多的"] } }, look)))), ["at", "rules", "cuts", "no"]);
});

test("挑圖那一步寫得出來的原因，這裡都認得", () => {
  const py = readFileSync(new URL("./tools/week/cut.py", import.meta.url), "utf8"), said = [...py.matchAll(/raise No\("([^"]+)"/g)].map((m) => m[1]);
  assert.ok(said.length >= 12);
  for (const w of said) assert.ok(WHYS.includes(w), w);
});

test("放到商品上：照片一樣的才用；店裡換了照片、不在清單上的，照舊放原本的照片", () => {
  const site = "https://shop.test", at = (b) => [{ id: "p1", img: `${b}/shop/i/aa11` }, { id: "p2", img: "https://pics.test/b.jpg" }, { id: "p3", img: "https://pics.test/new.jpg" }, { id: "p4", img: "" }];
  const week = { cuts: { p1: [300, 400, photoKey("/shop/i/aa11"), 1], p2: [500, 200, photoKey("https://pics.test/b.jpg"), 0], p3: [300, 300, photoKey("https://pics.test/old.jpg"), 1], p4: [1, 1, photoKey(""), 1] }, no: { p4: ["照片太小", "a"] } };
  const web = putCuts(at(""), week), app = putCuts(at(site), week, site);
  assert.equal(web[0].cut[3], "/app/media/week/p1.webp");
  assert.equal(app[0].cut[3], `${site}/app/media/week/p1.webp`, "手機 app 要寫完整的網址");
  assert.deepEqual(app[1].cut.slice(0, 2), [500, 200]);
  for (const list of [web, app]) assert.ok(!list[2].cut && !list[3].cut);
  for (const w of [null, undefined, {}, { cuts: 5 }, { cuts: { p1: "x", p2: null } }]) assert.ok(putCuts(at(""), w).every((it) => !it.cut));
});

test("還有幾張沒做過：都做過、夠了就是 0；換了照片、多了新商品、改了規矩才要再做", () => {
  const it = (id, who = id, key = `k${id}`) => ({ id, who, key }), cover = { use: "封面", need: 2, one: true, fit: [0.45, 1.5], items: [it("a"), it("b"), it("c"), it("d", "a"), it("e")] }, all = { use: "女裝", need: 99, items: [it("R1"), it("R2")] };
  assert.equal(left([cover, all], null, 1), 7, "第一次全部都沒做過");
  const had = { rules: 1, cuts: { a: [300, 400, "ka", 1], b: [300, 400, "kb", 1], R1: [300, 900, "kR1", 0] }, no: { R2: ["少了一塊", "kR2"] } };
  assert.equal(left([cover, all], had, 1), 0, "封面夠兩個就停，沒過的不用再做");
  assert.equal(left([cover, all], had, 2), 1, "規矩改了：沒過的再試一次");
  assert.equal(left([{ ...cover, items: [it("新"), ...cover.items] }, all], had, 1), 1, "多了一個新的");
  assert.equal(left([cover, { ...all, items: [it("R1", "R1", "換了照片"), it("R2")] }], had, 1), 1);
  // 太寬的、不能放大的不算封面；同一個角色只算一個
  assert.equal(left([cover], { rules: 1, cuts: { ...had.cuts, a: [900, 300, "ka", 1], b: [300, 400, "kb", 0], d: [300, 400, "kd", 1] }, no: {} }, 1), 2, "c、e 還沒做");
  assert.equal(left([], had, 1), 0);
});
