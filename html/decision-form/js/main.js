// main: 組裝所有模組. 只負責接線與錯誤呈現, 不含畫面或作答邏輯
//   核心 (schema, state, view-questions) 或資料有問題: 頁面最上方紅框列出原因, 不畫表單
//   其他模組各自啟動, 壞了就在 #df-issues 寫 "模組 X 啟動失敗: 原因", 其餘照常
//   可拔模組 (storage, lightbox) 的 script 標籤拿掉: 頁面照常; storage 拿掉會提示作答不會暫存
(function () {
  'use strict';
  var DF = window.DF = window.DF || {};

  var FILES = {
    schema: 'js/schema.js',
    state: 'js/state.js',
    viewQuestions: 'js/view-questions.js',
    viewSidebar: 'js/view-sidebar.js',
    storage: 'js/storage.js',
    lightbox: 'js/lightbox.js'
  };
  var CORE = ['schema', 'state', 'viewQuestions'];
  var NO_SAVE = '作答不會暫存, 重新整理後會不見: ';

  function $(id) { return document.getElementById(id); }
  function label(name) { return FILES[name].replace(/^js\//, '').replace(/\.js$/, ''); }
  function hasTag(name) { return !!document.querySelector('script[src$="' + FILES[name] + '"]'); }

  // 模組沒出現在 DF 上的原因: script 標籤在但沒執行成功, 或根本沒有標籤
  function missingReason(name) {
    return hasTag(name)
      ? FILES[name] + ' 沒有載入或執行失敗 (詳情看 console)'
      : 'index.html 沒有載入 ' + FILES[name];
  }

  // 致命錯誤: 紅框, 表單不顯示
  function fatal(title, items) {
    var box = $('df-error');
    box.textContent = '';
    box.appendChild(document.createElement('strong')).textContent = title;
    if (items && items.length) {
      var ul = box.appendChild(document.createElement('ul'));
      items.forEach(function (m) { ul.appendChild(document.createElement('li')).textContent = m; });
    }
    box.classList.add('show');
    $('df-layout').hidden = true;
    console.error(title, items || '');
  }

  // 非致命: 黃框逐行列出, 表單照常
  function report(msg, level) {
    var box = $('df-issues');
    box.querySelector('ul').appendChild(document.createElement('li')).textContent = msg;
    box.hidden = false;
    console[level || 'error'](msg);
  }

  // 作答改變時呼叫各模組; 某個模組丟錯只報一次, 不影響其他模組
  function guard(name, fn) {
    var reported = false;
    return function (i) {
      try { fn(i); }
      catch (e) {
        if (!reported) report('模組 ' + name + ' 執行錯誤: ' + e.message);
        reported = true;
        console.error(e);
      }
    };
  }

  // 非核心模組: 沒載入或啟動丟錯都只報這個模組
  function startModule(name, optional, run) {
    if (!DF[name]) {
      if (!(optional && !hasTag(name))) report('模組 ' + label(name) + ' 啟動失敗: ' + missingReason(name));
      return;
    }
    try { run(); }
    catch (e) {
      report('模組 ' + label(name) + ' 啟動失敗: ' + e.message);
      console.error(e);
    }
  }

  // storage 可拔; 回傳 { store, saved }, 不能用時照實提示
  function openStorage(key) {
    var out = { store: null, saved: null };
    if (!DF.storage) { report(NO_SAVE + missingReason('storage'), 'warn'); return out; }
    try { out.store = DF.storage.open(key); }
    catch (e) { report(NO_SAVE + 'localStorage 無法使用 (' + e.message + ')', 'warn'); return out; }
    try { out.saved = out.store.load(); }
    catch (e) { report(e.message, 'warn'); }
    return out;
  }

  function boot() {
    var missing = CORE.filter(function (n) { return !DF[n]; });
    if (missing.length) return fatal('必要的程式沒有載入, 頁面無法啟動:', missing.map(missingReason));
    if (typeof window.DECISION_FORM_DATA === 'undefined') {
      return fatal('沒有資料: data.js 沒有載入, 或沒有定義 window.DECISION_FORM_DATA (語法錯誤會寫在 console)');
    }
    var r = DF.schema.normalize(window.DECISION_FORM_DATA);
    if (r.errors.length) return fatal('data.js 有錯, 請修正後重新整理:', r.errors);
    var data = r.data;

    // 核心: 失敗就停
    var state, questions;
    try {
      document.title = data.title;
      $('df-title').textContent = data.title;
      var storage = openStorage('decision-form:' + data.title);
      state = DF.state.create(data, storage.saved);
      questions = DF.viewQuestions.start({ root: $('df-main'), data: data, state: state });
      state.subscribe(guard('view-questions', questions.refresh));
      if (storage.store) state.subscribe(guard('storage', function () { storage.store.save(state.answers()); }));
      $('df-layout').hidden = false;
    } catch (e) {
      console.error(e);
      return fatal('頁面啟動失敗: ' + e.message);
    }

    // 其他模組: 各自啟動, 互不影響
    startModule('viewSidebar', false, function () {
      var side = DF.viewSidebar.start({ data: data, state: state, jump: questions.jumpTo });
      state.subscribe(guard('view-sidebar', side.refresh));
    });
    startModule('lightbox', true, function () {
      DF.lightbox.start({ root: $('df-main') });
    });
  }

  boot();
})();
