// QBI bot 伺服器這邊存東西的小工具。
// 資料庫寫完，別的地方要過幾秒到一分鐘才看得到：剛寫的在這一台也記著（near），讀到的比較舊就用記著的。
import { getMany } from "./kv-read.js";

const near = new Map(), NEAR = 90e3;
/** 從頭算（測試用） */
export const nearReset = () => near.clear();
export async function put(env, key, value, days, now) {
  const v = { ...value, z: now };
  await env.SESSIONS.put(key, JSON.stringify(v), days ? { expirationTtl: days * 86400 } : undefined);
  near.delete(key); near.set(key, { v, at: now });
  while (near.size > 500) near.delete(near.keys().next().value);
  return v;
}
/** 讀好幾筆：鑰匙 → 內容（沒有、壞掉的是 null）。這一台剛寫過、讀到的還是舊的，就用剛寫的 */
export async function read(env, keys, now) {
  const got = await getMany(env, keys), out = new Map();
  for (const k of keys) {
    let v = null;
    try { v = JSON.parse(got.get(k) || "null"); } catch { console.log("bots 讀到壞掉的資料", k.slice(0, 24)); }
    const n = near.get(k);
    out.set(k, n && now - n.at < NEAR && !(v?.z > n.v.z) ? n.v : v && typeof v === "object" ? v : null);
  }
  return out;
}
