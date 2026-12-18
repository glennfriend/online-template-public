// reply: 由資料與作答產生貼回給 agent 的回覆文字 (格式見 TECHNICAL.md "回覆文字格式")
// 對外: DF.reply.build(data, answers) -> string
//   純函式, 不碰 DOM. 選項代號用 DF.state.code
(function () {
  'use strict';
  var DF = window.DF = window.DF || {};

  var MV_TEXT = { yes: '要', no: '不要', '': '未選' };
  var INDENT = '\n      '; // 多行文字的續行縮排 6 格

  function fmt(o) { return o.value === o.label ? o.label : o.label + ' (' + o.value + ')'; }

  function build(data, answers) {
    if (!DF.state) throw new Error('reply 需要 js/state.js (選項代號)');
    var code = DF.state.code;
    var L = ['[decision-form] ' + data.title];
    data.questions.forEach(function (q, i) {
      var a = answers[i];
      var note = a.note.replace(/\s+$/, '');
      L.push((i + 1) + '. ' + q.title);
      if (q.type === 'text') {
        L.push('   回答: ' + (note ? note.replace(/\n/g, INDENT) : '未填'));
        return;
      }
      if (q.type === 'multi') {
        q.options.forEach(function (o, j) {
          L.push('   - ' + code(i, j) + ' ' + fmt(o) + ': ' + MV_TEXT[a.mv[j]]);
        });
      } else {
        L.push('   選擇: ' + (a.sel === null ? '未選' : code(i, a.sel) + ' ' + fmt(q.options[a.sel])));
      }
      if (note) L.push('   補充: ' + note.replace(/\n/g, INDENT));
    });
    return L.join('\n');
  }

  DF.reply = { build: build };
})();
