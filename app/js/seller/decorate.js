// 裝潢我的商城（製作中）
import { html } from "../core/dom.js";
import { Screen } from "../core/app.js";
export default function DecorateScreen() {
  return Screen({ title: "裝潢我的商城", back: true, body: html`<p class="section t-body t-2">這一頁還在做。</p>` });
}
