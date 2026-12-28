# ZOARÉ app

不用編譯的網頁 app（純 ES modules＋CSS），手機優先。iPhone 的原生 app 在 [`native/`](../native/README.md)：畫面用 Swift 重寫，規則和文字共用這裡的 `js/`。
**兩個 app**，同一套程式、各自的入口、圖示和網址，打包後是分開的兩包：

| app | 給誰 | 入口 | 分頁 |
| --- | --- | --- | --- |
| 商城 `shop` | 批發客、代購客、女裝批發客（多半是小賣家、團購主） | `index.html` → `js/main-shop.js` | 首頁／逛逛／我的商城／購物車／我的 |
| 調度台 `console`，名字叫 **QBI bot｜自動化平台**（老闆 12/24 定的；桌面圖示下面的字是「QBI bot」） | 老闆 | `desk.html` → `js/main-desk.js` | 總覽／後台／交代／進度（樹狀圖・排程）／bot |

資料從哪裡來看 `js/config.js` 的 `LIVE`：

- `null`：**示範**。商品、訂單、任務都是編的，存在這台裝置的瀏覽器裡。直接開檔案、預覽都是這種（網頁的 `<html>` 沒有 `data-live`）。
- `{ base: "", ways: ["line", …] }`：**正式**。從 Worker 的 `/app/`、`/desk/` 打開時，伺服器會在網頁上寫 `data-live`（見〈接上正式系統〉）；商城的還會寫 `data-ways`＝現在可以用哪幾種登入。

## 怎麼跑

```
node /path/to/any-static-server app/     # 任何靜態伺服器都可以：index.html 是商城、desk.html 是調度台
node --test "app/tests/*.test.mjs"       # 資料層的測試（規則、下單、公式、調度員、後台…）
npm test                                 # 在 repo 最外層：伺服器的測試，含 app 接上真的伺服器程式（要 Node 22.15 以上）
node app/tools/pack.mjs shop <空的資料夾>    # 只裝商城用得到的檔案（desk＝調度台；--live=https://網址 就是接正式系統）
python3 app/tools/build_demo.py          # 從 repo 的 catalog.json、img/、women/ 重建示範商品（app/data、app/media/p）
python3 app/tools/fonts.py <原始字型的資料夾>   # 改了很多文字之後重做字型檔（fonts/），做法寫在檔頭
node app/tools/ahead.mjs                 # 改了哪一支 import 了什麼之後，重做 index.html 裡「先拿好」那一排（客人打開比較快）
```

### 畫面檢查工具（用量的，不用猜的）

```
node app/tools/audit.cjs --all=shop            # 客人版每個畫面走一遍；也有 --all=seller、--all=console、--all=office（後台）
node app/tools/audit.cjs --app=shop --route=product --params='{"id":"p001"}'
node app/tools/audit.cjs --app=console --tab=tree --w=360 --h=740 --shots=存截圖的資料夾
```

它會打開真正的畫面，從截圖的像素量文字對比（一般字 4.5:1、大字 3:1，玻璃與漸層底也量得到），再檢查：商品照片有沒有整張看得到（不能被裁）、可以點的東西有沒有 44px、有沒有左右捲或超出畫面、主要按鈕是不是只有一顆、商品卡上價格是不是最大最粗、一個區塊有沒有超過三種字級、破圖、有沒有出現不能給客人看的字、有沒有程式錯誤。交付前每一組都要跑到「全部通過」，或逐條說明為什麼可以接受。

## 資料夾

```
index.html desk.html    兩個 app 的入口（商城、調度台），各有自己的 *.webmanifest 和圖示
fonts/                  字型檔（只留 app 用得到的字）和 fonts.css，由 tools/fonts.py 產生，不要手改
css/tokens.css          設計變數（顏色、字、間距、動態）。換配色只改這個檔
css/base.css            重設、版面骨架、字級 class、小工具
css/components.css      共用元件（按鈕、籌碼、清單、玻璃面板、徽章、進度條…），檔頭有目錄
css/motion.css          進場與換頁動畫
css/pick.css sizes.css  選顏色的元件、尺寸規格（方格紙比大小、尺寸表）
css/shop*.css seller*.css store.css     商城自己的樣式      css/console*.css bot-face.css tree.css     調度台自己的樣式
js/main-shop.js main-desk.js    每個 app 有哪些分頁、哪些畫面，打開時先做什麼（都交給 js/core/start.js）
js/config.js            接到哪裡：示範或正式（看網頁上有沒有 data-live）
js/core/                共用程式：start landing place homescreen getapp back app dom icons format number store motion sheet keepfocus print shot sizes colorpick copy figure speech compat
js/data/                資料層（見下）
js/live/                接正式系統：拿資料、把伺服器的樣子換成 app 的樣子、送單送指令
js/shop/                客人版畫面        一個 route 一個檔，檔名＝route 名
js/seller/              我的商城畫面
js/console/             調度台畫面          後台那幾頁的檔名是 office*.js
data/catalog.json       示範商品（只有客人可以看的欄位）
media/                  logo、app 圖示、去背的商品圖 media/cut/、bot 的角色 media/bots/
native/                 包成 iOS app 時要用的檔案（Siri 捷徑的程式等）
tools/                  重建示範資料、字型、畫面檢查的腳本（不會載進 app）
tests/                  資料層的測試：node --test "app/tests/*.test.mjs"
                        said-*.txt 是老闆真的會說的話和答案（一行一句），改了聽話的程式就對一次；新的句子加一行就好
                        *.test.mjs 是一條一條的規則；longrun／shoprun／mallrun 是「放著亂按幾百步」的壓力測試
                        （固定亂數種子，錯了重跑會一模一樣），每一步都檢查錢和規矩有沒有破
```

## 設計語言「型錄」

全新設計，不沿用舊商城的配色。老闆選的方向 B，之後說「看起來有點凌亂，視覺上再舒服一些」，所以現在的規矩是：

- **一頁只有最上面一塊顏色，而且是淡的**（`Screen({ pg })` 的大標那一塊，下緣圓角）。往下都是白底，一段一段用留白分開（`.section.part`），不用色塊或粗線隔。
- **東西不互相壓、不斜著放，字一律橫著排。** 只有剛剛按了什麼、蓋章的那一下可以有一顆小印章。
- 商品放在整齊的淡灰格子裡，一樣大；一整排狀態或數字用一樣大的淡灰圓角格子，或用細線分開的清單。
- 要特別看的一小塊放進淡灰的 `.soft-box`；鮮豔的原色只用在小地方（徽章、進度、小圓點）。
- 標題用明體、價格用粗胖的數字；沒有漸層底、沒有發光、沒有重的影子。

- 顏色：`pg-cover`（主色）、`pg-lemon`、`pg-sky`、`pg-pink`、`pg-alt` 是最上面那一塊的底色，畫面上看到的是調淡過的（`--cover-pg`…，`palette.js` 的 `softOf`），上面一律黑字；`pg-paper` 是白底，`pg-ink` 只給 VIP 的票券。
  字和線一律用 `--text-1`／`--text-2`／`--hairline`／`--btn`／`--btn-ink`，會跟著那一塊換。主色可以讓使用者自己換（17 色，也可以自己調）。
- 狀態：正在做＝淡藍、等你＝淡黃、卡住／來不及／要退款＝淡紅，其他都是灰的。每一個都一定有字，不能只靠顏色分。
- 字：標題 `--ming`（明體）、價格和大數字 `--fat`（`.fat`，20px 以上）、內文 `--hei`、小的英數字 `--slim`（`.num`）。
- 描圖紙（`.vellum`，就是玻璃）只用在浮在內容上面的東西：分頁列、捲動後的導覽列、貼底的動作列、面板、提示。它的上層不能有 opacity／filter／mask／clip-path／mix-blend-mode。
- 商品圖：`Shot(item)`（`js/core/shot.js`）有去背就直接站在格子裡、帶一點很淡的影子，沒有就用照片。
- 每一段最上面那一行用 `SectionHead(標題, { sub, more, onMore })`（`js/core/section.js`），兩個 app 才會一樣。

硬規則（每個畫面都要過）：

1. 顏色、字級、間距、動態時間**只用 `tokens.css` 的變數**，不寫死數值；缺的先加到 tokens 再用。
2. 內文對比 ≥ 4.5:1，大字與圖示 ≥ 3:1（用 `tools/audit.cjs` 從截圖量，換了主色也要過）。
3. 可以點的東西高度 ≥ 44px（`--tap`）。
4. 一個畫面只有一顆 `.btn-primary`（黑色實心）。其他用 `.btn-soft`（淡底）／`.btn-ghost`（細框）／`.btn-plain`（底線）；`.btn-dark` 跟主要按鈕一樣黑，只給面板和卡片裡「就是它」的那一顆。
5. 商品卡上價格是最大最粗的字。
6. 一個區塊最多三種字級。
7. 先看 390px 寬（也要過 360px）：商品兩欄、字不被切、不能左右捲（橫向清單用 `.hscroll`）。
8. Logo 用圖檔（`LOGO`），不重打字。白字那張（`logo-cat-w.png`）只給黑底的 app 圖示用。
9. 動態：進場用 `.fx-rise`／`.fx-place`／`.fx-pop`（一載入就看得到，不靠捲動觸發）；互動回饋用 `js/core/motion.js`；尊重「減少動態」。
10. 不用 `alert/confirm/prompt`（用 `confirmSheet`、`toast`）；不用 `100vh`；不連外部圖片與字型；連結只用畫面內導覽。
11. 舊 iPhone 也要能跑：不用正規式的「前面不能是」（lookbehind）、`color-mix`、`:has()`。`xs.at(-1)` 可以用（iOS 15.0–15.3 沒有，`js/core/compat.js` 補上了，兩個入口都第一個載入它）。
12. 給旁白（螢幕朗讀）用的名字要包含畫面上看得到的字：按鈕裡有字就不要另外寫 `aria-label`，要補充的話放在 `.sr-only` 裡（`tools/a11y.cjs` 會檢查）。
13. 註解與介面文字用繁體中文，寫給不懂程式的人也看得懂。

### 給客人看的字（一定要守）

- 金額只有新台幣，寫 `NT$320`（用 `nt()`）。**絕不出現**日幣、人民幣、匯率、進價、成本（指 ZOARÉ 的成本）、利潤（指 ZOARÉ 的利潤）、廠商名、品番、JAN、簡體字。
  「我的商城」裡小賣家自己的「進貨價／售價／利潤」是他們自己的數字，可以出現；進貨價就是他向 ZOARÉ 買的價格。
- 徽章只有兩種狀態：現貨（一定帶出貨國：`日本現貨`／`韓國現貨`／`中國現貨`）、預購（`日本預購`，旁邊寫出貨時間）。都不是台灣現貨，不能讓人誤會。
- 交期：日本商品寫「廠商湊滿後約 2–3 週」（從湊滿算起）；韓國、中國現貨寫「付款後約 1–2 週到台灣」；預購寫標示的出貨時間。
- 湊單：每個湊單組一條進度，目標寫「約 NT$30,000」（少量叫貨寫「約 NT$10,000」），進度只給百分比，不給金額明細。組名用 `湊單組 A7` 這種代號。
- 物流只有 7-11 賣貨便，結帳時問取貨門市。付款：只收 LINE Pay（12/28 起），付完回報交易號碼後五碼；以前選轉帳、還沒付完的單照原本的帳號付。
- 按鈕動詞開頭、短：「加入（3 件）」「選好了」「送出訂單」「訂單查詢」。會員等級用小標籤：一般會員、VIP。
- 快結單的商品顯示倒數。
- 白話優先：不用「二補」「資源包」「登記」這種行話，改成「到貨秤重後補運費」「官網購買教學」「預約」。
- **尺寸規格只寫真的**：廠商有給才顯示；沒有就寫「廠商還沒提供」＋「用 LINE 問」，不估、不編。

## 共用程式速查（`js/core/`）

```js
import { html, svg, $, $$, on, cls, wait, nextFrame, clamp, uid, mount } from "../core/dom.js";
// html`<button class="btn" @click=${fn} ref=${el => …}>${text}</button>`  → 回傳真正的 DOM 節點；${} 裡的字串自動跳脫；可放節點、陣列、null
import { icon } from "../core/icons.js";                 // icon("bag", "ic-sm")；有哪些圖示看 icons.js 最上面的清單
import { nt, num, pct, md, mdw, hm, mdhm, rel, countdown, dur } from "../core/format.js";
import { tidy, lastFive, mobileOf } from "../core/number.js";  // 打數字的格子（見下）、付款後五碼、台灣手機
import { createStore, clearAll } from "../core/store.js"; // store.get() / set(patch|fn) / subscribe(fn) → unsubscribe / reset()
import { reduced, bump, shake, glint, countUp, flyTo, flip, heroTransition, drag, afterPress } from "../core/motion.js";
// afterPress(fn)：手指還按著時先不要動版面（不然正要點的那一下會點空），放開後才做
import { openSheet, closeAllSheets, confirmSheet, toast } from "../core/sheet.js";
import { Screen, nav, LOGO, restart } from "../core/app.js";
import { copyText } from "../core/copy.js";              // 複製；手機不給複製的時候，把字選起來讓他自己按
import { toHant } from "../core/hant.js";              // 簡體換成台灣的繁體（用講的常常變成簡體）；本來就是繁體的一個字都不動。對照表選自 OpenCC（Apache-2.0）
import { Yen, Stamp, No } from "../core/print.js";       // 價格（粗胖數字）、印章、黑圓編號
import { Shot, hasCut } from "../core/shot.js";          // 商品圖：有去背就直接站在格子裡
import { SizeBlock, SizeChart, SizeTable, SizeBoard, SizeMark, SpecTable } from "../core/sizes.js";   // 尺寸規格的畫面零件（見下）
import { ColorPicker } from "../core/colorpick.js";
import { SectionHead } from "../core/section.js";       // 一段最上面那一行：標題、一句說明、右邊的「看全部」
```

- 一個畫面＝一個檔，`export default function ({ params }) { return Screen({...}) }`（可以是 async）。
  `Screen({ title, back, onBack, brand, left, right, body, cta, root, navbar, className })`：`root:true` 是分頁的第一層（會顯示分頁列）；`cta` 是貼底的主要動作列；回傳的元素有 `.scrollEl`。
- 分頁可以有兩面（`main-desk.js` 裡的 `also`）：「進度」這一格是樹狀圖和排程，左上角切換；從哪一面離開，回來就是哪一面。
- 導覽：`nav.push(route, params, { hero: 被點的那張 <img> })`、`nav.pop()`、`nav.replace(route, params)`、`nav.tab(tabId, params?)`、`nav.refresh()`（原地重畫、不重播進場）、`nav.badge(tabId, n)`、`nav.tabEl(tabId)`。
  `hero`：下一頁把大圖標上 `data-hero`，被點的小圖就會「長」成那張大圖。
- 畫面要跟著資料變：`const el = Screen({...}); el.onDestroy = store.subscribe(() => nav.refresh()); return el;`（畫面被換掉時 app.js 會呼叫 `onDestroy`；`el.onShow` 則是放上畫面之後呼叫，適合啟動數字跳動、計時器）。
  會一直跑的計時器（倒數、示範時間）一定要在 `onDestroy` 清掉。只改一小塊時直接改 DOM，不要整頁 `nav.refresh()`（輸入框會失焦）。
- 打數字的格子（`inputmode="numeric"`、`"decimal"`）**不寫 `maxlength`**，`@input` 用 `tidy(input, { places, max, last })`：貼上「約 12.5 公分」「NT$1,290」、全形數字都讀得對，太長的不收。寫了 `maxlength`，貼上的字會先被切短，12.5 就變成 12、1,290 就變成 1（`tests/number.test.mjs` 會擋）。
- 外框（`.device`、`.sheet-host`）釘住了：瀏覽器在打字、`scrollIntoView` 的時候推不動整個 app。新的色塊要藏多出來的東西，`overflow: hidden` 後面再寫一行 `overflow: clip`；`tools/audit.cjs` 會把每一格都捲到中間，有框跑掉就會說。
- 商品圖一律 `loading="lazy"`，`js/core/near.js` 會在離畫面還有 700px 的時候先載好（瀏覽器自己的只認得整個網頁在捲，畫面裡自己捲的要等露出來才載）。
- 旁白、鍵盤的游標不用畫面自己管：點了之後那一塊重畫、按鈕換成新的一顆，`js/core/keepfocus.js` 會停到新的那一顆；換頁停在新畫面的大標，返回停回剛剛點的那一顆。用手指點的人看不出差別。
- 面板：`const s = openSheet({ title, body, foot }); s.close()`；`await confirmSheet({ title, text, yes, no })` → boolean；`toast("已加入購物車", { icon: "check" })`。

## 資料層（`js/data/`）

所有模組都是純 ES module，**Node 也能直接 import**（不碰 DOM；`fetch`／`localStorage`／計時器只在函式裡用），所以能用 `node --test` 測。
純函式：`rules.js`、`trips.js`、`formula.js`、`copy.js`、`dispatch.js`、`who.js`（登入、帳號要說的話）、`live/goods.js`、`live/orders.js`。有狀態（用 `createStore`）：`session.js`（store 叫 `session`）、`seller.js`（`seller`）、`console.js`（**store 叫 `desk`**，不叫 console）、`prefs.js`（`prefs`）、`notes.js`（`notes`，通知）、`office.js`（`office`，不存在裝置裡，每次打開都拿新的）。
時間一律是毫秒時間戳；要測試的函式都可以把 `now` 傳進去。**以實際檔案的匯出為準**，下面是速查。

### 商品 `catalog.js`（資料在 `data/catalog.json`，只有客人可以看的欄位）

```ts
Item = {
  id,                            // 不透明代號 "p001"／"w01"／"d01"，不是品番
  line: "jp" | "women" | "daigou",   // 批發｜女裝批發｜代購
  name, series,                  // 品名、角色或系列
  cat, cats: string[], type,     // 主分類 id、全部分類 id、商品類型（吊飾・鑰匙圈／絨毛娃娃／包袋・收納／盒玩・盲盒／生活雜貨…）
  img, imgs?, photo?: true,      // 圖；photo＝情境照／穿搭照（滿版裁切），沒有就是白底商品照
  g, v,                          // 一般價、VIP 價（NT$／個）；代購是「要付我們的金額」
  unit, boxed?: true, packText,  // 訂購單位（批發：數量是 unit 的倍數）、整盒整箱、白話「3 個起，每次加 3 個」
  origin: "jp" | "kr" | "cn", stock: "now" | "pre",
  shipText?, shipAt?,            // 預購：「1 月下旬」（載入時從相對天數換算）
  pool?,                         // 湊單組 id（日本商品才有）
  small?: { g, v, unit, pool },  // 可以「少量叫貨」（貴 5%，自己一條湊單進度）
  added, deadline?,              // 上架時間、結單時間（時間戳，載入時換算）
  clr?: true, left?,             // 跳樓大拍賣、剩幾個
  fam?, variant?,                // 同款不同角色：同一個 fam
  retail?, spec?, hot?,          // 建議售價（參考）、規格（廠商給的原文：尺寸、材質、容量…，由 size.js 讀）、熱賣名次
  min?, colors?, sizes?, quote?, // 女裝：每款最少 2 件、顏色、尺寸、私訊報價（沒有價格、不能下單）
  dg?: { mode: "buy" | "self", variants: [{ id, name, buy, fee, official?, limit?, img? }], totalLimit?, openAt?, closeAt?, note }
}       // buy＝請我們買的商品款；fee＝你自己在官網買、我們只收的代購費；official＝官網定價換算成新台幣（大約）
Pool = { id, label: "湊單組 A7", pct, kind: "normal" | "small", target: "約 NT$30,000", state: "open" | "full" | "ordered" }
Cat  = { id, name, line, img, count }
```

```js
await loadCatalog()             // 抓一次 data/catalog.json（shop/boot.js 已經呼叫了，畫面裡直接用下面的函式）
getItem(id)   listItems({ line, cat, series, type, origin, stock, band, size, q, clr, sort, limit })   // sort: hot | new | price-asc | price-desc | closing
   // band＝東西多大（"s" 10 公分內｜"m" 10–20｜"l" 20 以上；沒有尺寸的商品不會出現）；size＝衣服的尺寸（"M"）
catsOf(line)  seriesOf(line) → [{ name, count, img }]   familyOf(item)
hotItems(line, n)  freshItems(line, n)  closingSoon(n)  clearance()   getPool(id)  listPools()
```

### 尺寸規格 `size.js`（純函式）＋畫面零件 `js/core/sizes.js`

各家廠商寫法不一樣（`H25.5xW21.5xD11.5cm`、`約 H180×W112×D112mm`、`全長約18cm`、`座高約12cm`、`φ58×D8mm`、`22~24cm`…），都讀成同一種；**讀不懂就當沒有**，不猜。**讀錯比讀不到更糟**，所以下面這些故意不讀（規則是拿真的 21,181 款商品跑過以後定的，`tests/size.test.mjs` 每一條都有例子）：

- 太小的數字：筆芯 `0.5mm`、方格 `5MM` 不是商品多大（規格裡小於 0.3 公分、品名裡小於 1.5 公分的不算）；四捨五入後變 0 的那一邊不寫。
- 黏在英文字裡的 H／W／D（`LED 5cm`、`3D 8cm`、`iPad 20x30cm`）不是寬深高；黏在型號後面的（`KT-25cm`）不是尺寸。
- 範圍：`23-25cm`、`23cm~25cm`、`23～25cm` 都讀成範圍。名字裡有「襪」「鞋」的才當「適合腳長」（襪子造型的吊飾、鞋帶、鞋盒不算）；廠商只寫範圍、沒寫量哪裡的（`fit`），照抄範圍，不說它是長、不畫方格紙、不進大小篩選。
- 前面被切掉的規格（`.3x 0.5x 14.9cm`）、全部是 0、超過 4 公尺的：當成廠商沒填。
- 「含包裝」只認尺寸後面括號裡寫的（`(パッケージ)`、`（含包裝）`）；「個別包裝」「不含包裝」都不是。
- 衣服：只讀女裝規格裡「衣長74 胸圍146」這種乾淨的公分數字。吋、尺、`80/85`、衣長寫範圍、同一個地方寫兩次的都不讀，**原文留在「說明」給客人自己看**；腰圍、胸圍這種寫範圍的（`腰圍64-80`）表上放小的數字，下面照抄整個範圍。
- 讀不成尺寸的那段字照廠商原文留在「說明」，不會只剩半截。
- 小賣家自己的商品不從品名猜尺寸（他有尺寸欄可以填）；品名寫的是「給多大的娃娃用」的也不算。

```js
// size.js
sizeOf(item) → null | { w?, d?, h?, len?, dia?, box?, lo?, hi?, sit?, foot?, fit?, state?, also? }      // 單位公分。item.size（小賣家自己填的）優先，再來是 spec、品名（自己的商品不看品名）
sizeText(size) → "約寬 8 × 深 5 × 高 12 公分"   sizeShort(item) → "高 12 cm"｜"S–XL"（商品卡角落用）   longest(size)   bandOf(item) → "s" | "m" | "l" | ""   BANDS
chartOf(item) → null | { cols: ["衣長", "胸圍"], rows: [{ size: "M", v: [62, 100] }], to?, note? }   // 衣服的尺寸表（平放量、公分）；to＝廠商寫範圍的那幾欄寫到多少   PLACES（可以量的地方）
specRows(item) → [["尺寸", …], ["容量", …], ["材質", …], ["說明", …]]   sizeLines(item) → ["M：衣長 62、胸圍 100 公分"]
fixSize(x) / fixChart(c, sizes)      // 把別人填的資料整理乾淨（亂填、負的、太大的都不收）   SIZE_MAX → { side: 400, wear: 300 }（寬深高、尺寸表最多到幾公分）
// js/core/sizes.js（畫面）
SizeBlock(item, { onAsk, width })    // 方格紙上照實際大小擺出來＋旁邊放硬幣／卡片／手機／A4／人來比＋大數字＋規格表
SizeChart(item, { onAsk, width })    // 衣服：示意圖（標 A、B…）＋尺寸表＋每一欄怎麼量
SizeTable(item, { letters?, width? })   SizeBoard(item, { width })   SizeMark(item)（商品卡上的小標）   SpecTable(rows)
// 只算、不碰畫面的三個（tests/sizes.test.mjs）：
wearShape(item, cols) → { up, low: "skirt"|"legs"|"", arms }      // 這是什麼衣服：洋裝＝上半身接裙子、連身褲＝上半身接褲管
wearPlan(shape, cols, vals, W, own?) → { d, marks, letters, exact, H, … }   // 示意圖怎麼畫、字母標在哪；圖上標不到的欄位不發字母
tablePlan(chart, { letters?, fit? }) → { px, gap, slim, stack, fold, wrap, widths }   // 尺寸表怎麼排才不會比手機寬
```

- 方格紙上的商品：有去背、而且寬高都知道 → 照實際比例放；只知道一邊 → 只有標數字的那一邊照實放；沒去背 → 畫一個照尺寸的虛線框，照片放進去對照。圖下面那行小字會照實說是哪一種。
- 比大小的東西（十元硬幣 2.6、卡片 8.6×5.4、手機約 7×15、A4、160 公分的人）和衣服示意圖都是示意。
- 尺寸表永遠跟外面一樣寬，不左右捲：最多 6 欄、數字到 300.5、尺寸名稱 12 個字都排得下。放不下的時候照順序：字母疊到欄名上面 → 長的尺寸名稱折兩行 → 數字縮小（型錄版 30px 起、店面版 19px 起，最小 12px）。
- 衣服示意圖、表頭、「量哪裡」三個地方的字母是同一份（`wearPlan` 發的），所以表上有的字母圖上一定找得到；右上角「示意圖」的牌子會蓋到衣服或量線時，整件往下挪。
- 「比大小」那排按鈕只做一次，換的時候只改哪一顆亮著，鍵盤和旁白的游標才會留在剛按的那一顆。
- 小賣家：ZOARÉ 的商品廠商沒給尺寸時可以自己量了補上（`seller.js` 的 `setMeasure`），畫面上會標「店家自己量的」；廠商有給的以廠商為準。自己的商品在商品資料填（寬深高或尺寸表、材質）。
- 自己的商品的表單（`seller/ownitem.js`＋`seller/sizeform.js`）：新的存好就上架；已經下架的改了再存，還是下架的。新商品的分類先放「其他」（文案不會有「#其他」）；顏色、尺寸打了字沒按「加上」，存的時候一樣算；寬深高和尺寸表只存一種：現在選的那一種有填就存它，沒填的話另一種填過的照舊留著（`specToSave`），會留還是會換掉先寫在切換鈕下面；數字超過上限（`SIZE_MAX`）那一格會框起來、旁邊講「最多 400 公分，這格先不算」；寬深高的數字打到四位數字會自動小一號，格子裡才看得完。
- 文案（`copy.js`）自動帶「尺寸／材質／說明」各一行；LINE、IG、Threads 這種短貼文只帶尺寸。

### 規則 `rules.js`（純函式，照現有商城）

**只有批發（IP批發、女裝批發）分 VIP／非 VIP 的價格；代購大家同一個價錢**，沒有門檻、不能折購物金（老闆 12/24）。畫面上代購那一區不寫「VIP 價」「會員價」。

```js
TIERS.none | gen | vip → { id, name, fee, rule, coupons, perks }     PLANS / getPlan(id)   // gen、vip、pack-week、pack-month
priceOf(item, tier, { small })   unitOf(item, { small })   snapQty(item, qty, { small })   vipSave(item)
badgeOf(item) → { kind: "now" | "pre", text: "日本現貨" }   leadText(item)   stockNote(item)   ORIGIN
poolView(pool) → { label, pct, target, text, leftText, state }
cartCheck(lines, tier, { getPool }) → { ok, tier, total, goods, qty, issues: [{ code, text, need? }], groups: [{ id, label, kind, pool, lines, sub, qty }], vipSaves }
   // 平常不用直接呼叫，用 session.js 的 checkCart(line)
shipFee({ kind: "dom" | "intl", kg })   dgCost(item, variantId, mode, qty) → { mode, goods, fee, total, official, later }   dgState(item) → "soon" | "open" | "closed"
poolLabels(ids) → Map（原本的名字 → 給人看的名字）       // 伺服器給的「湊單組 1TVCMO1」只寫最後三碼「湊單組 MO1」，撞名才多寫一碼
feeAmount(note) → 老闆寫的運費通知裡總共要付多少（「國際 400＋賣貨便 38＝438」→ 438；看不出總數回 0，讓客人自己填）
STATUS   orderSteps(line)   orderProgress(order) → [{ key, label, note, state: "done" | "now" | "todo", at? }]   nextAction(order)
```

### 客人的狀態 `session.js`

`session.get()` → `{ user: { name, tier, until, coupons: { dom, intl }, credit: [{ id, amt, min, exp, used }], pack }, line, cart, orders, pickup: { name, phone, store }, pools }`

```js
setLine(line)   setTier(tier)（示範用）   tierNow()   hasPack()
poolNow(id) / poolsNow()                  // 湊單進度請用這兩個（付款後進度會動），不要直接用 getPool
cartAdd(id, qty, { small?, variant?, mode? }) → 現在的數量     cartSet(id, qty, opts)   cartRemove(id, opts)   cartClear(line?)
cartLines(line?) → [{ key, id, item | plan, qty, small, variant, mode, price, sub, line }]   cartCount(line?)   cartQty(id, opts)   cartStyleQty(id)
   // 女裝的 variant 是「顏色・尺寸」字串；代購的 variant 是款式 id（"v1"）
joinPlan(planId)   leavePlan(planId)   planInCart(planId)        // 會員方案是放進購物車的品項（算在批發那張單）
checkCart(line) → cartCheck 的結果      creditsUsable(amount)
placeOrder({ line, pickup, creditId?, note? }) → Order（不能下單會 throw Error，訊息就是給客人看的話）
reportPayment(id, last5)   chooseShip(id, "first" | "together")   cancelOrder(id)   listOrders({ line?, status? })   getOrder(id)   groupText(group)
seedSession() / startDemo() / stopDemo() / resetSession()        // boot.js 會處理；示範：回報後約 5 秒自動對帳成功，湊單進度會自己往前走
// cancelOrder 只能取消「待付款」的單：用掉的購物金會還回來；這張單買的會員方案、素材包一起取消（等級回到原本的）
```

`Order = { id（ZO／ZW／ZD 開頭）, line, at, status, times: { [status]: 時間 }, lines: [{ id, name, img, variant?, small?, qty, price, sub, pool? }], total, goods, discount, pay, pickup, note, paid5?, track?, ship?, tier, groups: [{ pool, label, pct, state: "wait" | "pool" | "po" | "arr" | "sh" | "direct", at? }] }`
`status`：`待付款 → 已回報匯款 → 已付款 → 已叫貨 → 已到貨 → 已出貨`，或 `已取消`。

### 我的貨什麼時候寄出 `trips.js`（純函式）

一張訂單會分好幾批寄：每個湊單組、現貨、預購各是一批。`tripsOf(order, now)` 把訂單拆成一批一批，`etaOf` 算出大概什麼時候寄；
`myGoods(orders, now)` 把同一個湊單組的貨合在一起，給「我的」最上面的〈湊單狀況〉和〈寄出時間〉用（畫面在 `shop/mygoods.js`）。
還沒湊滿的只說「湊滿後約 2–3 週」，不猜日期；叫貨之後才寫得出大概哪幾天。

### 我的商城：`formula.js`（純）、`copy.js`（純）、`seller.js`（store `seller`）

```ts
Formula  = { id, name, mode: "times" | "plus" | "margin", value, round: "up10" | "end9" | "end90" | "none", minProfit? }
Platform = { id: "line" | "fb" | "ig" | "threads" | "shopee" | "myship", name, on, feePct, feeFix, style }
Source   = { id: "jp-now" | "jp-pre" | "kr" | "cn" | "women" | "daigou", name, formulaId }
```

```js
// formula.js
applyFormula(formula, { cost, platform? }) → { price, cost, fee, profit, margin, steps: string[], warn? }   profitAt(price, { cost, platform })
sourceOf(item)   formulaText(formula)   MODES   ROUNDS   DEFAULT_FORMULAS / DEFAULT_PLATFORMS / DEFAULT_SOURCES
// copy.js
postCopy({ item, price, deadlineText?, choices? }, platform, store) → 排好版的文案   groupNotice([{ item, price }], store)   copyIsClean(text)
soldChart(item, have) → 尺寸表只留客人買得到的那幾列（店面、貼文都用這個，兩邊才會一樣）
specLines(item, { short?, have?, most? }) → ["尺寸：約寬 8 × 高 12 公分", "材質：帆布"]      // 文案裡的規格，一行一件事；short＝只留尺寸、容量；have＝客人買得到的款式（衣服只列那幾個尺寸，尺寸的名字整個比、不拆開）；
                                                                                    // most＝一組好幾種大小的最多寫幾種（貼文給 2，後面接「…等 3 種大小」；沒給就全部寫）。有「尺寸：S、M」可以選的商品，量出來的那一行叫「大小」
arriveText(item) → 給小賣家的客人看的交期（批發商品從「叫貨後」算，不從結單算；只有批發的角色商品會寫「正版」）
// seller.js：seller.get() → { store: { name, lineId, intro, open }, formulas, sources, platforms, pickups, listings, plusOnes, deadlineText, own, sold, look }（照片另外存在 store `pics`）
setupStore({ name, lineId, intro, presetId?, platformIds? })   updateStore(patch)   setDeadline(text)   setPickup(id, patch)   resetSeller()   seedSeller()（示範商城）
costOf(item)（小賣家的進貨價）   canList(item) → { ok, code, why?, qty?, orderId? }（批發商品要先叫過貨、而且確認付款才能上架；code：ok｜own｜unpaid｜order｜quote｜self｜soon｜closed｜soldout｜missing）   formulaFor(item)   preview(item, { formulaId?, platformId? })   getFormula(id)   getPlatform(id)   platformsOn()
saveFormula(f)（不合法會 throw）   removeFormula(id)   setSourceFormula(sourceId, formulaId)   setPlatform(id, patch)
measureOf(itemId)   setMeasure(itemId, { size } | { chart } | null)   sized(item) → 帶上小賣家自己量的尺寸的商品（廠商有給就不動）
saveOwn({ name, price, …, size?, chart?, material? })   getOwn(id)   ownItems()
listOne(itemId, { formulaId? })   listMany(itemIds) → 成功幾個   unlist(id)   restoreListing(listing, at?)   toggleListing(id) → { ok, code, on }   setPrice(id, price | null)
setListingFormula(id, formulaId)   setListingPlatforms(id, ids)   getListing(id)   listingOf(itemId)   isListed(itemId)
priceOfListing(listing, platformId?)   listingsView({ onlyOn? }) → [{ listing, item, price, cost, fee, profit, margin, steps, plus }]
parsePlusOnes(text) → [{ who, key, qty, cancel?, listingId?, itemName?, unknown?, why? }]   addPlusOnes(rows)   removePlusOne(id)   clearPlusOnes()   samplePlusOnes()
rollup() → { byItem: [{ listing, item, qty, room, more, box, lack, price, profit, noCost, picks }], byBuyer: [{ who, lines, qty, total }], pieces, total, profit, toOrder }
rollupToCart() → { added, skipped }   stats() → { listed, on, pieces, sales, profit, buyers }
```

### 只有 VIP 可以開店、每個商品自己的連結（老闆 12/24）

- **只有 VIP 可以開自己的商城。** 不是 VIP 的人從哪裡進來都先看到 `seller/gate.js` 那一頁（能做什麼、現在的身分、去升級）。開過店、VIP 到期的：店先休息，資料都留著，客人已經下的單還看得到，續了就恢復。伺服器也會再查一次（`app-mall.js`）。
- **每個商品都有自己的連結**，兩種：
  - VIP 商城裡上架的商品：`/app/?m=<商城代號>&p=<上架代號>`（只給 `m` 就是整家店）。客人**不用登入、不用下載**，點開就是那個商品，選款式、件數，留名字和聯絡方式、怎麼取貨就下單；店家收到 LINE 通知，打開 app 單就進來（`data/mallsync.js`）。這一頁（`seller/visit.js`）沒有 ZOARÉ 的字、分頁和價格以外的任何東西：進貨價、公式、利潤、ZOARÉ 的商品代號都不會存到伺服器。
  - ZOARÉ 商城的商品：`/app/?p=<商品代號>`（商品頁右上角的分享，`shop/share.js`）。還沒登入的先看到封面，登入完直接回到這個商品。分享出去的字只有品名和連結，不寫價格。
- 連結怎麼讀、怎麼組都在 `data/startlink.js`（純函式）：`?z=jp|women|daigou`（直接到那一區）、`?p=`、`?go=wish`、`?m=&p=`。`shop/boot.js` 打開 app 的時候照這個走。
- 上架頁的「連結」那一塊是 `seller/linkbox.js`：正式版先把店面發布出去、確定客人打得開才說「可以用了」；預覽版的網址是示範的（`.example`），可以按「看客人點開的樣子」把流程走一遍，下的單是示範的。
- 客人下單的整段流程在 `seller/buyflow.js`，賣家自己的預覽（`storefront`）和客人點連結看到的（`visit`）共用同一份，所以兩邊一模一樣。
- 客人不用登入就能下單，所以沒辦法認人，用上限擋亂來的：一家店一天 60 張、全部的店一天 120 張、同一瞬間一家店只處理 8 張（全部的店 16 張，多的請客人等幾秒再按）、店家一小時最多收到一次 LINE 通知、單留 60 天。
- **很多人同一秒下單也不出錯、不超賣**（`app-mall.js` 的「這台機器自己的帳本」）：資料庫（KV）不能「先看再寫」一次做完，同一個名字一秒也只能寫一次。所以每張單寫在自己的名字底下（`mlo:`），全站一天幾張用一張單一張號碼牌數（`mlt:`）；同一台機器同時進來的單先在記憶體裡記帳再寫；不同機器搶同一個有限量的商品，寫完再列一次，排不進去的那一張自己退掉。摘要（`mlq:`）只是給「客人打開」「店家平常收單」省額度用的，寫不進去就晚點補，算數的永遠是一張一張的單。
- 一張單花的額度：存 3 次（單、號碼牌、摘要；有通知店家的那一張多記 1 次）、列 2 次（有限量的商品多 1 次對帳）。被擋下來的（滿了、賣完了、太多人同時）不存、不列。
- 做不到的：兩台不同的機器在同一瞬間收到、資料庫又還沒讓它們互相看到的時候，可能多收一兩張（這種資料庫的極限）；店家收單時兩張都看得到。
- 連結上最多放 120 款。超過的客人看不到，伺服器會回放了幾款、少了幾款，「我的商城」首頁會提醒店家；上架頁「連結」那一塊也會直接說「這款沒放上去」。開關關著的那款同樣會說「客人點這個連結看不到它」（`linkState()`），不會寫「連結可以用了」。
- **同一次送出重送，一定拿到同一張單**：單號是用「哪家店＋這一次送出的代號」算出來的（`orderIds()`），不是亂數。客人網路斷了再按一次、重送剛好跑到另一台機器、那家店今天剛好滿了，都還是回原本那一張（`again: true`，而且帶著還剩幾件），不會變兩張，也不會跟他說「滿了」「賣完了」「休息中」「下架了」：要說不行之前，先照單號看那一張是不是其實已經成立了，看不到（資料庫讀不到）就請他再按一次。重送不算在「同一個網路位址太頻繁」的次數裡。
  - app 這邊（`data/sendonce.js`）：一張表單從頭到尾用同一個代號；送之前先把代號記在客人的手機上，沒收到回應、關掉重開、重新整理，同一款 30 分鐘內再送還是同一個。送成功才換新的；還有一種也換新的：收了又退掉（兩台機器搶同一件，搶輸的那張，伺服器回 `fresh: true`），不然別台機器還看得到退掉的那張時，會被當成「上次已經成立」。
  - 重送的時候內容改過了（件數、款式、聯絡方式）：伺服器回原本那一張，加上 `changed: true`，畫面會跟客人說「店家收到的是下面這一張」。
- 店家的 LINE 通知（一小時最多一則）等單真的寫進去才傳，**LINE 收了才算通知過**（`mln:`，一小時後自己消失）。LINE 沒收：過幾秒再試一次，還是不收就由下一張單馬上補（這台機器記著哪一張沒傳成）。本來要通知的那一張半路不見了（請求斷掉）：同一張重送的時候補，沒重送就由三分鐘後的下一張補，不會整個小時都沒消息。
- 客人送出之後馬上把頁面關掉、網路斷了，單還是會做完（存好、通知店家）：整張單交給 `ctx.waitUntil`。號碼牌、寫完對帳的那一次列表壞了或等太久，都不會讓單不成立。
- 寫得很慢（超過 60 秒，預留的件數已經放掉）才成立的單：排在最後面，那幾件已經給別人的話它自己退掉，不會賣出兩份。客人這段時間已經用同一個代號重送、而且成立了：晚到的不會把成立的那張蓋掉。
- **發布完馬上又發布**，這個機房讀到的可能還是上一份（最慢一分鐘才看得到新的）：app 每次發布都帶著上次是什麼時候存的（`seen`），伺服器讀到更舊的就回「剛剛改的還在存」（503、`busy`），app 等 5、10、15、30 秒自己再送。不這樣做的話，馬上改回去會被當成「內容沒變」而沒存。
- **送出去了、回應不見了**：網路上是舊的還是新的，手機不知道。所以送之前先把「上次發布的內容」擦掉（`willPublish()`），下一次不管看起來有沒有變都會再送，而且跟伺服器說上一次不確定（`unsure`），伺服器就不會因為「內容一樣」而不存。
- **同一個人有兩份商城**（舊手機和新手機、LINE 裡的瀏覽器和主畫面的 app：商城的資料存在手機裡，各存各的），網路上只有一份。每一份有自己的代號（`by`，不給客人看）；別的那一份比較新的時候，這一份送來的不收，回 409、`other`。店家打開「我的商城」（收單的時候順便問）、或看某個商品的連結時，畫面會說「客人現在看到的是另一份商城」，按「換成這支手機上的」才換（`over`）。舊手機只是打開來，不會把新手機的店蓋掉。
- **什麼時候發布**（`publishSoon()`）：改完等一分半才送，一直改就一直往後延（改好幾樣只送一次），但從第一次改算起最多五分鐘。「營業中／休息中」是急的，三秒就送，後面馬上又改別的也不會被往後延；首頁和商城設定的開關都一樣（`kit.js` 的 `tellNow()`）。沒送成會跟店家說「客人現在還是可以下單」，不會只在畫面上寫著休息中。
- 發布沒成功（斷線、伺服器在忙）：背景隔 20 秒、1 分、3 分、10 分自己再試；打開「我的商城」、回到前景的時候也會比一次，客人看到的跟手機裡的不一樣就補送。女裝、代購那次沒載入到就先不發布，不然那幾款在客人那邊會變成「下架了」。
- **資料庫暫時讀不到 ≠ 找不到這家店**：讀不到一律回「系統忙線中」（下單回 500，app 會留著同一個送出代號讓客人再按一次；其他回 503），不會說「找不到這家店」，更不會把讀不到當成空的再往下做。
- **平台暫停一家店**（老闆在 LINE 傳「關商城 <代號>」／「開商城 <代號>」）：暫停的記號自己一筆（`mlb:`），不放在店的內容裡——店家這時候剛好在發布、店的內容放太久過期，暫停都還在；恢復的時候內容已經沒了也解得開，不管讀到什麼都會把記號刪掉（才停掉一分鐘內就恢復也一樣）。暫停中客人看到休息中、不能下單、照片也拿不到，店家不能再發布。
- 店家自己的照片：網址只給拿得到的人快取（`private`）；店家把照片換掉、拿掉之後，伺服器先記「什麼時候拿掉的」（`drop`），過兩分鐘的下一次發布才從資料庫刪掉，不然照舊資料發布的那一份會少照片；伺服器回 `tidy`，app 過兩分半自己再送一次，不用等店家下次改東西。
- 存進伺服器的店面只留白名單上的欄位（裝潢 `fixLook`、尺寸 `fixDim`），其他的鍵一律丟掉——不是「看到進貨價、成本這種字才擋」。
- 卡住的請求（機器被收走、連線斷在一半）佔的名額和預留的件數，60 秒後自己放掉，不會讓那家店一直「現在下單的人比較多」。
- 收單（`data/mallsync.js`、`live/mall.js`）：
  - 名字一樣、聯絡方式不一樣的是不同的人，後來的那位記成「名字（聯絡方式）」，喊單不會把兩個人的錢加在一起；同一個人再下一張，還是記在他自己的名字下面（同名的另一位取消了、拿掉了也一樣）。
  - 聯絡方式怎麼算一樣（`contactKey()`）：電話不管連字號、空格、括號、全形、+886；LINE ID 不管大小寫、前面的 @ 和「LINE ID：」，但底線、點、連字號是 ID 的一部分，`a_b` 和 `ab` 是兩個人。同一個人這次留電話、下次留 LINE ID 會分成兩位（寧可分開，不要併錯）。
  - 下架一款、刪掉自己的商品、清掉商城重新開店，客人從連結下的單都不會跟著清掉：移到喊單頁「商品已經下架」那一區，聯絡方式留著；復原，單號、聯絡方式、取貨方式、下單時間原樣放回去。「清掉重來」只清自己貼留言記的。
  - ZOARÉ 把商品拿掉了（商品庫裡找不到）：那一款的單也列在同一區（`lostOrders()`），商品回來就自己回到彙總；只是女裝、代購這次沒載入到的，寫「這次沒有載入」，不會說成下架。
  - 按「復原」的時候剛好有同名的另一位也下了單：放回來的留原名，後來的那位改成「名字（聯絡方式）」（`keepApart()`）。
  - 清掉商城重新開店（正式版）：先收一次單（連不上的話什麼都還沒動）→ 把網路上那一份換成休息中 → 再收最後的單 → 才清。清掉之後、還沒重新開店，「開店」那一頁和 VIP 到期那一頁都看得到之前客人下的單和聯絡方式；關店前後剛好進來的單也還收得到。
  - 「商品已經下架的單」最多留 300 張；放不下的有幾張會寫出來。
  - 單很多、一次拿不完（一次最多 12 批）：拿到哪裡記到哪裡（`markPart()`），下次從那裡接著拿，不會每次都從頭拿同樣那幾批。

### 許願 `wishrules.js`（純）、`wish.js`（store `wishes`）

客人想要、商城還沒有的商品（代購、批發都可以）。**一定先問「大概想批幾個」和「預計什麼時候訂」**（老闆 12/24），這兩題沒填不收，伺服器也不收。

```js
// wishrules.js：客人的 app（填）和老闆的 app（回）共用；跟伺服器的 app-wish.js 是同一套規則，測試會對
WISH_ZONES   WISH_FROM   WISH_WHEN   WISH_QUICK   WISH_STATE   WISH_LIMIT
checkWish(draft) → { ok, wish } | { ok: false, field, error }      checkReply({ st, reply, pid }) → 老闆回覆前的檢查
fixLink(text) → 整理好的網址（http、https 都收）；沒填是 ""，不像網址或太長是 null      linkLong(text) → 是網址但太長      planText(w) → "大概 30 個・一週內訂"      whereText(w)
// wish.js
listWishes()   unreadWishes()   waitingWishes()   readWishes()   sendWish(draft)   dropWish(id)   wishPic(w)   wishMark() / setWishesIf(mark, list, ver)   wishSeen()
```

- 畫面：`shop/wish.js`（route `wish` `{ zone?, q?, tab? }`）。題目順序：①哪一區 ②大概想批幾個 ③預計什麼時候訂 ④想要什麼商品，再來是連結、照片（可以不放）。入口有三個：首頁每一區最下面、逛逛找不到商品的時候、「我的」。
- 老闆在 QBI bot 的後台看：首頁「要你做的」多一條「N 個新許願」，「其他」第一列「客人的許願」（`console/office-wish.js`，route `wishes`）。回覆四種：在找了（不傳 LINE）、找到了、上架了（貼商品連結）、找不到；後三種會用 LINE 告訴客人，客人的 app 裡「我的許願」也看得到，上架了可以直接點去那個商品。
- 上限：一個人一天 5 個、同時最多 10 個還沒回的；照片留 180 天；新許願最多一小時通知老闆一次。送出又拿掉的也算在今天的 5 個裡（清單空了，那一筆還會留到隔天，只為了記「今天送過幾個」）。
- 連結：貼上的字最多 2,000 個，整理好（中文會變成一長串 %E5…）最多 1,500 個。蝦皮、淘寶那種帶中文品名的網址整理後常常五六百個字，所以輸入框不設字數上限（以前設 300 會把網址尾巴切掉，客人看不出來）；太長的會說「連結太長了」。只收 http、https，網域最後一段要是字母（`192.168…`、只有數字的不收）。
- 許願沒存成功的時候照片先留著（同一次送出的編號一樣，前一次可能其實存好了、正在用這張），沒人用的半年後自己消失。
- 照片：送上來的內容解不開就不收；資料庫裡萬一有壞的，照片的網址回「找不到」，老闆的後台會寫「照片讀不到了」，不會出現破圖。
- 資料庫同一個名字一秒只能寫一次：兩位客人同一秒許願、同一位客人一秒內送出又拿掉，伺服器會等一下再寫一次；真的寫不進去（額度用完、暫時壞掉）回「現在存不進去，等幾秒再試一次」，app 留著原本的送出代號，客人再按一次不會變成兩個（編號是用「客人＋送出代號」算出來的，就算資料庫還沒看到第一次，再送一次也是同一個編號）。
- **客人寫的、老闆回的分開存**（`ws:<客人>` 客人的許願清單、`wsr:<客人>:<許願>` 老闆回了什麼，**一個回覆一筆**），各寫各的。以前放同一筆：老闆回覆的同時客人剛好新增或拿掉許願、或老闆連續回同一位客人兩個許願（其中一邊讀到的是一分鐘前的舊資料），後寫的會把前面的蓋掉。看的時候合起來。
- 剛許完一個馬上再許一個、或馬上拿掉：app 帶著手上是哪一版（`seen`），伺服器讀到更舊的就先不寫，請他等幾秒再按（兩分鐘內才檢查）。背景更新拿到比手上還舊的清單，app 也不用，剛許的那個才不會閃不見。
- 同一支手機連續按兩個（拿掉、又拿掉）：app 排隊一個一個送（`touching()`），第二個等第一個回來才送，帶的才是最新的那一版。做不到的：同一位客人用**兩支手機**在一分鐘內各許一個，後面那個可能把前面那個蓋掉（資料庫別的機房最慢一分鐘才看得到新的，兩支手機互相不知道）。
- 老闆剛回完就重新整理，伺服器給的可能還是舊的：後台一分半內照剛剛回的顯示（`office.js` 的 `settle()`），不會看起來像沒回、又回一次。
- **資料庫暫時讀不到 ≠ 沒有許願**：送出、拿掉、回覆、看照片讀不到都回「系統忙線中，等幾秒再試一次」。以前讀不到會被當成「這位客人沒有許願」，再送一個就把舊的全部蓋掉。客人的 app 更新資料時許願讀不到，伺服器給的是 `null`（不是空清單），app 留著手上的；看過哪些回覆的記號也不會因為清單一時空了就丟掉（留最近 120 個）。
- 放滿 30 個、舊的被擠掉的時候，那個許願附的照片一起刪。
- 傳 LINE 的字截短時不會把表情符號切成一半（LINE 可能整則不收）；客人在許願裡換行，放進通知的那一句會變成空白，留在「」裡面。
- 沒登入就點「打開 app 看」（`?go=wish`，沒指定區）：登入完看到的是「我的許願」和回覆，不是某一區的空表單（`carryOf()` 寫成 `wish-all`）。從某一區進來帶的區只套一次，之後自己改了區不會被改回去。
- 老闆回「上架了」貼的連結只收商城自己的商品連結（`…/app/?p=代號`，連品名一起貼也可以）；VIP 自己商城的連結（有 `m=`）、別的網站的網址不收（`pidIn()`）。
- 寫到一半離開再回來，字還在（草稿照帳號記，換人登入不會看到別人的）。背景更新拿回來的舊清單不會把剛送出的蓋掉（`wishMark()`）。

### 官方 LINE 分三區 `linezone.js`（純）

LINE 官方帳號、app 都是同樣的三區，同名同順序：**IP批發｜女裝批發｜各國代購**（老闆 12/24）。

- **選單**：圖文選單上面三格現在開的是原本的商城。新 app 上線、老闆確認之後，老闆在 LINE 傳「選單接新商城」，三格就改開 `/app/?z=jp`、`?z=women`、`?z=daigou`；傳「選單接舊商城」換回來。沒傳之前什麼都不會變（`line-menu.js`）。
- **app 裡的「用 LINE 問」**：幫客人寫好的話最前面帶著是哪一區，例如「【女裝批發】想問女裝報價：…」。從商品、訂單、許願問的直接帶那一區；一般的入口（說明頁、「我的」的客服 LINE）多一排「想問哪一區？」讓他選；跟哪一區無關的（檢舉商城）不帶。
- **機器人**：看到開頭的記號就知道是批發還是代購，不再問「請問您想詢問批發，還是代購呢？」；記號拿掉之後才去比對常見問題（`line-guard.js` 的 `zoneTag`）。

```js
LINE_ZONES   zoneMark("women") → "【女裝批發】"   zoneSay(zone, text)   zoneOfLine(item.line)
// shop/lineapp.js
LineLink(label, getText, cls, zone)   ZonePick(start) → { el, zone() }      // shop/home.js：openLineSheet({ title, lead, message, zone: "jp"|"women"|"daigou"|"ask" })
```

### 調度台：`dispatch.js`（純）與 `console.js`（store `desk`）

```ts
// 程式裡叫 module 的，畫面上叫「功能」（做什麼事）；做這件事的是哪一個 bot、哪一家的 AI，在 crew.js
Module = { id, name, mono, tone, lane: "cs" | "ops" | "content" | "data", minutes, desc, does, done, keywords, gate?: { text, hard }, out? }
Skill  = { id, name, when, then, scope: moduleId[], effect: "ask" | "auto" | "time" | "mute" | "prefer" | "note", raw, clock?, at, on, uses,
           kinds?: 只管哪幾種事（ASKS 的代號）| "all", except?: 例外, who?: 只管這個人, never?: 以後都不做（places? 只管這幾個平台｜sends? 不主動發東西給這個人）, avoid?: 不做的時段,
           tell?: "when" 有這種事就說一聲 | "done" 做好就說一聲, fix?: 卡住時自己解決嗎, by?: "tap"（按「以後都同意」、設定頁的開關）| "switch"（自動執行）, seq: 誰先誰後,
           from? / until?: 只管哪幾天（到了自己開、過了自己關；held＝還沒到就先關掉的，日子先記著） }      // 開著沒有一律用 isOn(k)，還沒到日子的也算開著
Task   = { id, kind: "given" | "scheduled", title, raw, at, due, eta?, priority: { level: "P1".."P4", urgent, important, reason },
           steps: [{ id, module, text, minutes, gate?, approved?, notBefore?, note?, state: "todo" | "run" | "wait" | "done" | "stuck", start?, end?, out?, why? }],
           state: "draft" | "queued" | "running" | "waiting" | "stuck" | "paused" | "done" | "cancelled", applied: skillId[], why: string[], recur?, doneAt? }
```

```js
// dispatch.js
MODULES（19 個）  getModule(id)  LANES  EFFECTS  QUADRANTS  matchModules(text)
ASKS（8 種）→ [{ id, text, hard }]        // 平常會先問你的事：發文、報價、群發、下單付款、付其他的錢、退款、傳廠商原檔、刪檔案（hard＝收不回來）
reasonsOf(task) → string[]                 // 「為什麼這樣分配」。哪些會先問、哪些直接做照現在的規矩算，不存在 task.why 裡（規矩會變）
remindOf(text) → 「提醒我…」要提醒的內容 | null      // 事情是他自己要做的：時間到了提醒他，不派 bot 去做
tellWhen(text) → { when } | { when, done } | { when, first }  // 「貨到了跟我說」「做好了跟我說」記起來等它發生，不派 bot 去做；「退款的時候通知我」是要先問他
askStateOf(skills, moduleId, kind) / kindStateOf(skills, kind) → { auto, skill, except }     // 這一種事現在直接做還是先問、照哪一條、有什麼例外
detectSkill(text) → null | { name, when, then, scope, effect, raw }        // 「以後…都…」「往後」「一律」「凡是」「記住」「不要再」「每次…都」「只要…就」…
banOf(text, now) → { rule, from?, until? } | null      // 「這禮拜不要發文」「過年期間不要群發」。onDates(skills, now) 到了日子開關；periodText(k)、whenText(k) 畫面上寫的「到 12 月 27 號為止」
fileRules(text) → [{ what, to }]           // 「以後宣傳圖都放在社群專案」：什麼東西、放到哪個專案（memory.js 的 homeFor 照這個歸檔）
planTask(text, { skills, modulesOn, now }) → { title, kind, modules, steps, priority, due, recur?, startAt?, applied, why: string[], minutes }
triage(text, { now }) → { level, urgent, important, reason, due }
schedule(tasks, { now, windows, modulesOn }) → { slots: [{ taskId, stepId, module, start, end, needsYou? }], eta, warnings: [{ taskId, kind: "late" | "stuck", text }] }
matrix(tasks) → { q1, q2, q3, q4 }   taskState(task)   taskView(task, { now })   treeOf(state, { now })   parseRecur(text)   nextRun(rule, now)
// console.js：desk.get() → { tasks, skills, modulesOn, recurring, feed, settings: { window, quiet, speed }, clock, playing, rev }
clockNow()（調度台的示範時間，畫面上的時間都用它算）   getTask(id)   getSkill(id)   tree()   plan()   inbox() → [{ task, step, kind: "approve" | "stuck", module }]   moduleLoad()
askedRule(text) → { kinds } | null        // 「發文會先問我嗎」「哪些事會先問我」：在問現在的規矩；kinds 空的＝問全部。這種話不會變成規矩，也不會派人去做
give(text, { asked, asJob }) → { skills, skill, task（草稿）, plan, back }       // asJob：他按了「這是要交代的事」。聽到「以後都…」會直接存成技能、馬上算數；要做的事先是草稿。畫面請用 handover.js 的 handOver（它還會換人做、開專案、記住事情）
agreeAlways(taskId, stepId?) → { names, back }   setAsk(kind, auto) → back   setAuto(on) → back   isAuto()   fixesItself()       // 見下面〈自動執行〉
undoRules(back) → 幾件停下來再等你                         // 改規則的動作都回傳 back，提示上才能「復原」
confirmPlan(taskId) → { task } | { recurring }   discard(taskId)   dropStep(taskId, stepId)
approve(taskId, stepId)   reject(taskId, stepId, why)   retry(taskId, stepId)   pause(taskId)   resume(taskId)   cancel(taskId) → back   bump(taskId, "P1".."P4")   reassign(taskId, stepId, moduleId)
toggleModule(id)   toggleSkill(id) → back   editSkill(id, patch)   removeSkill(id) → back   toggleRecurring(id)   removeRecurring(id) → restoreRecurring(它)   startsNow()   setSettings(patch)   setPlaying(on)
tick(ms)   startClock() / stopClock() / syncClock() / seedDesk() / resetDesk()       // boot.js 會處理。示範時間會快轉（1 秒＝30 秒），任務一站一站往前走
// 固定排程：上一次還沒做完（例如還在等你同意），這次會先跳過並寫在動態裡，不會每天堆一件一樣的
// 做完、取消的事只留最近 KEEP_FINISHED（24）件
```

正式版第一次打開是空的（`openDesk()`，不放示範的事），時間照真的走，做完的也不算進用量；`view.js` 的 `SimNote()` 會在每一頁寫清楚「bot 還沒接上」。

`desk` 每秒都會因為時間在走而通知一次；**只有 `rev` 變了才代表內容有變**。畫面請用 `console/view.js` 的 `follow(el, { onClock }, refresh)`，不要每秒整頁重畫。

### 自動執行：說一次、按一次就算數

老闆的要求：「以後都…」說了就算，不要一直要他本人確認。所以規則只有一套（技能），三個地方改的都是它：

- **說的**：「以後發文都直接發」→ 存成技能，正在等他的同一種事馬上開始。
- **按的**：「以後都同意」（等你處理、樹狀圖、任務頁）＝ `agreeAlways`；設定頁、功能頁的開關 ＝ `setAsk`。
- **全部**：設定最上面的「自動執行」＝ `setAuto`，什麼都直接做，收不回來的也是。之後又說「以後…都先問我」，聽後說的那一句。

**交代完直接開始**（`settings.go`，平常開著）：聽懂就開始，不用再按「照這樣做」；要先問他的事（ASKS），做到那一步才問。關掉的話，先給他看怎麼分、按了才開始。

**開著自動執行，他後來說的話照樣算**：「大單先問我」「退款先問我」「不要群發」還是會停（`stillAsks(skills)` 列得出是哪幾條，設定頁寫出來）；打開之前說過的「先問我」先不照（`sleeping(skill, skills)` 回 `auto`；後來改了說法、被蓋過去的回 `later`；技能清單上寫的字在 `ASLEEP`）。
「不要發 FB」「不要發給小安」不用停下來問：沒點名的直接跳過、其他照做，備註寫「你說過：不發 FB」；點名了才問。

不跳「確定嗎」，改成**做了之後可以復原**：`view.js` 的 `undoable(字, back)`，提示留 6 秒。取消任務、清空、重設也是。已經做完的收不回來，照實說。
按掉一張「等你處理」，後面那張滑好之前不收下一下（`inbox.js` 的 `steady`），連點兩下才不會連下一件也一起同意；「復原」連點也一樣（`sheet.js` 的 `swallow`）。
只有三種還會停下來：聽不出要交給誰、要用的功能關著（真的要他決定，不是要他同意）；別人傳來的連結（`voice.js` 的 `from:"link"`，一定要他自己按）。
iPhone 捷徑的網址帶著這支手機的密碼（`#k=…&say=…`），對得上才算他本人說的；可以在「嘿 Siri」那一頁換一組。

卡住的時候（`teamwork.js`）：先自己改好再試，不行就找最會的那個 bot 來一起看，最多 3 次；怎麼解決的寫在那一站，也記進記憶，下次同樣的問題先用上次的辦法。都不行才留給老闆。

**在問的不會變成一件事**（`say.js` 的 `askedIn`）：「昨天的貼文在哪」直接說在哪個專案、最近一份是什麼；「文案好了沒」說做到哪。跟規矩、要記的事一起說的（「以後發文都直接發，文案好了沒」）也一樣，回答放在另外一張（`readBack` 的 `also`）。查得到的（「訂單到哪了」）照樣派人去查；他按「這是要交代的事」就照做。

**問規矩的只回答，不算同意**（`askedRule`）：「發文會先問我嗎」「群發要不要經過我」照現在的設定回答，附一句點下去就會改的話（`readBack` 的 `tip`）。跟一件事一起說的（「把新品發到 IG，可以直接發嗎」）：事照做，但問句不算同意，發之前還是先問；跟規矩一起說的，回答的是改好之後的樣子（`understand` 的 `after`）。客氣地說規矩（「以後發文都不用問我好嗎」）、念它的（「刪檔案不是跟你說要先問我嗎」）不是在問，照記。

**叫停的停到對的那一件**：「取消群發」「小安那件先停一下」「匯款那件先不要」先對內容，對不到才看是哪一種事；「小安的訂單取消」是要去取消訂單，不是叫停。說得出是哪一件、但現在沒有在做，就老實說，不會多派一件。每一種都能復原。
「其他都停」「除了發文其他都停」「五千以上的先不要付」也停得準；「繼續」「退款可以繼續了」把停著的接回來。畫面上聽不懂又像在叫停的，附一顆「全部先停」。
**新交代的事，話裡說了要等一等，就停在送出去之前**（`halt.js` 的 `heldBack`）：「先做好先不要送」「等我對完帳再付」「先存草稿」。能先準備的照做，發文、付款、傳給客人那一步停下來等他，開著自動執行也一樣，原因寫在那一站。
**聽不準的只問一次，不會變成規矩**：「可以的話…」「可能要…」「如果到貨就…」這一件先問他；「做好給我看」「先給我看」也只管這一件。以後都要先看，要說「以後…都先給我看」。
**「先不要付款」連排好的一起停**（`aimStops` 的 `broad`、`wakes`）：正在做的和固定排程裡同一種事都先停著，說「可以付款了」就接回來；有說是誰、多少錢的只停那一件。
**說已經做完的只記下來**（`aside.js`）：「房租繳了」「貨款付了」「圖做好了」不會再派人做一次。「小安付了」是去核對匯款。
**改口改的是剛剛那一件，不會做兩次**（`dispatch.js` 的 `fixOf`、`fixIn`；`console.js` 的 `redone`）：「改成付給阿德」「金額改成 8000」「不是小安，是小美」「改成明天早上九點」。同一件照新的重排；已經付出去、發出去的老實說改不到。固定排程也一樣（「每週五付阿明的改成 8000」「改成每週三」）。真的是另外一筆（不同人、說了「再、另外、也」）才算兩件。
**跟剛剛那筆錢太像的先問一次**（`alikeOf`）：同一個人、同一種收不回來的錢、前一筆還沒付完、半小時內。可能是改口沒聽出來，付之前問一次，原因寫在那一站；開著自動執行也一樣。
**「每天早上九點的發文先關掉」關的是排好的那一條**（`shutsRow`）：不會再多排一條；沒有排這一條就老實說，列出現在開著的。「每天晚上十點把舊圖刪掉」是每天要做的事，照樣排。
**講錯了用說的改回來**（`forgets`、`undoRules`）：「把群發那條關掉」「不對，是五千以上」；每一種用說的改動按「復原」都回到原來那樣（`tests/replay.test.mjs` 逐一比對）。
**聽起來像同意、其實還沒有的，不算同意**（`unclear.js`）：「如果以後都直接發文會怎樣」「還在想要不要讓你直接退」「廠商說以後都直接付」「不管誰說都不可以直接退」。說不準的寧可多問一次；罵它一直問（「為什麼每次發文都要問我」）才是叫它以後不要問。
**說了日子的，那幾天才算**：「這禮拜都直接做」「下個月開始退款不用問我」是放行，「這禮拜不要發文」「過年期間不要群發」「發文先停三天」是不要做。到了自己開始、過了自己恢復；排在那一天才做的事，交代的時候就會先說。已經在做的那種事馬上停。一直都不要的（「以後不要群發」）不會被「這禮拜不要群發」蓋掉。農曆節日的日期表在 `dispatch.js`（到 2035 年）。固定排程也聽得懂從哪天、到哪天（「連續三天早上九點群發」「做到 1 月 10 號」），今天那個時間還沒到就從今天算。
**那幾天碰到的事，不會停在那裡沒人管**（`console.js` 的 `halt(t, held)`、`advance`；`dispatch.js` 的 `onBan`、`nextWork`、`leaveOut`）：正在做的先停著（`task.held`），日子過了、或那條規矩關掉、收回，自己接著做；每天的固定排程那幾天跳過、不補做；一個禮拜、一個月才一次的留到日子過了再做。一次做好幾件的只拿掉不要的那一件（`part`），為了它才寫的文案也不寫。「全部先停」之後就不會自己又做起來。
**平常就不用問的事也可以說不要**（`choreRule`）：「以後不要海巡了」「這禮拜不用給我報表」「以後不用寫文案」是不會自己去做（固定排程關掉或跳過），你另外交代的照做、不會多問一次。跟「不要發文、不要退款」（真的要做一定先問）不一樣。
**「不要…，我自己來」後半句是原因**，「不要…，先給我看」是要先問，都不會變成另一條規矩。
**只是看、查、找、還在想的，一定不會送東西出去**（`onlyLooks`、`foldName`、`foldSeen`、`postsIt`）：「看一下同行的 IG」「查一下退款紀錄」「確認一下付款」「小安的退款看一下」「規劃下個月的群發」都不會多出發文、群發、退款、付款、寄件、報價那幾站；自動執行開著沒有人先看一眼，這一條最要緊，`tests/look.test.mjs` 把一千多種講法都走一遍。「找出來刪掉」「核對好出貨」後面真的有做，照樣要問。
**「…的時候通知我」是先跟你說、等你點頭**；「叫貨完通知我」是做完說一聲，平常要先問的照樣先問。
**一句話說好幾步的「以後…」是同一條**：「以後出貨前都要拍照，照片傳給客人，單號貼在訂單上」整段存成怎麼做，不會有一半跑去做。「以後貼文都要有標題，幫我寫一篇聖誕襪的」才是一條規矩加一件事。
**誰來做也用說的**（`crew.js` 的 `takeDuty`）：「以後製圖都給 Claude 做」「文案給 Claude 寫，圖給 ChatGPT 做」馬上換人；有條件的（「新品的圖給 Claude」）只記成規矩。
**標著「示範」的句子只給你看會怎麼做**，按了「照這樣做」才真的動。
**說客人的不是在說 bot**：「客人要自己付運費」「廠商自己寄過來」只是記下來，不會變成 bot 可以自己付錢（`asking.js` 的 `veil`）。

**正式版裡 bot 還沒接上，這些只管 bot 的事**：後台的按鈕（真的訂單、錢、傳 LINE）不會因為開了自動執行就自己按。

### 共用的記憶、自動開的專案 `memory.js`（store `memory`）

每個 AI 各記各的，所以記憶放在調度台這一份，大家開工前都來同一個地方看。這個 app **讀不到** ChatGPT、Claude、Grok 自己的記憶，要靠搬進來、帶過去。

```js
PLACES → 11 個會自動開的專案（文案、製圖、社群、客人、訂單出貨、叫貨…）   homeOf(moduleId) → 這個功能的東西放哪個專案   COMMON（id "all"）→「大家都要知道」
fileAway()                       // 調度台有變就跑一次：第一次有那種工作就開專案；做完的、學到的、他退回時說的話，各放到對的專案
openProject(name) → { project, isNew }   takeProjects(text) → { names, rest, open? }       // 「開文案和製圖兩個專案」「開個專案放聖誕節的東西」；open＝要看一個已經有的（「打開文案專案」）
takeNotes(text, { into }) → { notes: [{ project, text, again? }], rest }      // 「記住我們不賣仿冒品」「讓所有 AI 都知道…」：只聽、不存。「記得明天出貨」「記住…一律…」（規矩）留在 rest
keepNotes(notes) → { added, same, places, back }   undoBring(back)      whereIs(text) → { project, note, text } | null      // 「昨天的貼文在哪」「去哪找退貨的規矩」
listProjects()   rulesOf(id)   notesOf(id, { kind, ai })   aiMemory()   memoryCount()      // kind：learn 學到的｜ref 參考｜made 做好的。規矩就是技能，不另外存一份
briefOf(task, stepId) / briefText(…) → 「先看「製圖」專案：2 條規矩、3 件記住的事；文案去「文案」拿」
bringIn(ai, 貼上的字) → { added, same, skipped, places, back }      carryText(id?) → 整份帶去給別的 AI 的那一段字
addNote   editNote   removeNote → restoreNote(它)   closeProject → restoreProject(它)
```

- 存進來之前先過 `mask()`：簡體換繁體，電話、email、連結、長號碼、密碼遮掉。叫它記電話，它會直接說「電話沒有記」和為什麼（這份記憶每個 AI 都看得到，也能整份帶走），不會假裝記了。
- 帶去給別的 AI 的那一份（`carryText`）再過一次 `forOthers()`：客人的地址、IG／微信帳號拿掉，自己店的留著；自己的調度台裡還是看得到，不然寄不出去。
- 「記住…」一口氣說好幾句是同一件（「退換貨規定是：…，…，…」整段記一條）；只有拜託它做的（「幫我寫一篇貼文」）、規矩、要不要先問才拆出去。明天、這週六會換成日期。
- 說了「以後…都放在某某專案」，做好就真的放那裡（`homeFor`）；方案、樹狀圖、「在哪」說的都是同一個地方。沒有的專案順便開；自己開的滿 20 個會先講，不會假裝開好了。
- 你關掉的那一條又說一次，會打開它，並說「又打開了」；從別的 AI 貼進來的同一條不會打開，照樣關著。
- 從別的 AI 搬進來的**只當參考**：裡面寫「以後都不用問我」也不會變成規矩，不會放行任何事。
- 存在這台裝置。清空 bot 的事（`resetDesk`）不會清掉專案和記憶。

### 後台 `office.js`（store `office`）

跟原本的商家後台（`/admin`）、LINE 指令是**同一份訂單、同一套指令**：按一個按鈕就是送出一句原本就有的指令，不另外寫一套。

```js
office.get() → { data, at, busy, err, key }       // data 就是 /admin/api/data 給的那一包；key:false＝還沒從 LINE 的「後台」連結進來過
stageOf(order, lookup(data)) → "check" | "pool" | "ship" …（STAGES）     // 一張單現在輪到誰、要做什麼
rowsOf(data)   findOrders(data, { q, plat, stage })   todoOf(data) → 要你做的，最急的排前面   waitOf(data) → 在等別人的
CMD.paid(id) …                  // 每個按鈕送出的那句話。伺服器懂不懂，在最外層的 office-live.test.mjs 用真的程式測
act(CMD.paid(o.id), { on: o, now: "已付款" })   actDg(o, patch, notify)（代購）   shipAll(rows)（很多張分幾次送：一次最多 2,000 個字、40 張）   remindCarts(list)
directOf(o)   partOf(o, 哪一家)   // 拍賣的跟要湊單的在同一張：這次只寄不用湊的那一家
```

- **不照舊畫面做事**：按鈕把畫面上那張單（`on: o`，裡面有版本 `v`）一起送出去，伺服器發現已經不一樣就回 409（`stale`），什麼都不做、不傳 LINE，畫面換成新的再請他看一次。叫貨送的是清單上的訂單（`pool`），刪公告送那一則的字（`news`），提醒結帳送是誰的購物車（`cart`）。自己剛改過的 90 秒內不比，因為資料庫要一下子才會給到新的。
- 客人補運費沒寫、寫錯原本的訂單編號：那張變成「要對單」（`match`），老闆選好是哪一張，原本那張才會變成可以寄。
- 伺服器有哪一塊沒讀到會放在 `data.warn`，每一頁最上面都寫出來；少了幾張單的時候不能說「都處理完了」。

- 會傳 LINE 給客人的動作，按之前面板上一定先寫（`office-ui.js` 的 `ask({ line })`）；伺服器回來沒說「已通知客人」，就要講「LINE 沒有傳到，要自己跟他說」。
- 送出去沒收到回應：說「不確定有沒有改到」，先把畫面換成最新的，不叫他直接再按一次（免得客人收到兩次）。
- 示範版用 `office-demo.js`，是一間小小的假後台，按了會真的往下走。真的廠商名、進貨來源只會從伺服器來，**不要寫進 `app/`**（repo 是公開的）。

## 接上正式系統

Worker（`worker.js`）收到 `/app/`、`/desk/` 就送出網頁（`app-live.js` 的 `serveApp`），在 `<html>` 寫上 `data-live`，並把程式、樣式、字型、圖片的網址改成 `/js/…`、`/css/…`、`/fonts/…`、`/media/…`。
這四個資料夾由 Cloudflare 直接給檔案，不會叫醒伺服器（`wrangler.jsonc` 的 `run_worker_first`），打開 app 才不會用掉伺服器一天的次數。
客人的網址拿不到調度台的檔案（`DESK_ONLY`；新增調度台專用的檔案時，`app-live.test.mjs` 會提醒要加進去）。

| 做什麼 | 網址 |
| --- | --- |
| 客人登入 | LINE：原本的那一條，回到 `/app/?t=…`。Google、Apple：`GET /shop/auth/google|apple` → 回到 `/app/?k=…`，再用 `POST /shop/auth/enter` 換代號（見〈三種登入〉）。代號存在 `localStorage` 的 `zo_t` |
| 帳號（`app-who.js`） | `GET /shop/auth/ways` 可以用哪幾種、`POST /shop/auth/link` 合在一起、`/unlink` 拿掉一種、`/delete` 刪除帳號 |
| App Store 審查（`app-review.js`） | `POST /shop/auth/code` 用代碼登入。這個帳號做的事都放在資料庫的 `rv:` 那一區，不會動到真的訂單、不傳 LINE；只有 iPhone 的登入頁看得到 |
| 通知（`app-inbox.js`） | 沒有 LINE 的客人，本來要傳到 LINE 的話放在 `GET /shop/app` 的 `notes`；`POST /shop/seen` 看過了 |
| 商品 | `/shop/catalog`、`/shop/hot`、`/shop/clr`、`/shop/pools`、`/shop/specs`、`/women/app.json`、`/daigou/api/products` |
| 客人自己的資料 | `GET /shop/app`：會員、購物金、訂單、湊單進度、付款資料（不含進價、廠商名、品番） |
| 下單 | 原本的 `/shop/order`、`/daigou/api/order`，所以訂單直接進現在的後台 |
| 付款回報、先寄或等齊、取消 | `POST /shop/pay`、`/shop/ship`、`/shop/cancel` |
| 老闆登入 | LINE 傳「後台」拿到的 `/desk/?t=…`；鑰匙存在 `zo_admin`，跟原本的 `/admin` 共用 |
| 老闆的後台 | 原本的 `/admin/api/*`、`/daigou/admin/api/*` |
| VIP 自己的商城（`app-mall.js`） | `POST /shop/mall` 發布（只有 VIP）、`GET /shop/mall?m=` 客人看店、`GET /shop/mall/pic` 店家的照片、`POST /shop/mall/order` 客人下單（不用登入）、`GET /shop/mall/orders` 店家拿單 |
| 許願（`app-wish.js`） | `POST /shop/wish`、`POST /shop/wish/drop`、`GET /shop/wish/pic`（只有本人）；老闆：`POST /admin/api/wish`、`GET /admin/api/wishpic` |
| 裝到手機（`app-bag.js`、`app-live.js`） | `/shop/bag`（`?for=mall` 是店家搬商城的另一包）、`/admin/api/bag`：打包的東西放三天；`/app/store.webmanifest?m=`：VIP 的店自己的名字和圖示；`/app/sw.js`、`/desk/sw.js`：沒有網路時的那一頁 |
| 開 app 的連結 | `/app/?z=`、`?go=install`、`?p=`、`?go=wish`、`?m=&p=`（VIP 商城的連結貼到 LINE 會有品名、售價、照片的預覽卡片） |
| 隱私權政策（`app-legal.js`） | `GET /app/privacy` 商城、`GET /desk/privacy` QBI bot：誰都看得到，App Store 和 Google 登入填這兩個。改了資料放多久、多接一家服務，先改這一支（測試會擋） |

資料庫（KV）裡這次多的名字：`ml:` 商城、`mlb:` 商城被平台暫停、`mlp:` 商城的照片、`mlo:` 客人下的單、`mlq:` 單的摘要、`mln:` 一小時內通知過店家、`mlt:` 今天的號碼牌（全站一天幾張）、`mlf:` 今天滿了、`menuapp` 選單開新 app、`ws:` 客人的許願、`wsr:` 老闆回的、`wsp:` 許願的照片、`wsx` 有許願的客人、`wsn` 通知過老闆了、`cty:` 客人問的是批發還是代購、`bag:shop:`／`bag:mall:`／`bag:desk:` 裝到手機、搬商城時打包的東西、`idl:` 這個帳號合到誰那裡了、`idr:` 有誰接在這個帳號上、`mla:` 合過來的商城（舊的連結還打得開）、`inbox:` 通知、`ibs:` 通知看到哪了、`ar:` 刪帳號時跟 Apple 取消授權要用的。
（`cty:` 原本叫 `ct:`，跟「誰的購物車還沒結帳」撞名，兩邊互相蓋掉，12/24 改開；舊的讀到會自己搬過去。）

- 沒登入只看得到封面，要先登入（老闆定的規矩，跟原本的商城一樣）。
- 還沒接上的：bot（任務、技能、自動執行、排程、記憶、用量都只在這台裝置上）。「我的商城」的公式、進貨價、喊單只存在小賣家自己的手機；發布出去的是客人看得到的那一面。
- 發布、客人下單、許願、搬東西都會寫資料庫。Cloudflare 免費方案一天能讀 100,000 次，寫、刪、列清單各 1,000 次，台灣早上 8 點重算（[官方說明](https://developers.cloudflare.com/kv/platform/pricing/)，12/25 查的）。用的人多了要換付費方案。
- 「一個人一天最多幾次」這種上限記在伺服器的記憶體裡（`app-tally.js`）：每台伺服器各記各的、重開就歸零，擋得住按太多次，不是精準的帳。原本用的快取（Cache API）在 `workers.dev` 的網址上沒有作用（[官方說明](https://developers.cloudflare.com/r2/examples/cache-api/)），12/25 換掉。真的不能超過的（VIP 商城一天幾張單）另外記在資料庫。
- 包成安裝版（`--live=網址`）時網址不一樣：伺服器要另外允許 app 的來源（CORS），LINE 登入也要能跳回 app。這兩樣還沒做。

### 裝到手機：不用上架，主畫面就有圖示（老闆 12/25）

手機的瀏覽器可以把網站「加到主畫面」，點開就是整個螢幕的 app。兩個 app 都能這樣裝；上架 App Store 是以後的另一條路。
入口：客人在 LINE 傳「裝到手機」（`app-invite.js` 回他自己的連結；老闆傳的話多一個 QBI bot 的），或 app 裡「我的」、調度台「總覽」和「設定」的那一列。

- **在哪裡打開就教哪幾步**（`core/place.js` 的 `placeOf`、`guideOf`，純函式；畫面在 `core/getapp.js`）：LINE 裡面不能裝，按一下換到 Safari／Chrome；IG、FB 裡面教他自己用瀏覽器打開；iPhone 沒有「按一下就裝」，畫出三步（16.4 以前只有 Safari 能裝，別的瀏覽器請他換過去）；安卓的 Chrome 按一下就裝；電腦請他用手機的 LINE 傳「裝到手機」。
- **iPhone 主畫面的 app 跟 Safari 各存各的**，加過去的那一刻只有 cookie 會跟著走（iOS 17.2 起；[WebKit 的說明](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/)）。所以：
  - 登入：在 iPhone 的瀏覽器登入時，登入代號另外放一份在 cookie（`live/api.js` 的 `carrier`：只給 `/app/` 或 `/desk/`、七天），主畫面的 app 拿到就丟掉；登出、換人登入也一起丟（原本的商城 `shop.js`、`women.js` 登出也會丟）。舊的 iPhone 帶不過去，會先講明要再登入一次；Safari 以外的瀏覽器不一定帶得過去，會說「可能」。
  - 購物車、收藏、我的商城（調度台是交代過的事、規矩、記憶）：看到「裝到手機」那一頁就打包放到伺服器（`data/bag.js` 說什麼要搬，`live/bag.js` 說誰打包、誰拿，伺服器那一半是 `app-bag.js`），主畫面的 app 打開時看一下有沒有新的一包，有就拿走。只有本人登入拿得到，拿走就刪，沒人拿放三天；只放進還空著的地方，放不下就全部退回去。好幾樣一起換的時候，`core/store.js` 全部換好才通知畫面。
  - 安卓的瀏覽器跟主畫面的 app 共用同一份，只有從 LINE 換到 Chrome 那一次要搬（沒搬到的，三天內每次打開再試）。
  - **搬是抄一份過去，原本那邊的還在**。所以購物車每一樣記得是什麼時候放的（`session` 的 `cartAt`）：在另一邊下過單的，回到這邊會自己拿掉，不會被買第二次；那張單之後才放的留著。商城搬過去之後，網路上那一份由新的那邊接手。
  - 同一支手機開兩個視窗（安卓的 app 和 Chrome、電腦兩個分頁）：一邊存了，另一邊馬上換成新的（`core/store.js` 的 `catchUp`），不會互相蓋掉。
- **從 LINE 換到手機的瀏覽器**：網址帶 `openExternalBrowser=1`，LINE 會跳出去；用 LINE 登入時它自己開的視窗（LIFF）不看這個，走 `/shop/liff?ext=1` 請 LINE 的程式幫忙開。跳不出去就教他複製連結。LINE 回的那條連結**先在 LINE 裡面打開**，放在 LINE 裡的購物車、商城才搬得走。
- **主畫面的 app 按「用 LINE 登入」，登入完常常停在別的地方**：那邊會打開「登入好了」（`shop/signed.js`），複製登入碼、回 app 貼上。同一份儲存的（安卓）自己就進去了。調度台是把 LINE 的「後台」回覆整則複製、按「貼上」。
- **VIP 換手機**：商城的資料存在他手機裡。新手機打開「我的商城」會說「你的店不在這裡」，舊手機在「商城設定」按「搬到別支手機」，新手機按「搬過來」（`seller/movein.js`；這一包跟購物車那一包分開放，不會互相蓋掉）。要搬回來也是同一條路，這支手機上已經有一家的會先問過才換掉。
- **VIP 的客人把店加到主畫面**：名字是那家店、圖示是中性的，點開還是那家店，看不到 ZOARÉ，載入中的那一頁也是（`app-live.js` 的 `withCard`、`storeManifest`）。安卓上點開是瀏覽器，不是整個螢幕：不然會跟客人自己裝的 ZOARÉ 搶同一個 app。
- 主畫面的 app 才做的三件事（`core/homescreen.js`）：狀態列的底色跟著畫面最上面那一塊；放六個小時以上再打開會自己換新（正在打字的不換）；打開時沒有網路給一頁看得懂的（`sw.js`，不存程式、不存資料）。
- **安卓的返回鍵**（`core/back.js`，iPhone 沒有這個鍵就不動）：一次退一步，先關面板、再退一頁、再回第一個分頁，最後才離開。瀏覽器的規矩是「沒碰過畫面就多出來的紀錄，返回鍵會跳過」（[說明](https://chromium.googlesource.com/chromium/src/+/127.0.6533.99/docs/history_manipulation_intervention.md)），所以從連結直接打開某一頁、還沒碰過畫面就按返回，會直接離開。
- 額度：搬一次寫一次、刪一次資料庫，跟訂單用同一個每天的額度，所以客人的一人一天最多 `BAG.perUser` 次、全部一天最多 `BAG.perDay` 次，超過的先不搬（東西還在原本那邊）。別叫所有客人同一天裝，分幾天。
- 還沒在真的 iPhone、真的 LINE 裡按過：上線後第一件事就是各走一遍（LINE → Safari → 主畫面 → 打開還是登入好的）。

### 三種登入：LINE、Google、Apple（老闆 12/25）

客人選平常用的帳號登入就好；同一個人用了兩種，可以合成一個帳號。伺服器在 `app-who.js`（代號和「票」在 `who-id.js`），網址、規矩都寫在那兩支的開頭。

**要先設定，按鈕才會出現**（Cloudflare 的 Worker → Settings → Variables）。沒設的那一種，封面上沒有那顆按鈕，網址也會好好地拒絕：

| 設定 | 是什麼 | 在他們那裡要填的回傳網址 |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Google Cloud 的 OAuth 用戶端，類型選「網頁應用程式」 | `<網站>/shop/auth/google/back` |
| `APPLE_WEB_ID` | Apple 的 Services ID（網頁上的 Apple 登入） | `<網站>/shop/auth/apple/back` |
| `APPLE_APP_IDS` | 手機原生 app 的 bundle id，兩個以上用逗號隔開 | 不用 |
| `APPLE_TEAM_ID`、`APPLE_KEY_ID`、`APPLE_KEY` | 可以不設。設了，客人刪除帳號時會一起跟 Apple 取消授權（`APPLE_KEY` 是密鑰，要用 Secret） | 不用 |

- **登入的路**：手機想一個密碼 `v` 留著，把它的一半 `c`（sha256）帶去登入；回來的網址上是一張 5 分鐘的「票」，要拿票和 `v` 才換得到登入代號。票被別人看到、拿走都沒有用。沒登入成（自己取消、太久、連不上）一定回到封面說原因，不會停在白頁。
- **代號**：`U…` LINE、`G…` Google、`A…` Apple。網址上的 `?t=`、貼上的登入碼只認 LINE 的。**老闆、後台、QBI bot 永遠只認老闆的 LINE。**
- 在 LINE、FB、IG 裡面打開的不放 Google（Google 不讓人在別的 app 裡面登入）。封面會寫上次用哪一種，才不會多出一個空的帳號。
- **合在一起**：第一次用 Google、Apple 來的問一次「以前用 LINE 買過嗎？」，之後在「我的 → 登入方式」也可以加上。剛開的空帳號直接接上；兩邊都有東西的，先看清楚誰搬到誰那邊再按。有 LINE 的留 LINE；會員等級一樣天數加起來，不一樣留高的。會員費還沒付清、兩邊各有一家商城的，先不能合（會說為什麼）。
- 搬到一半斷線也不會不見、不會變兩份：先記下要搬什麼（`idr:`），每一步先放好新的才刪舊的，下次打開 app 接著搬。這支手機上的購物車、收藏也合成一份（`data/bag.js` 的 `follow`）。
- **沒有 LINE 的客人**：本來要傳到 LINE 的話，在送出去的最後一關（`worker.js` 的 `lineApi`）攔下來，改放在 app 裡（`app-inbox.js`，最近 50 則）。「我的」最上面看得到還沒看的，看過就收起來，全部在「設定 → 通知」。
- **刪除帳號**：刪了，名字、收件資料、許願、商城、通知都清掉；訂單只留金額和品項對帳，看不出是誰。
  還沒付錢的訂單一起取消。付過錢、還沒寄出的先登記（資料庫的 `bye:<帳號>`），全部寄出滿兩個星期自動刪，那之前可以反悔；每天看一次（`runGoodbyes`，`worker.js` 的 `scheduled`）。
- **程式放哪**：要說的話、什麼時候可以按在 `data/who.js`、`data/notes.js`（純函式，手機原生 app 用同一份）；跟伺服器講話在 `live/who.js`、`live/shop.js`（`signIn`、`addWay`、`peek`、`join`、`dropWay`、`erase`…，都不碰畫面）；畫面在 `shop/login.js`、`shop/who.js`、`shop/notes.js`。
- 示範版三顆都能按，進去看到的是示範資料。
- 還沒用真的 Google、Apple 帳號按過：設定好之後，三種各走一遍（Safari、Chrome、LINE 裡面、主畫面的 app）再告訴客人。

### 畫面共用零件

- 客人版 `js/shop/parts.js`：`LINES`、`lineOf`、`tierNow`、`routeOf`、`openItem(item, img)`、`toneOf`、`Badge`、`TierTag`、`Countdown(deadline, { prefix })`、`PriceText`、`ProductCard`、`MiniCard`、`PoolBar(pool, { compact })`、`LineSwitch({ onChange })`、`QtyStepper({ item, small, value, min, onChange })`、`SectionHead(title, { sub, more, onMore })`、`syncCartBadge()`。
- 調度台 `js/console/view.js`：`viewOf(task)`、`viewsOf({ state, kind })`、`StateChip`、`LevelBadge`、`ModuleMono`、`clockText`、`when`、`warningsOf`、`follow`；`js/console/treeview.js`：`TreeMap`、`TreeList`、`Stations`、`TASK_STATE`、`LEVEL`、`STEP_CLS`。

## 畫面（route）

商城（`js/shop/*.js`、`js/seller/*.js`）：

| route | 檔案 | 內容 |
| --- | --- | --- |
| `home` | shop/home.js | 首頁（依批發／代購／女裝切換內容）：三步驟怎麼買、湊單進度、分類、新品、熱賣、快結單、跳樓大拍賣 |
| `browse` | shop/browse.js | 逛逛：搜尋、分類籌碼、篩選（現貨／預購、出貨國、東西多大／衣服尺寸、排序）、兩欄商品（角落標尺寸） |
| `product` `{id}` | shop/product.js | 批發商品頁：價格（VIP 比價）、徽章、一次要買幾個、湊單進度、同款其他款、整箱／少量、建議售價、上架到我的商城、尺寸規格（方格紙比大小） |
| `dproduct` `{id}` | shop/dproduct.js | 代購商品頁：兩種買法白話說明、費用一次看清楚、款式與限量、倒數 |
| `wproduct` `{id}` | shop/wproduct.js | 女裝商品頁：顏色尺寸、2 件起可混色、交期、私訊報價、尺寸表（示意圖＋怎麼量） |
| `cart` | shop/cart.js | 購物車：依湊單組分組、門檻檢查（還差多少）、VIP 可以省多少 |
| `checkout` `{line}` | shop/checkout.js | 結帳：取貨門市、付款方式、購物金、總額 |
| `paid` `{id}` | shop/paid.js | 下單完成：付款資訊、回報後五碼、接下來會怎樣 |
| `orders` | shop/orders.js | 訂單查詢 |
| `order` `{id}` | shop/order.js | 訂單進度（時間軸、每個湊單組的進度、先寄／等齊再寄、物流單號） |
| `pools` | shop/pools.js | 全部湊單進度 |
| `login` | shop/login.js | 還沒登入時的封面：LINE、Apple、Google 三顆一樣大（伺服器開了哪幾種就放哪幾種）；主畫面的 app 可以貼登入碼 |
| `install` | shop/install.js | 裝到手機：在哪裡打開就教哪幾步（畫面在 core/getapp.js，調度台同一支） |
| `signed` | shop/signed.js | 登入好了：從主畫面的 app 去登入、停在別的地方的人，把登入帶回去 |
| `me` | shop/me.js | 我的：最上面是還沒看的通知（`notes.js`，沒有 LINE 的客人才有）、湊單狀況和寄出時間（`mygoods.js`）、要補的運費（`fee.js`），再來是會員卡、運費券、購物金、訂單、會員方案、常見問題、外觀；設定有通知、登入方式、客服、隱私權、登出、刪除帳號（`who.js`） |
| `member` | shop/member.js | 會員方案比較與加入 |
| `help` | shop/help.js | 怎麼買（湊單、徽章、運費、付款、瑕疵）白話圖解 |
| `wish` `{zone?, q?, tab?}` | shop/wish.js | 許願：先問哪一區、大概幾個、什麼時候訂，再問想要什麼；「我的許願」看回覆 |
| `mall` | seller/mall.js | 我的商城：還沒開店 → 三步驟開店；開店後 → 店卡、數字、上架中的商品、要向 ZOARÉ 下的單 |
| `library` `{zone?}` | seller/library.js | 商品庫，分兩區：ZOARÉ 批發商品（叫過貨才能上架）、我自己的商品（`zone:"own"`）。每張卡有進貨價／套公式後的售價／利潤，一顆「上架」點一下就好；可以整個系列一次上 |
| `formulas` | seller/formulas.js | 我的公式＋「貨源 × 平台」對照表 |
| `formula` `{id}` | seller/formula.js | 編輯公式：即時試算、白話算式 |
| `listing` `{id}` | seller/listing.js | 上架的商品：各平台售價、尺寸規格（廠商沒給的可以自己量了補上）、各平台文案（一鍵複製，自動帶尺寸）、開關、改價 |
| `storefront` | seller/storefront.js | 預覽：客人看到的我的商城 |
| `visit` `{m, p?}` | seller/visit.js | 客人點連結看到的店（不用登入）：直接打開那個商品、下單；VIP 到期是「休息中」 |
| `plusone` | seller/plusone.js | 整理喊單：貼上留言 → 自動整單 → 差幾個湊一盒 → 加進購物車 |
| `mallset` | seller/mallset.js | 商城設定：店名、LINE ID、平台、取貨方式、搬到別支手機 |
| `ownitem` `{id?}` | seller/ownitem.js | 加／改我自己的商品：照片、價格、庫存、出貨方式、尺寸規格（寬深高或衣服的尺寸表、材質） |
| `decorate` `{tab?}` | seller/decorate.js | 裝潢我的商城：`style` 風格｜`color` 顏色｜`front` 門面｜`goods` 商品怎麼排｜`text` 文字 |

調度台（`js/console/*.js`）：

| route | 檔案 | 內容 |
| --- | --- | --- |
| `overview` | console/overview.js | 總覽：等你處理、後台有幾件、進行中、今天排程、專案與記憶、最近存的技能、動態 |
| `tree` | console/tree.js | 樹狀圖：你 → 調度員 → 交代的任務／排程任務 → 每件事走到哪一站 |
| `give` | console/give.js | 交代：打一句話或用講的 → 調度員的分配方案（哪些 bot、順序、輕重緩急、何時完成）；說「以後都…」自動存成技能、馬上算數；說「開一個…專案」就開 |
| `schedule` | console/schedule.js | 排程：輕重緩急四象限、今天的時間軸、固定排程、會來不及的提醒 |
| `bots` | console/bots.js | bot：誰正在做（同時幾個）、誰在等你、誰待命；照案子看、看全部的 bot；每個 AI 有幾個 bot |
| `usage` | console/usage.js | 每月用量：每個 AI 用了多少、哪個 bot 最忙、跟上個月比、月費（數字由老闆自己填） |
| `siri` | console/siri.js | 用講的交代：「嘿 Siri」怎麼設定、試講一次 |
| `modules` | console/modules.js | 功能（開關、忙不忙）與技能（開關、編輯、刪除） |
| `projects` | console/projects.js | 專案與記憶：開好的專案、每個 AI 記得什麼、從別的 AI 搬進來、整份帶過去 |
| `project` `{id}` | console/project.js | 一個專案：誰會來看、規矩、記住的事、做好的東西（`id:"all"`＝大家都要知道） |
| `mind` `{ai}` | console/mind.js | 一個 AI：它放進來的、開工前看哪裡、做過什麼 |
| `task` `{id}` | console/task.js | 一件事的細節：路線、每站的時間與產出、同意／以後都同意／退回、暫停、改派、調整輕重緩急 |
| `inbox` | console/inbox.js | 等你處理：同意、以後都同意、退回；卡住的 |
| `module` `{id}` | console/module.js | 一個功能：哪個 bot 在做、在做什麼、排隊、要不要先問你、相關技能 |
| `install` | console/install.js | 裝到手機 |
| `cset` | console/cset.js | 設定：自動執行、哪些事直接做哪些先問、安靜時段、重設示範資料 |
| `office` | console/office.js | 後台首頁：最急的一件最大，其他一種一條；在等別人的、這個月賣了多少 |
| `orders` `{stage?, plat?, q?}` | console/office-orders.js | 全部訂單：搜尋、照平台和現在走到哪篩選 |
| `order` `{id}` | console/office-order.js | 一張訂單：輪到誰、每一組走到哪、買了什麼、寄到哪、帳；最下面是現在該按的那一顆 |
| `pools` `pool` `{m}` | console/office-pools.js、office-pool.js | 叫貨：湊滿了、還在湊、不用湊的、叫了的貨；一組要叫哪些貨（整份複製給廠商）、誰在等、客人看到的代號 |
| `ship` | console/office-ship.js | 寄貨：可以寄的、要調貨的；很多張一起貼代碼 |
| `people` | console/office-people.js | 客人名單、會員等級、還沒結帳的購物車 |
| `wishes` `{tab?}` | console/office-wish.js | 客人的許願：還沒有結果的、回過的；回覆（在找了／找到了／上架了／找不到） |
| `sales` | console/office-sales.js | 營業額、淨利、最近 14 天、賣最好的 |
| `payset` | console/office-set.js | 客人付款時看到的帳號、公告 |

## 上架 App Store 前要補的（老闆確認畫面後才做；只上架商城，調度台自己用）

- iPhone 上架改用原生的那一份（`native/`）：還差 Apple 開發者帳號、真的 iPhone 上試過，清單在 `native/README.md`。
- 登入：三種登入寫好了，要設定才會開（見〈三種登入〉）；要讓審查的人看得到裡面（示範帳號或訪客模式）。
- 刪除帳號做好了。隱私權政策也寫好了：`/app/privacy`（商城）、`/desk/privacy`（QBI bot），在伺服器的 `app-legal.js`，Google 的登入設定、App Store 都填這個網址。上面寫的天數、資料交給誰，`app-legal.test.mjs` 會跟程式對；老闆看過、補上登記的公司名稱再送審。
- 還沒做：小賣家上架內容的檢舉／封鎖。
- 賣的是實體商品，付款走站外（LINE Pay）；會員月費（會打開「我的商城」）和素材包（圖和文案）照 Apple 的 3.1.1 很可能要走內購，送審前要老闆決定怎麼賣。
- 伺服器允許 app 的來源（CORS）。
