// 純邏輯模組 (schema, state, reply) 的測試. 不需安裝套件
// 跑法: 在範本目錄執行 `node --test`
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

// 用 vm 執行 classic script; window 指向 context 本身, 跟瀏覽器一樣
function load(files) {
  const ctx = vm.createContext({});
  ctx.window = ctx;
  files.forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f }));
  return ctx;
}
const ctx = load(['test/fixture-data.js', 'js/schema.js', 'js/state.js', 'js/reply.js']);
const { schema, state, reply } = ctx.DF;
const RAW = ctx.DECISION_FORM_DATA;

// vm 裡的物件原型不同, 先轉成本地物件再比對
const plain = (v) => JSON.parse(JSON.stringify(v));
const clone = () => plain(RAW);
const sample = () => schema.normalize(RAW).data;

test('schema: 範例資料沒有錯誤, 並補上選填欄位的預設值', () => {
  const r = schema.normalize(RAW);
  assert.deepEqual(plain(r.errors), []);
  assert.equal(r.data.title, '部落格改版的決定');
  assert.equal(r.data.questions.length, 3);
  assert.equal(r.data.questions[0].note, true);
  assert.equal(r.data.questions[0].options[1].recommended, false);
  assert.equal(r.data.questions[0].options[1]['default'], '');
  assert.deepEqual(plain(r.data.questions[2].options), []);
  assert.equal(r.data.questions[1].images[0].src, 'img/layout-desktop.svg');
});

test('schema: 不改動傳入的資料', () => {
  const before = JSON.stringify(RAW);
  schema.normalize(RAW);
  assert.equal(JSON.stringify(RAW), before);
});

test('schema: 逐條列出錯誤, 有錯時 data 是 null', () => {
  const cases = [
    [(d) => { delete d.title; }, '缺少 title (非空字串)'],
    [(d) => { delete d.created_at; }, '缺少 created_at'],
    [(d) => { d.questions = []; }, 'questions 必須是至少 1 題的陣列'],
    [(d) => { d.questions[0].type = 'radio'; }, 'questions[1]: type 必須是 single / multi / text, 收到 "radio"'],
    [(d) => { d.questions[1].id = 'features'; }, 'questions[2]: id 重複: features'],
    [(d) => { d.questions[0].options[1].value = 'dark-mode'; }, 'questions[1].options[2]: value 重複: dark-mode'],
    [(d) => { d.questions[2].options = [{ value: 'a', label: 'A' }]; }, 'questions[3]: type=text 不可有 options'],
    [(d) => { d.questions[1].options[0]['default'] = 'yes'; }, 'questions[2].options[1]: default 只能用在 type=multi'],
    [(d) => { d.questions[0].options[0]['default'] = 'maybe'; }, 'questions[1].options[1]: default 必須是 "yes" 或 "no"'],
    [(d) => { d.questions[1].images[0].src = ''; }, 'questions[2].images[1]: 缺少 src'],
    [(d) => { d.questions[0].note = 'yes'; }, 'questions[1]: note 必須是 true / false'],
    [(d) => { d.questions[0].options = Array.from({ length: 27 }, (_, k) => ({ value: 'v' + k, label: 'L' + k })); }, 'questions[1]: options 最多 26 個'],
  ];
  cases.forEach(([mut, msg]) => {
    const d = clone();
    mut(d);
    const r = schema.normalize(d);
    assert.equal(r.data, null, msg);
    assert.ok(r.errors.some((e) => e.indexOf(msg) === 0), msg + ' <- ' + JSON.stringify(r.errors));
  });
  assert.deepEqual(plain(schema.normalize(null).errors), ['資料最外層必須是 object']);
  assert.deepEqual(plain(schema.normalize([]).errors), ['資料最外層必須是 object']);
});

test('state: 選項代號是 題號 + 小寫字母', () => {
  assert.equal(state.letter(0), 'a');
  assert.equal(state.letter(25), 'z');
  assert.equal(state.code(0, 0), '1a');
  assert.equal(state.code(1, 2), '2c');
  assert.equal(state.code(9, 25), '10z');
});

test('state: single 選取與取消, 進度跟著變', () => {
  const s = state.create(sample(), null);
  assert.deepEqual(plain(s.progress()), { done: 0, total: 3 });
  s.toggleSingle(1, 1);
  assert.equal(s.answers()[1].sel, 1);
  assert.deepEqual(plain(s.progress()), { done: 1, total: 3 });
  s.toggleSingle(1, 2);
  assert.equal(s.answers()[1].sel, 2);
  s.toggleSingle(1, 2);
  assert.equal(s.answers()[1].sel, null);
  assert.deepEqual(plain(s.progress()), { done: 0, total: 3 });
});

test('state: multi 要 / 不要 / 取消, 全部選了才算已回答', () => {
  const s = state.create(sample(), null);
  s.toggleMulti(0, 0, 'yes');
  assert.equal(s.answers()[0].mv[0], 'yes');
  s.toggleMulti(0, 0, 'no');
  assert.equal(s.answers()[0].mv[0], 'no');
  s.toggleMulti(0, 0, 'no');
  assert.equal(s.answers()[0].mv[0], '');
  ['yes', 'no', 'no'].forEach((v, j) => s.toggleMulti(0, j, v));
  assert.equal(s.isAnswered(0), false);
  s.toggleMulti(0, 3, 'yes');
  assert.equal(s.isAnswered(0), true);
  assert.throws(() => s.toggleMulti(0, 0, 'maybe'));
});

test('state: text 題有非空白文字才算已回答', () => {
  const s = state.create(sample(), null);
  s.setNote(2, '   ');
  assert.equal(s.isAnswered(2), false);
  s.setNote(2, '慢慢寫');
  assert.equal(s.isAnswered(2), true);
});

test('state: multi 的 default 是初始值', () => {
  const d = clone();
  d.questions[0].options[0]['default'] = 'yes';
  d.questions[0].options[2]['default'] = 'no';
  const s = state.create(schema.normalize(d).data, null);
  assert.deepEqual(plain(s.answers()[0].mv), ['yes', '', 'no', '']);
});

test('state: unanswered 列出 multi 未選代號與 single 題號, text 不列', () => {
  const s = state.create(sample(), null);
  assert.deepEqual(plain(s.unanswered()).map((r) => r.label), ['1a', '1b', '1c', '1d', '2']);
  ['yes', 'yes', 'no', 'yes'].forEach((v, j) => { if (j !== 2) s.toggleMulti(0, j, v); });
  assert.deepEqual(plain(s.unanswered()), [{ label: '1c', q: 0, o: 2 }, { label: '2', q: 1, o: null }]);
  s.toggleMulti(0, 2, 'no');
  s.toggleSingle(1, 0);
  assert.deepEqual(plain(s.unanswered()), []);
});

test('state: subscribe 在每次改變時收到題目序號', () => {
  const s = state.create(sample(), null);
  const seen = [];
  s.subscribe((i) => seen.push(i));
  s.toggleMulti(0, 1, 'yes');
  s.toggleSingle(1, 0);
  s.setNote(2, 'x');
  assert.deepEqual(seen, [0, 1, 2]);
});

test('state: answers() 是複本, 改它不影響狀態', () => {
  const s = state.create(sample(), null);
  const a = s.answers();
  a[0].mv[0] = 'yes';
  a[1].sel = 0;
  assert.equal(s.answers()[0].mv[0], '');
  assert.equal(s.answers()[1].sel, null);
});

test('state: 還原暫存, 形狀不對的題目不還原', () => {
  const data = sample();
  const good = [{ sel: null, mv: ['yes', '', 'no', ''], note: 'n1' }, { sel: 2, mv: [], note: '' }, { sel: null, mv: [], note: '標語' }];
  assert.deepEqual(plain(state.create(data, good).answers()), good);
  const bad = [{ sel: null, mv: ['yes'], note: 1 }, { sel: 9, mv: [], note: '' }, null];
  assert.deepEqual(plain(state.create(data, bad).answers()), [
    { sel: null, mv: ['', '', '', ''], note: '' }, { sel: null, mv: [], note: '' }, { sel: null, mv: [], note: '' },
  ]);
  assert.deepEqual(plain(state.create(data, [1, 2]).answers()), plain(state.create(data, null).answers()));
  assert.deepEqual(plain(state.create(data, 'x').answers()), plain(state.create(data, null).answers()));
});

test('reply: 未作答時全部標 未選 / 未填', () => {
  const s = state.create(sample(), null);
  assert.equal(reply.build(sample(), s.answers()), [
    '[decision-form] 部落格改版的決定',
    '1. 新版要加入哪些功能',
    '   - 1a 深色模式 (dark-mode): 未選',
    '   - 1b 文章目錄 (toc): 未選',
    '   - 1c 留言區 (comments): 未選',
    '   - 1d RSS 訂閱 (rss): 未選',
    '2. 首頁用哪一種版面',
    '   選擇: 未選',
    '3. 新部落格的標語',
    '   回答: 未填',
  ].join('\n'));
});

test('reply: 帶代號, 補充欄與多行縮排, value 等於 label 時只寫 label', () => {
  const d = clone();
  d.questions[1].options[1].value = '清單式';
  const data = schema.normalize(d).data;
  const s = state.create(data, null);
  s.toggleMulti(0, 0, 'yes');
  s.toggleMulti(0, 2, 'no');
  s.toggleMulti(0, 3, 'yes');
  s.setNote(0, '先做深色模式\n再做 RSS  \n');
  s.toggleSingle(1, 1);
  s.setNote(2, '慢慢寫\n好好讀');
  assert.equal(reply.build(data, s.answers()), [
    '[decision-form] 部落格改版的決定',
    '1. 新版要加入哪些功能',
    '   - 1a 深色模式 (dark-mode): 要',
    '   - 1b 文章目錄 (toc): 未選',
    '   - 1c 留言區 (comments): 不要',
    '   - 1d RSS 訂閱 (rss): 要',
    '   補充: 先做深色模式',
    '      再做 RSS',
    '2. 首頁用哪一種版面',
    '   選擇: 2b 清單式',
    '3. 新部落格的標語',
    '   回答: 慢慢寫',
    '      好好讀',
  ].join('\n'));
});
