// 來源: 逐筆請求 CSV / TSV (第一行是表頭). ELK / Datadog / Grafana 的表格匯出
//   欄位對應規則與 jsonl 相同 (lib/fields.js 別名表, --field 覆寫). 分隔符號預設看表頭判斷, --csv-delimiter 可指定
'use strict';
const F = require('../fields');
const C = require('../csv');
const R = require('./record-fields');

function header(line, opts) {
  const delim = opts.csvDelimiter || C.detectDelimiter(line);
  const cols = C.splitRow(line, delim);
  return { delim, cols: cols ? cols.map((c) => c.trim()) : [] };
}

module.exports = {
  name: 'csv',
  kind: 'records',
  summary: '逐筆請求 CSV / TSV (第一行是表頭, 欄位名自動對應)',
  detect(sample) {
    if (!sample.length || sample[0].trim().startsWith('{')) return false;
    const { cols } = header(sample[0], {});
    if (cols.length < 3) return false;
    return R.looksLikeRecords((n) => cols.includes(n));
  },
  createReader(ctx) {
    let parser = null;
    let cols = null;
    let f = null;
    let pos = null;
    const tz = ctx.opts.tzMin;
    return {
      push(line) {
        if (!parser) {
          const h = header(line, ctx.opts);
          cols = h.cols;
          pos = new Map(cols.map((c, i) => [c, i]));
          parser = C.createCsvParser(h.delim);
          f = R.resolveRecordFields((n) => cols.includes(n), ctx.opts);
          this.note = R.describe(f);
          return;
        }
        if (!line.trim() && parser.leftover() === null) return;
        const row = parser.push(line);
        if (!row) return; // 引號內換行, 等下一行
        if (row.length !== cols.length) return ctx.invalid(line, '欄位數 ' + row.length + ' 與表頭 ' + cols.length + ' 不同');
        const rec = R.toRecord((name) => row[pos.get(name)], f, tz);
        if (typeof rec === 'string') return ctx.invalid(line, rec);
        ctx.emit(rec, line);
      },
      end() {
        if (parser && parser.leftover() !== null) ctx.invalid(parser.leftover().slice(0, 200), '檔案結尾的引號沒有關');
      }
    };
  }
};
