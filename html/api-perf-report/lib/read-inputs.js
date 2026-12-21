// 讀來源檔: 選格式 (自動判斷或 --format), 逐行交給來源模組, 統計行數與解析失敗
//   不知道各格式的細節 (那是 lib/sources/*), 也不知道怎麼彙總 (那是 convert.js 接的下一步)
'use strict';
const path = require('path');
const S = require('./sources');
const L = require('./lines');
const { FieldError } = require('./fields');

class ConvertError extends Error {}

function formatList(list) { return list.map((s) => '  ' + s.name.padEnd(12) + s.summary).join('\n'); }

// 來源模組丟的 FieldError / 讀檔的 InputError 是給人看的訊息, 加上檔名轉成 ConvertError; 其他錯誤是 bug, 照原樣丟
function asConvertError(e, file) {
  if (e instanceof FieldError || e instanceof L.InputError) return new ConvertError((file ? path.basename(file) + ': ' : '') + e.message);
  return e;
}

// 每個檔各自判斷格式, 全部要同一種. 回傳 [{ file, src, sample }]
//   flag: '--input' 或 '--traces' (錯誤訊息用)
async function chooseFormat(files, wanted, list, flag, opts) {
  const picked = [];
  for (const file of files) {
    let sample;
    try { sample = await L.sampleLines(file); } catch (e) { throw asConvertError(e); }
    if (!sample.length) throw new ConvertError(flag + ' 是空的: ' + file);
    let src;
    if (wanted && wanted !== 'auto') {
      src = S.find(list, wanted);
      if (!src) throw new ConvertError('不認得的格式 ' + JSON.stringify(wanted) + ', 可選:\n' + formatList(list));
    } else {
      let hits;
      try { hits = S.detect(list, sample, opts); } catch (e) { throw asConvertError(e); }
      if (hits.length !== 1) {
        throw new ConvertError((hits.length ? '判斷出不只一種格式 (' + hits.map((h) => h.name).join(', ') + ')' : '判斷不出格式') +
          ': ' + file + '\n請用 ' + (flag === '--traces' ? '--traces-format' : '--format') + ' 指定, 可選:\n' + formatList(list) +
          '\n檔案第一行: ' + sample[0].slice(0, 200));
      }
      src = hits[0];
    }
    picked.push({ file, src, sample });
  }
  const names = [...new Set(picked.map((p) => p.src.name))];
  if (names.length > 1) {
    throw new ConvertError(flag + ' 的檔案格式不同, 不能合併: ' + picked.map((p) => path.basename(p.file) + '=' + p.src.name).join(', '));
  }
  return picked;
}

// 讀完所有檔, 每筆交給 accept(item). accept 回傳 false = 這筆不能用 (記為解析失敗)
//   回傳 { lines, items, invalid, samples, notes }
async function readInputs(picked, opts, accept) {
  const st = { lines: 0, items: 0, invalid: 0, samples: [], notes: [] };
  for (const { file, src, sample } of picked) {
    const ctx = {
      opts, sample,
      emit(item, raw) {
        if (accept(item) === false) ctx.invalid(raw === undefined ? JSON.stringify(item) : raw, '耗時沒有值或不是數字');
        else st.items++;
      },
      invalid(raw, reason) {
        st.invalid++;
        if (st.samples.length < 5) st.samples.push({ file: path.basename(file), raw: String(raw).slice(0, 300), reason });
      }
    };
    try {
      const reader = src.createReader(ctx);
      for await (const line of L.readLines(file)) {
        if (!reader.keepBlank && !line.trim()) continue;
        st.lines++;
        reader.push(line);
      }
      reader.end();
      if (reader.note && !st.notes.includes(reader.note)) st.notes.push(reader.note);
    } catch (e) {
      throw asConvertError(e, file);
    }
  }
  return st;
}

// 沒讀到資料, 或解析失敗比例超過門檻 -> 丟錯並附前幾筆失敗的原文
function checkInvalid(st, opts, flag) {
  const total = st.items + st.invalid;
  if (!total) throw new ConvertError(flag + ': 沒有讀到任何資料');
  const ratio = st.invalid / total;
  if (ratio > opts.maxInvalidRatio || !st.items) {
    throw new ConvertError(flag + ': 解析失敗 ' + st.invalid + ' / ' + total + ' 筆 (' + (ratio * 100).toFixed(1) + '%), 超過門檻 ' +
      (opts.maxInvalidRatio * 100) + '%, 可能是格式不對. 前幾筆失敗:\n' +
      st.samples.map((s) => '  [' + s.file + '] ' + s.reason + '\n    ' + s.raw).join('\n'));
  }
}

module.exports = { chooseFormat, readInputs, checkInvalid, formatList, ConvertError };
