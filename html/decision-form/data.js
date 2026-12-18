// 決定表單的資料. 換主題只改這個檔 (欄位說明見 TECHNICAL.md)
// 等號右邊是純 JSON; 圖片 src 用相對於 index.html 的路徑 (例 img/a.png)
window.DECISION_FORM_DATA = {
  "title": "部落格改版的決定",
  "created_at": "12/17",
  "intro": "<p>部落格預計 1 月改版, 排版要 3 週. 下面三件事會影響工期與舊讀者, 需要你先決定</p><p>現況: 文章 240 篇, 每月約 8,000 人次, 其中 6 成從搜尋引擎或別站連結進來</p>",
  "questions": [
    {
      "id": "features",
      "title": "新版要加入哪些功能",
      "body": "<p>四項都做要多 9 個工作天, 上線會從 1/20 延到 2/2. 只做有 \"建議\" 的兩項是多 3 天, 上線日 1/25</p><ul><li>深色模式與 RSS: 做完就不用再管</li><li>留言區: 上線後每週約要花 1 小時清垃圾留言. 舊站留言區去年收到 1,200 則, 其中 9 成是垃圾留言</li></ul>",
      "type": "multi",
      "options": [
        {
          "value": "dark-mode",
          "label": "深色模式",
          "description": "多 2 天. 跟著系統設定自動切換",
          "recommended": true
        },
        {
          "value": "toc",
          "label": "文章目錄",
          "description": "多 2 天. 只有超過 2,000 字的文章用得到, 目前有 18 篇"
        },
        {
          "value": "comments",
          "label": "留言區",
          "description": "多 4 天, 之後每週要 1 小時管理"
        },
        {
          "value": "rss",
          "label": "RSS 訂閱",
          "description": "多 1 天. 舊站有 310 位 RSS 訂閱者, 不做他們會收不到新文章",
          "recommended": true
        }
      ],
      "note_placeholder": "補充說明 (選填), 例如哪一項要先做"
    },
    {
      "id": "layout",
      "title": "首頁用哪一種版面",
      "body": "<p>目前的首頁是清單式. 240 篇文章裡有配圖的是 70 篇 (約三成)</p><ul><li>卡片格狀與雜誌式: 沒配圖的文章會顯示灰色空格, 或要另外補 170 張圖</li><li>清單式: 不需要圖, 舊讀者也不用重新適應</li></ul><p>建議清單式: 不用補圖, 工期最短</p>",
      "type": "single",
      "images": [
        {
          "src": "img/layout-desktop.svg",
          "caption": "桌機上的三種首頁版面"
        },
        {
          "src": "img/layout-mobile.svg",
          "caption": "手機上的三種首頁版面"
        }
      ],
      "options": [
        {
          "value": "grid",
          "label": "卡片格狀",
          "description": "每篇一張卡片, 圖片比重高. 要補 170 張圖"
        },
        {
          "value": "list",
          "label": "清單式",
          "description": "標題加摘要一行一篇. 不用補圖",
          "recommended": true
        },
        {
          "value": "magazine",
          "label": "雜誌式",
          "description": "最新一篇放大, 其餘排在下方. 每次發文都要有一張大圖"
        }
      ]
    },
    {
      "id": "old-urls",
      "title": "舊文章的網址怎麼處理",
      "body": "<p>舊站的文章網址是 <code>/?p=123</code>, 新站預設是 <code>/2026/12/文章標題</code>. 240 篇舊文章的網址都會變</p><ul><li>6 成的讀者是從搜尋引擎或別站連結進來, 這些連結都指向舊網址</li><li>舊網址失效的話, 搜尋排名大約要 2 到 3 個月才會回來</li></ul><p>建議換新格式並自動轉址: 多 1 天, 舊連結全部照常可用</p>",
      "type": "single",
      "options": [
        {
          "value": "keep",
          "label": "沿用舊格式",
          "description": "不用多做. 新舊文章網址都是 /?p=123, 看網址看不出文章內容"
        },
        {
          "value": "redirect",
          "label": "換新格式, 舊網址自動轉過去",
          "description": "多 1 天. 舊連結照常可用, 搜尋排名不受影響",
          "recommended": true
        },
        {
          "value": "break",
          "label": "換新格式, 舊網址不處理",
          "description": "不用多做. 舊連結全部失效, 6 成流量會先掉"
        }
      ]
    }
  ]
};
