// 首頁現在會用到哪些商品的照片 → <資料夾>/want.json
//   node tools/week/want.mjs <資料夾> [--from <先存好的清單>]
// 清單直接問線上的商城（客人看到的同一份），挑哪些照 app/js/data/front.js 的 weekWants：畫面怎麼挑，這裡就怎麼挑
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { left } from "./left.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../.."), [out, , from] = process.argv.slice(2);
if (!out) { console.error("要放在哪個資料夾？"); process.exit(1); }
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const site = process.env.SITE || /SHOP_BASE = "(https:[^"]+)"/.exec(readFileSync(join(ROOT, "shop.js"), "utf8"))[1];
const { photoKey } = await import(join(ROOT, "app/js/data/cut.js"));
const { buildCatalog } = await import(join(ROOT, "app/js/live/goods.js")), { loadCatalog } = await import(join(ROOT, "app/js/data/catalog.js")), { weekWants } = await import(join(ROOT, "app/js/data/front.js"));

/** 線上拿一份；拿不到再試兩次。must 的拿不到就整個停下來，不要用半份清單去換首頁的圖 */
async function get(path, must) {
  const name = path.split("?")[0].replace(/^\//, "").replaceAll("/", "_");
  if (from) return JSON.parse(readFileSync(join(from, `live_${name}`), "utf8"));
  let why = "";
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(site + path, { signal: AbortSignal.timeout(90000) });
      if (r.ok) return await r.json();
      why = `回 ${r.status}`;
    } catch (e) { why = e.message; }
    await new Promise((r) => setTimeout(r, 4000 * (i + 1)));
  }
  if (must) throw new Error(`${path} 拿不到：${why}`);
  console.log(`${path} 拿不到（${why}），那一區這次不換`);
  return null;
}

const [catalog, hot, clr, women, daigou] = await Promise.all([get("/shop/catalog", true), get("/shop/hot"), get("/shop/clr"), get("/women/app.json"), get("/daigou/api/products")]);
await loadCatalog(buildCatalog({ catalog, hot, clr, pools: null, specs: null, women: women?.items || women, daigou }, { base: site }));
const at = Date.now(), wants = weekWants(at).map((w) => ({ use: w.use, name: w.name, need: w.need, one: w.one, fit: w.fit, items: w.items.map((it) => ({ id: it.id, img: new URL(it.img, site + "/app/").href, key: photoKey(it.img.startsWith(site) ? it.img.slice(site.length) : it.img), who: it.series || "", line: it.line })) }));
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "want.json"), JSON.stringify({ at, missing: [!women && "women", !daigou && "daigou"].filter(Boolean), wants }, null, 1));
for (const w of wants) console.log(w.use, w.name || "", `要 ${w.need === 99 ? "全部" : w.need}，可以挑的 ${w.items.length}`);
// 沒有新照片要做，後面的步驟就不用跑
const had = join(ROOT, "app/media/week/list.json"), n = left(wants, existsSync(had) ? JSON.parse(readFileSync(had, "utf8")) : null, Number(/^RULES = (\d+)/m.exec(readFileSync(join(ROOT, "tools/week/cut.py"), "utf8"))[1]));
console.log(n ? `還有 ${n} 張沒做過` : "都做過了，這次不用換");
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `left=${n}\n`);
