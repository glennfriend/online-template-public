// routes 與 traces 共用: 把 CSV / JSON 陣列 / JSONL 讀成一列列 object (不是來源模組, index.js 不登記它)
//   都是已彙總的小檔, 整個讀完才解析
'use strict';
const C = require('../csv');

// 'csv' | 'json' | null. JSON: 開頭是 [ (陣列), 或每行都是 { (JSONL)
function kindOf(sample) {
  if (!sample.length) return null;
  const first = sample[0].trim();
  if (first.startsWith('[')) return 'json';
  if (first.startsWith('{')) return sample.every((l) => l.trim().startsWith('{')) ? 'json' : null;
  return 'csv';
}

// 判斷用: 取出欄位名清單
function sampleColumns(sample, kind) {
  if (kind === 'csv') {
    const cols = C.splitRow(sample[0], C.detectDelimiter(sample[0]));
    return cols ? cols.map((c) => c.trim()) : [];
  }
  const keys = new Set();
  const first = sample[0].trim();
  if (first.startsWith('[')) {
    // 陣列: 取前幾行內第一個 object 的 key
    const m = sample.join('\n').match(/\{[^{}]*\}/);
    if (m) { try { Object.keys(JSON.parse(m[0])).forEach((k) => keys.add(k)); } catch (e) { /* 判斷用 */ } }
  } else {
    for (const l of sample) { try { Object.keys(JSON.parse(l)).forEach((k) => keys.add(k)); } catch (e) { /* 判斷用 */ } }
  }
  return [...keys];
}

// 整個檔的文字 -> { rows: [{ obj, raw }], errors: [{ raw, reason }] }
function parseRows(text, kind, opts) {
  const rows = [];
  const errors = [];
  if (kind === 'csv') {
    const { rows: list, leftover } = C.parseCsvText(text, opts.csvDelimiter);
    if (!list.length) return { rows, errors };
    const cols = list[0].map((c) => c.trim());
    for (const r of list.slice(1)) {
      const raw = r.join(',');
      if (r.length !== cols.length) { errors.push({ raw, reason: '欄位數 ' + r.length + ' 與表頭 ' + cols.length + ' 不同' }); continue; }
      const o = {};
      cols.forEach((c, i) => { o[c] = r[i]; });
      rows.push({ obj: o, raw });
    }
    if (leftover !== null) errors.push({ raw: leftover.slice(0, 200), reason: '檔案結尾的引號沒有關' });
    return { rows, errors };
  }
  const trimmed = text.trim();
  if (trimmed.startsWith('[')) {
    let arr;
    try { arr = JSON.parse(trimmed); } catch (e) { errors.push({ raw: trimmed.slice(0, 200), reason: 'JSON 解析失敗: ' + e.message }); return { rows, errors }; }
    for (const o of arr) {
      const raw = JSON.stringify(o);
      if (!o || typeof o !== 'object' || Array.isArray(o)) errors.push({ raw, reason: '不是 object' });
      else rows.push({ obj: o, raw });
    }
    return { rows, errors };
  }
  for (const l of text.split(/\r?\n/)) {
    if (!l.trim()) continue;
    try {
      const o = JSON.parse(l);
      if (!o || typeof o !== 'object' || Array.isArray(o)) errors.push({ raw: l, reason: '不是 object' });
      else rows.push({ obj: o, raw: l });
    } catch (e) { errors.push({ raw: l, reason: '不是合法 JSON' }); }
  }
  return { rows, errors };
}

module.exports = { kindOf, sampleColumns, parseRows };
