// build.js (CLI) 的測試: 組成單檔, 輸出標準資料檔, 出錯不寫檔. 跑法: node --test test/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { run, UsageError } = require('../build.js');

const ROOT = path.join(__dirname, '..');
const ex = (f) => path.join(ROOT, 'examples', f);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-build-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('build: 單檔 html 沒有外部引用, 每個 js 都內嵌, 標題用資料的', async () => {
  const out = path.join(tmp, 'r.html');
  const r = await run(['--input', ex('nginx-combined.log'), '--traces', ex('php-fpm-slow.log'), '--title', '書店 API', '--out', out]);
  const html = fs.readFileSync(out, 'utf8');
  assert.doesNotMatch(html, /<script[^>]+src=/);
  assert.doesNotMatch(html, /<link[^>]+href=/);
  assert.match(html, /<title>書店 API<\/title>/);
  assert.match(html, /window\.API_PERF_DATA = \{/);
  for (const f of fs.readdirSync(path.join(ROOT, 'js'))) assert.ok(html.includes('/* js/' + f + ' */'), f);
  assert.match(r.text, /納入 10 筆, 排除 1 筆, 解析失敗 1 筆/);
  assert.match(r.text, /API 數: 7/);
});

test('build: --out-data 輸出 .js / .json, 再吃回來產生一樣的資料', async () => {
  const js = path.join(tmp, 'd.js');
  const json = path.join(tmp, 'd.json');
  await run(['--input', ex('routes-summary.csv'), '--out-data', js]);
  await run(['--input', ex('routes-summary.csv'), '--out-data', json]);
  assert.match(fs.readFileSync(js, 'utf8'), /^window\.API_PERF_DATA = \{\n/);
  const a = JSON.parse(fs.readFileSync(json, 'utf8'));
  const again = path.join(tmp, 'again.json');
  await run(['--input', js, '--out-data', again]);
  const b = JSON.parse(fs.readFileSync(again, 'utf8'));
  delete a.meta.generated_at; delete b.meta.generated_at;
  assert.deepEqual(b, a);
});

test('build: 資料內的 </script> 不會截斷頁面', async () => {
  const out = path.join(tmp, 's.html');
  await run(['--input', ex('nginx-combined.log'), '--title', 'a</script><b>', '--out', out]);
  const html = fs.readFileSync(out, 'utf8');
  assert.ok(html.includes('a<\\/script><b>'));
  assert.equal(html.match(/<\/script>/g).length, html.match(/<script>/g).length);
});

test('build: 標準資料檔格式錯誤時列出原因, 不寫檔', async () => {
  const bad = path.join(tmp, 'bad.js');
  fs.writeFileSync(bad, 'window.API_PERF_DATA = {"meta": {"title": "t"}, "views": [{"id": "all", "summary": {}, "routes": []}]};');
  const out = path.join(tmp, 'never.html');
  await assert.rejects(run(['--input', bad, '--format', 'canonical', '--out', out]), /標準資料檔格式錯誤[\s\S]*summary\.count: 必填/);
  assert.ok(!fs.existsSync(out));
});

test('build: --out 與 --out-data 一起給, 第二個寫不出來時兩個都不寫', async () => {
  const out = path.join(tmp, 'pair.html');
  await assert.rejects(run(['--input', ex('nginx.jsonl'), '--out', out, '--out-data', path.join(tmp, 'no-such-dir', 'd.js')]),
    /寫不出輸出檔: .*no-such-dir.*沒有寫入任何輸出檔/);
  assert.ok(!fs.existsSync(out));
  assert.deepEqual(fs.readdirSync(tmp).filter((f) => f.includes('.tmp-')), [], '暫存檔要清掉');
});

test('build: 改名時才失敗 (目標是目錄), 錯誤講明哪些檔已寫入', async () => {
  const out = path.join(tmp, 'first.html');
  const dir = path.join(tmp, 'is-a-dir.js');
  fs.mkdirSync(dir);
  await assert.rejects(run(['--input', ex('nginx.jsonl'), '--out', out, '--out-data', dir]), /is-a-dir\.js .*已寫入: .*first\.html/);
  assert.deepEqual(fs.readdirSync(tmp).filter((f) => f.includes('.tmp-')), [], '暫存檔要清掉');
});

test('build: 參數錯誤', async () => {
  await assert.rejects(run(['--out', 'x.html']), (e) => e instanceof UsageError && /缺少 --input/.test(e.message));
  await assert.rejects(run(['--input', ex('nginx.jsonl')]), /缺少輸出/);
  await assert.rejects(run(['--input', ex('nginx.jsonl'), '--out-data', 'x.txt']), /\.js 或 \.json/);
  await assert.rejects(run(['--input', ex('nginx.jsonl'), '--bogus']), /不認得的參數/);
  for (const gone of ['--product', '--env', '--no-default-path-rules']) {
    await assert.rejects(run(['--input', ex('nginx.jsonl'), gone, 'x', '--out', 'x.html']), /不認得的參數/, gone);
  }
  await assert.rejects(run(['--input', ex('nginx.jsonl'), '--duration-unit', 'min', '--out', 'x.html']), /s \/ ms \/ us \/ ns/);
  assert.match((await run(['--help'])).text, /用法/);
  assert.match((await run(['--list-formats'])).text, /fpm-slowlog/);
});

test('CLI: 成功 exit 0 印摘要; 失敗 exit 1 印原因, 不產生檔案', () => {
  const out = path.join(tmp, 'cli.html');
  const ok = execFileSync(process.execPath, [path.join(ROOT, 'build.js'), '--input', ex('nginx.jsonl'), '--out', out], { encoding: 'utf8' });
  assert.match(ok, /輸出: /);
  assert.ok(fs.existsSync(out));
  const out2 = path.join(tmp, 'cli2.html');
  const r = spawnSync(process.execPath, [path.join(ROOT, 'build.js'), '--input', ex('requests-datadog.csv'), '--out', out2], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^build: .*--duration-unit/);
  assert.ok(!fs.existsSync(out2));
});
