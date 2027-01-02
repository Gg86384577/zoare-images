// 手機通知：真的鎖得起來、手機打得開；該響的才響；廠商名、後台的鑰匙不會跑到鎖定畫面上；關掉、換人用都收不到
import test from "node:test";
import assert from "node:assert/strict";
import { createECDH, randomBytes, createDecipheriv, hkdfSync, createPublicKey, verify } from "node:crypto";
import { pushAlso, pushApi, movePush, dropPush, bossNote, guestNote, PUSH } from "./app-push.js";
import { nearReset } from "./app-near.js";

const OWNER = "U" + "c".repeat(32), ANN = "U" + "a".repeat(32), GIL = "G" + "b".repeat(32), T = Date.UTC(2027, 0, 2, 4), b64 = (b) => Buffer.from(b).toString("base64url");
function phone(host = "web.push.apple.com", id = randomBytes(6).toString("hex")) {
  const ec = createECDH("prime256v1"); ec.generateKeys();
  const auth = randomBytes(16), pub = ec.getPublicKey();
  return { sub: { endpoint: `https://${host}/${id}`, keys: { p256dh: b64(pub), auth: b64(auth) } },
    open(body) {      // 手機那一頭照 RFC 8291 解開
      const b = Buffer.from(body), salt = b.subarray(0, 16), n = b[20], them = b.subarray(21, 21 + n), data = b.subarray(21 + n), H = (ikm, s, info, len) => Buffer.from(hkdfSync("sha256", ikm, s, info, len));
      assert.equal(b.readUInt32BE(16), 4096);
      const ikm = H(ec.computeSecret(them), auth, Buffer.concat([Buffer.from("WebPush: info\0"), pub, them]), 32), d = createDecipheriv("aes-128-gcm", H(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16), H(ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
      d.setAuthTag(data.subarray(-16));
      const out = Buffer.concat([d.update(data.subarray(0, -16)), d.final()]);
      assert.equal(out.at(-1), 2);
      return JSON.parse(out.subarray(0, -1));
    } };
}
function setup() {
  nearReset();
  const m = new Map([["owner", OWNER]]), got = [], dead = new Set();
  const env = { SESSIONS: { get: async (k) => (Array.isArray(k) ? new Map(k.map((x) => [x, m.get(x) ?? null])) : m.get(k) ?? null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } } };
  const hit = async (url, init) => { got.push({ url, ...init }); return new Response("", { status: dead.has(url) ? 410 : 201 }); };
  const api = async (who, body, now = T) => (await pushApi(new Request("https://x/shop/push", { method: "POST", body: JSON.stringify(body) }), env, who, { now, hit })).json();
  const line = (to, text, more = {}, path = "/v2/bot/message/push") => pushAlso(env, path, { to, messages: [{ type: "text", text }], ...more }, { now: T, hit, site: "https://x" });
  return { m, env, got, dead, hit, api, line };
}

test("打開就馬上跳一則；內容只有那支手機打得開，也驗得出是我們送的", async () => {
  const s = setup(), p = phone(), r = await s.api(ANN, { sub: p.sub, hello: true });
  assert.ok(r.ok); assert.equal(r.sent, 1); assert.equal(Buffer.from(r.k, "base64url").length, 65);
  const g = s.got[0]; assert.equal(g.url, p.sub.endpoint); assert.equal(g.headers["content-encoding"], "aes128gcm"); assert.ok(Number(g.headers.ttl) > 0);
  assert.equal(p.open(g.body).t, "通知打開了");
  assert.ok(!Buffer.from(g.body).includes("通知"));
  const [, t, k] = /^vapid t=([^,]+), k=(.+)$/.exec(g.headers.authorization), [h, c, sig] = t.split("."), raw = Buffer.from(k, "base64url"), claim = JSON.parse(Buffer.from(c, "base64url"));
  assert.equal(k, r.k); assert.equal(claim.aud, "https://web.push.apple.com"); assert.ok(claim.exp * 1000 > T && claim.exp * 1000 <= T + 24 * 3600e3); assert.ok(!/@/.test(claim.sub));
  const key = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: b64(raw.subarray(1, 33)), y: b64(raw.subarray(33)) } });
  assert.ok(verify("sha256", Buffer.from(`${h}.${c}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")));
});
test("只送給打開的人；回訊息、靜音的不跳；沒有人打開就什麼都不做", async () => {
  const s = setup(), p = phone();
  assert.equal(await s.line(ANN, "到貨了"), 0);
  await s.api(ANN, { sub: p.sub });
  assert.equal(await s.line(ANN, "📦 你的商品到貨了\n訂單 A123"), 1); assert.ok(p.open(s.got.at(-1).body).t.includes("到貨"));
  assert.equal(await s.line(GIL, "到貨了"), 0);
  assert.equal(await s.line(ANN, "到貨了", { notificationDisabled: true }), 0);
  assert.equal(await s.line(undefined, "你好", { replyToken: "x" }, "/v2/bot/message/reply"), 0);
  assert.equal(await s.line([ANN, GIL], "📣 新品來了", {}, "/v2/bot/message/multicast"), 1);
});
test("老闆的跳在 QBI bot；網址（後台的鑰匙）不會出現在鎖定畫面上", async () => {
  const s = setup(), p = phone();
  await s.api("boss", { sub: p.sub });
  assert.equal(await s.line(OWNER, "🙋 要你看一下：聖誕貼文\n\n標題用哪一個？\n\n打開 QBI bot：https://x/desk/?t=SECRET"), 1);
  assert.deepEqual(p.open(s.got.at(-1).body), { t: "🙋 要你看一下：聖誕貼文", x: "標題用哪一個？", u: "/desk/" });
  assert.ok([...bossNote([{ type: "text", text: "長".repeat(900) }]).t].length <= PUSH.title); assert.equal(bossNote([]), null);
});
test("壞掉的那一台拿掉，其他台照送；手機關掉之後就不送了", async () => {
  const s = setup(), a = phone(), b = phone("fcm.googleapis.com");
  await s.api(ANN, { sub: a.sub }); await s.api(ANN, { sub: b.sub });
  s.dead.add(a.sub.endpoint);
  assert.equal(await s.line(ANN, "出貨了"), 1); const n = s.got.length; assert.equal(await s.line(ANN, "出貨了"), 1); assert.equal(s.got.length, n + 1);
  await s.api(ANN, { off: b.sub.endpoint }); assert.equal(await s.line(ANN, "出貨了"), 0);
  assert.ok(!JSON.parse(s.m.get("push:ids"))[ANN]);
});
test("只收手機系統自己的通知主機，不會被叫去連別的地方；最多六台", async () => {
  const s = setup();
  for (const host of ["evil.com", "push.apple.com.evil.com", "localhost", "127.0.0.1"]) assert.equal((await s.api(ANN, { sub: phone(host).sub })).ok, false, host);
  assert.equal((await s.api(ANN, { sub: { endpoint: "http://web.push.apple.com/x", keys: phone().sub.keys } })).ok, false);
  assert.equal((await s.api(ANN, { sub: { endpoint: "https://web.push.apple.com/x", keys: {} } })).ok, false);
  for (let i = 0; i < 8; i += 1) await s.api(ANN, { sub: phone().sub });
  assert.equal(JSON.parse(s.m.get("push:" + ANN)).list.length, PUSH.each);
});
test("帳號合在一起，手機跟過去；刪掉帳號就不留", async () => {
  const s = setup(), p = phone();
  await s.api(GIL, { sub: p.sub }); await movePush(s.env, GIL, ANN, T);
  assert.equal(await s.line(ANN, "到貨了"), 1); assert.ok(!JSON.parse(s.m.get("push:ids"))[GIL]);
  await dropPush(s.env, ANN, T); assert.equal(await s.line(ANN, "到貨了"), 0); assert.ok(!s.m.has("push:" + ANN));
});
test("送不出去、資料庫壞掉，都不會擋到 LINE", async () => {
  const s = setup(), p = phone();
  await s.api(ANN, { sub: p.sub });
  assert.equal(await pushAlso(s.env, "/v2/bot/message/push", { to: ANN, messages: [{ type: "text", text: "到貨了" }] }, { now: T, hit: async () => { throw new Error("斷線"); } }), 0);
  nearReset(); assert.equal(await pushAlso({ SESSIONS: { get: async () => { throw new Error("KV"); } } }, "/v2/bot/message/push", { to: ANN, messages: [] }, { now: T }), 0);
  assert.equal(guestNote([]), null);
});
