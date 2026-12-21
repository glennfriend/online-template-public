// main: 組裝所有模組. 只負責接線與錯誤呈現
//   核心 (schema, format, metrics, view-header, view-table) 或資料有問題: 紅框列出原因, 不畫報表
//   可拔模組各自啟動, 壞了就在黃框寫 "模組 X 啟動失敗: 原因", 其他照常
//   可拔模組的 script 標籤拿掉: 該區塊不顯示, 沒有提示 (csv 拿掉: 沒有匯出按鈕)
(function () {
  'use strict';
  var AP = window.AP = window.AP || {};

  var FILES = {
    schema: 'js/schema.js', fmt: 'js/format.js', metrics: 'js/metrics.js',
    viewHeader: 'js/view-header.js', viewTable: 'js/view-table.js',
    csv: 'js/csv.js', viewCards: 'js/view-cards.js', viewChart: 'js/view-chart.js',
    viewRank: 'js/view-rank.js', viewNotes: 'js/view-notes.js'
  };
  var CORE = ['schema', 'fmt', 'metrics', 'viewHeader', 'viewTable'];

  function $(id) { return document.getElementById(id); }
  function hasTag(name) { return !!document.querySelector('script[src$="' + FILES[name] + '"]'); }
  function missingReason(name) {
    return hasTag(name) ? FILES[name] + ' 沒有載入或執行失敗 (詳情看 console)' : 'index.html 沒有載入 ' + FILES[name];
  }

  function fatal(title, items) {
    var box = $('ap-error');
    box.textContent = '';
    box.appendChild(document.createElement('strong')).textContent = title;
    if (items && items.length) {
      var ul = box.appendChild(document.createElement('ul'));
      items.forEach(function (m) { ul.appendChild(document.createElement('li')).textContent = m; });
    }
    box.classList.add('show');
    $('ap-body').hidden = true;
    console.error(title, items || '');
  }

  function report(msg) {
    var box = $('ap-issues');
    box.querySelector('ul').appendChild(document.createElement('li')).textContent = msg;
    box.hidden = false;
    console.error(msg);
  }

  // 可拔模組: 沒載入 (但有標籤) 或啟動丟錯 -> 黃框, 該區塊隱藏; 回傳包好錯誤的 render, 或 null
  //   root: 模組自己的區塊. start(root) 回傳 { render(view) }
  function startOptional(name, root, start) {
    if (!AP[name]) {
      if (hasTag(name)) report('模組 ' + name + ' 啟動失敗: ' + missingReason(name));
      root.hidden = true;
      return null;
    }
    var mod;
    try { mod = start(root); }
    catch (e) {
      report('模組 ' + name + ' 啟動失敗: ' + e.message);
      console.error(e);
      root.hidden = true;
      return null;
    }
    var reported = false;
    return function (view) {
      try { mod.render(view); }
      catch (e) {
        if (!reported) report('模組 ' + name + ' 執行錯誤: ' + e.message);
        reported = true;
        root.hidden = true;
        console.error(e);
      }
    };
  }

  function boot() {
    var missing = CORE.filter(function (n) { return !AP[n]; });
    if (missing.length) return fatal('必要的程式沒有載入, 頁面無法啟動:', missing.map(missingReason));
    if (typeof window.API_PERF_DATA === 'undefined') {
      return fatal('沒有資料: data.js 沒有載入, 或沒有定義 window.API_PERF_DATA (語法錯誤會寫在 console)');
    }
    var r = AP.schema.normalize(window.API_PERF_DATA);
    if (r.errors.length) return fatal('資料格式錯誤, 請修正後重新整理:', r.errors.slice(0, 50).concat(r.errors.length > 50 ? ['... 共 ' + r.errors.length + ' 個錯誤'] : []));
    var data = r.data, meta = data.meta;
    var byId = {};
    data.views.forEach(function (v) { byId[v.id] = v; });

    // csv 可拔, 但它不是畫面區塊: 沒有就不給 view-table (匯出按鈕不出現)
    if (!AP.csv && hasTag('csv')) report('模組 csv 啟動失敗: ' + missingReason('csv'));

    // 核心: 失敗就停
    var core, table;
    try {
      var header = AP.viewHeader.start({ root: $('ap-header'), data: data, onChange: function (id) { show(byId[id]); } });
      table = AP.viewTable.start({ root: $('ap-table'), meta: meta, csv: AP.csv || null });
      core = [header.render, table.render];
    } catch (e) {
      console.error(e);
      return fatal('頁面啟動失敗: ' + e.message);
    }
    $('ap-body').hidden = false;

    // 可拔: 各自啟動, 互不影響
    var optional = [
      startOptional('viewCards', $('ap-cards'), function (root) { return AP.viewCards.start({ root: root, meta: meta }); }),
      startOptional('viewChart', $('ap-chart'), function (root) { return AP.viewChart.start({ root: root, meta: meta }); }),
      startOptional('viewRank', $('ap-rank'), function (root) { return AP.viewRank.start({ root: root, meta: meta, onPick: table.focus }); }),
      startOptional('viewNotes', $('ap-notes'), function (root) { return AP.viewNotes.start({ root: root, meta: meta }); })
    ].filter(Boolean);

    function show(view) {
      try { core.forEach(function (render) { render(view); }); }
      catch (e) { console.error(e); return fatal('頁面畫不出來: ' + e.message); }
      optional.forEach(function (render) { render(view); });
    }
    show(data.views[0]);
  }

  boot();
})();
