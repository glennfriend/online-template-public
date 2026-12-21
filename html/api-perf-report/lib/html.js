// 檢查標準資料 (用頁面同一份 js/schema.js), 組成單一 html: css, js, 資料全部內嵌
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const TEMPLATE = path.join(__dirname, '..');

class HtmlError extends Error {}

function read(file) {
  try { return fs.readFileSync(file, 'utf8'); }
  catch (e) { throw new HtmlError('範本檔讀不到: ' + file + ' (' + e.code + ')'); }
}

// raw -> errors 陣列 (空 = 合法)
function validate(raw) {
  const ctx = vm.createContext({});
  ctx.window = ctx;
  vm.runInContext(read(path.join(TEMPLATE, 'js/schema.js')), ctx, { filename: 'js/schema.js' });
  return Array.from(ctx.AP.schema.normalize(raw).errors);
}

// 放進 <script> 的內容不可出現 </script 或 <!--
function safeScript(code) { return code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--'); }

// 好讀的 JSON: 只含基本值 (或一層小 object) 的 object / 陣列寫成一行, 其他照層次縮排
function pretty(v, indent) {
  indent = indent || '';
  const flat = (x) => x === null || typeof x !== 'object' || Object.values(x).every((y) => y === null || typeof y !== 'object');
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  const entries = Array.isArray(v) ? v : Object.keys(v);
  if (!entries.length) return Array.isArray(v) ? '[]' : '{}';
  if (Object.values(v).every(flat) && JSON.stringify(v).length <= 400) return JSON.stringify(v);
  const next = indent + '  ';
  if (Array.isArray(v)) return '[\n' + v.map((x) => next + pretty(x, next)).join(',\n') + '\n' + indent + ']';
  return '{\n' + Object.keys(v).map((k) => next + JSON.stringify(k) + ': ' + pretty(v[k], next)).join(',\n') + '\n' + indent + '}';
}

// pretty: true -> 給人看的排版 (--out-data); false -> 一行 (內嵌進 html)
function dataJs(data, isPretty) { return 'window.API_PERF_DATA = ' + (isPretty ? pretty(data) : JSON.stringify(data)) + ';\n'; }

function assemble(data) {
  let html = read(path.join(TEMPLATE, 'index.html'));
  let css = 0;
  html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, href) => {
    css++;
    return '<style>\n' + read(path.join(TEMPLATE, href)) + '</style>';
  });
  if (!css) throw new HtmlError('index.html 裡找不到 stylesheet 的 link 標籤');
  let sawData = false;
  html = html.replace(/<script src="([^"]+)"[^>]*><\/script>/g, (m, src) => {
    if (src === 'data.js') { sawData = true; return '<script>' + safeScript(dataJs(data)) + '</script>'; }
    return '<script>/* ' + src + ' */\n' + safeScript(read(path.join(TEMPLATE, src))) + '</script>';
  });
  if (!sawData) throw new HtmlError('index.html 裡找不到 data.js 的 script 標籤');
  if (/<script[^>]+src=|<link[^>]+href=/.test(html)) throw new HtmlError('組完後仍有外部引用, index.html 的標籤寫法認不得');
  return html.replace(/<title>[^<]*<\/title>/, '<title>' + escapeHtml(data.meta.title) + '</title>');
}

function escapeHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

module.exports = { validate, assemble, dataJs, pretty, HtmlError };
