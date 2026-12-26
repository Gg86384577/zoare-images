// 假的 App Store Connect：只放記憶體，照官方規格的路徑和回答的樣子做，測 tools/store.mjs 用
import { createServer } from "node:http";
import { createHash, generateKeyPairSync, verify } from "node:crypto";

const pair = generateKeyPairSync("ec", { namedCurve: "P-256" });
export const KEY = { id: "TESTKEY123", issuer: "00000000-0000-0000-0000-000000000000", key: pair.privateKey.export({ type: "pkcs8", format: "pem" }) };
/** 掛在上一層的哪個名字底下：/v1/apps/1/appInfos 要找 relationships.app 是 1 的 appInfos */
const UP = { bundleIdCapabilities: "bundleId", appStoreVersions: "app", appInfos: "app", appInfoLocalizations: "appInfo", appStoreVersionLocalizations: "appStoreVersion", appScreenshotSets: "appStoreVersionLocalization", appScreenshots: "appScreenshotSet", appPricePoints: "app", items: "reviewSubmission", territoryAvailabilities: "appAvailability" };
const ONE = { ageRatingDeclaration: ["ageRatingDeclarations", "appInfo"], appStoreReviewDetail: ["appStoreReviewDetails", "appStoreVersion"], appPriceSchedule: ["appPriceSchedules", "app"], appAvailabilityV2: ["appAvailabilities", "app"] };

/** rows：一開始就有的；seen：每一次問了什麼（測試、對規格用）；bad(路徑)：這一次要回什麼錯 */
export async function apple({ rows = [], bad = () => null } = {}) {
  const seen = [], bytes = new Map(); let n = 100;
  const rel = (r, k) => [r.relationships?.[k]?.data].flat().filter(Boolean).map((x) => x.id), find = (type, id) => rows.find((r) => r.type === type && r.id === id);
  const add = (d, base) => { const r = { type: d.type, id: String(++n), attributes: { ...d.attributes }, relationships: { ...d.relationships } };
    if (r.type === "appScreenshots") { const cut = Math.ceil(r.attributes.fileSize / 2); Object.assign(r.attributes, { assetDeliveryState: { state: "AWAITING_UPLOAD" }, uploadOperations: [[0, cut], [cut, r.attributes.fileSize - cut]].map(([offset, length]) => ({ method: "PUT", url: `${base}/put/${r.id}/${offset}`, offset, length, requestHeaders: [{ name: "x-part", value: String(offset) }] })) }); }
    if (r.type === "appStoreVersions") r.attributes.appVersionState = "PREPARE_FOR_SUBMISSION"; if (r.type === "reviewSubmissions") r.attributes.state = "READY_FOR_REVIEW"; rows.push(r); return r; };
  const web = createServer(async (rq, res) => {
    const base = `http://127.0.0.1:${web.address().port}`, u = new URL(rq.url, base), parts = []; for await (const x of rq) parts.push(x);
    const raw = Buffer.concat(parts), out = (status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(status === 204 ? undefined : JSON.stringify(body)); }, no = (status, code, detail) => out(status, { errors: [{ status: String(status), code, title: code, detail }] });
    const p = u.pathname.split("/").slice(1); if (p[0] === "put") { bytes.set(`${p[1]}/${p[2]}`, raw); return out(rq.headers["x-part"] === p[2] ? 200 : 400, {}); }
    const [head, body, sig] = (rq.headers.authorization || "").replace("Bearer ", "").split("."), claim = JSON.parse(Buffer.from(body || "e30", "base64url"));
    if (!sig || !verify("sha256", Buffer.from(`${head}.${body}`), { key: pair.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")) || claim.aud !== "appstoreconnect-v1" || claim.exp - claim.iat > 1200) return no(401, "NOT_AUTHORIZED", "bad token");
    const sent = raw.length ? JSON.parse(raw) : null; seen.push({ method: rq.method, path: u.pathname, query: [...u.searchParams], body: sent }); const oops = bad(rq.method, u.pathname, seen.length); if (oops) return no(...oops);
    const [, type, id, sub, last] = p;
    if (rq.method === "POST" && sub === "relationships") { for (const x of sent.data) { const t = find(x.type, x.id); t.relationships[type] = { data: [{ type, id }] }; } return out(204); }
    if (rq.method === "POST") { const r = add(sent.data, base); for (const x of sent.included || []) add({ ...x, relationships: { ...x.relationships, appAvailability: { data: { type: "appAvailabilities", id: r.id } } } }, base); return out(201, { data: r }); }
    if (rq.method === "DELETE") { rows.splice(rows.indexOf(find(type, id)), 1); return out(204); }
    if (rq.method === "PATCH" && sub) { find(type, id).relationships[last] = { data: sent.data }; return out(204); }
    if (rq.method === "PATCH") { const r = find(type, id); Object.assign(r.attributes, sent.data.attributes); Object.assign(r.relationships ||= {}, sent.data.relationships);
      if (r.type === "appScreenshots") { const all = Buffer.concat([...bytes].filter(([k]) => k.startsWith(`${id}/`)).sort((a, b) => a[0].split("/")[1] - b[0].split("/")[1]).map(([, v]) => v)); r.attributes.assetDeliveryState = all.length === r.attributes.fileSize && createHash("md5").update(all).digest("hex") === r.attributes.sourceFileChecksum ? { state: "COMPLETE" } : { state: "FAILED", errors: [{ code: "BAD", description: "圖壞了" }] }; } return out(200, { data: r }); }
    if (id && !sub) return find(type, id) ? out(200, { data: find(type, id) }) : no(404, "NOT_FOUND", "no such");
    if (sub === "primaryCategory") { const c = rel(find(type, id), sub)[0]; return c ? out(200, { data: { type: "appCategories", id: c } }) : out(200, { data: null }); }
    if (ONE[sub]) { const r = rows.find((x) => x.type === ONE[sub][0] && rel(x, ONE[sub][1])[0] === id); return r ? out(200, { data: r, included: rows.filter((x) => sub === "appPriceSchedule" && x.type === "appPrices") }) : no(404, "NOT_FOUND", "no such"); }
    const kind = sub === "items" ? "reviewSubmissionItems" : sub || type, F = Object.fromEntries([...u.searchParams].filter(([k]) => k.startsWith("filter[")).map(([k, v]) => [k.slice(7, -1), v]));
    const hit = (r) => (!sub || (sub === "betaTesters" ? rel(r, "betaGroups").includes(id) : rel(r, UP[sub]).includes(id))) && Object.entries(F).every(([k, v]) => (k === "app" ? rel(r, "app").includes(v) : k === "roles" ? r.attributes.roles.includes(v) : k === "territory" ? rel(r, "territory").includes(v) : k === "identifier" ? r.attributes.identifier.startsWith(v) : k.includes(".") ? true : String(r.attributes[k] ?? false) === v));
    const got = rows.filter((r) => r.type === kind && hit(r)), page = Number(u.searchParams.get("cursor") || 0), size = 2; if (u.searchParams.get("sort") === "-uploadedDate") got.sort((a, b) => (a.attributes.uploadedDate < b.attributes.uploadedDate ? 1 : -1));
    const next = new URL(u); next.searchParams.set("cursor", page + size); out(200, { data: got.slice(page, page + size), links: page + size < got.length ? { next: String(next) } : {} });
  });
  await new Promise((ok) => web.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${web.address().port}`, rows, seen, of: (type) => rows.filter((r) => r.type === type), off: () => new Promise((ok) => { web.close(ok); web.closeAllConnections(); }) };
}
