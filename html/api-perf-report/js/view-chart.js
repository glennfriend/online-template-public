// view-chart (可拔): 每小時請求數 (長條) 與 P95 (折線). 滑過顯示數值. 沒有每小時資料就隱藏
//   AP.viewChart.start({ root, meta }) -> { render(view) }. 只碰 root 裡的元素
//   P95 缺的小時 (沒有請求, 或來源沒有 P95) 折線斷開
(function () {
  'use strict';
  var AP = window.AP = window.AP || {};

  function niceMax(n) {
    if (!(n > 0)) return 1;
    var m = Math.pow(10, Math.floor(Math.log10(n)));
    return Math.ceil(n / m * 2) * m / 2;
  }

  function start(o) {
    var fmt = AP.fmt, meta = o.meta, root = o.root, current = null;
    var q = function (sel) { var e = root.querySelector(sel); if (!e) throw new Error('index.html 的 #' + root.id + ' 裡少了 ' + sel); return e; };
    var box = q('.chart');

    function draw() {
      var a = current && current.hours;
      root.hidden = !a || !a.length;
      if (root.hidden) { box.innerHTML = ''; return; }
      var w = lastW = box.clientWidth, h = box.clientHeight || 178, H = h - 30, L = 44, R = 44;
      var step = (w - L - R) / a.length;
      var maxN = niceMax(Math.max.apply(null, a.map(function (v) { return v.count; })));
      var p95s = a.map(function (v) { return v.count ? v.p95_ms : null; });
      var hasP95 = p95s.some(function (v) { return v !== null; });
      var maxL = niceMax(Math.max.apply(null, p95s.map(function (v) { return v || 0; })));
      var x = function (i) { return L + step * (i + 0.5); };
      var y = function (r) { return 8 + H * (1 - r); };
      var svg = '<svg font-size="10" fill="#697b92">';
      for (var i = 0; i <= 4; i++) {
        var yy = y(i / 4), n = maxN * i / 4;
        svg += '<path d="M' + L + ' ' + yy + 'H' + (w - R) + '" stroke="#e8edf3" stroke-dasharray="4 3"/>' +
          '<text x="' + (L - 5) + '" y="' + (yy + 4) + '" text-anchor="end">' + (n >= 1000 ? fmt.num(n / 1000, 1) + 'k' : fmt.num(n)) + '</text>' +
          (hasP95 ? '<text x="' + (w - R + 5) + '" y="' + (yy + 4) + '">' + fmt.num(maxL * i / 4) + '</text>' : '');
      }
      var bw = Math.max(1, Math.min(40, step * 0.68));
      var every = Math.max(1, Math.ceil(44 / step));
      a.forEach(function (v, i) {
        var top = y(v.count / maxN);
        if (v.count) svg += '<rect rx="2" fill="#6acfc0" x="' + (x(i) - bw / 2) + '" y="' + top + '" width="' + bw + '" height="' + (8 + H - top) + '"/>';
        if (i % every === 0) {
          var hh = v.hour.slice(11, 13);
          var label = hh === '00' ? v.hour.slice(5, 10).replace('-', '/') : hh + ':00';
          svg += '<text x="' + x(i) + '" y="' + (h - 4) + '" text-anchor="middle">' + label + '</text>';
        }
      });
      if (hasP95) {
        // 連續的點畫成一段, 遇到缺值斷開
        var seg = [];
        var flush = function () {
          if (seg.length > 1) svg += '<polyline points="' + seg.join(' ') + '" fill="none" stroke="#625ad5" stroke-width="2.2" stroke-linejoin="round"/>';
          seg = [];
        };
        p95s.forEach(function (v, i) { if (v === null) flush(); else seg.push(x(i) + ',' + y(v / maxL)); });
        flush();
        if (a.length <= 72) p95s.forEach(function (v, i) { if (v !== null) svg += '<circle cx="' + x(i) + '" cy="' + y(v / maxL) + '" r="2.6" fill="#625ad5" stroke="#fff"/>'; });
      }
      a.forEach(function (v, i) { svg += '<rect data-i="' + i + '" x="' + (L + i * step) + '" y="0" width="' + step + '" height="' + h + '" fill="transparent"/>'; });
      box.innerHTML = svg + '</svg><div class="tip" hidden></div>';
      var tip = box.querySelector('.tip');
      box.onpointermove = function (e) {
        var i = e.target.getAttribute && e.target.getAttribute('data-i');
        var v = i === null || i === undefined ? null : a[i];
        tip.hidden = !v;
        if (!v) return;
        tip.innerHTML = fmt.esc(v.hour) + ':00 ' + fmt.esc(meta.timezone) + '<br>' + fmt.num(v.count) + ' 筆 · P95 ' + (v.count ? (v.p95_ms === null ? fmt.DASH : fmt.num(v.p95_ms) + ' ms') : fmt.DASH);
        tip.style.left = Math.max(0, Math.min(w - tip.offsetWidth, x(Number(i)) - tip.offsetWidth / 2)) + 'px';
      };
      box.onpointerleave = function () { tip.hidden = true; };
    }

    // 寬度改變就重畫 (視窗縮放, 或旁邊的排行區塊出現 / 隱藏)
    var lastW = 0;
    new ResizeObserver(function () { if (box.clientWidth && box.clientWidth !== lastW) draw(); }).observe(box);

    return { render: function (view) { current = view; draw(); } };
  }

  AP.viewChart = { start: start };
})();
