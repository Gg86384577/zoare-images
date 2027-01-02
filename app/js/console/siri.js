// 調度台 — 「嘿 Siri」：用講的交代有哪幾種方法、現在能用到哪裡、iPhone 的「捷徑」怎麼設定。
// 按鈕的名字照 Apple 繁體中文說明的寫法；沒辦法在真的手機上確認的，畫面上就直說，不亂編。
// 捷徑把說的話送到 /bot/siri/<鑰匙>（伺服器 app-said.js），不用打開 QBI bot。能不能用是現場判斷的：預覽裡沒有網址，標籤會跟著說實話。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { toast } from "../core/sheet.js";
import { SectionHead } from "../core/section.js";
import { copyText } from "../core/copy.js";
import { LIVE } from "../config.js";
import { place } from "../core/place.js";
import { canListen, canSpeak } from "../core/speech.js";
import { isAuto } from "../data/console.js";
import { chiefName } from "../data/crew.js";
import { openVoice, voice, inFrame, Orb, Speaker, Sample, examples } from "./voice.js";
import { SIRI, SIRI_HARD, SIRI_LOCKED } from "./heard.js";

/** 捷徑檔。從主畫面打開的時候，直接點會開出一頁空白、關掉之後整個 app 也變白的；所以指定交給 Safari 下載（x-safari-https，iOS 17 起） */
const FILE = "/media/qbi-siri.shortcut";
const fileAt = (p = place(), at = location) => (p.os === "ios" && p.home && at.protocol === "https:" ? { href: `x-safari-https://${at.host}${FILE}` } : { href: FILE, target: "_blank" });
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

export default async function SiriScreen() {
  const siri = LIVE ? await import("../live/bots.js") : null;
  const framed = inFrame(), mic = canListen() && !framed, me = chiefName(), ready = !!LIVE && !framed;
  let url = ready ? siri?.siriUrl() || "" : "https://上線後的網址/";      // 預覽裡沒有自己的網址：不給複製，免得貼了一個打不開的
  const spell = () => `做一個捷徑，名字叫「${NAME}」。先聽寫我說的話，語言用中文（台灣）。再用 POST 取得 ${url} 的內容，要求內文用 JSON，放一個欄位 text，值是剛剛聽寫的文字。最後把拿到的內容朗讀出來。`;
  let urlBox, spellBox, live = siri;
  const talk = () => openVoice();
  const paintUrl = () => { if (urlBox) urlBox.textContent = url || "正在拿網址…"; if (spellBox) spellBox.textContent = spell(); };
  /** 拿這個捷徑專用的網址。沒有就開一個 */
  const getUrl = async (fresh = false) => {
    try { url = (!fresh && live.siriUrl()) || (await live.siriKey(fresh)); paintUrl(); return true; }
    catch (e) { if (urlBox && !url) urlBox.textContent = e.known ? e.message : "拿不到網址，再打開這一頁試一次。"; else toast(e.known ? e.message : "沒有換成，再按一次試試", { icon: "alert" }); return false; }
  };
  const copyUrl = () => (url ? copyText(url, "網址複製好了", urlBox) : getUrl());
  const newKey = async () => { if (await getUrl(true)) toast("換好了，舊的不能用了。捷徑裡的網址要重新貼一次", { icon: "lock" }); };

  const el = Screen({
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
          ${Way(2, `「嘿 Siri，${NAME}」`, "不用打開 QBI bot，說完 Siri 會回你。下面設定一次就好", ready ? Badge("", "可以設定") : Badge("", "上線後能用"))}
          ${Way(3, "問做到哪、用講的同意", "裝好就能說，不用自己設定", Badge("", "App Store 版才有"))}
        </ol>
        ${LIVE ? null : html`<p class="sr-p">現在 bot 還是示範：說了會排給 bot、看得到它們跑，但不會真的發文、下單、傳訊息。</p>`}
      </section>

      <section class="section part" aria-label="設定步驟">
        ${SectionHead("設定「嘿 Siri」", { sub: "在 iPhone 上照著做一次就好" })}
        <ol class="sr-steps">
          ${Step(1, "複製你的網址", "", html`
            <p class="sr-code num" ref=${(x) => { urlBox = x; }}>${url || "正在拿網址…"}</p>
            ${ready ? html`<div class="sr-acts"><button class="btn btn-soft" type="button" @click=${copyUrl}>${icon("copy")}複製網址</button>
              <button class="btn btn-plain" type="button" @click=${newKey}>換一個網址</button></div>
            <p class="sr-p">這個網址就是鑰匙，有它就能交代事情。不要傳給別人；不小心傳出去了，就換一個。</p>` : html`<p class="notice">${icon("info")}<span>現在是預覽，還沒有自己的網址。上線以後，回來這裡複製</span></p>`}`)}
          ${Step(2, "加入捷徑", "按下面這顆會到 Safari，按「下載」，再點下載好的檔案，iPhone 會打開「捷徑」。點「設定捷徑」", ready ? html`<a class="btn btn-soft" href=${fileAt().href} target=${fileAt().target || "_self"} rel="noopener">${icon("plus")}加入「${NAME}」</a>` : null)}
          ${Step(3, "貼上網址，點「加入捷徑」", "它問你網址的時候，貼上剛剛複製的", null)}
          ${Step(4, `說「嘿 Siri，${NAME}」`, "第一次會問能不能用麥克風、能不能連到 QBI bot，都按允許。講完 Siri 會說收到了。Claude 接好了就馬上去做；還沒接好的先排著，打開 QBI bot 就開始", null)}
        </ol>
        <p class="sr-p">還沒在真的 iPhone 上走過一次。有一步跟你看到的不一樣，截圖給我。</p>
        <details class="acc"><summary>加不進去，自己做一個</summary><div>
        <ol class="sr-steps">
          ${Step(1, "打開「捷徑」，按右上角的 ＋", "", html`<div class="sr-phone is-bar" aria-hidden="true">捷徑${icon("plus")}</div>`)}
          ${Step(2, "加入動作「聽寫文字」", "語言選「中文（台灣）」", Block("mic", "聽寫文字", Slot("中文（台灣）")))}
          ${Step(3, "再加入動作「取得 URL 的內容」", "貼上上面複製的網址", Block("globe", "取得", html`${Slot("這個網址")}${Slot("的內容")}`))}
          ${Step(4, "點那個動作的箭頭，打開更多設定", "「方法」改成 POST。「要求內文」選 JSON，加一個「文字」欄位：左邊打 text，右邊選「聽寫的文字」", html`
            ${Block("sliders", "方法", Slot("POST"))}${Block("copy", "text", Slot("聽寫的文字", "is-var"))}`)}
          ${Step(5, "最後加入動作「朗讀文字」", "選「URL 的內容」，Siri 就會把回答唸給你聽", Block("play", "朗讀", Slot("URL 的內容", "is-var")))}
          ${Step(6, `把名字改成「${NAME}」`, "點最上面的名字就能改。名字就是你要對 Siri 說的話", html`<div class="sr-phone is-name" aria-hidden="true">${NAME}<i></i></div>`)}
          ${Step(7, `說「嘿 Siri，${NAME}」`, "講完 Siri 會說收到了。Claude 接好了就馬上去做；還沒接好的先排著，打開 QBI bot 就開始", null)}
        </ol>
        <p class="sr-p">名字照 Apple 的中文說明寫的，還沒在真的手機上一個一個對過。差一兩個字的話，看圖示和位置比較準。</p>
        </div></details>
      </section>

      <section class="section part" aria-label="更快的做法">
        ${SectionHead("新的 iPhone，貼一段話就好", { sub: "iOS 27、iPhone 15 Pro 以後的機型" })}
        <p class="sr-p">打開「捷徑」，點「描述捷徑」，貼上這段話，它會自己做好。做完先試講一次。</p>
        <p class="sr-code" ref=${(x) => { spellBox = x; }}>${spell()}</p>
        ${!ready ? html`<p class="sr-p">上線以後，這段話就能複製</p>` : html`<button class="btn btn-soft" type="button" @click=${() => copyText(spell(), "這段話複製好了", spellBox)}>${icon("copy")}複製這段話</button>`}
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
          ["Siri 說「收到」，可是沒有動", "「以後都…」、要先問你的、要別的 AI 做的，會等你打開 QBI bot 再開始。Claude 還沒接好的時候也是。"],
          ["第一次說，跳出要不要允許", "iPhone 會問能不能連到 QBI bot，點「永遠允許」，以後就不會再問。"],
          ["Siri 說沒有聽到", "多半是還沒開口就結束了。到「聽寫文字」裡，把「停止聆聽」改成「點一下時」，說完自己點一下。"],
          ["不想喊 Siri", "有動作按鈕的 iPhone：到「設定」，點「動作按鈕」，滑到「捷徑」，點「選擇捷徑」，選「交代事情」。以後按住側邊那顆就能講。"],
          ["會不會錄音", "不會。聲音交給 iPhone 變成文字，QBI bot 只收到文字。"],
          ["以前做的那個會打開 QBI bot", "還能用。照上面的步驟重做一個，就不用再打開了。"],
        ].map(([q, a]) => html`<details class="acc"><summary>${q}</summary><div>${a}</div></details>`)}</div>
        <p class="sr-safe">${icon("shield")}<span>會花錢的、要傳給很多人的、收不回來的，用講的只會先記下來，打開 QBI bot 看過再按才會做。</span></p>
      </section>`,
  });
  if (ready) { if (!url) getUrl(); }
  return el;

  function orb() {
    const el = Orb(talk);
    el.setAttribute("aria-label", "試講一次");
    return el;
  }
}
