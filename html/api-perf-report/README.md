# API 效能分析報表 (API Perf Report)

把 API 的請求紀錄 (nginx log, ELK / Datadog 匯出, SQL / APM 彙總表) 做成一頁效能分析報表

一頁看到: 請求數, 平均 / P95 回應時間, 慢請求比例, 每小時流量與 P95, 最慢的 API 前五名, 每支 API 的比較表, 慢堆疊 (例 PHP-FPM slowlog)

## 給 agent: 我手上有 X -> 跑這個指令

**交給 user 的是一個單檔 html. 不要複製這個目錄, 也不要改這個目錄裡的檔案**

`B=/path/to/api-perf-report/build.js` (Node.js 18 以上, 不需安裝套件)

| 我手上有 | 指令 |
|---|---|
| nginx access log (combined 後面加 `$request_time`) | `node $B --input access.log --out report.html` |
| 同上, 再加 PHP-FPM slowlog | `node $B --input access.log --source 'Production nginx access log' --traces php-slow.log --traces-source 'Production PHP-FPM slowlog' --app-prefix /srv/app/app/ --out report.html` |
| nginx log, 自訂 log_format | `node $B --input access.log --nginx-format '你的 log_format 字串' --out report.html` |
| nginx JSON log (一行一個 JSON) | `node $B --input access.json.log --out report.html` |
| ELK / Datadog / 應用程式 log 匯出 (JSONL 或 CSV, 一筆一個請求) | `node $B --input export.csv --out report.html` (耗時欄位看不出單位時加 `--duration-unit ms`) |
| 已彙總的每支 API 統計 (SQL / APM 匯出, CSV 或 JSON) | `node $B --input routes.csv --out report.html` |
| 已彙總的慢堆疊表 (函式, 位置, 筆數) | 加 `--traces traces.csv` |
| 一堆 `.gz` 檔 | `node $B --input a.log.gz --input b.log.gz --out report.html` |
| 想先看資料再組頁面 | `--out-data data.js` 輸出標準資料檔; 改完再 `node $B --input data.js --out report.html` |

文字選項: `--title 'Bookshelf API 效能分析'` (產品名寫進標題). 來源說明每份資料各給一個: `--source` 說明 `--input` 的資料, `--traces-source` 說明 `--traces` 的資料. 兩份來源不同時 (例 nginx log + PHP-FPM slowlog) 要分開寫, 不要把兩者寫進同一個 `--source`. 沒給就不顯示

- 格式預設自動判斷 (看內容, 不看副檔名). 判斷不了會列出可選格式, 用 `--format` 指定
- 跑完印出摘要: 讀了幾行, 納入 / 排除 / 解析失敗幾筆, 幾支 API, 時間範圍. 把摘要轉告 user
- 解析失敗超過 20% 視為格式不對: 停下來, 印出前幾行失敗的原文, exit 1, 不產生檔案
- 時區預設已是 `+08:00` (UTC+8): 分日, 分小時與顯示都用它. 來源時間沒寫時區時也當作 +08:00. 要別的時區才加 `--tz`, 例 `--tz UTC`
- 想看所有參數: `node $B --help`; 所有格式: `node $B --list-formats`

### 每種來源長什麼樣

範例檔都在 [examples/](examples/), 內容是虛構的線上書店

**nginx 文字** (`--format nginx`) 內建四種排列: `combined_rt` (combined + `$request_time`), `combined_rt_urt` (再加 `$upstream_response_time`), `main_rt`, `main_rt_urt` (中間多 `"$http_x_forwarded_for"`)

```
10.0.4.21 - - [15/Dec/2026:09:00:01 +0000] "GET /api/books/1024 HTTP/1.1" 200 5120 "-" "Mozilla/5.0" 0.045 0.044
10.0.4.23 - - [15/Dec/2026:09:00:03 +0000] "GET /api/search?q=dune HTTP/1.1" 200 18000 "-" "Bookshelf-iOS/3.2.1" 1.204 1.203
```

```bash
node $B --input examples/nginx-combined.log --include-prefix /api/ --out report.html
```

其他排列: 把 nginx.conf 的 log_format 原樣貼給 `--nginx-format`. 需要時間 (`$time_local` / `$time_iso8601` / `$msec`), 請求 (`$request`, 或 `$request_method` + `$request_uri`), 耗時 (`$request_time`)

```
2026-12-15T09:00:01+08:00 GET /api/books/1024 200 0.045 5120
```

```bash
node $B --input examples/nginx-custom.log --nginx-format '$time_iso8601 $request_method $request_uri $status $request_time $body_bytes_sent' --out report.html
```

想用 `$upstream_response_time` (只算等上游的時間) 當耗時: 加 `--field duration=upstream_response_time`

**逐筆 JSONL** (`--format jsonl`): nginx JSON log, ELK, 應用程式 log. 巢狀欄位會自動找

```
{"time_iso8601":"2026-12-15T09:00:01+00:00","request_method":"GET","request_uri":"/api/books/1024","status":"200","body_bytes_sent":"5120","request_time":"0.045"}
{"@timestamp":"2026-12-15T09:00:01.120Z","http":{"request":{"method":"GET"},"response":{"status_code":200}},"url":{"path":"/api/books/1024"},"event":{"duration":45000000}}
```

```bash
node $B --input examples/nginx.jsonl --out report.html
node $B --input examples/requests-elk.jsonl --out report.html
```

**逐筆 CSV / TSV** (`--format csv`): 第一行是表頭

```
timestamp,service,http.method,http.url_details.path,http.status_code,duration
2026-12-15T09:00:01.120Z,bookshelf-api,GET,/api/books/1024,200,45000000
```

```bash
node $B --input examples/requests-datadog.csv --duration-unit ns --out report.html
node $B --input examples/requests-app.csv --out report.html   # 時間沒寫時區, 照預設 +08:00 解讀
```

**已彙總的每支 API** (`--format routes-csv` / `routes-json`): 必要欄位是路徑與請求數, 其他有多少用多少

```
date,method,path,count,avg_ms,p50_ms,p95_ms,p99_ms,max_ms,slow,status_4xx,status_5xx
2026-12-15,GET,/api/search,4662,397.1,261,1210,2080,5778,369,20,3
```

```
[{"endpoint": "GET /api/search", "hits": 9372, "avg": 0.3927, "p95": 1.195, "max": 5.778}]
```

```bash
node $B --input examples/routes-summary.csv --out report.html
node $B --input examples/routes-apm.json --duration-unit s --out report.html
```

- 有 `date` 欄位就分出每日; 沒有每小時資料, 所以沒有圖表與 sparkline
- 全體的 P50 / P95 / P99 無法由各 API 的值算出, 卡片顯示 —. 同一支 API 跨日合併後也不顯示 percentile
- `slow` 欄位的門檻照來源的定義, 跟 `--slow-ms` 對不上時請一起改

**慢堆疊** (`--traces`, 選填, 出現在第二個分頁)

PHP-FPM slowlog 原始文字 (`fpm-slowlog`): 依頂層函式 + 第一個 app 程式位置分組. `--app-prefix` 給 app 程式碼的路徑前綴 (沒給: 第一個路徑不含 `/vendor/` 的位置)

```
[15-Dec-2026 09:00:03]  [pool www] pid 4121
script_filename = /srv/bookshelf/public/index.php
[0x00007f3a1c2b4e10] PDOStatement->execute() /srv/bookshelf/vendor/laravel/framework/src/Illuminate/Database/Connection.php:416
[0x00007f3a1c2b4d20] search() /srv/bookshelf/app/Services/SearchService.php:88
```

已彙總的表 (`traces-csv` / `traces-json`): 函式, 位置, 筆數, 日期 (選填)

```
date,function,location,count
2026-12-15,PDOStatement->execute(),Services/SearchService.php:88,41
```

```bash
node $B --input examples/nginx-combined.log --traces examples/php-fpm-slow.log --app-prefix /srv/bookshelf/app/ --out report.html
```

### 欄位名自動對應

逐筆來源認得這些欄位名 (依序找第一個有的). 對不上就用 `--field key=欄位名`, 可重複

| key | 認得的欄位名 |
|---|---|
| time | `@timestamp` `timestamp` `time` `time_iso8601` `time_local` `msec` `datetime` `date` `ts` `start_time` |
| method | `method` `request_method` `http.method` `http.request.method` `httpMethod` `verb` |
| path | `path` `request_uri` `uri` `url.path` `url` `http.url_details.path` `http.url` `url.original`; 或 `request` ("GET /a HTTP/1.1") |
| status | `status` `status_code` `http.status_code` `http.response.status_code` `response_code` |
| bytes | `body_bytes_sent` `bytes_sent` `bytes` `response_size` `size` `http.response.body.bytes` |
| duration | 單位已知: `duration_ms` `latency_ms` `response_time_ms` `elapsed_ms` (ms), `request_time` `upstream_response_time` `duration_s` (秒), `event.duration` `duration_ns` (ns), `duration_us` (µs). 單位不明: `duration` `latency` `response_time` `elapsed` `took` -> 要加 `--duration-unit` |

已彙總來源: `path` (`path` `route` `endpoint` `resource`), `count` (`count` `requests` `hits` `calls` `n`), `avg` `p50` `p95` `p99` `max` `total` (欄位名結尾 `_ms` / `_s` 看得出單位, 否則要 `--duration-unit`), `slow`, `status_4xx`, `status_5xx`, `bytes`, `date`. 完整清單在 [lib/fields.js](lib/fields.js)

- 時間: ISO 8601, nginx `15/Dec/2026:09:00:01 +0000`, epoch (秒 / 毫秒 / 微秒 / 奈秒, 依大小判斷). 沒寫時區的時間當作 `--tz` 的時間 (預設已是 +08:00)
- 耗時單位與時區都不猜: 判斷不了就報錯, 請 user 確認後再指定

### 常用選項

| 選項 | 預設 | 說明 |
|---|---|---|
| `--title` | `API 效能分析` | 頂列左邊的標題. 產品名寫在這裡, 例 `Bookshelf API 效能分析` |
| `--source` | 空 (不顯示) | `--input` 資料的來源說明, 例 `Production nginx access log`. 顯示在 API 比較分頁的工具列與頁底 |
| `--traces-source` | 空 (不顯示) | `--traces` 資料的來源說明, 例 `Production PHP-FPM slowlog`. 顯示在慢堆疊分頁的工具列與頁底. 沒給 `--traces` (標準資料檔也沒有 traces) 時報錯 |
| `--tz` | `+08:00` | 分日, 分小時與顯示用的時區, 標籤顯示 `UTC+8`. 只接受固定位移, 例 `UTC`, `-05:00` |
| `--slow-ms` | `1000` | 慢請求門檻 |
| `--include-prefix` | 全部 | 只納入路徑以它開頭的請求, 例 `/api/`. 可重複 |
| `--exclude-methods` | `OPTIONS` | 逗號分隔. 給 `''` 就不排除 |
| `--path-rule 'RE=>REP'` | 無 | 自訂路徑合併規則, 例 `'^/api/users/[^/]+/avatar$=>/api/users/:name/avatar'` |
| `--traces-label` | 依格式 | 第二個分頁的名稱 |
| `--max-invalid-ratio` | `0.2` | 解析失敗比例上限 |

## 怎麼彙總 (逐筆來源)

- 依 HTTP 方法 + 路徑分組. 路徑去掉 query string, 數字 / UUID / 16 碼以上 hex / 20 碼以上英數 token 這類片段換成 `:id`
- 先套 `--include-prefix` 與 `--exclude-methods`, 被排除的不算解析失敗
- percentile 用最近秩法 (nearest-rank): 排序後取第 ceil(p/100 × n) 筆
- 依 `--tz` 分出 "全部日期" 與每一天; 只有一天時只有一個選項
- 幾百萬行也可以: 逐行串流讀, 耗時存在 Float32Array. 實測 50 萬行 1.5 - 2.3 秒 / 峰值 約 120 MB; 300 萬行 (.gz) 11.6 秒 / 213 MB

## 標準資料格式

頁面只認這一種格式 (`window.API_PERF_DATA`, 範例 [data.js](data.js)). 來源轉換器都是產生它. 完整欄位與規則見 [TECHNICAL.md](TECHNICAL.md)

| 欄位 | 必填 | 說明 |
|---|---|---|
| `meta.title` | 必 | 標題 |
| `meta.requests.source` | 選 | API 請求資料 (卡片, 圖, 前五名, API 比較) 的來源說明. 沒有就不顯示 |
| `meta.timezone` | 選 | 時區標籤, 預設 `UTC+8` |
| `meta.slow_ms` | 選 | 慢請求門檻, 預設 1000 |
| `meta.traces.label` `.note` `.source` | 選 | 慢堆疊分頁的名稱, 說明, 來源說明 |
| `meta.notes` | 選 | 字串陣列, 顯示在頁底 "資料範圍與指標定義" |
| `views[]` | 必 | 日期選單的每個選項, 第一個是預設 |
| `views[].id` `label` | 必 / 選 | 例 `all` / `全部日期`, `2026-12-15` |
| `views[].span` | 選 | `[開始, 結束]` 字串 |
| `views[].counts` | 選 | `lines` `included` `excluded` `invalid` |
| `views[].summary` | 必 | 全體指標 (見下) |
| `views[].routes[]` | 必 | 每支 API: `method`, `path` + 指標 |
| `views[].hours[]` | 選 | 每小時: `hour` (`YYYY-MM-DD HH`) + 指標. 沒有就不顯示圖與 sparkline |
| `views[].traces[]` | 選 | 慢堆疊: `fn`, `location` (可 null), `count`. 沒有就不顯示第二個分頁 |

`meta` 只接受上面列的欄位, 其他欄位 (打錯字, 舊版欄位) 會報錯

指標: `count` (必), `total_ms`, `avg_ms`, `p50_ms`, `p95_ms`, `p99_ms`, `max_ms`, `slow`, `status_4xx`, `status_5xx`, `bytes`, `status_codes` (`{"404": 12}`). 沒有就省略或寫 `null`: 卡片顯示 —, 整欄都沒有就隱藏該欄. 不要自己補值

## user 看到什麼

- 頂列一行: 左邊標題; 右邊 時間範圍 (含時區), 最右是日期選單. 窄螢幕藏時間範圍
- 4 張卡片: 請求總數, 平均回應時間 (+P50), P95 (+P99), 慢請求比例; 有每小時資料時附 sparkline
- 每小時請求數 (長條) 與 P95 (折線), 滑過顯示數值
- API 前五名: 總耗時 / P95 / P99 / 慢請求率, P95 以後可設最低請求數. 點一列, 下方表格帶入該 API
- API 比較表: 搜尋, 方法, 條件 (有慢請求, 含 5xx, 含 4xx, 至少 100 筆), 點表頭排序, 每頁 25 / 50 / 100 / 全部, 匯出 CSV (篩選後的全部列)
- 表格工具列右邊: 目前分頁那份資料的來源 (切分頁就換). 太長截斷, 滑過看全文
- 第二個分頁: 慢堆疊 (有資料才出現)
- 頁底: 資料範圍與指標定義 (哪些區塊用哪份資料與各自的來源全文, 納入規則, 筆數, 耗時的意義)
- 沒有外部請求, 用 `file://` 直接開

## 給改範本的人

- 這個目錄是原始碼: `index.html` 骨架, `data.js` 範例資料, `js/` 頁面模組, `lib/` 轉換器 (node), `examples/` 範例來源
- 直接開 `index.html` 就能看範例, 不用 build
- `data.js` 是用 `examples/make-sample-log.js` 產生的虛構 log 跑出來的 (指令見 TECHNICAL.md)
- 加新的來源格式: 在 `lib/sources/` 加一個模組, 在 `lib/sources/index.js` 的清單加一行. 介面寫在那個檔的開頭
- 模組責任, 錯誤處理, 資料欄位細節見 [TECHNICAL.md](TECHNICAL.md)
- 測試: 在這個目錄跑 `node --test test/*.test.js`
