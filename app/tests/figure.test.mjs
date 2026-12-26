// bot 角色：造型清單、上色、眼睛顏色、自己放的圖
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SIDE, MATERIALS, paint, toneAt, unpack } from "../js/core/figure.js";
import { LOOKS, FIG_KINDS, FIG_MATS, getLook, isLook, isPic } from "../js/data/figures.js";
import { BOT_COLORS, botColor, figOf, isBotColor } from "../js/data/palette.js";
import * as C from "../js/data/crew.js";

const N = SIDE * SIDE;
/** 一顆球（右半邊是深一階、最下面一條是玻璃） */
function ball() {
  const s = { nx: new Uint8Array(N).fill(128), ny: new Uint8Array(N).fill(128), light: new Uint8Array(N).fill(190), alpha: new Uint8Array(N), deep: new Uint8Array(N), glass: new Uint8Array(N), glow: new Uint8Array(N), box: [28, 28, 260, 260] };
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
    const x = (i - 144) / 116, y = (144 - j) / 116, p = j * SIDE + i;
    if (x * x + y * y > 1) continue;
    s.alpha[p] = 255; s.nx[p] = Math.round((x + 1) * 127.5); s.ny[p] = Math.round((y + 1) * 127.5);
    if (x > 0.5) s.deep[p] = 255;
    if (y < -0.8) { s.glass[p] = 255; s.deep[p] = 0; }
  }
  return s;
}
const at = (pic, x, y) => { const o = (Math.round(y * pic.side) * pic.side + Math.round(x * pic.side)) * 4; return [...pic.data.slice(o, o + 4)]; };

test("50 個造型：代號不重複、每個都有檔案（單檔不超過 40 KB）、眼睛都在圖裡", () => {
  assert.equal(LOOKS.length, 50);
  assert.equal(new Set(LOOKS.map((l) => l.id)).size, 50);
  assert.equal(new Set(LOOKS.map((l) => l.name)).size, 50, "名字也不重複");
  for (const l of LOOKS) {
    const f = fileURLToPath(new URL(`../media/bots/${l.id}.webp`, import.meta.url));
    assert.ok(existsSync(f), `${l.name} 的檔案`);
    assert.ok(statSync(f).size < 40 * 1024, `${l.name} 太大`);
    assert.ok(FIG_KINDS.some((k) => k.id === l.kind));
    for (const e of [...l.ex, l.ey]) assert.ok(e > 0.1 && e < 0.9, `${l.name} 的眼睛位置`);
    assert.ok(l.ex[0] < l.ex[1]);
  }
  assert.equal(getLook("沒有這個").id, LOOKS[0].id);
  assert.deepEqual(MATERIALS.map((m) => m.id), FIG_MATS.map((m) => m.id), "畫得出來的材質＝可以選的材質");
});

test("上色：外面是透明的、裡面有顏色、五種材質都不一樣、小張的就是一半", () => {
  const s = ball(), seen = new Set();
  for (const m of FIG_MATS) {
    const pic = paint(s, m.id, BOT_COLORS[1].fig);
    assert.equal(pic.side, SIDE);
    assert.deepEqual(at(pic, 0.02, 0.02), [0, 0, 0, 0], "角落是透明的");
    const mid = at(pic, 0.45, 0.45);
    assert.equal(mid[3], 255);
    seen.add(mid.join());
    const half = paint(s, m.id, BOT_COLORS[1].fig, 2);
    assert.equal(half.side, SIDE / 2);
    at(half, 0.45, 0.45).forEach((v, i) => assert.ok(Math.abs(v - mid[i]) < 30, `${m.name} 小張的顏色差太多`));
  }
  assert.equal(seen.size, 5);
});

test("不認得的材質當霧面，不會畫不出來", () => {
  const s = ball();
  assert.deepEqual(at(paint(s, "沒有", BOT_COLORS[0].fig), 0.4, 0.4), at(paint(s, "matte", BOT_COLORS[0].fig), 0.4, 0.4));
});

test("眼睛：亮的身體用深色、暗的身體用白色", () => {
  const look = { ex: [0.42, 0.58], ey: 0.5 }, s = ball();
  assert.ok(toneAt(paint(s, "matte", botColor("silver").fig), look) > 0.4);
  assert.ok(toneAt(paint(s, "matte", ["#26304f", "#0a0d1c", "#4a5a90"]), look) < 0.16);
});

test("8 格的圖拆得回來，身體的範圍也找得到", () => {
  const w = SIDE * 4, px = new Uint8ClampedArray(w * SIDE * 2 * 4), s = ball();
  [s.nx, s.ny, s.light, s.alpha, s.deep, s.glass, s.glow].forEach((c, k) => { for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) px[(((k >> 2) * SIDE + j) * w + (k % 4) * SIDE + i) * 4] = c[j * SIDE + i]; });
  const u = unpack(px);
  assert.deepEqual(u.box, [28, 28, 261, 261]);
  assert.equal(u.alpha[144 * SIDE + 144], 255);
  assert.equal(u.deep[144 * SIDE + 250], 255);
});

test("顏色：18 個內建的都有身上三色；自己調的也有；不認得的不收", () => {
  const hex = /^#[0-9a-f]{6}$/;
  for (const c of [...BOT_COLORS, botColor("c:210:vivid"), botColor("c:95:soft"), botColor("c:0:deep")]) { assert.equal(c.fig.length, 3, c.id); for (const x of [...c.fig, c.a, c.b]) assert.match(x, hex); }
  assert.match(botColor("c:210:vivid").name, /自己調/);
  assert.ok(isBotColor("c:210:vivid") && isBotColor("ice"));
  assert.ok(!isBotColor("c:999:vivid") && !isBotColor("url(x)") && !isBotColor(undefined));
  figOf("#6ee7f9").forEach((x) => assert.match(x, hex));
});

test("每個 bot 一開始的角色都不一樣；換了記得住，亂給的不收", () => {
  C.resetCrew();
  const looks = [C.chiefLook().look, ...C.listBots().map((b) => b.look)];
  assert.equal(new Set(looks).size, looks.length);
  for (const x of looks) assert.ok(isLook(x));
  C.saveBot({ id: "cs", look: "fox", mat: "holo", color: "c:12:soft" });
  assert.deepEqual([C.getBot("cs").look, C.getBot("cs").mat, C.getBot("cs").color], ["fox", "holo", "c:12:soft"]);
  C.saveBot({ id: "cs", look: "../../x", mat: "塑膠", color: "red" });
  assert.deepEqual([C.getBot("cs").look, C.getBot("cs").mat, C.getBot("cs").color], ["fox", "holo", "c:12:soft"]);
  const b = C.saveBot({ name: "新來的", ai: "claude" });
  assert.ok(!looks.includes(b.look), "新 bot 先給還沒人用的造型");
  C.dressChief({ look: "orb", mat: "metal", color: "rose" });
  assert.deepEqual(C.chiefLook(), { look: "orb", mat: "metal", color: "rose", pic: "" });
  C.dressChief({ color: "" });
  assert.equal(C.chiefLook().color, "", "調度員可以改回跟著主色");
  C.resetCrew();
});

test("以前存的名單沒有角色：打開時補上，其他不動", () => {
  C.resetCrew();
  const old = JSON.parse(JSON.stringify(C.crew.get()));
  for (const b of old.bots) { delete b.look; delete b.mat; delete b.pic; }
  old.chief = { name: "阿財", named: true };
  old.bots[0].name = "小客";
  C.crew.load(old);
  assert.equal(C.chiefName(), "阿財");
  assert.equal(C.chiefLook().look, "phones");
  assert.equal(C.listBots()[0].name, "小客");
  assert.equal(new Set(C.listBots().map((b) => b.look)).size, C.listBots().length);
  C.resetCrew();
});

test("自己放的圖：只收圖片、太大的不收，可以拿掉", () => {
  const ok = "data:image/png;base64,iVBORw0KGgo=";
  assert.ok(isPic(ok));
  for (const bad of ["https://x.y/z.png", "data:text/html;base64,AAAA", 'data:image/png;base64,AA" onerror="x', "data:image/svg+xml;base64,AAAA", `data:image/png;base64,${"A".repeat(200000)}`, 5, null]) assert.ok(!isPic(bad), String(bad).slice(0, 30));
  C.resetCrew();
  C.saveBot({ id: "copy", pic: ok });
  assert.equal(C.getBot("copy").pic, ok);
  C.saveBot({ id: "copy", pic: "javascript:1" });
  assert.equal(C.getBot("copy").pic, ok);
  C.saveBot({ id: "copy", pic: "" });
  assert.equal(C.getBot("copy").pic, "");
  C.resetCrew();
});
