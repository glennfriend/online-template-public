// csv (可拔): 把目前表格 (篩選與排序後的全部列, 不只這一頁) 匯出成 CSV
//   AP.csv.build(cols, rows) -> 字串 (純邏輯), AP.csv.download(name, text)
//   開頭是 = + - @ 的值前面加 ', 避免試算表當成公式
(function () {
  'use strict';
  var AP = window.AP = window.AP || {};

  function cell(v) {
    if (v === null || v === undefined) return '""';
    return '"' + String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""') + '"';
  }

  function value(r, c) {
    if (c.key === 'path') return (r.method ? r.method + ' ' : '') + r.path;
    return r[c.key];
  }

  function build(cols, rows) {
    var lines = [cols.map(function (c) { return cell(c.label); }).join(',')];
    rows.forEach(function (r) { lines.push(cols.map(function (c) { return cell(value(r, c)); }).join(',')); });
    return lines.join('\r\n');
  }

  function download(name, text) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/csv' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  AP.csv = { build: build, download: download };
})();
