// jsonl 與 csv 共用: 逐筆請求的欄位對應與轉換 (不是來源模組, index.js 不登記它)
'use strict';
const F = require('../fields');
const T = require('../time');

const KEYS = Object.keys(F.RECORD_ALIASES);

function aliasNames(key) { return F.RECORD_ALIASES[key].map((a) => (Array.isArray(a) ? a[0] : a)); }

// 格式判斷用: 有時間, 有耗時, 有路徑或 request
function looksLikeRecords(has) {
  const any = (key) => aliasNames(key).some(has);
  return any('time') && any('duration') && (any('path') || any('request'));
}

// 決定欄位對應, 缺必要欄位就丟錯並說明怎麼指定
function resolveRecordFields(has, opts) {
  const overrides = F.parseFieldFlags(opts.fieldList, KEYS);
  const { map, units } = F.resolve(F.RECORD_ALIASES, has, overrides, ['duration'], opts.durationUnit);
  const miss = [];
  if (!map.time) miss.push('時間 (--field time=欄位)');
  if (!map.duration) miss.push('耗時 (--field duration=欄位, 並視需要加 --duration-unit)');
  if (!map.path && !map.request) miss.push('路徑 (--field path=欄位)');
  if (miss.length) throw new F.FieldError('找不到必要欄位: ' + miss.join(', ') + '. 可用的別名見 README');
  return { map, unit: units.duration };
}

// get(name) 取值 -> record, 或錯誤原因字串
function toRecord(get, f, tz) {
  const { map, unit } = f;
  const t = T.parseTime(get(map.time), tz);
  if (isNaN(t)) return '時間認不得: ' + JSON.stringify(get(map.time));
  let method = map.method ? get(map.method) : undefined;
  let path = map.path ? get(map.path) : undefined;
  if ((method == null || path == null) && map.request) {
    const r = F.splitRequest(get(map.request));
    if (r) { if (method == null) method = r.method; if (path == null) path = r.path; }
  }
  if (typeof path !== 'string' || !path) return '沒有路徑';
  // 完整網址只取路徑
  if (/^https?:\/\//i.test(path)) path = path.replace(/^https?:\/\/[^/]*/i, '') || '/';
  if (method == null) method = '';
  if (typeof method !== 'string') return 'method 不是字串';
  // ms 可能是 NaN (耗時沒有值): 被排除的請求不算失敗, 由彙總判斷
  return {
    t, method, path,
    ms: F.toMs(get(map.duration), unit),
    status: map.status ? F.toInt(get(map.status)) : NaN,
    bytes: map.bytes ? F.toInt(get(map.bytes)) : NaN
  };
}

function describe(f) {
  return '耗時欄位: ' + f.map.duration + ' (單位 ' + f.unit + '); 時間欄位: ' + f.map.time + '; 路徑欄位: ' + (f.map.path || f.map.request);
}

module.exports = { looksLikeRecords, resolveRecordFields, toRecord, describe };
