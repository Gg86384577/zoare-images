# 裝成 iPhone app 以後的「嘿 Siri」

> **這裡是之前的做法，現在沒有在用。** 那時候打算把網頁包成 iPhone app；後來兩個 app 都改用原生重寫，Siri、小工具都在 [`native/`](../../native/README.md)。留著當參考。

這個資料夾是給 **QBI bot｜自動化平台**（老闆的調度台）的「安裝版」用的，商城不用；現在的網頁版也用不到。

> **還沒編譯過，也還沒在真的 iPhone 上跑過。** 這裡沒有 Xcode（蘋果做 app 的工具）。寫法照 Apple 的說明文件對過，放進專案以後要先編譯，再照最下面的清單試一遍。

## 裝好以後會怎樣

1. 說「嘿 Siri，用 QBI bot 交代事情」。
2. Siri 問「要交代什麼事？」，直接講。
3. Siri 說「記下來了」。手機鎖著、放在口袋都可以。
4. 打開 app，調度台一句一句接著做：「以後都…」直接記住；自動執行開著，事情也直接開始，不然先給你看方案。
   手機鎖著的時候說的，不確定是不是你（誰都可以對著手機說），一定要你按「照這樣做」才開始。

為什麼要分兩次說：Apple 規定，叫 Siri 的那句一定要有 app 的名字，想交代的事也不能直接接在後面。
新的 Siri 有一種一句話講完的做法，但 Apple 目前只開放測試，加了以後上面這種說法反而會失效，所以沒有用。

## 裡面有什麼

| 檔案 | 做什麼 |
|---|---|
| `ios/ZoareSay.swift` | 教 Siri 認得那幾句話，把你說的收起來 |
| `ios/ZoareViewController.swift` | 打開 app 的時候，把收著的話交給調度台 |
| `ios/Info-additions.plist` | 要加進 `Info.plist` 的字：名字、問麥克風時的說明 |

## 怎麼接上去（給幫忙做 app 的人）

用 Capacitor 包的 iOS 專案（對照的是 Capacitor 9.2.1 的程式碼和它的專案範本）：

1. 兩個 `.swift` 加進 Xcode 的 App target，最低版本設 iOS 16.0 以上。
2. `CapacitorView.swift` 裡的 `CAPBridgeViewController()` 改成 `ZoareViewController()`。
   舊的專案位置不一樣：Capacitor 8 在 `SceneDelegate.swift`；更早的在 `Main.storyboard`，把那一頁的 Custom Class 改成 `ZoareViewController`。
3. `Info-additions.plist` 的內容併進 `Info.plist`。
4. 專案的 Development Language 設成繁體中文（`zh-Hant`）。說法是用中文寫的，語言沒設對，Siri 會認不出來。
5. 網頁不用改。接的地方是 `window.__zoare.say(話, 後面還有幾句, 是不是他自己說的)`：他看過、面板關掉了，才會回傳 `true`。
   第三個沒給就當作「不確定」，要他按了才開始。

## 調度台裡的麥克風按鈕

網頁自己的聽寫，在安裝版裡不一定能用。先加上 `Info-additions.plist` 的兩段說明，在真的 iPhone 上按一次麥克風：

- 聽得到：不用再做什麼。
- 聽不到：畫面會自動改成打字和示範。想用 iPhone 自己的聽寫，就在網頁載入前準備好 `window.ZoareNative.speech`，網頁會優先用它：

```js
window.ZoareNative = { speech: {
  // 開始聽。onError 只收四種原因："unavailable"、"denied"、"silent"、"network"
  listen({ lang, onStart, onPartial, onLevel, onError, onEnd }) { return { stop() {}, cancel() {} }; },
  // 下面兩個可以不做，沒有就用網頁自己的聲音
  speak(text, { lang, onStart, onEnd }) {},
  stopSpeaking() {},
} };
```

`onPartial(字)` 每次都給「到目前為止的整句」；`onLevel(0 到 1)` 是聲音大小；`onEnd(字)` 是最後的整句。

## 上架前，在真的手機上試

- [ ] Siri 聽得懂「QBI bot」怎麼唸（英文字母加英文字，中文的 Siri 不一定聽得準）。聽不懂就改 `INAlternativeAppNames`，最多三個，一定要跟 app 的名字有關，Apple 會審。
- [ ] 手機鎖著說一句，解鎖打開 app，那句話在。
- [ ] 連說三句再打開，一句一句出來，一句都沒少。
- [ ] 看到一半把 app 滑掉再打開，還沒看過的話還在。
- [ ] 鎖著說「以後發文都不用問我」，打開 app：沒按「照這樣做」之前，什麼都沒記、沒開始。
- [ ] 解鎖著說同一句，打開 app：直接記住，不用再按。（怎麼知道有沒有鎖：`isProtectedDataAvailable`，要設了密碼、鎖上約 10 秒後才準。）
- [ ] 手機剛重開機、還沒解鎖過就說：Siri 要老實說沒記到，不能說記好了。
