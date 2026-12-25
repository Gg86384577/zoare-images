// 搬家：app 裝到手機主畫面、換手機的時候，把原本那邊（LINE 裡面、手機的瀏覽器、舊手機）存的東西帶過去。
//
//   /shop/bag            客人（登入代號放在標頭 x-shop）：看到「裝到手機」那一頁打包的，主畫面的 app 打開時自己來拿
//   /shop/bag?for=mall   店家在商城設定按「搬到別支手機」打包的：另外放一份，要他在新手機按「搬過來」才拿
//                        （跟上面那一份放在一起的話，舊手機自己的 app 一打開就先拿走、刪掉了）
//   /admin/api/bag       老闆的調度台（admin.js 先確認是老闆本人）
//   POST 放進來｜GET 拿走（回應的標頭 x-bag-at＝什麼時候放的）｜DELETE 拿到了，可以丟了
//
// 裡面是購物車、收藏、我的商城這些平常只存在客人手機裡的東西（app/js/data/bag.js 打包）。伺服器不打開、不看內容，原封不動存一下：
// 只有同一個人登入拿得到，拿走就刪掉，沒人拿也只放三天。
//
// 網址後面可以帶：
//   POST  main=1  裡面有最要緊的那一份（我的商城、交代過的事）。沒有這個的，不會去蓋掉有的：
//                 在 LINE 打包了整個商城，又在別的瀏覽器（只有一個購物車）打開同一頁，商城不能就這樣不見
//         was=    這支手機自己上次放的那一包是什麼時候放的：是自己的就可以換掉（商城剛清掉重來）
//   GET   since=  這個時間以前放的都看過了，不用再給
//   DELETE at=    只丟這一包；後來又放了新的就不動
//
// 存一次、刪一次都算網站每天的額度，訂單也要用。所以一天最多收 perDay 次、一個人 perUser 次，超過的先不搬
// （東西還在他原本那邊，一樣裝得起來、登入一樣帶得過去）；沒有東西的時候叫刪，也不會真的去刪。
import { tally } from "./app-tally.js";

export const BAG = { days: 3, max: 6e6, perDay: 200, perUser: 20 };
const J = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
const keyOf = (kind, uid) => `bag:${kind}:${uid}`;

/** 只看上面的記號，不拿內容：{ at 什麼時候放的, main 有沒有最要緊的那一份 }；沒有東西是 null */
async function peek(env, key) {
  const { value, metadata } = await env.SESSIONS.getWithMetadata(key, "stream");
  if (!value) return null;
  value.cancel().catch(() => {});
  return { at: 0, main: false, ...metadata };
}

/** kind：shop｜mall｜desk；uid：已經確認過是本人的 */
export async function handleBag(request, env, kind, uid, now = Date.now()) {
  const key = keyOf(kind, uid), how = request.method, q = new URL(request.url).searchParams, num = (k) => Number(q.get(k)) || 0;
  if (how === "GET") {
    const { value, metadata } = await env.SESSIONS.getWithMetadata(key, "stream"), at = (metadata && metadata.at) || 0;
    if (!value) return J({ ok: true });
    if (num("since") && at <= num("since")) { value.cancel().catch(() => {}); return J({ ok: true }); }
    return new Response(value, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "x-bag-at": String(at), "access-control-expose-headers": "x-bag-at" } });
  }
  if (how === "DELETE") {
    const old = await peek(env, key);
    if (old && (!q.has("at") || old.at === num("at"))) await env.SESSIONS.delete(key);
    return J({ ok: true });
  }
  if (how !== "POST") return J({ ok: false, error: "找不到這個網址" }, 404);
  const size = Number(request.headers.get("content-length") || 0), main = q.get("main") === "1";
  if (!(size > 0) || !request.body) return J({ ok: false, error: "沒有收到東西，請再試一次。" }, 400);
  if (size > BAG.max) return J({ ok: false, error: "東西太多，一次帶不過去。" }, 413);
  if (!main) { const old = await peek(env, key); if (old && old.main && old.at !== num("was")) return J({ ok: true, kept: true }); }      // 已經有一包大的在等：留著那一包
  const day = new Date(now).toISOString().slice(0, 10);
  if (!tally(`bag/${kind}/${uid}/${day}`, BAG.perUser, 86400e3, now)) return J({ ok: false, error: "今天已經打包很多次了，明天再試。" }, 429);
  if (kind !== "desk" && !tally(`bag/all/${day}`, BAG.perDay, 86400e3, now)) return J({ ok: false, error: "今天搬家的人太多，明天再試。" }, 503);
  try { await env.SESSIONS.put(key, request.body, { expirationTtl: BAG.days * 86400, metadata: { at: now, main } }); }      // 直接接過去存，不拆開看
  catch (e) { console.log("bag put", String(e).slice(0, 160)); return J({ ok: false, error: "現在放不進去，等幾分鐘再試一次。" }, 503); }
  return J({ ok: true, at: now });
}
