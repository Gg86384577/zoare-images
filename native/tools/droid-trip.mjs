// 安卓 app 在模擬器上真的連店走一趟，跟客人一樣：從下載頁下載、安裝 → Google 登入（手機的瀏覽器）→ 看三區 → 買一張、付款資料 → 取消 → 分享 → 整個關掉再開 → 伺服器壞掉 → 刪除帳號 → 看隱私權政策 → 有新版會說。
//   node tools/droid-trip.mjs <app 的名字> <電腦這邊連伺服器的網址> <照片放哪> <憑證 ca.pem> <安裝檔，從下載頁裝不起來的時候用這個裝>
// 裝的是縮過的那一版（build.gradle.kts 的 trial），伺服器是 tools/live.mjs。同樣的流程不開手機也走得到（android/look/src/WalkLive.kt）；這裡看的是手機自己的東西：
// 網路、存資料、瀏覽器登入、鍵盤、分享，還有縮過之後會不會少了什麼。
import { spawnSync } from "node:child_process";
import { readFileSync, writeSync } from "node:fs";
import { request } from "node:https";

const [APP, SITE, OUT, CA, APK] = process.argv.slice(2), MAIN = `${APP}/tw.zoare.mall.MainActivity`;
const adb = (...a) => spawnSync("adb", a, { encoding: "utf8", maxBuffer: 1 << 28, timeout: a[0] === "install" ? 180000 : 60000 }).stdout || "",          // 有時間上限：模擬器死掉的時候 adb 會一直等
   sh = (cmd) => adb("shell", cmd).replace(/\r/g, "");
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** 一句一句印，印完才往下走。用 console.log 的話，這裡從頭忙到尾，字會一直排隊；最後一結束，還沒印的（剛好就是哪裡沒過）全部不見 */
const say = (t) => { const b = Buffer.from(t + "\n"); for (let at = 0; at < b.length;) try { at += writeSync(1, b, at); } catch (e) { if (e.code !== "EAGAIN") throw e; sleep(20); } };
const poke = (path) => new Promise((done, no) => request(SITE + path, { ca: readFileSync(CA) }, (r) => { let s = ""; r.on("data", (x) => { s += x; }).on("end", () => done(s)); }).on("error", no).end());
const [W, H] = sh("wm size").match(/(\d+)x(\d+)/g).at(-1).split("x").map(Number);
const bad = [], lost = (t) => { say(`✗ ${t}`); bad.push(t); };
let since = 0, n = 0, words = [], keys = H, busy = 0;
const start = () => { since = Date.now(); }, lap = (what) => say(`   ${what}：${Date.now() - since} 毫秒`);

/** 現在在最上面的是哪個 app */
const top = () => (sh("dumpsys activity activities").match(/(?:topResumedActivity|mResumedActivity)[^\n]*?([\w.]+)\/([\w.$]+)/) || []).slice(1).join("/");
/** app 自己報的：畫面上唸得到的每一塊、在哪裡，還有鍵盤從哪裡開始。瀏覽器蓋在上面的時候問不到 */
function look() {
  const k = `t${++n}`;
  sh(`am broadcast -a tw.zoare.LOOK --es n ${k}`);
  for (let i = 0; i < 10; i++) {
    const got = adb("logcat", "-d", "-b", "main", "-s", "zoare-ui:I").split("\n").map((l) => l.split(` ${k}|`)[1]?.trim()).filter(Boolean);
    if (got.includes("完")) { busy = Number(got.find((l) => l.startsWith("圖|"))?.slice(2) || 0); keys = Number(got.find((l) => l.startsWith("⌨|"))?.split(/[| ]/)[2] || H); return (words = got.filter((l) => l !== "完" && !/^(?:⌨|圖)\|/.test(l)).map((l) => { const [text, box] = l.split("|"), [l1, t, r, b] = box.split(" ").map(Number); return { text, typed: text.includes("＝") ? text.split("＝")[1].replace(/ [✕●▍]/g, "") : null, off: text.includes(" ✕"), on: text.includes(" ●"), x: (l1 + r) / 2, y: (t + b) / 2, top: t, bottom: b }; })); }
    sleep(120);
  }
  return [];
}
/** 寫著 s 的：一模一樣的先，再來是開頭一樣的，再來是裡面有的 */
const find = (s, nth = 0) => { const all = look(), same = (x) => x.text.replace(/ [✕●▍]| ?＝.*/g, "") === s; return [...all.filter(same), ...all.filter((x) => !same(x) && x.text.startsWith(s)), ...all.filter((x) => !x.text.startsWith(s) && x.text.includes(s))].at(nth); };
const now = () => words.map((x) => x.text).join("｜").slice(0, 700);
function see(s, secs = 12) { const end = Date.now() + secs * 1000; for (;;) { const x = find(s); if (x) return x; if (Date.now() > end) throw new Error(`看不到「${s}」（等了 ${secs} 秒）。最上面是 ${top()}，畫面上寫的：${now()}`); sleep(250); } }
const gone = (s, secs = 12) => { const end = Date.now() + secs * 1000; while (find(s)) { if (Date.now() > end) throw new Error(`「${s}」還在。畫面上寫的：${now()}`); sleep(250); } };
const slide = (up = false) => { sh(`input swipe ${W / 2} ${H * (up ? 0.4 : 0.66)} ${W / 2} ${H * (up ? 0.66 : 0.4)} 450`); sleep(700); };
const press = (x, y, ms = 0) => sh(ms ? `input swipe ${x} ${y} ${x} ${y} ${ms}` : `input tap ${x} ${y}`);
/** 等它停下來了再按 */
function tap(s, { hold = 0, secs = 12 } = {}) {
  let x = see(s, secs);
  for (let y; (x = find(s)) && x.y !== y; sleep(200)) y = x.y;
  if (!x) throw new Error(`按不到「${s}」。畫面上寫的：${now()}`);
  press(x.x, x.y, hold); sleep(500); return x;
}
/** 往下找：捲到按得到的地方（上面不要被標題蓋住，下面不要被那條按鈕蓋住）。已經捲到頂、捲到底，再也不動的，看得到就算 */
function hunt(s, most = 14) { for (let i = 0, was = null; i < most; i++) { const x = find(s), end = !!x && x.top === was; if (x && x.bottom < H * (end ? 0.97 : 0.78) && (x.top > H * 0.1 || end)) return x; was = x ? x.top : null; slide(!!x && x.top <= H * 0.1); } throw new Error(`往下找了 ${most} 次，沒有「${s}」。畫面上寫的：${now()}`); }
function type(label, text) {
  const field = () => look().find((x) => x.typed !== null && x.text.startsWith(label));
  hush(); hunt(label); const at = field(); if (!at) throw new Error(`「${label}」沒有格子可以打。畫面上寫的：${now()}`); press(at.x, at.y); sleep(1200); let x = field();
  for (const end = Date.now() + 8000; keys === H && Date.now() < end; x = field()) sleep(400);          // 第一次叫鍵盤出來，慢的手機要好幾秒
  if (keys === H) lost(`按了「${label}」，鍵盤沒有出來`);
  // 鍵盤一出來，頁面還要捲一下才會把這一格帶上來：等它停下來再量，停了還被擋住才算
  const t0 = Date.now(); while (x && x.bottom > keys && Date.now() < t0 + 6000) { sleep(300); x = field(); }
  if (x && x.bottom > keys) lost(`正在打字的「${label}」被鍵盤擋住（在 ${x.bottom}，鍵盤從 ${keys} 開始）`); else if (Date.now() > t0 + 1500) say(`   「${label}」：鍵盤出來 ${Date.now() - t0} 毫秒以後才捲到看得見`);
  // 電腦送字過去，手機會當成接了一個真的鍵盤：第一個字母自己變大寫；收起鍵盤以後，又自己跳回第一個格子。打完用手指再碰一下那一格，就跟平常用手指按的一樣
  const has = () => (field()?.typed || "").replace(/-/g, "").toLowerCase().includes(text.toLowerCase()), put = () => { sh(`input text '${text}'`); sleep(700); return has(); }, touch = () => { const f = field(); if (f) press(f.x, f.y); sleep(400); };
  if (put()) return touch();
  // 台灣的手機是注音鍵盤：打的英文還在鍵盤上面那一條，按確定才會進格子；這樣還不行就換成英文鍵盤重打
  sh("input keyevent 66"); sleep(700); if (has()) { say(`   「${label}」：注音鍵盤打的字，按了確定才進格子`); return touch(); }
  sh("input keyevent 204"); sleep(1000); if (put()) { say(`   「${label}」：換成英文鍵盤才打得進去`); return touch(); }
  lost(`「${label}」打了 ${text}，格子裡是：${field()?.typed}`);
}
/** 收鍵盤：按一次返回，等它真的收好（之後頁面還會再動一下）。還沒收好不能再按：安卓在鍵盤開始收的那一刻就把返回鍵還給 app，第二下會變成離開這一頁 */
const hush = () => { for (let i = 0; i < 3; i++) { look(); if (keys === H) { if (i) sleep(600); return; } sh("input keyevent 4"); for (const end = Date.now() + 5000; sleep(300), look(), keys < H && Date.now() < end;); if (keys < H) say(`   按了返回，五秒了鍵盤還沒收（第 ${i + 1} 次）`); } look(); if (keys < H) lost("鍵盤收不起來"); };
/** app 自己記的那幾筆（Probe.kt），有幾筆是這個開頭 */
const notes = (k) => adb("logcat", "-d", "-b", "main", "-s", "zoare-ui:I").split("\n").filter((l) => l.includes(k)).length;
/** 按鍵盤右下角的放大鏡 */
const enter = () => { look(); if (keys < H) { press(W * 0.86, keys + (H - keys) * 0.75); sleep(1000); } };
/** 拍一張，印在紀錄裡（跟 droid.sh 一樣的寫法）。我們的畫面先等照片都進來 */
function snap(name) {
  if (top().startsWith(APP)) { const end = Date.now() + 15000; for (;;) { look(); if (!busy) break; if (Date.now() > end) { lost(`${name}：還有 ${busy} 張照片一直沒進來`); break; } sleep(300); } sleep(250); }
  const r = spawnSync("bash", ["-c", `adb exec-out screencap -p > "${OUT}/${name}.png" && cwebp -quiet -resize 540 0 -q 76 "${OUT}/${name}.png" -o "${OUT}/${name}.webp" && base64 -w 3000 "${OUT}/${name}.webp"`], { encoding: "utf8", maxBuffer: 1 << 26, timeout: 60000 });
  if (r.stdout) say(`@@shot ${name}\n${r.stdout.trim()}\n@@end`);
}
let boots = 0;
/** 從點圖示到首頁畫好，每一段花多久（測試版的 app 自己記的，Probe.kt） */
function boot() { const all = () => adb("logcat", "-d", "-b", "main", "-s", "zoare-ui:I").split("\n").filter((l) => l.includes("開機|")), end = Date.now() + 15000; let got; while ((got = all()).length <= boots && Date.now() < end) sleep(300); if (got.length > boots) say(`      開機（毫秒）：${got.at(-1).split("開機|")[1].trim()}`); boots = got.length; }
const open = () => { start(); sh(`am start -n ${MAIN}`); }, shut = () => { sh(`am force-stop ${APP}`); sleep(400); };
const until = (what, ok, secs = 12) => { const end = Date.now() + secs * 1000; while (!ok()) { if (Date.now() > end) throw new Error(`${what}（等了 ${secs} 秒）。最上面是 ${top()}`); sleep(300); } };
/** 手機的瀏覽器打開登入的網頁，按下去，回到 app。no＝打開了又自己關掉 */
function google({ name = "", no = false } = {}) {
  tap("使用 Google 登入"); until("沒有打開瀏覽器", () => !top().startsWith(APP), 20); say(`   登入的畫面是 ${top()}`);
  until("瀏覽器一直沒有把登入的網頁打開", () => /CustomTab/.test(top()), 40); sleep(no ? 2500 : 4500);      // 雲端的模擬機第一次開 Chrome 很慢：最上面先是它的中繼畫面，這時候按下去會按空 if (name) snap(name);
  if (no) { sh("input keyevent 4"); until("關掉登入的畫面，沒有回到 app", () => top().startsWith(APP), 15); return; }
  const home = () => top().startsWith(APP);
  start();
  for (let i = 1; i <= 4 && !home(); i++) { press(W / 2, H * 0.5); for (const end = Date.now() + 8000; !home() && Date.now() < end;) sleep(300); if (!home()) say(`   按了登入，八秒了還沒回到 app（第 ${i} 次）`); }      // 網頁還沒畫好就按到的：再按一次
  until("登入好了，沒有回到 app", home, 5);
}
/** 不是我們的畫面（瀏覽器、手機自己問的、設定）：用系統的方法看上面寫了什麼、哪些可以按 */
function sys() {
  const xml = sh("rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; cat /sdcard/ui.xml 2>/dev/null"), un = (s) => s.replace(/&#(\d+);/g, (_, c) => String.fromCodePoint(c)).replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  return [...xml.matchAll(/<node [^>]*>/g)].map(([t]) => { const a = (k) => (t.match(new RegExp(` ${k}="([^"]*)"`)) || [])[1] || "", [l, u, r, b] = (a("bounds").match(/\d+/g) || [0, 0, 0, 0]).map(Number); return { text: un(a("text") || a("content-desc")).trim(), kind: a("class").split(".").pop(), can: a("checkable") === "true", on: a("checked") === "true", x: (l + r) / 2, y: (u + b) / 2, big: (r - l) * (b - u) }; }).filter((x) => x.big > 0 && (x.text || x.can));
}
let asks = [];
const told = (name) => { say(`   ${name}：${asks.map((x) => x.text).filter(Boolean).join("｜").slice(0, 400)}`); };
/** 瀏覽器自己跳出來推銷的（要不要開通知…）：都說不用 */
const NAG = /^(不用了，謝謝|不用了|略過|以後再說|No thanks|Not now|Skip)$/;
/** 等到有這幾個字（整個一樣）的東西；一直沒有就說上面寫了什麼 */
function sysSee(re, secs = 30) { const end = Date.now() + secs * 1000; for (;;) { asks = sys(); const x = asks.find((x) => re.test(x.text)); if (x) return x; const no = asks.find((x) => NAG.test(x.text)); if (no) { told("跳出來推銷，按不用"); press(no.x, no.y); sleep(1200); continue; } if (Date.now() > end) throw new Error(`手機的畫面上沒有 ${re}（等了 ${secs} 秒）。最上面是 ${top()}，寫的是：${asks.map((x) => x.text).join("｜").slice(0, 600)}`); sleep(500); } }
async function part(name, run) {
  const from = bad.length, at = Date.now();
  try { await run(); } catch (e) { lost(`${name}：${e.message}`); snap(`live-✗${name}`); }
  if (bad.length === from) say(`✓ ${name}（${((Date.now() - at) / 1000).toFixed(0)} 秒）`);
}

// 下載頁上寫的每一步（app-droid.js 的 STEPS）要跟手機真的問的一樣，所以把手機上寫的字都印出來
const there = () => sh(`pm path ${APP}`).includes("package:");
await part("從下載頁下載、安裝", () => {
  // 瀏覽器第一次打開，有時候先跳出它自己的推銷，關掉以後停在它的首頁，連結就不見了：跟平常人一樣，再點一次連結
  const visit = () => sh(`am start -a android.intent.action.VIEW -d ${SITE}/app/android com.android.chrome`), page = /^下載安裝檔$/; let x;
  visit(); try { x = sysSee(page, 30); } catch (e) { say(`   第一次沒有打開下載頁，再點一次連結（${e.message.slice(0, 160)}）`); visit(); x = sysSee(page, 90); }
  sleep(1500); snap("get-0-page"); press(x.x, x.y); sleep(2500);
  const yes = /^(仍要下載|仍然下載|下載|繼續下載|確定|Download anyway|OK)$/, open = /^(開啟|打開|Open)$/;
  x = sysSee(new RegExp(`${yes.source}|${open.source}`), 40); snap("get-1-sure"); told("按了下載"); if (yes.test(x.text)) { press(x.x, x.y); sleep(1500); }
  x = sysSee(open, 120); snap("get-2-done"); told("下載好了"); press(x.x, x.y); sleep(2500);
  // 有的手機馬上問要不要裝；有的先打開「下載」清單，要再按一次那個檔案（清單上面也有一個「設定」，那個不是）。
  // 按了檔案，雲端的模擬手機要十幾秒才會問：等 20 秒沒反應才再按，連按會疊好幾個一樣的視窗
  const ask = () => {
    for (let end = Date.now() + 75000, at = 0, n = 0; ;) {
      const web = /chrome/.test(top()); asks = sys(); const yes = !web && asks.find((k) => /^(設定|安裝|Settings|Install)$/.test(k.text)); if (yes) { if (n) say(`   按檔案 ${n} 次，${((Date.now() - at) / 1000).toFixed(0)} 秒後跳出來`); return yes; }
      const file = web && asks.find((k) => /^zoare-[\d.]+\.apk$/.test(k.text)); if (file && n < 3 && Date.now() - at > 20000) { if (!n++) { snap("get-3-list"); told("打開的是下載清單，再按一次檔案"); } press(file.x, file.y); at = Date.now(); }
      if (Date.now() > end) throw new Error(`按了檔案，手機沒有問要不要裝。最上面是 ${top()}，寫的是：${asks.map((k) => k.text).join("｜").slice(0, 600)}`); sleep(700);
    }
  };
  x = ask(); snap("get-3-from"); told("打開安裝檔");
  if (/設定|Settings/.test(x.text)) {
    const from = /^(允許這個來源|Allow from this source)/; let row; press(x.x, x.y); sleep(2000);
    try { row = sysSee(from, 20); } catch (e) { if (!/chrome/.test(top())) throw e; say("   按了「設定」，那個視窗關掉了、設定沒有打開：跟平常人一樣，再按一次檔案"); x = ask(); told("再打開安裝檔"); press(x.x, x.y); sleep(2000); row = sysSee(from, 30); }
    snap("get-4-switch"); told("設定裡"); press(row.x, row.y); sleep(1500);
    asks = sys(); snap("get-4-on"); say(`   開關：${asks.filter((k) => k.can).map((k) => `${k.kind} ${k.on ? "開" : "關"}`).join("、") || "手機沒有報"}`); if (asks.some((k) => k.can) && !asks.some((k) => k.on)) throw new Error("按了那一列，開關沒有打開");
    // 有的手機開好以後自己跳出安裝的視窗（要一兩秒），有的要按返回。先等它自己來：太早按返回，剛跳出來的視窗會被關掉
    const ok = /^(安裝|Install)$/; for (const end = Date.now() + 10000; !(x = asks.find((k) => ok.test(k.text))) && Date.now() < end; asks = sys()) sleep(500);
    if (!x) { told("開好以後，十秒沒有自己跳出來，按返回"); sh("input keyevent 4"); sleep(1500); x = sysSee(ok, 30); }
  }
  snap("get-5-install"); told("要不要安裝"); press(x.x, x.y); x = sysSee(open, 180); snap("get-6-installed"); told("裝好了"); press(x.x, x.y);
  until("裝好按「開啟」，沒有打開 app", () => top().startsWith(APP), 30); shut(); sh(`pm clear ${APP}`);
});
if (!there()) say(adb("install", "-r", APK).trim());
await part("第一次打開、登入", () => {
  open(); see("使用 Google 登入", 60); lap("第一次打開到看得到登入頁"); boot(); sleep(1500); snap("live-login");
  google({ no: true }); sleep(1500); see("使用 Google 登入"); google({ name: "live-google" }); see("以前用 LINE 買過嗎？", 60); lap("登入好到進得來"); boot(); tap("沒有，直接逛"); gone("以前用 LINE 買過嗎？"); see("找商品"); sleep(2500); snap("live-home");
});
await part("看三區", () => { for (const [z, k, w] of [["女裝批發", "women", "找衣服、款式"], ["各國代購", "daigou", "找商品、品牌"], ["IP批發", "jp", "找商品、IP"]]) { start(); tap(z); see(w); lap(z); sleep(2200); snap(`live-${k}`); } });
await part("找商品、放進購物車", () => {
  tap("逛逛"); const all = see("找到").text; type("搜尋商品", "kitty"); gone(all); enter(); hush(); snap("live-search");
  start(); tap("VIP 價"); see("加入（"); lap("點商品到看得到加入"); sleep(1500); snap("live-product");
  tap("分享"); until("分享沒有跳出系統的畫面", () => !top().startsWith(APP), 10); say(`   分享的畫面是 ${top()}`); sleep(1500); snap("live-share"); sh("input keyevent 4"); until("分享關不掉", () => top().startsWith(APP), 10);
  const sum = () => Math.max(0, ...look().filter((x) => x.y > H * 0.72).flatMap((x) => [...x.text.matchAll(/NT\$([\d,]+)/g)].map((m) => Number(m[1].replace(/,/g, "")))));
  for (let i = 0; i < 6 && sum() < 3000; i++) tap("多一組", { hold: 3000 });          // 非會員要滿 NT$3,000
  say(`   加到 NT$${sum()}`); tap("加入（"); see("已加入"); tap(find("去看看") ? "去看看" : "購物車，"); see("可以下單", 15); snap("live-cart");
});
await part("鍵盤很快地開開關關，正在打的那格都看得到", () => {
  tap("去結帳"); see("送出訂單"); const own = () => notes("鍵盤|"), was = own(); let up = 0, hid = 0, none = 0, shy = 0, left = 0;
  for (let i = 0; i < 15; i++) {          // 打一格，收起來，隔一下下馬上再按同一格
    const name = ["收件人", "手機", "7-11 取貨門市"][i % 3], wait = [0, 0.06, 0.15, 0.32, 0.7][i % 5], field = () => look().find((x) => x.typed !== null && x.text.startsWith(name)), out = () => { for (const end = Date.now() + 4000; field(), keys === H && Date.now() < end;) sleep(300); return keys < H; };
    hush(); if (!find("送出訂單")) { left++; tap("去結帳"); see("送出訂單"); }          // 上一次的返回鍵把這一頁也關掉了：再進來
    // 先開一次、收一次：頁面會捲到看得見這一格的地方，之後開著、收著都在同一個位置。要按的位置等收起來才量，不然收好以後頁面動了，會按到旁邊
    hunt(name); let x = field(); if (x) { press(x.x, x.y); out(); hush(); x = field(); } if (!x) { lost(`第 ${i + 1} 次：看不到「${name}」。最上面是 ${top()}，畫面上寫的：${now()}`); continue; }
    const at = x; press(at.x, at.y); if (!out()) { none++; continue; }          // 鍵盤沒有出來就不能按返回，會把這一頁關掉
    sh(`input keyevent 4; sleep ${wait}; input tap ${at.x} ${at.y}`); sleep(1600);
    if (!out()) { if (++shy < 5) { const f = field(), sys = sh("dumpsys input_method").match(/m(?:InputShown|ShowRequested|ImeWindowVis|WindowVisible|DecorViewVisible)=\S+/g) || []; say(`   第 ${i + 1} 次（隔 ${wait} 秒）：鍵盤沒有再出來。游標${f?.text.includes("▍") ? "還在" : "不在"}「${name}」，系統說 ${[...new Set(sys)].join(" ")}`); } continue; } up++;
    x = field(); for (const end = Date.now() + 3000; x && x.bottom > keys && Date.now() < end; x = field()) sleep(300); if (x && x.bottom > keys) { hid++; say(`   第 ${i + 1} 次（隔 ${wait} 秒）：「${name}」在 ${x.bottom}，鍵盤從 ${keys} 開始`); }
  }
  say(`   15 次裡面鍵盤又出來 ${up} 次（第一下沒出來 ${none}、第二下沒出來 ${shy}、離開過這一頁 ${left}）；系統沒有說動畫走完、app 自己補上的 ${own() - was} 次`); if (hid) lost(`有 ${hid} 次正在打的那一格被鍵盤擋住`); if (up < 5) { snap("live-keys"); lost(`鍵盤只出來 ${up} 次，這一段沒有測到。畫面上寫的：${now()}`); }
  hush(); if (find("送出訂單")) sh("input keyevent 4"); see("可以下單", 15);
});
await part("打好字馬上按返回：只收鍵盤，不離開這一頁", () => {
  // 返回鍵平常是系統先拿去收鍵盤。剛打完字、剛碰過格子、手機很忙的時候，系統還沒接手，那一下會直接到 app 這邊（MainActivity.kt）。後面四次是鍵盤才剛要出來就按：鍵盤還沒有出來的，離開是對的，只記下來
  tap("去結帳"); see("送出訂單"); const field = (name) => look().find((x) => x.typed !== null && x.text.startsWith(name)); let left = 0, soon = 0, ours = 0, still = 0;
  for (let i = 0; i < 14; i++) {
    const name = ["手機", "7-11 取貨門市"][i % 2], wait = [0, 0.1, 0.25, 0.5, 0.9][i % 5], typed = i < 10; hush(); if (!find("送出訂單")) { tap("去結帳"); see("送出訂單"); }
    hunt(name); let x = field(name); if (!x) { lost(`第 ${i + 1} 次：看不到「${name}」。畫面上寫的：${now()}`); continue; } const was = notes("返回|只收鍵盤");
    if (typed) { press(x.x, x.y); for (const end = Date.now() + 8000; sleep(300), field(name), keys === H && Date.now() < end;); if (keys === H) { still++; continue; } sleep(700); x = field(name) || x; sh(`input text 1; input keyevent 67; input tap ${x.x} ${x.y}; sleep ${wait}; input keyevent 4`); }
    else sh(`input tap ${x.x} ${x.y}; sleep ${wait}; input keyevent 4`);
    sleep(1800); ours += Math.max(0, notes("返回|只收鍵盤") - was); if (find("送出訂單")) continue; if (typed) { left++; say(`   第 ${i + 1} 次（隔 ${wait} 秒）：「${name}」打好字按返回，整頁關掉了`); } else soon++;
  }
  say(`   打好字按返回 10 次：整頁關掉 ${left} 次、鍵盤沒出來沒有測到 ${still} 次；鍵盤才要出來就按 4 次：離開 ${soon} 次。返回直接跑到 app、只收了鍵盤的一共 ${ours} 次`); if (left) lost(`打好字按返回，有 ${left} 次整頁被關掉`);
  hush(); if (!find("送出訂單")) { tap("去結帳"); see("送出訂單"); }
  for (const name of ["手機", "7-11 取貨門市"]) { hunt(name); const x = field(name); if (!x?.typed) continue; press(x.x, x.y); sleep(1500); sh(`input keyevent 123 ${"67 ".repeat(14)}`); sleep(500); hush(); }          // 沒擦乾淨的，擦掉再走
  sh("input keyevent 4"); see("可以下單", 15);
});
await part("下單、看訂單、取消", () => {
  tap("去結帳"); see("送出訂單"); type("收件人", "Wang"); snap("live-typing"); type("手機", "0912345678"); type("7-11 取貨門市", "123456"); hush(); const clock = () => { const d = new Date(Date.now() + 8 * 3600e3).toISOString(); return `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))} ${d.slice(11, 13)}:`; }, then = clock(); start(); tap("送出訂單"); see("收到了", 40); lap("按送出到看得到「收到了」"); sleep(800); snap("live-paid");
  hunt("看訂單"); tap("看訂單"); see("訂單進度"); hunt("進度紀錄"); if (!look().some((x) => x.text.startsWith("下單") && (x.text.includes(then) || x.text.includes(clock())))) lost(`下單時間不是台灣時間（應該是 ${then}）：${now()}`); snap("live-order");
  hunt("取消這張訂單"); tap("取消這張訂單"); see("先留著"); tap("取消訂單"); see("這張訂單取消了", 20);
});
await part("整個關掉再打開", () => { shut(); open(); see("找商品", 60); lap("關掉再開到看得到首頁"); boot(); });
await part("伺服器壞掉、好了再試", async () => { shut(); await poke("/__down?ms=20000"); open(); see("再試一次", 60); snap("live-down"); sleep(Math.max(0, 20500 - (Date.now() - since))); start(); tap("再試一次"); see("找商品", 60); lap("按再試一次到看得到首頁"); });
await part("刪除帳號、再打開", () => {
  tap("我的"); hunt("刪除帳號"); tap("刪除帳號"); see("刪掉就救不回來了", 20); sleep(700); snap("live-delete"); tap("刪除帳號"); see("再按一次"); start(); tap("再按一次"); see("都刪掉了", 40); lap("按下去到說刪掉了"); snap("live-deleted");
  shut(); open(); see("使用 Google 登入", 60); tap("登入就是同意隱私權政策"); until("按了隱私權政策，沒有打開網頁", () => !top().startsWith(APP), 15); sleep(5000); snap("live-law"); for (let i = 0; i < 3 && !top().startsWith(APP); i++) { sh("input keyevent 4"); sleep(2500); } until("看完隱私權政策回不來", () => top().startsWith(APP), 5);          // 瀏覽器第一次會跳出小提示，返回先關掉那個
});
await part("有新版會說，按了到下載頁", async () => {
  shut(); await poke("/__new?code=99999"); open(); see("有新版可以更新", 30); sleep(600); snap("live-new");
  shut(); open(); tap("去更新", { secs: 30 });          // 那句話停 9 秒，拍一張照要 5 秒：拍好了重新打開，看到就按
  until("按了「去更新」，沒有打開下載頁", () => !top().startsWith(APP), 15); sysSee(/^下載安裝檔$/, 40); snap("live-new-page");
});
say("── 伺服器那邊：" + (await poke("/__log")).split("\n").filter((l) => /catalog|order|連進來/.test(l)).join("；"));
const boom = adb("logcat", "-d", "-b", "crash").split("\n").filter((l) => l.includes("AndroidRuntime")).slice(0, 40); if (boom.length) { lost("當掉過"); say(boom.join("\n")); }
say("── 記憶體：" + (sh(`dumpsys meminfo ${APP}`).match(/TOTAL PSS:\s+(\d+)/)?.[1] / 1024 || 0).toFixed(0) + " MB");
say(`── 走完了，沒過的：${bad.length}`);
process.exit(bad.length ? 1 : 0);
