// js/core/number.js：數字格子怎麼讀打進來、貼進來的字
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { numberIn, tidy, lastFive, mobileOf } from "../js/core/number.js";
import { ROOT } from "./helpers.mjs";

const cm = (t, last) => numberIn(t, { places: 1, max: 5, last });          // 尺寸：小數一位
const price = (t, last) => numberIn(t, { max: 5, last });                  // 售價、成本：整數

test("數字格子：尺寸貼上去的各種寫法都讀得對，不會變成別的數字", () => {
  for (const [text, want] of [
    ["12.5", "12.5"], ["約 12.5 公分", "12.5"], ["寬度 12.5", "12.5"], ["12.5cm", "12.5"], ["１２．５", "12.5"], ["約１２０公分", "120"],
    ["1,200", "1200"], ["12,5", "12.5"], ["12.56", "12.5"], ["12 x 5 x 3 cm", "12"], ["寬 12. 深 5", "12"], ["No.12", "12"], ["-5", "5"],
    ["", ""], ["公分", ""], [null, ""], [undefined, ""], [12, "12"], ["007", "7"], ["0.5", "0.5"], ["00.5", "0.5"], ["0", "0"],
  ]) assert.equal(cm(text), want, `「${text}」`);
});

test("數字格子：一個字一個字打，每一步都接得下去", () => {
  const type = (read, keys) => { let box = ""; const seen = []; for (const k of keys) { box = read(box + k, box); seen.push(box); } return seen; };
  assert.deepEqual(type(cm, "12.5"), ["1", "12", "12.", "12.5"]);
  assert.deepEqual(type(cm, "12.56"), ["1", "12", "12.", "12.5", "12.5"], "小數第二位不收");
  assert.deepEqual(type(cm, ".5"), [".", ".5"]);
  assert.deepEqual(type(cm, "12,5"), ["1", "12", "12.", "12.5"], "數字鍵盤只有逗號的手機");
  assert.deepEqual(type(cm, "1..5"), ["1", "1.", "1.", "1.5"]);
  assert.deepEqual(type(cm, "1.,5"), ["1", "1.", "1.", "1.5"]);
  assert.deepEqual(type(cm, "公1分5"), ["", "1", "1", "15"]);
  assert.deepEqual(type(price, "1.5-0"), ["1", "1", "15", "15", "150"], "整數的格子，小數點也是不能打的字");
  assert.deepEqual(type(cm, "05"), ["0", "5"]);
  assert.deepEqual(type(price, "1,290"), ["1", "1", "12", "129", "1290"]);
  assert.deepEqual(type(price, "１２９０"), ["1", "12", "129", "1290"]);
  assert.deepEqual(type(price, "123456"), ["1", "12", "123", "1234", "12345", "12345"], "第六個字不收");
  assert.deepEqual(type(cm, "1234.5"), ["1", "12", "123", "1234", "1234.", "1234."]);
});

test("數字格子：售價貼上去的各種寫法", () => {
  for (const [text, want] of [
    ["NT$1,290", "1290"], ["售價 1290 元", "1290"], ["1290.00", "1290"], ["1,290.50", "1290"], ["$ 12,900", "12900"], ["ＮＴ＄１，２９０", "1290"], ["1,290 元（含運）", "1290"], ["免費", ""],
  ]) assert.equal(price(text), want, `「${text}」`);
});

test("數字格子：太長的不切一半變成別的數字，格子照原本的", () => {
  assert.equal(price("1234567"), "", "空的格子還是空的");
  assert.equal(price("1234567", "710"), "710");
  assert.equal(price("NT$1,234,567", "710"), "710");
  assert.equal(cm("12345678", "12.5"), "12.5");
  assert.equal(numberIn("99999", { max: 5 }), "99999");
  assert.equal(numberIn("0000099", { max: 5 }), "99", "前面的 0 不算長度");
});

test("數字格子：在中間誤按一個不能打的字，後面的數字不會不見", () => {
  for (const c of ["a", " ", "-", ".", ",", "ㄅ", "元"]) for (let i = 0; i <= 4; i++) assert.equal(price("1290".slice(0, i) + c + "1290".slice(i), "1290"), "1290", `第 ${i} 個字後面打「${c}」`);
  for (const c of ["a", " ", "-", ".", ",", "ㄅ", "公"]) for (let i = 0; i <= 4; i++) assert.equal(cm("12.5".slice(0, i) + c + "12.5".slice(i), "12.5"), "12.5", `第 ${i} 個字後面打「${c}」`);
  assert.equal(cm("1.20", "120"), "1.2", "沒有小數點的，中間可以補一個");
});

test("數字格子：隨便亂貼，讀出來的一定是一個像樣的數字、不會超過長度", () => {
  let seed = 7;
  const rand = (n) => (seed = (seed * 48271) % 2147483647) % n, bits = [..."0123456789012345678901234567890１２３,，.．。 -+x×約寬公分NT$元\n\t"];
  for (let i = 0; i < 20000; i++) {
    const text = Array.from({ length: rand(14) }, () => bits[rand(bits.length)]).join("");
    for (const places of [0, 1]) {
      const v = numberIn(text, { places, max: 5, last: "9" });
      assert.match(v, places ? /^(?:\d*\.?\d?)$/ : /^\d*$/, JSON.stringify(text));
      assert.ok(v.length <= 5, JSON.stringify(text));
      assert.ok(!/^0\d/.test(v), JSON.stringify(text));
      assert.equal(numberIn(v, { places, max: 5 }), v, `讀過的再讀一次不會變：${JSON.stringify(text)} → ${v}`);
    }
  }
});

test("數字格子：整理過的字放回格子裡，游標留在原來的地方；本來就對的不去動它", () => {
  // | 是游標；回傳整理完的樣子
  const run = (shown, opts) => {
    const at = shown.indexOf("|"), moved = [];
    const box = { value: shown.replace("|", ""), selectionEnd: at, setSelectionRange: (a, b) => { moved.push([a, b]); box.selectionEnd = b; } };
    const got = tidy(box, opts);
    assert.equal(got, box.value, "回傳的就是格子裡的字");
    return { shown: `${box.value.slice(0, box.selectionEnd)}|${box.value.slice(box.selectionEnd)}`, moved: moved.length };
  };
  assert.deepEqual(run("12|90", { max: 5, last: "190" }), { shown: "12|90", moved: 0 }, "對的不動（動了，手機的選字會跳掉）");
  assert.deepEqual(run("12a|90", { max: 5, last: "1290" }), { shown: "12|90", moved: 1 }, "中間打了不能打的字");
  assert.deepEqual(run("1２|90", { max: 5, last: "190" }), { shown: "12|90", moved: 1 }, "中間打了全形");
  assert.deepEqual(run("999|999", { max: 5, last: "99999" }), { shown: "99|999", moved: 1 }, "滿了還打：不收，游標退回去");
  assert.deepEqual(run("約 12.5 公分|", { places: 1, max: 5 }), { shown: "12.5|", moved: 1 }, "貼上的在最後面");
  assert.deepEqual(run("公|分", { max: 5 }), { shown: "|", moved: 1 });
  const plain = { value: "１２", get selectionEnd() { return null; }, setSelectionRange() { throw new Error("這種格子不給動游標"); } };
  assert.equal(tidy(plain, { max: 5 }), "12", "不給動游標的格子也要能整理");
  assert.equal(plain.value, "12");
});

test("後五碼：整個帳號貼進來拿最後五個；填滿了多打的不理；全形也收", () => {
  assert.equal(lastFive("12345"), "12345");
  assert.equal(lastFive("0123-4567-89012"), "89012", "不是最前面五個");
  assert.equal(lastFive("帳號 012 345 678 901 234"), "01234");
  assert.equal(lastFive("末五碼：54321"), "54321");
  assert.equal(lastFive("１２３４５"), "12345");
  assert.equal(lastFive("123456", "12345"), "12345", "填滿了又多打一個");
  assert.equal(lastFive("123456", ""), "23456", "一次貼六個：最後五個");
  assert.equal(lastFive("abc"), "");
  let box = "";
  for (const k of "9876543") box = lastFive(box + k, box);
  assert.equal(box, "98765");
});

test("手機：手機自動填的 +886、空格、全形都收，存成同一種寫法；不是台灣手機的不收", () => {
  for (const t of ["0912345678", "0912-345-678", "0912 345 678", "+886 912 345 678", "+886-912-345-678", "886912345678", "+886 (0)912 345 678", "00886912345678", "０９１２３４５６７８"]) assert.equal(mobileOf(t), "0912-345-678", t);
  for (const t of ["", "912345678", "091234567", "09123456789", "02-2345-6789", "+81 90 1234 5678", "+886 2 2345 6789", "電話"]) assert.equal(mobileOf(t), "", t);
});

test("打數字的格子都不寫 maxlength（貼上的字會先被切短才讀，數字就錯了）", () => {
  const files = readdirSync(ROOT + "js", { recursive: true }).filter((f) => String(f).endsWith(".js"));
  let boxes = 0;
  for (const f of files) for (const [tag] of readFileSync(`${ROOT}js/${f}`, "utf8").matchAll(/<input\b(?:[^>]|=>)*?>/g)) {
    if (!/inputmode="?(numeric|decimal)/.test(tag)) continue;
    boxes++;
    assert.doesNotMatch(tag, /maxlength/, `${f}：${tag.slice(0, 120)}`);
  }
  assert.ok(boxes >= 6, `只找到 ${boxes} 個數字格子，是不是找的方法壞了`);
});
