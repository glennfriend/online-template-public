// 來源: 標準資料檔本身 (data.js 或 .json). 不轉換, 只檢查後直接用
'use strict';
const vm = require('vm');

const RE_JS = /^\s*window\.API_PERF_DATA\s*=/;

module.exports = {
  name: 'canonical',
  kind: 'canonical',
  summary: '標準資料檔 (data.js: window.API_PERF_DATA = {...}; 或同內容的 .json)',
  detect(sample) {
    if (!sample.length) return false;
    if (RE_JS.test(sample[0])) return true;
    const head = sample.join('\n');
    return /^\s*\{/.test(head) && /"views"\s*:/.test(head) && /"meta"\s*:/.test(head);
  },
  // 整個檔的文字 -> raw object (還沒檢查). 失敗丟 Error
  parse(text) {
    if (RE_JS.test(text)) {
      const ctx = vm.createContext({ window: {} });
      vm.runInContext(text, ctx, { filename: 'data.js', timeout: 10000 });
      if (ctx.window.API_PERF_DATA === undefined) throw new Error('沒有定義 window.API_PERF_DATA');
      return JSON.parse(JSON.stringify(ctx.window.API_PERF_DATA));
    }
    return JSON.parse(text);
  }
};
