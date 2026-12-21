## 檔案結構

```
api-perf-report/
├── index.html               骨架: 空的容器 + 依序載入 css / data / js. 不含資料, 不含 inline css/js
├── data.js                  範例資料: window.API_PERF_DATA = { ...純 JSON... };
├── style.css                全部樣式
├── build.js                 CLI 入口: 參數 -> convert -> 檢查 -> 寫檔, 印摘要
├── js/                      頁面模組 (classic script, 共用 window.AP)
│   ├── schema.js            檢查與正規化標準資料 (build.js 也用它)
│   ├── format.js            數字與文字格式
│   ├── metrics.js           表格與排行的純邏輯
│   ├── csv.js               匯出 CSV (可拔)
│   ├── view-header.js       頂列
│   ├── view-table.js        下方表格
│   ├── view-cards.js        摘要卡片 (可拔)
│   ├── view-chart.js        每小時圖 (可拔)
│   ├── view-rank.js         前五名 (可拔)
│   ├── view-notes.js        頁底說明 (可拔)
│   └── main.js              組裝與錯誤呈現
├── lib/                     轉換器 (node)
│   ├── args.js              CLI 參數說明與解析 (含預設值, 例 --tz +08:00)
│   ├── convert.js           流程: 依來源種類 (canonical / records / routes) 彙總, 加慢堆疊, 組 meta
│   ├── read-inputs.js       選格式 (自動判斷), 逐行交給來源模組, 統計解析失敗
│   ├── output.js            寫輸出檔: 先寫暫存檔, 全部成功才改名
│   ├── lines.js             逐行串流讀檔, .gz 直接解
│   ├── csv.js               CSV 逐行解析
│   ├── fields.js            欄位別名表, 耗時單位
│   ├── time.js              時間解析, 時區, 日 / 小時切分
│   ├── path-rules.js        路徑正規化
│   ├── aggregate.js         逐筆請求 -> views (percentile)
│   ├── routes.js            已彙總的每支 API -> views
│   ├── traces.js            慢堆疊 -> 每個 view
│   ├── html.js              檢查資料, 組成單檔 html
│   └── sources/             來源格式, 一種一個模組 (介面見 index.js 開頭)
│       ├── index.js         登記表 + 自動判斷
│       ├── canonical.js     標準資料檔 (data.js / .json)
│       ├── nginx.js         nginx 文字 (log_format)
│       ├── jsonl.js         逐筆 JSONL
│       ├── csv.js           逐筆 CSV / TSV
│       ├── routes.js        已彙總的每支 API (routes-csv, routes-json)
│       ├── fpm-slowlog.js   PHP-FPM slowlog
│       ├── traces-table.js  已彙總的慢堆疊 (traces-csv, traces-json)
│       ├── record-fields.js jsonl / csv 共用的欄位轉換
│       └── table-rows.js    routes / traces 共用的表格讀取
├── examples/                每種來源的小型虛構範例 + make-sample-log.js (產生大量虛構 log)
└── test/
    ├── aggregate.test.js    percentile, 路徑正規化, 時間, 分日, 已彙總合併, 慢堆疊
    ├── sources.test.js      每個來源格式 (用 examples/)
    ├── page.test.js         schema, format, metrics, csv, 頂列時間範圍寫法
    └── build.test.js        CLI, 單檔輸出, 寫檔全有或全無
```

- 用 `data.js` 不用 `data.json`: 用 `file://` 開頁面時, Chrome 會擋 `fetch`. 同樣原因 js 都是 classic script, 不用 `type="module"`
- 頁面 js 共用命名空間 `window.AP`, 每個檔是一個 IIFE, 只在 `AP` 上掛一個小介面
- 頁面只認標準資料格式. 來源的差異全在 `lib/`, 頁面不知道資料從哪來

## 資料流

```
來源檔 (.log / .jsonl / .csv / .json / .gz)
  -> lib/read-inputs.js 選格式, 逐行交給 lib/sources/*
                           -> records: lib/aggregate.js
                           -> routes:  lib/routes.js
                           -> traces:  lib/traces.js
  -> 標準資料 { meta, views } -> js/schema.js 檢查 -> --out-data / --out (lib/html.js 內嵌, lib/output.js 寫檔)
```

- 出錯丟 `ConvertError` / `UsageError` / `HtmlError` / `OutputError`, build.js 印 `build: 原因` 並 exit 1 (參數錯誤 exit 2)
- 先在記憶體組好所有輸出才寫檔; 轉換出錯時不產生檔案
- 寫檔 (`lib/output.js`): 每個輸出先寫成同目錄的 `檔名.tmp-PID`, 全部寫成功才逐一改名. 寫暫存檔失敗 -> 刪掉暫存檔, 正式檔都沒動. 改名失敗 (很少見, 例 目標是目錄) -> 錯誤訊息寫出哪些正式檔已換成新內容
- 產出的資料一定再過一次 `js/schema.js`. 沒過代表轉換器有 bug, 照實報錯

## 來源模組

介面寫在 `lib/sources/index.js` 開頭. 重點:

- `detect(sample, opts)` 只看前 20 個非空行的內容. 每個檔各自判斷, 多個 `--input` 必須同一種格式
- 判斷結果不是剛好一種 (0 種或多種) 就報錯, 列出可選格式與檔案第一行
- `createReader(ctx)` 找不到必要欄位時丟 `FieldError`, 訊息說要加哪個參數
- 一行解析不了呼叫 `ctx.invalid(raw, reason)`; 不是資料的行 (表頭, 堆疊中間行) 直接略過
- 逐筆來源的耗時可以是 NaN (例 `$upstream_response_time` 是 `-`): 先看會不會被排除, 沒被排除才算解析失敗
- 加新格式: 寫一個模組, 在 `lib/sources/index.js` 的 `INPUT` 或 `TRACES` 陣列加一行. 再在 `examples/` 放範例, 在 `test/sources.test.js` 加測試. 其他檔不用改 (kind 用既有的 records / routes / traces 之一)

| 格式 | kind | 判斷依據 |
|---|---|---|
| `canonical` | canonical | 開頭是 `window.API_PERF_DATA =`, 或 JSON 有 `meta` 與 `views` |
| `nginx` | records | 8 成以上的行符合內建排列 (或 `--nginx-format`) |
| `jsonl` | records | 每行是 JSON object, 有時間, 耗時, 路徑類欄位 |
| `routes-json` | routes | JSON 陣列或 JSONL, 有路徑與請求數, 沒有時間欄位 |
| `routes-csv` | routes | CSV 表頭有路徑與請求數, 沒有時間欄位 |
| `csv` | records | CSV 表頭有時間, 耗時, 路徑類欄位 |
| `fpm-slowlog` | traces | 有 `[dd-Mon-yyyy hh:mm:ss]  [pool x] pid n` 與 `[0x...] fn() file:line` |
| `traces-json` / `traces-csv` | traces | 有函式與筆數欄位 |

## 彙總規則

逐筆來源 (`lib/aggregate.js`)

- 每筆: method 轉大寫; 被 `--exclude-methods` 或 `--include-prefix` 排除 -> excluded; 耗時不是數字 -> invalid; 其他納入
- 分組 key: `METHOD 正規化路徑`. 路徑規則在 `lib/path-rules.js` (逐段比對, 自訂規則對整條路徑)
- 每個 (日期, API) 與每個小時各一個 bucket: 筆數, 耗時總和, 最大, 慢請求數, 4xx / 5xx, 狀態碼 (>= 400), bytes, 耗時陣列 (Float32Array, 不夠就加倍)
- "全部日期" 的 API 由各日 bucket 合併; summary 由該 view 的全部 API 合併
- percentile: 最近秩法, `sorted[ceil(p/100 × n) - 1]`
- 每小時: 從第一個到最後一個有資料的小時, 中間沒資料的補 `count: 0` (圖上看得出空檔, 折線斷開)
- 來源完全沒有狀態碼 / bytes (每筆都沒有合法值) -> 不輸出 `status_4xx` `status_5xx` `status_codes` / `bytes`
- 毫秒數值四捨五入到小數 2 位 (`fields.round2`, 已彙總來源共用)
- 整數欄位 (狀態碼, bytes, 筆數) 有小數就當成不是整數 (`fields.toInt` 回傳 NaN), 不四捨五入

已彙總來源 (`lib/routes.js`)

- 同一組 (日期, method, path) 多列: count, total, slow, 4xx, 5xx, bytes 相加 (有任一列缺 -> null); max 取最大; avg = total / count
- total 缺但 avg 有: total = avg × count (等式換算, 不是估計)
- percentile 只有一列時照抄, 多列合併時 null. summary 的 percentile 一律 null
- 有的列有日期, 有的沒有 -> 報錯

慢堆疊 (`lib/traces.js`): 依 (fn, location) 加總, 由多到少. "全部日期" 拿全部; 每日只拿同一天. 日期不在請求資料內的筆數只算進全部日期, 摘要會印出來

時間 (`lib/time.js`)

- 報表時區預設已是 `+08:00` (`lib/args.js` 的 `DEFAULT_TZ`), 標籤 `UTC+8`. 其他位移的標籤: `UTC`, `UTC-5`, `UTC+5:30`
- 報表時區只支援固定位移, 不支援 `Asia/Taipei` 這類名稱 (有的有夏令時間)
- 有寫時區的時間照它換算; 沒寫的 (ISO 無位移, slowlog, CSV 的 `2026-12-15 09:00:01`) 當作報表時區的時間
- epoch 數字依大小判斷單位: < 1e11 秒, < 1e14 毫秒, < 1e17 微秒, 其他奈秒

## 頁面模組

| 檔案 | 責任 | 對外介面 | 碰 DOM | 可拔 |
|---|---|---|---|---|
| `js/schema.js` | 檢查資料, 補預設值, 不改動傳入物件 | `AP.schema.normalize(raw) -> { data, errors }` | 否 | 否 |
| `js/format.js` | 數字, 百分比, 跳脫, 門檻文字. 缺值顯示 — | `AP.fmt` | 否 | 否 |
| `js/metrics.js` | 欄位定義, 衍生欄位, 篩選, 排序, 分頁, 前五名 | `AP.metrics` | 否 | 否 |
| `js/view-header.js` | 頂列: 標題, 時間範圍, 日期選單 | `start({ root, data, onChange }) -> { render(view) }`, `spanText(span)` | 是 | 否 |
| `js/view-table.js` | 表格, 分頁籤, 工具列 (含目前分頁資料的來源), 分頁 | `start({ root, meta, csv }) -> { render(view), focus(method, path) }` | 是 | 否 |
| `js/csv.js` | 產生 CSV 與下載 | `AP.csv.build(cols, rows)`, `AP.csv.download(name, text)` | 下載時 | 是 |
| `js/view-cards.js` | 4 張卡片與 sparkline | `start({ root, meta }) -> { render(view) }` | 是 | 是 |
| `js/view-chart.js` | 每小時圖, tooltip, 寬度變了重畫 (ResizeObserver) | `start({ root, meta }) -> { render(view) }` | 是 | 是 |
| `js/view-rank.js` | 前五名 | `start({ root, meta, onPick }) -> { render(view) }` | 是 | 是 |
| `js/view-notes.js` | 頁底說明 (哪些區塊用哪份資料, 各自的來源全文) | `start({ root, meta }) -> { render(view) }` | 是 | 是 |
| `js/main.js` | 啟動, 接線, 錯誤呈現 | 無 | 是 | 否 |

- 每個 view 模組只拿到自己的區塊 (`root`), 只用 `root.querySelector` 找元素. id 只在 `index.html` 與 `main.js` 出現
- 頂列版面: 標題靠左; 右邊 時間範圍 (短寫法, title 看完整秒數) · 日期選單. 640px 以下藏時間範圍與 logo
- 來源文字只有兩個模組顯示: `view-table` 在工具列顯示目前分頁那份資料的來源 (640px 以下隱藏); `view-notes` 在頁底列出全文與哪些區塊用哪份資料. 卡片, 圖, 前五名都來自 API 請求資料, 不重複顯示來源
- 切日期: header 的 `onChange` -> main 依序呼叫每個模組的 `render(view)`. 可拔模組的錯誤各自包住
- 前五名點擊: `view-rank` 呼叫 main 傳入的 `onPick` (就是 `view-table.focus`), 模組之間不互相找對方
- 表格狀態 (分頁籤, 排序, 頁碼, 每頁筆數, 搜尋, 篩選) 都在 `view-table` 裡. 切日期時保留搜尋與篩選, 頁碼回到第一頁

## 錯誤與外部相依

外部相依只有同目錄的檔案. 沒有網路請求 (無字型, CDN)

| 狀況 | 畫面 |
|---|---|
| `js/main.js` 沒載入 | 紅框: `js/main.js 沒有載入, 頁面無法啟動` |
| 核心 js 沒載入或執行失敗 | 紅框逐條列出哪個檔, 報表不顯示 |
| `data.js` 沒載入 / 語法錯 / 沒定義 `window.API_PERF_DATA` | 紅框: `沒有資料: ...` |
| 資料欄位不對 | 紅框逐條列出位置與原因 (最多 50 條) |
| 可拔模組的 script 標籤被拿掉 | 該區塊不顯示, 沒有提示 (csv: 沒有匯出按鈕) |
| 可拔模組標籤在, 但沒載入或啟動丟錯 | 黃框: `模組 X 啟動失敗: 原因`, 該區塊隱藏, 其他照常 |
| 可拔模組畫的時候丟錯 | 黃框: `模組 X 執行錯誤: 原因` (只報一次), 該區塊隱藏 |

資料缺的區塊 (這不是錯誤)

| 缺的資料 | 畫面 |
|---|---|
| `hours` | 不顯示每小時圖, 卡片沒有 sparkline |
| `traces` | 不顯示第二個分頁 |
| 某指標整欄都是 null | 表格不列該欄, 篩選條件與前五名指標也不列 |
| summary 的某指標 | 卡片顯示 — |
| 單筆的某指標 | 該格顯示 —, 排序時排最後 |
| `span` | 頂列不顯示時間範圍 |

## 資料欄位

```jsonc
window.API_PERF_DATA = {
  "meta": {
    "title": "API 效能分析",        // 必. <title> 與頂列. 產品名寫在這裡, 例 "Bookshelf API 效能分析"
    "timezone": "UTC+8",            // 選, 預設 "UTC+8". 只是標籤: span / hours 的時間字串已經是這個時區
    "slow_ms": 1000,                // 選, 預設 1000. 慢請求門檻 (文字與橘色標示)
    "generated_at": "2026-12-21 16:00 UTC+8", // 選
    "notes": ["...", "..."],        // 選. 頁底 "資料範圍與指標定義" 的條列
    "requests": {                   // 選. API 請求資料 (summary, routes, hours) 的說明
      "source": "Production nginx access log" // 選. 來源 (自由文字), API 比較分頁工具列與頁底. 沒有就不顯示
    },
    "traces": {                     // 選. 慢堆疊資料 (views[].traces) 的說明
      "label": "PHP-FPM 慢日誌",     // 選, 預設 "慢堆疊". 第二個分頁的名稱
      "note": "...",                // 選. 第二個分頁上方的說明
      "source": "Production PHP-FPM slowlog" // 選. 來源, 慢堆疊分頁工具列與頁底
    }
  },
  "views": [                        // 必, 至少 1 個. 日期選單的順序, 第一個是預設
    {
      "id": "all",                  // 必, 不可重複. 也用在 CSV 檔名
      "label": "全部日期",           // 選, 預設 = id
      "span": ["2026-12-15 00:00:01", "2026-12-16 23:59:59"], // 選
      "counts": { "lines": 60005, "included": 57862, "excluded": 2136, "invalid": 7 }, // 選, 每個欄位都選填
      "summary": { /* 指標 */ },   // 必
      "routes": [                   // 必 (可空陣列). method + path 不可重複
        { "method": "GET", "path": "/api/books/:id", /* 指標 */ }
      ],
      "hours": [                    // 選. 沒有就不顯示圖
        { "hour": "2026-12-15 09", /* 指標 */ }
      ],
      "traces": [                   // 選. 沒有就不顯示第二個分頁
        { "fn": "PDOStatement->execute()", "location": "Services/SearchService.php:88", "count": 41 }
      ]
    }
  ]
};
```

指標 (summary, routes, hours 共用)

| 欄位 | 型別 | 說明 |
|---|---|---|
| `count` | 整數, 必 | 請求數 |
| `total_ms` | 數字 | 耗時總和 (毫秒). 表格顯示成秒 |
| `avg_ms` `p50_ms` `p95_ms` `p99_ms` `max_ms` | 數字 | 毫秒 |
| `slow` | 整數 | 耗時 >= `meta.slow_ms` 的筆數 |
| `status_4xx` `status_5xx` | 整數 | 4xx / 5xx 筆數 |
| `status_codes` | object | `{"404": 12, "502": 1}`, 表格 4xx / 5xx 欄的滑過提示 |
| `bytes` | 整數 | 回應大小總和. 表格顯示成 MB |

- 等號右邊寫純 JSON (雙引號, 不可有結尾逗號)
- `meta`, `meta.requests`, `meta.traces` 只接受上面列的欄位, 其他欄位報錯 (例 舊版的 `meta.source`, `traces_label`, 或打錯字). 靜默忽略會讓人以為有顯示. views / routes 的多餘欄位不檢查
- 選填指標省略或寫 `null` 都可以. 不要用 0 代表 "沒有資料"
- `routes` 的 `method` 可以是空字串 (來源沒有方法時), 表格不顯示方法標籤
- 衍生欄位 (流量佔比, 耗時佔比, 慢請求率) 由頁面計算, 分母是同一個 view 的 `summary`

## 產生範例 data.js

```bash
node examples/make-sample-log.js --lines 60000 --days 2 --out /tmp/sample.log --slowlog /tmp/sample-slow.log
node build.js --input /tmp/sample.log --traces /tmp/sample-slow.log --app-prefix /srv/bookshelf/app/ \
  --include-prefix /api/ --title 'Bookshelf API 效能分析' \
  --source 'Production nginx access log' --traces-source 'Production PHP-FPM slowlog' --out-data data.js
```

同樣參數產生同樣內容 (除了 `generated_at`)

## 測試

- `node --test test/*.test.js` (在這個目錄). 只用 node 內建的 `node:test`, `vm`, `zlib`
- 頁面互動: 用瀏覽器以 `file://` 開 `index.html` 實測. 要改壞範本確認錯誤顯示時, 複製整個目錄到別處再改
