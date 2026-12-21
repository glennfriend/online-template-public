// 頁面純邏輯模組 (schema, format, metrics, csv) 的測試. 用 vm 執行 classic script, 跟瀏覽器一樣. 跑法: node --test test/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
function load(files) {
  const ctx = vm.createContext({});
  ctx.window = ctx;
  files.forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f }));
  return ctx;
}
const ctx = load(['data.js', 'js/schema.js', 'js/format.js', 'js/metrics.js', 'js/csv.js', 'js/view-header.js']);
const { schema, fmt, metrics: M, csv, viewHeader } = ctx.AP;
const plain = (v) => JSON.parse(JSON.stringify(v));

function minimal() {
  return {
    meta: { title: 't' },
    views: [{
      id: 'all',
      summary: { count: 10, total_ms: 1000 },
      routes: [
        { method: 'GET', path: '/a', count: 6, total_ms: 600, p95_ms: 200, slow: 1, status_5xx: 0 },
        { method: 'POST', path: '/b', count: 4, total_ms: 400, p95_ms: null, slow: 0, status_5xx: 2 }
      ]
    }]
  };
}

test('schema: 範例 data.js 沒有錯誤', () => {
  const r = schema.normalize(ctx.API_PERF_DATA);
  assert.deepEqual(plain(r.errors), []);
  assert.ok(r.data.views.length >= 2);
});

test('schema: 補預設值, 缺的指標變 null, 不改動傳入的物件', () => {
  const raw = minimal();
  const before = JSON.stringify(raw);
  const r = schema.normalize(raw);
  assert.deepEqual(plain(r.errors), []);
  assert.equal(JSON.stringify(raw), before);
  const d = r.data;
  assert.equal(d.meta.slow_ms, 1000);
  assert.equal(d.meta.timezone, 'UTC+8');
  assert.deepEqual(plain(d.meta.requests), { source: '' });
  assert.deepEqual(plain(d.meta.traces), { label: '慢堆疊', note: '', source: '' });
  assert.deepEqual(plain(d.meta.notes), []);
  assert.equal(d.views[0].label, 'all');
  assert.equal(d.views[0].hours, null);
  assert.equal(d.views[0].traces, null);
  assert.equal(d.views[0].summary.p95_ms, null);
  assert.equal(d.views[0].routes[0].bytes, null);
  assert.equal(d.views[0].counts.invalid, null);
});

test('schema: 錯誤逐條列出位置', () => {
  const bad = minimal();
  delete bad.meta.title;
  bad.views[0].routes[1].path = '/a';
  bad.views[0].routes[1].method = 'GET';
  bad.views[0].routes[0].count = 1.5;
  bad.views[0].routes[0].p95_ms = -1;
  bad.views[0].hours = [{ hour: '2026-12-15T09', count: 1 }];
  bad.views[0].traces = [{ fn: '', count: 1 }];
  bad.views.push({ id: 'all', summary: { count: 0 }, routes: [] });
  const errs = plain(schema.normalize(bad).errors).join('\n');
  for (const s of ['meta.title: 必填', 'method + path 重複', 'routes[1].count: 必須是整數', 'routes[1].p95_ms: 必須是 >= 0', 'hours[1].hour: 格式', 'traces[1].fn: 必填', 'views[2].id: 重複']) {
    assert.ok(errs.includes(s), s + '\n' + errs);
  }
  assert.deepEqual(plain(schema.normalize({ meta: { title: 't' }, views: [] }).errors), ['views: 必填, 至少 1 個']);
  assert.deepEqual(plain(schema.normalize(null).errors), ['資料必須是 object']);
});

test('schema: 來源跟資料放在一起 (requests.source, traces.source), 缺的補預設', () => {
  const raw = minimal();
  raw.meta.requests = { source: 'nginx access log' };
  raw.meta.traces = { source: 'PHP-FPM slowlog' };
  const r = schema.normalize(raw);
  assert.deepEqual(plain(r.errors), []);
  assert.equal(r.data.meta.requests.source, 'nginx access log');
  assert.deepEqual(plain(r.data.meta.traces), { label: '慢堆疊', note: '', source: 'PHP-FPM slowlog' });
  raw.meta.requests = { source: 42 };
  raw.meta.traces = 'x';
  const errs = plain(schema.normalize(raw).errors);
  assert.ok(errs.includes('meta.requests.source: 必須是字串'), errs.join('\n'));
  assert.ok(errs.includes('meta.traces: 必須是 object'), errs.join('\n'));
});

test('schema: meta 不認得的欄位直接報錯 (舊的 source / traces_label, 打錯字), 不靜默忽略', () => {
  const raw = minimal();
  raw.meta.source = 'nginx access log';
  raw.meta.traces_label = '慢日誌';
  raw.meta.traces = { lable: '打錯字' };
  const errs = plain(schema.normalize(raw).errors).join('\n');
  assert.match(errs, /meta\.source: 不認得的欄位, 可用: title, timezone/);
  assert.match(errs, /meta\.traces_label: 不認得的欄位/);
  assert.match(errs, /meta\.traces\.lable: 不認得的欄位, 可用: label, note, source/);
});

test('header: 時間範圍短寫法 (同年省年份, 同日只寫時分), 認不得的格式原樣', () => {
  assert.equal(viewHeader.spanText(['2026-12-15 00:00:01', '2026-12-16 23:59:59']), '2026-12-15 00:00 — 12-16 23:59');
  assert.equal(viewHeader.spanText(['2026-12-15 09:00:01', '2026-12-15 10:00:05']), '2026-12-15 09:00 — 10:00');
  assert.equal(viewHeader.spanText(['2026-12-31 23:00:00', '2027-01-01 01:00:00']), '2026-12-31 23:00 — 2027-01-01 01:00');
  assert.equal(viewHeader.spanText(['昨天', '今天']), '昨天 — 今天');
});

test('format: 缺值顯示 —, 小於 0.01% 顯示 <0.01%, 慢請求門檻文字', () => {
  assert.equal(fmt.num(null), '—');
  assert.equal(fmt.num(1234.56, 1), '1,234.6');
  assert.equal(fmt.pct(0.001), '<0.01%');
  assert.equal(fmt.pct(12.345), '12.35%');
  assert.equal(fmt.slowLabel(1000), '≥ 1 秒');
  assert.equal(fmt.slowLabel(800), '≥ 800 ms');
  assert.equal(fmt.esc('<a href="x">'), '&lt;a href=&quot;x&quot;&gt;');
});

test('metrics: 來源沒有的指標整欄隱藏, 篩選條件也不列', () => {
  const d = schema.normalize(minimal()).data;
  const keys = plain(M.apiColumns(d.views[0], d.meta)).map((c) => c.key);
  assert.deepEqual(keys, ['path', 'count', 'share', 'p95_ms', 'impact', 'total_s', 'rate', 'slow', 'status_5xx']);
  assert.ok(!keys.includes('avg_ms') && !keys.includes('mb') && !keys.includes('status_4xx'));
  assert.equal(plain(M.apiColumns(d.views[0], d.meta)).find((c) => c.key === 'slow').label, '≥ 1 秒');
  assert.deepEqual(plain(M.conditions(d.views[0], d.meta)).map((c) => c.value), ['slow', '5xx', 'min100']);
  assert.deepEqual(plain(M.rankMetrics(d.views[0])).map((m) => m.value), ['total', 'p95', 'rate']);
});

test('metrics: 衍生欄位, 篩選, 排序 (缺值排最後), 分頁', () => {
  const d = schema.normalize(minimal()).data;
  const rows = M.apiRows(d.views[0]);
  assert.equal(rows[0].share, 60);
  assert.equal(rows[0].impact, 60);
  assert.equal(rows[0].total_s, 0.6);
  assert.equal(rows[0].rate, 100 / 6);
  assert.equal(rows[0].mb, null);
  assert.deepEqual(plain(M.filterApi(rows, { q: 'post' })).map((r) => r.path), ['/b']);
  assert.deepEqual(plain(M.filterApi(rows, { method: 'GET' })).map((r) => r.path), ['/a']);
  assert.deepEqual(plain(M.filterApi(rows, { cond: '5xx' })).map((r) => r.path), ['/b']);
  assert.deepEqual(plain(M.filterApi(rows, { cond: 'min100' })), []);
  assert.deepEqual(plain(M.sortRows(rows, 'p95_ms', 1)).map((r) => r.path), ['/a', '/b']);
  assert.deepEqual(plain(M.sortRows(rows, 'p95_ms', -1)).map((r) => r.path), ['/a', '/b'], '缺值不論方向都在最後');
  assert.deepEqual(plain(M.sortRows(rows.slice().reverse(), 'p95_ms', 1)).map((r) => r.path), ['/a', '/b'], '缺值的列原本在前面也要排到最後');
  assert.deepEqual(plain(M.sortRows(rows, 'count', 1)).map((r) => r.path), ['/b', '/a']);
  assert.deepEqual(plain(M.sortRows(rows, 'path', 1)).map((r) => r.path), ['/a', '/b']);
  assert.deepEqual(plain(M.paginate(95, 1, 50)), { page: 1, pages: 2, start: 50, end: 95 });
  assert.deepEqual(plain(M.paginate(95, 5, 25)), { page: 3, pages: 4, start: 75, end: 95 });
  assert.deepEqual(plain(M.paginate(95, 0, 0)), { page: 0, pages: 1, start: 0, end: 95 });
  assert.equal(M.defaultSortKey(d.views[0]), 'total_s');
});

test('metrics: 前五名 (總耗時不套門檻; P95 / 慢請求率套最低筆數)', () => {
  const d = schema.normalize(minimal()).data;
  const v = d.views[0];
  const total = plain(M.rank(v, 'total', 100));
  assert.deepEqual(total.map((t) => t.route.path), ['/a', '/b']);
  assert.equal(total[0].width, 60);
  assert.equal(total[0].label, '0.6 s · 60%');
  assert.deepEqual(plain(M.rank(v, 'p95', 0)).map((t) => t.route.path), ['/a'], 'P95 缺的不列');
  assert.deepEqual(plain(M.rank(v, 'rate', 5)).map((t) => t.route.path), ['/a']);
  assert.deepEqual(plain(M.rank(v, 'rate', 100)), []);
});

test('csv: 表頭 + 全部列, 缺值空白, 公式字元加 \' 前綴', () => {
  const cols = [{ key: 'path', label: 'API 路徑' }, { key: 'count', label: '請求數' }, { key: 'p95_ms', label: 'P95 ms' }];
  const text = csv.build(cols, [{ method: 'GET', path: '/a "x"', count: 3, p95_ms: null }, { method: '', path: '=cmd', count: -1, p95_ms: 2 }]);
  assert.equal(text, '"API 路徑","請求數","P95 ms"\r\n"GET /a ""x""","3",""\r\n"\'=cmd","\'-1","2"');
});
