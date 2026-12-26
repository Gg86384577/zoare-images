// 安卓版用的資料格式和圖示，從 iPhone 版、網頁版直接轉過來：改一邊，兩邊一起改，不會走樣。
//   node tools/kotlin.mjs   → android/ui/made/Models.kt（ios 的 Decodable）、Icons.kt（app/js/core/icons.js）
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const NATIVE = resolve(dirname(fileURLToPath(import.meta.url)), ".."), IOS = join(NATIVE, "ios"), TO = join(NATIVE, "android/ui/made");
const read = (f) => readFileSync(f, "utf8");
/** 零件檔裡只要這幾個；Models 資料夾裡的全部都要 */
const PARTS = { "Shared/Pic.swift": ["Shot", "ArtPen", "ArtSheet"], "Shared/Bits.swift": ["Mark"], "Shared/Small.swift": ["Words", "Named", "Sure"], "Shared/Pieces.swift": ["Station", "Mini"], "Shared/Shell.swift": ["Opening"], "Shared/Door.swift": ["JoinStep"] };
const HARD = new Set("as break class continue do else false for fun if in interface is null object package return super this throw true try typealias typeof val var when while".split(" "));
const name = (s) => { const n = s.replace(/`/g, "").trim(); return HARD.has(n) ? `\`${n}\`` : n; };

/** 從第 at 個字的 { 找到跟它一對的 } */
function pair(s, at) {
  let deep = 0, quote = false;
  for (let i = at; i < s.length; i++) {
    if (s[i] === '"' && s[i - 1] !== "\\") quote = !quote;
    if (quote) continue;
    if (s[i] === "{") deep++; else if (s[i] === "}" && --deep === 0) return i;
  }
  throw new Error(`括號不成對：${s.slice(at, at + 80)}`);
}
/** 只在最外層切：[String: Double] 裡面的逗號、冒號不算 */
function cut(s, by) {
  const out = []; let deep = 0, from = 0;
  for (let i = 0; i < s.length; i++) { if ("[(<{".includes(s[i])) deep++; else if ("])>}".includes(s[i])) deep--; else if (s[i] === by && !deep) { out.push(s.slice(from, i)); from = i + 1; } }
  return [...out, s.slice(from)].map((x) => x.trim()).filter(Boolean);
}
/** 名字跟 Kotlin 自己的撞到的，換一個 */
const calls = (n) => n.replace(/\bList\b/, "Listed");
const PLAIN = { Int: "Int", Double: "Double", Bool: "Boolean", String: "String", Args: "JsonObject", JSON: "JsonElement" };
function type(t) {
  t = t.trim();
  if (t.endsWith("?")) return `${type(t.slice(0, -1))}?`;
  if (t.startsWith("[")) { const p = cut(t.slice(1, -1), ":"); return p.length > 1 ? `Map<${type(p[0])}, ${type(p[1])}>` : `List<${type(p[0])}>`; }
  return PLAIN[t] || calls(t);
}
/** 一個 struct 的裡面：欄位、算出來的欄位、包在裡面的 struct */
function body(src, deep) {
  const kids = [], fields = [], made = []; let s = src;
  for (let m; (m = /struct (\w+)(<[^>]*>)?:?([^{]*)\{/.exec(s)); ) {
    const at = m.index + m[0].length - 1, end = pair(s, at);
    if (/Decodable/.test(m[3])) kids.push(struct(m[1], m[2], s.slice(at + 1, end), deep + 1));
    s = s.slice(0, m.index) + "\n" + s.slice(end + 1);
  }
  const custom = /init\(from/.test(s);
  for (let m; (m = /(?:private )?(?:enum \w+:[^{]*|init\([^)]*\) throws |static let [^\n]*?)\{/.exec(s)); ) s = s.slice(0, m.index) + "\n" + s.slice(pair(s, m.index + m[0].length - 1) + 1);
  for (let m; (m = /var (`?\w+`?): ([\w.?[\]: ]+?) \{/.exec(s)); ) {
    const at = m.index + m[0].length - 1, end = pair(s, at), how = s.slice(at + 1, end).trim();
    if (/^[\w.+() :,]+$/.test(how) && !/^\[|\breturn\b/.test(how)) made.push(`val ${name(m[1])}: ${type(m[2])} get() = ${how.replace(/(\w+): /g, "$1 = ")}`);
    s = s.slice(0, m.index) + "\n" + s.slice(end + 1);
  }
  for (const line of s.split(/[\n;]/).map((x) => x.trim()).filter((x) => /^(var|let) /.test(x))) for (const one of cut(line.replace(/^(var|let) /, ""), ",")) {
    const [, n, t, d] = /^(`?\w+`?)(?:: ([^=]+?))?(?: = (.+))?$/.exec(one) || [];
    if (!n) throw new Error(`看不懂的欄位：${one}`);
    const kind = t ? type(t) : /^(true|false)$/.test(d) ? "Boolean" : "String";
    fields.push(`val ${name(n)}: ${kind}${d ? ` = ${d}` : kind.endsWith("?") ? " = null" : ""}`);
  }
  return { kids: kids.filter(Boolean), fields, made, custom };
}
function struct(n, generic, src, deep = 0) {
  const { kids, fields, made, custom } = body(src, deep), pad = "    ".repeat(deep);
  if (custom || generic) return "";                                    // 自己決定怎麼讀的那幾個：ui/base/Read.kt 手寫
  const more = [...kids, ...made.map((x) => `${pad}    ${x}`)];
  return `${pad}@Serializable @Immutable data class ${calls(n)}(${fields.join(", ")})${more.length ? ` {\n${more.join("\n")}\n${pad}}` : ""}`;
}
const bare = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/([^:"])\/\/[^"\n]*$/gm, "$1");

export function models() {
  const out = [], made = new Set();
  const all = [...Object.entries(PARTS).map(([f, want]) => [f, want]), ...readdirSync(join(IOS, "Zoare/Models")).filter((f) => f.endsWith(".swift")).sort().map((f) => [`Zoare/Models/${f}`, null])];
  for (const [f, want] of all) {
    let s = bare(read(join(IOS, f)));
    for (let m; (m = /(?:^|\n)(?:private )?struct (\w+)(<[^>]*>)?:?([^{]*)\{/.exec(s)); ) {
      const at = m.index + m[0].length - 1, end = pair(s, at);
      if (/Decodable/.test(m[3]) && (!want || want.includes(m[1]))) { const k = struct(m[1], m[2], s.slice(at + 1, end)); if (k) { out.push(k); made.add(m[1]); } }
      s = s.slice(end + 1);
    }
    for (const w of want || []) if (!made.has(w)) throw new Error(`${f} 裡找不到 ${w}`);
  }
  return `package tw.zoare.mall\n\n// 自動轉的（tools/kotlin.mjs，來源是 ios/Zoare/Models），不要手改\n\nimport androidx.compose.runtime.Immutable\nimport kotlinx.serialization.Serializable\nimport kotlinx.serialization.json.JsonObject\n\n${out.join("\n")}\n`;
}
/** 圖示：24×24 的線條。粗細不一樣的（三個點）另外記 */
export function icons() {
  const src = read(join(NATIVE, "../app/js/core/icons.js")), list = src.slice(src.indexOf("const P = {"), src.indexOf("\n};"));
  const rows = [...list.matchAll(/^\s+"?([\w-]+)"?: '(.+)',$/gm)].map(([, n, svg]) => {
    const d = [...svg.matchAll(/<path d="([^"]+)"/g)].map((x) => x[1]).join(" "), w = /stroke-width="([\d.]+)"/.exec(svg)?.[1];
    if ((svg.match(/<\w+/g) || []).length !== (svg.match(/<path/g) || []).length) throw new Error(`${n} 有不是 path 的`);
    return `    "${n}" to Line("${d}"${w ? `, ${w}f` : ""}),`;
  });
  return `package tw.zoare.mall\n\n// 自動轉的（tools/kotlin.mjs，來源是 app/js/core/icons.js），不要手改\n\nclass Line(val d: String, val w: Float = 0f)\nval LINES: Map<String, Line> = mapOf(\n${rows.join("\n")}\n)\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mkdirSync(TO, { recursive: true });
  const m = models(), i = icons();
  writeFileSync(join(TO, "Models.kt"), m); writeFileSync(join(TO, "Icons.kt"), i);
  console.log(`資料格式 ${m.match(/data class/g).length} 種、圖示 ${i.match(/ to Line/g).length} 個`);
}
