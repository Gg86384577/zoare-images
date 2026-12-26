// ZOARÉ app — 快捲到的圖先載好
//
//   near(捲動的那一層)      → 裡面的圖（loading="lazy"）離畫面還有 700px 就開始載；之後才加進來的圖也算
//
// 瀏覽器自己的「看得到才載」只認得整個網頁在捲。這個 app 是畫面裡面自己捲（.screen-scroll、面板），
// 瀏覽器會等圖露出來才開始載，捲快一點就看到一格一格空白，商品的網點影子也會慢半拍。

const lazy = (n) => (n.nodeType !== 1 ? [] : [...(n.matches('img[loading="lazy"]') ? [n] : []), ...n.querySelectorAll('img[loading="lazy"]')]);

export function near(box, ahead = 700) {
  if (typeof IntersectionObserver !== "function" || typeof MutationObserver !== "function") return;
  const eye = new IntersectionObserver((list) => {
    for (const e of list) if (e.isIntersecting) { eye.unobserve(e.target); e.target.loading = "eager"; }
  }, { root: box, rootMargin: `${ahead}px 300px`, scrollMargin: "300px" });      // scrollMargin：橫著滑的那幾排，下一個也先載（看不懂的瀏覽器會略過）
  const take = (n) => { for (const i of lazy(n)) eye.observe(i); };
  take(box);
  new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) take(n); }).observe(box, { childList: true, subtree: true });
}
