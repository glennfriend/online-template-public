// view-rank (可拔): API 前五名. 指標: 總耗時 / P95 / P99 / 慢請求率 (來源沒有的指標不列)
//   P95 / P99 / 慢請求率套用最低請求數門檻. 點一列 -> onPick(method, path) 帶入下方表格
//   AP.viewRank.start({ root, meta, onPick }) -> { render(view) }. 只碰 root 裡的元素
(function () {
  'use strict';
  var AP = window.AP = window.AP || {};

  function start(o) {
    var M = AP.metrics, fmt = AP.fmt, meta = o.meta;
    var current = null, metric = null;
    var root = o.root;
    var q = function (sel) { var e = root.querySelector(sel); if (!e) throw new Error('index.html 的 #' + root.id + ' 裡少了 ' + sel); return e; };
    var minSel = q('.min'), tabs = q('.metric-tabs'), list = q('.list');
    var HINT = {
      total: '累計秒數 · 佔總耗時比例',
      p95: '回應時間 · 毫秒',
      p99: '回應時間 · 毫秒',
      rate: '耗時 ' + fmt.slowLabel(meta.slow_ms) + ' 的請求比例'
    };

    function draw() {
      var avail = M.rankMetrics(current);
      root.hidden = !avail.length;
      if (!avail.length) return;
      if (!avail.some(function (m) { return m.value === metric; })) metric = avail[0].value;
      tabs.innerHTML = avail.map(function (m) {
        return '<button type="button" data-m="' + m.value + '" aria-pressed="' + (m.value === metric) + '">' + m.label + '</button>';
      }).join('');
      minSel.hidden = metric === 'total';
      q('.hint').textContent = HINT[metric];
      var top = M.rank(current, metric, Number(minSel.value));
      list.innerHTML = top.map(function (t, i) {
        var name = fmt.esc((t.route.method ? t.route.method + ' ' : '') + t.route.path);
        return '<button type="button" class="rank" data-i="' + i + '" title="' + name + ' · ' + fmt.num(t.route.count) + ' 筆">' +
          '<span class="row"><code>' + name + '</code><b class="right">' + t.label + '</b></span>' +
          '<span class="track"><i style="width:' + Math.min(100, t.width).toFixed(2) + '%"></i></span></button>';
      }).join('') || '<p>沒有符合門檻的 API, 請降低最低請求數</p>';
      Array.prototype.forEach.call(list.querySelectorAll('.rank'), function (el) {
        el.onclick = function () { var r = top[Number(el.getAttribute('data-i'))].route; o.onPick(r.method, r.path); };
      });
    }

    tabs.onclick = function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      metric = b.getAttribute('data-m');
      draw();
    };
    minSel.onchange = draw;

    return { render: function (view) { current = view; draw(); } };
  }

  AP.viewRank = { start: start };
})();
