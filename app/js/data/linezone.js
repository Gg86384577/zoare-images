// 官方 LINE 的三區（老闆 12/24：LINE 官方一樣分三區）
// app 裡「用 LINE 問」幫客人寫好的話，最前面帶著是從哪一區問的：【IP批發】【女裝批發】【各國代購】。
// 官方 LINE 的機器人看到就知道是批發還是代購，不用再問一次（伺服器 line-guard.js 的 zoneTag 認的是同一組字，測試會對）。
// 名字、順序跟 LINE 選單上面那一排、app 最上面的三個分頁一樣。

export const LINE_ZONES = [["jp", "IP批發"], ["women", "女裝批發"], ["daigou", "各國代購"]];
const NAME = new Map(LINE_ZONES);
const MARK = /^\s*【\s*(?:IP批發|女裝批發|各國代購)\s*】\s*/;

/** 商品、訂單是哪一區（沒寫、或寫了別的，都算 IP批發） */
export const zoneOfLine = (line) => (NAME.has(line) ? line : "jp");

/** 這一區的記號，例如【女裝批發】；不是三區之一就是空的 */
export const zoneMark = (zone) => (NAME.has(zone) ? `【${NAME.get(zone)}】` : "");

/** 話的最前面加上這一區的記號；原本已經有記號就換成這一區的。沒有指定哪一區 → 原樣 */
export function zoneSay(zone, text = "") {
  const mark = zoneMark(zone), s = String(text == null ? "" : text);
  return mark ? mark + s.replace(MARK, "") : s;
}
