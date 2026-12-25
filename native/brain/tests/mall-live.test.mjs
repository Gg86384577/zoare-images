// 接上真的伺服器的商城：換手機、同一支手機換人登入、送訂單送到一半。示範版走不到的都在這裡
import test from "node:test";
import assert from "node:assert/strict";
import { phone } from "./phone.mjs";
import { server, ANN, BEA, HOST, PEN } from "./server.mjs";

const open = async (s, uid = ANN, kept = {}) => { const p = phone({ kept: Object.assign(kept, { zo_t: await s.token(uid) }), conf: { live: HOST, web: HOST }, net: s.net }); await p.boot({}); return p; };
const done = (...ps) => { for (const p of ps) { assert.deepEqual(p.errors(), []); p.off(); } };

test("換手機：舊手機按「搬到別支手機」，新手機登入後按「搬過來」，店名、公式、自己的商品都在；搬過就不會再搬一次", async () => {
  const s = server(), a = await open(s), name = () => a.view("mallset").name;
  await a.act("openShop", { name: "小安選物", lineId: "@ann", platforms: ["group"] }); assert.equal(name(), "小安選物");
  assert.ok((await a.act("saveFormula", { name: "週年慶", mode: "times", value: 1.5, round: "none" })).ok);
  const b = await open(s); assert.equal(b.view("mall").shop, null, "新手機一開始是空的");
  assert.deepEqual(await b.act("bringHere").then((r) => [r.ok, r.icon]), [false, "hourglass"], "舊手機還沒打包");
  const out = await a.act("moveOut"); assert.ok(out.ok, out.text);
  const got = await b.act("bringHere"); assert.ok(got.ok, got.text); assert.match(got.text, /我的商城/);
  assert.equal(b.view("mallset").name, "小安選物"); assert.ok(b.view("formulas", { cost: 100 }).rows.some((r) => r.name === "週年慶"));
  const again = await b.act("bringHere"); assert.equal(again.ok, false); assert.equal(again.icon, "hourglass", "拿走就沒有了");
  done(a, b);
});
