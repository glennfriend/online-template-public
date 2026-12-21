// reply: 由資料與作答產生貼回給 agent 的回覆文字 (格式見 TECHNICAL.md "回覆文字格式")
// 對外: DF.reply.build(data, answers) -> string
//   純函式, 不碰 DOM. 題目字母與選項編號用 DF.state (questionLetter, optionNumber)
(function () {
  'use strict';
  var DF = window.DF = window.DF || {};

  var MV_TEXT = { yes: '要', no: '不要' };
  var INDENT = '\n  '; // "- 補充: " 的續行縮排 2 格

  function build(data, answers) {
    if (!DF.state) throw new Error('reply 需要 js/state.js (題目字母與選項編號)');
    var qLetter = DF.state.questionLetter, optNo = DF.state.optionNumber;
    var L = ['[decision-form] ' + data.title];
    data.questions.forEach(function (q, i) {
      var a = answers[i];
      var note = a.note.replace(/\s+$/, '');
      var rows = [];
      if (q.type === 'multi') {
        q.options.forEach(function (o, j) {
          if (MV_TEXT[a.mv[j]]) rows.push('- ' + optNo(j) + ' ' + o.label + ': ' + MV_TEXT[a.mv[j]]);
        });
      } else if (q.type === 'single' && a.sel !== null) {
        rows.push('- ' + optNo(a.sel) + ' ' + q.options[a.sel].label);
      }
      if (note) {
        if (q.type !== 'text' && rows.length) rows.push('- 補充: ' + note.replace(/\n/g, INDENT));
        else rows.push(note);
      }
      if (!rows.length) return; // 完全沒作答的題目整題不列
      L.push(qLetter(i) + '. ' + q.title);
      rows.forEach(function (r) { L.push(r); });
    });
    return L.join('\n');
  }

  DF.reply = { build: build };
})();
