// 讀 Swift 檔裡的 struct（欄位叫什麼、什麼型別、可不可以沒有），拿大腦真的給的內容去對。
// Swift 那邊少一個欄位、型別不一樣，整頁就會打不開；這裡不用 Mac 就抓得到。
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const files = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : p.endsWith(".swift") ? [p] : []; });
const PLAIN = new Set(["String", "Int", "Double", "Bool", "Args", "CGFloat"]);

/** 從左大括號找到配對的右大括號 */
function close(s, from) { let d = 0; for (let i = from; i < s.length; i++) { if (s[i] === "{") d++; else if (s[i] === "}" && !--d) return i; } return s.length; }
/** 逗號分開，中括號、角括號裡面的不算 */
function commas(s) { const out = []; let d = 0, now = ""; for (const c of s) { if ("[<(".includes(c)) d++; if ("]>)".includes(c)) d--; if (c === "," && !d) { out.push(now); now = ""; } else now += c; } out.push(now); return out.map((x) => x.trim()).filter(Boolean); }

function read(text, up, all) {
  const re = /\bstruct (\w+)(<[^>]*>)?\s*(?::[^{]*)?\{/g;
  let m, rest = "", last = 0;
  while ((m = re.exec(text))) {
    const open = m.index + m[0].length - 1, end = close(text, open), name = up ? `${up}.${m[1]}` : m[1];
    rest += text.slice(last, m.index); last = end + 1; re.lastIndex = last;
    const own = read(text.slice(open + 1, end), name, all), fields = {};
    for (const line of own.split(/[\n;]/).map((x) => x.trim())) {
      if (!line.startsWith("var ") || /[{(]/.test(line)) continue;      // 算出來的、函式的不是欄位
      for (const f of commas(line.slice(4))) { const x = f.match(/^`?(\w+)`?\s*:\s*([^=]+)/); if (x) fields[x[1]] = x[2].trim(); }
    }
    all.set(name, fields);
  }
  return rest + text.slice(last);
}
/** 資料夾裡每一個 struct：名字（裡面的寫成 Cart.Line）→ { 欄位: 型別 } */
export function structs(...dirs) { const all = new Map(); for (const f of dirs.flatMap(files)) read(readFileSync(f, "utf8").replace(/\/\/.*$/gm, "").replace(/"(?:[^"\\\n]|\\.)*"/g, '""'), "", all); return all; }

/** value 放不放得進 type；放不進去的寫成一句話 */
export function misfit(all, type, value, path = type, inside = type) {
  if (type.endsWith("?")) return value == null ? [] : misfit(all, type.slice(0, -1), value, path, inside);
  if (value == null) return [`${path} 是空的，Swift 寫的是一定要有（${type}）`];
  const map = type.match(/^\[\w+\s*:\s*(.+)\]$/);                          // [String: String] 這種對照表
  if (map) return typeof value === "object" && !Array.isArray(value) ? Object.entries(value).flatMap(([k, x]) => misfit(all, map[1], x, `${path}.${k}`, inside)) : [`${path} 不是對照表`];
  if (type.startsWith("[")) return Array.isArray(value) ? value.flatMap((x, i) => misfit(all, type.slice(1, -1), x, `${path}[${i}]`, inside)) : [`${path} 不是清單`];
  const kind = typeof value, ok = { String: kind === "string", Int: Number.isInteger(value), Double: kind === "number", CGFloat: kind === "number", Bool: kind === "boolean", Args: kind === "object" && !Array.isArray(value) };
  if (PLAIN.has(type)) return ok[type] ? [] : [`${path} 應該是 ${type}，大腦給的是 ${JSON.stringify(value).slice(0, 40)}`];
  // 裡面的 struct：先找同一個 struct 裡的，再往外找
  let scope = inside, name = null;
  for (;;) { if (all.has(scope ? `${scope}.${type}` : type)) { name = scope ? `${scope}.${type}` : type; break; } if (!scope) break; scope = scope.includes(".") ? scope.slice(0, scope.lastIndexOf(".")) : ""; }
  if (!name) return [`${path}：Swift 找不到 ${type}`];
  if (kind !== "object" || Array.isArray(value)) return [`${path} 應該是一整份 ${name}`];
  return Object.entries(all.get(name)).flatMap(([k, t]) => misfit(all, t, value[k], `${path}.${k}`, name));
}
