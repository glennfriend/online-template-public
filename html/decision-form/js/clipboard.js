// clipboard: 把文字複製到剪貼簿
// 對外: DF.clipboard.copy(text) -> Promise<boolean>, true = 成功
//   先用 navigator.clipboard, 不能用或被拒絕時改用 document.execCommand('copy')
(function () {
  'use strict';
  var DF = window.DF = window.DF || {};

  function execCopy(text) {
    var t = document.createElement('textarea');
    t.setAttribute('readonly', '');
    t.value = text;
    t.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(t);
    t.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(t);
    return ok;
  }

  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(
        function () { return true; },
        function () { return execCopy(text); }
      );
    }
    return Promise.resolve(execCopy(text));
  }

  DF.clipboard = { copy: copy };
})();
