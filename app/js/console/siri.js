// 調度台 — 「嘿 Siri」：用講的交代有哪幾種方法、現在能用到哪裡、iPhone 的「捷徑」怎麼設定。
// 按鈕的名字照 Apple 繁體中文說明的寫法；沒辦法在真的手機上確認的，畫面上就直說，不亂編。
// 能不能用是現場判斷的：在預覽框裡、在自己電腦上，網址和麥克風都還不能真的用，標籤會跟著說實話。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { toast } from "../core/sheet.js";
import { SectionHead } from "../core/section.js";
import { copyText } from "../core/copy.js";
import { LIVE } from "../config.js";
import { canListen, canSpeak } from "../core/speech.js";
import { isAuto } from "../data/console.js";
import { chiefName } from "../data/crew.js";
import { sayAddress } from "../data/say.js";
import { openVoice, voice, myKey, inFrame, Orb, Speaker, Sample, examples } from "./voice.js";
import { SIRI, SIRI_HARD, SIRI_LOCKED } from "./heard.js";

const NAME = "交代事情";                // 捷徑的名字，也就是對 Siri 說的話

const N = (n) => html`<b class="sr-n num" aria-hidden="true">${n}</b>`;
const Way = (n, title, note, badge) => html`<li class="list-row sr-way">${N(n)}<span class="col grow"><b class="t-title">${title}</b><span class="t-caption">${note}</span></span>${badge}</li>`;
const Badge = (cls, text) => html`<span class="badge ${cls}">${text}</span>`;

/** 「捷徑」裡的一個動作，畫成一列 */
const Block = (ic, name, rest) => html`<div class="sr-phone is-row">${icon(ic)}<b>${name}</b>${rest}</div>`;
const Slot = (text, cls = "") => html`<span class="sr-slot ${cls}">${text}</span>`;

/** 設定的一步：號碼、一句話、一格簡化的手機畫面 */
const Step = (n, title, note, art) => html`<li class="sr-step">${N(n)}
  <div><h3>${title}</h3>${note ? html`<p class="sr-p">${note}</p>` : null}${art}</div></li>`;

export default function SiriScreen() {
  const framed = inFrame(), at = sayAddress(location, framed, framed ? "" : myKey()), mic = canListen() && !framed, me = chiefName();
  const url = framed ? "https://上線後的網址/#say=" : at.url;      // 預覽框裡沒有自己的網址：不給複製，免得貼了一個打不開的
  const spell = `做一個捷徑，名字叫「${NAME}」。先聽寫我說的話，語言用中文（台灣）。把聽到的文字做網址編碼，接在 ${url} 後面。最後打開這個網址。`;
  let urlBox, spellBox;
  const talk = () => openVoice();
  /** 換一組密碼：舊網址就不能直接開始了。按錯了可以換回來 */
  const newKey = () => {
    const old = myKey();
    myKey(true);
    nav.refresh();
    toast("換好了，捷徑裡的網址要重新貼一次", { icon: "lock", action: "復原", onAction: () => { voice.set({ key: old }); nav.refresh(); } });
  };

  return Screen({
    title: "嘿 Siri", back: true, pg: "cover", mast: "own", className: "sr",
    cta: html`<button class="btn btn-primary btn-lg grow" type="button" @click=${talk}>${icon("mic")}試講一次</button>`,
    body: html`
      <header class="mast pg-cover grain sr-top">
        <h1 class="mast-t" data-title>手沒空，用講的就好</h1>
        <p class="mast-sub">${isAuto() ? `說一句話，${me}聽懂就直接去做。` : `說一句話，${me}聽懂、說給你聽。說「以後都…」會直接記住。`}</p>
        <div class="sr-call" data-phase="idle">${orb()}<p><span class="fx-print">「嘿 Siri，</span><span class="fx-print" style="--i:4">${NAME}」</span></p></div>
      </header>

      <section class="section part" aria-label="三種用講的方法">
        ${SectionHead("三種用講的方法")}
        <ol class="list">
          ${Way(1, "打開 QBI bot，按麥克風", "邊說邊出字，馬上看到派誰做", mic ? Badge("", "可以試") : Badge("", "這裡看示範"))}
          ${Way(2, `「嘿 Siri，${NAME}」`, "用 iPhone 的「捷徑」設定一次就好", at.why ? Badge("", "上線後能用") : Badge("", "可以設定"))}
          ${Way(3, "手機放口袋也能講", "不用打開 QBI bot：交代、問做到哪、同意", Badge("", "App Store 版才有"))}
        </ol>
        ${LIVE ? null : html`<p class="sr-p">現在 bot 還是示範：說了會排給 bot、看得到它們跑，但不會真的發文、下單、傳訊息。</p>`}
      </section>

      <section class="section part" aria-label="設定步驟">
        ${SectionHead("設定「嘿 Siri」", { sub: "用 iPhone 內建的「捷徑」，照著做一次就好" })}
        <ol class="sr-steps">
          ${Step(1, "打開「捷徑」，按右上角的 ＋", "", html`<div class="sr-phone is-bar" aria-hidden="true">捷徑${icon("plus")}</div>`)}
          ${Step(2, "加入動作「聽寫文字」", "語言選「中文（台灣）」", Block("mic", "聽寫文字", Slot("中文（台灣）")))}
          ${Step(3, "再加入動作「打開 URL」", "貼上這個網址，後面接著選剛剛聽寫的結果", html`
            ${Block("globe", "打開", html`${Slot("這個網址")}${Slot("聽寫的結果", "is-var")}`)}
            ${at.why ? html`<p class="notice">${icon("info")}<span>${framed ? "現在是預覽，還沒有自己的網址。上線以後，回來這裡複製" : "這個網址只有這台電腦打得開。上線以後，再回來複製一次"}</span></p>` : null}
            <p class="sr-code num" ref=${(x) => { urlBox = x; }}>${url}</p>
            ${framed ? null : html`<div class="sr-acts"><button class="btn btn-soft" type="button" @click=${() => copyText(url, "網址複製好了", urlBox)}>${icon("copy")}複製網址</button>
              <button class="btn btn-plain" type="button" @click=${newKey}>換一組密碼</button></div>
            <p class="sr-p">網址裡那一串是這台手機的密碼，有它才知道是你說的。不要傳給別人；不小心傳出去了，就換一組。</p>`}`)}
          ${Step(4, `把名字改成「${NAME}」`, "點最上面的名字就能改。名字就是你要對 Siri 說的話", html`<div class="sr-phone is-name" aria-hidden="true">${NAME}<i></i></div>`)}
          ${Step(5, `說「嘿 Siri，${NAME}」`, `講完會打開 QBI bot，${me}說給你聽。「以後都…」直接記住；自動執行開著，事情也直接開始`, null)}
        </ol>
        <p class="sr-p">名字照 Apple 的中文說明寫的，還沒在真的手機上一個一個對過。差一兩個字的話，看圖示和位置比較準。</p>
      </section>

      <section class="section part" aria-label="更快的做法">
        ${SectionHead("新的 iPhone，貼一段話就好", { sub: "iOS 27、iPhone 15 Pro 以後的機型" })}
        <p class="sr-p">打開「捷徑」，點「描述捷徑」，貼上這段話，它會自己做好。做完先試講一次。</p>
        <p class="sr-code" ref=${(x) => { spellBox = x; }}>${spell}</p>
        ${framed ? html`<p class="sr-p">上線以後，這段話就能複製</p>` : html`<button class="btn btn-soft" type="button" @click=${() => copyText(spell, "這段話複製好了", spellBox)}>${icon("copy")}複製這段話</button>`}
      </section>

      <section class="section part" aria-label="唸出來"><div class="list">
        <label class="list-row sr-aloud">${Speaker(true, "")}
          <span class="col grow"><b class="t-title">把回答唸出來</b><span class="t-caption t-2">${canSpeak() ? "不用看畫面，也知道它聽懂了沒" : "這裡唸不出聲音，換到手機上就可以"}</span></span>
          <span class="switch"><input type="checkbox" checked=${voice.get().aloud && canSpeak()} disabled=${!canSpeak()} aria-label="把回答唸出來" @change=${(e) => voice.set({ aloud: e.currentTarget.checked })}><i></i></span></label>
      </div></section>

      <section class="section part" aria-label="可以這樣說">
        ${SectionHead("可以這樣說", { sub: "點一句看示範" })}
        <div class="cx-says">${examples().map((x) => Sample(x, () => openVoice({ text: x.text, from: "demo" })))}</div>
      </section>

      <section class="section part" aria-label="App Store 版多了什麼">
        ${SectionHead("App Store 版會多什麼", { sub: "還沒上架。裝好就能說這四句，不用自己做捷徑，也不用打開 QBI bot" })}
        <ul class="list">${SIRI.map((x) => html`<li class="list-row"><span class="col grow"><b class="t-title">「${x.say}」</b><span class="t-caption t-2">${x.does}</span></span></li>`)}</ul>
        <p class="sr-p">${SIRI_LOCKED}</p>
        <p class="sr-p">${SIRI_HARD}</p>
      </section>

      <section class="section part" aria-label="常見問題">
        ${SectionHead("常見問題")}
        <div>${[
          ["麥克風沒反應", "按「改用打字」，再點 iPhone 鍵盤上的麥克風，一樣能用講的。鍵盤上沒有麥克風的話，到「設定」，點「一般」，點「鍵盤」，打開「啟用聽寫」。"],
          ["手機鎖著，Siri 沒有打開", "Siri 會先請你解鎖，才打開畫面。這是 iPhone 的保護。"],
          ["打開來是空的", "多半是還沒開口就結束了。到「聽寫文字」裡，把「停止聆聽」改成「點一下時」，說完自己點一下。"],
          ["打不開，或字變成亂碼", "在「打開 URL」前面，多加一個把文字轉成網址格式的動作，搜尋「URL」找得到。這個動作的中文名字，我們還沒在真的手機上對過。"],
          ["不想喊 Siri", "有動作按鈕的 iPhone：到「設定」，點「動作按鈕」，滑到「捷徑」，點「選擇捷徑」，選「交代事情」。以後按住側邊那顆就能講。"],
          ["會不會錄音", "不會。聲音交給 iPhone 變成文字，QBI bot 只收到文字。"],
          ["跟主畫面圖示打開的不一樣", "捷徑打開的是 Safari 裡的 QBI bot，跟主畫面的那一個，資料和密碼是分開存的。要在 Safari 裡打開這一頁再複製網址，說完才會直接開始。"],
        ].map(([q, a]) => html`<details class="acc"><summary>${q}</summary><div>${a}</div></details>`)}</div>
        <p class="sr-safe">${icon("shield")}<span>不怕別人亂傳：別人傳來的連結沒有你的密碼，只會先給你看，沒有按「照這樣做」，什麼都不會開始。</span></p>
      </section>`,
  });

  function orb() {
    const el = Orb(talk);
    el.setAttribute("aria-label", "試講一次");
    return el;
  }
}
