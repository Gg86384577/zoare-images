# 手機原生 app（iPhone、安卓）

iPhone 兩個 app，畫面全部用 SwiftUI 寫，沒有任何一頁是網頁（安卓只有商城，見下面〈安卓〉）：

| app | 給誰 | Bundle id | 小工具 |
| --- | --- | --- | --- |
| **ZOARÉ** | 客人、開店的 VIP | `tw.zoare.mall` | 我的訂單、快結單 |
| **QBI bot** | 老闆 | `tw.zoare.qbibot` | 用講的交代、等你處理、做到哪了；控制中心一顆麥克風 |

iPhone 要 iOS 17 以上。iOS 18 多了「照片放大」的換頁和控制中心按鈕，iOS 26 是真的液態玻璃；舊的 iOS 一樣能用，樣子普通一點。

## 怎麼分工

**畫面是 Swift，規則跟網頁版共用同一份。** 價格、門檻、湊單、調度、每一句話怎麼寫，都在 `app/js/`。`tools/build.mjs` 把它們打包成一支 `brain.js` 放進 app，
在手機裡跑（JavaScriptCore，看不到、也不連去哪裡）。改一條規則，網頁和 iPhone 一起變。

```
brain/            大腦：網頁版的規則＋「每一頁要顯示什麼」
  env.js          手機上沒有的東西補上（存資料、連網路、時間）
  host.js         跟 Swift 之間的窗口：ZO_VIEW 問這一頁要什麼、ZO_ACT 做一件事
  shim/           取代網頁版裡碰畫面的那四支
  shop/ desk/     商城、QBI bot 的每一頁
  tests/          假的 iPhone（phone.mjs）＋真的伺服器程式（server.mjs），不用 Mac 就能測
ios/
  Common/         兩個 app、四個小工具都用：顏色、字、字型、共用資料夾
  Shared/         兩個 app 都用：外殼、大腦、登入、按鈕、玻璃、共用零件
  Zoare/ QBI/     各自的頁面
  ZoareGlance/ QBIGlance/      小工具長什麼樣子（app 裡「小工具」那一頁的預覽也用這份）
  ZoareWidgets/ QBIWidgets/    小工具本身
  QBITests/       HomeScreen：把小工具真的放到模擬 iPhone 的桌面上、真的按；看嘿 Siri 的句子登記好了沒
                  LiveRun：真的連上伺服器走一趟（登入、三區下單、取消、關掉再開、伺服器壞掉、刪除帳號）
  Config/         Info.plist、權限
  Packs/          打包出來的東西，不進 git
tools/
  build.mjs       打包大腦、商品資料、照片
  shots.sh        在 Mac 上編好、打開模擬器、一頁一頁拍照（要拍哪些：shots.txt、shots-desk.txt）
  live.mjs        給模擬器連的伺服器：跟線上同一份程式、同一份商品檔，資料放記憶體
  kotlin.mjs      把 iPhone 的資料格式、網頁的圖示轉成安卓用的
  walk.sh         安卓的畫面自己點一遍；droid.sh 打包安卓、開模擬器拍照、連店走一趟
  droid-ship.sh   安卓正式版：打包、簽名、檢查、放給客人下載；droid-key.sh 做簽名的鑰匙（只做一次）
  ship.sh         在 Mac 上把商城打包、簽名、送到 App Store Connect
  store.mjs       自動填 App Store Connect：登記、介紹、截圖、分級、審查說明、給自己人試、送審
  fonts.py        重做字型檔
store/
  zoare/          商城在 App Store 上的名字、介紹、關鍵字、審查說明、截圖、「App 隱私」要勾什麼
  run.txt         要雲端的 Mac 做哪幾步（改了才會跑）
```

`Common`、`Shared`、`Zoare`… 都是跟著資料夾走的：加一個 `.swift` 檔不用改專案檔。

## 怎麼跑

```
npm ci && npm test          # 打包＋測規則（不用 Mac）
open ios/Zoare.xcodeproj    # 在 Mac 上：選 ZOARE 或 QBI，按執行（要先 npm run build）
tools/shots.sh              # 在 Mac 上：全部拍一輪；tools/shots.sh 'q-office|桌面' 只拍幾頁
```

推上 GitHub 會自動做同樣的事（`.github/workflows/ios.yml`）：先測規則，再用 GitHub 的 Mac 編譯、拍照，照片印在紀錄裡。
沒說要拍哪些，就只拍 App Store 那幾頁、讓商城真的連線走一趟（全部拍完要一個多小時）。提交說明寫一行「拍照：名字|名字」就只拍那幾頁，「拍照：全部」每一頁都拍；寫了「桌面」會把小工具放到桌面上真的按一次、看嘿 Siri 的句子登記好了沒；寫了「連線」會讓商城真的連上伺服器走一趟；寫了「正式版」會多編一次真的 iPhone 用的版本。

## 安卓

只有商城。不走 Google Play，從 GitHub 下載安裝檔。每一頁照 iPhone 版用 Compose 重寫，規則還是同一支 `brain.js`（用 QuickJS 跑）。安卓 8 以上。

```
android/
  ui/base/        外殼、按鈕、玻璃、面板、共用零件（對應 ios/Common、ios/Shared）
  ui/brain/       叫大腦的那一層（對應 ios/Shared/Brain.swift）
  ui/shop/        每一頁（對應 ios/Zoare）
  ui/made/        自動轉的，不進 git：資料格式從 ios/Zoare/Models、圖示從 app/js/core/icons.js（tools/kotlin.mjs）
  app/            真的安卓 app：打開、存資料、登入、選照片、分享、返回手勢。要裝安卓的工具才編得過
  look/           不用安卓的工具：把每一頁畫成圖片（Look.kt）、自己點一遍（Walk.kt、WalkMall.kt；WalkLive.kt 連上 live.mjs 走）
```

```
npm run build && node tools/kotlin.mjs     # 改了規則、iPhone 的資料格式、圖示之後都要先跑
tools/walk.sh                              # 自己點一遍；tools/walk.sh '許願|裝潢' 只走幾趟，LIVE=1 開著動畫走
tools/walk.sh 連線                          # 只走連上伺服器的那一趟
tools/droid.sh 'cart|me'                   # 打包、開模擬器、拍照（雲端跑的就是這支）
tools/droid.sh 連線                         # 跟正式版一樣縮過的那一版（trial），在模擬器上連店走一趟（droid-trip.mjs）
```

推上 GitHub 會自動點一遍、打包、開兩台模擬器：一台拍照、一台連店走一趟（`.github/workflows/droid.yml`）；提交說明寫一行「安卓拍照：名字|名字」可以多拍幾頁。
改 iPhone 的一頁，安卓那一頁要跟著改；名字對不對、圖示有沒有，`names.test.mjs`、`droid.test.mjs` 會先擋。

### 放新的一版給客人

客人從 `<網站>/app/android` 下載（`app-droid.js`）。檔案在 GitHub 的 Releases，標籤 `android`：`zoare-<版本>.apk` 和 `android.json`（最新是哪一版）。app 每次打開會問一下有沒有新版，有就提醒。

1. 改 `android/run.txt`：版本要比上一次大，步驟寫「試編」。推上去只會打包、檢查、在模擬器上打開看看，不會放出去。
2. 沒問題，步驟改成「放上去」、合併到 `main`（`.github/workflows/droid-release.yml`、`tools/droid-ship.sh`）。

簽名的鑰匙只做一次：`tools/droid-key.sh <資料夾>`，內容放在 GitHub 的 Actions secret `ANDROID_KEY`，指紋記在 `android/cert.txt`。鑰匙不進 git；換了鑰匙，客人就不能更新，只能移除重裝。

## 示範和正式

`ZO_LIVE`（專案的 Build Settings）空的＝**示範**：資料都是編的，存在手機裡。填網站的網址（`https://…`）＝**正式**：接真的商品、訂單、登入、AI。

正式版要動之前，網站要先更新到有這幾個功能的版本（三種登入、`/admin/api/bots`、`/bot/…`）。

`ZO_PLANS`（只有商城有）＝`NO`：iPhone 版**不賣會員方案和開團素材包**，也沒有一句話叫人去買（Apple 3.1.1：會解鎖 app 裡功能、數位內容的，要走它的內購）。已經是會員的照樣用自己的價格、門檻、運費券、購物金、商城，看得到「我的會員」；沒有商城的人看不到「我的商城」那個分頁；在網頁只買方案的那種訂單不列出來。改成 `YES` 就跟網頁一樣賣。
字全部由大腦給（`app/js/data/sells.js`），Swift 不要自己寫「升級」「月費」這種字；`plans.test.mjs` 會用三種身分把每一頁走一遍、掃每一句。

## 幾條規矩

- 花錢、收不回來的事，Siri 和小工具都不能直接做，一定要打開 app 看過再按。
- 小工具拿不到後台的鑰匙，也不連網路：app 離開畫面時存一份「現在看得到什麼」，小工具只讀那一份。鎖定畫面只寫幾件，不寫內容。
- 小工具要打開 app 一律用連結（`qbibot://`、`zoare://`）：小工具上的按鈕只會在背後叫醒 app，畫面不會出來。這種連結別的 app、網頁也叫得出來，所以只能打開頁面；會動手的那一種（「現在就去海巡」）要帶暗號，不對就只打開那一頁（`QBIGlance/Knock.swift`）。
- 鑰匙、登入都放在 iPhone 的鑰匙圈；登出就清掉，小工具也跟著清空。
- 大腦回給 Swift 的欄位跟 Swift 的 struct 要一模一樣，`shape.test.mjs`、`walk.mjs` 會把每一頁都對一次。
- 句子裡的中文標點要用 `Text(字串)`（`Common/Words.swift` 會補上語言），不然句號會跑到正中間。

## 上架前還要做的

1. Apple Developer Program（要本人申請），建好兩個 Bundle id 和它們的 App Group、Sign in with Apple。
2. 登入：Google 的 Web Client ID、LINE Developers 填 iOS 的 Bundle id。
3. App Store Connect 的 API 金鑰（團隊金鑰、角色「管理」）放進 GitHub 的 Secrets，才能從 GitHub 送上去（`.github/workflows/store.yml`）。一共三個，都**不要寫進這個 repo**：
   `ASC`＝把 `{"id":"金鑰 ID","issuer":"Issuer ID","key":".p8 檔的內容"}` 做成 base64；`REVIEW_CODE`＝審查登入的代碼；`REVIEW_WHO`＝`{"first":"名","last":"姓","phone":"+886…","mail":"…"}`。
   然後在 `store/run.txt` 寫要做哪幾步，推上去就會跑：`登記`、`上傳`、`填資料`、`自己人`、`送審`、`狀態`；`試編` 不用帳號，只打包、檢查。
   Apple 規定只能在網頁上做的：建 app 那一筆、「App 隱私」、內容版權、歐盟商家身分、同意條款。缺哪一樣，跑的時候會說去哪一頁按什麼。
4. 給審查的人用的登入做好了：登入頁最下面的「App Review 登入」，打代碼就進去，是一位 VIP，有兩張寄到的示範訂單。他做的每一件事都放在另外一區，動不到真的訂單、不傳 LINE（伺服器的 `app-review.js`；設定是 `wrangler.jsonc` 的 `APP_REVIEW`、`APP_REVIEW_UNTIL`，拿掉就沒有這個入口）。
   代碼填在 App Store Connect 的審查資料，**不要寫進這個 repo**；要換一組：`node tools/review-code.mjs`。過期那天之後送審會進不去，先把日期往後延。
   隱私權政策的網頁（`/app/privacy`、`/desk/privacy`）和客服網頁（`/app/support`，App Store 一定要填）都做好了，寫在伺服器的 `app-legal.js`；老闆看過再填進 App Store Connect。
   App Store Connect 上的「App 隱私」照 `PrivacyInfo.xcprivacy` 填（商城多一項「其他使用者聯絡資訊」：VIP 放在自己商城上的 LINE ID）。上傳時會被機器退件的幾樣（申報用途、權限說明、版本號、圖示），`ship.test.mjs` 每次都先對一次。
5. 在真的 iPhone 上試過：麥克風、嘿 Siri、鎖定畫面和控制中心的小工具、三種登入、收得到更新。
   這幾樣模擬器做不到，到現在都**還沒有在真的 iPhone 上跑過**。
6. 會員月費和開團素材包：第一版先不在 iPhone 上賣（上面的 `ZO_PLANS = NO`）。商品是實體的，照舊轉帳、LINE Pay。以後要在 iPhone 上賣，要改走 Apple 的內購，不能只把開關打開就送審。
