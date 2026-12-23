// 把其中一個 app 單獨裝成一個資料夾：要包成 iPhone app、或單獨放上網的時候用。
//   node app/tools/pack.mjs shop <輸出資料夾>      客人的商城
//   node app/tools/pack.mjs desk <輸出資料夾>      老闆的調度台
//   其他：--live=https://網址    接上正式系統（不寫就是示範資料）
//
// 從入口網頁開始，跟著 <link>、<script>、import 一路找，用得到的才放。
// 所以客人拿到的那一包，裡面不會有調度台的程式，也不會有 bot 的名單。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// 圖片的檔名是程式算出來的（media/p/代號.jpg），從程式碼找不到，直接寫在這裡；字型的授權說明要跟著字型走
export const PACKS = {
  shop: { page: "index.html", media: ["data/catalog.json", "fonts/OFL.txt", "media/p", "media/cut", "media/logo-cat.png", "media/logo-cat-w.png"] },
  desk: { page: "desk.html", media: ["data/catalog.json", "fonts/OFL.txt", "media/p", "media/cut", "media/bots", "media/logo-cat.png", "media/logo-cat-w.png"] },
};

const read = (f) => fs.readFileSync(path.join(APP, f), "utf8");
const join = (from, to) => path.posix.normalize(path.posix.join(path.posix.dirname(from), to));

/** 一個檔案裡提到的其他檔案 */
function links(f) {
  const t = /\.(html|js|css|webmanifest)$/.test(f) ? read(f) : "";
  if (f.endsWith(".html")) return [...t.matchAll(/(?:href|src)="([^":#]+)"/g)].map((m) => join(f, m[1]));
  if (f.endsWith(".js")) return [...t.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*"(\.[^"]+)"/g)].map((m) => join(f, m[1]));
  if (f.endsWith(".css")) return [...t.matchAll(/url\(["']?(?!data:|#|%23|https?:)([^"')]+)["']?\)/g)].map((m) => join(f, m[1]));
  if (f.endsWith(".webmanifest")) return JSON.parse(t).icons.map((x) => join(f, x.src));
  return [];
}
const walk = (f) => (fs.statSync(path.join(APP, f)).isDirectory() ? fs.readdirSync(path.join(APP, f)).sort().flatMap((x) => walk(`${f}/${x}`)) : [f]);

/** 這個 app 用得到的檔案（相對於 app/ 的路徑） */
export function filesOf(name) {
  const { page, media } = PACKS[name], seen = new Set(media.flatMap(walk)), todo = [page];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    todo.push(...links(f));
  }
  return [...seen].sort();
}

/** 裝成資料夾：入口網頁一律叫 index.html */
export function pack(name, out, { live } = {}) {
  const { page } = PACKS[name], files = filesOf(name);
  if (fs.existsSync(out) && fs.readdirSync(out).length) throw new Error(`${out} 不是空的，請換一個新的資料夾`);
  for (const f of files) {
    const to = path.join(out, f === page ? "index.html" : f);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    if (f.endsWith(".webmanifest")) fs.writeFileSync(to, read(f).replace(`./${page}`, "./"));
    else fs.copyFileSync(path.join(APP, f), to);
  }
  if (live) fs.writeFileSync(path.join(out, "js/config.js"), `export const LIVE = ${JSON.stringify({ base: live })};\n`);
  return files.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [name, out, ...more] = process.argv.slice(2), live = more.find((x) => x.startsWith("--live="))?.slice(7);
  if (!PACKS[name] || !out) { console.error("用法：node app/tools/pack.mjs shop|desk <輸出資料夾> [--live=https://網址]"); process.exit(2); }
  console.log(`${name}：${pack(name, path.resolve(out), { live })} 個檔案 → ${path.resolve(out)}`);
}
