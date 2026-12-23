// 一次讀很多筆資料（KV）
// Cloudflare 規定一次請求最多只能讀寫資料庫 1,000 次。訂單、客人、購物車如果一筆一筆讀，
// 累積多了就會超過，整個後台打不開（2026-12-23 後台一直停在「載入中…」的原因）。
// 改成一批最多 100 筆，整批只算 1 次。

// 回傳 Map：鑰匙 → 內容（沒有就是 null）
export async function getMany(env, keys) {
  const all = [...new Set(keys)], out = new Map(), parts = [];
  for (let i = 0; i < all.length; i += 100) parts.push(all.slice(i, i + 100));
  await Promise.all(parts.map(async (part) => {
    let got = null;
    if (part.length > 1) { try { got = await env.SESSIONS.get(part); } catch (e) { got = null; } }
    // 整批讀不到（或環境不支援整批讀）就退回一筆一筆讀
    const vals = got instanceof Map ? part.map((k) => got.get(k)) : await Promise.all(part.map((k) => env.SESSIONS.get(k)));
    part.forEach((k, i) => out.set(k, vals[i] == null ? null : vals[i]));
  }));
  return out;
}

// 讀很多筆 JSON，照給的順序回傳；沒有的和壞掉的跳過，不讓一筆壞資料拖垮全部
export async function readMany(env, keys) {
  const got = await getMany(env, keys), out = [];
  for (const k of keys) {
    const v = got.get(k); if (!v) continue;
    try { const o = JSON.parse(v); if (o && typeof o === "object") out.push(o); } catch (e) { console.log("讀到壞掉的資料，先跳過", k.slice(0, 24)); }
  }
  return out;
}
