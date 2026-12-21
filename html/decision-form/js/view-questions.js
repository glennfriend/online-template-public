// view-questions: 左欄, 畫出 intro 與每一題, 把點選 / 輸入轉成 state 的操作
// 對外: DF.viewQuestions.start({ root, data, state }) -> { refresh(i), jumpTo(q, o) }
//   refresh(i): 把第 i 題的作答投影到畫面 (main 在作答改變時呼叫)
//   jumpTo(q, o): 平滑捲到第 q 題 (o 不是 null 時捲到該選項那一列) 並閃一下黃框
// DOM id: 題目 df-q-{題號}, multi 選項列 df-q-{題號}-{選項序號}, 都從 1 開始
// 文字一律走 textContent; 只有 intro 與 body 是可信 HTML, 原樣插入
(function () {
  'use strict';
  var DF = window.DF = window.DF || {};

  function el(tag, attrs, text) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text != null) n.textContent = text;
    return n;
  }
  function trustedHtml(tag, cls, html) {
    var n = el(tag, { 'class': cls });
    n.innerHTML = html;
    return n;
  }

  function qId(i) { return 'df-q-' + (i + 1); }
  function oId(i, j) { return 'df-q-' + (i + 1) + '-' + (j + 1); }

  // 圖片載不到時, 在圖下方照實寫出路徑 (data URI 太長只顯示開頭)
  function imageFailed(img, src) {
    var shown = src.length > 80 ? src.slice(0, 80) + '...' : src;
    img.parentNode.insertBefore(el('p', { 'class': 'img-error', role: 'alert' }, '圖片載入失敗: ' + shown), img.nextSibling);
    console.error('圖片載入失敗:', src);
  }

  function renderLabel(o, prefix) {
    var box = el('span', { 'class': 'otext' });
    var lab = el('span', { 'class': 'lab' });
    lab.appendChild(el('span', { 'class': 'onum' }, prefix));
    lab.appendChild(document.createTextNode(o.label));
    if (o.recommended) lab.appendChild(el('span', { 'class': 'badge' }, '建議'));
    box.appendChild(lab);
    if (o.description) box.appendChild(el('span', { 'class': 'desc' }, o.description));
    return box;
  }

  function renderQuestion(q, i) {
    var optNo = DF.state.optionNumber;
    var card = el('section', { 'class': 'card', id: qId(i), 'data-qtype': q.type });
    var h = el('h2');
    h.appendChild(el('span', { 'class': 'num' }, DF.state.questionLetter(i)));
    h.appendChild(el('span', { 'class': 'qt' }, q.title));
    card.appendChild(h);
    if (q.body) card.appendChild(trustedHtml('div', 'body', q.body));
    q.images.forEach(function (im) {
      var fig = el('figure');
      var img = el('img', { alt: im.caption || '圖片', loading: 'lazy' });
      img.addEventListener('error', function () { imageFailed(img, im.src); });
      img.src = im.src; // 先掛 error 再設 src, 才不會漏掉載入失敗
      fig.appendChild(img);
      if (im.caption) fig.appendChild(el('figcaption', null, im.caption));
      card.appendChild(fig);
    });
    if (q.type !== 'text') {
      var opts = el('div', { 'class': 'opts' });
      q.options.forEach(function (o, j) {
        if (q.type === 'single') {
          // 整列是一顆切換按鈕, 再點一次取消
          var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': 'false', 'data-q': i, 'data-o': j });
          b.appendChild(el('span', { 'class': 'dot', 'aria-hidden': 'true' }));
          b.appendChild(renderLabel(o, String(optNo(j))));
          opts.appendChild(b);
          return;
        }
        // multi: 每列右側 要 / 不要 兩顆切換按鈕, 點已選中的那顆取消
        var row = el('div', { 'class': 'mrow', id: oId(i, j) });
        row.appendChild(renderLabel(o, String(optNo(j))));
        var seg = el('div', { 'class': 'seg', role: 'group', 'aria-label': o.label });
        [['yes', '要'], ['no', '不要']].forEach(function (p) {
          seg.appendChild(el('button', { type: 'button', 'class': p[0], 'aria-pressed': 'false', 'data-q': i, 'data-o': j, 'data-v': p[0] }, p[1]));
        });
        row.appendChild(seg);
        opts.appendChild(row);
      });
      card.appendChild(opts);
    }
    if (q.note || q.type === 'text') {
      var ph = q.note_placeholder || (q.type === 'text' ? '輸入你的回答' : '補充說明 (選填)');
      card.appendChild(el('textarea', { 'class': 'note', rows: '3', placeholder: ph, 'data-q': i, 'aria-label': ph }));
    }
    return card;
  }

  function start(opts) {
    var root = opts.root, data = opts.data, state = opts.state;
    if (!root) throw new Error('找不到左欄容器');

    if (data.intro) root.appendChild(trustedHtml('div', 'intro', data.intro));
    data.questions.forEach(function (q, i) { root.appendChild(renderQuestion(q, i)); });

    function refresh(i) {
      var q = data.questions[i], a = state.answers()[i], card = document.getElementById(qId(i));
      if (q.type === 'single') {
        [].forEach.call(card.querySelectorAll('.opt'), function (b) {
          b.setAttribute('aria-pressed', String(a.sel === +b.getAttribute('data-o')));
        });
      }
      if (q.type === 'multi') {
        [].forEach.call(card.querySelectorAll('.seg button'), function (b) {
          b.setAttribute('aria-pressed', String(a.mv[+b.getAttribute('data-o')] === b.getAttribute('data-v')));
        });
        a.mv.forEach(function (v, j) { document.getElementById(oId(i, j)).classList.toggle('picked', v !== ''); });
      }
      var n = card.querySelector('textarea.note');
      if (n && n.value !== a.note) n.value = a.note;
    }

    function jumpTo(q, o) {
      var t = document.getElementById(o == null ? qId(q) : oId(q, o));
      if (!t) return;
      t.scrollIntoView({ behavior: 'smooth', block: o == null ? 'start' : 'center' });
      t.classList.remove('flash');
      void t.offsetWidth; // 重新觸發動畫
      t.classList.add('flash');
    }

    root.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-q]');
      if (!b) return;
      var i = +b.getAttribute('data-q'), j = +b.getAttribute('data-o');
      if (b.hasAttribute('data-v')) state.toggleMulti(i, j, b.getAttribute('data-v'));
      else state.toggleSingle(i, j);
    });
    root.addEventListener('input', function (e) {
      if (e.target.matches('textarea.note')) state.setNote(+e.target.getAttribute('data-q'), e.target.value);
    });

    data.questions.forEach(function (q, i) { refresh(i); });
    return { refresh: refresh, jumpTo: jumpTo };
  }

  DF.viewQuestions = { start: start };
})();
