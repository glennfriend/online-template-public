// 寫輸出檔: 全部成功或全部不寫
//   先把每個檔寫成同目錄的暫存檔, 都寫成功才逐一改名成正式檔名 (同目錄改名不會只寫一半)
//   寫暫存檔失敗: 刪掉已寫的暫存檔, 正式檔一個都沒動
//   改名失敗 (很少見, 例 目標是目錄): 錯誤訊息講明哪些正式檔已經換成新內容
'use strict';
const fs = require('fs');

class OutputError extends Error {}

// files: [[路徑, 內容], ...]
function writeAll(files) {
  const tmps = [];
  const cleanup = () => tmps.forEach(([t]) => fs.rmSync(t, { force: true }));
  for (const [file, text] of files) {
    const tmp = file + '.tmp-' + process.pid;
    try { fs.writeFileSync(tmp, text); }
    catch (e) { cleanup(); throw new OutputError('寫不出輸出檔: ' + file + ' (' + e.code + '). 沒有寫入任何輸出檔'); }
    tmps.push([tmp, file]);
  }
  const done = [];
  while (tmps.length) {
    const [tmp, file] = tmps[0];
    try { fs.renameSync(tmp, file); }
    catch (e) {
      cleanup();
      throw new OutputError('寫不出輸出檔: ' + file + ' (' + e.code + '). 已寫入: ' + (done.length ? done.join(', ') : '無'));
    }
    tmps.shift();
    done.push(file);
  }
}

module.exports = { writeAll, OutputError };
