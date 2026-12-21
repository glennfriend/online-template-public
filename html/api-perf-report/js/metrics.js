// metrics: 表格與排行的純邏輯 (不碰 DOM). 欄位定義, 衍生指標, 篩選, 排序, 分頁, 前五名
//   來源沒有的指標 (整欄都是 null) 不列欄位, 不列排行, 不列篩選條件
(function () {
  'use strict';
  var AP = window.AP = window.AP || {};

  // need: 這欄要靠哪個原始指標 (route 上至少一筆不是 null 才顯示)
  var API_COLUMNS = [
    { key: 'path', label: 'API 路徑', kind: 'path' },
    { key: 'count', label: '請求數' },
    { key: 'share', label: '流量佔比', kind: 'pct', need: 'count' },
    { key: 'avg_ms', label: '平均 ms', digits: 1 },
    { key: 'p95_ms', label: 'P95 ms' },
    { key: 'p99_ms', label: 'P99 ms' },
    { key: 'impact', label: '耗時佔比', kind: 'pct', need: 'total_ms' },
    { key: 'total_s', label: '累計秒數', digits: 1, need: 'total_ms' },
    { key: 'rate', label: '慢請求率', kind: 'pct', need: 'slow' },
    { key: 'slow', label: 'SLOW' },
    { key: 'status_5xx', label: '5xx' },
    { key: 'status_4xx', label: '4xx' },
    { key: 'max_ms', label: '最大 ms' },
    { key: 'p50_ms', label: 'P50 ms' },
    { key: 'mb', label: '回應 MB', digits: 2, need: 'bytes' }
  ];
  var TRACE_COLUMNS = [
    { key: 'location', label: '程式位置', kind: 'loc' },
    { key: 'fn', label: '頂層函式', kind: 'code' },
    { key: 'count', label: '筆數' },
    { key: 'share', label: '佔比', kind: 'pct' }
  ];
  // 條件篩選: need 的指標不存在就不列
  var CONDITIONS = [
    { value: 'slow', label: '有慢請求', need: 'slow', test: function (r) { return r.slow > 0; } },
    { value: '5xx', label: '含 5xx', need: 'status_5xx', test: function (r) { return r.status_5xx > 0; } },
    { value: '4xx', label: '含 4xx', need: 'status_4xx', test: function (r) { return r.status_4xx > 0; } },
    { value: 'min100', label: '至少 100 筆', need: 'count', test: function (r) { return r.count >= 100; } }
  ];
  var RANK = [
    { value: 'total', label: '總耗時', need: 'total_ms' },
    { value: 'p95', label: 'P95', need: 'p95_ms' },
    { value: 'p99', label: 'P99', need: 'p99_ms' },
    { value: 'rate', label: '慢請求率', need: 'slow' }
  ];

  function has(list, key) {
    for (var i = 0; i < list.length; i++) if (list[i][key] !== null && list[i][key] !== undefined) return true;
    return false;
  }

  function apiColumns(view, meta) {
    return API_COLUMNS.filter(function (c) {
      return c.key === 'path' || has(view.routes, c.need || c.key);
    }).map(function (c) {
      var o = {};
      for (var k in c) o[k] = c[k];
      if (c.key === 'slow') o.label = AP.fmt.slowLabel(meta.slow_ms);
      return o;
    });
  }

  function conditions(view, meta) {
    return CONDITIONS.filter(function (c) { return has(view.routes, c.need); }).map(function (c) {
      return { value: c.value, label: c.value === 'slow' ? '有 ' + AP.fmt.slowLabel(meta.slow_ms) + ' 請求' : c.label };
    });
  }

  // 每列加上衍生欄位. 分母是所選日期全部納入的請求 (view.summary)
  function apiRows(view) {
    var s = view.summary;
    return view.routes.map(function (r) {
      var o = {};
      for (var k in r) o[k] = r[k];
      o.share = s.count ? 100 * r.count / s.count : null;
      o.impact = r.total_ms !== null && s.total_ms ? 100 * r.total_ms / s.total_ms : null;
      o.total_s = r.total_ms === null ? null : r.total_ms / 1000;
      o.rate = r.slow !== null && r.count ? 100 * r.slow / r.count : null;
      o.mb = r.bytes === null ? null : r.bytes / 1e6;
      return o;
    });
  }

  function traceRows(view) {
    var list = view.traces || [];
    var total = 0;
    list.forEach(function (t) { total += t.count; });
    return list.map(function (t) {
      return { fn: t.fn, location: t.location, count: t.count, share: total ? 100 * t.count / total : null };
    });
  }

  // f: { q, method, cond }
  function filterApi(rows, f) {
    var q = (f.q || '').trim().toLowerCase();
    var cond = null;
    CONDITIONS.forEach(function (c) { if (c.value === f.cond) cond = c; });
    return rows.filter(function (r) {
      if (q && (r.method + ' ' + r.path).toLowerCase().indexOf(q) < 0) return false;
      if (f.method && r.method !== f.method) return false;
      if (cond && !cond.test(r)) return false;
      return true;
    });
  }

  function filterTraces(rows, q) {
    q = (q || '').trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(function (r) { return (r.fn + ' ' + (r.location || '')).toLowerCase().indexOf(q) >= 0; });
  }

  // 排序: 缺值永遠排最後. path 欄用 method + path 比字串
  function sortRows(rows, key, dir) {
    var val = function (r) { return key === 'path' ? r.method + ' ' + r.path : r[key]; };
    return rows.slice().sort(function (a, b) {
      var x = val(a), y = val(b);
      var mx = x === null || x === undefined, my = y === null || y === undefined;
      if (mx || my) return mx === my ? 0 : mx ? 1 : -1;
      if (typeof x === 'string') return dir * x.localeCompare(y);
      return dir * (x - y);
    });
  }

  // size 0 = 全部
  function paginate(total, page, size) {
    var pages = size ? Math.max(1, Math.ceil(total / size)) : 1;
    var p = Math.min(Math.max(0, page), pages - 1);
    var start = size ? p * size : 0;
    var end = size ? Math.min(total, start + size) : total;
    return { page: p, pages: pages, start: start, end: end };
  }

  function rankMetrics(view) {
    return RANK.filter(function (m) { return has(view.routes, m.need) && (m.value !== 'total' || view.summary.total_ms); });
  }

  // 前五名. metric: total | p95 | p99 | rate. total 不套最低筆數
  //   回傳 [{ route, value, width (0-100), label }]
  function rank(view, metric, minCount, n) {
    var fmt = AP.fmt;
    var s = view.summary;
    var total = metric === 'total', rate = metric === 'rate';
    var score = function (r) {
      if (total) return r.total_ms;
      if (rate) return r.slow === null || !r.count ? null : 100 * r.slow / r.count;
      return r[metric + '_ms'];
    };
    var list = view.routes.filter(function (r) { return score(r) !== null && (total || r.count >= minCount); });
    list.sort(function (a, b) { return score(b) - score(a) || b.count - a.count; });
    list = list.slice(0, n || 5);
    var max = total ? s.total_ms : rate ? 100 : (list.length ? score(list[0]) : 0);
    return list.map(function (r) {
      var v = score(r);
      var width = max ? 100 * v / max : 0;
      var label = total ? fmt.num(v / 1000, 1) + ' s · ' + fmt.pct(width) : rate ? fmt.pct(v) : fmt.num(v) + ' ms';
      return { route: r, value: v, width: width, label: label };
    });
  }

  function defaultSortKey(view) { return has(view.routes, 'total_ms') ? 'total_s' : 'count'; }

  AP.metrics = {
    API_COLUMNS: API_COLUMNS, TRACE_COLUMNS: TRACE_COLUMNS, CONDITIONS: CONDITIONS, RANK: RANK,
    apiColumns: apiColumns, conditions: conditions, apiRows: apiRows, traceRows: traceRows,
    filterApi: filterApi, filterTraces: filterTraces, sortRows: sortRows, paginate: paginate,
    rankMetrics: rankMetrics, rank: rank, defaultSortKey: defaultSortKey
  };
})();
