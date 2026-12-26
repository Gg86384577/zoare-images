// 調度台 — 後台接上真的資料：跟舊的商家後台（/admin）用同一把鑰匙、同一組網址
// 鑰匙：在 LINE 傳「後台」，點「調度台」的連結進來就會收在這台裝置裡；只有老闆的帳號拿得到。
import { ask, at, tokenBox } from "./api.js";
import { bagOf } from "./bag.js";
import { DESK_PARTS } from "../data/bag.js";

const box = tokenBox("zo_admin", { name: "zo_desk", path: "/desk/" }, { desk: true });
/** 搬家（裝到手機的時候）：交代過的事、規矩、記憶、bot 的名字一起帶過去。調度台存的東西不分人，伺服器認的是老闆的鑰匙 */
export const bag = bagOf({ id: "desk", path: "/admin/api/bag", header: "x-admin", parts: DESK_PARTS, key: () => box.value, who: () => "", uid: () => box.who });
const keyed = () => ({ "x-admin": box.value });

/** 有沒有鑰匙 */
export const ready = () => !!box.take();
export const drop = () => box.drop();
/** 他把 LINE 裡的連結貼進來 */
export const link = (text) => box.put(text);
/** 裝到手機要帶著走的那一串（core/getapp.js） */
export const key = () => box.value;
/** 打開官方帳號的對話，「後台」兩個字先幫他打好 */
export const lineUrl = `https://line.me/R/oaMessage/${encodeURIComponent("@475fizio")}/?${encodeURIComponent("後台")}`;

const found = new Map();                                   // 舊訂單沒存照片的：問過一次就記著（問不到記空的，不再問）
const pk = (k) => k.join("|");
/** 把缺的照片補進 d；有補到才回傳 true */
export async function pics(d) {
  const rows = [...(d.orders || []).flatMap((o) => o.lines || []), ...(d.pools?.list || []).flatMap((p) => p.items || []), ...(d.pools?.ready || []).flatMap((r) => r.items || [])].filter((l) => l.ik && !l.img);
  const want = [...new Map(rows.filter((l) => !found.has(pk(l.ik))).map((l) => [pk(l.ik), l.ik])).values()].slice(0, 600);
  if (want.length) {
    try { const r = await ask("/admin/api/imgs", { body: { keys: want }, headers: keyed(), ms: 30000 }); want.forEach((k, i) => found.set(pk(k), r.imgs?.[i] || "")); } catch { /* 少照片不影響 */ }
  }
  let any = false;
  for (const l of rows) { l.img = found.get(pk(l.ik)) || ""; any = any || !!l.img; }
  return any;
}

export async function load() {
  const d = await ask("/admin/api/data", { headers: keyed(), ms: 45000 });
  return { ...d, orders: d.orders || [] };
}

/** 送出後沒收到回應：可能做了、也可能沒做，要請他先看畫面有沒有變，不能叫他直接再按 */
const LOST = "沒有收到結果，不確定有沒有改到。先看畫面有沒有變，再決定要不要重按。";
async function push(path, body) {
  try { return await ask(path, { body, headers: keyed(), ms: 90000 }); }
  catch (e) { if (e.net) throw Object.assign(new Error(LOST), { known: true, lost: true }); throw e; }
}

/** expect＝按的時候畫面上是哪一版；伺服器現在的不一樣就不做（回 409） */
export async function cmd(text, expect) {
  try { return (await push("/admin/api/cmd", { text, ...(expect ? { expect } : {}) })).result; }
  catch (e) { if (e.data?.result) return e.data.result; throw e; }
}
export const dg = (body) => push("/daigou/admin/api/order", body);
export const tier = async (uid, t) => (await push("/admin/api/tier", { uid, tier: t })).result;
/** 回客人的許願（app-wish.js）。回 { sent, wish } */
export const wish = (body) => push("/admin/api/wish", body);
/** 客人附的照片：只有老闆的鑰匙拿得到 */
export const wishPic = (uid, id) => at(`/admin/api/wishpic?t=${encodeURIComponent(box.value)}&u=${encodeURIComponent(uid)}&id=${encodeURIComponent(id)}`);

export const links = () => ({ admin: at(`/admin?t=${box.value}`), daigou: at(`/daigou/admin?t=${box.value}`) });
