// 通知：用 Google、Apple 登入的客人沒有 LINE，本來要傳到 LINE 的話改放在這裡，他打開 app 在「我的」最上面看得到。
//
//   inbox:<誰>   最近 50 則 [{ id, at 什麼時候, t 標題, x 內容, o 哪一張訂單, go 哪一頁, p 哪個商品 }]，新的在前面
//   ibs:<誰>     看到哪裡了（時間）。另外放一筆：他正在看的時候剛好又來一則，兩邊不會互相蓋掉
//
// 擋在送 LINE 的最後一關（worker.js 的 lineApi），所以訂單、代購、許願、會員到期…每一種通知都不用各自改，也不會真的打到 LINE 去。
// LINE 的話是寫給聊天室看的，放進 app 要整理：表情符號、「回覆我什麼」、帶著登入代號的連結都拿掉，廠商名遮掉（跟商城同一套，mask.js）。
import { isUid, isLine, whoNow } from "./who-id.js";
import { scrub } from "./mask.js";

export const INBOX = { keep: 50, days: 180, text: 600, pack: 4800 };
/** 資料庫同一個名字一秒只能寫一次：被擋下來等多久再寫（測試會調小） */
export const WAIT = { ms: 1100 };
const FRESH = 120e3;                                        // 剛寫的，別的機房、甚至這裡自己最慢要一分鐘才讀得到
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ LINE 的話 → app 裡的一則通知 */

const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2300}-\u{23FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0E}\u{FE0F}\u{200D}]/gu;
const ORDER = /Z[OWD][0-9A-Z]{6,14}/;
/** 下單成功那一則：app 裡已經看著付款頁了，不用再放一次 */
const RECEIPT = /^謝謝您(?:的訂購|的登記)?🙏\s*我們已收到/;
/** 資源包（代購官網的連結、步驟）：整段都要留著，網址也要 */
const PACK = /^📦\s*您的資源包/;
/** 在 LINE 才做得到的事換成 app 裡的講法；開頭的客套拿掉 */
const SWAP = [[/^[^「」：]{0,40}你好[～~！!，,]\s*/, ""], [/^提醒你，/, ""], [/會員 將在/, "會員將在"], [/^(已收到你的款項)囉?\s*謝謝.*$/, "$1了"],
  [/會(?:在|用) ?LINE ?通知你/g, "會在這裡通知你"], [/可以傳「我的訂單」查看進度/g, "進度在「我的訂單」看得到"], [/點下面直接續約/g, "到「會員方案」續約"], [/傳「會員方案」就能直接續約/g, "到「會員方案」就能續約"]];
/** 要他回覆指令、點連結的那幾行，和單獨一句謝謝：app 裡沒有用 */
const CHAT = /https?:\/\/|(?:傳|回|回覆|請回)「|點下面|點這裡|點連結|👉|👇|^廠商[：:]|^謝謝你[！!～~。]*$|^(?:直接看商品|打開 app 看|打開 app 的「我的商城」就看得到)[：:]?$/;

/** 一行：表情拿掉、廠商名遮掉（遮完留下的空格、空括號也收掉）、「您」改成「你」；用不到的那幾行回 null */
function lineOf(s) {
  if (/👉|👇/.test(s)) return null;
  let x = scrub(s.replace(EMOJI, "")).replace(/您/g, "你").replace(/[（(][、＋・，,\s]*[)）]/g, "").replace(/([・「：（]) +/g, "$1").replace(/ {2,}/g, " ").trim();
  for (const [a, b] of SWAP) x = x.replace(a, b);
  return CHAT.test(x) ? null : x.trim();
}
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/[\ud800-\udbff]$/, "") + "…");
const newId = (at) => at.toString(36) + [...crypto.getRandomValues(new Uint8Array(3))].map((b) => b.toString(36).padStart(2, "0")).join("");

/** 要傳給他的那幾則 LINE 訊息 → 一則通知：第一句當標題，其他的當內容；不用放的回 null */
export function noteOf(messages, at = Date.now()) {
  const list = (Array.isArray(messages) ? messages : []).filter((m) => m && typeof m === "object");
  const text = list.filter((m) => m.type === "text" && typeof m.text === "string" && m.text.trim()).map((m) => m.text.trim()).join("\n\n") || String(list.map((m) => m.altText).find(Boolean) || "");
  if (!text || RECEIPT.test(text)) return null;
  const note = { id: newId(at), at }, o = ORDER.exec(text), p = /\/app\/\?p=([A-Za-z0-9_-]{1,60})/.exec(text);
  // 點下去看哪裡：那張訂單｜那個商品｜許願｜我的商城｜購物車｜會員方案
  if (o) note.o = o[0];
  if (p) note.p = p[1];
  else if (/\/app\/\?go=wish/.test(text)) note.go = "wish";
  else if (/你的商城「/.test(text)) note.go = "mall";
  else if (/購物車裡還有/.test(text)) note.go = "cart";
  else if (!o && /會員/.test(text)) note.go = "member";
  const mark = `(?:你的)?訂單(?:編號：| ?)${ORDER.source}[　 ]*`;
  if (PACK.test(text)) return { ...note, t: "資源包來了", x: cut(text.split("\n").slice(1).join("\n").trim().replace(new RegExp("^" + mark), "").trim(), INBOX.pack) };
  const rows = text.split("\n").map(lineOf).filter((s) => s !== null), at0 = rows.findIndex(Boolean);
  if (at0 < 0) return null;
  // 訂單編號不寫在字裡：點下去就是那張訂單
  const head = rows[at0].replace(new RegExp(mark), "訂單").replace(/^訂單$/, `訂單 ${note.o}`), two = /^(.{4,24}?)[，。！!](.+)$/.exec(head);
  const t = cut((two ? two[1] : head).replace(/[！!～~。，\s]+$/, ""), 40), full = two && !CHAT.test(two[2].trim()) ? two[2].trim() : !two && head.length > 40 ? head : "";
  const x = cut([full, ...rows.slice(at0 + 1).map((s) => s.replace(new RegExp("^" + mark), ""))].join("\n").replace(/\n{3,}/g, "\n\n").trim(), INBOX.text);
  return { ...note, t, ...(x ? { x } : {}) };
}

/* ------------------------------------------------------------------ 存、讀 */

const good = (n) => n && typeof n === "object" && typeof n.id === "string" && Number.isFinite(n.at) && typeof n.t === "string";
/** 讀不到（資料庫暫時壞掉）會丟錯誤：不能當成「沒有通知」，不然接著一寫就把舊的蓋掉了 */
async function load(env, uid) {
  const raw = await env.SESSIONS.get("inbox:" + uid);
  try { const v = JSON.parse(raw || "[]"); return Array.isArray(v) ? v.filter(good) : []; } catch (e) { return []; }
}
/** 合起來，新的在前面。放太久的（180 天）一則一則算：常常有新通知的人，舊的也要會不見 */
const blend = (...lists) => { const by = new Map(), old = Date.now() - INBOX.days * 86400e3; for (const n of lists.flat()) if (n.at > old && !by.has(n.id)) by.set(n.id, n); return [...by.values()].sort((a, b) => b.at - a.at).slice(0, INBOX.keep); };
/** 這台機器剛寫的：接連兩則（已付款、資源包）的時候，第二次可能還讀不到第一則，一起寫回去才不會掉 */
const RECENT = new Map();
const recent = (uid, now = Date.now()) => (RECENT.get(uid) || []).filter((x) => now - x.when < FRESH).map((x) => x.note);
function remember(uid, notes, now = Date.now()) {
  for (const [k, v] of RECENT) if (!v.some((x) => now - x.when < FRESH)) RECENT.delete(k);
  RECENT.set(uid, [...(RECENT.get(uid) || []).filter((x) => now - x.when < FRESH), ...notes.map((note) => ({ when: now, note }))]);
}

/** 放進去。成功回 true；試三次都放不進去回 false（老闆那邊會看到「沒有傳到客人」） */
export async function addNotes(env, uid, notes) {
  if (!notes.length) return true;
  remember(uid, notes);
  for (let i = 0; i < 3; i++) {
    try { await env.SESSIONS.put("inbox:" + uid, JSON.stringify(blend(recent(uid), await load(env, uid))), { expirationTtl: INBOX.days * 86400 }); return true; }
    catch (e) { console.log("inbox put", String(e).slice(0, 160)); if (i < 2) await sleep(WAIT.ms + 50); }
  }
  RECENT.set(uid, (RECENT.get(uid) || []).filter((x) => !notes.includes(x.note)));
  return false;
}
const seenAt = async (env, uid) => Number(await env.SESSIONS.get("ibs:" + uid)) || 0;
/** 他的通知：{ notes 新的在前面, unread 幾則還沒看 } */
export async function notesOf(env, uid) {
  const [list, seen] = await Promise.all([load(env, uid), seenAt(env, uid)]), notes = blend(recent(uid), list);
  return { notes, unread: notes.filter((n) => n.at > seen).length };
}
/** 看過了：at＝看到的最新那一則是什麼時候的。之後才來的還是沒看過 */
export async function markSeen(env, uid, at, now = Date.now()) {
  const t = Math.min(Number(at) || 0, now);
  if (t > (await seenAt(env, uid))) await env.SESSIONS.put("ibs:" + uid, String(t), { expirationTtl: INBOX.days * 86400 });
}
/** 兩個帳號合在一起：通知也搬過去（先放好新的才刪舊的，搬到一半斷掉再搬一次也不會變兩份） */
export async function moveNotes(env, from, to) {
  const [mine, seen, was] = [blend(recent(from), await load(env, from)), await seenAt(env, from), await seenAt(env, to)];
  if (mine.length && !(await addNotes(env, to, mine))) throw new Error("inbox move");
  if (seen > was) await env.SESSIONS.put("ibs:" + to, String(seen), { expirationTtl: INBOX.days * 86400 });
  if (mine.length || seen) await dropNotes(env, from);
  return mine.length;
}
export async function dropNotes(env, uid) { RECENT.delete(uid); await Promise.all(["inbox:", "ibs:"].map((k) => env.SESSIONS.delete(k + uid))); }
/** 測試用：這台機器記的東西清空 */
export const forgetRecent = () => RECENT.clear();

/* ------------------------------------------------------------------ 送 LINE 之前的最後一關 */

/** 帳號刪掉之後，留下來的帳上寫的是這種代號：不是誰，也傳不到誰（app-who.js） */
export const GONE = /^X[0-9a-f]{32}$/;
const done = () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
const refuse = (why) => new Response(JSON.stringify({ message: why }), { status: 400, headers: { "content-type": "application/json" } });

/**
 * 要傳 LINE 了，先看是傳給誰。回 null：照原本的傳；回 { payload }：改成傳給這些人；回 { res }：不用傳了，當作 LINE 是這樣回的。
 *   LINE 給的代號（人、群組）    照傳
 *   Google、Apple 登入的         放進他 app 裡的通知。後來跟 LINE 合在一起的，改傳到他的 LINE
 *   帳號刪掉了的                 不傳
 */
export async function holdPush(env, path, payload) {
  if (!payload || !env.SESSIONS || !/^\/v2\/bot\/message\/(?:push|multicast)$/.test(path)) return null;
  const many = Array.isArray(payload.to), all = many ? payload.to : [payload.to], odd = all.filter((u) => (isUid(u) && !isLine(u)) || GONE.test(u));
  if (!odd.length) return null;
  const line = all.filter((u) => !odd.includes(u));
  let ok = 0;
  for (const u of odd) {
    if (GONE.test(u)) continue;
    try {
      const who = await whoNow(env, u);
      if (isLine(who)) { if (!line.includes(who)) line.push(who); continue; }
      const note = noteOf(payload.messages);
      if (!note || (await addNotes(env, who, [note]))) ok++;
    } catch (e) { console.log("inbox", String(e).slice(0, 160)); }
  }
  if (line.length) return { payload: { ...payload, to: many ? line : line[0] } };
  return { res: ok ? done() : refuse("not delivered") };
}
