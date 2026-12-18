# 決定表單 (Decision Form)

agent 需要 user 一次做好幾個決定時用的互動表單

user 選完按 `copy`, 頁面產生一段純文字回覆並複製到剪貼簿, 貼回給 agent

## 給 agent: 怎麼用

**交給 user 的是一個單檔 html. 不要複製這個目錄, 也不要改這個目錄裡的檔案**

1. 在自己的工作目錄寫一份資料檔, 格式照 [data.js](data.js)
2. 題目要附圖, 就把圖放在資料檔旁邊, 資料檔裡寫相對路徑, 例 `"src": "img/a.png"`
3. 跑 build, 組成單檔

    ```bash
    node /path/to/decision-form/build.js DATA.js OUT.html
    ```

4. 把 `OUT.html` 給 user 開
5. user 貼回來的文字第一行是 `[decision-form] 主題`, 照內容執行

build 的行為

- css, js, 資料, 圖片全部內嵌進 `OUT.html`, 一個檔就能開, 能傳
- 資料格式錯誤或圖片找不到時, 印出原因並 exit 1, 不產生檔案
- 相依: Node.js 18 以上, 不需安裝套件
- 只寫入 `OUT.html`

## 資料怎麼寫

欄位說明見 [TECHNICAL.md](TECHNICAL.md) 的 "資料欄位"

- 題目只放要 user 下的決定
- 每題的說明只寫下決定需要的資訊: 現況, 代價, 建議的理由
- 不寫操作說明, 例 "選完按 copy", "點圖可以放大"
- 標題寫主題
- 選項不預設選好, 讓 "未選" 看得出來

## user 看到什麼

左欄 (寬)

- 說明與所有題目
- 題型: 單選, 或每一項選 要 / 不要
- 每題可附多張圖, 點圖放大
- 每題有補充欄
- 選項前面有字母 `a` `b` `c`
- 選過的再點一次就取消, 回到未選

右欄 (跟著捲動)

- 建立日期
- 已回答幾題
- 題目清單, 點了跳到該題
- `copy` 按鈕
- 還沒選的項目, 例 `第 1b, 2 個選項未選擇`, 點編號跳過去
- 回覆文字, 只有按 `copy` 才重新產生

其他

- 作答存在瀏覽器 (localStorage), 重新整理不會不見
- 沒有外部請求, 用 `file://` 直接開

## 回覆文字長這樣

```
[decision-form] 部落格改版的決定
1. 新版要加入哪些功能
   - 1a 深色模式 (dark-mode): 要
   - 1b 文章目錄 (toc): 未選
2. 首頁用哪一種版面
   選擇: 2b 清單式 (list)
```

代號是 `題號 + 選項字母`, 之後討論可以直接說 "1b 改成要"

## 給改範本的人

- 這個目錄是原始碼: `index.html` 是骨架, `data.js` 是範例資料, `js/` 是各自獨立的模組
- 直接開 `index.html` 就能看範例, 不用 build
- 模組責任, 行為規則, 錯誤處理見 [TECHNICAL.md](TECHNICAL.md)
- 測試: `node --test test/logic.test.js test/build.test.js`
