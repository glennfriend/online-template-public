## 檔案結構

```
decision-form/
├── index.html             骨架: 空的容器 + 依序載入 css / data / js. 不含資料, 不含 inline css/js
├── data.js                範例資料: window.DECISION_FORM_DATA = { ...純 JSON... };
├── build.js               把範本 + 一份資料檔組成單一 html (交給 user 的是這個單檔)
├── style.css              全部樣式
├── img/                   範例圖 (layout-desktop.svg, layout-mobile.svg)
├── js/
│   ├── schema.js          檢查與正規化資料
│   ├── state.js           作答狀態
│   ├── reply.js           產生回覆文字
│   ├── storage.js         localStorage 暫存 (可拔)
│   ├── clipboard.js       複製到剪貼簿
│   ├── view-questions.js  左欄
│   ├── view-sidebar.js    右欄
│   ├── lightbox.js        圖片放大 (可拔)
│   └── main.js            組裝與錯誤呈現
└── test/
    ├── logic.test.js      schema / state / reply 的測試
    ├── build.test.js      build.js 的測試
    └── fixture-data.js    測試專用的固定資料
```

- 用 `data.js` 不用 `data.json`: 用 `file://` 開頁面時, Chrome 會擋 `fetch` 讀旁邊的檔案. 同樣原因, js 都是 classic script, 不用 `type="module"`
- 所有 js 共用命名空間 `window.DF`. 每個檔是一個 IIFE, 只在 `DF` 上掛一個小介面
- 沒有框架. 開發時直接開 `index.html`, 不用 build
- 交給 user 時用 `build.js` 組成單檔, 原因: 每次複製十幾個檔案太麻煩, 複製出去的版本會跟範本脫節, 也不能只傳一個檔

## 模組

| 檔案 | 責任 | 對外介面 | 碰 DOM | 可拔 |
|---|---|---|---|---|
| `js/schema.js` | 檢查資料, 補選填欄位預設值, 不改動傳入的物件 | `DF.schema.normalize(raw) -> { data, errors }`, errors 空才可用 data | 否 | 否 (核心) |
| `js/state.js` | 作答狀態是唯一真相; 切換選取, 是否已答, 進度, 未選清單, 題目字母, 選項編號, 選項代號 | `DF.state.questionLetter(i)`, `DF.state.optionNumber(j)`, `DF.state.code(i, j)`, `DF.state.create(data, saved) -> store` | 否 | 否 (核心) |
| `js/view-questions.js` | 畫 intro 與每一題, 點選 / 輸入轉成 state 操作, 圖片載入失敗提示 | `DF.viewQuestions.start({ root, data, state }) -> { refresh(i), jumpTo(q, o) }` | 是 | 否 (核心) |
| `js/reply.js` | 由資料與作答產生回覆文字 | `DF.reply.build(data, answers) -> string` | 否 | 否 (右欄需要) |
| `js/clipboard.js` | 複製文字, `navigator.clipboard` 失敗改 `execCommand('copy')` | `DF.clipboard.copy(text) -> Promise<boolean>` | 是 | 否 (右欄需要) |
| `js/view-sidebar.js` | 右欄: 建立日期, 進度, 題目清單, copy, 未選提示, 回覆框 | `DF.viewSidebar.start({ data, state, jump }) -> { refresh() }` | 是 | 壞了只影響右欄 |
| `js/storage.js` | 作答存到 localStorage, 重新整理後還原 | `DF.storage.open(key) -> { load(), save(value) }`, 不能用就丟錯 | 否 | 是 |
| `js/lightbox.js` | 點圖放大, 點任何地方或 Esc 關閉 | `DF.lightbox.start({ root })` | 是 | 是 |
| `js/main.js` | 依序啟動模組, 接線, 呈現錯誤 | 無 | 是 | 否 |

state 的 store:

- `answers()`: 作答的複本 `[{ sel, mv, note }]`. `sel` 是 single 選中的選項序號或 `null`, `mv` 是 multi 每個選項的 `'yes' | 'no' | ''`, `note` 是補充欄 / text 題的文字
- `toggleSingle(i, j)`, `toggleMulti(i, j, 'yes' | 'no')`: 點已選中的就取消
- `setNote(i, text)`, `isAnswered(i)`, `progress() -> { done, total }`
- `unanswered() -> [{ label, q, o }]`: single 未選列題目字母 (`o` 是 `null`), multi 每個未選選項列代號, text 不列
- `subscribe(fn)`: 每次作答改變呼叫 `fn(i)`
- `create` 時傳入 `saved` (先前暫存的 answers), 逐題檢查形狀, 題目或選項數量對不上的那題就不還原

資料流 (接線都在 `main.js`):

- 點選項 -> view-questions 呼叫 `state.toggle*` -> state 通知訂閱者 -> `view-questions.refresh(i)`, `view-sidebar.refresh()`, `storage.save(answers)`
- 模組之間不互相找對方, 由 main 傳入需要的東西 (例 右欄的 `jump` 是 view-questions 的 `jumpTo`). 例外: reply 與 view-questions 直接用 `DF.state.code` 算選項代號
- `reply.build` 只讀資料與 answers, 不讀 DOM

## 錯誤與外部相依

外部相依只有同目錄的檔案: `data.js`, `style.css`, `js/*.js`, `img/*`. 沒有網路請求 (無字型, CDN)

| 狀況 | 畫面 |
|---|---|
| `js/main.js` 沒載入 | 紅框: `js/main.js 沒有載入, 頁面無法啟動` (script 標籤的 `onerror`) |
| 核心 js (schema, state, view-questions) 沒載入或執行失敗 | 紅框逐條列出哪個檔, 表單不顯示 |
| `data.js` 沒載入, 有語法錯誤, 或沒定義 `window.DECISION_FORM_DATA` | 紅框: `沒有資料: data.js 沒有載入, 或沒有定義 window.DECISION_FORM_DATA` |
| `data.js` 欄位不對 (缺 `title` / `created_at`, `questions` 空, `type` 不合法, id 或 value 重複 ...) | 紅框逐條列出錯誤, 表單不顯示 |
| 非核心模組沒載入或啟動丟錯 | 黃框: `模組 X 啟動失敗: 原因`, 其他照常 (例 右欄壞了, 左欄仍可作答) |
| 模組在作答時丟錯 | 黃框: `模組 X 執行錯誤: 原因` (只報一次), 其他照常 |
| 可拔模組的 script 標籤被拿掉 | lightbox: 沒有提示, 圖片不能放大. storage: 黃框 `作答不會暫存, 重新整理後會不見: index.html 沒有載入 js/storage.js` |
| 可拔模組的 script 標籤在, 但檔案沒載入或執行失敗 | 黃框: `模組 X 啟動失敗: js/X.js 沒有載入或執行失敗` |
| localStorage 不能用 (隱私模式, 瀏覽器關掉儲存) | 黃框: `作答不會暫存, 重新整理後會不見: localStorage 無法使用 (原因)` |
| 暫存的作答壞掉 | 黃框: `暫存的作答不是合法 JSON, 已從空白開始` |
| 圖片載不到 | 該圖下方紅字 `圖片載入失敗: 路徑` |
| 自動複製失敗 | textarea 上方紅字 `自動複製失敗, 請手動複製下方文字 (已全選, 按 Ctrl+C)`, 並全選 textarea |

- 紅框是 `#df-error`, 黃框是 `#df-issues`. 都同時寫進 console
- 判斷 "拿掉" 還是 "壞掉": main 看 index.html 有沒有該檔的 script 標籤
- `intro` 與 `body` 是可信 HTML, 原樣插入 (不做消毒); 其他字串一律走 `textContent`, 標籤照字面顯示

## 資料欄位

`data.js` 的內容:

```jsonc
window.DECISION_FORM_DATA = {
  "title": "部落格改版的決定",   // 必, 主題. 用於 <title>, <h1>, 回覆第一行, localStorage key
  "created_at": "12/17",          // 必, 字串, 右欄第一行顯示 "建立於 12/17"
  "intro": "<p>...</p>",          // 選, 可信 HTML, 顯示在題目上方
  "questions": [
    {
      "id": "features",           // 必, 不可重複
      "title": "新版要加入哪些功能", // 必
      "body": "<p>...</p>",       // 選, 可信 HTML
      "type": "multi",            // 必, single | multi | text
      "options": [                // single / multi 必, 至少 1 個; text 不可有
        {
          "value": "dark-mode",   // 必, 題內不可重複; 回覆文字不使用
          "label": "深色模式",     // 必
          "description": "...",   // 選
          "recommended": true,    // 選, 預設 false, 顯示紫色 "建議" 標籤 (刻意不跟 "要" 的綠色同色)
          "default": "yes"        // 選, 只給 multi, "yes" | "no", 預設不選
        }
      ],
      "images": [                 // 選, 可多張
        { "src": "img/a.png", "caption": "圖說" }  // src 必 (相對於 index.html 的路徑; data URI 與絕對 URL 也可), caption 選
      ],
      "note": true,               // 選, 預設 true, 是否顯示補充欄 (text 題一定有輸入框)
      "note_placeholder": "..."   // 選, 輸入框提示字
    }
  ]
};
```

- 等號右邊寫純 JSON (雙引號, 不可有結尾逗號), 方便 agent 用 JSON 工具產生

## 行為規則

- 回答判定 (右欄 `已回答 x / n 題` 與題號圓點變綠)
    - single: 有選一個
    - multi: 每個選項都選了 要 或 不要
    - text: 輸入框有非空白文字
- 取消: single 的選項與 multi 的 要 / 不要 都是切換按鈕 (`<button aria-pressed>`), 點已選中的那顆就取消; 鍵盤 Space / Enter 同樣
- 題目用大寫英文 (`A`, `B`, `C`), 最多 26 題, 超過 schema 報錯 (題目字母只在 `state.js` 的 `questionLetter` 產生)
- single 與 multi 的每個選項前面顯示數字 (`1`, `2`, `3`), 題內編號, 選項數不設上限. 未選提示跨題, 所以用完整代號 `題目字母+選項編號` (例 `A2`, `B1`)
- 選項上方不放操作說明文字; "建議" 選項沒有特殊外框, 只有紫色標籤
- `copy` 按鈕 (整頁唯一)
    - 依當下作答產生回覆, 放進右欄的 readonly textarea, 並複製到剪貼簿
    - 成功: 按鈕文字變 `copied` 1.5 秒再變回 `copy`, 不另外顯示訊息
    - 只有按 `copy` 才重新產生; 之後改作答, textarea 與未選提示都不變
- 未選提示 (按 `copy` 時計算, 顯示在 textarea 上方)
    - 格式: `第 A2, B 個選項未選擇`
    - single 題未選列題目字母; multi 每個未選的選項列代號; text 題不列
    - 每個編號可點: 左欄平滑捲到該題 (multi 捲到該選項那一列) 並閃一下黃框
    - 全部都選了就不顯示
- 右欄題目清單: 點了左欄平滑捲到該題並閃一下
- 版面: 寬度 >= 900px 兩欄 (右欄 320px, `position: sticky`); 小於 900px 單欄, 右欄排在題目下方
- localStorage: key 是 `decision-form:` + `title`; 每次作答都存

## 回覆文字格式

```
[decision-form] 部落格改版的決定
A. 新版要加入哪些功能
- 1 深色模式: 要
- 3 留言區: 不要
- 4 RSS 訂閱: 要
- 補充: 先做深色模式
  再做 RSS
B. 首頁用哪一種版面
- 2 清單式
D. 新部落格的標語
慢慢寫
好好讀
```

規則

- 第一行固定是 `[decision-form] 主題`
- 題目行是 `大寫字母. 題目標題`, 字母照題目在資料裡的順序 (第 3 題永遠是 `C`), 內容行都不縮排
- 選項行只寫題內編號與 label, 不附 value
- multi: 只列選了 `要` 或 `不要` 的選項, 格式 `- 編號 label: 要|不要`, 未選的不列
- single: 有選就列一行 `- 編號 label`, 沒選不列
- 補充欄 (note)
    - 該題有列出選項行時寫成 `- 補充: 內容`, 多行文字的續行縮排 2 格
    - 該題沒有任何選項行時 (single 沒選, multi 全未選), 直接把補充內容寫成一行, 不加前綴, 續行不縮排
    - 尾端空白會去掉
- text 題: 有填就直接寫回答內容一行, 不加前綴, 續行不縮排
- 完全沒作答的題目 (沒選任何選項, 也沒補充或回答) 整題不列, 連題目行都不出現, 後面題目的字母不變動
- 全部題目都沒作答時, 回覆只剩第一行

## 測試

- 純邏輯 (schema, state, reply) 與 build: `node --test test/logic.test.js test/build.test.js`. 只用 node 內建的 `node:test` 與 `vm`, 不需安裝套件
- 畫面與互動: 用瀏覽器以 `file://` 開 `index.html` 實測. 要改壞範本確認錯誤顯示時, 複製整個目錄到別處再改
