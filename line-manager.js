// 管理員：可以自己切換會員等級（測試價格用）的 LINE 帳號。老闆本人一定是；其他人看名單，名單記的是 LINE 給的代號。
//
// 老闆在 LINE 傳：
//   管理員名單              現在有誰、是什麼等級
//   加管理員 名字            名字要跟他的 LINE 名稱一樣（傳過訊息給官方帳號的才找得到）
//   移除管理員 名字或號碼     號碼是名單上的。他切換來的會員（沒有期限的）也一起停掉
import { isLine } from "./who-id.js";

const KEY = "admins", TIER = { vip: "VIP", member: "一般會員", none: "非會員" };
/** 名單。讀不到會丟錯誤：不能當成空的，不然接著一寫就把別人都刪掉了 */
async function listed(env) {
  const raw = await env.SESSIONS.get(KEY);
  try { const a = JSON.parse(raw || "[]"); return Array.isArray(a) ? a.filter(isLine) : []; } catch { return []; }
}
export const isManager = async (env, uid) => isLine(uid) && (uid === (await env.SESSIONS.get("owner")) || (await listed(env)).includes(uid));

/** 老闆的指令。不是這幾句回 null。find(名字) → { uid, name }｜{ error }；nameOf(uid) → LINE 名稱 */
export async function managerCommand(env, text, { find, nameOf }) {
  const t = String(text || "").trim(), m = /^#?(?:(管理員(?:名單)?)|(加|新增)\s*管理員\s*(\S.*)|(?:移除|刪除|取消)\s*管理員\s*(\S.*))$/.exec(t);
  if (!m) return null;
  const list = await listed(env);
  if (m[1]) {
    if (!list.length) return "🔧 管理員現在只有你一個👌\n\n要多加一個：「加管理員 名字」";
    const rows = await Promise.all(list.map(async (u, i) => `${i + 1}. ${await nameOf(u)}（現在是 ${TIER[(await env.SESSIONS.get("tier:" + u)) || "none"] || "非會員"}）`));
    return `🔧 管理員：可以自己切換會員等級的帳號\n\n・你\n${rows.join("\n")}\n\n有不認識的，傳「移除管理員 1」（號碼看上面）`;
  }
  if (m[2]) {
    const who = await find(m[3]);
    if (who.error) return who.error;
    if (list.includes(who.uid) || who.uid === (await env.SESSIONS.get("owner"))) return `「${who.name}」本來就是管理員👌`;
    await env.SESSIONS.put(KEY, JSON.stringify([...list, who.uid]));
    return `好👌「${who.name}」可以自己切換會員等級了，請他傳「切換 VIP」\n要拿掉的話傳「移除管理員 ${who.name}」`;
  }
  const n = /^\d{1,3}$/.test(m[4].trim()) ? list[Number(m[4]) - 1] : null, who = n ? { uid: n, name: await nameOf(n) } : /^\d{1,3}$/.test(m[4].trim()) ? { error: `名單上沒有第 ${m[4].trim()} 個，先傳「管理員名單」看一下` } : await find(m[4]);
  if (who.error) return who.error;
  if (!list.includes(who.uid)) return `「${who.name}」不在管理員名單上`;
  await env.SESSIONS.put(KEY, JSON.stringify(list.filter((u) => u !== who.uid)));
  // 沒有期限的等級只有切換才會有（買的、你設的都有到期日）
  const [tier, until] = await Promise.all([env.SESSIONS.get("tier:" + who.uid), env.SESSIONS.get("tx:" + who.uid)]), free = tier && tier !== "none" && !until;
  if (free) await env.SESSIONS.delete("tier:" + who.uid);
  return `好👌「${who.name}」不是管理員了${free ? `，他切換來的 ${TIER[tier] || "會員"} 也停掉了` : ""}`;
}
