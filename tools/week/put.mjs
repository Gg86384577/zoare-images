// 去背好的照片放進 app：先檢查，對的才放 → app/media/week/<代號>.webp、list.json
//   node tools/week/put.mjs <資料夾>      資料夾裡是 cut.py 做的 list.json 和 cut/<代號>.webp（這次新做的）
// 做圖的那一步要裝別人寫的工具，所以不讓它碰 GitHub；這一步才有寫入的權限，只認得出「編號、寬高、WebP」，別的一律不收。
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ID = /^[\w-]{1,60}$/, KEY = /^[0-9a-z]{1,7}$/, MOST = 400, FAT = 260 * 1024;
export const WHYS = ["還在打樣的照片", "照片太小", "不是照片", "找不到商品", "一張圖好幾樣", "字壓在商品邊上", "商品上面蓋著字", "商品被照片的邊切到", "商品裡面缺一塊", "邊緣不清楚", "少了一塊", "太細長", "背景太花"];

/** WebP 圖檔的寬高；不是有透明的 WebP 就是 null */
export function webpSize(b) {
  if (b.length < 40 || b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WEBP" || b.readUInt32LE(4) + 8 !== b.length) return null;
  const kind = b.toString("latin1", 12, 16), u24 = (i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
  if (kind === "VP8X") return b[20] & 0x10 ? [u24(24) + 1, u24(27) + 1] : null;
  if (kind === "VP8L" && b[20] === 0x2f) { const v = b.readUInt32LE(21); return (v >>> 28) & 1 ? [(v & 0x3fff) + 1, ((v >>> 14) & 0x3fff) + 1] : null; }
  return null;
}

/** 檢查做好的清單。回傳乾淨的 { at, rules, cuts, no }；look(id) 給那一張圖的內容（沒有是 null）。有一個不對就整份不收 */
export function fair(list, look) {
  const bad = (why) => { throw new Error(why); }, int = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;
  if (!list || typeof list !== "object" || !int(list.at, 1.7e12, 9e12) || !int(list.rules, 1, 999)) bad("清單的格式不對");
  const cuts = {}, no = {}, ids = Object.keys(list.cuts || {}).sort(), nos = Object.keys(list.no || {}).sort();
  if (ids.length > MOST || nos.length > MOST * 2) bad("太多張了");
  for (const id of ids) {
    const c = list.cuts[id], b = ID.test(id) ? look(id) : null;
    if (!Array.isArray(c) || !int(c[0], 40, 906) || !int(c[1], 40, 906) || !KEY.test(c[2]) || !(c[3] === 0 || c[3] === 1)) bad(`${ID.test(id) ? id : "有一個代號"} 的資料不對`);
    if (!b || b.length > FAT) bad(`${id} 沒有圖，或是太大`);
    const s = webpSize(b);
    if (!s || s[0] !== c[0] || s[1] !== c[1]) bad(`${id} 的圖跟寫的大小不一樣`);
    cuts[id] = [c[0], c[1], c[2], c[3]];
  }
  for (const id of nos) {
    const v = list.no[id];
    if (!ID.test(id) || !Array.isArray(v) || !WHYS.includes(v[0]) || !KEY.test(v[1])) bad("沒過的那一份格式不對");
    if (!cuts[id]) no[id] = [v[0], v[1]];
  }
  return { at: list.at, rules: list.rules, cuts, no };
}

/** 一行一個，改了哪幾張一看就知道 */
export const write = (l) => `{"at":${l.at},"rules":${l.rules},"cuts":{\n${Object.entries(l.cuts).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n")}\n},"no":{\n${Object.entries(l.no).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n")}\n}}\n`;

/** from：做好的資料夾｜to：app/media/week。回傳 { put 新放幾張, drop 拿掉幾張, same 有沒有變 } */
export function put(from, to) {
  const read = (p) => (existsSync(p) ? readFileSync(p) : null), fresh = (id) => read(join(from, "cut", `${id}.webp`)), old = (id) => read(join(to, `${id}.webp`));
  const list = fair(JSON.parse(readFileSync(join(from, "list.json"), "utf8")), (id) => fresh(id) || old(id));
  mkdirSync(to, { recursive: true });
  let n = 0, drop = 0;
  for (const id of Object.keys(list.cuts)) { const b = fresh(id); if (b && !old(id)?.equals(b)) { writeFileSync(join(to, `${id}.webp`), b); n += 1; } }
  for (const f of readdirSync(to)) if (f.endsWith(".webp") && !list.cuts[f.slice(0, -5)]) { unlinkSync(join(to, f)); drop += 1; }
  // 只有時間不一樣就不用再提交一次
  let was = null;
  try { was = JSON.parse(read(join(to, "list.json"))); } catch { /* 第一次 */ }
  const same = !n && !drop && !!was && write({ ...was, at: 0 }) === write({ ...list, at: 0 });
  if (!same) writeFileSync(join(to, "list.json"), write(list));
  return { put: n, drop, same, total: Object.keys(list.cuts).length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const from = process.argv[2], to = join(dirname(fileURLToPath(import.meta.url)), "../../app/media/week");
  if (!from) { console.error("做好的東西在哪個資料夾？"); process.exit(1); }
  const r = put(from, to);
  console.log(r.same ? "跟上次一樣，不用換" : `新放 ${r.put} 張、拿掉 ${r.drop} 張，現在一共 ${r.total} 張`);
}
