// ZOARÉ 商城（客人用的 app）— 入口：index.html
// 一個畫面一個檔（js/shop 買東西、js/seller 我的商城），第一次用到才載入。
import "./core/compat.js";      // 要排第一個：先把舊 iPhone 沒有的東西補上
import { startApp } from "./core/start.js";

/** 我的商城的畫面：只有 VIP 可以用（老闆 12/24）。不是 VIP 的，每一個入口都先看到「VIP 才能開」那一頁（seller/gate.js） */
const vip = (load) => async () => (await import("./seller/gate.js")).vipOnly(await load());

startApp({
  id: "shop",
  tabs: [
    { id: "home", label: "首頁", icon: "home", route: "home" },
    { id: "browse", label: "逛逛", icon: "catalog", route: "browse" },
    { id: "mall", label: "我的商城", icon: "store", route: "mall" },
    { id: "cart", label: "購物車", icon: "cart", route: "cart" },
    { id: "me", label: "我的", icon: "user", route: "me" },
  ],
  routes: {
    // 買東西
    home: () => import("./shop/home.js"),
    browse: () => import("./shop/browse.js"),
    product: () => import("./shop/product.js"),
    dproduct: () => import("./shop/dproduct.js"),
    wproduct: () => import("./shop/wproduct.js"),
    cart: () => import("./shop/cart.js"),
    checkout: () => import("./shop/checkout.js"),
    paid: () => import("./shop/paid.js"),
    orders: () => import("./shop/orders.js"),
    order: () => import("./shop/order.js"),
    pools: () => import("./shop/pools.js"),
    me: () => import("./shop/me.js"),
    member: () => import("./shop/member.js"),
    help: () => import("./shop/help.js"),
    wish: () => import("./shop/wish.js"),
    login: () => import("./shop/login.js"),
    install: () => import("./shop/install.js"),
    signed: () => import("./shop/signed.js"),
    // 我的商城（VIP 才能用）
    mall: vip(() => import("./seller/mall.js")),
    library: vip(() => import("./seller/library.js")),
    formulas: vip(() => import("./seller/formulas.js")),
    formula: vip(() => import("./seller/formula.js")),
    listing: vip(() => import("./seller/listing.js")),
    storefront: vip(() => import("./seller/storefront.js")),
    plusone: vip(() => import("./seller/plusone.js")),
    mallset: vip(() => import("./seller/mallset.js")),
    ownitem: vip(() => import("./seller/ownitem.js")),
    decorate: vip(() => import("./seller/decorate.js")),
    // VIP 的客人點連結看到的店：不用登入、不用是會員
    visit: () => import("./seller/visit.js"),
  },
  // 打開時：載入商品、接上購物車的數字
  onOpen: async () => (await import("./shop/boot.js")).default(),
});
