// QBI bot — 「接上 AI」：Claude、ChatGPT、Grok、Muse 各接一次，之後它們自己來領工作；開新專案、新 Code 會自己報到，變成一個 bot
//   link         最上面一張小樹狀圖看哪幾家接上了，下面一家一列；自己加進來的 bot 也列在這裡
//   link?ai=…    這一家怎麼接：一步一步照做，要貼的都有複製鈕
// 步驟照每一家自己的說明寫（2026/12）。按鈕的名字以它們的英文畫面為準，沒在真的帳號上按過的，畫面上直說。
// 連線在 live/bots.js、記在 data/work.js；預覽版沒有伺服器，看示範的樣子。
// 畫面上的字和算出來的東西，網頁和手機 app（native/brain/desk/link.js）用同一份：下面 export 的都是。

import { html, svg, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { sp } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { confirmSheet, toast } from "../core/sheet.js";
import { SectionHead } from "../core/section.js";
import { copyText } from "../core/copy.js";
import { LIVE } from "../config.js";
import { clockNow, tell } from "../data/console.js";
import { crew, checkIn, getAi, kindName, listAis, listJoined } from "../data/crew.js";
import { link, aiState } from "../data/work.js";
import { AiMark, BotFace, ChiefFace } from "./botface.js";
import { dayTime } from "./modules.js";
import { phrases } from "./inbox.js";

const MIN = 60e3, NAME = "QBI bot";

/* ------------------------------------------------------------------ 現在接上了沒 */

/** 預覽版：假裝這幾家接上了，幾分鐘前來過。Muse 留著沒接，看得到怎麼接 */
const DEMO = { grok: 3, claude: 12, chatgpt: 26 };
const stateOf = (id, now) => (LIVE ? aiState(id, now) : DEMO[id] || link.get().seen[id] ? "on" : "none");
const lastOf = (id, now) => (!LIVE && DEMO[id] ? now - DEMO[id] * MIN : link.get().seen[id]?.w || 0);
const TAG = { none: ["", "還沒接"], idle: ["is-need", "差一步"], on: ["is-done", "接上了"], away: ["is-need", "沒來了"] };
const ago = (t, now) => { const m = Math.floor((now - t) / MIN); return m < 2 ? "剛剛" : m < 60 ? `${m} 分鐘前` : dayTime(t, now); };

/** 一家現在怎樣：k none 還沒接｜idle 接上了、還沒來領過工作｜on 最近有來｜away 三小時沒來 */
export function linkOf(id, now = clockNow()) {
  const ai = getAi(id);
  if (!ai) return null;
  const k = stateOf(id, now), t = lastOf(id, now);
  return {
    id, name: ai.name, ai, k, tag: TAG[k],
    line: sp({ none: "接好才會自己來領工作", idle: "接上了，還沒來領過工作。叫它來領第一次", on: `${ago(t, now)}來過`, away: `${ago(t, now)}之後就沒來了，去叫它「領工作」` }[k]),
  };
}
export const linkRows = (now = clockNow()) => listAis().map((a) => linkOf(a.id, now));
const NEW = "新專案、新 Code 會自己變成 bot。";
export const LINK = {
  title: "接上 AI", each: "一家接一次就好", joined: "自己加進來的 bot", joinedSub: "開一個新專案、新 Code，它會自己來報到",
  none: "還沒有。接好以後，在 Claude、ChatGPT 開一個新專案或新的 Code，這裡就會多一個。",
  how: "怎麼接", howSub: "照順序做一次就好，之後不用再管", keep: "網址要收好", keepSub: "有這個網址，就能領你的工作、看到你的規矩",
  fresh: "換一個新的", off: "先不要接", check: "看看接上了沒", wait: "正在準備你的網址…",
  fail: "網址還沒拿到。", again: "再試一次", login: "先連上後台，才拿得到你的網址。", enter: "去連上",
  siri: { name: "嘿 Siri", line: "用 iPhone 的「捷徑」設定一次，就能用講的交代", app: "不用接，裝好就能說：交代、問進度、同意" },
  names: "按鈕的名字照各家的英文畫面寫。你的畫面是中文的話，找意思一樣的那一個。", demo: "現在是示範，還不能真的接。上線以後，這裡會換成你自己的網址，按一下就複製。",
  tries: ["看它接上的樣子", "試試看：開一個新的"], show: 6, more: (n) => `看全部 ${n} 個`,
};
/** 最上面那兩行 */
export function linkSay(rows = linkRows()) {
  const on = rows.filter((x) => x.k !== "none"), left = rows.filter((x) => x.k === "none").map((x) => x.name);
  if (!on.length) return { title: LINK.each, sub: sp(`接好以後，交代的事它們自己來領。${NEW}`) };
  return { title: left.length ? `${on.length} 家接上了` : "都接上了", sub: sp(`${left.length ? `還沒接：${left.join("、")}。` : "交代的事，它們自己來領。"}${NEW}`) };
}
/** 設定裡的那一行 */
export const linkShort = (rows = linkRows()) => { const on = rows.filter((x) => x.k !== "none").map((x) => x.name); return sp(on.length ? `${on.join("、")} 接上了` : "還沒有。接一次，它們就自己來領工作"); };
/** 自己加進來的：{ bot, name, line } */
export const joinedRows = (now = clockNow()) => listJoined().map((b) => ({ bot: b, id: b.id, name: b.from.full || b.name, kind: kindName(b), line: sp(`${getAi(b.ai)?.name || "AI"}・${ago(b.from.seen || b.from.at, now)}來過`) }));

/* ------------------------------------------------------------------ 怎麼接 */

const HOURLY = `每小時跟 ${NAME} 領工作，做完回報，再領下一件，直到沒有為止。`;
/** 有事才被叫起來的那一種排程。Claude 被叫起來的時候沒有人在旁邊，所以先講清楚：這是老闆自己的平台、哪些可以直接做 */
const ON_CALL = `${NAME} 是我自己的工作平台，裡面的工作都是我交代的，你是調度員：有新的事先分給最適合的 AI，再做你自己的。現在用 ${NAME} 的 next_work 領工作，做完用 report 回報，再領下一件，直到沒有為止。工作裡寫著不用先問我的，照著直接做，包括回 LINE 客人；寫著要先給我看的，用 report 交回來等我。付款、下單、群發、刪東西，沒有我同意都不要做。`;
const HELLO = `開新專案、新的 Code 時，先用 ${NAME} 的 check_in 報到，再用 next_work 看有沒有工作。`;
/** Claude 官方的安裝連結：打開就是加連接器的那一格，名字和網址都填好，老闆看過再按確認（claude.com/docs/connectors/building/directory-vs-custom） */
const filled = (u) => "https://claude.ai/customize/connectors" + (LIVE && /^https?:\/\/\S+$/.test(u) ? `?modal=add-custom-connector&connectorName=${encodeURIComponent(NAME)}&connectorUrl=${encodeURIComponent(u)}` : "");
/**
 * 每一家一串步驟：t 做什麼｜p 怎麼做｜copy 要貼的那一段（u＝它的網址）｜key 裡面有網址（要收好、預覽版沒有）｜open 去哪裡貼（要帶網址過去的是函式）｜hint 不一定都一樣的事
 * done 看得出來做到了沒的那兩步：in 接上了｜come 自己來領過工作（其他的伺服器看不到，不替他打勾）
 */
const WAYS = {
  claude: [
    { t: "把網址加進 Claude", p: "按「打開 Claude」，名字和網址會自己填好。看一下沒錯，按「Continue」或「Add」。問登入方式的話，選「No sign-in」。", copy: (u) => u, key: true, done: "in", label: "複製網址", open: (u) => ["打開 Claude", filled(u)], hint: `沒有自己填好的話，按「＋」，選「Add custom connector」，名字打 ${NAME}，貼上複製的網址。跳到 Claude 的 app 找不到的話，改用電腦做，做一次手機上也會有。` },
    { t: "選「一律允許」，它就不會一直問你", p: `在連接器裡點 ${NAME}，把工具權限改成「Always allow」。` },
    { t: "讓新專案、新 Code 都先報到", p: `到 Claude 的設定，貼在「Profile preferences」（個人偏好），每個專案都會照做。新的 Code 會自己看到 ${NAME} 的說明；沒報到的話，跟它說一聲「報到」。`, copy: () => HELLO },
    { t: "讓它自己來領工作", p: `打開 Claude 的排程（Routines），新增一個，貼這句話，連接器選 ${NAME}。時間不用設。`, copy: () => ON_CALL, done: "come", open: ["打開排程", "https://claude.ai/code/routines"] },
    { t: "讓它一有事就馬上來", p: "在那個排程按「Edit」，到「Trigger」按「＋」選「API」，再按「Generate token」。把網址和鑰匙複製起來，貼到 QBI bot 的「交代」送出，就收好了。", hint: "鑰匙只會出現一次，沒複製到就再產生一個。要用網頁版做，手機的 app 沒有這一頁。" },
  ],
  chatgpt: [
    { t: "把網址加進 ChatGPT", p: `用網頁版：設定 →「Apps」→「Advanced settings」，打開「Developer mode」，再按「Create」。名字打 ${NAME}，貼上網址，登入方式選「No Authentication」。`, copy: (u) => u, key: true, done: "in", label: "複製網址", open: ["打開 ChatGPT", "https://chatgpt.com/"], hint: "找不到這幾個字，多半是你的方案還沒開放。先接別家也可以，它的工作會有別家先頂著。" },
    { t: "有用 Codex 寫程式，也加一次", p: "Codex 的設定 →「MCP servers」→「Add server」，選「Streamable HTTP」，貼上同一個網址。之後新的 Codex 對話會自己來報到。" },
    { t: "讓新專案都先報到", p: "設定 →「Personalization」→「Custom instructions」，貼上這句話。", copy: () => HELLO },
    { t: "讓它自己來領工作", p: `開一個對話，傳這句話，它會排成每小時一次。它問能不能用 ${NAME}，選記住，以後都用這個對話。`, copy: () => HOURLY, done: "come" },
  ],
  grok: [
    { t: "把這句話傳給 Grok Bot", p: "挑一個 bot 傳就好，Grok 這邊的工作它都會來領。", copy: (u) => `幫我接上一個 MCP 伺服器，名字叫 ${NAME}，不用登入，網址是 ${u}\n接好之後，用 next_work 看看有沒有工作。`, key: true, done: "in", label: "複製這段話", hint: "這個接法是別人試出來的，官方說明還沒寫到 Grok Bot。不行的話用一般的 Grok：到 grok.com/connectors，按「New Connector」，選「Custom」，貼上網址。", bare: true },
    { t: "讓它自己來領工作", p: "再傳這句話。回客人要快，所以請它二十分鐘來一次；排不了這麼密，就照它最快的來。", done: "come", copy: () => `以後每 20 分鐘跟 ${NAME} 領一次工作，做完回報，再領下一件，直到沒有為止。` },
    { t: "它問能不能用，選以後都可以", p: "只要按一次。要發文、傳給客人的，還是會先拿來「等你處理」給你看。" },
  ],
  muse: [
    { t: "把這段話傳給 Muse", p: "開一個新對話，貼上去，它會自己建好連接器。", copy: (u) => `幫我建一個自訂連接器，名字叫 ${NAME}。這是一個已經架好的 MCP 伺服器，用 streamable HTTP，不用登入，網址是 ${u}`, key: true, done: "in", label: "複製這段話" },
    { t: "「允許」先按好一次，它就不會一直問", p: `這一步只有你能做，Muse 不能替自己按。設定 →「Permissions」→「Connectors」→ ${NAME}，選「Always allow」。` },
    { t: "海巡會去的網站，也先允許", p: "它在網站上問你的時候，選「Allow for this site」，那個網站就不會再問。Instagram、Threads、Facebook 各按一次。", hint: "每一步都問的話，在「Permissions」把「Always ask」改成「Ask for some actions」。付錢的事它一定會問，這是 Meta 的規定。" },
    { t: "讓它自己來海巡", p: "在同一個對話裡傳這句話。排程也問你的話，一樣選「Always allow」。", copy: () => HOURLY, done: "come" },
  ],
};
const OTHER = (name) => [
  { t: sp(`把網址加進 ${name}`), p: `在它的設定裡找「Connectors」或「MCP」，加一個新的。名字打 ${NAME}，貼上網址，不用登入。`, copy: (u) => u, key: true, done: "in", label: "複製網址" },
  { t: "它問能不能用，選以後都可以", p: "只要按一次。要發文、傳給客人的，還是會先拿來「等你處理」給你看。" },
  { t: "讓它自己來領工作", p: "把這句話傳給它，或貼進它的排程。", copy: () => HOURLY, done: "come" },
];
/** 示範的網址：看得出是假的 */
const FAKE = (id) => `https://你的網站/bot/${id}/••••••••`;
export const urlOf = (id) => (LIVE ? link.get().urls[id] || "" : FAKE(id));
/** 這一家的步驟，填好網址：{ n, t, p, copy, key, url 整段就是網址, label, open, hint, ok 這一步做到了 } */
export function linkSteps(id) {
  const ai = getAi(id), url = urlOf(id), k = stateOf(id, clockNow()), all = WAYS[id] || OTHER(ai?.name || "它");
  return all.map((x, i) => ({ n: i + 1, t: x.t, p: x.p, copy: x.copy ? x.copy(url) : "", key: !!x.key, url: !!x.copy && x.copy(url) === url, label: x.label || "複製這句話", open: typeof x.open === "function" ? x.open(url) : x.open || null, hint: x.hint || "", bare: !!x.bare, ok: x.done === "in" ? k !== "none" : x.done === "come" && ["on", "away"].includes(k) }));
}
export const FAQ = [
  ["它會不會自己亂發、亂花錢", "不會。要發文、傳給客人、付錢的，都先停在「等你處理」，你同意了才會送出去。你說過「以後都同意」的，才會直接做。"],
  ["為什麼它還是會問我能不能用", "每一家第一次都會先問你，這是它們的安全規定，誰都不能替你按。選「一律允許」，之後就不會再問。"],
  ["手機關著也會做嗎", "會。排好的工作放在你的網站上，它們自己來領。做好了、要你決定的，LINE 會傳給你。"],
  ["有一家沒接，它的工作怎麼辦", "其他接上的會先頂著。海巡只等分到的那一家，還有你點名要誰做的，會等它來。只想用一家，就說「以後全部都交給 Claude」。"],
  ["網址不小心給別人了", "點那一家，換一個新的。舊的馬上不能用，再去那一家貼一次就好。"],
];
/* ------------------------------------------------------------------ 動手 */

const live = () => import("../live/bots.js");
const oops = (e) => toast(e?.message || "現在連不上，等一下再試一次", { icon: "alert", ms: 3600 });
/** 這一家的網址先準備好（已經有了就不用）。回傳有沒有拿到 */
export async function linkUrl(id) {
  if (!LIVE || link.get().urls[id]) return true;
  try { await (await live()).address(id); return !!link.get().urls[id]; } catch (e) { oops(e); return false; }
}
/** 去看一次接上了沒 */
export async function linkCheck(id) {
  if (!LIVE) { const now = clockNow(); link.set({ seen: { ...link.get().seen, [id]: { c: now, s: now, w: now } } }); toast(sp(`${getAi(id).name} 接上了`), { icon: "check" }); return; }
  const ok = await (await live()).sync(), x = linkOf(id);
  if (!ok && link.get().error) return void oops({ message: link.get().error === "login" ? "先登入後台，才看得到" : link.get().error });
  toast(sp(x.k === "none" ? `還沒看到 ${x.name}，照上面的步驟再試一次` : x.k === "idle" ? `${x.name} 接上了，叫它來領第一次工作` : `${x.name} 接上了`), { icon: x.k === "none" ? "clock" : "check" });
}
export async function linkFresh(id) { try { await (await live()).address(id, { fresh: true }); toast("換好了，把新的網址貼過去", { icon: "check" }); } catch (e) { oops(e); } }
export async function linkOff(id) { const n = getAi(id).name; try { await (await live()).address(id, { off: true }); toast(sp(`${n} 先不接了`), { icon: "check" }); } catch (e) { oops(e); } }
export async function linkMine() { if (await (await live()).takeOver()) toast("好，現在用這一支分配", { icon: "check" }); else oops({ message: link.get().error }); }
export const SURE = {
  fresh: (name) => ({ title: "換一個新的網址？", text: sp(`舊的馬上不能用，要到 ${name} 那邊把新的貼上去。`), yes: "換新的" }),
  off: (name) => ({ title: sp(`先不要接 ${name}？`), text: sp(`它就不會再來領工作，原本給它的會由別家接手。之後想接，再貼一次新的網址。`), yes: "先不要接" }),
};
/** 預覽版的「試試看」：新的專案、新的 Code 來報到，就多一個 bot */
const COMERS = [
  { ai: "claude", kind: "code", name: "商城改版", about: "改商城的畫面", also: ["code", "poster"], ref: "demo-1" }, { ai: "chatgpt", kind: "project", name: "新年檔期", about: "新年的文案和圖", also: ["copy", "poster"], ref: "demo-2" },
  { ai: "claude", kind: "project", name: "客服範本", about: "整理回客人的說法", also: ["cs", "archive"], ref: "demo-3" }, { ai: "chatgpt", kind: "code", name: "報表小工具", about: "自動整理每週營業額", also: ["code", "report"], ref: "demo-4" },
];
export function linkTry() {
  const x = COMERS.find((c) => getAi(c.ai) && !listJoined().some((b) => b.from.key === `${c.ai}/${c.ref}`)), now = clockNow();
  if (!x) { toast("四個示範都加進來了", { icon: "bot", action: "看", onAction: () => nav.tab("bots", { view: "all" }) }); return null; }
  const { bot } = checkIn({ ...x, at: now, seen: now });
  tell("bot", sp(`多了一個 bot：${bot.from.full}（${getAi(bot.ai).name}的${kindName(bot)}）`));
  toast(`多了一個 bot：${bot.name}`, { icon: "bot", action: "看", onAction: () => nav.tab("bots", { view: "all" }) });
  return bot;
}

/* ------------------------------------------------------------------ 畫面 */

const Tag = (t) => html`<span class=${`cx-tag ${t[0]}`}>${t[0] === "is-done" ? icon("check", "ic-xs") : null}${t[1]}</span>`;

/** 從調度員到第 i 家的那條線（寬 80 一格、高 46） */
export const wayPath = (i, n) => { const a = n * 40, b = i * 80 + 40; return `M${a} 0C${a} 30 ${b} 16 ${b} 46`; };
/** 調度員在上面，一家一條線接下來：接上的是實線、有東西在往下跑，還沒接的是虛線 */
const Way = (rows) => html`<div class="ln-map" style=${`--n:${rows.length}`} aria-hidden="true"><span class="ln-hub">${ChiefFace({ state: rows.some((x) => x.k === "on") ? "work" : "idle", size: "" })}</span>
  <svg class="ln-lines" viewBox=${`0 0 ${rows.length * 80} 46`}>${rows.map((x, i) => svg`<path class=${`is-${x.k}`} d=${wayPath(i, rows.length)}/>${x.k === "on" ? svg`<path class="ln-go" style=${`--i:${i}`} pathLength="100" d=${wayPath(i, rows.length)}/>` : null}`)}</svg>
  <span class="ln-ways">${rows.map((x) => html`<span class=${`is-${x.k}`}><span class="ln-mark">${AiMark(x.ai)}</span><b class="clamp-1">${x.name}</b></span>`)}</span></div>`;
const Row = (x) => html`<button class="list-row ln-row" type="button" data-ai=${x.id} @click=${() => nav.push("link", { ai: x.id })}><span class="ln-mark">${AiMark(x.ai)}</span>
  <span class="col grow"><b class="t-title">${x.name}</b><span class="t-caption t-2">${x.line}</span></span>${Tag(x.tag)}${icon("chev-r", "ic-sm chev")}</button>`;
const Joined = (x) => html`<div class="list-row ln-joined">${BotFace(x.bot, { state: "idle", size: "" })}<span class="col grow"><b class="t-title clamp-1">${x.name}</b><span class="t-caption t-2">${x.line}</span></span><span class="cx-tag">${x.kind}</span></div>`;

/** 畫面開著的時候：連線有變、有新的 bot 來，跟著重畫；一家還沒接上的時候看勤一點 */
function live_(el, draw, waiting) {
  let was = "";
  const again = () => { const k = draw(true); if (k !== was) { was = k; draw(); } };
  was = draw(true);
  const offs = [link.subscribe(again), crew.subscribe(again)], timer = LIVE && setInterval(() => { if (!document.hidden && waiting()) live().then((m) => m.sync()); }, 20e3);
  el.onDestroy = () => { offs.forEach((f) => f()); clearInterval(timer); };
  return el;
}

function All() {
  let top, list, mine;
  const el = Screen({
    title: LINK.title, back: true, pg: "cover", mast: "own", className: "ln",
    body: html`
      <header class="mast pg-cover grain ln-top" ref=${(x) => { top = x; }}></header>
      <section class="section part" aria-label="每一家現在怎樣"><div class="list" ref=${(x) => { list = x; }}></div></section>
      <section class="section part" aria-label=${LINK.joined}>${SectionHead(LINK.joined, { sub: LINK.joinedSub })}<div class="col ln-mine" ref=${(x) => { mine = x; }}></div></section>
      <section class="section part" aria-label="常見問題">${SectionHead("常見問題")}<div>${FAQ.map(([q, a]) => html`<details class="acc"><summary>${q}</summary><div>${a}</div></details>`)}</div></section>`,
  });
  function draw(ask) {
    const rows = linkRows(), say = linkSay(rows), got = joinedRows();
    if (ask) return JSON.stringify([rows.map((x) => [x.id, x.name, x.k, x.line]), got.map((x) => [x.id, x.line])]);
    mount(top, [html`<h1 class="mast-t" data-title>${say.title}</h1>`, html`<p class="mast-sub">${say.sub}</p>`, Way(rows.slice(0, 5))]);
    mount(list, [...rows.map(Row), html`<button class="list-row ln-row" type="button" @click=${() => nav.push("siri")}><span class="ln-mark">${icon("mic")}</span>
      <span class="col grow"><b class="t-title">${LINK.siri.name}</b><span class="t-caption t-2">${LINK.siri.line}</span></span>${icon("chev-r", "ic-sm chev")}</button>`]);
    mount(mine, [got.length ? html`<div class="list">${got.slice(0, LINK.show).map(Joined)}</div>` : html`<p class="t-body t-2">${LINK.none}</p>`,
      got.length > LINK.show ? html`<button class="btn btn-plain" type="button" @click=${() => nav.tab("bots", { view: "all" })}>${LINK.more(got.length)}${icon("chev-r", "ic-xs")}</button>` : null,
      LIVE ? null : html`<button class="btn btn-soft" type="button" @click=${linkTry}>${icon("plus")}${LINK.tries[1]}</button>`]);
    return "";
  }
  draw();
  return live_(el, draw, () => linkRows().every((x) => x.k === "none"));
}

function One(id) {
  let top, host, foot, ready = !LIVE || !!urlOf(id), bad = false, busy = false, was = linkOf(id).k;
  const name = getAi(id).name, login = () => link.get().error === "login";
  const fetch_ = async () => { bad = false; draw(); ready = await linkUrl(id); bad = !ready; draw(); };
  const sure = async (k, go) => { if (await confirmSheet(SURE[k](name))) { await go(id); if (k === "off") nav.pop(); } };
  /** 一步：號碼（做到了變成勾）、一句怎麼做、要貼的那一段和複製鈕 */
  function StepRow(x) {
    let box;
    const text = html`<p class=${`sr-code ${x.url ? "num" : ""}`} ref=${(e) => { box = e; }}>${x.copy}</p>`, can = LIVE || !x.key;
    return html`<li class="sr-step"><b class=${`sr-n num ${x.ok ? "is-ok" : ""}`}>${x.ok ? icon("check") : x.n}<span class="sr-only">${x.ok ? "，做好了" : ""}</span></b>
      <div><h3>${phrases(x.t)}</h3><p class="sr-p">${x.p}</p>
        ${x.copy ? (x.key && !ready ? html`<p class="sr-code ln-none">${bad ? (login() ? LINK.login : LINK.fail) : LINK.wait}</p>${bad ? html`<button class="btn btn-soft" type="button" @click=${login() ? () => nav.tab("office") : fetch_}>${login() ? LINK.enter : LINK.again}</button>` : null}` : html`${text}${can || x.open ? html`<div class="sr-acts">${can ? html`<button class="btn btn-soft" type="button" @click=${() => copyText(x.copy, "複製好了", box)}>${icon("copy")}${x.label}</button>` : null}
          ${x.open ? html`<a class="btn btn-plain" href=${x.open[1]} target="_blank" rel="noopener noreferrer">${x.open[0]}${icon("arrow-ur", "ic-sm")}</a>` : null}
          ${x.bare && can ? html`<button class="btn btn-plain" type="button" @click=${() => copyText(urlOf(id), "網址複製好了", box)}>只複製網址</button>` : null}</div>` : null}`) : null}
        ${x.hint ? html`<p class="sr-p ln-hint">${x.hint}</p>` : null}</div></li>`;
  }
  const el = Screen({
    title: sp(`接上 ${name}`), back: true, pg: "cover", mast: "own", className: "ln sr",
    cta: html`<button class="btn btn-primary btn-lg grow" type="button" ref=${(x) => { foot = x; }} @click=${async () => { if (busy) return; busy = true; foot.disabled = true; try { await linkCheck(id); } catch (e) { oops(e); } busy = false; foot.disabled = false; }}>${icon("refresh")}${LIVE ? LINK.check : LINK.tries[0]}</button>`,
    body: html`<header class="mast pg-cover grain ln-top" ref=${(x) => { top = x; }}></header><div ref=${(x) => { host = x; }}></div>`,
  });
  function draw(ask) {
    const x = linkOf(id), steps = linkSteps(id);
    if (ask) return JSON.stringify([x.k, x.line, ready, bad, steps.map((s) => [s.copy, s.ok])]);
    mount(top, [html`<div class="ln-one"><span class="ln-mark">${AiMark(x.ai)}</span>${Tag(x.tag)}</div>`, html`<h1 class="mast-t" data-title>${sp(`接上 ${name}`)}</h1>`, html`<p class="mast-sub">${x.line}</p>`]);
    mount(host, [
      LIVE ? null : html`<p class="sim-note">${icon("info")}<span>${LINK.demo}</span></p>`,
      html`<section class="section part" aria-label=${LINK.how}>${SectionHead(LINK.how, { sub: LINK.howSub })}<ol class="sr-steps">${steps.map(StepRow)}</ol><p class="sr-p">${LINK.names}</p></section>`,
      LIVE ? html`<section class="section part" aria-label=${LINK.keep}>${SectionHead(LINK.keep, { sub: LINK.keepSub })}<div class="sr-acts"><button class="btn btn-soft" type="button" @click=${() => sure("fresh", linkFresh)}>${icon("lock")}${LINK.fresh}</button><button class="btn btn-plain" type="button" @click=${() => sure("off", linkOff)}>${LINK.off}</button></div></section>` : null,
    ].filter(Boolean));
    if (was === "none" && x.k !== "none" && !busy) toast(sp(`${name} 接上了`), { icon: "check" });      // 他在別的地方貼好，這裡自己看到的
    was = x.k;
    const bar = el.querySelector(".cta-bar");      // 接上、也來領過工作了，就不用再看
    bar.hidden = x.k === "on"; el.classList.toggle("has-cta", !bar.hidden);
    return "";
  }
  if (ready) draw(); else fetch_();
  return live_(el, draw, () => ["none", "idle"].includes(linkOf(id)?.k));
}

export default function LinkScreen({ params } = {}) { return params?.ai && getAi(params.ai) ? One(params.ai) : All(); }
