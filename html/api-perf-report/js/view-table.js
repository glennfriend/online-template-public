// view-table (核心): 下方表格. 分頁籤 (API 比較 / 慢堆疊), 搜尋, 方法, 條件, 排序, 分頁, 每頁筆數, 匯出 CSV
//   AP.viewTable.start({ root, meta, csv }) -> { render(view), focus(method, path) }
//   只碰 root 裡的元素. csv 是 AP.csv (可拔), 沒有就不顯示匯出按鈕
//   工具列顯示目前分頁那份資料的來源 (meta.requests.source / meta.traces.source), 沒有就不顯示
(function () {
  'use strict';
  var AP = window.AP = window.AP || {};
  function start(o) {
    var M = AP.metrics, fmt = AP.fmt, meta = o.meta, root = o.root;
    var q = function (sel) { var e = root.querySelector(sel); if (!e) throw new Error('index.html 的 #' + root.id + ' 裡少了 ' + sel); return e; };
    var st = { view: null, tab: 'api', key: null, dir: -1, page: 0, size: 50 };
    var search = q('.search'), method = q('.method'), cond = q('.cond'), size = q('.size');
    var tabApi = q('.tab-api'), tabTr = q('.tab-traces'), csvBtn = q('.csv'), source = q('.source');
    var thead = q('thead'), tbody = q('tbody');
    var current = { cols: [], rows: [] };

    tabTr.querySelector('b').textContent = meta.traces.label;
    csvBtn.hidden = !o.csv;
    size.value = String(st.size);

    function hasTraces(v) { return !!(v && v.traces); }

    // 換分頁籤: 排序與篩選回到預設, 再整個重畫
    function switchTab(tab) {
      st.tab = tab;
      st.key = tab === 'api' ? M.defaultSortKey(st.view) : 'count';
      st.dir = -1;
      search.value = method.value = cond.value = '';
      render(st.view);
    }

    function options(sel, list, keep) {
      var old = keep ? sel.value : '';
      sel.textContent = '';
      list.forEach(function (it) {
        var opt = document.createElement('option');
        opt.value = it.value;
        opt.textContent = it.label;
        sel.appendChild(opt);
      });
      var ok = list.some(function (it) { return it.value === old; });
      sel.value = ok ? old : '';
    }

    function statusTitle(r, cls) {
      if (!r.status_codes) return '';
      return Object.keys(r.status_codes).filter(function (c) { return c[0] === cls; }).sort()
        .map(function (c) { return c + ': ' + fmt.num(r.status_codes[c]); }).join(', ');
    }

    function cell(r, c) {
      var v = r[c.key];
      if (c.kind === 'path') {
        var t = fmt.esc((r.method ? r.method + ' ' : '') + r.path);
        return '<td class="path" title="' + t + '">' + (r.method ? '<span class="verb ' + fmt.esc(r.method) + '">' + fmt.esc(r.method) + '</span>' : '') + '<code>' + fmt.esc(r.path) + '</code></td>';
      }
      if (c.kind === 'loc') {
        if (v === null) return '<td class="loc"><span class="none">沒有 app 程式位置</span></td>';
        return '<td class="loc" title="' + fmt.esc(v) + '"><code>' + fmt.esc(v) + '</code></td>';
      }
      if (c.kind === 'code') return '<td class="txt"><code>' + fmt.esc(v) + '</code></td>';
      var hot = (c.key === 'p95_ms' && v !== null && v >= meta.slow_ms) || (c.key === 'status_5xx' && v > 0);
      var title = c.key === 'status_4xx' ? statusTitle(r, '4') : c.key === 'status_5xx' ? statusTitle(r, '5') : '';
      return '<td' + (hot ? ' class="hot"' : '') + (title ? ' title="' + fmt.esc(title) + '"' : '') + '>' +
        (c.kind === 'pct' ? fmt.pct(v) : fmt.num(v, c.digits)) + '</td>';
    }

    // resetPage: 條件改變時回到第一頁
    function draw(resetPage) {
      var v = st.view;
      if (resetPage) st.page = 0;
      var api = st.tab === 'api';
      var cols = api ? M.apiColumns(v, meta) : M.TRACE_COLUMNS;
      if (!cols.some(function (c) { return c.key === st.key; })) { st.key = api ? M.defaultSortKey(v) : 'count'; st.dir = -1; }
      var rows = api
        ? M.filterApi(M.apiRows(v), { q: search.value, method: method.value, cond: cond.value })
        : M.filterTraces(M.traceRows(v), search.value);
      rows = M.sortRows(rows, st.key, st.dir);
      current = { cols: cols, rows: rows };

      thead.innerHTML = '<tr>' + cols.map(function (c) {
        var on = c.key === st.key;
        return '<th tabindex="0" data-k="' + c.key + '"' + (c.kind === 'code' || c.kind === 'loc' ? ' class="txt"' : '') + (on ? ' aria-sort="' + (st.dir === 1 ? 'ascending' : 'descending') + '"' : '') + '>' +
          fmt.esc(c.label) + (on ? (st.dir === 1 ? ' ↑' : ' ↓') : ' ↕') + '</th>';
      }).join('') + '</tr>';

      var pg = M.paginate(rows.length, st.page, st.size);
      st.page = pg.page;
      var html = '';
      for (var i = pg.start; i < pg.end; i++) {
        html += '<tr>' + cols.map(function (c) { return cell(rows[i], c); }).join('') + '</tr>';
      }
      tbody.innerHTML = html || '<tr><td class="empty" colspan="' + cols.length + '">沒有符合條件的紀錄</td></tr>';
      q('.count').textContent = (rows.length ? pg.start + 1 : 0) + ' – ' + pg.end + ' / ' + fmt.num(rows.length) + (api ? ' 支 API' : ' 組');
      q('.prev').disabled = pg.page === 0;
      q('.next').disabled = pg.page >= pg.pages - 1;
    }

    function render(view) {
      st.view = view;
      if (st.tab === 'traces' && !hasTraces(view)) st.tab = 'api';
      if (!st.key) st.key = M.defaultSortKey(view);
      tabApi.querySelector('span').textContent = fmt.num(view.routes.length);
      tabTr.hidden = !hasTraces(view);
      if (hasTraces(view)) {
        var n = 0;
        view.traces.forEach(function (t) { n += t.count; });
        tabTr.querySelector('span').textContent = fmt.num(n);
      }
      var methods = [];
      view.routes.forEach(function (r) { if (r.method && methods.indexOf(r.method) < 0) methods.push(r.method); });
      options(method, [{ value: '', label: '所有方法' }].concat(methods.sort().map(function (m) { return { value: m, label: m }; })), true);
      options(cond, [{ value: '', label: '所有 API' }].concat(M.conditions(view, meta)), true);
      var api = st.tab === 'api';
      tabApi.classList.toggle('active', api);
      tabTr.classList.toggle('active', !api);
      tabApi.setAttribute('aria-pressed', String(api));
      tabTr.setAttribute('aria-pressed', String(!api));
      method.hidden = !api || !methods.length;
      cond.hidden = !api;
      search.placeholder = api ? '搜尋 API 路徑或方法' : '搜尋函式或程式位置';
      q('.tab-note').textContent = api ? '' : meta.traces.note;
      var src = api ? meta.requests.source : meta.traces.source;
      source.textContent = src ? '來源 ' + src : '';
      source.title = src;
      source.hidden = !src;
      draw(true);
    }

    tabApi.onclick = function () { if (st.tab !== 'api') switchTab('api'); };
    tabTr.onclick = function () { if (st.tab !== 'traces') switchTab('traces'); };
    search.oninput = method.onchange = cond.onchange = function () { draw(true); };
    size.onchange = function () { st.size = Number(size.value); draw(true); };
    q('.prev').onclick = function () { st.page--; draw(false); };
    q('.next').onclick = function () { st.page++; draw(false); };
    thead.onclick = function (e) {
      var th = e.target.closest('th');
      if (!th) return;
      var k = th.getAttribute('data-k');
      st.dir = st.key === k ? -st.dir : (k === 'path' || k === 'location' || k === 'fn' ? 1 : -1);
      st.key = k;
      draw(true);
    };
    thead.onkeydown = function (e) { if (e.key === 'Enter' && e.target.closest('th')) e.target.closest('th').click(); };
    csvBtn.onclick = function () {
      var name = (st.tab === 'api' ? 'api-' : 'traces-') + st.view.id + '.csv';
      o.csv.download(name, o.csv.build(current.cols, current.rows));
    };

    return {
      render: render,
      // 排行點擊: 切到 API 分頁, 帶入方法與路徑
      focus: function (m, path) {
        if (st.tab !== 'api') switchTab('api');
        method.value = m || '';
        cond.value = '';
        search.value = path;
        draw(true);
        root.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }
    };
  }

  AP.viewTable = { start: start };
})();
