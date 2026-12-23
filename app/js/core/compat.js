// 舊一點的 iPhone（iOS 15.0–15.3）還沒有的東西，補上。兩個 app 的入口（main-shop.js、main-desk.js）都第一個載入它，其他檔案才放心用。
// 現在只有一個：xs.at(-1)（拿最後一個）。沒有的話整個畫面會開不起來，不是只有醜一點。
for (const C of [Array, String]) {
  if (!C.prototype.at) {
    Object.defineProperty(C.prototype, "at", { configurable: true, writable: true,
      value(n) { let i = Math.trunc(n) || 0; if (i < 0) i += this.length; return i < 0 || i >= this.length ? undefined : this[i]; } });
  }
}
