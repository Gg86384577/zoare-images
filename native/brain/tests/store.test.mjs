// App Store 上的介紹：字數、網址、隱私要勾的都先對一次，不用等送出去才被退
import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { legal } from "../../../app-legal.js";
import { store, keyOf } from "../../tools/store.mjs";
import { apple, KEY } from "./apple.mjs";

const read = (p) => readFileSync(new URL("../../" + p, import.meta.url), "utf8"), app = JSON.parse(read("store/zoare/app.json")), text = read("store/zoare/description.txt"), notes = read("store/zoare/review.txt");
const bytes = (s) => new TextEncoder().encode(s).length;

test("字數：Apple 每一格的上限", () => {
  for (const [k, n] of [["name", 30], ["subtitle", 30], ["promo", 170]]) assert.ok(app[k].length >= 2 && app[k].length <= n, `${k} 有 ${app[k].length} 個字，最多 ${n}`);
  assert.ok(bytes(app.keywords) <= 100, `關鍵字 ${bytes(app.keywords)}，最多 100（一個中文字算 3）`);
  assert.ok(text.length <= 4000 && bytes(notes) <= 4000, "介紹、審查說明都不能超過 4000");
  const words = app.keywords.split(","); assert.equal(new Set(words).size, words.length); assert.ok(words.every((w) => w && w === w.trim()), "逗號後面不要空格，會算字數");
  assert.deepEqual(words.filter((w) => (app.name + app.subtitle).includes(w)), [], "名字、副標已經有的不用再放一次");
});

test("給客人看的字：不提角色名字、別的平台、會員怎麼買、進貨的錢；沒有簡體字", () => {
  const all = [app.name, app.subtitle, app.keywords, app.promo, text].join("\n");
  assert.doesNotMatch(all, /吉伊卡哇|ちいかわ|三麗鷗|凱蒂|Kitty|史努比|寶可夢|哆啦|迪士尼|角落|拉拉熊/i, "別人的角色名字不能拿來當介紹、關鍵字（5.2.1）");
  assert.doesNotMatch(all, /安卓|Android|Google Play|內購|月費|VIP|素材包|升級|人民幣|日幣|日圓|匯率|成本|進價/i);
  assert.doesNotMatch(all, /[们这个为东车门见业单汇]/, "簡體字");
  assert.doesNotMatch(all, /台灣(?:有)?現貨/, "現貨在日本、韓國、中國，不在台灣");
});

test("網址真的有那一頁，Bundle ID 跟專案一樣，審查說明寫的入口跟 app 裡的字一樣", async () => {
  for (const [k, word] of [["privacy", "隱私權政策"], ["support", "用 LINE 問我們"]]) { const page = legal("app", app[k].replace(/^\/app/, "")); assert.equal(page?.status, 200, app[k]); assert.ok((await page.text()).includes(word), word); assert.match(app.site + app[k], /^https:\/\/[^/]+\/app\/\w+$/); }
  const pro = read("ios/Zoare.xcodeproj/project.pbxproj"); for (const id of [app.bundle, app.widgets]) assert.ok(pro.includes(`PRODUCT_BUNDLE_IDENTIFIER = ${id};`), id);
  assert.ok(read("ios/Config/Zoare.entitlements").includes(app.group));
  const login = read("ios/Zoare/Login/LoginView.swift") + read("brain/shop/who.js") + readFileSync(new URL("../../../app/js/data/who.js", import.meta.url), "utf8"); for (const w of ["App Review 登入", "刪除帳號"]) { assert.ok(notes.includes(w), w); assert.ok(login.includes(w), `app 裡沒有「${w}」`); }
});

test("「App 隱私」要勾的，跟 app 自己申報的一樣", () => {
  const told = [...read("ios/Zoare/PrivacyInfo.xcprivacy").matchAll(/<key>NSPrivacyCollectedDataType<\/key>\s*<string>NSPrivacyCollectedDataType(\w+)<\/string>/g)].map((m) => m[1].toLowerCase()).sort();
  const ticks = [...read("store/zoare/privacy.txt").matchAll(/^[A-Z][A-Za-z ]+：([A-Z][A-Za-z ]+)$/gm)].map((m) => m[1].replace(/ /g, "").toLowerCase()).sort();
  assert.deepEqual(ticks, told);
});

/** JPEG 的寬和高：往後找寫尺寸的那一段 */
const jpeg = (b) => { for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; };

test("截圖：尺寸剛好是 Apple 要的（差一個像素就退），兩種大小的張數一樣", () => {
  const names = Object.entries({ "6.9": [1320, 2868], "6.3": [1206, 2622] }).map(([size, want]) => {
    const dir = new URL(`../../store/zoare/shots/${size}/`, import.meta.url), list = readdirSync(dir).filter((f) => /\.(png|jpg)$/.test(f)).sort();
    for (const f of list) assert.deepEqual(jpeg(readFileSync(new URL(f, dir))), want, `${size}/${f}`);
    return list;
  });
  assert.ok(names[0].length >= 3 && names[0].length <= 10, `有 ${names[0].length} 張，要 3 到 10 張`); assert.deepEqual(names[1], names[0]);
});

/* ---------- 自動填的那一支（tools/store.mjs） ---------- */

const ASC = Buffer.from(JSON.stringify(KEY)).toString("base64"), WHO = { first: "本人", last: "測試", phone: "+886900000000", mail: "boss@example.test" }, CODE = "測試用代碼-1234";
/** 開一個假的 App Store Connect 和一份放了截圖的介紹。app: false＝網頁上還沒建 */
async function desk(t, { app: made = true, bad, extra = [] } = {}) {
  const a = await apple({ bad, rows: [...(made ? [{ type: "apps", id: "1", attributes: { bundleId: app.bundle }, relationships: {} }, { type: "apps", id: "9", attributes: { bundleId: app.bundle + ".old" }, relationships: {} }, { type: "appInfos", id: "2", attributes: { state: "PREPARE_FOR_SUBMISSION" }, relationships: { app: { data: { type: "apps", id: "1" } } } }, { type: "ageRatingDeclarations", id: "3", attributes: { gambling: null }, relationships: { appInfo: { data: { type: "appInfos", id: "2" } } } }] : []),
    ...["TWN", "JPN", "USA"].map((id) => ({ type: "territories", id, attributes: {}, relationships: {} })), ...[["p1", "30.0", "TWN"], ["p2", "0.0", "USA"], ["p3", "0.0", "TWN"]].map(([id, customerPrice, where]) => ({ type: "appPricePoints", id, attributes: { customerPrice }, relationships: { app: { data: { type: "apps", id: "1" } }, territory: { data: { type: "territories", id: where } } } })), ...extra] });
  const home = mkdtempSync(tmpdir() + "/store-") + "/", said = []; cpSync(new URL("../../store/zoare/", import.meta.url), home, { recursive: true }); rmSync(home + "shots", { recursive: true, force: true });
  for (const size of ["6.9", "6.3"]) { mkdirSync(`${home}shots/${size}`, { recursive: true }); for (const n of ["02", "01", "03"]) writeFileSync(`${home}shots/${size}/${n}.png`, `${size} ${n} `.repeat(500)); }
  const run = (env = {}) => store({ env: { ASC, ASC_URL: a.url, REVIEW_CODE: CODE, REVIEW_WHO: JSON.stringify(WHO), ...env }, say: (x) => said.push(x), home, wait: async () => {} });
  t.after(async () => { await a.off(); rmSync(home, { recursive: true, force: true }); });
  return { a, home, said, run, wrote: () => a.seen.filter((x) => x.method !== "GET").map((x) => `${x.method} ${x.path}`) };
}

test("登記 Bundle ID：app 和小工具都有，該開的能力都開；再跑一次什麼都不動", async (t) => {
  const d = await desk(t); await d.run().ids();
  assert.deepEqual(d.a.of("bundleIds").map((x) => x.attributes.identifier), [app.bundle, app.widgets]);
  assert.deepEqual(d.a.of("bundleIdCapabilities").map((x) => [x.attributes.capabilityType, d.a.rows.find((r) => r.id === x.relationships.bundleId.data.id).attributes.identifier]), [["APPLE_ID_AUTH", app.bundle], ["APP_GROUPS", app.bundle], ["APP_GROUPS", app.widgets]]);
  const n = d.wrote().length; await d.run().ids(); assert.equal(d.wrote().length, n);
  // 打包簽名要的三樣：只有自己讀得到
  d.a.of("bundleIds")[0].attributes.seedId = "TEAM123456"; await d.run().key(d.home); assert.equal(readFileSync(d.home + "who", "utf8"), `${KEY.id}\n${KEY.issuer}\nTEAM123456\n`); assert.equal(readFileSync(d.home + "key.p8", "utf8"), KEY.key); assert.equal(statSync(d.home + "key.p8").mode & 0o777, 0o600);
});

test("填資料：每一格都到了、截圖照順序、免費、只在台灣；再跑一次什麼都不動；代碼、電話、信箱不會印出來", async (t) => {
  const d = await desk(t), s = d.run(); await s.fill(); assert.deepEqual(s.missing, []);
  const [v] = d.a.of("appStoreVersions"), [page] = d.a.of("appStoreVersionLocalizations"), [info] = d.a.of("appInfoLocalizations"), [r] = d.a.of("appStoreReviewDetails"), [age] = d.a.of("ageRatingDeclarations");
  assert.deepEqual([v.attributes.versionString, v.attributes.releaseType, page.attributes.locale, info.attributes.name], ["1.0", "AFTER_APPROVAL", "zh-Hant", app.name]);
  assert.deepEqual([page.attributes.description, page.attributes.keywords, page.attributes.supportUrl, info.attributes.privacyPolicyUrl], [text.trim(), app.keywords, app.site + "/app/support", app.site + "/app/privacy"]);
  assert.deepEqual([r.attributes.notes, r.attributes.demoAccountPassword, r.attributes.contactPhone], [notes.trim(), CODE, WHO.phone]);
  assert.deepEqual([age.attributes.userGeneratedContent, age.attributes.gambling, age.attributes.violenceRealistic, age.attributes.unrestrictedWebAccess], [true, false, "NONE", false]);
  assert.equal(d.a.rows.find((x) => x.id === "2").relationships.primaryCategory.data.id, "SHOPPING");
  const sets = d.a.of("appScreenshotSets"); assert.deepEqual(sets.map((x) => x.attributes.screenshotDisplayType), ["APP_IPHONE_67", "APP_IPHONE_61"]);
  for (const x of sets) assert.deepEqual(x.relationships.appScreenshots.data.map((k) => d.a.rows.find((y) => y.id === k.id).attributes.fileName), ["01.png", "02.png", "03.png"]);
  assert.equal(d.a.of("appPrices")[0].relationships.appPricePoint.data.id, "p3", "免費、台灣的那一個");
  assert.deepEqual(d.a.of("territoryAvailabilities").map((x) => [x.relationships.territory.data.id, x.attributes.available]), [["TWN", true], ["JPN", false], ["USA", false]]);
  const n = d.wrote().length; await d.run().fill(); assert.deepEqual(d.wrote().slice(n), [], "一樣的不動");
  const out = d.said.join("\n"); for (const secret of [CODE, WHO.phone, WHO.mail, WHO.first, KEY.id, KEY.issuer, "PRIVATE"]) assert.ok(!out.includes(secret), secret);
});

test("改了一張截圖、多開了一個國家：只換那幾樣；沒給代碼和聯絡人會說還缺什麼", async (t) => {
  const d = await desk(t); await d.run().fill(); const n = d.wrote().length;
  writeFileSync(d.home + "shots/6.3/02.png", "新的".repeat(99)); d.a.of("territoryAvailabilities")[1].attributes.available = true; await d.run().fill();
  const now = d.wrote().slice(n); assert.equal(now.filter((x) => x.startsWith("DELETE")).length, 3); assert.equal(now.filter((x) => x === "POST /v1/appScreenshots").length, 3); assert.equal(now.filter((x) => x.startsWith("PATCH /v1/territoryAvailabilities")).length, 1);
  assert.deepEqual(d.a.of("territoryAvailabilities").filter((x) => x.attributes.available).length, 1);
  const e = await desk(t), s = e.run({ REVIEW_CODE: "", REVIEW_WHO: "" }); rmSync(e.home + "shots", { recursive: true }); await s.fill(); assert.equal(s.missing.length, 4, s.missing.join("、")); assert.match(s.missing.join("、"), /代碼.*電話.*6\.9 吋/);
});

test("自己人先試、送審：Apple 還在處理就說等一下；好了才接上去送", async (t) => {
  const build = (id, version, processingState, day) => ({ type: "builds", id, attributes: { version, processingState, uploadedDate: day, expired: false }, relationships: { app: { data: { type: "apps", id: "1" } } } });
  const d = await desk(t, { extra: [build("b1", "7", "PROCESSING", "2026-12-28"), { type: "users", id: "u1", attributes: { username: "Boss@example.test", firstName: "本人", lastName: "測試", roles: ["ACCOUNT_HOLDER", "ADMIN"] }, relationships: {} }] });
  await d.run().fill(); await assert.rejects(d.run().send(), /還在處理/); assert.equal(d.a.of("reviewSubmissions").length, 0, "還沒好不能送");
  d.a.rows.push(build("b2", "6", "VALID", "2026-12-27"), build("b0", "5", "VALID", "2026-12-26")); await d.run().beta(); await d.run().beta();
  assert.deepEqual([d.a.of("betaGroups").length, d.a.of("betaTesters").length, d.a.of("betaGroups")[0].attributes.isInternalGroup], [1, 1, true]);
  await d.run().send(); const [sub] = d.a.of("reviewSubmissions"), [v] = d.a.of("appStoreVersions"); assert.equal(sub.attributes.submitted, true); assert.equal(v.relationships.build.data.id, "b2", "最新、處理好的那一包"); assert.equal(d.a.of("reviewSubmissionItems").length, 1);
  assert.ok(!d.said.join("").toLowerCase().includes("boss@"), "信箱不印出來");
});

test("說得出卡在哪裡：網頁上還沒建 app、金鑰不對、權限不夠；Apple 太忙會等一下再試", async (t) => {
  await assert.rejects((await desk(t, { app: false })).run().fill(), (e) => ["新增 App", app.name, app.bundle, "繁體中文"].every((w) => e.message.includes(w)));
  await assert.rejects((await desk(t, { bad: () => [401, "NOT_AUTHORIZED", "x"] })).run().ids(), /金鑰不能用/);
  await assert.rejects((await desk(t, { bad: () => [403, "FORBIDDEN", "boss@example.test 沒有權限"] })).run().ids(), (e) => /權限不夠/.test(e.message) && !e.message.includes("boss@"));
  const d = await desk(t, { bad: (m, p, n) => (n < 3 ? [429, "RATE_LIMIT_EXCEEDED", "慢一點"] : null) }); await d.run().ids(); assert.equal(d.a.of("bundleIds").length, 2);
  assert.throws(() => keyOf({}), /沒有金鑰/);
});
