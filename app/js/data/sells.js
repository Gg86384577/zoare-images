// 這個 app 裡賣不賣會員方案、開團素材包。
// 網頁版一直賣。iPhone 版（放在 App Store 的）先不賣：Apple 規定 app 裡開功能、賣數位內容要走它的付款，也不能寫「去哪裡買」。
// 要不要賣是手機那邊的設定（native/ios 專案的 ZO_PLANS → 大腦的 conf.plans）；網頁版沒有這個設定，就是賣。
//
// 不賣的時候：已經是會員的照樣用自己的價格、門檻、運費券、購物金、商城；月費、別的等級有什麼好處、買方案的按鈕都不出現。
// 每一句話還是放在原本的地方（shop/cart.js、checkout.js、me.js、help.js、seller/gate.js…），那裡自己問 sells() 要寫哪一種。
export const sells = () => globalThis.ZO_CONF?.plans !== false;

/** 這一句在叫人買方案嗎：月費、會員方案、素材包、加入／升級／續約會員 */
const PITCH = /月費|會員方案|素材包|續約|(?:加入|成為|升級|恢復|續|買)[^。！？!?，、\n]{0,8}(?:會員|VIP)|[\d,]+ ?元? ?[／/] ?月/;
export const pitchy = (text) => PITCH.test(text || "");
/**
 * 伺服器寫好的字（通知、下單被擋的原因）：不賣方案的 app 把叫人買的那幾句拿掉，其他一個字都不動。
 * 整段都是就回空字串，看的那一頁自己決定要不要換成別句。
 */
export function plain(text) {
  const s = String(text || "");
  if (sells() || !pitchy(s)) return s;
  return (s.match(/[^。！？!?～\n]*[。！？!?～\n]+|[^。！？!?～\n]+$/g) || []).filter((x) => !pitchy(x)).join("").replace(/\n{3,}/g, "\n\n").trim();
}
