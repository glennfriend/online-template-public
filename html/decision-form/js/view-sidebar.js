// view-sidebar: 右欄. 建立日期, 已回答幾題, 題目清單, copy 按鈕, 未選提示, 回覆文字
// 對外: DF.viewSidebar.start({ data, state, jump }) -> { refresh() }
//   jump(q, o): 跳到左欄的題目或選項 (由 main 接到 view-questions.jumpTo)
//   refresh(): 更新進度與題目清單的已答標示 (main 在作答改變時呼叫)
// 相依: DF.reply (產生回覆), DF.clipboard (複製); 缺了就啟動失敗
// copy: 只有按下才依當下作答重新產生回覆與未選提示, 之後改作答不會自動更新
(function () {
  'use strict';
  var DF = window.DF = window.DF || {};

  var COPIED_MS = 1500;

  function $(id) {
    var n = document.getElementById(id);
    if (!n) throw new Error('index.html 缺少 #' + id);
    return n;
  }
  function el(tag, attrs, text) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text != null) n.textContent = text;
    return n;
  }

  function start(opts) {
    var data = opts.data, state = opts.state, jump = opts.jump;
    if (!DF.reply) throw new Error('js/reply.js 沒有載入或執行失敗');
    if (!DF.clipboard) throw new Error('js/clipboard.js 沒有載入或執行失敗');
    var side = $('df-side'), toc = $('df-toc'), progress = $('df-progress'), btn = $('df-copy');
    var result = $('df-result'), warn = $('df-warn'), status = $('df-status'), reply = $('df-reply');

    $('df-created').textContent = '建立於 ' + data.created_at;
    data.questions.forEach(function (q, i) {
      var li = el('li');
      var b = el('button', { type: 'button', 'data-q': i });
      b.appendChild(el('span', { 'class': 'tnum' }, DF.state.questionLetter(i)));
      b.appendChild(el('span', { 'class': 'ttext' }, q.title));
      li.appendChild(b);
      toc.appendChild(li);
    });

    function refresh() {
      [].forEach.call(toc.children, function (li, i) { li.className = state.isAnswered(i) ? 'done' : ''; });
      var p = state.progress();
      progress.textContent = '已回答 ' + p.done + ' / ' + p.total + ' 題';
    }

    // 未選提示: "第 A3, B 個選項未選擇", 每個編號是一顆可點的按鈕
    function renderWarn(refs) {
      warn.textContent = '';
      warn.hidden = !refs.length;
      if (!refs.length) return;
      warn.appendChild(document.createTextNode('第 '));
      refs.forEach(function (r, k) {
        if (k) warn.appendChild(document.createTextNode(', '));
        var attrs = { type: 'button', 'data-q': r.q };
        if (r.o != null) attrs['data-o'] = r.o;
        warn.appendChild(el('button', attrs, r.label));
      });
      warn.appendChild(document.createTextNode(' 個選項未選擇'));
    }

    var copiedTimer = null;
    function onCopy() {
      reply.value = DF.reply.build(data, state.answers());
      renderWarn(state.unanswered());
      result.classList.add('show');
      DF.clipboard.copy(reply.value).then(function (ok) {
        if (ok) {
          status.hidden = true;
          btn.textContent = 'copied';
          btn.classList.add('copied');
          clearTimeout(copiedTimer);
          copiedTimer = setTimeout(function () { btn.textContent = 'copy'; btn.classList.remove('copied'); }, COPIED_MS);
        } else {
          status.textContent = '自動複製失敗, 請手動複製下方文字 (已全選, 按 Ctrl+C)';
          status.hidden = false;
          reply.focus();
          reply.select();
        }
      });
    }

    // 題目清單與未選提示的按鈕都帶 data-q (與 data-o), 點了跳到左欄對應位置
    side.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-q]');
      if (!b) return;
      jump(+b.getAttribute('data-q'), b.hasAttribute('data-o') ? +b.getAttribute('data-o') : null);
    });
    btn.addEventListener('click', onCopy);

    refresh();
    return { refresh: refresh };
  }

  DF.viewSidebar = { start: start };
})();
