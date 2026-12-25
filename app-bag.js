// 搬家：app 裝到手機主畫面的時候，把原本那邊（LINE 裡面、手機的瀏覽器）存的東西帶過去。
//
//   /shop/bag        客人（登入代號放在標頭 x-shop）
//   /admin/api/bag   老闆的調度台（admin.js 先確認是老闆本人）
//   POST 放進來｜GET 拿走｜DELETE 拿到了，可以丟了
//
// 裡面是購物車、收藏、我的商城這些平常只存在客人手機裡的東西（app/js/data/bag.js 打包）。伺服器不打開、不看內容，原封不動存一下：
// 只有同一個人登入拿得到，拿走就刪掉，沒人拿也只放三天。
//
// 存一次算一次網站每天的儲存額度，訂單也要用。所以客人的一天最多收 perDay 次，超過的先不搬（東西還在他原本那邊，一樣裝得起來、登入一樣帶得過去）。

export const BAG = { days: 3, max: 6e6, perDay: 200 };
const J = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
const keyOf = (kind, uid) => `bag:${kind}:${uid}`;

/** 今天還收不收。次數記在那個機房自己的暫存裡，不佔額度；記不起來的地方就不擋 */
async function roomToday(now = Date.now()) {
  try {
    const key = new Request(`https://limit.invalid/bag/${new Date(now).toISOString().slice(0, 10)}`), box = caches.default, hit = await box.match(key), n = hit ? Number(await hit.text()) || 0 : 0;
    if (n >= BAG.perDay) return false;
    await box.put(key, new Response(String(n + 1), { headers: { "cache-control": "max-age=86400" } }));
    return true;
  } catch (e) { return true; }
}

/** kind：shop｜desk；uid：已經確認過是本人的；limit(誰)：短時間放太多次就回 false */
export async function handleBag(request, env, kind, uid, limit) {
  const key = keyOf(kind, uid), how = request.method;
  if (how === "GET") {
    const text = await env.SESSIONS.get(key, "stream");
    return text ? new Response(text, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } }) : J({ ok: true });
  }
  if (how === "DELETE") { await env.SESSIONS.delete(key); return J({ ok: true }); }
  if (how !== "POST") return J({ ok: false, error: "找不到這個網址" }, 404);
  const size = Number(request.headers.get("content-length") || 0);
  if (!(size > 0) || !request.body) return J({ ok: false, error: "沒有收到東西，請再試一次。" }, 400);
  if (size > BAG.max) return J({ ok: false, error: "東西太多，一次帶不過去。" }, 413);
  if (limit && !(await limit(`bag-${kind}-${uid}`))) return J({ ok: false, error: "剛剛已經打包好幾次了，等十分鐘再試。" }, 429);
  if (kind === "shop" && !(await roomToday())) return J({ ok: false, error: "今天搬家的人太多，明天再試。" }, 503);
  try { await env.SESSIONS.put(key, request.body, { expirationTtl: BAG.days * 86400 }); }      // 直接接過去存，不拆開看
  catch (e) { console.log("bag put", String(e).slice(0, 160)); return J({ ok: false, error: "現在放不進去，等幾分鐘再試一次。" }, 503); }
  return J({ ok: true });
}
