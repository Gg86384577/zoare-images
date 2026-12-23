// 我自己的商品（製作中）
import { html } from "../core/dom.js";
import { Screen } from "../core/app.js";
export default function OwnItemScreen() {
  return Screen({ title: "我自己的商品", back: true, body: html`<p class="section t-body t-2">這一頁還在做。</p>` });
}
