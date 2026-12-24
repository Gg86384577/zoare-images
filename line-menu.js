// LINE 官方帳號下面的圖文選單：上面三格（IP批發｜女裝批發｜各國代購）要開哪裡
//
// 現在三格開的是舊的商城（/shop、/women、/daigou）。新的 app 上線、老闆確認之後，
// 老闆在 LINE 傳「選單接新商城」，三格就改開新 app 的那一區（/app/?z=jp、?z=women、?z=daigou）；
// 傳「選單接舊商城」就換回來。沒傳之前，什麼都不會變。

export const MENU_ZONES = [["IP批發", "jp", "/shop"], ["女裝批發", "women", "/women"], ["各國代購", "daigou", "/daigou"]];

/** 三格的名字和網址。app＝true 開新 app 的三區；false 開舊商城 */
export const menuLinks = (base, app) => MENU_ZONES.map(([label, zone, old]) => ({ label, uri: base + (app ? `/app/?z=${zone}` : old) }));

/** 選單現在應該是哪一版（存在 menuver；跟這個不一樣，排程才會重建選單）。沒切到新 app 的時候就是原本的版本，所以程式更新之後選單不會被重建 */
export const menuVersion = (ver, app) => ver + (app ? "+app" : "");

/** 老闆的指令：「選單接新商城」「選單接舊商城」→ true／false；不是這個指令回 null */
export function menuSwitch(text) {
  const m = /^#?選單接(新|舊)商城$/.exec(String(text || "").replace(/\s+/g, ""));
  return m ? m[1] === "新" : null;
}
