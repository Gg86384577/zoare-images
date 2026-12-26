// 大腦跟 Swift 之間的窗口。Swift 只會叫這幾個（一律字串進、字串出）：
//   ZO_VIEW(名字, 參數)          這一頁現在要顯示什麼 → JSON；沒有這一頁、算錯了回 { "!": "說明" }
//   ZO_ACT(編號, 名字, 參數)     做一件事（加入購物車、送出訂單…）；做完叫 NATIVE.done(編號, 結果, 錯誤)
//   ZO_BOOT(編號, 參數)          打開 app 時做的事，做完一樣叫 done
//   ZO_STAND(在哪一頁)           Swift 換了一頁
// 資料一有變就 emit("changed")：同一口氣改好幾樣只說一次，Swift 收到再把看得到的那幾頁重新要一次。

import { standOn, onRestart } from "./shim/app.js";
import { toastTap } from "./shim/sheet.js";
import { plain } from "../../app/js/data/sells.js";

const N = globalThis.NATIVE;
const parse = (s) => (s ? JSON.parse(s) : {});
/** 給客人看的錯誤：我們自己丟的都是中文的一句話；程式出錯的英文不給人看，記下來就好。不賣方案的 app 把伺服器叫人買方案的那幾句拿掉（data/sells.js） */
export const sayOf = (e) => (/[\u4e00-\u9fff]/.test(e?.message || "") && plain(e.message)) || "沒有成功，請再試一次。";

export function host({ views, acts, boot, stores }) {
  let told = false;
  const changed = () => { if (told) return; told = true; Promise.resolve().then(() => { told = false; N.emit("changed", "{}"); }); };
  for (const s of stores) s.subscribe(changed);

  const later = (id, fn) => {
    Promise.resolve().then(fn).then((r) => N.done(id, JSON.stringify(r ?? null), null), (e) => {
      if (!e?.known && !/[\u4e00-\u9fff]/.test(e?.message || "")) console.error(e);
      N.done(id, null, sayOf(e));
    });
  };
  globalThis.ZO_VIEW = (name, args) => {
    try {
      const fn = Object.hasOwn(views, name) ? views[name] : null;
      if (!fn) throw new Error(`沒有這一頁：${name}`);
      return JSON.stringify(fn(parse(args)) ?? null);
    } catch (e) { console.error(name, e); return JSON.stringify({ "!": sayOf(e) }); }
  };
  globalThis.ZO_ACT = (id, name, args) => later(id, () => {
    const fn = Object.hasOwn(acts, name) ? acts[name] : name === "toastTap" ? ({ id: t }) => toastTap(t) : null;
    if (!fn) throw new Error(`沒有這個動作：${name}`);
    return fn(parse(args));
  });
  globalThis.ZO_BOOT = (id, args) => later(id, () => boot(parse(args)));
  globalThis.ZO_STAND = (json) => standOn(parse(json));
  onRestart(() => N.emit("restart", "{}"));
  globalThis.ZO_CHANGED = changed;
}
