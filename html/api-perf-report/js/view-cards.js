// view-cards (可拔): 4 張摘要卡片. 有每小時資料才畫 sparkline
//   AP.viewCards.start({ root, meta }) -> { render(view) }
(function () {
  'use strict';
  var AP = window.AP = window.AP || {};

  // values: 數字或 null (null 的點不畫)
  function spark(values, color) {
    var pts = [];
    var max = 0;
    values.forEach(function (v) { if (v !== null && v > max) max = v; });
    if (!max) return '';
    values.forEach(function (v, i) {
      if (v !== null) pts.push((i * 100 / Math.max(1, values.length - 1)).toFixed(2) + ',' + (36 - v * 33 / max).toFixed(2));
    });
    if (pts.length < 2) return '';
    var line = pts.join(' ');
    return '<svg class="spark" viewBox="0 0 100 38" preserveAspectRatio="none" aria-hidden="true">' +
      '<polygon points="' + pts[0].split(',')[0] + ',38 ' + line + ' ' + pts[pts.length - 1].split(',')[0] + ',38" fill="' + color + '" opacity=".09"/>' +
      '<polyline points="' + line + '" fill="none" stroke="' + color + '" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>';
  }

  function start(o) {
    var fmt = AP.fmt, meta = o.meta;
    return {
      render: function (view) {
        var s = view.summary, h = view.hours;
        var series = function (fn) { return h ? h.map(function (x) { return x.count ? fn(x) : null; }) : null; };
        var unit = function (v, d) { return fmt.missing(v) ? fmt.DASH : fmt.num(v, d) + ' <span>ms</span>'; };
        var ms = function (v) { return fmt.missing(v) ? fmt.DASH : fmt.num(v) + ' ms'; };
        var cards = [
          ['請求總數', fmt.num(s.count), fmt.num(view.routes.length) + ' 支 API', series(function (x) { return x.count; }), '#10ac95'],
          ['平均回應時間', unit(s.avg_ms, 1), 'P50 ' + ms(s.p50_ms), series(function (x) { return x.avg_ms; }), '#397fe2'],
          ['P95 回應時間', unit(s.p95_ms, 0), 'P99 ' + ms(s.p99_ms), series(function (x) { return x.p95_ms; }), '#7263d5'],
          ['慢請求比例', s.slow === null || !s.count ? fmt.DASH : fmt.pct(100 * s.slow / s.count),
            s.slow === null ? '來源沒有慢請求數' : fmt.num(s.slow) + ' 筆 ' + fmt.slowLabel(meta.slow_ms), series(function (x) { return x.slow === null ? null : x.slow / x.count; }), '#e08b39']
        ];
        o.root.innerHTML = cards.map(function (c) {
          var line = c[3] ? spark(c[3], c[4]) : '';
          return '<div class="panel card"><b>' + c[0] + '</b><strong>' + c[1] + '</strong><small>' + c[2] + '</small>' + line + '</div>';
        }).join('');
      }
    };
  }

  AP.viewCards = { start: start };
})();
