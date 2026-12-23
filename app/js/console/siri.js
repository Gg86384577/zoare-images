// 調度台 — 「嘿 Siri」（一張教學海報）：用講的交代有哪幾種方法、現在能用到哪裡、iPhone 的「捷徑」怎麼設定。
// 按鈕的名字照 Apple 繁體中文說明的寫法；沒辦法在真的手機上確認的，畫面上就直說，不亂編。
// 能不能用是現場判斷的：在預覽框裡、在自己電腦上，網址和麥克風都還不能真的用，標籤會跟著說實話。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen } from "../core/app.js";
import { openSheet, toast } from "../core/sheet.js";
import { canListen, canSpeak } from "../core/speech.js";
import { chiefName } from "../data/crew.js";
import { sayAddress } from "../data/say.js";
import { openVoice, voice, inFrame, phrases, Orb, Speaker, Sample, EXAMPLES } from "./voice.js";

const NAME = "交代事情";                // 捷徑的名字，也就是對 Siri 說的話

/** 把一段字全部選起來：不給複製的時候，長按就能自己複製 */
function pick(box) {
  try { getSelection().selectAllChildren(box); } catch { /* 選不了就算了 */ }
}
/** 複製。一定要在點擊的當下直接呼叫；這台裝置不給複製，就把字選好讓他長按 */
function copy(text, box, done) {
  const manual = () => {
    let pre;
    if (box) { pick(box); toast("幫你選好了，長按就能複製", { icon: "copy", ms: 3200 }); return; }
    openSheet({ title: "長按文字就能複製", body: html`<p class="sr-code" ref=${(x) => { pre = x; }}>${text}</p>` });
    setTimeout(() => pick(pre), 320);
  };
  try { navigator.clipboard.writeText(text).then(() => toast(done), manual); } catch { manual(); }
}

const Way = (n, title, note, badge) => html`<li class="sr-way"><b class="fat" aria-hidden="true">${n}</b>
  <span class="col g1"><b class="t-title">${title}</b><span class="t-micro">${note}</span></span>${badge}</li>`;
const Badge = (cls, text) => html`<span class="badge ${cls}">${text}</span>`;

/** 「捷徑」裡的一個動作，畫成一列 */
const Block = (ic, name, rest) => html`<div class="sr-phone is-row">${icon(ic)}<b>${name}</b>${rest}</div>`;
const Slot = (text, cls = "") => html`<span class="sr-slot ${cls}">${text}</span>`;

/** 設定的一步：大號碼、一句話、一張簡化的手機畫面 */
const Step = (n, title, note, art) => html`<li class="sr-step"><b class="fat" aria-hidden="true">${n}</b>
  <div><h3>${title}</h3>${note ? html`<p class="sr-p">${note}</p>` : null}${art}</div></li>`;

export default function SiriScreen() {
  const framed = inFrame(), at = sayAddress(location, framed), mic = canListen() && !framed, me = chiefName();
  const url = framed ? "https://上線後的網址/#console?say=" : at.url;      // 預覽框裡沒有自己的網址：不給複製，免得貼了一個打不開的
  const spell = `做一個捷徑，名字叫「${NAME}」。先聽寫我說的話，語言用中文（台灣）。把聽到的文字做網址編碼，接在 ${url} 後面。最後打開這個網址。`;
  let urlBox, spellBox;
  const talk = () => openVoice({ from: "siri" });

  return Screen({
    title: "嘿 Siri", back: true, pg: "pink", mast: "own", className: "sr",
    cta: html`<button class="btn btn-primary btn-lg grow" type="button" @click=${talk}>${icon("mic")}試講一次</button>`,
    body: html`
      <header class="sr-poster pg-pink grain">
        <h1 class="sr-h" data-title>手沒空，用講的就好</h1>
        <p class="sr-quote"><span class="fx-print">「嘿 Siri，</span><span class="fx-print" style="--i:4">${NAME}」</span></p>
        <div class="sr-low"><p class="fx-rise" style="--i:4">${phrases(`說一句話，${me}聽懂、說給你聽，你點頭才會開始。`)}</p></div>
        <div class="sr-stage" data-phase="idle">${orb()}</div>
      </header>

      <section class="section pg-paper" aria-label="三種用講的方法">
        <ol class="list">
          ${Way(1, "打開調度台，按麥克風", "邊說邊出字，馬上看到派誰做", mic ? Badge("badge-pre", "可以試") : Badge("", "這裡看示範"))}
          ${Way(2, `「嘿 Siri，${NAME}」`, "用 iPhone 的「捷徑」做一個，設定一次就好", at.why ? Badge("", "上線後能用") : Badge("badge-pre", "可以設定"))}
          ${Way(3, "手機放口袋也能講", "Siri 直接幫你記下來，打開再點頭", Badge("", "安裝版才有"))}
        </ol>
        <p class="sr-p">調度台現在還是示範：說了會排給 bot、看得到它們跑，但不會真的發文、下單、傳訊息。</p>
      </section>

      <section class="section pg-sky grain" aria-label="設定步驟">
        <div class="col g3"><h2 class="sr-big">設定<br>「嘿 Siri」</h2><p class="sr-p">用 iPhone 內建的「捷徑」，照著做一次就好</p></div>
        <ol class="sr-steps">
          ${Step(1, "打開「捷徑」，按右上角的 ＋", "", html`<div class="sr-phone is-bar" aria-hidden="true">捷徑${icon("plus")}</div>`)}
          ${Step(2, "加入動作「聽寫文字」", "語言選「中文（台灣）」", Block("mic", "聽寫文字", Slot("中文（台灣）")))}
          ${Step(3, "再加入動作「打開 URL」", "貼上這個網址，後面接著選剛剛聽寫的結果", html`
            ${Block("globe", "打開", html`${Slot("這個網址")}${Slot("聽寫的結果", "is-var")}`)}
            ${at.why ? html`<p class="notice notice-need">${icon("info")}<span>${framed ? "現在是預覽，還沒有自己的網址。上線以後，回來這裡複製" : "這個網址只有這台電腦打得開。上線以後，再回來複製一次"}</span></p>` : null}
            <p class="sr-code num" ref=${(x) => { urlBox = x; }}>${url}</p>
            ${framed ? null : html`<button class="btn btn-ghost" type="button" @click=${() => copy(url, urlBox, "網址複製好了")}>${icon("copy")}複製網址</button>`}`)}
          ${Step(4, `把名字改成「${NAME}」`, "點最上面的名字就能改。名字就是你要對 Siri 說的話", html`<div class="sr-phone is-name" aria-hidden="true">${NAME}<i></i></div>`)}
          ${Step(5, `說「嘿 Siri，${NAME}」`, `講完會打開調度台，${me}說回來，你再按「照這樣做」`, null)}
        </ol>
        <p class="sr-p">名字照 Apple 的中文說明寫的，還沒在真的手機上一個一個對過。差一兩個字的話，看圖示和位置比較準。</p>
      </section>

      <section class="section pg-lemon grain" aria-label="更快的做法">
        <b class="t-over">iOS 27、iPhone 15 Pro 以後的機型</b>
        <h2 class="sr-big">新的 iPhone，<br>貼一段話就好</h2>
        <p class="sr-p">打開「捷徑」，點「描述捷徑」，貼上這段話，它會自己做好。做完先試講一次。</p>
        <p class="sr-code" ref=${(x) => { spellBox = x; }}>${spell}</p>
        ${framed ? html`<p class="sr-p">上線以後，這段話就能複製</p>` : html`<button class="btn btn-ghost" type="button" @click=${() => copy(spell, spellBox, "這段話複製好了")}>${icon("copy")}複製這段話</button>`}
      </section>

      <section class="section pg-paper" aria-label="唸出來">
        <label class="sr-aloud">${Speaker(true, "")}
          <span class="col grow g1"><b class="t-heading">把回答唸出來</b><span class="sr-p">${canSpeak() ? "不用看畫面，也知道它聽懂了沒" : "這裡唸不出聲音，換到手機上就可以"}</span></span>
          <span class="switch"><input type="checkbox" checked=${voice.get().aloud && canSpeak()} disabled=${!canSpeak()} aria-label="把回答唸出來" @change=${(e) => voice.set({ aloud: e.currentTarget.checked })}><i></i></span></label>
      </section>

      <section class="section pg-cover grain" aria-label="可以這樣說">
        <div class="sr-headrow"><h2 class="sr-big">可以這樣說</h2><span class="badge">點一句看示範</span></div>
        <div class="list">${EXAMPLES.map((x) => Sample(x, () => openVoice({ text: x.text, from: "demo" })))}</div>
      </section>

      <section class="section pg-ink" aria-label="安裝版多了什麼">
        <div class="sr-headrow"><h2 class="sr-big">裝成 app 以後</h2><span class="badge">還沒推出</span></div>
        <ul class="list sr-app">
          ${[["不用自己做捷徑", "裝好就能說「嘿 Siri，用 ZOARÉ 交代事情」"], ["手機鎖著也能講", "Siri 問你要做什麼、幫你記下來。打開調度台再點頭"], ["一次講好幾件", "先幫你收著，打開以後一句一句給你看"]].map(([t, n]) => html`<li><b class="t-title">${t}</b><span class="sr-p t-2">${n}</span></li>`)}
        </ul>
      </section>

      <section class="section pg-paper" aria-label="常見問題">
        <h2 class="t-h1">常見問題</h2>
        <div>${[
          ["調度台的麥克風沒反應", "按「改用打字」，再點 iPhone 鍵盤上的麥克風，一樣能用講的。鍵盤上沒有麥克風的話，到「設定」，點「一般」，點「鍵盤」，打開「啟用聽寫」。"],
          ["手機鎖著，Siri 沒有打開", "Siri 會先請你解鎖，才打開畫面。這是 iPhone 的保護。"],
          ["打開來是空的", "多半是還沒開口就結束了。到「聽寫文字」裡，把「停止聆聽」改成「點一下時」，說完自己點一下。"],
          ["打不開，或字變成亂碼", "在「打開 URL」前面，多加一個把文字轉成網址格式的動作，搜尋「URL」找得到。這個動作的中文名字，我們還沒在真的手機上對過。"],
          ["不想喊 Siri", "有動作按鈕的 iPhone：到「設定」，點「動作按鈕」，滑到「捷徑」，點「選擇捷徑」，選「交代事情」。以後按住側邊那顆就能講。"],
          ["會不會錄音", "不會。聲音交給 iPhone 變成文字，調度台只收到文字。"],
          ["跟主畫面圖示打開的不一樣", "捷徑打開的是 Safari 裡的調度台。跟加到主畫面的那一個，資料可能是分開存的，先固定用其中一個。"],
        ].map(([q, a]) => html`<details class="acc"><summary>${q}</summary><div>${a}</div></details>`)}</div>
        <p class="sr-safe">${icon("shield")}<span>不怕別人亂傳：外面帶進來的話只會先給你看，沒有按「照這樣做」，什麼都不會開始。</span></p>
      </section>`,
  });

  function orb() {
    const el = Orb(talk);
    el.setAttribute("aria-label", "試講一次");
    return el;
  }
}
