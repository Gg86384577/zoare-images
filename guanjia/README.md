# ZOARÉ管家狀態檔

手機與電腦上的管家頁，即時狀態來自 [issue #101](https://github.com/Gg86384577/zoare-images/issues/101)。頁面在開啟時、之後每 5 分鐘、以及回到這個分頁時，用公開且不需登入的 GitHub API 讀取：

`https://api.github.com/repos/Gg86384577/zoare-images/issues/101`

請求會加上當下的查詢字串，並用 `cache: "no-store"`，避免瀏覽器或 GitHub 的 60 秒快取。Service worker 不攔截 `api.github.com`，不會把舊的 API 回應存下來再拿出來用。

內文裡要有恰好一個以 `json` 標記的圍欄程式碼區塊。區塊裡是合法 JSON，格式與 `guanjia/status.json` 相同。總管每 5 分鐘改這個 issue 的內文即可。不要為了更新狀態去提交檔案，也不要改 `index.html`。

`guanjia/status.json` 是備援。API 失敗、被限流，或區塊缺漏、超過一個、無法解析時，頁面改讀這個檔。兩份都讀得到時，用 `generatedAt` 比較新的那一份；時間相同，或只有 issue 有可解析的時間，就用 issue。這個檔仍可能受 GitHub Pages 約 10 分鐘快取影響，只在備援時才看得到。頁面上也有「重新讀取」。不要把權杖或密碼寫進 issue 或這個檔。

## 檔案格式

UTF-8、合法 JSON、沒有註解、沒有結尾逗號。`generatedAt` 一定要改成這次寫入的時間，頁面用它判斷資料新不新。超過 2 小時，頁面會顯示過期警告，並且不再把部門說成「現在正在工作」。

```json
{
  "generatedAt": "2026-12-06T09:40:00+08:00",
  "mac": {
    "state": "none",
    "lastAt": null,
    "nextAt": null
  },
  "working": 1,
  "depts": [
    {
      "id": "catalog",
      "name": "型錄維護",
      "state": "working",
      "working": 1,
      "queued": 0,
      "need": 0,
      "stuck": 0,
      "doing": ["更新型錄與匯率"]
    }
  ],
  "queue": [
    { "title": "追蹤客人有沒有回", "dept": "接案與系統銷售" }
  ],
  "queued": 1
}
```

## 欄位

| 欄位 | 必填 | 說明 |
| --- | --- | --- |
| `generatedAt` | 是 | ISO-8601 時間。建議用台北時間並帶 `+08:00`，`Z` 也可以。這就是畫面上的「最後更新」。 |
| `depts` | 是 | 部門陣列。陣列順序就是畫面上的順序。 |
| `depts[].id` | 是 | 穩定的小寫英文代號，全檔唯一，例如 `catalog`。不要用中文。 |
| `depts[].name` | 是 | 畫面上的繁體中文名稱。 |
| `depts[].state` | 是 | 見下方允許值。 |
| `depts[].working` `queued` `need` `stuck` | 是 | 0 以上的整數，給這個部門的件數。 |
| `depts[].doing` | 是 | 字串陣列。現在正在做的事；若是待命，可寫固定行程。沒有就 `[]`。頁面最多顯示 8 行。 |
| `queue` | 否 | `{ "title", "dept" }` 陣列。越前面越先做。省略當沒有排隊。 |
| `queued` | 否 | 排隊總件數。可以大於 `queue.length`，頁面會寫「還有 N 件」。 |
| `working` | 否 | `state` 為 `working` 的部門數。頁面仍以 `depts` 為準，請保持一致。 |
| `mac` | 否 | 舊的 Mac 回報，新的寫入可以省略，或把 `state` 設成 `none`。頁面不再叫人去開 Mac。 |

### 部門 `state`

| 值 | 頁面文字 |
| --- | --- |
| `working` | 在工作 |
| `stuck` | 卡住 |
| `queued` | 排隊中 |
| `need` | 等你 |
| `idle` | 待命 |

`mac.state` 只允許 `online`、`offline`、`none`。

## 現有部門

保留這些 `id`，不要改名、不要刪，除非老闆明確說要收掉：

| id | 名稱 |
| --- | --- |
| `shopee` | 蝦皮零售 |
| `wholesale` | 批發找客人 |
| `vendor` | 廠商與上架 |
| `shop` | 商城與社群 |
| `freelance` | 接案與系統銷售 |
| `women` | 女裝與包包 |
| `files` | 電腦檔案整理 |
| `setup` | 電腦與自動化 |
| `catalog` | 型錄維護（每天 09:40 更新型錄與匯率） |
| `patrol` | 海巡（每 5 分鐘巡視微信、FB、IG、Threads） |
| `stock` | 股票分析（平日 14:30 台股盤後分析） |

## 怎麼新增一個部門

改的是 issue #101 內文的 json 區塊。`status.json` 留一份同樣的內容當備援即可，不必每 5 分鐘提交。

1. 在 `depts` 加一個物件，放在想顯示的位置。
2. `id` 用新的小寫英文，不能和現有的重複。
3. `name` 用繁體中文。
4. `state` 用上表五種之一。剛開始通常是 `idle`。
5. 四個件數先填 `0`。`doing` 沒有內容就填 `[]`。
6. 把 `generatedAt` 改成寫入當下。有部門在工作時，順便更新最上面的 `working`。

## 過期

頁面用手機上的時鐘減去 `generatedAt`。大於 2 小時，或時間無法解析，就顯示紅色警告。只改部門內容、卻沿用舊的 `generatedAt`，頁面仍會當成過期。
