// 衣服的顏色：店裡寫的顏色名字 → 畫面上的小色點。沒見過的名字看最後一個字（「霧霾藍」→ 藍），都認不出來就不畫，只寫字。
const HEX = {
  黑: "#1d1c1c", 白: "#ffffff", 本白: "#f4f0e6", 米白: "#f1e9d9", 象牙白: "#f3ecdc", 奶白: "#f5efe2", 米: "#e9ddc6", 米杏: "#e4d0b4", 杏: "#e6cfae", 卡其: "#b89c74", 駝: "#b48a5c",
  咖啡: "#6d4c35", 咖: "#6d4c35", 棕: "#7a5335", 深棕: "#493224", 巧克力色: "#4a2d23", 灰: "#909195", 淺灰: "#c9cacd", 中灰: "#9b9b9e", 銀灰: "#c4c7cb", 深灰: "#56575b", 炭灰: "#3d3e41",
  藍: "#40608f", 淺藍: "#b9cfe3", 淡藍: "#b9cfe3", 深藍: "#24375c", 藏藍: "#1f2c4a", 藏青: "#1d2943", 綠: "#4f6b4a", 軍綠: "#5b6045", 墨綠: "#26392f", 粉: "#ebbabf", 紅: "#a83232", 酒紅: "#5c1a26",
  紫: "#7c6496", 黃: "#e2bd57", 橘: "#d27a3e",
};
const TAIL = /[黑白米杏駝咖棕灰藍綠粉紅紫黃橘]/g;

/** 一個顏色名字的色碼：「淺藍身深藍袖」兩個顏色各半。認不出來是 "" */
export function clothHex(name) {
  const s = String(name || "").replace(/色$/, ""), two = /^(.+)身(.+)袖$/.exec(s);
  if (two) { const [a, b] = [clothHex(two[1]), clothHex(two[2])]; return a && b ? `linear-gradient(90deg, ${a} 50%, ${b} 50%)` : a || b; }
  return HEX[s] || HEX[name] || HEX[(s.match(TAIL) || []).pop()] || "";
}

/** 商品卡上的色點：最多四個；再多就放前三個，後面寫「＋3 色」。{ dots: [色碼], more } */
export function clothDots(colors = []) {
  const list = colors.map(clothHex), n = colors.length > 4 ? 3 : colors.length;
  return list.slice(0, n).every(Boolean) ? { dots: list.slice(0, n), more: colors.length - n } : { dots: [], more: colors.length };
}
