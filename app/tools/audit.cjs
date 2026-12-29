// ZOARÉ app — 畫面檢查工具（用量的，不用猜的）
// 打開真正的畫面，量：文字對比、可點的東西有沒有 44px、有沒有左右捲、主要按鈕是不是只有一顆、
// 商品卡上價格是不是最大最粗、一個區塊幾種字級、圖有沒有破、有沒有出現不能給客人看的字、
// 打字或跳到某一格的時候，外面的框會不會被推走（推走了，畫面下面會留一塊白）。
//
// 用法（先把 app 用任何靜態伺服器跑在 8787）：
//   node app/tools/audit.cjs --all=shop            客人版每個畫面走一遍
//   node app/tools/audit.cjs --all=seller          我的商城
//   node app/tools/audit.cjs --all=console         調度台
//   node app/tools/audit.cjs --all=office          調度台裡的後台（訂單、叫貨、寄貨…）
//   node app/tools/audit.cjs --app=shop --route=product --params='{"id":"p001"}'
//   node app/tools/audit.cjs --app=console --tab=tree --w=360 --h=740
//   其他：--js="在畫面裡先跑的程式" --shots=存截圖的資料夾 --json --port=8787 --accent=mint|honey|c:95:vivid…（換一個顏色再量；調度台量的是調度台的顏色）
// 對比是從截圖的實際像素量的（玻璃、漸層、底圖都算得到）：一般字要 4.5:1，大字（24px 以上，或 18.66px 以上的粗體）要 3:1。

const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const opt = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)(?:=(.*))?$/s.exec(a); return m ? [m[1], m[2] ?? true] : [a, true]; }));
const PORT = opt.port || 8787;
const W = +(opt.w || 390), H = +(opt.h || 844);

// 每個畫面要帶什麼參數（要用到資料的，就在畫面裡現查）。
// act＝畫面打開之後再做的動作（點開面板之類的），做完才量：["click", 選擇器]｜["fill", 選擇器, 字]｜["wait", 毫秒]｜["js", 程式]
const TOP = "#device .stack > .screen:last-child ";
const PICK = ["js", "document.querySelectorAll('.sheet .store-choice').forEach((r) => r.querySelector('.store-cat').click())"];   // 商品面板上每一種款式先選第一個
const ROUTES = {
  shop: [
    { tab: "home" }, { tab: "home", js: "S.setLine('daigou')", name: "home-代購" }, { tab: "home", js: "S.setLine('women')", name: "home-女裝" },
    { tab: "browse", js: "S.setLine('jp')" },
    { route: "product", params: "({ id: C.listItems({ line: 'jp' }).find((i) => i.small)?.id || 'p001' })" },
    { route: "product", params: "({ id: C.clearance()[0].id })", name: "product-跳樓大拍賣" },
    { route: "dproduct", params: "({ id: 'd01' })" }, { route: "dproduct", params: "({ id: 'd02' })", name: "dproduct-自己買" }, { route: "dproduct", params: "({ id: 'd04' })", name: "dproduct-還沒開放" },
    { route: "wproduct", params: "({ id: C.listItems({ line: 'women' }).find((i) => !i.quote).id })" },
    { route: "wproduct", params: "({ id: C.listItems({ line: 'women' }).find((i) => i.quote).id })", name: "wproduct-私訊報價" },
    // 尺寸規格：照實放的、要用硬幣比的小東西、尺寸表、只有容量的、沒尺寸的
    { route: "product", params: "({ id: C.listItems({ line: 'jp' }).find((i) => Z.sizeOf(i) && Z.longest(Z.sizeOf(i)) > 14).id })", name: "product-有尺寸" },
    { route: "product", params: "({ id: C.listItems({ line: 'jp' }).find((i) => Z.sizeOf(i) && Z.longest(Z.sizeOf(i)) > 0 && Z.longest(Z.sizeOf(i)) <= 7).id })", name: "product-小東西" },
    { route: "product", params: "({ id: C.listItems({ line: 'jp' }).find((i) => !Z.sizeOf(i) && !i.clr).id })", name: "product-沒尺寸" },
    { route: "wproduct", params: "({ id: C.listItems({ line: 'women' }).find((i) => Z.chartOf(i)).id })", name: "wproduct-尺寸表" },
    { route: "dproduct", params: "({ id: C.listItems({ line: 'daigou' }).find((i) => Z.specRows(i).length)?.id || 'd05' })", name: "dproduct-容量" },
    { tab: "browse", js: "S.setLine('women')", name: "browse-女裝" }, { tab: "browse", js: "S.setLine('daigou')", name: "browse-代購" },
    { tab: "browse", js: "S.setLine('jp')", name: "browse-篩選", act: [["click", TOP + ".bw-siftb"]] },
    { tab: "browse", js: "S.setLine('women')", name: "browse-怎麼排", act: [["click", TOP + ".bw-sort"]] },
    { tab: "browse", js: "S.setLine('jp')", name: "browse-找不到", act: [["fill", TOP + ".bw-find input", "沒有這種東西"], ["wait", 500]] },
    { route: "wproduct", params: "({ id: C.listItems({ line: 'women' }).find((i) => !i.quote && i.colors.length > 1 && i.sizes.length > 1).id })", name: "wproduct-選好了", act: [["click", TOP + ".wp-cell"], ["click", TOP + ".wp-cell"], ["wait", 400]] },
    { route: "pools" }, { route: "help" },
    { tab: "cart", name: "cart-空的", js: "S.cartClear()" },
    { tab: "cart", js: "S.setLine('jp'); S.cartClear(); for (const i of C.listItems({ line: 'jp' }).filter((x) => !x.clr).slice(0, 3)) S.cartAdd(i.id, i.unit)" },
    { route: "checkout", params: "({ line: 'jp' })", js: "S.setTier('vip'); S.cartClear(); for (const i of C.listItems({ line: 'jp' }).filter((x) => !x.clr).slice(0, 3)) S.cartAdd(i.id, i.unit)" },
    { route: "paid", params: "({ id: S.listOrders({ status: '待付款' })[0].id })" },
    { route: "orders" },
    { route: "order", params: "({ id: S.listOrders({ status: '已到貨' })[0].id })" },
    { route: "order", params: "({ id: S.listOrders({ status: '已付款' })[0].id })", name: "order-湊單中" },
    { route: "checkout", params: "({ line: 'daigou' })", js: "S.cartAdd('d01', 1, { variant: C.getItem('d01').dg.variants[0].id, mode: 'buy' })", name: "checkout-代購" },
    { route: "order", params: "({ id: S.listOrders({ status: '已到貨' }).find((o) => o.line === 'daigou').id })", name: "order-補運費" },
    { route: "order", params: "({ id: S.listOrders({ line: 'women' })[0].id })", name: "order-女裝" },
    { tab: "me" }, { route: "member" }, { route: "login" },
    { route: "install", name: "install-iPhone" }, { route: "install", name: "install-安卓", act: [["click", TOP + "[data-os=android]"]] }, { route: "signed" },
    // 許願（先問數量、時間）、把商品分享出去、用 LINE 找我們（分三區）
    { route: "wish", params: "({ tab: 'new' })", name: "wish-表單" },
    { route: "wish", params: "({ tab: 'new' })", name: "wish-沒填就送", act: [["click", TOP + ".cta-bar .btn-primary"]] },
    { route: "wish", params: "({ tab: 'mine' })", name: "wish-我的許願" },
    { route: "wish", params: "({ tab: 'mine' })", name: "wish-用LINE說要訂", act: [["click", TOP + ".ws-card .btn-soft:has-text('LINE')"]] },
    { route: "product", params: "({ id: 'p001' })", name: "product-分享", act: [["click", TOP + "[aria-label^='分享：']"]] },
    { route: "help", name: "help-LINE三區", act: [["click", TOP + "button:has-text('用 LINE 找我們')"]] },
    { tab: "me", name: "me-客服LINE", act: [["click", TOP + ".list-row:has-text('客服 LINE')"]] },
    // 三種登入：用 Google 來的（沒有 LINE 可以通知，「我的」最上面有通知）、以前用 LINE 買過嗎、登入方式、刪除帳號
    { tab: "me", name: "me-有通知", js: "(await import('/js/shop/who.js')).demoSign('google')" },
    { tab: "me", name: "me-全部通知", js: "(await import('/js/shop/who.js')).demoSign('google')", act: [["click", TOP + "[data-set=notes]"]] },
    { tab: "me", name: "me-登入方式", act: [["click", TOP + "[data-set=ways]"]] },
    { tab: "me", name: "me-刪除帳號", act: [["click", TOP + "[data-set=gone]"], ["click", ".sheet-foot .btn-soft"]] },
    { tab: "home", name: "home-以前用LINE買過嗎", act: [["js", "import('/js/shop/who.js').then((w) => { w.follow({ ask: 'old', way: 'google' }); })"], ["wait", 700]] },
  ],
  seller: [
    // 只有 VIP 可以開自己的商城：不是 VIP 看到的那一頁、VIP 到期（開過店）看到的那一頁，也都要量
    { tab: "mall", name: "mall-VIP才能開", js: "M.resetSeller(); S.setTier('gen')" },
    { tab: "mall", name: "mall-還沒開店", js: "M.resetSeller(); S.setTier('vip')" },
    { tab: "mall", name: "mall-VIP到期", js: "M.seedSeller(); S.setTier('gen')" },
    { tab: "mall", js: "S.setTier('vip'); M.seedSeller()" },
    // 清掉重來、還沒重新開店（之前客人下的單還看得到）；網路上放的是別支手機的那一份
    { tab: "mall", name: "mall-清掉重來後", js: "S.setTier('vip'); M.seedSeller(); const Y = await import('/js/data/mallsync.js'); Y.mallsync.reset(); Y.demoOrder({ listingId: M.listingsView({ onlyOn: true })[0].listing.id, name: '示範商品', price: 320, qty: 2, who: '小晴', contact: '@sunny-demo' }); Y.keepLinked(); M.resetSeller()", act: [["click", TOP + ".sl-newsrow"]] },
    { tab: "mall", name: "mall-另一支手機的", js: "const Y = await import('/js/data/mallsync.js'); Y.mallsync.reset(); M.seedSeller(); Y.mallsync.set({ other: Date.now(), news: 2 })" },
    { tab: "mall", name: "mall-問要不要換", js: "S.setTier('vip'); const Y = await import('/js/data/mallsync.js'); Y.mallsync.reset(); M.seedSeller(); Y.mallsync.set({ other: Date.now(), news: 2 })", act: [["click", TOP + ".sl-other .btn"]] },
    { tab: "mall", name: "mall-平常", js: "const Y = await import('/js/data/mallsync.js'); Y.mallsync.reset()" },
    { route: "library" }, { route: "formulas" },
    { route: "formula", params: "({ id: M.seller.get().formulas[0].id })" },
    { route: "listing", params: "({ id: M.seller.get().listings[0].id })" },
    { route: "storefront" }, ...["cute", "mag", "market", "menu"].map((s) => ({ route: "storefront", js: `M.seedSeller(); M.setLook({ style: "${s}" })`, name: "storefront-" + s })), { route: "plusone" }, { route: "mallset" }, { route: "ownitem" }, { route: "decorate" },
    // 尺寸規格：廠商有給的、衣服的尺寸表、小賣家自己的商品、填尺寸的表單
    { route: "listing", params: "({ id: M.seller.get().listings.find((l) => !M.itemOf(l.itemId).own && Z.sizeOf(M.itemOf(l.itemId))).id })", name: "listing-有尺寸" },
    { route: "listing", params: "({ id: M.seller.get().listings.find((l) => Z.chartOf(M.itemOf(l.itemId))).id })", name: "listing-尺寸表" },
    { route: "listing", params: "({ id: M.seller.get().listings.find((l) => M.itemOf(l.itemId).own && Z.sizeOf(M.itemOf(l.itemId))).id })", name: "listing-自己的" },
    { route: "ownitem", params: "({ id: M.ownItems().find((o) => Z.sizeOf(o)).id })", name: "ownitem-有尺寸" },
    // 每個商品自己的連結：VIP 的客人點開看到的店、直接打開那個商品、填單、送出之後
    { route: "visit", params: "({ m: 'demo' })", js: "S.setTier('vip'); M.seedSeller()", name: "visit-客人點開" },
    { route: "visit", params: "({ m: 'demo', p: M.seller.get().listings[0].id })", name: "visit-直接開商品" },
    { route: "visit", params: "({ m: 'demo', p: M.seller.get().listings[0].id })", name: "visit-沒選款式就下單", act: [["click", ".sheet .store-buy >> nth=-1"]] },
    { route: "visit", params: "({ m: 'demo', p: M.seller.get().listings[0].id })", name: "visit-填單", act: [PICK, ["click", ".sheet .store-buy >> nth=-1"], ["wait", 500]] },
    { route: "visit", params: "({ m: 'demo', p: M.seller.get().listings[0].id })", name: "visit-沒填就送", act: [PICK, ["click", ".sheet .store-buy >> nth=-1"], ["wait", 500], ["fill", "#vo-name", ""], ["click", ".sheet .store-buy >> nth=-1"]] },
    { route: "visit", params: "({ m: 'demo', p: M.seller.get().listings[0].id })", name: "visit-送出了", act: [PICK, ["click", ".sheet .store-buy >> nth=-1"], ["wait", 500], ["js", "document.querySelector('.sheet .store-ways .store-cat')?.click()"], ["click", ".sheet .store-buy >> nth=-1"], ["wait", 900]] },
  ],
  console: [
    { tab: "overview" }, { tab: "tree" }, { tab: "give" }, { tab: "schedule" }, { tab: "bots" }, { route: "modules" }, { route: "usage" }, { route: "siri" },
    { route: "task", params: "({ id: K.inbox()[0]?.task.id || K.desk.get().tasks[0].id })" },
    { route: "inbox" }, { route: "module", params: "({ id: 'post' })" }, { route: "cset" },
    { route: "install", name: "install-QBI" }, { route: "projects" }, { route: "project", params: "({ id: 'poster' })" }, { route: "project", params: "({ id: 'all' })", name: "project-大家都要知道" }, { route: "mind", params: "({ ai: 'chatgpt' })" },
  ],
  // 後台：每一種訂單各開一張（不同的單要按的不一樣）
  office: [
    { tab: "office" }, { route: "orders" }, { route: "orders", params: "({ stage: 'pool' })", name: "orders-湊單中" },
    ...["check", "unpaid", "pool", "coming", "ship", "hold", "direct", "mem", "done", "off"].map((s) => ({ route: "order", params: `({ id: O.rowsOf(O.office.get().data).find((r) => r.stage === '${s}').o.id })`, name: `order-${s}` })),
    ...["check", "buy", "pack", "coming", "fee", "refund"].map((s) => ({ route: "order", params: `({ id: O.rowsOf(O.office.get().data).find((r) => r.stage === '${s}' && r.o.plat === 'daigou').o.id })`, name: `order-代購-${s}` })),
    { route: "pools" }, { route: "pool", params: "({ m: O.office.get().data.pools.list.find((p) => p.ready).m })", name: "pool-湊滿了" }, { route: "pool", params: "({ m: O.office.get().data.pools.list.find((p) => !p.ready).m })", name: "pool-還在湊" },
    { route: "ship" }, { route: "people" }, { route: "sales" }, { route: "payset" },
    // 客人的許願：還沒有結果的、回過的、回覆的面板（選「上架了」會多一格貼商品）、客人附的照片
    { route: "wishes" }, { route: "wishes", params: "({ tab: 'done' })", name: "wishes-回過的" },
    { route: "wishes", name: "wishes-回覆", act: [["click", TOP + ".of-wish .btn-soft"], ["click", ".sheet .choice >> nth=2"]] },
    { route: "wishes", name: "wishes-沒選就送", act: [["click", TOP + ".of-wish .btn-soft"], ["click", ".sheet .sheet-foot .btn-dark"]] },
    { route: "wishes", name: "wishes-照片", act: [["click", TOP + ".of-wish-pic"]] },
  ],
};
// 兩個 app 各有自己的網頁：客人的商城（逛街＋我的商城）、老闆的調度台
const APP_OF = { shop: "shop", seller: "shop", console: "console", office: "console" };
const PAGE_OF = { shop: "index.html", console: "desk.html" };

/* ------------------------------------------------------------------ 在畫面裡跑的量測 */
async function measure({ shot, mode, vw, vh }) {
  const img = new Image();
  img.src = "data:image/png;base64," + shot;
  await img.decode();
  const cv = document.createElement("canvas");
  cv.width = img.width; cv.height = img.height;
  const g = cv.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0);

  const lum = ([r, g2, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g2) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const parse = (c) => { const m = c.match(/[\d.]+/g) || [0, 0, 0, 1]; return [+m[0], +m[1], +m[2], m[3] == null ? 1 : +m[3]]; };
  const hex = (c) => "#" + c.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  const label = (el) => (el.getAttribute("aria-label") || el.innerText || el.value || el.className || el.tagName).toString().trim().replace(/\s+/g, " ").slice(0, 28);
  const where = (el) => el.tagName.toLowerCase() + (typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).slice(0, 3).join(".") : "");

  /** 這一塊區域最主要的底色（跟文字顏色太像的不算） */
  function bgOf(rect, fg) {
    const x = Math.max(0, Math.floor(rect.left) - 2), y = Math.max(0, Math.floor(rect.top) - 2);
    const w = Math.min(cv.width - x, Math.ceil(rect.width) + 4), h = Math.min(cv.height - y, Math.ceil(rect.height) + 4);
    if (w <= 1 || h <= 1) return null;
    const d = g.getImageData(x, y, w, h).data;
    const buckets = new Map();
    for (let i = 0; i < d.length; i += 4) {
      const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
      const b = buckets.get(k) || [0, 0, 0, 0];
      b[0] += d[i]; b[1] += d[i + 1]; b[2] += d[i + 2]; b[3] += 1;
      buckets.set(k, b);
    }
    const sorted = [...buckets.values()].sort((a, b) => b[3] - a[3]).map((b) => [b[0] / b[3], b[1] / b[3], b[2] / b[3], b[3]]);
    return sorted.find((b) => dist(b, fg) > 60) || sorted[0];
  }

  const root = document.getElementById("device");
  const screen = root.querySelector(".stack > .screen:last-child") || root;
  const scopes = [screen, root.querySelector(":scope > .tabbar"), ...document.querySelectorAll(".sheet, .toast")].filter(Boolean);
  const inView = (r) => r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
  const shown = (el) => {
    let o = 1;
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === "none" || cs.visibility === "hidden") return false;
      o *= +cs.opacity;
    }
    return o > 0.95;
  };
  const out = { contrast: [], tap: [], overflow: [], primary: 0, price: [], sizes: [], images: [], words: [], checked: 0 };
  // 浮在內容上面的玻璃列：被它們壓到的字是模糊的，不量（捲開之後會量到）
  const bars = [...root.querySelectorAll(".navbar, .tabbar, .hm-top, .hm-zones, .bw-cats, .sticky-bar, .cta-bar, .sl-zones, .bt-dock, .cc-composer")].filter((b) => shown(b)).map((b) => [b, b.getBoundingClientRect()]);
  const underBar = (el, r) => bars.some(([b, br]) => !b.contains(el) && br.width > 0 && r.bottom > br.top && r.top < br.bottom && r.right > br.left && r.left < br.right);

  // 1. 文字對比
  const seen = new Set();
  for (const scope of scopes) {
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const text = node.data.trim();
      const el = node.parentElement;
      if (!text || !el || seen.has(node) || el.closest("svg, [aria-hidden='true'], :disabled, [aria-disabled='true'], .is-disabled")) continue;
      seen.add(node);
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (!inView(rect) || rect.top < 0 || rect.bottom > vh || !shown(el) || underBar(el, rect)) continue;
      const hit = document.elementFromPoint(Math.min(vw - 1, rect.left + rect.width / 2), rect.top + rect.height / 2);
      if (!hit || !(hit === el || el.contains(hit) || hit.contains(el))) continue;      // 被別的東西蓋住的不量
      const cs = getComputedStyle(el);
      const fgRaw = parse(cs.color);
      if (fgRaw[3] === 0 || /text/.test(cs.webkitBackgroundClip || cs.backgroundClip || "")) continue;   // 漸層字另外看
      const edge = parseFloat(cs.webkitTextStrokeWidth) >= 3 && /^stroke/.test(cs.paintOrder) ? parse(cs.webkitTextStrokeColor) : null;      // 描了粗邊的字：字跟那一圈邊比
      const bg = edge?.[3] === 1 ? edge.slice(0, 3) : bgOf(rect, fgRaw);
      if (!bg) continue;
      const fg = fgRaw[3] < 1 ? fgRaw.slice(0, 3).map((c, i) => c * fgRaw[3] + bg[i] * (1 - fgRaw[3])) : fgRaw;
      const size = parseFloat(cs.fontSize), weight = +cs.fontWeight || 400;
      const big = size >= 24 || (size >= 18.66 && weight >= 700);
      const need = big ? 3 : 4.5;
      const r = ratio(fg, bg);
      out.checked += 1;
      if (r < need - 0.05) out.contrast.push({ text: text.slice(0, 24), ratio: +r.toFixed(2), need, fg: hex(fg), bg: hex(bg), size, weight, el: where(el) });
    }
  }

  // 2. 可以點的東西至少 44px
  for (const scope of scopes) {
    for (const el of scope.querySelectorAll("button, a[href], [role='button'], input:not([type='hidden']), select, textarea, summary")) {
      if (el.disabled || !shown(el)) continue;
      const target = /^(checkbox|radio)$/.test(el.type || "") ? el.closest("label") || el : el;
      const r = target.getBoundingClientRect();
      if (!inView(r)) continue;
      let w = r.width, h = r.height;
      // 看起來小、但用 ::before 把可以點的範圍撐大的，照撐大的範圍算（書邊的索引標籤）
      for (const side of ["::before", "::after"]) {
        const p = getComputedStyle(target, side);
        if (p.content === "none" || p.position !== "absolute" || p.pointerEvents === "none") continue;
        w = Math.max(w, parseFloat(p.width) || 0); h = Math.max(h, parseFloat(p.height) || 0);
      }
      if (h < 43.5 || w < 43.5) out.tap.push({ what: label(el), w: Math.round(w), h: Math.round(h), el: where(el) });
    }
  }

  // 3. 不能左右捲、不能超出畫面
  const sc = screen.scrollEl || screen.querySelector(".screen-scroll");
  if (sc && sc.scrollWidth - sc.clientWidth > 1) out.overflow.push({ what: "整個畫面可以左右捲", by: sc.scrollWidth - sc.clientWidth });
  for (const el of screen.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.right <= vw + 1 || r.top > vh || r.bottom < 0) continue;
    let clipped = false;
    for (let n = el.parentElement; n && n !== screen; n = n.parentElement) { const ox = getComputedStyle(n).overflowX; if (ox !== "visible") { clipped = true; break; } }
    if (!clipped && shown(el)) out.overflow.push({ what: label(el), right: Math.round(r.right), el: where(el) });
  }
  const none = (x) => /rgba\(.*, 0\)|transparent/.test(x);
  const filled = (el, bg) => { if (none(bg)) return false; for (let n = el.parentElement; n; n = n.parentElement) { const b = getComputedStyle(n); if (b.backgroundImage !== "none") return true; if (!none(b.backgroundColor)) return b.backgroundColor !== bg; } return true; };
  // 按鈕上的字：碰到、超出按鈕自己的邊（窄的手機上最容易發生；整個畫面沒有超出，上面那一段量不到）
  for (const el of screen.querySelectorAll("button, a.btn, .btn")) {
    if (!shown(el)) continue;
    const c = getComputedStyle(el), r = el.getBoundingClientRect(), edge = / 0px 0px 0px [1-9][\d.]*px inset/.test(" " + c.boxShadow) || parseFloat(c.borderLeftWidth) > 0 || filled(el, c.backgroundColor);      // 有外框、底色跟後面不一樣的才算（只有一條底線的、跟紙同色的不算）
    if (!edge || r.width < 2 || r.bottom < 0 || r.top > vh) continue;
    let left = Infinity, right = -Infinity;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.data.trim() || !shown(n.parentElement) || n.parentElement.closest(".sr-only, [aria-hidden=true]")) continue;
      const g = document.createRange(); g.selectNodeContents(n);
      for (const q of g.getClientRects()) if (q.width > 1) { left = Math.min(left, q.left); right = Math.max(right, q.right); }
    }
    const gap = Math.min(left - r.left, r.right - right);
    if (gap < 5) out.overflow.push({ what: `「${label(el)}」的字離按鈕邊只有 ${Math.round(gap)}px`, lap: true, el: where(el) });
  }
  out.overflow = out.overflow.slice(0, 8);
  // 3b. 最上面那條：標題不能跟旁邊的按鈕疊在一起（往下捲、標題出現之後才量得到）
  const navbar = screen.querySelector(".navbar"), navTitle = navbar && navbar.querySelector(".nav-title");
  if (navTitle && navTitle.textContent.trim() && +getComputedStyle(navTitle).opacity > 0.5) {
    const t = navTitle.getBoundingClientRect();
    for (const side of navbar.querySelectorAll(".nav-left > *, .nav-right > *")) {
      const r = side.getBoundingClientRect(), lap = Math.min(t.right, r.right) - Math.max(t.left, r.left);
      if (r.width > 2 && lap > 1 && shown(side)) out.overflow.push({ what: `上面的標題「${label(navTitle)}」跟「${label(side)}」疊在一起（${Math.round(lap)}px）`, lap: true, el: where(side) });
    }
  }

  // 3c. 寫了要釘在某個位置（absolute／fixed／sticky），卻被另一條「沒有指名它」的通用規則蓋成別的 —— 東西會回到一般排法、跟旁邊的疊在一起
  {
    const split = (sel) => { const parts = []; let d = 0, cur = ""; for (const ch of sel) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && d === 0) { parts.push(cur.trim()); cur = ""; } else cur += ch; } if (cur.trim()) parts.push(cur.trim()); return parts; };
    const subject = (part) => { let d = 0, last = 0; for (let i = 0; i < part.length; i++) { const ch = part[i]; if (ch === "(") d++; else if (ch === ")") d--; else if (d === 0 && /[\s>+~]/.test(ch)) last = i + 1; } return part.slice(last); };
    const bare = (t) => { let o = ""; for (let i = 0; i < t.length; i++) { if (t.startsWith(":not(", i) || t.startsWith(":where(", i) || t.startsWith(":is(", i)) { let k = t.indexOf("(", i), dd = 0; for (; k < t.length; k++) { if (t[k] === "(") dd++; if (t[k] === ")") { dd--; if (!dd) break; } } i = k; continue; } o += t[i]; } return o; };
    const rules = [];
    const walk = (list) => { for (const r of list) { if (r.cssRules && !r.selectorText) { if (r.media && !matchMedia(r.media.mediaText).matches) continue; walk(r.cssRules); continue; } if (r.style && r.style.position && r.selectorText) for (const part of split(r.selectorText)) rules.push({ part, pos: r.style.position, sub: bare(subject(part)) }); } };
    for (const sh of document.styleSheets) { try { walk(sh.cssRules); } catch { /* 別的網域的樣式表讀不到，跳過 */ } }
    const pinned = rules.filter((r) => /absolute|fixed|sticky/.test(r.pos));
    const seen = new Set();
    for (const scope of scopes) for (const want of pinned) {
      let els = []; try { els = scope.querySelectorAll(want.part); } catch { continue; }
      for (const el of els) {
        const named = (r) => [...el.classList].some((c) => r.sub.split(/[.#:[]/).includes(c)) || (el.id && r.sub.includes("#" + el.id));
        if (seen.has(el) || !named(want) || !el.getBoundingClientRect().width) continue;
        const got = getComputedStyle(el).position;
        const mine = rules.filter((r) => { try { return el.matches(r.part); } catch { return false; } });
        if (mine.some((r) => r.pos === got && named(r))) continue;          // 是指名它的規則定的（例如某個狀態換排法），算故意
        seen.add(el);
        const by = mine.find((r) => r.pos === got);
        out.overflow.push({ what: `位置被蓋掉：「${want.part}」要 ${want.pos}，實際是 ${got}${by ? `（被「${by.part}」蓋過）` : ""}`, lap: true, el: where(el) });
      }
    }
  }

  // 4. 主要按鈕只能有一顆（面板打開時看面板）
  const sheet = [...document.querySelectorAll(".sheet")].pop();
  out.primary = [...(sheet || screen).querySelectorAll(".btn-primary")].filter((b) => shown(b) && b.getBoundingClientRect().width > 0).length;

  // 5. 商品卡：價格最大最粗
  for (const card of screen.querySelectorAll(".hm-it, .hm-dr")) {
    const price = card.querySelector(".pr > b, .is-words");
    if (!price || !shown(card)) continue;
    const ps = getComputedStyle(price), size = parseFloat(ps.fontSize), weight = +ps.fontWeight;
    for (const el of card.querySelectorAll("*")) {
      if (el === price || price.contains(el) || !el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || el.closest(".rank")) continue;
      const cs = getComputedStyle(el), s = parseFloat(cs.fontSize);
      if (s > size || (s === size && +cs.fontWeight >= weight)) { out.price.push({ card: label(card), other: el.innerText.trim().slice(0, 16), otherSize: s, priceSize: size }); break; }
    }
  }
  out.price = out.price.slice(0, 5);

  // 6. 一個區塊最多三種字級
  for (const block of screen.querySelectorAll(".card, .cta-bar, .notice")) {
    if (!shown(block) || !inView(block.getBoundingClientRect())) continue;
    const sizes = new Map();   // 字級 → 用這個字級的第一段字（方便找是哪一行）
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const el = walker.currentNode.parentElement;
      if (!walker.currentNode.data.trim() || el.closest("svg, .sr-only") || el.closest(".card, .cta-bar, .notice") !== block) continue;
      if (!shown(el)) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (!sizes.has(fs)) sizes.set(fs, walker.currentNode.data.trim().slice(0, 8) + "｜" + where(el).slice(0, 34));
    }
    if (sizes.size > 3) { const ks = [...sizes.keys()].sort((a, b) => a - b); out.sizes.push({ block: where(block), text: ks.map((k) => `${k}「${sizes.get(k)}」`).join(" "), sizes: ks }); }
  }
  out.sizes = out.sizes.slice(0, 6);

  // 7. 破圖
  for (const im of screen.querySelectorAll("img")) if (im.complete && im.naturalWidth === 0) out.images.push(im.getAttribute("src"));

  // 7a. 商品照片要整張看得到：不能被「填滿」裁掉，也不能被外面的框切掉（左右可以滑的那一排，還沒滑到的不算；整個店面的縮小預覽只露出上半部，也不算）；也不能拉扁
  out.crop = [];
  for (const i of screen.querySelectorAll(".shot-i, .pd-shot img, .thumb, .thumb img, .sl-own-pic img, .sz-obj img")) {
    if (i.tagName !== "IMG" || !i.complete || !i.naturalWidth || i.classList.contains("is-miss")) continue;
    const r = i.getBoundingClientRect(), cs = getComputedStyle(i), nr = i.naturalWidth / i.naturalHeight;
    if (r.width < 8 || r.height < 8 || !shown(i)) continue;
    const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), cw = i.clientWidth - pad, ch = i.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom), br = cw / ch;
    let lost = 0, by = "";
    if (cs.objectFit === "cover") { lost = 1 - Math.min(nr, br) / Math.max(nr, br); by = "填滿"; }
    else if (cs.objectFit === "fill" && Math.abs(nr / br - 1) > 0.04) { lost = Math.abs(nr / br - 1); by = "拉扁"; }
    const w = cs.objectFit === "contain" ? Math.min(r.width, r.height * nr) : r.width, h = cs.objectFit === "contain" ? w / nr : r.height, x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
    for (let e = i.parentElement; e && e !== screen && !e.matches(".screen-scroll, .store-thumb, .sl-stage"); e = e.parentElement) {
      const o = getComputedStyle(e), q = e.getBoundingClientRect();
      if (/auto|scroll/.test(o.overflowX)) { if (o.overflowY !== "visible" && q.height && Math.max(0, q.top - (y - h / 2), y + h / 2 - q.bottom) / h > lost + 0.02) { lost = Math.max(0, q.top - (y - h / 2), y + h / 2 - q.bottom) / h; by = where(e); } break; }
      if (o.overflowX === "visible" && o.overflowY === "visible") continue;
      const off = Math.max(Math.max(0, q.left - (x - w / 2)) / w, Math.max(0, x + w / 2 - q.right) / w, Math.max(0, q.top - (y - h / 2)) / h, Math.max(0, y + h / 2 - q.bottom) / h);
      if (off > lost + 0.02) { lost = off; by = where(e); }
    }
    if (lost > 0.02) out.crop.push({ src: (i.getAttribute("src") || "").slice(0, 40), lost: Math.round(lost * 100), by, el: where(i.parentElement) });
  }
  out.crop = out.crop.slice(0, 6);

  // 7b. 混色（mix-blend-mode）一定要關在自己的框裡：沒關的話，整個畫面的霧面玻璃都會糊不到底下的內容
  out.blend = [];
  for (const n of screen.querySelectorAll("*")) {
    if (getComputedStyle(n).mixBlendMode === "normal") continue;
    const box = n.parentElement;
    if (!box || getComputedStyle(box).isolation !== "isolate") out.blend.push(where(n));
  }
  out.blend = [...new Set(out.blend)].slice(0, 4);

  // 8. 不能給客人看的字（調度台是老闆自己看的，不檢查）
  if (mode !== "console") {
    const text = scopes.map((s) => s.innerText).join("\n");
    const bad = mode === "seller" ? /日幣|日圓|人民幣|匯率|品番|JAN|JPY|KRW|CNY|RMB|¥|￥|₩/g : /日幣|日圓|人民幣|匯率|進價|成本|利潤|品番|JAN|JPY|KRW|CNY|RMB|¥|￥|₩|台灣現貨/g;
    out.words = [...new Set(text.match(bad) || [])].filter((w) => !(w === "台灣現貨" && /不是台灣現貨/.test(text)));
  }
  return out;
}

/* 在瀏覽器裡跑：把每一個可以點、可以填的東西都捲到中間（打字時瀏覽器自己會這樣做），藏住多餘內容的框不能跟著跑掉 */
function pushed() {
  const dev = document.getElementById("device"), root = [...dev.querySelectorAll(".sheet.is-open")].pop() || dev.querySelector(".stack > .screen:last-child"), out = new Map();
  const say = (n) => (n === dev ? "整個 app" : `${n.tagName.toLowerCase()}.${String(n.className?.baseVal ?? n.className).trim().split(/\s+/).slice(0, 2).join(".")}`);
  const all = [...root.querySelectorAll("input, textarea, select, button, a[href], [tabindex]")].filter((e) => e.getClientRects().length);
  const types = all.filter((e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName)), rest = all.filter((e) => !types.includes(e)), skip = Math.ceil(rest.length / 40) || 1;
  for (const el of [...types, ...rest.filter((_, i) => i % skip === 0 || i === rest.length - 1)]) {
    el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    for (let n = el.parentElement; n; n = n.parentElement) {
      if (!n.scrollTop && !n.scrollLeft) continue;
      const c = getComputedStyle(n), t = /auto|scroll/.test(c.overflowY) ? 0 : n.scrollTop, l = /auto|scroll/.test(c.overflowX) ? 0 : n.scrollLeft;
      if (t || l) { out.set(say(n), `${say(n)} 被推走（往上 ${Math.round(t)}px、往左 ${Math.round(l)}px），碰到「${(el.getAttribute("aria-label") || el.textContent || el.id || el.tagName).trim().slice(0, 16)}」的時候`); if (t) n.scrollTop = 0; if (l) n.scrollLeft = 0; }
    }
  }
  return [...out.values()];
}

/* ------------------------------------------------------------------ 主程式 */
async function main() {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, locale: "zh-TW", timezoneId: "Asia/Taipei", hasTouch: true, isMobile: true });
  const pg = await ctx.newPage();
  const errs = [];
  pg.on("pageerror", (e) => errs.push("PAGEERROR " + e.message));
  pg.on("console", (m) => { if (m.type() === "error") errs.push("CONSOLE " + m.text()); });

  const group = opt.all && opt.all !== true ? opt.all : null;
  const app = group ? APP_OF[group] : opt.app || "shop";
  const mode = app === "console" ? "console" : group || (/^(mall|library|formulas|formula|listing|storefront|plusone|mallset|ownitem|decorate)$/.test(opt.route || opt.tab || "") ? "seller" : "shop");
  const [nth, parts] = String(opt.part || "1/1").split("/").map(Number);      // --part=2/3：分成三份只跑第二份（同時開三個比較快）
  const list = group ? ROUTES[group].filter((_, i, a) => Math.floor((i * parts) / a.length) === nth - 1) : [{ tab: opt.tab === true ? undefined : opt.tab, route: opt.route, params: opt.params ? `(${opt.params})` : undefined, js: opt.js }];
  if (!list) { console.error("沒有這一組：" + group); process.exit(2); }
  if (group === "seller" && nth > 1 && list[0]) list[0] = { ...list[0], js: "S.setTier('vip'); M.seedSeller(); " + (list[0].js || "") };      // 從中間開始量：先把示範商城準備好

  await pg.goto(`http://localhost:${PORT}/${PAGE_OF[app]}`, { waitUntil: "load" });
  await pg.waitForTimeout(1500);
  const results = [];
  for (const step of list) {
    const name = step.name || step.route || step.tab || "screen";
    const before = errs.length;
    try {
      for (let i = 0; i < 3 && (await pg.locator(".sheet").count()); i++) { await pg.keyboard.press("Escape"); await pg.waitForTimeout(450); }   // 上一個打開的面板先關掉
      await pg.evaluate(async ({ step, app, accent }) => {
        const [C, S, M, K, Z] = await Promise.all([import("/js/data/catalog.js"), import("/js/data/session.js"), import("/js/data/seller.js"), import("/js/data/console.js"), import("/js/data/size.js")]);
        if (accent) (await import("/js/data/prefs.js")).setColor(app === "console" ? "console" : "shop", accent);   // --accent=代號：換一個顏色再量
        const O = app === "console" ? await import("/js/data/office.js") : null;
        if (O && !O.office.get().data) await O.refresh();
        const run = (code) => new Function("C", "S", "M", "K", "Z", "O", `return (async () => { ${code} })()`)(C, S, M, K, Z, O);
        const { nav } = window.__zoare;
        K.setPlaying(false); S.stopDemo();          // 量的時候示範時間先停，不然截圖和量測之間畫面會變
        if (step.js) await run(step.js);
        const params = step.params ? await run(`return ${step.params}`) : {};
        const tab = step.tab || (app === "console" ? "overview" : "home");
        await nav.tab(tab);
        if (nav.depth > 1) await nav.tab(tab);
        if (step.route) await nav.push(step.route, params); else await nav.refresh();
      }, { step, app, accent: opt.accent && opt.accent !== true ? opt.accent : "" });
      await pg.waitForTimeout(+(opt.wait || 1300));
      for (const [what, a, b2] of step.act || []) {
        if (what === "wait") await pg.waitForTimeout(a);
        else if (what === "fill") await pg.locator(a).fill(b2);
        else if (what === "js") await pg.evaluate(a);
        else { await pg.locator(a).first().click({ timeout: 8000 }); await pg.waitForTimeout(750); }
      }
      // 整個畫面由上往下一段一段量
      const merged = { contrast: [], tap: [], overflow: [], primary: 0, price: [], sizes: [], images: [], words: [], blend: [], crop: [], checked: 0 };
      const key = (x) => JSON.stringify(x);
      const total = await pg.evaluate(() => { const s = document.querySelector("#device .stack > .screen:last-child"); const sc = s?.scrollEl || s?.querySelector(".screen-scroll"); return sc ? sc.scrollHeight - sc.clientHeight : 0; });
      // 左右可以滑的照片（商品頁第二張以後）平常滑到才下載，先叫它們都載好再量
      await pg.evaluate(() => Promise.race([Promise.all([...document.querySelectorAll("#device .stack > .screen:last-child .pd-rail img")].map((i) => { i.loading = "eager"; return i.decode?.().catch(() => {}); })), new Promise((ok) => setTimeout(ok, 1500))]));
      const stops = [0];
      for (let y = Math.round(H * 0.6); y < total; y += Math.round(H * 0.6)) stops.push(y);
      if (total > 0) stops.push(total);
      for (let i = 0; i < stops.length && i < 12; i++) {
        await pg.evaluate((y) => { const s = document.querySelector("#device .stack > .screen:last-child"); const sc = s?.scrollEl || s?.querySelector(".screen-scroll"); if (sc) sc.scrollTop = y; }, stops[i]);
        await pg.waitForTimeout(160);
        const buf = await pg.screenshot();
        if (opt.shots && opt.shots !== true) { fs.mkdirSync(opt.shots, { recursive: true }); fs.writeFileSync(path.join(opt.shots, `${mode}-${name}-${i}.png`), buf); }
        const r = await pg.evaluate(measure, { shot: buf.toString("base64"), mode, vw: W, vh: H });
        for (const k of ["contrast", "tap", "overflow", "price", "sizes", "images", "words", "blend", "crop"]) for (const x of r[k] || []) if (!merged[k].some((y) => key(y) === key(x))) merged[k].push(x);
        merged.primary = Math.max(merged.primary, r.primary);
        merged.checked += r.checked;
      }
      merged.pushed = await pg.evaluate(pushed);
      results.push({ name, ...merged, errors: errs.slice(before) });
    } catch (e) {
      results.push({ name, failed: String(e.message || e).split("\n")[0], errors: errs.slice(before) });
    }
  }
  await b.close();

  if (opt.json) { console.log(JSON.stringify(results, null, 1)); return; }
  let bad = 0;
  for (const r of results) {
    const lines = [];
    if (r.failed) lines.push(`  打不開：${r.failed}`);
    else {
      for (const c of r.contrast) lines.push(`  對比 ${c.ratio}:1（要 ${c.need}:1）「${c.text}」 字 ${c.fg} 底 ${c.bg} ${c.size}px/${c.weight} ${c.el}`);
      for (const t of r.tap) lines.push(`  太小 ${t.w}×${t.h}「${t.what}」 ${t.el}`);
      for (const o of r.overflow) lines.push(o.lap ? `  ${/^位置|離按鈕邊/.test(o.what) ? "" : "疊在一起："}${o.what} ${o.el || ""}` : `  超出畫面：${o.what}${o.right ? `（右邊到 ${o.right}px）` : ""} ${o.el || ""}`);
      if (r.primary > 1) lines.push(`  主要按鈕有 ${r.primary} 顆（只能一顆）`);
      for (const p of r.price) lines.push(`  商品卡「${p.card}」：「${p.other}」${p.otherSize}px 不比價格 ${p.priceSize}px 小`);
      for (const s of r.sizes) lines.push(`  字級 ${s.sizes.length} 種 ${s.sizes.join("/")}：${s.text} ${s.block}`);
      for (const i of r.images) lines.push(`  破圖：${i}`);
      for (const c of r.crop) lines.push(`  商品照片${c.by === "拉扁" ? "變形" : "被切掉"} ${c.lost}%（${c.by}）：${c.src} ${c.el}`);
      for (const m of r.pushed) lines.push(`  框會跑掉：${m}`);
      for (const m of r.blend || []) lines.push(`  混色沒有關在框裡（玻璃會糊不到）：${m}`);
      if (r.words.length) lines.push(`  不能給客人看的字：${r.words.join("、")}`);
    }
    for (const e of r.errors) lines.push(`  錯誤：${e.slice(0, 200)}`);
    bad += lines.length;
    console.log(`${lines.length ? "✗" : "✓"} ${r.name}${r.checked ? `（量了 ${r.checked} 段文字）` : ""}`);
    if (lines.length) console.log(lines.join("\n"));
  }
  console.log(bad ? `\n共 ${bad} 個地方要看` : "\n全部通過");
}

// 直接執行才量；被別的工具 require 時只借畫面清單和量的方法（tools/a11y.cjs 會用）
if (require.main === module) main();
module.exports = { ROUTES, APP_OF, PAGE_OF, pushed, measure };
