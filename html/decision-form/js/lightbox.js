// lightbox: 點左欄的圖放大, 點任何地方或按 Esc 關閉 (可拔: 拿掉這個檔, 圖就只是一般的圖)
// 對外: DF.lightbox.start({ root }) -> 無回傳
//   root: 要監聽圖片點擊的容器 (左欄). 自己建立放大用的 #df-overlay
//   啟動後在 body 加上 class df-lightbox, 讓 css 把圖片游標改成放大鏡
(function () {
  'use strict';
  var DF = window.DF = window.DF || {};

  function start(opts) {
    var root = opts.root;
    if (!root) throw new Error('找不到圖片所在的容器');
    var overlay = document.createElement('div');
    overlay.id = 'df-overlay';
    var big = document.createElement('img');
    big.alt = '';
    overlay.appendChild(big);
    document.body.appendChild(overlay);

    function close() { overlay.classList.remove('show'); }
    root.addEventListener('click', function (e) {
      var img = e.target.closest('figure img');
      if (!img) return;
      big.src = img.src;
      overlay.classList.add('show');
    });
    overlay.addEventListener('click', close);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    document.body.classList.add('df-lightbox');
  }

  DF.lightbox = { start: start };
})();
