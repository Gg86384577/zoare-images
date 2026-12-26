// App Store Connect 上的事自動做：登記 Bundle ID、填介紹和分級、傳截圖、給自己人先試、送審。照 Apple 的官方規格（App Store Connect API 4.6）寫。
//   node tools/store.mjs ids     金鑰能不能用；登記 app 和小工具的 Bundle ID
//   node tools/store.mjs fill    名字、介紹、關鍵字、網址、分類、分級、審查說明、截圖、免費、只在台灣上架（可以一直重跑，一樣的不動）
//   node tools/store.mjs beta    最新的一版給自己人用 TestFlight 裝
//   node tools/store.mjs send    接上最新的一版，送審
//   node tools/store.mjs state   現在到哪裡、還缺什麼
//   node tools/store.mjs key <資料夾>   給 tools/ship.sh 打包簽名用：把金鑰、團隊代號寫進那個資料夾（只有自己讀得到）
// 內容都在 store/zoare/。金鑰只從環境變數拿，不會印出來：
//   ASC＝base64 的 {"id":"金鑰 ID","issuer":"Issuer ID","key":"-----BEGIN PRIVATE KEY-----…"}；在自己的電腦上可以改給 ASC_FILE＝AuthKey_….p8 在哪裡、ASC_ISSUER＝Issuer ID
//   REVIEW_CODE＝審查登入的代碼；REVIEW_WHO＝{"first":"名","last":"姓","phone":"+886…","mail":"…"}（沒給就要在網頁上填）
// Apple 沒有開放自動做的：建 app 那一筆、「App 隱私」、內容版權、歐盟商家身分、同意條款。缺哪一樣會說去哪一頁按什麼。
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash, createPrivateKey, sign } from "node:crypto";
import { basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HOME = fileURLToPath(new URL("../store/zoare/", import.meta.url)), WEB = "https://appstoreconnect.apple.com/apps";
/** 還可以改的狀態（送審中、上架中的不能動） */
const EDIT = ["PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED", "INVALID_BINARY"];
/** 分級的每一題：先全部答「沒有」，有的寫在 app.json 的 age */
const NONE = ["alcoholTobaccoOrDrugUseOrReferences", "contests", "gamblingSimulated", "gunsOrOtherWeapons", "medicalOrTreatmentInformation", "profanityOrCrudeHumor", "sexualContentGraphicAndNudity", "sexualContentOrNudity", "horrorOrFearThemes", "matureOrSuggestiveThemes", "violenceCartoonOrFantasy", "violenceRealisticProlongedGraphicOrSadistic", "violenceRealistic"];
const NO = ["advertising", "gambling", "healthOrWellnessTopics", "lootBox", "messagingAndChat", "parentalControls", "ageAssurance", "unrestrictedWebAccess", "userGeneratedContent"];
/** 截圖的資料夾 → Apple 叫它什麼 */
const SIZES = { "6.9": "APP_IPHONE_67", "6.3": "APP_IPHONE_61" };

const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url"), md5 = (x) => createHash("md5").update(x).digest("hex");
export function keyOf(env) {
  if (env.ASC) { const k = JSON.parse(Buffer.from(env.ASC, "base64").toString("utf8")); if (k.id && k.issuer && /PRIVATE KEY/.test(k.key || "")) return k; }
  if (env.ASC_FILE && env.ASC_ISSUER) return { id: env.ASC_ID || basename(env.ASC_FILE).replace(/^AuthKey_|\.p8$/g, ""), issuer: env.ASC_ISSUER, key: readFileSync(env.ASC_FILE, "utf8") };
  throw new Error("沒有金鑰：要 ASC，或 ASC_FILE 加 ASC_ISSUER");
}
export function token({ id, issuer, key }, now = Date.now()) {
  const at = Math.floor(now / 1000), head = `${b64({ alg: "ES256", kid: id, typ: "JWT" })}.${b64({ iss: issuer, iat: at, exp: at + 900, aud: "appstoreconnect-v1" })}`;
  return `${head}.${sign("sha256", Buffer.from(head), { key: createPrivateKey(key), dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}

/** env：環境變數；say：印一行；home：介紹放哪裡；wait：等幾毫秒（測試會換掉） */
export function store({ env = process.env, say = console.log, home = HOME, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)) } = {}) {
  const api = env.ASC_URL || "https://api.appstoreconnect.apple.com", key = keyOf(env), read = (p) => readFileSync(home + p, "utf8").trim(), A = JSON.parse(read("app.json"));
  const missing = [];

  /** 問 Apple 一次。太多次、它自己壞掉就等一下再問；404 而且說好可以沒有（maybe）就回 null */
  async function ask(method, path, body, maybe = false) {
    for (let i = 0; ; i++) {
      let r; try { r = await fetch(path.startsWith("http") ? path : api + path, { method, headers: { authorization: `Bearer ${token(key)}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body && JSON.stringify(body) }); } catch (e) { if (i < 3 && method === "GET") { await wait(3000); continue; } throw new Error(`連不到 Apple：${method} ${path.split("?")[0]}`); }
      if ((r.status === 429 || (r.status >= 500 && method === "GET")) && i < 4) { await wait(4000 * (i + 1)); continue; }
      if (r.status === 404 && maybe) return null;
      const got = r.status === 204 ? {} : await r.json().catch(() => ({}));
      if (r.ok) return got;
      const why = (got.errors || []).map((x) => `${x.code}：${x.detail || x.title}`.replace(/\S+@\S+/g, "（信箱）")).join("；");
      throw Object.assign(new Error(r.status === 401 ? "金鑰不能用（401）：看金鑰 ID、Issuer ID 對不對、有沒有被撤銷" : r.status === 403 ? `這把金鑰的權限不夠，或有條款還沒同意（403）：${why}` : `Apple 不收（${r.status} ${method} ${path.split("?")[0]}）：${why}`), { status: r.status });
    }
  }
  const get = (path, maybe) => ask("GET", path, null, maybe);
  async function all(path) { const out = []; let next = path; while (next) { const r = await get(next, true); if (!r) break; out.push(...[r.data].flat().filter(Boolean)); next = r.links?.next; } return out; }
  const link = (type, id) => ({ data: { type, id } }), links = (o) => Object.fromEntries(Object.entries(o).map(([k, [type, id]]) => [k, link(type, id)]));
  /** 開一筆新的。rel：掛在誰下面；many：掛好幾個的；included：跟著一起開的 */
  async function make(type, attributes, rel = {}, { many = {}, included, at = `/v1/${type}` } = {}) {
    const relationships = { ...links(rel), ...Object.fromEntries(Object.entries(many).map(([k, data]) => [k, { data }])) };
    return (await ask("POST", at, { data: { type, ...(Object.keys(attributes).length ? { attributes } : {}), ...(Object.keys(relationships).length ? { relationships } : {}) }, ...(included ? { included } : {}) })).data;
  }
  /** 只送真的不一樣的那幾格；都一樣就不動 */
  async function change(row, want, name) {
    const attributes = Object.fromEntries(Object.entries(want).filter(([k, v]) => (row.attributes?.[k] ?? null) !== v)); if (!Object.keys(attributes).length) return false;
    await ask("PATCH", `/v1/${row.type}/${row.id}`, { data: { type: row.type, id: row.id, attributes } }); say(`改了：${name}（${Object.keys(attributes).length} 格）`); return true;
  }

  async function ids() {
    const had = await all(`/v1/bundleIds?filter[identifier]=${A.bundle}&limit=200`); say("金鑰可以用");
    for (const [identifier, name, needs] of [[A.bundle, "ZOARE Mall", ["APPLE_ID_AUTH", "APP_GROUPS"]], [A.widgets, "ZOARE Mall Widgets", ["APP_GROUPS"]]]) {
      const row = had.find((x) => x.attributes.identifier === identifier) || (say(`登記 ${identifier}`), await make("bundleIds", { identifier, name, platform: "IOS" })), on = (await all(`/v1/bundleIds/${row.id}/bundleIdCapabilities`)).map((x) => x.attributes.capabilityType);
      for (const capabilityType of needs.filter((n) => !on.includes(n))) { say(`${identifier} 打開 ${capabilityType}`); await make("bundleIdCapabilities", { capabilityType, ...(capabilityType === "APPLE_ID_AUTH" ? { settings: [{ key: "APPLE_ID_AUTH_APP_CONSENT", options: [{ key: "PRIMARY_APP_CONSENT", enabled: true }] }] } : {}) }, { bundleId: ["bundleIds", row.id] }); }
    }
    say(`Bundle ID 都好了。共用資料夾 ${A.group} 由 Xcode 打包時登記；它說不行的話，到 https://developer.apple.com/account/resources/identifiers/list/applicationGroup 按 + 加一個`);
  }

  /** app 那一筆、現在能改的那一版。version 沒有就開一個新的 */
  async function here({ open = false } = {}) {
    const app = (await all(`/v1/apps?filter[bundleId]=${A.bundle}&limit=50`)).find((x) => x.attributes.bundleId === A.bundle);
    if (!app) throw new Error(`App Store Connect 上還沒有這個 app（Apple 規定要在網頁上建）：打開 ${WEB} 按 + →「新增 App」，平台 iOS、名稱「${A.name}」、主要語言「繁體中文」、套裝 ID 選 ${A.bundle}、SKU 填 zoare-mall、存取權限「完整」`);
    const number = env.VERSION || "1.0", versions = await all(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=50`);
    let version = versions.find((v) => EDIT.includes(v.attributes.appVersionState)) || null;
    if (!version && open) { if (versions.some((v) => v.attributes.versionString === number)) throw new Error(`${number} 版現在不能改（${versions[0].attributes.appVersionState}）`); version = await make("appStoreVersions", { platform: "IOS", versionString: number, releaseType: "AFTER_APPROVAL" }, { app: ["apps", app.id] }); say(`開了 ${number} 版`); }
    return { app, versions, version };
  }

  async function fill() {
    const { app, version } = await here({ open: true }), info = (await all(`/v1/apps/${app.id}/appInfos?limit=50`)).find((x) => EDIT.includes(x.attributes.state));
    if (info) {
      const words = { name: A.name, subtitle: A.subtitle, privacyPolicyUrl: A.site + A.privacy }, row = (await all(`/v1/appInfos/${info.id}/appInfoLocalizations?limit=50`)).find((x) => x.attributes.locale === A.locale);
      if (row) await change(row, words, "名字、副標、隱私權網址"); else { await make("appInfoLocalizations", { locale: A.locale, ...words }, { appInfo: ["appInfos", info.id] }); say("填了：名字、副標、隱私權網址"); }
      const cat = (await get(`/v1/appInfos/${info.id}/primaryCategory`, true))?.data?.id; if (cat !== A.category) { await ask("PATCH", `/v1/appInfos/${info.id}`, { data: { type: "appInfos", id: info.id, relationships: links({ primaryCategory: ["appCategories", A.category] }) } }); say(`分類：${A.category}`); }
      const age = (await get(`/v1/appInfos/${info.id}/ageRatingDeclaration`, true))?.data; if (age) await change(age, { ...Object.fromEntries(NONE.map((k) => [k, "NONE"])), ...Object.fromEntries(NO.map((k) => [k, false])), ...A.age }, "年齡分級");
    } else say("名字、分類、分級現在不能改（送審中）");
    const local = (await all(`/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations?limit=50`)).find((x) => x.attributes.locale === A.locale), words = { description: read("description.txt"), keywords: A.keywords, promotionalText: A.promo, supportUrl: A.site + A.support };
    const page = local || (say("填了：介紹、關鍵字、客服網址"), await make("appStoreVersionLocalizations", { locale: A.locale, ...words }, { appStoreVersion: ["appStoreVersions", version.id] })); if (local) await change(local, words, "介紹、關鍵字、客服網址");
    await reviewer(version); await pictures(page); await free(app); await places(app);
    say(`Apple 只能在網頁上填的，看一下有沒有做：「App 隱私」（照 store/zoare/privacy.txt）、「內容版權」、「歐盟商家身分」。網址 ${WEB}/${app.id}`);
  }

  /** 給審查的人看的：怎麼登入、說明、找誰 */
  async function reviewer(version) {
    const row = (await get(`/v1/appStoreVersions/${version.id}/appStoreReviewDetail`, true))?.data, who = env.REVIEW_WHO ? JSON.parse(env.REVIEW_WHO) : null;
    const want = { notes: read("review.txt"), demoAccountRequired: true, demoAccountName: "review", ...(env.REVIEW_CODE ? { demoAccountPassword: env.REVIEW_CODE } : {}), ...(who ? { contactFirstName: who.first, contactLastName: who.last, contactPhone: who.phone, contactEmail: who.mail } : {}) };
    if (row) await change(row, want, "審查說明"); else { await make("appStoreReviewDetails", want, { appStoreVersion: ["appStoreVersions", version.id] }); say("填了：審查說明"); }
    if (!env.REVIEW_CODE && !row?.attributes?.demoAccountPassword) missing.push("審查登入的代碼（密碼那一格）"); if (!who && !row?.attributes?.contactPhone) missing.push("審查聯絡人的姓名、電話、信箱");
  }

  /** 截圖：跟上面的一樣就不動；不一樣就整組換掉，照檔名的順序放 */
  async function pictures(page) {
    const sets = await all(`/v1/appStoreVersionLocalizations/${page.id}/appScreenshotSets?limit=50`);
    for (const [size, screenshotDisplayType] of Object.entries(SIZES)) {
      const dir = `${home}shots/${size}/`, files = existsSync(dir) ? readdirSync(dir).filter((f) => /\.(png|jpg)$/.test(f)).sort().slice(0, 10).map((name) => { const data = readFileSync(dir + name); return { name, data, sum: md5(data) }; }) : [];
      if (!files.length) { missing.push(`${size} 吋的截圖`); continue; }
      const set = sets.find((s) => s.attributes.screenshotDisplayType === screenshotDisplayType) || await make("appScreenshotSets", { screenshotDisplayType }, { appStoreVersionLocalization: ["appStoreVersionLocalizations", page.id] }), had = await all(`/v1/appScreenshotSets/${set.id}/appScreenshots?limit=50`);
      if (had.length === files.length && had.every((s, i) => s.attributes.sourceFileChecksum === files[i].sum && s.attributes.assetDeliveryState?.state === "COMPLETE")) { say(`${size} 吋截圖 ${files.length} 張，都在`); continue; }
      for (const s of had) await ask("DELETE", `/v1/appScreenshots/${s.id}`);
      const done = []; for (const f of files) done.push(await picture(set, f));
      await ask("PATCH", `/v1/appScreenshotSets/${set.id}/relationships/appScreenshots`, { data: done.map((id) => ({ type: "appScreenshots", id })) }); say(`${size} 吋截圖傳了 ${files.length} 張`);
    }
  }
  async function picture(set, f) {
    const row = await make("appScreenshots", { fileName: f.name, fileSize: f.data.length }, { appScreenshotSet: ["appScreenshotSets", set.id] });
    for (const o of row.attributes.uploadOperations) { const r = await fetch(o.url, { method: o.method, headers: Object.fromEntries(o.requestHeaders.map((h) => [h.name, h.value])), body: f.data.subarray(o.offset, o.offset + o.length) }); if (!r.ok) throw new Error(`截圖 ${f.name} 傳不上去（${r.status}）`); }
    await ask("PATCH", `/v1/appScreenshots/${row.id}`, { data: { type: "appScreenshots", id: row.id, attributes: { uploaded: true, sourceFileChecksum: f.sum } } });
    for (let i = 0; i < 40; i++) { const s = (await get(`/v1/appScreenshots/${row.id}`)).data.attributes.assetDeliveryState; if (s?.state === "COMPLETE") return row.id; if (s?.state === "FAILED") throw new Error(`截圖 ${f.name} 不合規定：${(s.errors || []).map((x) => x.description || x.code).join("；")}`); await wait(3000); }
    throw new Error(`截圖 ${f.name} 一直沒處理好，等一下再跑一次`);
  }

  async function free(app) {
    const had = await get(`/v1/apps/${app.id}/appPriceSchedule?include=manualPrices`, true); if (had?.included?.some((x) => x.type === "appPrices")) return;
    const point = (await all(`/v1/apps/${app.id}/appPricePoints?filter[territory]=${A.where[0]}&limit=200`)).find((p) => Number(p.attributes.customerPrice) === 0); if (!point) throw new Error("找不到「免費」那一個價格");
    await make("appPriceSchedules", {}, { app: ["apps", app.id], baseTerritory: ["territories", A.where[0]] }, { many: { manualPrices: [{ type: "appPrices", id: "${free}" }] }, included: [{ type: "appPrices", id: "${free}", attributes: { startDate: null }, relationships: links({ appPricePoint: ["appPricePoints", point.id] }) }] }); say("價格：免費");
  }

  async function places(app) {
    const had = (await get(`/v1/apps/${app.id}/appAvailabilityV2`, true))?.data;
    if (!had) {
      const codes = (await all("/v1/territories?limit=200")).map((t) => t.id);
      await make("appAvailabilities", { availableInNewTerritories: false }, { app: ["apps", app.id] }, { at: "/v2/appAvailabilities", many: { territoryAvailabilities: codes.map((c) => ({ type: "territoryAvailabilities", id: `\${${c}}` })) }, included: codes.map((c) => ({ type: "territoryAvailabilities", id: `\${${c}}`, attributes: { available: A.where.includes(c) }, relationships: links({ territory: ["territories", c] }) })) }); say(`只在 ${A.where.join("、")} 上架`); return;
    }
    const rows = await all(`/v2/appAvailabilities/${had.id}/territoryAvailabilities?include=territory&limit=200`), wrong = rows.filter((x) => !!x.attributes.available !== A.where.includes(x.relationships?.territory?.data?.id));
    for (const x of wrong) await ask("PATCH", `/v1/territoryAvailabilities/${x.id}`, { data: { type: "territoryAvailabilities", id: x.id, attributes: { available: !x.attributes.available } } }); if (wrong.length) say(`只在 ${A.where.join("、")} 上架（改了 ${wrong.length} 個地方）`);
  }

  /** 這一版最新的、Apple 處理好的那一包 */
  async function newest(app, version) {
    const rows = await all(`/v1/builds?filter[app]=${app.id}&filter[preReleaseVersion.version]=${version.attributes.versionString}&filter[preReleaseVersion.platform]=IOS&filter[expired]=false&sort=-uploadedDate&limit=10`), good = rows.find((b) => b.attributes.processingState === "VALID");
    if (!good) throw new Error(rows.length ? `最新的一包還在處理（${rows[0].attributes.processingState}），等 Apple 處理好再跑一次` : "還沒有傳上去的版本"); return good;
  }
  async function beta() {
    const { app, versions } = await here(), group = (await all(`/v1/betaGroups?filter[app]=${app.id}&filter[isInternalGroup]=true&limit=50`))[0] || (say("開了「自己人」測試群組"), await make("betaGroups", { name: "自己人", isInternalGroup: true, hasAccessToAllBuilds: true }, { app: ["apps", app.id] }));
    const boss = (await all("/v1/users?filter[roles]=ACCOUNT_HOLDER&limit=5"))[0]?.attributes, inside = (await all(`/v1/betaGroups/${group.id}/betaTesters?limit=200`)).map((t) => t.attributes.email?.toLowerCase());
    if (boss?.username && !inside.includes(boss.username.toLowerCase())) {
      const had = (await all(`/v1/betaTesters?filter[email]=${encodeURIComponent(boss.username)}&limit=5`))[0];
      if (had) await ask("POST", `/v1/betaGroups/${group.id}/relationships/betaTesters`, { data: [{ type: "betaTesters", id: had.id }] }); else await make("betaTesters", { email: boss.username, firstName: boss.firstName, lastName: boss.lastName }, {}, { many: { betaGroups: [{ type: "betaGroups", id: group.id }] } });
      say("帳號本人加進「自己人」了");
    }
    if (versions[0]) { const b = await newest(app, versions[0]); say(`第 ${b.attributes.version} 包可以用 TestFlight 裝了`); }
  }
  async function send() {
    const { app, version } = await here(); if (!version) throw new Error("沒有可以送的版本（可能已經在審了）");
    const b = await newest(app, version); await ask("PATCH", `/v1/appStoreVersions/${version.id}/relationships/build`, link("builds", b.id));
    const sub = (await all(`/v1/reviewSubmissions?filter[app]=${app.id}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW&limit=5`))[0] || await make("reviewSubmissions", { platform: "IOS" }, { app: ["apps", app.id] });
    if (!(await all(`/v1/reviewSubmissions/${sub.id}/items?limit=20`)).length) await make("reviewSubmissionItems", {}, { reviewSubmission: ["reviewSubmissions", sub.id], appStoreVersion: ["appStoreVersions", version.id] });
    await ask("PATCH", `/v1/reviewSubmissions/${sub.id}`, { data: { type: "reviewSubmissions", id: sub.id, attributes: { submitted: true } } }); say(`${version.attributes.versionString}（第 ${b.attributes.version} 包）送審了`);
  }
  async function state() {
    const { app, versions } = await here(); for (const v of versions) say(`${v.attributes.versionString} 版：${v.attributes.appVersionState}`);
    for (const b of await all(`/v1/builds?filter[app]=${app.id}&sort=-uploadedDate&limit=5`)) say(`第 ${b.attributes.version} 包：${b.attributes.processingState}`);
  }
  async function files(dir) {
    const row = (await all(`/v1/bundleIds?filter[identifier]=${A.bundle}&limit=200`)).find((x) => x.attributes.identifier === A.bundle); if (!row) throw new Error("Bundle ID 還沒登記，先跑 ids");
    writeFileSync(`${dir}/key.p8`, key.key, { mode: 0o600 }); writeFileSync(`${dir}/who`, [key.id, key.issuer, row.attributes.seedId, ""].join("\n"), { mode: 0o600 });
  }
  return { ids, fill, beta, send, state, key: files, missing };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const what = process.argv[2] || "state";
  try { const s = store(); if (!["ids", "fill", "beta", "send", "state", "key"].includes(what)) throw new Error(`沒有「${what}」這個`); await s[what](process.argv[3]); for (const m of s.missing) console.log(`還缺：${m}`); } catch (e) { console.log(`停在這裡：${e.message}`); process.exitCode = 1; }
}
