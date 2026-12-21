// schema: 檢查標準資料格式 (window.API_PERF_DATA), 補選填欄位的預設值
//   AP.schema.normalize(raw) -> { data, errors }. errors 空才可用 data. 不改動傳入的物件
//   瀏覽器 (main.js) 與 build.js (用 vm 執行) 共用這一份
(function () {
  'use strict';
  var AP = window.AP = window.AP || {};

  // 數值指標. count 必填, 其他選填 (缺 = 來源沒有, 畫面顯示 — 或隱藏)
  var METRICS = ['count', 'total_ms', 'avg_ms', 'p50_ms', 'p95_ms', 'p99_ms', 'max_ms', 'slow', 'status_4xx', 'status_5xx', 'bytes'];
  var INTEGER = { count: 1, slow: 1, status_4xx: 1, status_5xx: 1, bytes: 1 };
  var HOUR_RE = /^\d{4}-\d{2}-\d{2} \d{2}$/;

  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function isStr(v) { return typeof v === 'string' && v.trim() !== ''; }

  function normalize(raw) {
    var errs = [];
    if (!isObj(raw)) return { data: null, errors: ['資料必須是 object'] };
    var d;
    try { d = JSON.parse(JSON.stringify(raw)); }
    catch (e) { return { data: null, errors: ['資料無法轉成 JSON: ' + e.message] }; }

    function optStr(o, k, w, def) {
      if (o[k] == null) { if (def !== undefined) o[k] = def; return; }
      if (typeof o[k] !== 'string') errs.push(w + '.' + k + ': 必須是字串');
    }

    // 只允許列出的欄位
    function closed(o, w, keys) {
      Object.keys(o).forEach(function (k) {
        if (keys.indexOf(k) < 0) errs.push(w + '.' + k + ': 不認得的欄位, 可用: ' + keys.join(', '));
      });
    }

    // 選填的文字欄位群組, 例 meta.traces = { label, note, source }. 缺的欄位補預設值
    function group(o, w, defs) {
      if (o == null) o = {};
      else if (!isObj(o)) { errs.push(w + ': 必須是 object'); return defs; }
      closed(o, w, Object.keys(defs));
      Object.keys(defs).forEach(function (k) { optStr(o, k, w, defs[k]); });
      return o;
    }

    function metrics(o, w) {
      if (!isObj(o)) { errs.push(w + ': 必須是 object'); return; }
      METRICS.forEach(function (k) {
        var v = o[k];
        if (v == null) {
          if (k === 'count') errs.push(w + '.count: 必填');
          else o[k] = null;
          return;
        }
        if (typeof v !== 'number' || !isFinite(v) || v < 0) errs.push(w + '.' + k + ': 必須是 >= 0 的數字, 收到 ' + JSON.stringify(v));
        else if (INTEGER[k] && Math.floor(v) !== v) errs.push(w + '.' + k + ': 必須是整數, 收到 ' + v);
      });
      if (o.status_codes == null) o.status_codes = null;
      else if (!isObj(o.status_codes)) errs.push(w + '.status_codes: 必須是 object, 例 {"404": 12}');
      else Object.keys(o.status_codes).forEach(function (c) {
        var n = o.status_codes[c];
        if (!/^\d{3}$/.test(c) || typeof n !== 'number' || n < 0 || Math.floor(n) !== n) errs.push(w + '.status_codes: "' + c + '" 必須是三位數狀態碼對應整數');
      });
    }

    // meta. 欄位是固定的一組: 不認得的欄位 (打錯字, 或舊版的 source / traces_label) 直接報錯, 不靜默忽略
    //   requests: API 請求資料 (卡片, 圖, 前五名, API 比較) 的說明; traces: 慢堆疊分頁的說明. 來源跟它描述的資料放在一起
    if (!isObj(d.meta)) { errs.push('meta: 必填, 必須是 object'); d.meta = {}; }
    var m = d.meta;
    closed(m, 'meta', ['title', 'timezone', 'slow_ms', 'generated_at', 'notes', 'requests', 'traces']);
    if (!isStr(m.title)) errs.push('meta.title: 必填');
    optStr(m, 'generated_at', 'meta', '');
    optStr(m, 'timezone', 'meta', 'UTC+8'); // 跟 build.js 的 --tz 預設 (+08:00) 一致
    m.requests = group(m.requests, 'meta.requests', { source: '' });
    m.traces = group(m.traces, 'meta.traces', { label: '慢堆疊', note: '', source: '' });
    if (m.slow_ms == null) m.slow_ms = 1000;
    else if (typeof m.slow_ms !== 'number' || !(m.slow_ms > 0)) errs.push('meta.slow_ms: 必須是 > 0 的數字');
    if (m.notes == null) m.notes = [];
    else if (!Array.isArray(m.notes) || m.notes.some(function (s) { return typeof s !== 'string'; })) errs.push('meta.notes: 必須是字串陣列');

    // views
    if (!Array.isArray(d.views) || !d.views.length) {
      errs.push('views: 必填, 至少 1 個');
      return { data: null, errors: errs };
    }
    var ids = {};
    d.views.forEach(function (v, i) {
      var w = 'views[' + (i + 1) + ']';
      if (!isObj(v)) { errs.push(w + ': 必須是 object'); return; }
      if (!isStr(v.id)) errs.push(w + '.id: 必填');
      else if (ids[v.id]) errs.push(w + '.id: 重複: ' + v.id);
      else ids[v.id] = true;
      optStr(v, 'label', w, isStr(v.id) ? v.id : '');

      if (v.span == null) v.span = null;
      else if (!Array.isArray(v.span) || v.span.length !== 2 || !isStr(v.span[0]) || !isStr(v.span[1])) errs.push(w + '.span: 必須是 [開始, 結束] 兩個字串');

      if (v.counts == null) v.counts = {};
      if (!isObj(v.counts)) errs.push(w + '.counts: 必須是 object');
      else ['lines', 'included', 'excluded', 'invalid'].forEach(function (k) {
        var n = v.counts[k];
        if (n == null) { v.counts[k] = null; return; }
        if (typeof n !== 'number' || n < 0 || Math.floor(n) !== n) errs.push(w + '.counts.' + k + ': 必須是 >= 0 的整數');
      });

      metrics(v.summary, w + '.summary');

      if (!Array.isArray(v.routes)) errs.push(w + '.routes: 必填, 必須是陣列');
      else {
        var keys = {};
        v.routes.forEach(function (r, j) {
          var rw = w + '.routes[' + (j + 1) + ']';
          if (!isObj(r)) { errs.push(rw + ': 必須是 object'); return; }
          if (r.method == null) r.method = '';
          if (typeof r.method !== 'string') errs.push(rw + '.method: 必須是字串 (沒有方法時寫 "")');
          if (!isStr(r.path)) errs.push(rw + '.path: 必填');
          var key = r.method + ' ' + r.path;
          if (keys[key]) errs.push(rw + ': method + path 重複: ' + key);
          keys[key] = true;
          metrics(r, rw);
        });
      }

      if (v.hours == null) v.hours = null;
      else if (!Array.isArray(v.hours)) errs.push(w + '.hours: 必須是陣列');
      else v.hours.forEach(function (h, j) {
        var hw = w + '.hours[' + (j + 1) + ']';
        if (!isObj(h)) { errs.push(hw + ': 必須是 object'); return; }
        if (typeof h.hour !== 'string' || !HOUR_RE.test(h.hour)) errs.push(hw + '.hour: 格式必須是 "YYYY-MM-DD HH", 收到 ' + JSON.stringify(h.hour));
        metrics(h, hw);
      });

      if (v.traces == null) v.traces = null;
      else if (!Array.isArray(v.traces)) errs.push(w + '.traces: 必須是陣列');
      else v.traces.forEach(function (t, j) {
        var tw = w + '.traces[' + (j + 1) + ']';
        if (!isObj(t)) { errs.push(tw + ': 必須是 object'); return; }
        if (!isStr(t.fn)) errs.push(tw + '.fn: 必填');
        if (t.location == null) t.location = null;
        else if (typeof t.location !== 'string') errs.push(tw + '.location: 必須是字串或 null');
        if (typeof t.count !== 'number' || t.count < 0 || Math.floor(t.count) !== t.count) errs.push(tw + '.count: 必須是 >= 0 的整數');
      });
    });

    return { data: errs.length ? null : d, errors: errs };
  }

  AP.schema = { normalize: normalize, METRICS: METRICS };
})();
