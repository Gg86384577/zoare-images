// 客人版 — 分享這個商品。每個商品都有自己的連結（/app/?p=代號，見 data/startlink.js）：
// 丟到 LINE、社群，對方點開就是這個商品，可以直接下單；還沒登入的會先請他用 LINE 登入，登入完回到這個商品。
// 分享出去的字只有品名和連結，不寫價格（批發的價格看會員等級；代購大家同價，但價格會調，也不寫）。
// 預覽版沒有伺服器：網址是示範的（.example 不會連到誰）。

import { LIVE } from "../config.js";
import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { openSheet, toast } from "../core/sheet.js";
import { copyText } from "../core/copy.js";
import { itemLink, shareText, lineShareUrl } from "../data/startlink.js";

const DEMO_URL = "https://zoare-shop.example";      // 示範網址：.example 是保留給範例用的

/** 這個商品的連結：正式版是真的網址，預覽版是示範的 */
export const linkOfItem = (item) => itemLink(LIVE ? LIVE.base || location.origin : DEMO_URL, item.id);

export function openItemShare(item) {
  const real = !!LIVE, url = linkOfItem(item), text = shareText(item.name, url);
  let box;
  const canShare = real && typeof navigator.share === "function";
  const viaLine = (e) => { if (real) return; e.preventDefault(); toast("示範網址不能傳。正式版會打開 LINE，讓你選要傳給誰", { icon: "eye", ms: 3800 }); };
  const more = () => { try { navigator.share({ title: item.name, text: item.name, url }).catch(() => {}); } catch { copyText(text, "品名和連結複製好了", box); } };
  return openSheet({
    title: "分享這個商品",
    className: "share-sheet",
    body: html`<div class="col g4">
      <p class="t-body clamp-2">${item.name}</p>
      <div class="soft-box col g3">
        <span class="share-url num" ref=${(x) => { box = x; }}>${url}</span>
        <span class="t-caption t-2">${real ? "對方點開就是這個商品，可以直接下單。還沒登入的，會先請他用 LINE 登入。" : "這是示範網址，還不能打開。正式版這裡會是真的連結，對方點開就是這個商品。"}</span>
      </div>
    </div>`,
    foot: html`<div class="col g3 grow share-foot">
      <button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => copyText(url, real ? "連結複製好了" : "示範網址複製好了（還不能打開）", box)}>${icon("copy")}複製連結</button>
      <div class="row g3">
        <a class="btn btn-line grow" href=${lineShareUrl(text)} target="_blank" rel="noopener" @click=${viaLine}>${icon("chat")}傳到 LINE</a>
        ${canShare ? html`<button class="btn btn-ghost grow" type="button" @click=${more}>${icon("share")}其他方式</button>` : null}
      </div>
    </div>`,
  });
}

/** 商品頁右上角那一顆 */
export const ShareButton = (item) => html`<button class="icon-btn" type="button" aria-label=${`分享：${item.name}`} @click=${() => openItemShare(item)}>${icon("share")}</button>`;
