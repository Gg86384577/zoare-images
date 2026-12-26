// 官方 LINE 的三區：app 裡「用 LINE 問」的話，最前面帶著是從哪一區問的（老闆 12/24：LINE 官方一樣分三區）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./helpers.mjs";
import { LINE_ZONES, zoneMark, zoneSay, zoneOfLine } from "../js/data/linezone.js";
import { WISH_ZONES } from "../js/data/wishrules.js";
import { wishView } from "../js/shop/wish.js";

const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("三區的名字、順序跟許願、LINE 選單同一套；每一區有自己的記號", () => {
  assert.deepEqual(LINE_ZONES, [["jp", "IP批發"], ["women", "女裝批發"], ["daigou", "各國代購"]]);
  assert.deepEqual(LINE_ZONES, WISH_ZONES);
  assert.equal(zoneMark("jp"), "【IP批發】"); assert.equal(zoneMark("women"), "【女裝批發】"); assert.equal(zoneMark("daigou"), "【各國代購】");
  for (const x of ["", "ask", "vip", undefined, null, "constructor", "__proto__"]) assert.equal(zoneMark(x), "", String(x));
  assert.equal(zoneOfLine("women"), "women"); assert.equal(zoneOfLine("daigou"), "daigou");
  for (const x of ["jp", "", undefined, null, "kr", "toString"]) assert.equal(zoneOfLine(x), "jp", String(x));
});

test("話的最前面帶上那一區；已經有記號就換掉，不會疊兩個；沒指定哪一區就原樣", () => {
  assert.equal(zoneSay("women", "想問女裝報價：短版外套\n米白 M × 2 件"), "【女裝批發】想問女裝報價：短版外套\n米白 M × 2 件");
  assert.equal(zoneSay("daigou", ""), "【各國代購】");
  assert.equal(zoneSay("daigou"), "【各國代購】");
  assert.equal(zoneSay("jp", "【女裝批發】想問尺寸"), "【IP批發】想問尺寸");
  assert.equal(zoneSay("jp", " 【 IP批發 】 想問尺寸"), "【IP批發】想問尺寸");
  assert.equal(zoneSay("", "你好，我想刪除我在 ZOARÉ 的帳號和資料。"), "你好，我想刪除我在 ZOARÉ 的帳號和資料。");
  assert.equal(zoneSay("ask", "【女裝批發】想問"), "【女裝批發】想問", "沒有這一區：原樣，不動客人的字");
  assert.equal(zoneSay(undefined, null), "");
  assert.equal(zoneSay("jp", "想問【女裝批發】的報價"), "【IP批發】想問【女裝批發】的報價", "只看最前面");
});

test("每個「用 LINE 問」都接上了：商品、許願、訂單帶自己那一區；一般的入口讓客人選；跟哪一區無關的不帶", () => {
  const home = read("js/shop/home.js"), app = read("js/shop/lineapp.js");
  assert.match(app, /export function LineLink\(label = "打開 LINE", getText = "", cls = "btn-block", zone = ""\)/);
  assert.match(app, /lineUrl\(zoneSay\(now\(zone\), now\(getText\)\)\)/);
  assert.match(app, /export function ZonePick\(/);
  assert.match(home, /zone === "ask" \? ZonePick\(session\.get\(\)\.line\)/);
  assert.match(home, /message = zoneSay\(zone, message\)/, "寫好的話最前面看得到是哪一區，客人可以改");
  assert.match(read("js/shop/product.js"), /zone: zoneOfLine\(item\.line\)/);
  assert.match(read("js/shop/wproduct.js"), /zone: "women"/);
  for (const [zone] of WISH_ZONES) assert.equal(wishView({ id: "W1", st: "found", zone, from: "jp", text: "吊飾", qty: 6, when: "now", at: 1, reply: "找到了" }).ask.zone, zone);
  assert.match(read("js/shop/wish.js"), /openLineSheet\(v\.ask\)/);
  assert.match(read("js/shop/fee.js"), /想問運費：`[\s\S]*LineLink\(v\.go, v\.ask, "btn-block", "daigou"\)/);
  assert.match(read("js/shop/order.js"), /openLine\(order\.id, zoneOfLine\(order\.line\)\)/);
  assert.match(read("js/shop/order.js"), /pick = orderId \? null : ZonePick\(session\.get\(\)\.line\)/);
  assert.match(read("js/shop/help.js"), /openLineSheet\(\{ zone: "ask" \}\)/);
  // 檢舉商城、老闆的後台：跟哪一區沒關係，不帶。刪除帳號在 app 裡面就能做，不用再傳 LINE 跟我們說
  assert.doesNotMatch(read("js/shop/me.js") + read("js/shop/who.js"), /openLineSheet/);
  assert.doesNotMatch(read("js/seller/buyflow.js"), /zoneSay|ZonePick/);
  assert.doesNotMatch(read("js/console/office-ui.js"), /zoneSay|ZonePick/);
});
