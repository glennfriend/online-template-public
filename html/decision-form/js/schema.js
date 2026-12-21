// schema: 檢查 data.js 的資料並補上選填欄位的預設值
// 對外: DF.schema.normalize(raw) -> { data, errors }
//   純函式, 不碰 DOM, 不改動傳入的 raw. errors 是空陣列才可以用 data
(function () {
  'use strict';
  var DF = window.DF = window.DF || {};

  var TYPES = ['single', 'multi', 'text'];
  var MAX_QUESTIONS = 26; // 題目字母用 A-Z

  function isStr(v) { return typeof v === 'string' && v.trim() !== ''; }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

  function normalize(raw) {
    if (!isObj(raw)) return { data: null, errors: ['資料最外層必須是 object'] };
    var d = JSON.parse(JSON.stringify(raw)); // 複製一份再補預設值, 不動到 raw
    var errs = [];

    // 選填字串: 沒給補 '', 給了就必須是字串
    function optStr(o, k, where) {
      if (o[k] == null) { o[k] = ''; return; }
      if (typeof o[k] !== 'string') errs.push(where + ': ' + k + ' 必須是字串');
    }
    // 選填 boolean: 沒給補預設值
    function optBool(o, k, def, where) {
      if (o[k] == null) { o[k] = def; return; }
      if (typeof o[k] !== 'boolean') errs.push(where + ': ' + k + ' 必須是 true / false');
    }
    // 選填陣列: 沒給補 [], 給了就必須是陣列
    function optArr(o, k, where) {
      if (o[k] == null) { o[k] = []; return; }
      if (!Array.isArray(o[k])) { errs.push(where + ': ' + k + ' 必須是陣列'); o[k] = []; }
    }

    if (!isStr(d.title)) errs.push('缺少 title (非空字串)');
    if (!isStr(d.created_at)) errs.push('缺少 created_at (非空字串, 例 "12/17")');
    optStr(d, 'intro', '資料');
    if (!Array.isArray(d.questions) || !d.questions.length) {
      errs.push('questions 必須是至少 1 題的陣列');
      return { data: null, errors: errs };
    }

    if (d.questions.length > MAX_QUESTIONS) errs.push('questions 最多 ' + MAX_QUESTIONS + ' 題 (題目字母用 A-Z), 收到 ' + d.questions.length + ' 題');

    var ids = {};
    d.questions.forEach(function (q, i) {
      var w = 'questions[' + (i + 1) + ']';
      if (!isObj(q)) { errs.push(w + ': 必須是 object'); return; }
      if (!isStr(q.id)) errs.push(w + ': 缺少 id');
      else if (ids[q.id]) errs.push(w + ': id 重複: ' + q.id);
      else ids[q.id] = true;
      if (!isStr(q.title)) errs.push(w + ': 缺少 title');
      if (TYPES.indexOf(q.type) < 0) errs.push(w + ': type 必須是 ' + TYPES.join(' / ') + ', 收到 ' + JSON.stringify(q.type));
      optStr(q, 'body', w);
      optStr(q, 'note_placeholder', w);
      optBool(q, 'note', true, w);
      optArr(q, 'options', w);
      optArr(q, 'images', w);
      if (q.type === 'text' && q.options.length) errs.push(w + ': type=text 不可有 options');
      if ((q.type === 'single' || q.type === 'multi') && !q.options.length) errs.push(w + ': type=' + q.type + ' 至少要有 1 個 option');

      var vals = {};
      q.options.forEach(function (o, j) {
        var ow = w + '.options[' + (j + 1) + ']';
        if (!isObj(o)) { errs.push(ow + ': 必須是 object'); return; }
        if (!isStr(o.value)) errs.push(ow + ': 缺少 value');
        else if (vals[o.value]) errs.push(ow + ': value 重複: ' + o.value);
        else vals[o.value] = true;
        if (!isStr(o.label)) errs.push(ow + ': 缺少 label');
        optStr(o, 'description', ow);
        optBool(o, 'recommended', false, ow);
        if (o['default'] == null) o['default'] = '';
        if (['', 'yes', 'no'].indexOf(o['default']) < 0) errs.push(ow + ': default 必須是 "yes" 或 "no"');
        else if (o['default'] && q.type !== 'multi') errs.push(ow + ': default 只能用在 type=multi');
      });

      q.images.forEach(function (im, k) {
        var iw = w + '.images[' + (k + 1) + ']';
        if (!isObj(im)) { errs.push(iw + ': 必須是 object'); return; }
        if (!isStr(im.src)) errs.push(iw + ': 缺少 src');
        optStr(im, 'caption', iw);
      });
    });

    return { data: errs.length ? null : d, errors: errs };
  }

  DF.schema = { normalize: normalize };
})();
