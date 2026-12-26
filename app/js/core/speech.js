// ZOARÉ app — 聽你說話、唸給你聽
//
// 聽：照順序用第一個有的
//   1. 安裝版：window.ZoareNative.speech（iPhone 自己的語音辨識，接法寫在 native/）
//   2. 瀏覽器內建的語音辨識（Safari 是 webkitSpeechRecognition）
//   3. 都沒有，或這個地方不給用麥克風 → onError("unavailable")，畫面改成打字或示範
// 唸：安裝版自己的聲音，沒有就用瀏覽器的 speechSynthesis，挑台灣中文的聲音。
//
//   const s = listen({ onStart, onPartial(字), onPause(字), onFinal(字, { why, long }), onError(原因, { why }), onLevel(0 到 1) });
//   s.stop()    說完了：把聽到的交出來
//   s.cancel()  不要了：什麼都不回
//
// 聽到字就一定走 onFinal（前面聽到的不會丟掉）；一個字都沒有才走 onError。原因只分四種，畫面才說得清楚：
//   unavailable 這裡不能用麥克風｜denied 沒有允許用麥克風｜silent 沒聽到聲音｜network 連不到辨識服務
// 一定要在「點一下」的當下直接呼叫，不能先等別的事：手機只有這樣才給麥克風。

const G = globalThis;
const native = () => G.ZoareNative?.speech || null;
const recognizer = () => G.SpeechRecognition || G.webkitSpeechRecognition || null;
const inFrame = () => { try { return !!G.window && G.window.self !== G.window.top; } catch { return true; } };

/* ------------------------------------------------------------------ 把聽到的字接起來 */

// 停在這些字上，多半還沒說完：「把新品…」「然後…」「明天下午…」
const HANGING = /(?:然後|還有|順便|接著|另外|而且|或是?|跟|和|把|幫我|幫忙|麻煩|請|先|再|再來|因為|所以|如果|要是|就是|那個|以後|往後|每天|每週|今天|明天|後天|早上|上午|中午|下午|晚上|到|給|用|在|的|要|[，、,：:])$/;
/** 這句話聽起來還沒說完：多等一下，不要急著當作說完了 */
export const unfinished = (text) => HANGING.test(String(text || "").trim());

const HAN = "\\p{Script=Han}";
const SPACED = new RegExp(`(${HAN})\\s+(?=${HAN})`, "gu");           // 有的手機會在每個詞中間塞空格
/**
 * 辨識是一段一段送來的，接成一句話。
 * 中間停了一下，等於打字時的逗號（規則和要做的事才分得開）；停在「把、然後」這種字後面就直接接。
 * 有的手機會把前面說過的再送一次（後一段包含前一段），這時候換掉前一段，不要疊兩次。
 */
export function joinHeard(parts) {
  let out = "", last = "";
  for (const raw of parts) {
    const p = String(raw || "").replace(SPACED, "$1").trim();
    if (!p) continue;
    if (last && p.startsWith(last)) out = out.slice(0, out.length - last.length) + p;
    else {
      const glue = !out || /[\p{P}\s\d]$/u.test(out) || /^\p{P}/u.test(p) || unfinished(out) ? "" : /[a-z]$/i.test(out) && /^[a-z]/i.test(p) ? " " : "，";
      out += glue + p;
    }
    last = p;
  }
  return out;
}

/* ------------------------------------------------------------------ 聽 */

const WHY = { "not-allowed": "denied", "no-speech": "silent", aborted: "silent", network: "network" };
/** 瀏覽器說的錯誤 → 上面那四種。被放在別的頁面裡（預覽框）的時候，按「允許」也沒用，所以算「不能用」 */
const reason = (error) => (error === "not-allowed" && inFrame() ? "unavailable" : WHY[error] || "unavailable");

/** 這裡有沒有機會用麥克風（有機會不代表一定行，要真的聽了才知道） */
export function canListen() {
  if (native()?.listen) return true;
  if (!recognizer() || G.isSecureContext === false) return false;
  const policy = G.document?.permissionsPolicy || G.document?.featurePolicy;
  try { return !policy?.allowsFeature || policy.allowsFeature("microphone"); } catch { return true; }
}

/** 接上真正在聽的那一個。to＝{ start, words, level, error, end } */
function connect(lang, to) {
  const n = native();
  if (n?.listen) {
    let over = false;                   // 停過就好，不要叫它停兩次
    const once = (fn) => () => { if (!over) { over = true; fn?.call(h); } };
    const h = n.listen({ lang, onStart: to.start, onPartial: to.words, onLevel: to.level, onError: to.error, onEnd: (text) => { over = true; if (text) to.words(text); to.end(); } });
    return { stop: once(h?.stop), abort: once(h?.cancel || h?.stop) };
  }
  const r = new (recognizer())();
  r.lang = lang;
  r.continuous = true;
  r.interimResults = true;
  r.onstart = to.start;
  r.onresult = (e) => to.words(joinHeard(Array.from(e.results, (x) => x[0]?.transcript)));
  r.onerror = (e) => to.error(reason(e.error));
  r.onend = to.end;
  r.start();
  return { stop: () => r.stop(), abort: () => r.abort() };
}

let current = null;

/**
 * 開始聽。pause＝停多久算說完了（聽起來還沒說完就等兩倍）；這時先叫 onPause，畫面可以開始「想」，
 * 但還會再聽 grace 這麼久：他又接著說，就會再收到 onPartial，當作沒停過。
 * first＝多久都沒聲音就算沒聽到；max＝最久聽多久；limit＝最多幾個字。
 * onFinal 的 why：done 停下來不說了｜stopped 你按了停｜away 切到別的 app｜long 太長，先聽到這裡
 * onFinal 的 long：是不是太長才停的。太長了、還在等最後幾個字的那一下剛好切走，why 是 away，long 一樣是 true（後面的沒聽到）
 */
export function listen({ lang = "zh-TW", onStart, onPartial, onPause, onFinal, onError, onLevel, pause = 1500, grace = 900, first = 8000, max = 60000, limit = 300 } = {}) {
  current?.cancel();
  stopSpeaking();                       // 自己唸的聲音不要又被自己聽進去
  const doc = G.document;
  const timers = {};
  const set = (name, fn, ms) => { clearTimeout(timers[name]); timers[name] = setTimeout(fn, ms); };
  let on = true, began = false, closing = "", text = "", kept = "", engine = null, turn = 0;

  const me = {
    stop: () => close("stopped"),
    cancel() { if (on) { off(); drop(); } },
  };
  function off() {
    on = false;
    for (const t of Object.values(timers)) clearTimeout(t);
    doc?.removeEventListener("visibilitychange", away);
    if (current === me) current = null;
  }
  const drop = () => { turn += 1; try { engine?.abort(); } catch { /* 已經停了 */ } };

  /** 收尾：有聽到字就交出去，一個字都沒有才說原因 */
  function settle(why, kind = "silent") {
    if (!on) return;
    off(); drop();
    if (text) onFinal?.(text, { why, long: why === "long" || closing === "long" }); else onError?.(kind, { why });
  }
  /** 說完了：請辨識收工，再等一下最後幾個字 */
  function close(why) {
    if (!on || closing) return;
    closing = why;
    clearTimeout(timers.quiet);
    set("last", () => settle(why), 1500);      // 辨識交完就馬上往下（end）；網路慢的時候最多等這麼久，免得「…，取消」只收到前半句
    try { engine?.stop(); } catch { settle(why); }
  }
  function away() { if (doc.hidden) settle("away"); }

  function start() {
    if (began) return;
    began = true;
    clearTimeout(timers.open);
    set("first", () => close("done"), first);
    set("max", () => close("long"), max);
    onStart?.();
  }
  function words(said) {
    start();                            // 有的手機不會先說「開始了」
    const next = [...joinHeard([kept, said])].slice(0, limit).join("");
    if (!next || next === text) return;
    text = next;
    clearTimeout(timers.first);
    onPartial?.(text);
    if (closing) return;
    if ([...text].length >= limit) { close("long"); return; }
    set("quiet", () => { onPause?.(text); set("quiet", () => close("done"), grace); }, unfinished(text) ? pause * 2 : pause);
  }
  /** 辨識自己停了（有的手機一停頓就停）：他可能還要說，接著聽；接不起來就用現在聽到的 */
  function end() {
    if (closing) { settle(closing); return; }
    if (!began || turn > 12) { settle("done", began ? "silent" : "unavailable"); return; }
    kept = text;
    set("again", open, 100);
  }
  function open() {
    const mine = ++turn;
    const only = (fn) => (x) => { if (on && mine === turn) fn(x); };
    // 重新接上的時候出錯，不是他沒允許，是接不起來
    const fail = (kind) => settle(closing || "done", mine > 1 ? "silent" : kind);
    try {
      engine = connect(lang, { start: only(start), words: only(words), end: only(end), error: only(fail), level: only((n) => onLevel?.(Math.min(1, Math.max(0, Number(n) || 0)))) });
    } catch { set("open", () => fail("unavailable"), 0); }
  }

  current = me;
  doc?.addEventListener("visibilitychange", away);
  if (canListen()) {
    set("open", () => settle("done", "unavailable"), 20000);       // 一直沒動靜：有的地方按了也不會有反應
    open();
  } else set("open", () => settle("done", "unavailable"), 0);
  return me;
}

/** 說完了（不知道是誰開始聽的也能停） */
export const stop = () => current?.stop();

/* ------------------------------------------------------------------ 唸 */

const TAIWAN = /^(?:zh|cmn)[-_](?:hant[-_])?tw/i;
const NATURAL = /mei-?jia|美佳|google/i;
/** 台灣中文的聲音。認得的才指定；不認得就只說「要台灣中文」，讓手機用它自己預設的（清單裡有些是搞笑用的聲音） */
function voiceOf() {
  const all = (G.speechSynthesis.getVoices?.() || []).filter((v) => TAIWAN.test(v.lang));
  return all.find((v) => v.default) || all.find((v) => NATURAL.test(v.name)) || null;
}
const hush = () => { try { if (native()?.stopSpeaking) native().stopSpeaking(); else G.speechSynthesis?.cancel(); } catch { /* 沒有在唸 */ } };
let saying = null;

/** 這裡能不能唸出聲音 */
export const canSpeak = () => !!(native()?.speak || (G.speechSynthesis && G.SpeechSynthesisUtterance));

/**
 * 先開口一次（沒有聲音），之後才能自己唸。要在「點一下」的當下呼叫：
 * iPhone 沒有在點的當下開過口，後面叫它唸都當作沒聽到，也不會說出錯。
 */
export function wakeVoice() {
  if (native()?.speak || !canSpeak()) return;
  try { G.speechSynthesis.speak(new G.SpeechSynthesisUtterance(" ")); G.speechSynthesis.cancel(); } catch { /* 這裡唸不了，等一下 speak 會說 */ }
}

/**
 * 唸出來。回傳 false＝這裡不能唸（不會再有通知）；onEnd(ok) 的 ok＝真的有唸。
 * 沒有先點過畫面（例如從捷徑直接打開）就唸不出來：等不到它開始，就當作沒唸，畫面再請他點一下。
 */
export function speak(text, { lang = "zh-TW", onStart, onEnd } = {}) {
  stopSpeaking();
  const words = String(text || "").trim();
  if (!words || !canSpeak()) return false;
  const me = { began: false, wait: 0 };
  const start = () => { if (saying !== me) return; me.began = true; clearTimeout(me.wait); onStart?.(); };
  const end = (ok) => { if (saying !== me) return; saying = null; clearTimeout(me.wait); onEnd?.(ok); };
  saying = me;
  me.wait = setTimeout(() => { hush(); end(false); }, 2500);
  try {
    const n = native();
    if (n?.speak) n.speak(words, { lang, onStart: start, onEnd: () => end(true) });
    else {
      const u = new G.SpeechSynthesisUtterance(words), voice = voiceOf();
      u.lang = lang;
      if (voice) u.voice = voice;
      u.onstart = start;
      u.onend = () => end(true);
      u.onerror = () => end(me.began);
      me.words = u;                     // 留著它，不然有的瀏覽器唸到一半就忘了說「唸完了」
      G.speechSynthesis.speak(u);
    }
  } catch { stopSpeaking(); return false; }
  return true;
}

/** 不要唸了（不會再收到 onEnd） */
export function stopSpeaking() {
  if (!saying) return;
  clearTimeout(saying.wait);
  saying = null;
  hush();
}
