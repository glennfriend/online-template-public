#!/usr/bin/env node
// API 效能分析報表: 來源資料 -> 標準資料格式 -> 單一 html
// 用法見 README.md, 或 node build.js --help
// 相依: Node.js 18 以上, 不需安裝套件. 只寫入 --out 與 --out-data 指定的檔案; 出錯時一個檔都不寫
'use strict';
const path = require('path');
const A = require('./lib/args');
const { convert, ConvertError, formatList } = require('./lib/convert');
const H = require('./lib/html');
const S = require('./lib/sources');
const { writeAll, OutputError } = require('./lib/output');

function fmt(n) { return Number(n).toLocaleString('en-US'); }

function summaryText(report, outs) {
  const lines = ['格式: ' + report.inputFormat + (report.traceFormat ? ', 慢堆疊: ' + report.traceFormat : '')];
  if (report.inputFormat !== 'canonical') {
    const total = report.included + report.excluded + report.invalid;
    lines.push('讀取 ' + fmt(report.lines) + ' 行; 納入 ' + fmt(report.included) + ' 筆, 排除 ' + fmt(report.excluded) + ' 筆, 解析失敗 ' + fmt(report.invalid) + ' 筆' +
      (total ? ' (' + (report.invalid / total * 100).toFixed(2) + '%)' : ''));
    lines.push('API 數: ' + fmt(report.routes) + ', 時間範圍: ' + (report.span ? report.span.join(' ~ ') + ' ' + report.timezone : '來源沒有'));
    if (report.invalid) {
      lines.push('解析失敗的前幾筆:');
      report.invalidSamples.forEach((s) => lines.push('  [' + s.file + '] ' + s.reason + ': ' + s.raw.slice(0, 160)));
    }
    if (report.traces) {
      const t = report.traces;
      lines.push('慢堆疊: ' + fmt(t.items) + ' 筆, ' + fmt(t.groups) + ' 組, 解析失敗 ' + fmt(t.invalid) + ' 行' + (t.unmatched ? ', ' + fmt(t.unmatched) + ' 筆的日期不在請求資料內 (只算進全部日期)' : ''));
    }
  }
  outs.forEach((f) => lines.push('輸出: ' + path.resolve(f)));
  return lines.join('\n');
}

// 主流程. 成功回傳 { report, data, text }; 失敗丟 UsageError / ConvertError / HtmlError / OutputError
async function run(argv) {
  const o = A.parseArgs(argv);
  if (o.help) return { text: A.HELP };
  if (o.listFormats) return { text: '--format (輸入):\n' + formatList(S.INPUT) + '\n--traces-format (慢堆疊):\n' + formatList(S.TRACES) };
  A.checkJob(o);

  const { data, report } = await convert(o);
  const errors = H.validate(data);
  if (errors.length) {
    throw new ConvertError((report.inputFormat === 'canonical' ? '標準資料檔格式錯誤' : '產出的資料沒通過檢查 (轉換器的 bug, 請回報)') + ':\n  - ' + errors.slice(0, 30).join('\n  - '));
  }
  const files = [];
  if (o.out) files.push([o.out, H.assemble(data)]);
  if (o.outData) files.push([o.outData, /\.json$/i.test(o.outData) ? H.pretty(data) + '\n' : H.dataJs(data, true)]);
  writeAll(files);
  return { report, data, text: summaryText(report, files.map((f) => f[0])) };
}

const KNOWN = [A.UsageError, ConvertError, H.HtmlError, OutputError];

if (require.main === module) {
  run(process.argv.slice(2)).then(
    (r) => { console.log(r.text); },
    (e) => {
      if (KNOWN.some((C) => e instanceof C)) {
        process.stderr.write('build: ' + e.message + '\n');
        process.exit(e instanceof A.UsageError ? 2 : 1);
      }
      process.stderr.write('build: 非預期的錯誤 (請回報)\n' + (e && e.stack || e) + '\n');
      process.exit(1);
    }
  );
}

module.exports = { run, parseArgs: A.parseArgs, UsageError: A.UsageError };
