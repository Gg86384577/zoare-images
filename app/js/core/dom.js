// ZOARÉ app — 畫面小工具
// html`…`：把樣板字串變成 DOM。插進去的值一律當「文字」處理（不會被當成 HTML），所以客人或老闆打的字可以直接放。
//   內容位置可以插：字串、數字、節點、陣列（會攤平）、false/null（不顯示）
//   屬性位置可以插：字串、數字、true/false（有／沒有這個屬性）、函式（@click=${fn} 這種＝事件；ref=${fn}＝拿到這個元素）
// 注意：樣板裡的固定文字不要直接寫 < 或 >（要寫 &lt; &gt;）。

import { LIVE } from "../config.js";

const T = "\u03b6"; // 佔位記號
const ONE = new RegExp(`^${T}(\\d+)${T}$`);
const ALL = new RegExp(`${T}(\\d+)${T}`, "g");

const PICS = ["src", "data-up", "style"]; // 會放圖片網址的屬性
/** 正式上線的網頁在 /app/ 底下，樣板裡寫 media/… 會變成 /app/media/…：跟樣式檔用的 /media/… 是同一張圖，卻要再下載一次，還要伺服器的程式轉一手。一律改成 /media/…（示範和安裝版照原來的） */
export const picsAt = (live) => (live && !live.base ? (name, v) => (PICS.includes(name) ? v.replace(/^media\//, "/media/").replace(/url\(media\//g, "url(/media/") : v) : (_, v) => v);
const site = picsAt(LIVE);

function toNode(v) {
  if (v == null || v === false || v === true) return document.createTextNode("");
  if (v instanceof Node) return v;
  if (Array.isArray(v)) {
    const f = document.createDocumentFragment();
    for (const x of v) f.append(toNode(x));
    return f;
  }
  return document.createTextNode(String(v));
}

function build(strings, values, inSvg) {
  let src = "";
  for (let i = 0; i < strings.length; i++) {
    src += strings[i];
    if (i < values.length) {
      const inTag = src.lastIndexOf("<") > src.lastIndexOf(">");
      src += inTag ? `${T}${i}${T}` : `<!--${T}${i}${T}-->`;
    }
  }
  const tpl = document.createElement("template");
  tpl.innerHTML = inSvg ? `<svg>${src}</svg>` : src;
  const root = inSvg ? tpl.content.firstChild : tpl.content;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_COMMENT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  const refs = [];
  for (const node of nodes) {
    if (node.nodeType === Node.COMMENT_NODE) {
      const m = ONE.exec(node.data);
      if (m) node.replaceWith(toNode(values[+m[1]]));
      continue;
    }
    for (const attr of [...node.attributes]) {
      if (!attr.value.includes(T)) { const v = site(attr.name, attr.value); if (v !== attr.value) node.setAttribute(attr.name, v); continue; }
      const name = attr.name;
      const m = ONE.exec(attr.value);
      if (m) {
        const v = values[+m[1]];
        if (typeof v === "function") {
          node.removeAttribute(name);
          if (name === "ref") refs.push([v, node]);
          else if (name[0] === "@") node.addEventListener(name.slice(1), v);
          else if (name.startsWith("on")) node.addEventListener(name.slice(2), v);
          continue;
        }
        if (v == null || v === false) { node.removeAttribute(name); continue; }
        if (v === true) { node.setAttribute(name, ""); continue; }
        node.setAttribute(name, site(name, String(v)));
      } else {
        node.setAttribute(name, site(name, attr.value.replace(ALL, (_, i) => {
          const v = values[+i];
          return v == null || v === false ? "" : String(v);
        })));
      }
    }
  }
  const frag = document.createDocumentFragment();
  frag.append(...root.childNodes);
  for (const [fn, el] of refs) fn(el);
  const real = [...frag.childNodes].filter((n) => !(n.nodeType === Node.TEXT_NODE && !n.data.trim()));
  if (real.length === 1 && real[0].nodeType === Node.ELEMENT_NODE) return real[0];
  return frag;
}

/** html`<div>${x}</div>` → 一個元素（只有一個最外層時）或一段 DocumentFragment */
export const html = (strings, ...values) => build(strings, values, false);
/** svg`<path d=${d}/>` → 給 <svg> 裡面用的節點（不含外層 <svg>） */
export const svg = (strings, ...values) => build(strings, values, true);

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** 事件委派：on(root, "click", "[data-act]", (e, el) => …)；回傳取消用的函式 */
export function on(root, type, selector, handler, opts) {
  const fn = (e) => {
    const el = e.target instanceof Element ? e.target.closest(selector) : null;
    if (el && root.contains(el)) handler(e, el);
  };
  root.addEventListener(type, fn, opts);
  return () => root.removeEventListener(type, fn, opts);
}

export const cls = (...xs) => xs.flat().filter(Boolean).join(" ");
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const uid = (p = "id") => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** 把一段內容換掉（保留容器本身） */
export function mount(host, content) {
  host.replaceChildren(toNode(content));
  return host;
}
