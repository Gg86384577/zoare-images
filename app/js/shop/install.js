// 客人版 — 裝到手機（畫面在 core/getapp.js）
import { InstallScreen, InstallRow } from "../core/getapp.js";
import { nav } from "../core/app.js";
import { isLive, canMall } from "../data/session.js";

const NAME = "ZOARÉ", IMG = "media/icon-shop-192.png";

export default async function Install({ params }) {
  const live = isLive() ? await import("../live/shop.js") : null;
  return InstallScreen({ params, name: NAME, img: IMG, live: !!live, brings: canMall() ? "購物車、收藏、我的商城" : "購物車、收藏",
    link: live ? live.homeLink : () => "", again: live ? !live.carries() : false, pack: live ? () => live.bag.pack() : async () => false,
    droid: async () => (await fetch("/app/android.json")).ok });
}
/** 別的頁面上的那一列 */
export const ShopInstall = (onClose) => InstallRow({ name: NAME, img: IMG, go: () => nav.push("install"), onClose });
