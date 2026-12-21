// CSV 逐行解析 (RFC 4180): 雙引號包住的欄位可含分隔符號, "" 代表一個 "; 引號內換行會接到下一行
//   const p = createCsvParser(','); p.push(line) -> 欄位陣列, 或 null (引號沒關, 等下一行)
'use strict';

function splitRow(text, delim) {
  const out = [];
  let i = 0;
  const n = text.length;
  for (;;) {
    if (text[i] === '"') {
      let v = '';
      i++;
      for (;;) {
        const q = text.indexOf('"', i);
        if (q < 0) return null; // 引號沒關
        v += text.slice(i, q);
        if (text[q + 1] === '"') { v += '"'; i = q + 2; continue; }
        i = q + 1;
        break;
      }
      // 結尾引號後到下一個分隔符號之間的字元照收 (寬鬆處理)
      const d = text.indexOf(delim, i);
      if (d < 0) { out.push(v + text.slice(i)); return out; }
      out.push(v + text.slice(i, d));
      i = d + delim.length;
    } else {
      const d = text.indexOf(delim, i);
      if (d < 0) { out.push(text.slice(i)); return out; }
      out.push(text.slice(i, d));
      i = d + delim.length;
    }
    if (i > n) return out;
  }
}

function createCsvParser(delim) {
  let pending = null;
  return {
    push(line) {
      const text = pending === null ? line : pending + '\n' + line;
      const row = splitRow(text, delim);
      if (row === null) { pending = text; return null; }
      pending = null;
      return row;
    },
    // 檔案結束時還有沒關的引號 -> 回傳那段原文
    leftover() { return pending; }
  };
}

// 表頭用哪個分隔符號: 有 tab 沒逗號 -> tab, 否則逗號
function detectDelimiter(headerLine) {
  return headerLine.includes('\t') && !headerLine.includes(',') ? '\t' : ',';
}

function parseCsvText(text, delim) {
  const lines = text.split(/\r?\n/);
  const d = delim || detectDelimiter(lines[0] || '');
  const p = createCsvParser(d);
  const rows = [];
  for (const l of lines) {
    if (!l.trim()) continue;
    const r = p.push(l);
    if (r) rows.push(r);
  }
  return { rows, leftover: p.leftover(), delim: d };
}

module.exports = { createCsvParser, detectDelimiter, splitRow, parseCsvText };
