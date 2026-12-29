// 把網頁版的規則打包成 iPhone app 裡的「大腦」，連同商品資料、照片放進 native/ios/Packs/<哪個 app>/。
//   node tools/build.mjs               → 兩個 app 都包：ios/Packs/shop/、ios/Packs/desk/（各有 brain.js、data/、media/）
//   node tools/build.mjs shop          → 只包商城
//   node tools/build.mjs desk --look   → 另外印出包了哪些檔、各佔多少
// 網頁版一個字都不用改：碰到畫面的那幾支（core/app、sheet、dom、place）換成 brain/shim 裡的，其他沒用到的會自動丟掉。
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url)), NATIVE = resolve(HERE, ".."), ROOT = resolve(NATIVE, "..");
const APP = join(ROOT, "app"), SHIM = join(NATIVE, "brain/shim");
const SWAP = new Map(["app", "sheet", "dom", "place"].map((n) => [join(APP, "js/core", `${n}.js`), join(SHIM, `${n}.js`)]));
/** 每個 app 要帶的檔案 */
const KITS = {
  shop: ["data/catalog.json", "media/p", "media/cut", "media/cats", "media/paper", "media/logo-cat.png"],
  desk: ["data/catalog.json", "media/p", "media/cut", "media/bots"],          // 商品照片：貼文草稿、後台的訂單要用
};

/** 換掉碰畫面的模組；其他網頁版的檔案「沒用到就可以整支丟掉」 */
const swap = {
  name: "swap",
  setup(b) {
    b.onResolve({ filter: /^\.{1,2}\// }, (a) => {
      const path = resolve(a.resolveDir, a.path), to = SWAP.get(path);
      return { path: to || path, sideEffects: path.endsWith("/brain/env.js") || path.endsWith("/core/store.js") };
    });
  },
};

export async function brainOf(kit, { minify = false } = {}) {
  const out = await build({
    entryPoints: [join(NATIVE, "brain", kit, "index.js")], bundle: true, write: false, metafile: true, minify,
    format: "iife", target: "safari17", charset: "utf8", legalComments: "none", logLevel: "silent", absWorkingDir: ROOT, plugins: [swap],
  });
  return { code: out.outputFiles[0].text, meta: out.metafile, warnings: out.warnings };
}

export async function pack(kit, to = join(NATIVE, "ios/Packs", kit)) {
  const { code, meta, warnings } = await brainOf(kit, { minify: true });
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  writeFileSync(join(to, "brain.js"), code);
  for (const f of KITS[kit]) { mkdirSync(dirname(join(to, f)), { recursive: true }); cpSync(join(APP, f), join(to, f), { recursive: true }); }
  JSON.parse(readFileSync(join(to, "data/catalog.json"), "utf8"));
  return { to, meta, warnings, bytes: statSync(join(to, "brain.js")).size };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const want = process.argv.slice(2).filter((x) => !x.startsWith("--")), bad = want.filter((k) => !KITS[k]);
  if (bad.length) { console.error(`沒有這個 app：${bad.join("、")}（有 ${Object.keys(KITS).join("、")}）`); process.exit(2); }
  for (const kit of want.length ? want : Object.keys(KITS)) {
    const { to, meta, warnings, bytes } = await pack(kit);
    const used = Object.values(meta.outputs)[0].inputs;      // 最後沒有包進來的檔，它的提醒就不用管
    for (const w of warnings.filter((x) => used[x.location?.file]?.bytesInOutput)) console.warn(`${w.location?.file}:${w.location?.line} ${w.text}`);
    console.log(`${relative(ROOT, to)}：大腦 ${Math.round(bytes / 1024)} KB`);
    if (process.argv.includes("--look")) {
      const all = Object.entries(Object.values(meta.outputs)[0].inputs).sort((a, b) => b[1].bytesInOutput - a[1].bytesInOutput);
      for (const [f, { bytesInOutput: n }] of all) if (n) console.log(String(n).padStart(7), f);
    }
  }
}
