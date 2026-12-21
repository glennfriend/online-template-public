// 來源 (慢堆疊): PHP-FPM slowlog 原始文字
//   一筆從 "[17-Dec-2026 10:00:01]  [pool www] pid 123" 開始, 接著 script_filename 與一串 "[0x...] fn() /path/file.php:12"
//   分組: 頂層函式 (第一個 frame) + 第一個 app 程式位置
//   app 程式位置: 有 --app-prefix 就是路徑以它開頭的第一個 frame (顯示時去掉前綴);
//   沒給就是路徑不含 /vendor/ 的第一個 frame. 找不到 -> location 為 null
//   slowlog 的時間沒有時區, 視為 --tz 的時間
'use strict';
const T = require('../time');

const RE_HEAD = /^\[(\d{2}-[A-Za-z]{3}-\d{4} \d{2}:\d{2}:\d{2})\]\s+\[pool [^\]]*\]\s+pid \d+/;
const RE_FRAME = /^\[0x[0-9a-fA-F]+\]\s+(.+?)\s+(\S+):(\d+)\s*$/;
const RE_SCRIPT = /^script_filename = /;

module.exports = {
  name: 'fpm-slowlog',
  kind: 'traces',
  defaultLabel: 'PHP-FPM 慢日誌',
  defaultNote: '依 PHP-FPM 堆疊的頂層函式與第一個 app 程式位置分組. slowlog 沒有請求 ID, 無法對應到特定 API',
  summary: 'PHP-FPM slowlog 原始文字',
  detect(sample) { return sample.some((l) => RE_HEAD.test(l)) && sample.some((l) => RE_FRAME.test(l)); },
  createReader(ctx) {
    const prefix = ctx.opts.appPrefix || '';
    const tz = ctx.opts.tzMin;
    let cur = null; // { head, date, frames: [] }

    function isApp(file) { return prefix ? file.startsWith(prefix) : !file.includes('/vendor/'); }
    function flush() {
      if (!cur) return;
      if (!cur.frames.length) ctx.invalid(cur.head, '這筆沒有堆疊');
      else {
        const app = cur.frames.find((f) => f.file !== 'unknown' && isApp(f.file));
        ctx.emit({
          date: cur.date,
          fn: cur.frames[0].fn,
          location: app ? app.file.slice(prefix.length) + ':' + app.line : null,
          count: 1
        });
      }
      cur = null;
    }

    return {
      push(line) {
        const h = RE_HEAD.exec(line);
        if (h) {
          flush();
          const t = T.parseTime(h[1], tz);
          cur = { head: line, date: isNaN(t) ? '' : T.dayKey(T.dayOfHour(T.hourIndex(t, tz))), frames: [] };
          return;
        }
        if (!cur) return ctx.invalid(line, '第一筆的開頭之前有其他內容');
        if (RE_SCRIPT.test(line)) return;
        const f = RE_FRAME.exec(line);
        if (f) { cur.frames.push({ fn: f[1], file: f[2], line: f[3] }); return; }
        return ctx.invalid(line, '認不得的行');
      },
      end() { flush(); }
    };
  }
};
