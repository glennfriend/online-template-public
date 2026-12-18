// build.js 的測試: node --test test/build.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { build, BuildError } = require('../build.js');

const ROOT = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'df-build-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('build: 範例資料組成單檔, 沒有任何外部引用, 圖片內嵌', () => {
  const out = path.join(tmp, 'out.html');
  build(path.join(ROOT, 'data.js'), out);
  const html = fs.readFileSync(out, 'utf8');
  assert.doesNotMatch(html, /<script[^>]+src=/);
  assert.doesNotMatch(html, /<link[^>]+href=/);
  assert.doesNotMatch(html, /img\/layout-desktop\.svg/);
  assert.match(html, /data:image\/svg\+xml;base64,/);
  assert.match(html, /部落格改版的決定/);
  for (const f of fs.readdirSync(path.join(ROOT, 'js'))) assert.ok(html.includes('/* js/' + f + ' */'), f);
});

test('build: 圖片的相對路徑以資料檔所在目錄為準', () => {
  const dir = path.join(tmp, 'elsewhere');
  fs.mkdirSync(path.join(dir, 'pic'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'pic/a.png'), Buffer.from([1, 2, 3]));
  const data = { title: 't', created_at: '1/1', questions: [{ id: 'q', title: 'q', type: 'single', images: [{ src: 'pic/a.png' }], options: [{ value: 'x', label: 'x' }] }] };
  fs.writeFileSync(path.join(dir, 'd.js'), 'window.DECISION_FORM_DATA = ' + JSON.stringify(data) + ';');
  const out = path.join(tmp, 'out2.html');
  build(path.join(dir, 'd.js'), out);
  assert.match(fs.readFileSync(out, 'utf8'), /data:image\/png;base64,AQID/);
});

test('build: 資料內的 </script> 不會截斷頁面', () => {
  const data = { title: 'a</script><b>', created_at: '1/1', questions: [{ id: 'q', title: 'q', type: 'single', options: [{ value: 'x', label: 'x' }] }] };
  const f = path.join(tmp, 'd3.js');
  fs.writeFileSync(f, 'window.DECISION_FORM_DATA = ' + JSON.stringify(data) + ';');
  const out = path.join(tmp, 'out3.html');
  build(f, out);
  assert.ok(fs.readFileSync(out, 'utf8').includes('a<\\/script><b>'));
});

test('build: 錯誤都講清楚 (資料檔不在, 沒定義資料, 格式錯, 圖片不在)', () => {
  const w = (name, body) => { const f = path.join(tmp, name); fs.writeFileSync(f, body); return f; };
  const out = path.join(tmp, 'never.html');
  assert.throws(() => build(path.join(tmp, 'nope.js'), out), (e) => e instanceof BuildError && /讀不到/.test(e.message));
  assert.throws(() => build(w('e1.js', 'var x = 1;'), out), /沒有定義 window\.DECISION_FORM_DATA/);
  assert.throws(() => build(w('e2.js', 'window.DECISION_FORM_DATA = { "title": "t" };'), out), /資料格式錯誤/);
  const noImg = { title: 't', created_at: '1/1', questions: [{ id: 'q', title: 'q', type: 'single', images: [{ src: 'img/none.png' }], options: [{ value: 'x', label: 'x' }] }] };
  assert.throws(() => build(w('e3.js', 'window.DECISION_FORM_DATA = ' + JSON.stringify(noImg) + ';'), out), /找不到圖片檔/);
  assert.ok(!fs.existsSync(out));
});
