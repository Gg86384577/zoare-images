// QBI bot — 有事就把 Claude 叫醒。
// 老闆在 Claude 開一個「排程」，打開它的 API 開關，會拿到一條網址和一把鑰匙；貼進 QBI bot 一次，之後這裡一有工作就叫它起來領，不用等整點。
//
//   qb:wake  { u 網址, t 鑰匙, at 最近一次叫它, idle 它最近一次把事情做完、收工, log 這一小時叫過的時間, err, off 先不要再叫到什麼時候, told 壞掉跟老闆說過了 }
//
// 鑰匙只進不出：不寫在紀錄裡，後台也只看得到「接上了沒」。只叫得動 Anthropic 那一條網址。
// 叫它的時候只說「有工作了」，不帶客人的訊息、也不帶老闆交代的內容：它自己連回來領。
import { read, put } from "./app-near.js";

const MIN = 60e3, KEY = "qb:wake";
export const WAKE = { gap: 4 * MIN, hour: 20, ms: 12e3 };      // gap 叫了還沒來，隔多久再叫一次｜hour 一小時最多叫幾次（那一頭一個排程最多 30 次）
const URL_RE = /https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/trig_[A-Za-z0-9]{6,60}\/fire(?![\w/-])/, TOKEN_RE = /sk-ant-oat01-[\w-]{20,300}/;

/** 貼上來的那一段裡有沒有網址、鑰匙 */
export const keyIn = (text) => ({ u: URL_RE.exec(String(text || ""))?.[0] || "", t: TOKEN_RE.exec(String(text || ""))?.[0] || "" });
export const wakeOf = async (env, now) => (await read(env, [KEY], now)).get(KEY) || {};
/** 叫得動嗎：兩樣都有、也沒有被退回來 */
export const canWake = (w) => !!(w?.u && w.t && !w.err);
/** 手機看得到的：接上了沒、還缺哪一樣。沒有鑰匙本身 */
export const wakeState = (w) => ({ on: canWake(w), need: [!w?.u && "u", !w?.t && "t"].filter(Boolean), at: w?.at || 0, err: w?.err || "" });
/** 收好。兩樣可以分兩次貼；off＝不要再叫它了 */
export async function keepKey(env, text, now, { off = false } = {}) {
  if (off) return put(env, KEY, {}, 0, now);
  const got = keyIn(text), was = await wakeOf(env, now);
  if (!got.u && !got.t) return null;
  return put(env, KEY, { u: got.u || was.u || "", t: got.t || was.t || "" }, 0, now);
}
/** 它把事情做完、收工了：下一次有事可以馬上再叫，不用等 gap */
export async function rested(env, w, now) {
  if (w?.u && (w.at || 0) > (w.idle || 0)) await put(env, KEY, { ...w, idle: now }, 0, now).catch((e) => console.log("wake idle", String(e).slice(0, 120)));
}

/**
 * 叫它起來。回傳 { ok 叫到了（或剛剛叫過、正在路上）, bad 鑰匙不能用了 }
 */
export async function wake(env, now, { w = null, hit = fetch } = {}) {
  w ||= await wakeOf(env, now);
  if (!canWake(w)) return { ok: false };
  const log = (Array.isArray(w.log) ? w.log : []).filter((t) => now - t < 60 * MIN);
  if ((w.at || 0) > (w.idle || 0) && now - w.at < WAKE.gap) return { ok: true };
  if (log.length >= WAKE.hour || (w.off || 0) > now) return { ok: false };
  // 先記下叫過了再叫：同一時間兩邊都想叫，才不會叫兩次
  const next = { ...w, at: now, log: [...log, now], off: 0 };
  try { await put(env, KEY, next, 0, now); } catch (e) { console.log("wake put", String(e).slice(0, 120)); }
  let r = null;
  try {
    r = await hit(w.u, { method: "POST", redirect: "error", signal: AbortSignal.timeout(WAKE.ms), headers: { authorization: `Bearer ${w.t}`, "content-type": "application/json", "anthropic-version": "2023-06-01", "anthropic-beta": "experimental-cc-routine-2026-04-01" }, body: JSON.stringify({ text: "QBI bot 有工作在等你。" }) });
  } catch (e) { console.log("wake", String(e?.name || e).slice(0, 80)); }
  if (r?.ok) return { ok: true };
  const back = { ...next, at: w.at || 0 };
  if (r && [400, 401, 403, 404].includes(r.status)) back.err = String(r.status);
  else back.off = now + Math.min(60 * MIN, Math.max(MIN, (Number(r?.headers.get("retry-after")) || 0) * 1000));
  console.log("wake 沒叫到", r?.status || "連不上");
  await put(env, KEY, back, 0, now).catch(() => {});
  return { ok: false, bad: !!back.err };
}
