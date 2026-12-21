// 彙總核心的測試: percentile, 路徑正規化, 時間與時區, 分日, 已彙總資料的合併. 跑法: 在範本目錄執行 node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../lib/time');
const P = require('../lib/path-rules');
const F = require('../lib/fields');
const { createAggregator, percentile } = require('../lib/aggregate');
const { buildRouteViews } = require('../lib/routes');
const { attachTraces } = require('../lib/traces');

const sorted = (a) => Float32Array.from(a).sort();

test('percentile: 最近秩法 (第 ceil(p/100*n) 筆)', () => {
  const a = sorted(Array.from({ length: 100 }, (_, i) => i + 1));
  assert.equal(percentile(a, 100, 50), 50);
  assert.equal(percentile(a, 100, 95), 95);
  assert.equal(percentile(a, 100, 99), 99);
  const b = sorted([10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
  assert.equal(percentile(b, 10, 50), 50);
  assert.equal(percentile(b, 10, 95), 100); // ceil(9.5) = 10
  assert.equal(percentile(sorted([7]), 1, 99), 7);
  assert.equal(percentile(sorted([]), 0, 50), null);
});

test('路徑正規化: query string, 數字, UUID, hash, token 換成 :id; 一般字不換', () => {
  const n = P.createNormalizer();
  assert.equal(n('/api/books/123?x=1#top'), '/api/books/:id');
  assert.equal(n('/api/orders/6f1c2a90-3b7d-4e21-9c4a-1d2e3f405162'), '/api/orders/:id');
  assert.equal(n('/api/covers/9f86d081884c7d659a2feaa0c55ad015'), '/api/covers/:id');
  assert.equal(n('/api/share/AbCdEf0123456789xyzQRS'), '/api/share/:id');
  assert.equal(n('/api/v2/books/9780306406157/reviews'), '/api/v2/books/:id/reviews');
  assert.equal(n('/api/deadbeefcafebabe'), '/api/deadbeefcafebabe'); // 全是字母的 hex 不換
  assert.equal(n('/api/recommendations'), '/api/recommendations');
  assert.equal(n('/'), '/');
});

test('路徑正規化: 每條預設規則各自認得自己的樣本, 不誤判一般字', () => {
  const sample = { '數字': '9780306406157', 'UUID': '6f1c2a90-3b7d-4e21-9c4a-1d2e3f405162', '16 碼以上的 hex (含數字)': '9f86d081884c7d65', '20 碼以上的英數 token (含數字)': 'AbCdEf0123456789xyzQRS' };
  for (const r of P.DEFAULT_SEGMENT_RULES) {
    assert.ok(r.re.test(sample[r.name]), r.name);
    for (const word of ['books', 'v2', 'deadbeefcafebabe', 'recommendations', 'new-releases']) assert.ok(!r.re.test(word), r.name + ' 不該認 ' + word);
  }
});

test('路徑正規化: 自訂規則在預設規則之後套用; 規則寫錯說清楚', () => {
  const n = P.createNormalizer(['^/api/users/[^/]+/avatar$=>/api/users/:name/avatar']);
  assert.equal(n('/api/users/alice/avatar'), '/api/users/:name/avatar');
  assert.equal(n('/api/users/42/avatar'), '/api/users/:name/avatar');
  assert.throws(() => P.createNormalizer(['no-arrow']), /格式是/);
  assert.throws(() => P.createNormalizer(['([=>x']), /REGEX 不合法/);
});

test('時間: nginx / ISO / slowlog / epoch, 沒寫時區的照報表時區', () => {
  const utc = Date.UTC(2026, 11, 15, 9, 0, 1);
  assert.equal(T.parseTime('15/Dec/2026:09:00:01 +0000', 0), utc);
  assert.equal(T.parseTime('15/Dec/2026:17:00:01 +0800', 0), utc);
  assert.equal(T.parseTime('2026-12-15T09:00:01Z', 480), utc);
  assert.equal(T.parseTime('2026-12-15T17:00:01+08:00', 0), utc);
  assert.equal(T.parseTime('2026-12-15 17:00:01', 480), utc); // 沒時區 -> 報表時區 +08:00
  assert.equal(T.parseTime('2026-12-15T09:00:01.250Z', 0), utc + 250);
  assert.equal(T.parseTime('15-Dec-2026 09:00:01', 0), utc);
  assert.equal(T.parseTime(utc / 1000, 0), utc);
  assert.equal(T.parseTime(String(utc / 1000) + '.000', 0), utc);
  assert.equal(T.parseTime(utc, 0), utc);
  assert.equal(T.parseTime(utc * 1e6, 0), utc);
  assert.ok(isNaN(T.parseTime('yesterday', 0)));
  assert.deepEqual(T.parseTz('+08:00'), { offsetMin: 480, label: 'UTC+8' });
  assert.deepEqual(T.parseTz('UTC+8'), { offsetMin: 480, label: 'UTC+8' });
  assert.deepEqual(T.parseTz('+0530'), { offsetMin: 330, label: 'UTC+5:30' });
  assert.deepEqual(T.parseTz('-05:00'), { offsetMin: -300, label: 'UTC-5' });
  assert.deepEqual(T.parseTz('UTC'), { offsetMin: 0, label: 'UTC' });
  assert.equal(T.parseTz('Asia/Taipei'), null);
});

test('整數欄位: 有小數不四捨五入, 當成不是整數', () => {
  assert.equal(F.toInt('200'), 200);
  assert.equal(F.toInt(512), 512);
  assert.ok(isNaN(F.toInt('2.5')));
  assert.ok(isNaN(F.toInt(199.6)));
  assert.ok(isNaN(F.toInt('-')));
  assert.equal(F.round2(1.005 * 1000), 1005);
  assert.equal(F.round2(null), null);
});

test('耗時單位: 欄位名看得出單位就用, 看不出來要求 --duration-unit', () => {
  const has = (cols) => (n) => cols.includes(n);
  assert.equal(F.resolve(F.RECORD_ALIASES, has(['time', 'path', 'duration_ms']), {}, ['duration'], null).units.duration, 'ms');
  assert.equal(F.resolve(F.RECORD_ALIASES, has(['time', 'path', 'request_time']), {}, ['duration'], null).units.duration, 's');
  assert.equal(F.resolve(F.RECORD_ALIASES, has(['time', 'path', 'event.duration']), {}, ['duration'], null).units.duration, 'ns');
  assert.throws(() => F.resolve(F.RECORD_ALIASES, has(['time', 'path', 'duration']), {}, ['duration'], null), /--duration-unit/);
  assert.equal(F.resolve(F.RECORD_ALIASES, has(['time', 'path', 'duration']), {}, ['duration'], 'us').units.duration, 'us');
  assert.equal(F.resolve(F.RECORD_ALIASES, has(['ts', 'u', 'took_seconds_s']), { duration: 'took_seconds_s' }, ['duration'], null).units.duration, 's');
  assert.equal(F.toMs('0.010, 0.020 : 0.005', 's'), 35);
  assert.ok(isNaN(F.toMs('-', 's')));
  assert.equal(F.toMs(45000000, 'ns'), 45);
});

function agg(opts) {
  return createAggregator(Object.assign({ tzMin: 0, slowMs: 1000, includePrefixes: [], excludeMethods: ['OPTIONS'], normalize: P.createNormalizer() }, opts));
}
const rec = (iso, method, path, ms, status, bytes) => ({ t: Date.parse(iso), method, path, ms, status: status || 200, bytes: bytes === undefined ? 100 : bytes });

test('彙總: 依 method + 路徑分組, 分出 all 與每日, 排除與納入筆數', () => {
  const a = agg({ includePrefixes: ['/api/'] });
  a.add(rec('2026-12-15T09:10:00Z', 'GET', '/api/books/1', 100));
  a.add(rec('2026-12-15T09:20:00Z', 'GET', '/api/books/2?x', 300, 404));
  a.add(rec('2026-12-15T11:00:00Z', 'post', '/api/cart', 1500, 502));
  a.add(rec('2026-12-16T00:30:00Z', 'GET', '/api/books/3', 200));
  a.add(rec('2026-12-16T00:31:00Z', 'OPTIONS', '/api/cart', 1));
  a.add(rec('2026-12-16T00:32:00Z', 'GET', '/static/app.js', 1));
  const r = a.finish({ lines: 7, invalid: 1 });
  assert.deepEqual(r.views.map((v) => v.id), ['all', '2026-12-15', '2026-12-16']);
  const all = r.views[0];
  assert.deepEqual(all.counts, { included: 4, excluded: 2, lines: 7, invalid: 1 });
  assert.deepEqual(all.span, ['2026-12-15 09:10:00', '2026-12-16 00:30:00']);
  const books = all.routes.find((x) => x.path === '/api/books/:id');
  assert.equal(books.count, 3);
  assert.equal(books.total_ms, 600);
  assert.equal(books.avg_ms, 200);
  assert.equal(books.p50_ms, 200);
  assert.equal(books.max_ms, 300);
  assert.equal(books.status_4xx, 1);
  assert.deepEqual(books.status_codes, { 404: 1 });
  const cart = all.routes.find((x) => x.path === '/api/cart');
  assert.equal(cart.method, 'POST');
  assert.equal(cart.slow, 1);
  assert.equal(cart.status_5xx, 1);
  assert.equal(all.routes[0].path, '/api/cart', '依累計耗時由大到小');
  assert.equal(all.summary.count, 4);
  assert.equal(all.summary.p95_ms, 1500);
  // 每日
  const d1 = r.views[1], d2 = r.views[2];
  assert.equal(d1.summary.count, 3);
  assert.equal(d2.summary.count, 1);
  assert.equal(d2.counts.excluded, 2);
  // 每小時: 中間沒資料的小時補 count 0
  assert.deepEqual(d1.hours.map((h) => [h.hour, h.count]), [['2026-12-15 09', 2], ['2026-12-15 10', 0], ['2026-12-15 11', 1]]);
  assert.equal(all.hours.length, 16); // 12-15 09 ~ 12-16 00
});

test('彙總: 報表時區決定分日 (+08:00 時 UTC 20:00 算隔天)', () => {
  const a = agg({ tzMin: 480 });
  a.add(rec('2026-12-15T10:00:00Z', 'GET', '/a', 10));
  a.add(rec('2026-12-15T20:00:00Z', 'GET', '/a', 10));
  const r = a.finish({});
  assert.deepEqual(r.views.map((v) => v.id), ['all', '2026-12-15', '2026-12-16']);
  assert.equal(r.views[2].hours[0].hour, '2026-12-16 04');
  assert.equal(r.views[2].span[0], '2026-12-16 04:00:00');
});

test('彙總: 只有一天時只有 all (標籤是日期); 來源沒有狀態碼 / bytes 時不輸出那些欄位', () => {
  const a = agg({});
  a.add({ t: Date.parse('2026-12-15T10:00:00Z'), method: 'GET', path: '/a', ms: 5, status: NaN, bytes: NaN });
  const r = a.finish({});
  assert.equal(r.views.length, 1);
  assert.equal(r.views[0].label, '2026-12-15');
  assert.equal(r.views[0].routes[0].status_4xx, undefined);
  assert.equal(r.views[0].routes[0].bytes, undefined);
});

test('彙總: 大量資料時耗時陣列會長大, 結果正確', () => {
  const a = agg({});
  const t = Date.parse('2026-12-15T10:00:00Z');
  for (let i = 1; i <= 10000; i++) a.add({ t: t + i, method: 'GET', path: '/a', ms: i, status: 200, bytes: 1 });
  const r = a.finish({});
  const s = r.views[0].summary;
  assert.equal(s.count, 10000);
  assert.equal(s.p50_ms, 5000);
  assert.equal(s.p95_ms, 9500);
  assert.equal(s.p99_ms, 9900);
  assert.equal(s.slow, 9001);
});

test('已彙總資料: 同一支 API 跨日合併, percentile 只有單列時保留, 全體 percentile 一律不算', () => {
  const n = P.createNormalizer();
  const row = (date, method, path, count, avg, p95) => ({ date, method, path, count, avg_ms: avg, total_ms: null, p50_ms: null, p95_ms: p95, p99_ms: null, max_ms: null, slow: 1, status_4xx: null, status_5xx: 0, bytes: null });
  const r = buildRouteViews([
    row('2026-12-15', 'GET', '/a', 100, 10, 50),
    row('2026-12-16', 'GET', '/a', 300, 20, 70),
    row('2026-12-16', 'GET', '/b', 10, 5, 9),
    row('2026-12-16', 'OPTIONS', '/b', 7, 1, 1)
  ], { normalize: n, includePrefixes: [], excludeMethods: ['OPTIONS'] });
  assert.deepEqual(r.views.map((v) => v.id), ['all', '2026-12-15', '2026-12-16']);
  const all = r.views[0];
  const a = all.routes.find((x) => x.path === '/a');
  assert.equal(a.count, 400);
  assert.equal(a.total_ms, 100 * 10 + 300 * 20); // total = avg * count
  assert.equal(a.avg_ms, 17.5);
  assert.equal(a.p95_ms, null, '跨日合併不能湊 percentile');
  assert.equal(a.status_4xx, null, '來源沒有就是 null');
  assert.equal(all.routes.find((x) => x.path === '/b').p95_ms, 9, '只有一列照抄');
  assert.equal(all.summary.p95_ms, null);
  assert.equal(all.summary.count, 410);
  assert.equal(r.views[2].routes.find((x) => x.path === '/a').p95_ms, 70);
  assert.equal(all.counts.excluded, 7);
  assert.throws(() => buildRouteViews([row('2026-12-15', 'GET', '/a', 1, 1, 1), row('', 'GET', '/b', 1, 1, 1)], { normalize: n }), /有的列有日期/);
});

test('慢堆疊: 依 (函式, 位置) 加總, all 拿全部, 每日只拿當天', () => {
  const views = [{ id: 'all' }, { id: '2026-12-15' }, { id: '2026-12-16' }];
  const { unmatched } = attachTraces(views, [
    { date: '2026-12-15', fn: 'a()', location: 'x.php:1', count: 2 },
    { date: '2026-12-16', fn: 'a()', location: 'x.php:1', count: 3 },
    { date: '2026-12-16', fn: 'b()', location: null, count: 1 },
    { date: '2026-12-20', fn: 'c()', location: null, count: 4 }
  ]);
  assert.deepEqual(views[0].traces[0], { fn: 'a()', location: 'x.php:1', count: 5 });
  assert.equal(views[0].traces.length, 3);
  assert.equal(views[1].traces.length, 1);
  assert.equal(views[2].traces.length, 2);
  assert.equal(unmatched, 4);
});
