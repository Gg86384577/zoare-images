// ZOARÉ app — 游標看守：用旁白（VoiceOver）、鍵盤的人，點完不會被丟回整頁最上面。
//
// 很多按鈕點下去，那一塊會重畫，按鈕其實換成了新的一顆（選顏色、選尺寸、篩選…）；舊的不見了，瀏覽器就把游標丟回最上面，
// 旁白的人要從頭滑一次。這裡記住游標停在哪一顆，舊的被拿掉時，停到新的那一顆。
// 一個地方管全部的畫面，畫面重畫的時候不用自己記得：
//   watchFocus(root)      → start.js 叫一次就好：畫面、面板裡面的重畫都會接手
//   markFocus()           → 記住現在停在哪；換整個畫面、關面板的時候，用 backTo 停回去（app.js、sheet.js）
//   backTo(mark, screen)  → 停回那一顆；screen＝整個畫面換成新的了，到這個新畫面裡找。停好了回 true
//   standAt(box)          → 停在那一塊的標題上
// 打字的格子不管：重畫了鍵盤本來就會收，要留著打字的畫面自己有處理。

const CAN = 'button, a[href], select, input[type="checkbox"], input[type="radio"], input[type="range"], [tabindex="0"]';
/** 畫面、面板的外殼：裡面整個不見了是換頁、關面板，不是重畫 */
const WALL = "#device, .stack, .sheet-host, .toast-host";
/** 按下去之後多久以內的重畫才接手（毫秒）。隔了很久自己更新的（倒數、工作進度），旁白可能已經在唸別的地方，不能把他拉回來 */
const SOON = 1500;

const nameOf = (el) => (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim();
/** 哪一種按鈕：標籤＋樣式，「選到了」「正在動」這種狀態不算 */
const kindOf = (el) => `${el.tagName}.${[...el.classList].filter((c) => !/^(is|fx|has)-/.test(c)).sort().join(".")}`;
const alikeIn = (box, kind) => [...box.querySelectorAll(CAN)].filter((x) => kindOf(x) === kind);
const moveTo = (el) => { el.focus({ preventScroll: true }); return document.activeElement === el; };

/** 記住現在停在哪一顆：是哪一種、叫什麼，還有往外每一層裡排第幾。沒有停在按鈕上回 null */
export function markFocus(el = document.activeElement) {
  const top = el?.matches?.(CAN) && el.closest("#device");
  if (!top) return null;
  const kind = kindOf(el), name = nameOf(el), alike = alikeIn(top, kind), twins = alike.filter((x) => nameOf(x) === name);
  const nth = (list, box) => list.indexOf(el) - list.findIndex((x) => box.contains(x));
  const up = [];
  for (let box = el.parentElement; box && top.contains(box); box = box.parentElement) up.push({ box, nth: nth(alike, box), twin: nth(twins, box) });
  return { el, id: el.id, kind, name, up };
}

/** 停在那一塊的標題上（沒有標題就停在那一塊）。標題按了不會怎樣；停在別的按鈕上，連按兩下就按錯了 */
export function standAt(box) {
  return [box.querySelector("h1, h2, h3"), box].some((t) => {
    if (!t) return false;
    if (!t.hasAttribute("tabindex")) {
      t.tabIndex = -1;
      t.dataset.stand = "";                                       // 不用畫框（css/base.css），離開就恢復原狀
      t.addEventListener("blur", () => { t.removeAttribute("tabindex"); delete t.dataset.stand; }, { once: true });
    }
    return moveTo(t);
  });
}

/**
 * 停回去：先找同一個 id，再找同一種、同名字的，最後找同一種、同樣排第幾的（字變了：「大小」→「10 公分內」）。
 * 沒有這一顆了（那一列拿掉了、按到底變灰了）：停在那一塊的標題
 */
export function backTo(mark, screen) {
  const at = screen ? mark?.up.find((x) => x.box.classList.contains("screen")) : mark?.up.find((x) => x.box.isConnected);
  if (!at || (!screen && at.box.matches(WALL))) return false;
  const box = screen || at.box, alike = alikeIn(box, mark.kind);
  const to = (mark.id && alike.find((x) => x.id === mark.id)) || alike.filter((x) => nameOf(x) === mark.name)[at.twin] || alike[at.nth];
  return (!!to && !to.disabled && moveTo(to)) || standAt((to || box).closest("li, section, .section, .sheet, .screen") || box);
}

const lost = () => !document.activeElement || document.activeElement === document.body;

/** 看著整個 app：停在哪一顆隨時記著；按了之後那一顆被拿掉、又沒有人接手，就停到新的那一顆 */
export function watchFocus(root) {
  if (!root || typeof MutationObserver !== "function") return;
  let mark = null, pressed = -SOON;
  const note = () => { if (!lost()) mark = markFocus(); };
  const press = () => { pressed = performance.now(); note(); };          // 按下去的那一刻再記一次：旁邊的東西可能已經變了
  root.addEventListener("focusin", note);
  for (const type of ["click", "change"]) root.addEventListener(type, press, true);
  // 自己點旁邊空白的地方離開（那一顆還在）：不用再幫他記
  root.addEventListener("focusout", () => queueMicrotask(() => { if (lost() && mark?.el.isConnected) mark = null; }));
  new MutationObserver(() => {
    if (!mark || mark.el.isConnected) return;
    const m = mark;
    mark = null;
    if (lost() && performance.now() - pressed < SOON) backTo(m);
  }).observe(root, { childList: true, subtree: true });
}
