// 數一數：同一個人（同一個網路位址）短時間內做了幾次，太多次就先擋一下。
//
// 記在這一台伺服器自己的記憶體裡，不佔每天的儲存額度。伺服器換一台、重開就從頭算，所以擋的是手滑連點、程式卡住一直送，
// 不是滴水不漏；真的不能超過的（例如商城一天最多幾張單）另外記在資料庫裡，不靠這個。
// 不用 Cloudflare 的暫存（caches.default）來記：它在 *.workers.dev 這種網址上不會動，存進去等於沒存。

const seen = new Map(), MOST = 4000;

/** 這一次可不可以：ms 之內第 max 次以前回 true，再來就是 false（擋掉的不算次數，時間到了自己重新算） */
export function tally(key, max, ms, now = Date.now()) {
  let row = seen.get(key);
  if (!row || now >= row.end) row = { n: 0, end: now + ms };
  if (row.n >= max) return false;
  row.n++;
  seen.delete(key); seen.set(key, row);                      // 剛用過的排最後面；放不下的時候從最久沒用的丟
  if (seen.size > MOST) { for (const [k, r] of seen) if (now >= r.end) seen.delete(k); while (seen.size > MOST) seen.delete(seen.keys().next().value); }
  return true;
}
/** 從頭算（測試用） */
export const tallyReset = () => seen.clear();
