// 商品照讀不到、一張都沒有的時候放什麼：商城放店裡的標誌；VIP 自己的店不能出現我們的標誌，放一張畫的小卡
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ROOT, ready } from "./helpers.mjs";
import { listItems } from "../js/data/catalog.js";
import { hasCut, noBroken, noPhoto, shotSrc } from "../js/core/shot.js";
import { spareOf } from "../js/seller/face.js";
import { tileOf } from "../js/seller/tile.js";

await ready();
const LOGO = "media/logo-cat.png", ALL = listItems({});
/** 假的 <img>：只記得現在是哪一張、掛了什麼名字 */
const pic = (src) => { const names = new Set(); return { src, dataset: {}, classList: { add: (x) => names.add(x), contains: (x) => names.has(x) }, names }; };
/** 一直讀不到：每換一張就再壞一次，看它最後停在哪一張 */
function broken(item, spare) {
  const i = pic(shotSrc(item)), no = noBroken(item, spare), seen = [i.src];
  for (let n = 0; n < 6; n++) { no({ currentTarget: i }); if (i.src === seen.at(-1)) break; seen.push(i.src); }
  return { seen, last: i.src, miss: i.names.has("is-miss") };
}

test("商城：去背的讀不到先換原本的照片，再讀不到才放標誌；標誌也讀不到就停，不會一直換", () => {
  const cut = ALL.find((i) => hasCut(i) && i.img !== shotSrc(i)), flat = ALL.find((i) => !hasCut(i) && i.img && i.img !== LOGO);
  assert.deepEqual(broken(cut).seen, [shotSrc(cut), cut.img, LOGO]); assert.ok(broken(cut).miss);
  assert.deepEqual(broken(flat).seen, [flat.img, LOGO]); assert.ok(broken(flat).miss);
});

test("VIP 自己的店：照片讀不到放畫的小卡，不管壞幾次都不會出現我們的標誌", () => {
  for (const item of [ALL.find((i) => hasCut(i)), ALL.find((i) => !hasCut(i)), { id: "x1", name: "沒有照片的", line: "jp", type: "絨毛娃娃", img: "" }]) {
    const { seen, last, miss } = broken(item, spareOf(item));
    assert.ok(!seen.includes(LOGO), `${item.name}：${seen.map((s) => String(s).slice(0, 40))}`); assert.equal(last, spareOf(item)); assert.ok(!miss);
  }
});

test("一張照片都沒有的看得出來；小卡的圖案跟著分類，衣服就畫衣服", () => {
  const cut = ALL.find((i) => hasCut(i)), bare = { id: "zz-1", name: "襯衫", line: "women", type: "上衣" };
  assert.ok(noPhoto({ ...bare, img: "" })); assert.ok(noPhoto({ ...bare, img: LOGO })); assert.ok(noPhoto(bare)); assert.ok(!noPhoto({ ...bare, img: "https://a.test/1.jpg" }));
  assert.ok(!noPhoto({ ...cut, img: "" }), "有去背照的，原本的照片不見了也還有得放");
  assert.equal(spareOf(bare), tileOf({ id: "zz-1", name: "襯衫", cat: "衣服" })); assert.ok(!decodeURIComponent(spareOf(bare)).includes("logo"));
});

test("商城每一張商品照都有退路，店裡的照片都帶著小卡", () => {
  const read = (p) => readFileSync(ROOT + p, "utf8");
  // 每一個 <img src=${…}> 到下一個標籤為止，都要寫照片讀不到的時候怎麼辦
  for (const p of ["js/shop/cards.js", "js/shop/dproduct.js", "js/core/shot.js", "js/core/sizes.js"]) for (const tag of read(p).split("<img").slice(1).map((x) => x.split(/<\/?[a-z]|`/)[0]).filter((x) => /^[^`]*src=\$\{/.test(x))) assert.match(tag, /@error=/, `${p}：${tag.slice(0, 90)}`);
  assert.match(read("js/seller/face.js"), /Shot\(item, \{.*spare: spareOf\(item\)/); assert.match(read("js/seller/itemsheet.js"), /SizeBoard\(info, \{.*spare: spareOf\(item\)/);
});
