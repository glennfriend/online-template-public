// 來源 (慢堆疊): 已彙總的表格. traces-csv 與 traces-json 兩個格式名共用這個檔
//   欄位: 函式 (fn), 程式位置 (location, 可空), 筆數 (count), 日期 (date, 選填 YYYY-MM-DD)
'use strict';
const F = require('../fields');
const TR = require('./table-rows');

const KEYS = Object.keys(F.TRACE_ALIASES);
const names = (key) => F.TRACE_ALIASES[key];

function make(kind) {
  return {
    name: 'traces-' + kind,
    kind: 'traces',
    defaultLabel: '慢堆疊',
    defaultNote: '',
    summary: '已彙總的慢堆疊, ' + (kind === 'csv' ? 'CSV / TSV' : 'JSON 陣列或 JSONL') + ' (函式, 程式位置, 筆數)',
    detect(sample) {
      if (TR.kindOf(sample) !== kind) return false;
      const cols = TR.sampleColumns(sample, kind);
      return names('fn').some((n) => cols.includes(n)) && names('count').some((n) => cols.includes(n));
    },
    createReader(ctx) {
      const lines = [];
      return {
        keepBlank: true,
        push(line) { lines.push(line); },
        end() {
          const { rows, errors } = TR.parseRows(lines.join('\n'), kind, ctx.opts);
          errors.forEach((e) => ctx.invalid(e.raw, e.reason));
          if (!rows.length) return;
          const cols = new Set();
          rows.forEach((r) => Object.keys(r.obj).forEach((k) => cols.add(k)));
          const overrides = F.parseFieldFlags(ctx.opts.traceFieldList, KEYS);
          const { map } = F.resolve(F.TRACE_ALIASES, (n) => cols.has(n), overrides, [], null);
          if (!map.fn || !map.count) throw new F.FieldError('慢堆疊找不到必要欄位: 函式 (fn) 與筆數 (count)');
          for (const r of rows) {
            const get = (n) => F.getValue(r.obj, n);
            const fn = get(map.fn);
            const count = F.toInt(get(map.count));
            if (typeof fn !== 'string' || !fn.trim()) { ctx.invalid(r.raw, '沒有函式'); continue; }
            if (!(count >= 0)) { ctx.invalid(r.raw, '筆數認不得'); continue; }
            const loc = map.location ? get(map.location) : null;
            let date = '';
            if (map.date) {
              date = String(get(map.date) || '');
              if (!/^\d{4}-\d{2}-\d{2}/.test(date)) { ctx.invalid(r.raw, '日期必須是 YYYY-MM-DD'); continue; }
              date = date.slice(0, 10);
            }
            ctx.emit({ date, fn: fn.trim(), location: loc == null || loc === '' ? null : String(loc), count });
          }
        }
      };
    }
  };
}

module.exports = { csv: make('csv'), json: make('json') };
