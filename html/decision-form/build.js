#!/usr/bin/env node
// 把範本組成單一 html 檔: css, js, 資料, 圖片全部內嵌, 一個檔就能開, 能傳
// 用法: node build.js DATA.js OUT.html
//   DATA.js   資料檔, 格式同本目錄的 data.js; 圖片 src 的相對路徑以 DATA.js 所在目錄為準
//   OUT.html  輸出的單檔
// 相依: Node.js 18 以上, 不需安裝套件. 只寫入 OUT.html
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const TEMPLATE = __dirname;
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' };

class BuildError extends Error {}

function read(file, what) {
  try { return fs.readFileSync(file, 'utf8'); }
  catch (e) { throw new BuildError(what + ' 讀不到: ' + file + ' (' + e.code + ')'); }
}

// 執行資料檔, 取出 window.DECISION_FORM_DATA, 並用範本自己的 schema 檢查
function loadData(dataFile) {
  const ctx = vm.createContext({ window: {} });
  ctx.window.DF = {};
  try { vm.runInContext(read(dataFile, '資料檔'), ctx, { filename: dataFile }); }
  catch (e) { if (e instanceof BuildError) throw e; throw new BuildError('資料檔執行失敗: ' + e.message); }
  const raw = ctx.window.DECISION_FORM_DATA;
  if (raw === undefined) throw new BuildError('資料檔沒有定義 window.DECISION_FORM_DATA');
  vm.runInContext(read(path.join(TEMPLATE, 'js/schema.js'), '範本檔'), ctx, { filename: 'js/schema.js' });
  const errors = ctx.window.DF.schema.normalize(raw).errors;
  if (errors.length) throw new BuildError('資料格式錯誤:\n  - ' + Array.from(errors).join('\n  - '));
  return JSON.parse(JSON.stringify(raw));
}

// 相對路徑的圖片換成 data URI; data: 與 http(s): 原樣保留
function inlineImages(data, baseDir) {
  data.questions.forEach((q, i) => (q.images || []).forEach((im, k) => {
    if (/^(data:|https?:)/i.test(im.src)) return;
    const file = path.resolve(baseDir, im.src);
    const mime = MIME[path.extname(file).toLowerCase()];
    const where = 'questions[' + (i + 1) + '].images[' + (k + 1) + ']';
    if (!mime) throw new BuildError(where + ': 不支援的圖片副檔名: ' + im.src);
    let buf;
    try { buf = fs.readFileSync(file); }
    catch (e) { throw new BuildError(where + ': 找不到圖片檔 ' + file); }
    im.src = 'data:' + mime + ';base64,' + buf.toString('base64');
  }));
  return data;
}

// 放進 <script> 的內容不可出現 </script 或 <!--
function safeScript(code) { return code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--'); }

function build(dataFile, outFile) {
  const data = inlineImages(loadData(dataFile), path.dirname(path.resolve(dataFile)));
  const dataJs = 'window.DECISION_FORM_DATA = ' + JSON.stringify(data) + ';';
  let html = read(path.join(TEMPLATE, 'index.html'), '範本檔');

  let cssCount = 0;
  html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, href) => {
    cssCount++;
    return '<style>\n' + read(path.join(TEMPLATE, href), '範本檔') + '</style>';
  });
  if (!cssCount) throw new BuildError('index.html 裡找不到 stylesheet 的 link 標籤');

  let sawData = false;
  html = html.replace(/<script src="([^"]+)"[^>]*><\/script>/g, (m, src) => {
    if (src === 'data.js') { sawData = true; return '<script>' + safeScript(dataJs) + '</script>'; }
    return '<script>/* ' + src + ' */\n' + safeScript(read(path.join(TEMPLATE, src), '範本檔')) + '</script>';
  });
  if (!sawData) throw new BuildError('index.html 裡找不到 data.js 的 script 標籤');
  if (/<script[^>]+src=|<link[^>]+href=/.test(html)) throw new BuildError('組完後仍有外部引用, index.html 的標籤寫法 build.js 不認得');

  try { fs.writeFileSync(outFile, html); }
  catch (e) { throw new BuildError('寫不出輸出檔: ' + outFile + ' (' + e.code + ')'); }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length !== 2) {
    process.stderr.write('用法: node build.js DATA.js OUT.html\n');
    process.exit(2);
  }
  try { build(args[0], args[1]); console.log(path.resolve(args[1])); }
  catch (e) {
    if (!(e instanceof BuildError)) throw e;
    process.stderr.write('build: ' + e.message + '\n');
    process.exit(1);
  }
}
module.exports = { build, BuildError };
