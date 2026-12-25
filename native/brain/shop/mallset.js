// 商城設定：營業開關、店名、LINE ID、介紹、結單時間、取貨運費、各平台手續費、守則、換手機、清掉重來。
// 規則和字是網頁版那一份（app/js/seller/mallset.js）。改了就存。
import { nt } from "../../../app/js/core/format.js";
import { isLive } from "../../../app/js/data/session.js";
import { LIMIT, seller, setDeadline, setPickup, updateStore } from "../../../app/js/data/seller.js";
import { RULES, feeLine, openSay, restartMall, restartSay } from "../../../app/js/seller/mallset.js";
import { tellNow } from "../../../app/js/seller/kit.js";
import { plat } from "./mallkit.js";

export function mallset() {
  const s = seller.get(), say = openSay(!!s.store.open), live = isLive();
  return {
    has: !!s.store.name, open: !!s.store.open, word: say.word, text: say.text, name: s.store.name || "", lineId: s.store.lineId || "", intro: s.store.intro || "", deadline: s.deadlineText || "",
    max: { name: LIMIT.name, lineId: LIMIT.lineId, intro: LIMIT.intro, deadline: LIMIT.deadline },
    pickups: s.pickups.map((p) => ({ id: p.id, name: p.name, note: p.id === "meet" ? "通常不收運費" : "跟客人收的運費", on: !!p.on, fee: p.fee, say: nt(p.fee) })),
    plats: s.platforms.map((p) => ({ plat: plat(p), say: p.on ? feeLine(p) : "沒在賣" })), rules: RULES,
    move: "商城、購物車、收藏一起打包，放在雲端三天，搬好就刪掉。", reset: live ? "清掉商城，重新開店" : "重新體驗開店", ask: { ...restartSay(live), yes: "清掉重來", no: "先留著" }, busy: live ? "正在收最後的單、關掉連結…" : "",
    foot: live ? "商城的資料存在這支手機裡。換手機、刪掉 app 之前，先按上面的「搬到別支手機」。" : "示範版：商城資料只存在這台裝置。",
  };
}
const LABEL = { name: "店名", lineId: "LINE ID", intro: "商城介紹" };
export const mallsetActs = {
  setOpen: ({ on }) => { updateStore({ open: !!on }); tellNow(!!on); return { on: !!on, text: openSay(!!on).done }; },
  /** 店名、LINE ID、介紹：店名不能空，空的就放回原本的 */
  storeText: ({ key, text = "" }) => {
    if (!Object.hasOwn(LABEL, key)) return { ok: false, text: "" };
    const v = text.trim().slice(0, LIMIT[key]), was = seller.get().store[key] || "";
    if (key === "name" && !v) return { ok: false, text: "店名不能空白，已經幫你放回原本的名字。" };
    if (v === was) return { ok: true, text: "" };
    updateStore({ [key]: v });
    return { ok: true, text: `${LABEL[key]}存好了` };
  },
  roundEnd: ({ text = "" }) => { const v = text.trim().slice(0, LIMIT.deadline); if (v === (seller.get().deadlineText || "")) return { ok: true, text: "" }; setDeadline(v); return { ok: true, text: "結單時間存好了" }; },
  pickup: ({ id, on, fee }) => { setPickup(id, on === undefined ? { fee } : { on: !!on }); return null; },
  /** 換手機：整包放上雲端 */
  moveOut: async () => {
    if (!isLive()) return { ok: false, text: "這是預覽，正式上線後才能搬" };
    const { mallBag } = await import("../../../app/js/live/shop.js");
    try { await mallBag.pack(true); } catch (e) { return { ok: false, text: e.known ? e.message : "現在連不上，等一下再試一次。" }; }
    return { ok: true, text: "打包好了，放三天。用新手機登入，打開「我的商城」，按「搬過來」。" };
  },
  /** 清掉重來（正式版會先把最後的單收完、把連結關掉） */
  mallReset: async () => {
    try { await restartMall(); } catch (e) { return { ok: false, text: e.known ? e.message : "沒有清成功，等一下再試一次。" }; }
    return { ok: true, text: "清掉了，重新幫商城取個名字吧" };
  },
};
