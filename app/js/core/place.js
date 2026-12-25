// ZOARÉ app — 現在是在哪裡打開的：哪一種手機、哪一個瀏覽器、是不是別的 app 裡面的瀏覽器（LINE、IG…）、是不是已經從主畫面打開。
// 「裝到手機」（core/getapp.js）照這個決定教哪幾步；登入、搬家（js/live）也看這個。
// placeOf、guideOf 只看字串、不碰畫面，測試直接拿各種手機的字串來對。

/** 別的 app 裡面的瀏覽器：在裡面沒辦法加到主畫面，要先用手機自己的瀏覽器打開 */
const INSIDE = [["line", /\bLine\/\d/], ["threads", /\bBarcelona\b/], ["ig", /\bInstagram\b/], ["fb", /\bFB(?:AN|AV|IOS|_IAB|4A)\b/], ["wechat", /\bMicroMessenger\b/]];
const ON_IOS = [["chrome", /\bCriOS\//], ["edge", /\bEdgiOS\//], ["firefox", /\bFxiOS\//], ["other", /\b(?:GSA|OPT|OPiOS|DuckDuckGo|Ddg|YaBrowser)\//], ["safari", /\bVersion\/[\d.]+.*\bSafari\//]];
const ELSE = [["samsung", /\bSamsungBrowser\//], ["edge", /\bEdgA?\//], ["opera", /\bOPR\//], ["firefox", /\bFirefox\//], ["chrome", /\bChrome\//], ["safari", /\bVersion\/[\d.]+.*\bSafari\//]];
/** 這些 app、瀏覽器叫什麼（畫面上講給人聽的） */
export const APP_NAME = { line: "LINE", liff: "LINE", threads: "Threads", ig: "Instagram", fb: "Facebook", wechat: "微信", web: "這個 app", chrome: "Chrome", edge: "Edge", firefox: "Firefox", other: "這個瀏覽器" };

/** 版本：17.2 → 1702。iPhone 的 Safari 從 iOS 26 起，字串裡的系統版本停在 18，要看 Version/ 後面那個 */
const verOf = (m) => (m ? Number(m[1]) * 100 + Math.min(99, Number(m[2] || 0)) : 0);

/**
 * placeOf({ ua, touch, home, framed, packed })
 *   touch＝螢幕能同時按幾點（iPad 的字串寫的是 Mac，靠這個分）；home＝從主畫面的圖示打開的；framed＝在別的網頁的框裡（預覽）；packed＝App Store 那種安裝版
 * 回傳 { os: "ios"｜"android"｜"pc", app, inside（在別的 app 裡面）, home, framed, packed, ver（只有 iOS 有，看不出來是 0）, carries（加到主畫面時登入會不會跟著帶過去："yes"｜"no"｜"maybe"） }
 */
export function placeOf({ ua = "", touch = 0, home = false, framed = false, packed = false } = {}) {
  const pad = /\bMacintosh\b/.test(ua) && touch > 1, ios = /\b(?:iPhone|iPad|iPod)\b/.test(ua) || pad, os = ios ? "ios" : /\bAndroid\b/.test(ua) ? "android" : "pc";
  let app = home || packed ? "" : INSIDE.find(([, re]) => re.test(ua))?.[0] || "";
  if (app === "line" && /\bLIFF\b/.test(ua)) app = "liff";
  if (!app && !home && !packed && (ios ? !/\bSafari\//.test(ua) : /;\s*wv\)/.test(ua))) app = "web";
  const inside = !!app, ver = ios ? Math.max(verOf(/\bOS (\d+)[_.](\d+)/.exec(ua)), verOf(/\bVersion\/(\d+)(?:\.(\d+))?/.exec(ua))) : 0;
  return { os, app: app || (ios ? ON_IOS : ELSE).find(([, re]) => re.test(ua))?.[0] || "other", inside, pad: pad || /\biPad\b/.test(ua), home: !!(home || packed), framed, packed, ver,
    // iPhone 的 Safari 從 17.2 起，加到主畫面時會把這個網站的 cookie 一起帶過去（其他存的東西不會）。在 LINE 裡面的會先換到 Safari，一樣算。
    // 別的瀏覽器加的、看不出版本的，不一定；安卓的瀏覽器和主畫面的 app 本來就共用
    carries: !ios ? "yes" : !ver ? "maybe" : ver < 1702 ? "no" : inside || ON_IOS[4][1].test(ua) || home ? "yes" : "maybe" };
}

let here = null;
/** 現在這一台（只看一次；測試可以用 placeOf 自己組） */
export function place() {
  if (here) return here;
  const n = globalThis.navigator || {}, w = globalThis.window;
  const shown = () => { try { return !!w?.matchMedia?.("(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)").matches; } catch { return false; } };
  const framed = (() => { try { return !!w && w.self !== w.top; } catch { return true; } })();
  here = placeOf({ ua: n.userAgent, touch: n.maxTouchPoints, home: n.standalone === true || (!framed && shown()), framed, packed: !!w?.Capacitor?.isNativePlatform?.() });
  return here;
}

/* ------------------------------------------------------------------ 要教哪幾步 */

/** 在自己的瀏覽器裡叫什麼：LINE、IG 裡面沒辦法裝，要先換到這個 */
export const webOf = (p) => (p.os === "ios" ? "Safari" : "Chrome");

// 一步：{ t: 要做什麼, n: 補一句（可以沒有）, art: 手機上長什麼樣子 }
// art 是 [哪一種, 上面的字]，core/getapp.js 照著畫：
//   dots 網址列旁邊的⋯｜share 畫面最下面那排的分享｜top 網址列右邊的分享｜corner 右上角的⋯｜kebab 選單⋮｜row 選單裡的一列｜add 右上角的「加入」｜ok 對話框的「安裝」｜paste 在網址列貼上
const ADD = { t: "往下滑，點「加入主畫面」", n: "沒看到就先點「更多」；還是沒有，滑到最底下點「編輯動作」加進來。", art: ["row", "加入主畫面"] };
const OK = (ver) => ({ t: "右上角按「加入」", ...(ver >= 2600 ? { n: "「打開為網頁 App」本來就是開的，不用動。" } : {}), art: ["add", "加入主畫面"] });

function iosSteps({ app, ver, pad }) {
  if (app === "safari" && ver >= 2600 && !pad) return [{ t: "點網址旁邊的「⋯」，再點「分享」", n: "畫面上直接有分享的圖示，就點它。", art: ["dots", "分享"] }, ADD, OK(ver)];
  if (app === "safari" && !pad) return [{ t: "點最下面的分享", n: "沒看到的話，畫面往下拉一點就會出現。", art: ["share"] }, ADD, OK(ver)];
  if (app === "safari" || app === "chrome") return [{ t: "點網址右邊的分享", art: ["top"] }, ADD, OK(ver)];
  return [{ t: "打開瀏覽器的選單，點「分享」", n: "找不到的話，改用 Safari 打開這一頁。", art: ["dots", "分享"] }, ADD, OK(ver)];
}
const droidSteps = ({ app }) => [
  { t: "打開瀏覽器的選單", n: app === "samsung" ? "三星瀏覽器在右下角，三條線的那個圖示。" : "右上角三個點的那個圖示。", art: ["kebab"] },
  { t: "點「加到主畫面」", n: "有的手機寫「安裝應用程式」。", art: ["row", "加到主畫面"] },
  { t: "按「安裝」", art: ["ok", "安裝"] },
];

const IOS_NEXT = ["點分享", "點「加入主畫面」", "按「加入」"];
/**
 * guideOf(place, { canAsk })：這一台手機要怎麼裝。canAsk＝瀏覽器給了「直接安裝」（安卓的 Chrome；電腦的另外一顆按鈕，見 core/getapp.js）
 * 回傳 { how, steps, next }
 *   how："open" 先換到手機的瀏覽器（LINE 有辦法幫他開）｜"leave" 要他自己用瀏覽器打開（IG、FB…）｜"ask" 按一下就裝｜"steps" 照著做｜"done" 已經裝好了｜"pc" 請他用手機
 *   next：換到手機的瀏覽器之後還有哪幾步（先讓他知道，到了那邊會再教一次）
 */
export function guideOf(p, { canAsk = false } = {}) {
  if (p.home) return { how: "done", steps: [], next: [] };
  if (p.inside && p.os !== "pc") {
    const next = p.os === "ios" ? IOS_NEXT : ["打開選單", "點「加到主畫面」", "按「安裝」"];
    if (p.app === "line" || p.app === "liff") return { how: "open", steps: [], next };
    return { how: "leave", next, steps: [{ t: "點右上角的「⋯」，選用瀏覽器開啟", n: `找不到的話，複製連結，貼到 ${webOf(p)}。`, art: ["corner"] }] };
  }
  // iPhone 的 16.4 以前，只有 Safari 能加到主畫面
  if (p.os === "ios" && p.app !== "safari" && p.ver > 0 && p.ver < 1604) return { how: "leave", next: IOS_NEXT, steps: [{ t: "改用 Safari 打開這一頁", n: "按下面的「複製連結」，到 Safari 的網址列貼上。", art: ["paste", "貼上"] }] };
  if (canAsk && p.os !== "pc") return { how: "ask", steps: [], next: [] };
  return p.os === "pc" ? { how: "pc", steps: [], next: [] } : { how: "steps", steps: p.os === "ios" ? iosSteps(p) : droidSteps(p), next: [] };
}
/** 示範、電腦上看：假裝是這一種手機（iPhone 用 Safari，安卓用 Chrome） */
export const asPhone = (p, os) => ({ ...p, os, app: os === "ios" ? "safari" : "chrome", inside: false, home: false, pad: false, ver: os === "ios" ? p.ver || 2600 : 0 });
