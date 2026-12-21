// view-notes (可拔): 頁底 "資料範圍與指標定義". 轉換器寫的 meta.notes + 這個 view 的筆數 + 頁面共通的定義
//   AP.viewNotes.start({ root, meta }) -> { render(view) }. 只碰 root 裡的元素
(function () {
  'use strict';
  var AP = window.AP = window.AP || {};

  function start(o) {
    var fmt = AP.fmt, meta = o.meta;
    var root = o.root;
    var q = function (sel) { var e = root.querySelector(sel); if (!e) throw new Error('index.html 的 #' + root.id + ' 裡少了 ' + sel); return e; };
    var body = q('.body');
    o.root.hidden = false;
    return {
      render: function (view) {
        var c = view.counts, parts = [];
        if (c.lines !== null) parts.push('讀取 ' + fmt.num(c.lines) + ' 行');
        if (c.included !== null) parts.push('納入 ' + fmt.num(c.included) + ' 筆');
        if (c.excluded !== null) parts.push('排除 ' + fmt.num(c.excluded) + ' 筆');
        if (c.invalid !== null) parts.push('解析失敗 ' + fmt.num(c.invalid) + ' 筆');
        var items = [];
        // 每個區塊用哪份資料, 各自的來源全文 (沒給來源就只寫用哪份資料)
        var from = function (s) { return s ? ', 來源: ' + s : ''; };
        items.push('摘要卡片, 每小時圖, API 前五名, API 比較分頁: 用 API 請求資料' + from(meta.requests.source));
        if (view.traces) items.push(meta.traces.label + '分頁: 用慢堆疊資料, 跟 API 請求資料分開' + from(meta.traces.source));
        if (parts.length) items.push(view.label + ': ' + parts.join(', '));
        items = items.concat(meta.notes);
        items.push('慢請求指耗時 ' + fmt.slowLabel(meta.slow_ms) + '. 橘色標示 P95 ' + fmt.slowLabel(meta.slow_ms) + ' 或有 5xx');
        items.push('流量佔比與耗時佔比的分母是所選日期全部納入的請求. 搜尋, 篩選只影響下方表格');
        if (view.hours) items.push('圖表時間為 ' + meta.timezone + ', 首尾時段可能不足一小時');
        if (meta.generated_at) items.push('報表產生時間: ' + meta.generated_at);
        body.innerHTML = '<ul>' + items.map(function (t) { return '<li>' + fmt.esc(t) + '</li>'; }).join('') + '</ul>';
      }
    };
  }

  AP.viewNotes = { start: start };
})();
