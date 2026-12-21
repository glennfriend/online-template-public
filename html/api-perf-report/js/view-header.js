// view-header (核心): 頂列一行. 左: 標題; 右: 時間範圍, 日期下拉
//   AP.viewHeader.start({ root, data, onChange(viewId) }) -> { render(view) }
//   AP.viewHeader.spanText(span): 時間範圍的短寫法 (純邏輯)
(function () {
  'use strict';
  var AP = window.AP = window.AP || {};

  // ["2026-12-15 00:00:01", "2026-12-16 23:59:59"] -> "2026-12-15 00:00 — 12-16 23:59"
  //   結束跟開始同一天只寫時分, 同一年省略年份. 不是 "YYYY-MM-DD HH:mm" 開頭的字串原樣顯示
  function spanText(span) {
    var re = /^(\d{4})-(\d{2}-\d{2}) (\d{2}:\d{2})/;
    var a = re.exec(span[0]), b = re.exec(span[1]);
    if (!a || !b) return span[0] + ' — ' + span[1];
    var end = a[1] !== b[1] ? b[1] + '-' + b[2] + ' ' + b[3] : a[2] !== b[2] ? b[2] + ' ' + b[3] : b[3];
    return a[1] + '-' + a[2] + ' ' + a[3] + ' — ' + end;
  }

  function start(o) {
    var root = o.root, meta = o.data.meta;
    var q = function (sel) { var e = root.querySelector(sel); if (!e) throw new Error('index.html 的 #' + root.id + ' 裡少了 ' + sel); return e; };
    var span = q('.span'), day = q('.day');
    document.title = meta.title;
    q('.title').textContent = meta.title;
    day.textContent = '';
    o.data.views.forEach(function (v) {
      var opt = document.createElement('option');
      opt.value = v.id;
      opt.textContent = v.label;
      day.appendChild(opt);
    });
    day.hidden = o.data.views.length < 2;
    day.onchange = function () { o.onChange(day.value); };

    return {
      render: function (view) {
        day.value = view.id;
        span.hidden = !view.span;
        span.textContent = view.span ? spanText(view.span) + ' ' + meta.timezone : '';
        span.title = view.span ? view.span.join(' — ') + ' ' + meta.timezone : '';
      }
    };
  }

  AP.viewHeader = { start: start, spanText: spanText };
})();
