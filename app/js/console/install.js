// QBI bot — 裝到手機（畫面在 core/getapp.js）
import { InstallScreen, InstallRow } from "../core/getapp.js";
import { OUT } from "../core/landing.js";
import { PushRow } from "../core/push.js";
import { nav } from "../core/app.js";
import { LIVE } from "../config.js";

const NAME = "QBI bot", IMG = "media/icon-desk-192.png";

export default async function Install({ params }) {
  const live = LIVE ? await import("../live/office.js") : null;
  const link = ({ moved = false } = {}) => { const q = new URLSearchParams({ t: live.key(), go: "install", ...(moved ? { b: "1" } : {}), [OUT]: "1" }); return `${LIVE.base || location.origin}/desk/?${q}`; };
  return InstallScreen({ params, name: NAME, img: IMG, live: !!live, brings: "交代過的事、規矩、記憶", link: live ? link : () => "", pack: live ? () => live.bag.pack() : async () => false });
}
/** 別的頁面上的那一列 */
export const DeskInstall = (onClose) => InstallRow({ name: NAME, img: IMG, go: () => nav.push("install"), onClose });
/** 還沒打開手機通知的那一列 */
export const DeskPush = (onClose) => PushRow({ img: IMG, text: "要你決定、做好了、客人找你，馬上知道", onClose });
