// 代購官網「批次上架」商品清單。每個商品只會在第一次寫入（記在 dg:added:<id>），之後後台怎麼改都不會被蓋回去。
// 要再加商品：在這裡新增並換掉 CATALOG_VER。
export const CATALOG_VER = "2026-12-18-a";

// ---------- 9090 × ちいかわ 第二弾（YZ STORE 官方特設頁 https://yz-store.com/pages/9090-chiikawa）----------
const YZ = "https://yz-store.com/cdn/shop/files/";
const YZ_PAGE = "https://yz-store.com/pages/9090-chiikawa";
const C4 = ["ちいかわ／吉伊卡哇", "ハチワレ／小八貓", "うさぎ／烏薩奇", "モモンガ／小桃"];
const COLOR = {
  a: ["ブラック／黑", "ライトブルー／淺藍", "ブラウン／咖啡", "グレー／灰"],
  b: ["ピンク／粉", "グレー／灰", "イエロー／黃", "ブラウン／咖啡"],
  c: ["ブラック／黑", "ブルー／藍", "ブラウン／咖啡", "ピンク／粉"],
  d: ["レッド／紅", "グレー／灰", "イエロー／黃", "ブラック／黑"],
};
const SHIP_APPAREL = "預計 2027 年 1 月下旬起陸續出貨（官方預定時程，可能依生產與物流狀況調整）。";
const SHIP_GOODS = "預計 2027 年 7 月下旬起陸續出貨（受注生產，官方預定時程，可能依生產與物流狀況調整）。";
const EXTRA_COMMON = [
  "官方開賣時間是日本時間 1/8 11:00，換算台灣時間 1/8 10:00。",
  "需要先註冊 YZ STORE 帳號並登入才能購買（不能用訪客購買），建議開賣前先註冊登入。",
  "開賣首日（1/8）官方只收信用卡；1/9 起才有其他付款方式。下單後無法更改付款方式、收件地址，也無法取消或換尺寸／顏色。",
  "周邊（受注販售）和服飾（一般販售）要分開結帳，出貨時間也不同，不能放在同一個購物車。",
  "購買限制是官方規定，分多次下單也會合併計算。",
];
// item: [名稱, 日圓價格, 圖片檔, 款式陣列, 單款限購, 每品項上限, 服飾?, 備註]
const ITEMS = [
  ["90 Logo Zip Hoodie", 13900, "26AW_Chiikawa_Item_List2_1-38.png?v=1796092181", COLOR.a, 1, 4, true],
  ["Leopard Zip Hoodie", 12900, "26AW_Chiikawa_Item_List2_2-38.png?v=1796092239", COLOR.b, 1, 4, true],
  ["Fleece Zip Hoodie", 11900, "26AW_Chiikawa_Item_List2_7-43.png?v=1796092255", COLOR.c, 1, 4, true],
  ["Fleece Micro Shorts", 7900, "26AW_Chiikawa_Item_List2_8-44.png?v=1796092281", COLOR.c, 1, 4, true],
  ["Fleece Pants", 9900, "26AW_Chiikawa_Item_List2_9-46.png?v=1796092301", COLOR.c, 1, 4, true],
  ["Gal Oversized Sweater", 14900, "26AW_Chiikawa_Item_List2_3.png?v=1796092327", COLOR.d, 1, 1, true, "這件不論顏色與尺寸，每人限購 1 件。"],
  ["Gal Roomwear NINETY Mascot Keychain", 2900, "26AW_Chiikawa_Item_List2_13-50.png?v=1796092667", C4, 1, 4, false],
  ["Gal NINETY Mascot Keychain", 2900, "26AW_Chiikawa_Item_List2_16-50.png?v=1796092682", C4, 1, 4, false],
  ["90 Logo Rubber Keychain", 1500, "26AW_Chiikawa_Item_List2_15-51.png?v=1796092701", C4, 1, 4, false],
  ["Gal Slippers", 4900, "26AW_Chiikawa_Item_List2_11-47.png?v=1796092715", C4, 1, 4, false],
  ["Mascot Backpack", 5900, "26AW_Chiikawa_Item_List2_12-48.png?v=1796092733", C4, 1, 4, false],
  ["Classic Tumbler", 3900, "26AW_Chiikawa_Item_List2_4-41.png?v=1796092749", C4, 1, 4, false],
  ["Gal Die-cut Cushion", 5900, "26AW_Chiikawa_Item_List2_10-47.png?v=1796092766", C4, 1, 4, false],
  ["Character Hair Clip", 1500, "26AW_Chiikawa_Item_List2_17-53.png?v=1796092780", C4, 1, 4, false],
  ["Gal Puffy Stickers", 900, "26AW_Chiikawa_Item_List2_6-42.png?v=1796092801", ["Gal Puffy Stickers"], 3, 3, false, "這項每人限購 3 件。"],
  ["Trading Marker Charm Complete Box（全 8 種）", 7200, "26AW_Chiikawa_Item_List2_16-60.png?v=1796092861", ["コンプリートボックス（全 8 種）"], 1, 1, false, "這項每人限購 1 組。"],
  ["Can Badge Complete Box（全 8 種）", 3200, "26AW_Chiikawa_Item_List2_18_2.png?v=1796092883", ["コンプリートボックス（全 8 種）"], 1, 1, false, "這項每人限購 1 組。"],
];

function pack9090(name, price, variants, limitTxt, apparel) {
  return `【9090 × ちいかわ 第二弾｜${name}｜資源包】
📌 商品：${name}（¥${price.toLocaleString()} 含稅）
📌 款式：${variants.join("／")}
📌 官方活動頁（商品、購買規則）：${YZ_PAGE}
📌 下單網站：YZ STORE 官方網站或官方 App（https://yz-store.com/），要先註冊並登入
📌 開賣時間：2027/1/8（五）11:00（日本時間）${apparel ? "，服飾為一般販售，賣完為止" : "，周邊為受注販售，受注期間到 2027/2/28"}
📌 購買限制：${limitTxt}
📌 付款：1/8 開賣首日官方只收信用卡；1/9 起可用信用卡等其他方式
📌 ${apparel ? "服飾和周邊要分開結帳" : "周邊和服飾要分開結帳"}，下單後無法更改收件地址或取消
📌 轉運地址（收件資料）：付款後由客服提供
📌 預計出貨：${apparel ? "2027 年 1 月下旬起" : "2027 年 7 月下旬起"}（官方預定，可能調整）
📌 運費：國際運費、賣貨便運費到貨秤重後另外通知（二補）`;
}

const nine = ITEMS.map(([name, price, img, variants, lim, max, apparel, note], i) => {
  const limitTxt = max === lim && variants.length === 1 ? `每人 ${lim} 件` : max === 1 ? "不論顏色與尺寸，每人限 1 件" : `${apparel ? "每個顏色" : "每個角色"}各 1 件（同顏色不同尺寸合計 1 件），每個品項最多 ${max} 件`;
  const full = "9090 × ちいかわ " + name;
  return {
    id: "YZ90" + String(i + 1).padStart(2, "0"), name: full, ip: "9090 × 吉伊卡哇", country: "日本", cats: ["9090", "吉伊卡哇", apparel ? "服飾" : "周邊"], cur: "JPY", price,
    imgs: [YZ + img + "&width=1200"],
    variants: variants.map((n) => ({ name: n, limit: lim })), totalLimit: variants.length > 1 ? max : 0, mode: "self",
    saleAt: "2027-01-08T10:00", publishAt: "2026-12-12T00:00", closeAt: "2027-01-07T23:59",
    ship: apparel ? SHIP_APPAREL : SHIP_GOODS, src: YZ_PAGE,
    pack: pack9090(full, price, variants, limitTxt, apparel),
    extra: [...(note ? [note] : []), ...(apparel ? ["顏色名稱依官網商品圖整理，實際以官方公布為準；尺寸請在官網下單時自己選。"] : []), ...EXTRA_COMMON],
  };
});

// 每一款自己的照片：官方把四款放在同一張，照這裡的 [左, 上, 寬, 高]（原圖 1920 寬）請官網的圖片伺服器裁好。順序跟款式一樣
const CUT = {
  YZ9001: [[268,258,361,565],[595,258,351,565],[911,258,341,565],[1194,258,409,565]],
  YZ9002: [[258,258,380,565],[595,258,351,565],[921,258,341,565],[1213,258,429,565]],
  YZ9003: [[258,253,380,575],[580,253,361,575],[902,253,351,575],[1204,253,448,575]],
  YZ9004: [[214,365,400,361],[599,365,361,361],[950,365,361,361],[1291,365,409,361]],
  YZ9005: [[317,200,331,692],[643,200,322,692],[965,200,312,692],[1277,200,351,692]],
  YZ9006: [[200,312,409,468],[585,312,361,468],[921,312,370,468],[1277,312,458,468]],
  YZ9007: [[166,234,390,595],[565,234,390,595],[965,234,380,595],[1369,234,390,595]],
  YZ9008: [[214,234,370,604],[604,234,351,604],[965,234,351,604],[1330,234,390,604]],
  YZ9009: [[102,292,439,448],[526,292,429,448],[960,292,448,448],[1384,292,439,448]],
  YZ9010: [[370,136,585,370],[960,136,575,370],[331,599,585,400],[960,599,595,400]],
  YZ9011: [[468,122,478,419],[965,122,478,419],[468,556,478,429],[965,556,478,429]],
  YZ9012: [[365,161,292,741],[668,161,283,741],[965,161,292,741],[1262,161,292,741]],
  YZ9013: [[102,307,419,478],[526,307,400,478],[955,302,390,487],[1335,307,478,478]],
  YZ9014: [[224,244,370,595],[590,244,370,595],[960,244,370,595],[1325,244,370,595]],
};
const MY = "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/dg_chik01_";
/** 後台沒有另外放款式照的，用這裡的：{ 商品編號: { 款式名稱: 網址 } } */
export const VARIANT_IMG = {
  ...Object.fromEntries(nine.filter((p) => CUT[p.id]).map((p) => [p.id, Object.fromEntries(p.variants.map((v, i) => { const [l, t, w, h] = CUT[p.id][i]; return [v.name, `${p.imgs[0]}&crop=region&crop_left=${l}&crop_top=${t}&crop_width=${w}&crop_height=${h}`]; }))])),
  CHIK01: Object.fromEntries(["ちいかわ／吉伊卡哇", "ハチワレ／小八貓", "うさぎ／烏薩奇", "モモンガ／小桃", "くりまんじゅう／栗子饅頭", "ラッコ／海獺", "シーサー／獅薩"].map((n, i) => [n, `${MY}${i + 1}.jpg`])),
  CKPW01: Object.fromEntries(["飛鼠", "栗子饅頭", "海獺", "獅薩", "古本屋"].map((n, i) => [n, `/media/dg/ckpw01-${i + 1}.jpg`])),
  CKMK01: Object.fromEntries(["吉伊", "小八", "兔兔"].map((n, i) => [n, `/media/dg/ckmk01-${i + 1}.jpg`])),
};

// 運費補款（二補運費／其他運費收費）：系統商品 kind:"ship"，客人自己輸入金額（不加代購費、不換匯）。
// 封面圖留空＝使用 daigou.js 的 SHIP_COVER（img/dg_shipping_cover.jpg）；後台編輯放圖後以後台為準。
const SHIPPING = {
  id: "SHIPPING", kind: "ship", name: "運費補款（二補運費／其他運費收費）", ip: "運費", country: "通用", cats: ["運費"], cur: "TWD", price: 1,
  imgs: [], variants: [{ name: "運費補款（請自行輸入金額）", limit: 0 }], totalLimit: 0, mode: "buy", saleAt: "", publishAt: "2026-12-13T00:00", closeAt: "", ship: "", src: "", pack: "",
};

// 韓國 7-ELEVEN Hello Kitty 聖誕樹抱枕組（헬로키티 트리쿠션세트）：我們代買（mode buy），比照 OFKIM D967C7。
// 主圖 img/dg_hktc01_1.jpg 取自窩客島報導的官方商品照（圖／韓國 7-Eleven 提供）；規格圖 img/dg_hktc01_2.jpg 為自製繁體規格卡。
const IMG_HK = "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/";
const HKTC01 = {
  id: "HKTC01", name: "韓國 7-ELEVEN Hello Kitty 聖誕樹抱枕組", ip: "Hello Kitty", country: "韓國", cats: ["Hello Kitty", "韓國限定"], cur: "KRW", price: 75900,
  imgs: [IMG_HK + "dg_hktc01_1.jpg", IMG_HK + "dg_hktc01_2.jpg"],
  variants: [{ name: "聖誕樹抱枕組", limit: 0 }], totalLimit: 0, mode: "buy",
  saleAt: "", publishAt: "", closeAt: "",
  ship: "國際運費、賣貨便運費到貨秤重後另外通知（二補）", src: "https://www.walkerland.com.tw/subject/view/425980", pack: "",
  extra: [
    "規格：立體聖誕樹造型抱枕；綠色絨毛樹身、樹頂紅色大蝴蝶結、中央 Hello Kitty 臉、側邊聖誕襪與蝴蝶結裝飾、下方白色 Hello Kitty 字樣。",
    "組合：本商品為零食組合商品（과자 기획）。",
    "尺寸、材質：官方未公布，以實際商品為準。",
    "運費：運費到貨秤重後另外通知（二補）。",
    "現貨：這系列在韓國很熱門，有提早賣完的情況；下單前會先幫您確認門市有沒有貨，不保證現貨。若確認無貨，已付款項全額退款。",
  ],
};


// 韓國 Maison Clover 淡香精 50ml Keep Me Close（메종 클로버 EDP 50ml 킵 미 클로즈）：我們代買（mode buy），比照 HKTC01。
// 主圖 img/dg_mclv01_1.jpg 為 Olive Young 商品圖（goodsNo A000001005339，縮圖 01）；規格圖 img/dg_mclv01_2.jpg 為自製繁體規格卡。
// price 為 Olive Young 目前特價；特價結束後需依原價調整。
const MCLV01 = {
  id: "MCLV01", name: "韓國 Maison Clover 淡香精 50ml Keep Me Close", ip: "Maison Clover", country: "韓國", cats: ["Maison Clover", "韓國香水"], cur: "KRW", price: 68400,
  imgs: [IMG_HK + "dg_mclv01_1.jpg", IMG_HK + "dg_mclv01_2.jpg"],
  variants: [{ name: "Keep Me Close 50ml", limit: 0 }], totalLimit: 0, mode: "buy",
  saleAt: "", publishAt: "", closeAt: "",
  ship: "國際運費、賣貨便運費到貨秤重後另外通知（二補）", src: "https://www.oliveyoung.co.kr/store/goods/getGoodsDetail.do?goodsNo=A000001005339", pack: "",
  extra: [
    "規格：Maison Clover 淡香精（Eau de Parfum）Keep Me Close（킵 미 클로즈），容量 50ml。",
    "運費：運費到貨秤重後另外通知（二補）。",
    "現貨：不保證現貨，下單前會先幫您確認是否有貨。若確認無貨，已付款項全額退款。",
    "價格：特價結束後依原價調整。",
  ],
};

// ちいかわ ぽわっとも 第 2 彈 星星發光 Type-C 防塵塞（USB Type-C 發光配件，全 5 款，一款一件）：我們代買（mode buy），預購。
// 主圖 img/dg_ckpw01_1.jpg 為官方 5 款陣容圖。日圓定價每款相同（含稅 ¥1,848）。款式對應官方型號 D 飛鼠 CK-110D、E 栗子饅頭 CK-110E、F 海獺 CK-110F、G 獅薩 CK-110G、H 古本屋 CK-110H（型號只供內部對照，不放在客人看得到的頁面）。
const CKPW01 = {
  id: "CKPW01", name: "吉伊卡哇 ぽわっとも 第 2 彈 星星發光 Type-C 防塵塞", ip: "吉伊卡哇", country: "日本", cats: ["吉伊卡哇", "周邊"], cur: "JPY", price: 1848,
  imgs: [IMG_HK + "dg_ckpw01_1.jpg"],
  variants: ["飛鼠", "栗子饅頭", "海獺", "獅薩", "古本屋"].map((n) => ({ name: n, limit: 0 })), totalLimit: 0, mode: "buy",
  saleAt: "", publishAt: "", closeAt: "",
  ship: "預購，預計 2027 年 3 月下旬發售，國際運費到貨秤重後另計", src: "https://www.gourmandise.jp/view/item/000000011178", pack: "",
  extra: [
    "預購，預計 2027 年 3 月下旬發售，國際運費到貨秤重後另計。",
    "規格：可插在 USB Type-C 接頭上的星星造型發光配件，插上支援 Type-C 的手機或行動裝置就會發光（由裝置供電，手機待機時也會發光）。一款一件，共 5 款可選：飛鼠、栗子饅頭、海獺、獅薩、古本屋。",
    "注意：依裝置接頭周邊的形狀，可能無法安裝。",
    "運費：國際運費、賣貨便運費到貨秤重後另外通知（二補）。",
    "現貨：預購商品，不保證現貨；若確認無法取得，已付款項全額退款。",
  ],
};

// Cha-muuu（チャームー）ちいかわ 立體絨毛鑰匙圈（立体ぬいぐるみキーホルダー）全 3 款：我們代買（mode buy），官方 EC 2026-12-18 開賣。
// 價格依官方新聞稿（2026-12-14，PR TIMES）：每款 ¥4,500 含稅；官方商店開賣前為密碼頁，限購、開賣時刻、出貨日官方都尚未公布，頁面不寫死。
// 主圖 img/dg_ckmk01_1.jpg 為新聞稿官方 3 款陣容圖（左→右：吉伊、小八、兔兔）。
const CKMK01 = {
  id: "CKMK01", name: "吉伊卡哇 立體絨毛鑰匙圈（Cha-muuu）", ip: "吉伊卡哇", country: "日本", cats: ["吉伊卡哇", "周邊"], cur: "JPY", price: 4500,
  imgs: [IMG_HK + "dg_ckmk01_1.jpg"],
  variants: ["吉伊", "小八", "兔兔"].map((n) => ({ name: n, limit: 0 })), totalLimit: 0, mode: "buy",
  saleAt: "", publishAt: "", closeAt: "",
  ship: "12/18 官方線上開賣後代為下單，國際運費到貨秤重後另計", src: "https://prtimes.jp/main/html/rd/p/000000002.000193449.html", pack: "",
  extra: [
    "發售日：2026 年 12 月 18 日（五）官方線上商店開賣，開賣後由我們代為下單。國際運費到貨秤重後另計。",
    "規格：白色與米色系立體絨毛造型鑰匙圈，搭配金色扣環，共 3 款可選：吉伊、小八、兔兔。",
    "限購：官方尚未公布每人限購數量；若有限購，會依官方規定的數量處理。",
    "出貨：官方尚未公布出貨時間，確認後會再通知。",
    "運費：國際運費、賣貨便運費到貨秤重後另外通知（二補）。",
    "現貨：熱門新品，開賣後可能很快售完，不保證現貨；若確認無法取得，已付款項全額退款。",
  ],
};

// 吉伊卡哇 兔兔玩偶＋御守組合（預約品）：客人已確認台幣售價 NT$679，固定台幣（cur TWD，不隨匯率變動），我們代買。
const CKUO01 = {
  id: "CKUO01", name: "吉伊卡哇 兔兔玩偶＋御守組合（預約品）", ip: "吉伊卡哇", country: "日本", cats: ["吉伊卡哇", "周邊"], cur: "TWD", price: 679,
  imgs: [],
  variants: [{ name: "兔兔玩偶＋御守組合", limit: 0 }], totalLimit: 0, mode: "buy",
  saleAt: "", publishAt: "", closeAt: "",
  ship: "預約品，預計 2027 年 4 月下旬以後出貨", src: "", pack: "",
  extra: [
    "預約品：預計 2027 年 4 月下旬以後出貨，下單後無法取消或退換貨。",
    "數量有限，不保證一定有貨；若未買到，已付款項全額退款。",
    "運費：國際運費每公斤 NT$300（未滿 1 公斤以 1 公斤計），總重未滿 5 公斤每公斤另加 NT$100，另加國內賣貨便 NT$38，到貨後另計。",
  ],
};

export const CATALOG = [SHIPPING, HKTC01, MCLV01, CKPW01, CKMK01, CKUO01, ...nine];
