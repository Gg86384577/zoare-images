// ZOARÉ app — 狀態儲存
// 每一塊狀態（購物車、我的商城、調度台…）各自一個 store；會存在這台裝置的瀏覽器裡（localStorage），存不了也照常運作。

const PREFIX = "zoare-app";

function read(key) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : undefined; } catch { return undefined; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 存不了就算了，畫面照常 */ }
}

/** 這個值是哪一種：a 陣列｜o 物件｜p 其他（字、數字、真假、空） */
const kind = (x) => (Array.isArray(x) ? "a" : x && typeof x === "object" ? "o" : "p");

/**
 * 把存下來的狀態對一下「一開始的樣子」：整個不是物件就不用；少的欄位補上；
 * 種類對不上的欄位（該是陣列卻不是、該是物件卻不是）換回一開始的值。物件裡面的欄位也照同樣的方式對。
 * 這樣就算瀏覽器裡留著舊版或被改壞的資料，畫面也開得起來。
 */
export function fit(saved, initial) {
  const fresh = () => JSON.parse(JSON.stringify(initial));
  if (saved === undefined) return fresh();
  if (kind(initial) !== "o") return initial != null && kind(saved) !== kind(initial) ? fresh() : saved;
  if (kind(saved) !== "o") return fresh();
  const out = { ...saved };
  for (const k of Object.keys(initial)) out[k] = k in saved ? fit(saved[k], initial[k]) : JSON.parse(JSON.stringify(initial[k]));
  return out;
}

/**
 * const cart = createStore("cart", { lines: [] }, { version: 1 });
 * cart.get() / cart.set({ lines }) / cart.set(s => ({ ...s, … })) / cart.subscribe(fn) / cart.reset()
 */
export function createStore(name, initial, { version = 1, persist = true, clean } = {}) {
  const key = `${PREFIX}/${name}/v${version}`;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  // 從外面進來的資料（瀏覽器裡存的、重新載入時帶回來的）都先對過格式；clean 再把清單裡壞掉的列拿掉（每個 store 自己知道一列該長怎樣）
  const tidy = (x) => { const s = fit(x, initial); try { return clean ? clean(s) : s; } catch { return clone(initial); } };
  let state = tidy(carried[key] ?? (persist ? read(key) : undefined));
  const subs = new Set();
  const emit = () => { for (const fn of [...subs]) { try { fn(state); } catch (e) { console.error(e); } } };
  const api = {
    name,
    get: () => state,
    set(patch) {
      state = typeof patch === "function" ? patch(state) : { ...state, ...patch };
      if (persist) write(key, state);
      emit();
      return state;
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    reset() { state = clone(initial); if (persist) write(key, state); emit(); return state; },
    /** 換上從外面帶回來的整份狀態（一樣先對過格式） */
    load(data) { return api.set(() => tidy(data)); },
  };
  registry.set(key, api);
  return api;
}

/* 頁面換新版會自動重新載入。重新載入前把所有狀態交出去（dumpAll），載入後再放回來（hydrateFrom），
   這樣就算這台裝置不能存資料，打到一半的東西也不會不見。 */
const registry = new Map();   // 目前有哪些 store
let carried = {};             // 重新載入時帶回來的狀態

/** 把所有 store 現在的狀態打包（純資料） */
export function dumpAll() {
  const out = {};
  for (const [key, store] of registry) out[key] = store.get();
  return out;
}

/** 把帶回來的狀態放回去：已經建立的 store 直接換上，還沒建立的等建立時再用 */
export function hydrateFrom(data) {
  carried = data && typeof data === "object" ? data : {};
  for (const [key, store] of registry) if (key in carried) store.load(carried[key]);
}

/** 「重設示範資料」：存在瀏覽器裡的清掉，記憶體裡的也全部回到一開始（keep 裡列的 store 名稱不動，例如外觀偏好） */
export function clearAll({ keep = [] } = {}) {
  carried = {};
  for (const [key, store] of registry) {
    if (keep.includes(store.name)) continue;
    try { localStorage.removeItem(key); } catch { /* 忽略 */ }
    store.reset();
  }
}
