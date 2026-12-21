// 逐行串流讀檔. .gz (看檔頭 magic bytes, 不看副檔名) 直接解壓. 不把整個檔讀進記憶體
'use strict';
const fs = require('fs');
const zlib = require('zlib');
const readline = require('readline');

class InputError extends Error {}

function isGzip(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const b = Buffer.alloc(2);
    const n = fs.readSync(fd, b, 0, 2, 0);
    return n === 2 && b[0] === 0x1f && b[1] === 0x8b;
  } catch (e) {
    throw new InputError('讀不到輸入檔: ' + file + ' (' + e.code + ')');
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function openStream(file) {
  const gz = isGzip(file);
  const raw = fs.createReadStream(file);
  if (!gz) return raw;
  const out = zlib.createGunzip();
  raw.on('error', (e) => out.destroy(e));
  return raw.pipe(out);
}

// for await (const line of readLines(file)) ...
async function* readLines(file) {
  const stream = openStream(file);
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of rl) yield line;
  } catch (e) {
    throw new InputError('讀檔失敗: ' + file + ' (' + (e.code || e.message) + ')');
  } finally {
    rl.close();
    stream.destroy();
  }
}

// 取前 n 個非空行, 給格式判斷用
async function sampleLines(file, n = 20) {
  const out = [];
  for await (const line of readLines(file)) {
    if (line.trim()) out.push(line);
    if (out.length >= n) break;
  }
  return out;
}

// 整個檔讀成字串 (只給小檔: 標準資料檔, 已彙總的 JSON)
async function readAll(file) {
  const parts = [];
  for await (const line of readLines(file)) parts.push(line);
  return parts.join('\n');
}

module.exports = { readLines, sampleLines, readAll, InputError };
