// 三種登入（LINE、Apple、Google）和帳號：叫什麼、排什麼順序、什麼時候可以按、要跟客人說的話。
// 全部是「給資料，回字和狀態」：不碰畫面、不連伺服器，網頁版和手機原生 app 用同一份。
// 網頁版的畫面在 shop/login.js、shop/who.js、shop/me.js；跟伺服器講話在 live/who.js、live/shop.js；伺服器那一半是 app-who.js。
import { createStore } from "../core/store.js";
import { mdTw } from "../core/format.js";

/** 順序就是按鈕的順序 */
export const WAYS = [["line", "LINE"], ["apple", "Apple"], ["google", "Google"]];
export const wayName = (way) => WAYS.find((w) => w[0] === way)?.[1] || "";
export const wayLabel = (way) => `使用 ${wayName(way)} 登入`;
/** 這個帳號有哪幾種登入，第一個是主要的（伺服器跟會員資料一起給）；示範版沒有寫的，當作是 LINE */
export const waysOf = (user) => (user?.ways?.length ? user.ways : ["line"]);
/** 他收得到我們傳的 LINE 嗎：收不到的（只用 Google、Apple），通知放在 app 裡（data/notes.js） */
export const byLine = (user) => waysOf(user)[0] === "line";
/** ["google", "line"] → 「LINE、Google」 */
export const waysText = (ways, join = "、") => WAYS.filter((w) => (ways || []).includes(w[0])).map((w) => w[1]).join(join);

/** 要放哪幾顆：have＝伺服器說現在可以用的。inside＝在 LINE、FB、IG 裡面打開的：Google 不讓人在別的 app 裡面登入，按了只會看到錯誤，所以不放 */
export const waysShown = (have, inside = false) => WAYS.map((w) => w[0]).filter((w) => (w === "line" || (have || []).includes(w)) && !(inside && w === "google"));

const store = createStore("way", { last: "" }, { version: 1, clean: (s) => ({ last: wayName(s.last) ? s.last : "" }) });
/** 這支手機上次是用哪一種登入的：下次照著按，才不會多出一個空的帳號 */
export const lastWay = () => store.get().last;
export const keepWay = (w) => { if (wayName(w) && w !== lastWay()) store.set({ last: w }); };
/** 帳號刪掉了：封面不要再說「上次是用…」 */
export const clearWay = () => store.set({ last: "" });

/* ------------------------------------------------------------------ 登入封面 */

/**
 * 登入封面上的字。
 *   have 可以用哪幾種｜inside 在別的 app 裡面打開的，where 那個 app 叫什麼、web 要換到哪個瀏覽器｜last 上次用哪一種
 *   why 為什麼又要登入（登入過期、剛剛取消…）｜say 登入完要去哪（startSay）｜offline 連不上的那一句｜live 正式版｜home 從主畫面打開的
 * → { title, note, ways: [{ way, name, label, busy 按下去之後 }], hint 在別的 app 裡面不能用 Google, retry 連不上的按鈕, paste 貼登入碼的按鈕, demo 示範版的說明 }
 */
export function loginView({ have = ["line"], inside = false, where = "", web = "瀏覽器", last = "", why = "", say = "", offline = "", live = true, home = false } = {}) {
  if (offline) return { title: "連不上 ZOARÉ", note: offline, ways: [], hint: "", retry: "再試一次", paste: "", demo: "" };
  const shown = waysShown(have, inside), before = shown.length > 1 && shown.includes(last) ? `上次是用 ${wayName(last)} 登入的` : "";      // 照上次的按，才不會多出一個空的帳號
  return {
    title: why || say || before || "登入就看得到全部商品和價格",
    note: why || say ? before : shown.length < 2 ? "用你平常的 LINE 就可以，不用另外註冊" : "",
    ways: shown.map((w) => ({ way: w, name: wayName(w), label: wayLabel(w), busy: `正在打開 ${wayName(w)}…` })),
    hint: inside && (have || []).includes("google") ? `${where || "這個 app"} 裡面不能用 Google 登入，要用的話改用 ${web} 打開。` : "",
    retry: "", paste: live && home ? "在別的地方登入好了？貼上登入碼" : "", demo: live ? "" : "這是示範版：按哪一個都會進到示範資料。",
  };
}
/** 貼上登入碼（主畫面的 app 用）。hint(text)＝貼錯的時候說什麼 */
export const PASTE = { title: "貼上登入碼", label: "長按輸入框，選「貼上」", note: "登入好之後，會有一顆「複製登入碼」。", yes: "進去",
  bad: (text) => (String(text || "").trim() ? "這不是登入碼。回到「登入好了」那一頁，再按一次「複製登入碼」" : "先把登入碼貼上來") };

/**
 * 登入回來帶著的原因 → 看得懂的一句。e：cancel 自己按了取消｜expired 太久了｜busy 對方連不上、太多人｜off 還沒開放｜lost 登入跑到別的瀏覽器了｜其他都是沒通過
 * join＝本來是要接在現在這個帳號上（人已經在 app 裡面了）
 */
export function whySay(e, way = "", join = false) {
  const name = wayName(way), known = {
    cancel: join ? "" : "剛剛取消了，再選一個帳號登入",
    expired: `登入的時間太久了，${join ? "再按一次「加上」" : "再登入一次"}`,
    busy: `現在連不上${name ? ` ${name}` : ""}，等幾分鐘再試`,
    off: `${name ? `${name} ` : "這種"}登入還沒開放${join ? "" : "，請選別種"}`,
    lost: join ? "登入跑到別的瀏覽器了，在同一個瀏覽器再試一次" : "這次登入是在別的地方開始的，在這裡再登入一次",
  };
  const why = Object.prototype.hasOwnProperty.call(known, e) ? known[e] : `${name ? `${name} ` : ""}登入沒有成功，${join ? "再試一次" : "再試一次，或換一種登入"}`;
  return join ? [`沒有加上${name ? ` ${name}` : "另一種登入"}`, why].filter(Boolean).join("：") : why;
}

/* ------------------------------------------------------------------ 兩個帳號合在一起 */

/** 第一次用 Google、Apple 登入，問一次 */
export const ASK_OLD = { title: "以前用 LINE 買過嗎？", text: "買過的話，用 LINE 登入一次，之前的訂單、會員都會接過來。以後用哪一種登入都一樣。", yes: "用 LINE 登入", no: "沒有，直接逛" };

/** 正在做、可以再按一次的那幾句 */
export const GOING = { join: (way) => `正在接上 ${wayName(way)}…`, look: "正在看有沒有還沒完成的訂單…", again: "再試一次" };

const called = (x) => `${wayName(x.way)}${x.name ? `「${x.name}」` : " 帳號"}`;
/** 兩邊都有東西的時候，合之前先給他看清楚。look＝伺服器先看過的 { keep: 留下來的, join: 搬過去的 }，都是 { way, name } */
export const mergeSay = ({ keep, join }) => ({
  title: "合成同一個帳號？", keep: called(keep), join: called(join), from: "搬過去的", to: "留下來的",
  text: `${called(join)}的訂單、會員、許願，都會搬到 ${called(keep)}。`,
  note: "會員等級一樣，天數會加起來；不一樣，留高的那一個。合了就不能分開。", yes: "合在一起", busy: "正在搬…", no: "先不要",
});
/** 不能合的時候（訂單的會員費還沒付、兩邊都有商城…），下面接伺服器說的原因 */
export const CANT_MERGE = { title: "現在還不能合", yes: "知道了" };
/** 合好了。r＝伺服器回的 { ways, same 本來就是同一個, late 東西還在搬 } */
export const mergedSay = ({ ways = [], same = false, late = false } = {}) => (same ? "這兩個本來就是同一個帳號" : late ? "接好了，訂單還在搬，等一下就看得到" : `接好了，用 ${waysText(ways, " 或 ")} 登入都一樣`);
/** 這個瀏覽器本來是別人登入的，點了一條帶著登入的連結（LINE 傳給他的）就換人了：說清楚現在是誰，才不會把資料填到別人的帳號 */
export const switchedSay = (name) => `現在是「${name || "另一個人"}」的帳號`;
/** 從主畫面的 app（iPhone）去 LINE 登入，會停在別的瀏覽器，接不回來：換個方向就可以 */
export const lineFirst = (main) => ({ title: "先用 LINE 登入", text: `在這裡接不上 LINE。先登出，用 LINE 登入，再回到這裡加上 ${wayName(main)}，兩個帳號就會合在一起。`, yes: "登出", no: "先不要" });

/**
 * 「登入方式」：每一種一列。mine＝這個帳號有的（第一個是主要的），have、inside 同上
 * → { title, note, rows: [{ way, name, note, act: "add" 加上｜"drop" 拿掉｜"" 不能動, go 按鈕上的字 }] }
 */
export function waysView({ mine = ["line"], have = ["line"], inside = false } = {}) {
  const shown = waysShown(have, inside);
  const rows = WAYS.map((w) => w[0]).filter((w) => mine.includes(w) || shown.includes(w)).map((w) => {
    const main = mine[0] === w, on = mine.includes(w);
    return { way: w, name: wayName(w), note: main ? "主要的登入方式" : on ? "也可以用它登入" : "", act: main ? "" : on ? "drop" : "add", go: main ? "" : on ? "拿掉" : "加上" };
  });
  return { title: "登入方式", rows, note: mine[0] === "line" ? "加上之後，用哪一種登入都是同一個帳號。" : "加上 LINE，訂單和到貨的消息會傳到你的 LINE。" };
}
export const dropSay = (way) => ({ title: `拿掉 ${wayName(way)}？`, text: `之後用 ${wayName(way)} 登入，會是另一個新的帳號，看不到這裡的訂單。別支手機會登出，要再登入一次。`, yes: "拿掉", no: "先不要", done: `${wayName(way)} 拿掉了` });

/* ------------------------------------------------------------------ 我的 → 設定 */

/** 「我的」最下面那幾列。have＝現在可以用哪幾種登入（只有 LINE 就不用放「登入方式」）；install＝要不要放「裝到手機」（手機原生 app、已經從主畫面打開的不用）；notes＝有幾則通知、fresh＝幾則還沒看 */
export const settingsRows = ({ live = true, ways = ["line"], have = ["line"], name = "", notes = 0, fresh = 0, install = false, bye = null, push = "" } = {}) => [
  install && { id: "install", title: "裝到手機", text: "主畫面多一個圖示，點一下就打開" },
  push && { id: "push", title: "手機通知", text: push },
  notes > 0 && { id: "notes", title: "通知", text: fresh ? `${fresh} 則還沒看` : "看過的也在這裡" },
  (have.length > 1 || ways.length > 1) && { id: "ways", title: "登入方式", text: waysText(ways) || "LINE" },
  { id: "line", title: "客服 LINE", text: "有問題直接問我們" },
  { id: "privacy", title: "隱私權政策", text: "" },
  live && { id: "leave", title: "登出", text: name },
  { id: "gone", title: "刪除帳號", text: !bye ? "" : bye.due ? `登記了，${mdTw(bye.due)} 會刪除` : "登記了，訂單寄出後刪除" },
].filter(Boolean);

/** 隱私權政策整頁的網址（伺服器的 app-legal.js）。示範版沒有接上伺服器，沒有這一頁 */
export const LAW = { path: "/app/privacy", more: "看完整的隱私權政策", agree: "登入就是同意", name: "隱私權政策" };
/** 隱私權政策（一頁的重點，整份在 LAW.path）：{ title, need, lead: [一段一段], rows: [[左, 右]] } */
export const privacySay = (live) => ({
  title: "隱私權政策",
  need: live ? "" : "這是示範版：購物車、訂單、會員資料只存在這台裝置上，不會傳出去。正式版照下面這樣做。",
  lead: [],
  rows: [["收集什麼", "名字、收件人、手機、取貨門市、訂單、許願。"], ["拿來做什麼", "出貨、對帳、回你的訊息。不賣給別人，不放廣告。"], ["放多久", "批發、女裝的訂單 180 天，代購 400 天，之後自動刪除。"], ["怎麼刪除", "「我的」最下面，按「刪除帳號」。還有訂單沒寄的，寄出兩個星期後自動刪除。"]],
});

export const leaveSay = (ways) => ({ title: "登出？", text: `訂單都還在，下次用 ${waysText(ways, " 或 ") || "LINE"} 登入就看得到。購物車和「我的商城」留在這支手機上。`, yes: "登出", no: "先不要" });

/**
 * 刪除帳號之前要說清楚的。look＝伺服器先看過的 { open: [付過錢、還沒完成的訂單], cut: [還沒付錢、會一起取消的], member 有會員, mall 有開商城, asked 登記過了, due 哪一天會刪 }
 * gone 會不見的、keep 會留下的、open 要等的訂單（點了去看那一張）。按 yes 之後按鈕換成 sure，再按一次才真的做；沒有 yes＝沒有東西要按
 * later＝要等訂單寄出，先登記；undo＝登記過了，可以反悔
 */
export function goneSay({ open = [], cut = [], member = false, mall = false, asked = 0, due = 0 } = {}, live = true) {
  if (!live) return { title: "刪除帳號？", text: "正式版會永久刪除你的帳號和資料，不能復原。現在是示範，只會清掉這台裝置上的：", gone: ["購物車、訂單、收藏、許願", "會員資料"], keep: "", yes: "刪除帳號", sure: "再按一次，確定刪除", busy: "正在刪…", no: "先不要", done: "已刪除這台裝置上的資料（示範）" };
  const n = open.length, done = "帳號和資料都刪掉了", now = { sure: "再按一次，確定刪除", busy: "正在刪…", no: "先不要", done };
  const lose = { keep: "買過的紀錄只留金額和品項對帳用，看不出是誰。", gone: ["名字、收件資料、購物車、收藏、許願", member && "會員資格，還有沒用完的券", mall && "你的商城，連結會打不開", cut.length && `還沒付款的訂單 ${cut.join("、")}，會直接取消`].filter(Boolean) };
  if (asked && n) return { title: "已經登記刪除", text: `還有 ${n} 張訂單沒完成。全部寄出兩個星期後，帳號會自動刪除，不用再按。`, open, undo: "不刪了", no: "知道了" };
  if (asked) return { title: "已經登記刪除", text: `訂單都寄出了，${due ? `${mdTw(due)} ` : "兩個星期後"}會自動刪除。這些都會不見：`, ...lose, ...now, yes: "現在就刪除", undo: "不刪了" };
  if (n) return { title: "刪除帳號？", text: `還有 ${n} 張訂單沒完成，先幫你登記。全部寄出兩個星期後（讓你來得及取貨）會自動刪除，不用再按一次。`, open, ...lose, yes: "登記刪除", sure: "再按一次，確定登記", busy: "正在登記…", no: "先不要", later: true };
  return { title: "刪除帳號？", text: "刪掉就救不回來了，這些都會不見：", ...lose, ...now, yes: "刪除帳號" };
}

/** 登記了要刪除，後來反悔了 */
export const STAY = "好，帳號留著";

/** 示範版才有的兩件事 */
export const DEMO = {
  cover: "看還沒登入的封面",
  reset: { row: "重設示範資料", title: "重設示範資料？", text: "購物車、訂單、我的商城都會回到一開始的樣子；你選的顏色會留著。", yes: "重設", no: "先不要", done: "已重設，全部回到一開始的樣子" },
  add: (way) => `示範：正式版會去 ${wayName(way)} 登入，再接到這個帳號`,
  drop: (way) => `示範：正式版會把 ${wayName(way)} 拿掉`,
  old: "示範：正式版會去 LINE 登入，再把兩個帳號接在一起",
};
