// 我的商城 —「搬過來」：他在另一支手機（或 LINE、瀏覽器）打包好的商城，拿到這支手機。
// 還沒開店的那一頁、「客人現在看到的是另一份商城」那一塊，都用這一支。
import { confirmSheet, toast } from "../core/sheet.js";
import { seller } from "../data/seller.js";

/** 回傳 true＝搬好了。這支手機上已經有一家的，先問過他才換掉 */
export async function moveIn() {
  const say = (text, icon) => toast(text, { icon, ms: 4200 });
  try {
    const put = await (await import("../live/shop.js")).moveHere(), had = seller.get().store.name;
    if (!put) { say("還沒收到。先到那邊的「商城設定」按「搬到別支手機」，過一分鐘再試", "hourglass"); return false; }
    if (had && !(await confirmSheet({ title: "換成搬過來的那一份？", text: `這支手機上的「${had}」會整個換掉：商品、售價、裝潢和喊單。換掉之後不能復原。`, yes: "換掉", no: "先留著" }))) return false;
    say(put(!!had), "check");
    return true;
  } catch (err) { say(err.name === "QuotaExceededError" ? "這裡放不下，先留在原本那邊" : "現在連不上，等一下再試一次", "alert"); return false; }
}
