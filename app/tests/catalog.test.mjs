// 商品資料：給客人看的檔案裡不能有成本、廠商、品番；每個商品該有的欄位都要有
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { RAW, ROOT, NOW, FORBIDDEN, SIMPLIFIED, ready } from "./helpers.mjs";
import { getItem, getPool, listItems, catsOf, seriesOf, familyOf, hotItems, freshItems, closingSoon, clearance, listPools } from "../js/data/catalog.js";

await ready();
const ALLOWED = new Set(["id", "line", "name", "series", "cat", "cats", "type", "img", "imgs", "photo", "g", "v", "unit", "boxed", "packText", "origin", "stock", "shipIn", "pool", "small",
  "addedAgo", "closeIn", "clr", "left", "fam", "variant", "retail", "spec", "hot", "min", "colors", "sizes", "quote", "dg"]);

test("商品檔只有可以給客人看的欄位", () => {
  for (const it of RAW.items) for (const k of Object.keys(it)) assert.ok(ALLOWED.has(k), `${it.id} 多了欄位 ${k}`);
  const text = JSON.stringify(RAW);
  assert.ok(!FORBIDDEN.test(text), "商品檔出現不能給客人看的字：" + (text.match(FORBIDDEN) || [])[0]);
  assert.ok(!/"c0"|"pb"|"cost"|"jan"|"code"|"vendor"|"maker"/i.test(text), "商品檔有成本或廠商欄位");
  assert.ok(!/\b4\d{12}\b/.test(text), "商品檔有 JAN 條碼");
});

test("品名與說明沒有簡體字", () => {
  for (const it of RAW.items) {
    const s = [it.name, it.series, it.type, it.packText, it.spec, it.variant, it.dg?.note, ...(it.colors || []), ...(it.dg?.variants || []).map((v) => v.name)].filter(Boolean).join(" ");
    assert.ok(!SIMPLIFIED.test(s), `${it.id} 有簡體字：${(s.match(SIMPLIFIED) || [])[0]}｜${s.slice(0, 40)}`);
  }
});

test("代號不透明、不重複，圖檔都在", () => {
  const ids = new Set();
  for (const it of RAW.items) {
    assert.match(it.id, /^[pwd]\d{2,3}$/);
    assert.ok(!ids.has(it.id), "重複的代號 " + it.id);
    ids.add(it.id);
    for (const img of [it.img, ...(it.imgs || []), ...(it.dg?.variants || []).map((v) => v.img).filter(Boolean)]) {
      assert.match(img, /^media\/p\/[\w-]+\.jpg$/);
      assert.ok(existsSync(ROOT + img), `${it.id} 的圖不見了：${img}`);
    }
  }
  assert.equal(ids.size, 124);
});

test("每個商品：價格、單位、出貨國、現貨／預購都有", () => {
  for (const it of listItems({})) {
    assert.ok(["jp", "women", "daigou"].includes(it.line));
    assert.ok(["jp", "kr", "cn"].includes(it.origin), it.id);
    assert.ok(["now", "pre"].includes(it.stock), it.id);
    assert.ok(it.name && it.packText !== undefined, it.id);
    if (it.quote) continue;
    assert.ok(Number.isInteger(it.g) && it.g > 0, `${it.id} 一般價`);
    assert.ok(Number.isInteger(it.v) && it.v > 0 && it.v <= it.g, `${it.id} VIP 價不能比一般價貴`);
    assert.ok(Number.isInteger(it.unit) && it.unit >= 1, `${it.id} 訂購單位`);
    if (it.stock === "pre" && it.line === "jp") assert.ok(it.shipText && it.shipAt > NOW, `${it.id} 預購要有出貨時間`);
    if (it.pool) assert.ok(getPool(it.pool), `${it.id} 的湊單組不存在`);
    if (it.small) {
      assert.equal(it.small.g, Math.ceil(it.g * 1.05), `${it.id} 少量叫貨是一般價加 5%（無條件進位）`);
      assert.ok(it.small.unit >= 1 && it.small.unit <= it.unit, `${it.id} 少量叫貨的單位不會比一般叫貨大`);
      assert.ok(!it.boxed && it.stock === "pre" || !it.boxed, `${it.id} 整盒的商品沒有少量叫貨`);
      assert.equal(getPool(it.small.pool)?.kind, "small");
    }
    if (it.line === "women") assert.equal(it.min, 2);
    if (it.clr) assert.ok(it.left > 0 && !it.pool, `${it.id} 跳樓大拍賣有剩餘數量、不湊單`);
  }
});

test("湊單組：只給百分比和大約目標，名稱是代號", () => {
  const pools = listPools();
  assert.ok(pools.length >= 10);
  for (const p of pools) {
    assert.ok(p.pct >= 0 && p.pct <= 100);
    assert.match(p.target, /^約 NT\$(30,000|10,000)$/);
    assert.equal(p.target, p.kind === "small" ? "約 NT$10,000" : "約 NT$30,000");
    assert.deepEqual(Object.keys(p).filter((k) => /amount|sum|total|vendor|maker|name$/.test(k)), [], "湊單組不能帶金額或廠商");
    assert.match(p.label, /^(湊單組 [A-Z]\d|少量・.+)$/);
  }
});

test("三條線、分類、系列、同款都查得到", () => {
  assert.equal(listItems({ line: "jp" }).length, 100);
  assert.equal(listItems({ line: "women" }).length, 19);
  assert.equal(listItems({ line: "daigou" }).length, 5);
  assert.ok(catsOf("jp").length >= 8 && catsOf("women").length >= 2 && catsOf("daigou").length >= 2);
  for (const c of catsOf("jp")) assert.ok(c.count > 0 && listItems({ line: "jp", cat: c.id }).length === c.count, `分類 ${c.name} 數量對不上`);
  assert.ok(seriesOf("jp").length > 3);
  const withFam = listItems({ line: "jp" }).find((i) => i.fam);
  assert.ok(familyOf(withFam).length >= 2 && familyOf(withFam).every((i) => i.fam === withFam.fam));
  assert.equal(clearance().length, 6);
  assert.ok(hotItems("jp", 6).length === 6 && freshItems("jp", 6).length === 6);
});

test("搜尋、篩選、排序", () => {
  const first = listItems({ line: "jp" })[0];
  const word = first.series || first.name.slice(0, 2);
  assert.ok(listItems({ line: "jp", q: word }).some((i) => i.id === first.id));
  assert.equal(listItems({ q: "這個字不會出現在任何商品zzz" }).length, 0);
  const asc = listItems({ line: "jp", sort: "price-asc" }).map((i) => i.g);
  assert.deepEqual(asc, [...asc].sort((a, b) => a - b));
  const desc = listItems({ line: "jp", sort: "price-desc" }).map((i) => i.g);
  assert.deepEqual(desc, [...desc].sort((a, b) => b - a));
  assert.ok(listItems({ line: "jp", stock: "pre" }).every((i) => i.stock === "pre"));
  assert.ok(listItems({ line: "jp", origin: "kr" }).every((i) => i.origin === "kr"));
  assert.equal(listItems({ line: "jp", limit: 5 }).length, 5);
});

test("快結單：有結單時間、由近到遠", () => {
  const list = closingSoon(8);
  assert.ok(list.length >= 3);
  const ts = list.map((i) => i.deadline);
  assert.ok(ts.every((t) => t > NOW));
  assert.deepEqual(ts, [...ts].sort((a, b) => a - b));
  assert.equal(getItem(list[0].id).deadline, list[0].deadline);
});

test("數量詞用「隻」：品名和湊單組名稱不會出現「雙只」「兩只」", () => {
  const bad = /[雙兩]只/;
  for (const it of listItems()) assert.doesNotMatch(it.name, bad, `${it.id} ${it.name}`);
  for (const p of listPools()) assert.doesNotMatch(p.label, bad, `${p.id} ${p.label}`);
  for (const it of RAW.items) assert.doesNotMatch(it.name, bad, `${it.id} ${it.name}`);
  for (const p of RAW.pools) assert.doesNotMatch(p.label, bad, `${p.id} ${p.label}`);
  assert.ok(RAW.items.some((it) => /雙隻/.test(it.name)), "原本寫「雙只」的品名改成「雙隻」了");
});

test("規格那一行只講商品本身：交期、叫貨方式由標示和湊單進度來講，兩邊才不會打架", () => {
  for (const it of listItems({ line: "jp" })) assert.doesNotMatch(it.spec || "", /叫貨|週到|天到|到貨|湊/, `${it.id}：${it.spec}`);
});

test("用大小、尺寸篩選：只留讀得出尺寸又在那一段的，沒有尺寸的不會混進來", async () => {
  const Z = await import("../js/data/size.js");
  const jp = listItems({ line: "jp" }), sized = jp.filter((i) => Z.bandOf(i));
  assert.ok(sized.length >= 20 && sized.length < jp.length, "示範商品有夠多款有尺寸，也有沒尺寸的");
  let sum = 0;
  for (const [id] of Z.BANDS) {
    const got = listItems({ line: "jp", band: id });
    assert.ok(got.length > 0, `「${id}」這一段要有商品`);
    for (const it of got) assert.equal(Z.bandOf(it), id, it.id);
    sum += got.length;
  }
  assert.equal(sum, sized.length, "三段加起來＝有尺寸的全部");
  assert.deepEqual(listItems({ line: "jp", band: "沒有這一段" }), []);
  // 可以跟別的條件一起用，排序也照舊
  const both = listItems({ line: "jp", band: "s", stock: "現貨", sort: "priceUp" });
  for (const it of both) assert.ok(it.stock === "現貨" && Z.bandOf(it) === "s");
  for (let i = 1; i < both.length; i++) assert.ok(both[i - 1].g <= both[i].g);
  // 女裝看的是有沒有這個尺寸
  const women = listItems({ line: "women" }), m = listItems({ line: "women", size: "M" });
  assert.ok(m.length > 0 && m.length < women.length);
  for (const it of m) assert.ok(it.sizes.includes("M"), it.id);
  assert.deepEqual(listItems({ line: "women", size: "5XL" }), []);
  assert.deepEqual(listItems({ line: "jp", size: "M" }), [], "一般商品沒有衣服尺寸");
});

test("示範商品的尺寸：有尺寸的都讀得出來、寫給客人看的那一行沒有外文和奇怪的數字", async () => {
  const Z = await import("../js/data/size.js");
  let n = 0;
  for (const it of RAW.items) {
    const s = Z.sizeOf(it);
    if (!s) continue;
    n++;
    const text = Z.sizeText(s);
    assert.match(text, /公分/, `${it.id}：${text}`);
    assert.ok(!/[ぁ-んァ-ヶ]|undefined|NaN|null/.test(text), `${it.id}：${text}`);
    if (!s.foot) assert.ok(Z.longest(s) > 0 && Z.longest(s) <= 400, `${it.id} 的尺寸不合理：${text}`);
    assert.ok(Z.sizeShort(it).length > 0 && Z.sizeShort(it).length <= 14, `${it.id} 卡片上的尺寸太長：${Z.sizeShort(it)}`);
  }
  assert.ok(n >= 24, `有尺寸的示範商品只有 ${n} 款`);
  for (const it of RAW.items.filter((i) => i.line === "women")) {
    const c = Z.chartOf(it);
    if (!c) continue;
    assert.ok(c.cols.length >= 1 && c.rows.length >= 1 && c.rows.every((r) => r.v.some((v) => v > 0)), it.id);
    for (const line of Z.sizeLines(it)) assert.match(line, /^.+：.+ \d+(\.\d)? 公分$/, `${it.id}：${line}`);
  }
});

test("示範的倒數：重新整理接著倒數，不會從頭開始；過了四個半小時才換新的一輪", async () => {
  const box = new Map(), was = [globalThis.localStorage, globalThis.fetch];
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: (k) => box.delete(k), get length() { return box.size; }, key: (i) => [...box.keys()][i] ?? null } });
  globalThis.fetch = async () => ({ ok: true, json: async () => structuredClone(RAW) });
  try {
    const open = async (n) => { const C = await import(`../js/data/catalog.js?again=${n}`); await C.loadCatalog(); return C.closingSoon(1)[0].deadline; };      // 每次都是重新打開
    const first = await open(1);
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(await open(2), first, "重新整理以後，結單時間要一樣");
    const key = [...box.keys()].find((k) => /round/.test(k)), kept = JSON.parse(box.get(key)), back = JSON.stringify(kept).replace(String(first - 5 * 3600e3), String(first - 10 * 3600e3));
    box.set(key, back);                                                                       // 假裝是五個小時前打開的
    assert.ok(await open(3) > first, "放太久要換新的一輪，不能都結單了");
  } finally {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: was[0] });
    globalThis.fetch = was[1];
  }
});
