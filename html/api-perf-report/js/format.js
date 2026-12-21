// format: 數字與文字的顯示格式. 缺值 (null / undefined) 一律顯示 —
(function () {
  'use strict';
  var AP = window.AP = window.AP || {};
  var DASH = '—';

  function missing(x) { return x === null || x === undefined || (typeof x === 'number' && !isFinite(x)); }
  function num(x, digits) {
    if (missing(x)) return DASH;
    return x.toLocaleString('en-US', { maximumFractionDigits: digits || 0 });
  }
  function pct(x) {
    if (missing(x)) return DASH;
    if (x > 0 && x < 0.01) return '<0.01%';
    return num(x, 2) + '%';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  // 慢請求門檻的文字: 1000 -> "≥ 1 秒", 800 -> "≥ 800 ms"
  function slowLabel(ms) { return ms % 1000 === 0 ? '≥ ' + ms / 1000 + ' 秒' : '≥ ' + num(ms) + ' ms'; }

  AP.fmt = { DASH: DASH, missing: missing, num: num, pct: pct, esc: esc, slowLabel: slowLabel };
})();
