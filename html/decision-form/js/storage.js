// storage: 作答暫存在瀏覽器 localStorage, 重新整理後還原 (可拔: 拿掉這個檔, 頁面會提示 "作答不會暫存")
// 對外: DF.storage.open(key) -> { load(), save(value) }
//   open: localStorage 不能用就丟錯 (例如隱私模式, 或瀏覽器關掉儲存)
//   load: 回傳先前存的值, 沒存過回 null; 內容壞掉就丟錯
//   save: 寫入失敗就丟錯 (例如空間滿了)
(function () {
  'use strict';
  var DF = window.DF = window.DF || {};

  function open(key) {
    var ls = window.localStorage; // 被瀏覽器禁用時, 讀這個屬性本身就會丟錯
    if (!ls) throw new Error('瀏覽器沒有 localStorage');
    var probe = key + ':probe';
    ls.setItem(probe, '1');
    ls.removeItem(probe);

    return {
      load: function () {
        var s = ls.getItem(key);
        if (s === null) return null;
        try { return JSON.parse(s); }
        catch (e) { throw new Error('暫存的作答不是合法 JSON, 已從空白開始: ' + e.message); }
      },
      save: function (value) { ls.setItem(key, JSON.stringify(value)); }
    };
  }

  DF.storage = { open: open };
})();
