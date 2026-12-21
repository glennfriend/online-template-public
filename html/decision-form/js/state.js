// state: 作答狀態 (唯一真相), 畫面只是它的投影
// 對外:
//   DF.state.questionLetter(i)   -> 題目字母 (大寫 A-Z, 最多 26 題), 畫面題號與回覆用, 例 questionLetter(1) = "B"
//   DF.state.optionNumber(j)     -> 選項編號 (從 1 開始的數字), 畫面上選項前顯示的, 例 optionNumber(0) = 1
//   DF.state.code(i, j)          -> 選項代號, 題目字母 + 選項編號, 未選提示用, 例 code(0, 2) = "A3"
//   DF.state.create(data, saved) -> store. saved 是先前存下的 answers (可為 null), 形狀不對的題目就不還原
// store:
//   answers()            -> 目前作答的複本 [{ sel, mv, note }]
//   toggleSingle(i, j)   single: 點已選中的就取消, 否則改選它
//   toggleMulti(i, j, v) multi: v 是 'yes' | 'no', 點已選中的就取消
//   setNote(i, text)     補充欄 / text 題的文字
//   isAnswered(i), progress() -> { done, total }
//   unanswered()         -> [{ label, q, o }] single 未選列題目字母 (o = null), multi 每個未選選項列代號, text 不列
//   subscribe(fn)        每次作答改變呼叫 fn(i), i 是改變的題目序號
// 純邏輯, 不碰 DOM
(function () {
  'use strict';
  var DF = window.DF = window.DF || {};

  var MV = ['', 'yes', 'no'];

  function questionLetter(i) { return String.fromCharCode(65 + i); }
  function optionNumber(j) { return j + 1; }
  function code(i, j) { return questionLetter(i) + optionNumber(j); }

  // answers[i] = { sel: 選項序號 | null (single), mv: ['yes'|'no'|'' ...] (multi), note: '' }
  function emptyAnswers(data) {
    return data.questions.map(function (q) {
      return {
        sel: null,
        mv: q.type === 'multi' ? q.options.map(function (o) { return o['default']; }) : [],
        note: ''
      };
    });
  }

  // 逐題檢查 saved 的形狀, 對得上才採用; 對不上的題目維持空白 (或 multi 的 default)
  function restore(data, saved) {
    var base = emptyAnswers(data);
    if (!Array.isArray(saved) || saved.length !== base.length) return base;
    return base.map(function (a, i) {
      var st = saved[i], q = data.questions[i];
      if (!st || typeof st !== 'object') return a;
      if (q.type === 'single' && (st.sel === null || (typeof st.sel === 'number' && q.options[st.sel]))) a.sel = st.sel;
      if (q.type === 'multi' && Array.isArray(st.mv) && st.mv.length === q.options.length &&
          st.mv.every(function (v) { return MV.indexOf(v) >= 0; })) a.mv = st.mv.slice();
      if (typeof st.note === 'string') a.note = st.note;
      return a;
    });
  }

  function copyAnswers(list) {
    return list.map(function (a) { return { sel: a.sel, mv: a.mv.slice(), note: a.note }; });
  }

  function create(data, saved) {
    var answers = restore(data, saved);
    var listeners = [];

    function changed(i) { listeners.forEach(function (fn) { fn(i); }); }

    function isAnswered(i) {
      var q = data.questions[i], a = answers[i];
      if (q.type === 'single') return a.sel !== null;
      if (q.type === 'multi') return a.mv.every(function (v) { return v !== ''; });
      return a.note.trim() !== '';
    }

    return {
      answers: function () { return copyAnswers(answers); },
      toggleSingle: function (i, j) {
        answers[i].sel = answers[i].sel === j ? null : j;
        changed(i);
      },
      toggleMulti: function (i, j, v) {
        if (v !== 'yes' && v !== 'no') throw new Error('toggleMulti: v 必須是 yes / no, 收到 ' + JSON.stringify(v));
        answers[i].mv[j] = answers[i].mv[j] === v ? '' : v;
        changed(i);
      },
      setNote: function (i, text) {
        answers[i].note = String(text);
        changed(i);
      },
      isAnswered: isAnswered,
      progress: function () {
        var done = 0;
        data.questions.forEach(function (q, i) { if (isAnswered(i)) done++; });
        return { done: done, total: data.questions.length };
      },
      unanswered: function () {
        var refs = [];
        data.questions.forEach(function (q, i) {
          if (q.type === 'single' && answers[i].sel === null) refs.push({ label: questionLetter(i), q: i, o: null });
          if (q.type === 'multi') answers[i].mv.forEach(function (v, j) {
            if (!v) refs.push({ label: code(i, j), q: i, o: j });
          });
        });
        return refs;
      },
      subscribe: function (fn) { listeners.push(fn); }
    };
  }

  DF.state = { questionLetter: questionLetter, optionNumber: optionNumber, code: code, create: create };
})();
