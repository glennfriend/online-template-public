// 測試專用的固定資料 (含三種題型). 範例 data.js 改內容時不影響測試
window.DECISION_FORM_DATA = {
  "title": "部落格改版的決定",
  "created_at": "12/17",
  "intro": "<p>部落格預計下個月改版. 新版的功能與首頁版面還沒定案, 定案後才能開始排版</p>",
  "questions": [
    {
      "id": "features",
      "title": "新版要加入哪些功能",
      "body": "<p>每多做一項, 上線時間大約晚一週. 留言區上線後還需要有人持續管理</p>",
      "type": "multi",
      "options": [
        { "value": "dark-mode", "label": "深色模式", "description": "跟著系統設定自動切換", "recommended": true },
        { "value": "toc", "label": "文章目錄", "description": "長文章右側顯示章節目錄, 點了跳到該段" },
        { "value": "comments", "label": "留言區", "description": "需要有人定期清垃圾留言" },
        { "value": "rss", "label": "RSS 訂閱", "description": "讓讀者用閱讀器追蹤新文章", "recommended": true }
      ],
      "note_placeholder": "補充說明 (選填), 例如哪個功能要先做"
    },
    {
      "id": "layout",
      "title": "首頁用哪一種版面",
      "body": "<p>目前的首頁是清單式. 現有文章約三成有配圖</p>",
      "type": "single",
      "images": [
        { "src": "img/layout-desktop.svg", "caption": "桌機上的三種首頁版面" },
        { "src": "img/layout-mobile.svg", "caption": "手機上的三種首頁版面" }
      ],
      "options": [
        { "value": "grid", "label": "卡片格狀", "description": "每篇文章一張卡片, 圖片比重高" },
        { "value": "list", "label": "清單式", "description": "標題加摘要一行一篇, 最好掃讀", "recommended": true },
        { "value": "magazine", "label": "雜誌式", "description": "最新一篇放大, 其餘排在下方" }
      ]
    },
    {
      "id": "tagline",
      "title": "新部落格的標語",
      "body": "<p>顯示在網站名稱下方, 建議 20 字以內</p>",
      "type": "text",
      "note_placeholder": "輸入標語"
    }
  ]
};
