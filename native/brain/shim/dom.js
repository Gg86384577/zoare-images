// 換掉網頁版的 core/dom.js：規則只用到等一下、夾在範圍裡、編號這幾個；畫面用的一叫就錯，才知道帶錯東西進來。
const no = () => { throw new Error("原生版沒有網頁的畫面"); };
export const html = no, svg = no, $ = no, $$ = no, on = no, mount = no;
export const cls = (...xs) => xs.flat().filter(Boolean).join(" ");
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const nextFrame = () => wait(32);
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const uid = (p = "id") => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
