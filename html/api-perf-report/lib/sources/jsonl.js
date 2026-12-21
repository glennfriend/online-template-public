// 來源: 逐筆請求 JSONL (一行一個 JSON). Nginx JSON log, ELK / Datadog 匯出, 應用程式 log 都走這裡
//   欄位名用 lib/fields.js 的別名表對應, --field key=欄位 覆寫. 巢狀欄位用點連接 (例 http.status_code)
'use strict';
const F = require('../fields');
const R = require('./record-fields');

function parseSample(sample) {
  const objs = [];
  for (const l of sample) {
    try { const o = JSON.parse(l); if (o && typeof o === 'object' && !Array.isArray(o)) objs.push(o); } catch (e) { /* 判斷用, 略過 */ }
  }
  return objs;
}

module.exports = {
  name: 'jsonl',
  kind: 'records',
  summary: '逐筆請求 JSONL: Nginx JSON log, ELK / Datadog / 應用程式 log 匯出 (欄位名自動對應)',
  detect(sample) {
    const objs = parseSample(sample);
    if (!objs.length || objs.length < sample.length * 0.8) return false;
    return R.looksLikeRecords((name) => objs.some((o) => F.hasPath(o, name)));
  },
  createReader(ctx) {
    const objs = parseSample(ctx.sample);
    const has = (name) => objs.some((o) => F.hasPath(o, name));
    const f = R.resolveRecordFields(has, ctx.opts);
    const tz = ctx.opts.tzMin;
    return {
      note: R.describe(f),
      push(line) {
        let o;
        try { o = JSON.parse(line); } catch (e) { return ctx.invalid(line, '不是合法 JSON'); }
        if (!o || typeof o !== 'object') return ctx.invalid(line, '不是 JSON object');
        const rec = R.toRecord((name) => F.getValue(o, name), f, tz);
        if (typeof rec === 'string') return ctx.invalid(line, rec);
        ctx.emit(rec, line);
      },
      end() {}
    };
  }
};
