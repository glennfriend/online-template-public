// 每個來源轉換器的測試, 用 examples/ 的範例檔. 跑法: 在範本目錄執行 node --test test/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { convert, ConvertError } = require('../lib/convert');
const { parseArgs } = require('../build.js');
const nginx = require('../lib/sources/nginx');

const EX = path.join(__dirname, '..', 'examples');
const ex = (f) => path.join(EX, f);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-src-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// 用 CLI 參數跑轉換 (與 build.js 同一套預設值)
async function run(args) { return convert(parseArgs(args.concat(['--out-data', 'x.json']))); }
const route = (view, method, p) => view.routes.find((r) => r.method === method && r.path === p);

test('nginx 文字 (combined + $request_time + $upstream_response_time): 自動判斷, 排除 OPTIONS, 壞行計入解析失敗', async () => {
  const { data, report } = await run(['--input', ex('nginx-combined.log')]);
  assert.equal(report.inputFormat, 'nginx');
  // 預設時區 +08:00: 來源 09:00:01 +0000 顯示成 17:00:01, 時區標籤 UTC+8; 沒給 --source 就是空字串, 沒給 --traces 就沒有 meta.traces
  assert.equal(data.meta.timezone, 'UTC+8');
  assert.equal(data.views[0].span[0], '2026-12-15 17:00:01');
  assert.deepEqual(data.meta.requests, { source: '' });
  assert.equal(data.meta.traces, undefined);
  assert.deepEqual([report.lines, report.included, report.excluded, report.invalid], [12, 10, 1, 1]);
  assert.deepEqual(data.views.map((v) => v.id), ['all', '2026-12-15', '2026-12-16']);
  const all = data.views[0];
  assert.equal(all.routes.length, 7);
  const search = route(all, 'GET', '/api/search');
  assert.deepEqual([search.count, search.p50_ms, search.p95_ms, search.slow], [2, 300, 1204, 1]);
  assert.equal(route(all, 'GET', '/api/books/:id').count, 3);
  assert.ok(route(all, 'GET', '/api/orders/:id'));
  assert.ok(route(all, 'GET', '/api/covers/:id'));
  assert.equal(route(all, 'POST', '/api/purchase').status_5xx, 1);
  assert.equal(all.summary.bytes, 5120 + 5300 + 18000 + 1900 + 2600 + 120 + 30000 + 120 + 48000 + 17500);
  assert.ok(data.meta.notes.some((n) => n.includes('$request_time')));
});

test('nginx 文字: --include-prefix 只納入 /api/; --field duration 改用 upstream_response_time', async () => {
  const { data, report } = await run(['--input', ex('nginx-combined.log'), '--include-prefix', '/api/', '--field', 'duration=upstream_response_time']);
  assert.equal(report.excluded, 2);
  assert.equal(route(data.views[0], 'GET', '/static/app.js'), undefined);
  assert.equal(route(data.views[0], 'GET', '/api/search').p95_ms, 1203);
  assert.ok(data.meta.notes.some((n) => n.includes('$upstream_response_time')));
});

test('nginx 文字: 自訂 log_format 字串 + 時區', async () => {
  const fmt = '$time_iso8601 $request_method $request_uri $status $request_time $body_bytes_sent';
  await assert.rejects(run(['--input', ex('nginx-custom.log')]), /判斷不出格式/);
  const { data } = await run(['--input', ex('nginx-custom.log'), '--nginx-format', fmt]);
  assert.equal(data.meta.timezone, 'UTC+8'); // 預設 +08:00
  assert.deepEqual(data.views[0].span, ['2026-12-15 09:00:01', '2026-12-15 10:00:05']);
  assert.equal(route(data.views[0], 'POST', '/api/purchase').status_5xx, 1);
});

test('nginx log_format 編譯: 引號內的變數可含空白, 缺必要變數時說清楚', () => {
  const { re, vars } = nginx.compile(nginx.PRESETS.combined_rt);
  const m = re.exec('1.2.3.4 - - [15/Dec/2026:09:00:01 +0000] "GET /a?b=c d HTTP/1.1" 200 5 "-" "Mozilla/5.0 (X11; Linux)" 0.010');
  assert.ok(m);
  assert.equal(m[vars.indexOf('request') + 1], 'GET /a?b=c d HTTP/1.1');
  assert.equal(m[vars.indexOf('request_time') + 1], '0.010');
  assert.throws(() => nginx.createReader({ opts: { nginxFormat: '$remote_addr [$time_local] "$request" $status', fieldList: [] }, sample: [] }), /\$request_time/);
});

test('Nginx JSON log (jsonl): 自動對應 request_uri / request_time (秒)', async () => {
  const { data, report } = await run(['--input', ex('nginx.jsonl')]);
  assert.equal(report.inputFormat, 'jsonl');
  const s = route(data.views[0], 'GET', '/api/search');
  assert.equal(s.p95_ms, 1204);
  assert.equal(route(data.views[0], 'GET', '/api/books/:id').count, 2);
  assert.equal(data.views[0].summary.status_5xx, 1);
});

test('ELK JSONL: 巢狀欄位 + event.duration (奈秒)', async () => {
  const { data } = await run(['--input', ex('requests-elk.jsonl')]);
  const all = data.views[0];
  assert.equal(route(all, 'GET', '/api/search').p95_ms, 1204);
  assert.equal(route(all, 'POST', '/api/purchase').max_ms, 2410);
  assert.equal(all.summary.bytes, 5120 + 5300 + 18000 + 120);
});

test('Datadog CSV: duration 單位不明要報錯, 給 --duration-unit ns 後正確', async () => {
  await assert.rejects(run(['--input', ex('requests-datadog.csv')]), (e) => e instanceof ConvertError && /--duration-unit/.test(e.message));
  const { data, report } = await run(['--input', ex('requests-datadog.csv'), '--duration-unit', 'ns']);
  assert.equal(report.inputFormat, 'csv');
  assert.equal(route(data.views[0], 'GET', '/api/search').p95_ms, 1204);
  assert.equal(data.views[0].summary.bytes, undefined, '來源沒有 bytes');
});

test('應用程式 CSV: 引號內的逗號, duration_ms, 沒時區的時間照 --tz', async () => {
  const { data } = await run(['--input', ex('requests-app.csv'), '--tz', '+08:00']);
  const all = data.views[0];
  assert.equal(route(all, 'GET', '/api/search').max_ms, 1204);
  assert.deepEqual(all.span, ['2026-12-15 09:00:01', '2026-12-15 10:00:07']);
  assert.equal(all.hours[0].hour, '2026-12-15 09');
});

test('已彙總 CSV (SQL 匯出) + 已彙總慢堆疊 CSV', async () => {
  const { data, report } = await run(['--input', ex('routes-summary.csv'), '--traces', ex('traces.csv')]);
  assert.equal(report.inputFormat, 'routes-csv');
  assert.equal(report.traceFormat, 'traces-csv');
  assert.deepEqual(data.views.map((v) => v.id), ['all', '2026-12-15', '2026-12-16']);
  const all = data.views[0];
  assert.equal(all.hours, null);
  assert.equal(all.summary.p95_ms, null);
  assert.equal(route(all, 'GET', '/api/search').count, 9372);
  assert.equal(route(all, 'GET', '/api/search').p95_ms, null);
  assert.equal(route(data.views[1], 'GET', '/api/search').p95_ms, 1210);
  assert.equal(all.traces[0].count, 79);
  assert.equal(all.traces.find((t) => t.fn === 'usleep()').location, null);
  assert.equal(data.views[2].traces.length, 2);
});

test('已彙總 JSON (APM): "GET /path" 拆成 method + path, avg 等欄位要給單位', async () => {
  await assert.rejects(run(['--input', ex('routes-apm.json')]), /--duration-unit/);
  const { data, report } = await run(['--input', ex('routes-apm.json'), '--duration-unit', 's']);
  assert.equal(report.inputFormat, 'routes-json');
  const r = route(data.views[0], 'GET', '/api/search');
  assert.equal(r.count, 9372);
  assert.equal(r.p95_ms, 1195);
  assert.equal(r.avg_ms, 392.7);
  assert.equal(r.total_ms, 9372 * 392.7);
  assert.equal(r.slow, null);
  assert.equal(data.views.length, 1);
});

test('PHP-FPM slowlog: 頂層函式 + 第一個 app 位置, --app-prefix 去掉前綴, 依日期分', async () => {
  const { data, report } = await run(['--input', ex('nginx-combined.log'), '--traces', ex('php-fpm-slow.log'), '--app-prefix', '/srv/bookshelf/app/',
    '--source', 'nginx access log', '--traces-source', 'PHP-FPM slowlog']);
  assert.equal(report.traceFormat, 'fpm-slowlog');
  // 兩份資料各自的來源, 跟各自的說明放在一起
  assert.deepEqual(data.meta.requests, { source: 'nginx access log' });
  assert.equal(data.meta.traces.label, 'PHP-FPM 慢日誌');
  assert.equal(data.meta.traces.source, 'PHP-FPM slowlog');
  assert.match(data.meta.traces.note, /PHP-FPM/);
  const all = data.views[0].traces;
  assert.deepEqual(all[0], { fn: 'PDOStatement->execute()', location: 'Services/SearchService.php:88', count: 2 });
  assert.ok(all.some((t) => t.fn === 'curl_exec()' && t.location === 'Services/PaymentService.php:203'));
  assert.ok(all.some((t) => t.fn === 'usleep()' && t.location === null));
  assert.equal(data.views[1].traces.length, 2);
  // 沒給 --app-prefix: 第一個不含 /vendor/ 的 frame, 保留完整路徑
  const r2 = await run(['--input', ex('nginx-combined.log'), '--traces', ex('php-fpm-slow.log'), '--traces-label', '慢日誌']);
  assert.equal(r2.data.views[0].traces[0].location, '/srv/bookshelf/app/Services/SearchService.php:88');
  assert.equal(r2.data.meta.traces.label, '慢日誌');
  assert.equal(r2.data.meta.traces.source, '');
});

test('.gz 直接讀, 多個 --input 合併', async () => {
  const gz = path.join(tmp, 'access.log.gz');
  fs.writeFileSync(gz, zlib.gzipSync(fs.readFileSync(ex('nginx-combined.log'))));
  const { report } = await run(['--input', ex('nginx-combined.log'), '--input', gz]);
  assert.deepEqual([report.lines, report.included, report.invalid], [24, 20, 2]);
});

test('錯誤: 格式不同不能合併, 解析失敗比例過高, 全部被排除, 判斷不出格式', async () => {
  await assert.rejects(run(['--input', ex('nginx-combined.log'), '--input', ex('nginx.jsonl')]), /格式不同/);
  const bad = path.join(tmp, 'bad.log');
  // 前 20 行正常 (格式判斷得出來), 後面 8 行壞掉: 8 / 28 = 28.6% > 20%
  const good = fs.readFileSync(ex('nginx-combined.log'), 'utf8').trim().split('\n').slice(0, 10);
  fs.writeFileSync(bad, good.concat(good, ['garbage 1', 'garbage 2', 'garbage 3', 'garbage 4', 'garbage 5', 'garbage 6', 'garbage 7', 'garbage 8']).join('\n'));
  await assert.rejects(run(['--input', bad]), (e) => /超過門檻 20%/.test(e.message) && /garbage 1/.test(e.message));
  const ok = await run(['--input', bad, '--max-invalid-ratio', '0.5']);
  assert.equal(ok.report.invalid, 8);
  await assert.rejects(run(['--input', ex('nginx-combined.log'), '--include-prefix', '/nothing/']), /全部被排除/);
  const txt = path.join(tmp, 'note.txt');
  fs.writeFileSync(txt, 'hello\nworld\n');
  await assert.rejects(run(['--input', txt]), (e) => /判斷不出格式/.test(e.message) && /routes-csv/.test(e.message));
  await assert.rejects(run(['--input', ex('nginx-combined.log'), '--tz', 'Asia/Taipei']), /固定位移/);
  await assert.rejects(run(['--input', ex('nginx-combined.log'), '--format', 'apache']), /不認得的格式/);
});

test('--traces-source 沒有慢堆疊資料可說明時報錯', async () => {
  await assert.rejects(run(['--input', ex('nginx-combined.log'), '--traces-source', 'x']), /--traces-source .*沒有給 --traces/);
  const noTraces = path.join(tmp, 'no-traces.json');
  fs.writeFileSync(noTraces, JSON.stringify((await run(['--input', ex('routes-summary.csv')])).data));
  await assert.rejects(run(['--input', noTraces, '--traces-source', 'x']), /--traces-source .*標準資料檔沒有 traces/);
});

test('標準資料檔 (data.js) 直接吃, --title / --source / --traces-source 可覆寫', async () => {
  const { data, report } = await run(['--input', path.join(__dirname, '..', 'data.js'), '--title', '另一個標題', '--source', '另一個來源', '--traces-source', '另一個慢堆疊來源']);
  assert.equal(report.inputFormat, 'canonical');
  assert.equal(data.meta.title, '另一個標題');
  assert.equal(data.meta.requests.source, '另一個來源');
  assert.equal(data.meta.traces.source, '另一個慢堆疊來源');
  assert.equal(data.meta.traces.label, 'PHP-FPM 慢日誌', '沒覆寫的欄位不動');
  assert.ok(data.views.length >= 1);
});
