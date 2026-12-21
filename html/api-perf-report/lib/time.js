// 時間: 解析各種來源的時間字串, 依報表時區切出日期與小時
//   報表時區只支援固定位移 (UTC, +08:00, -05:00). 沒寫時區的時間字串視為報表時區的時間
'use strict';

const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const HOUR_MS = 3600000;
const DAY_MS = 86400000;

// "UTC" | "+08:00" | "UTC+08:00" | "-0500" -> { offsetMin, label }
function parseTz(s) {
  const v = String(s).trim();
  if (/^(utc|z|gmt)$/i.test(v)) return { offsetMin: 0, label: 'UTC' };
  const m = /^(?:utc|gmt)?([+-])(\d{1,2}):?(\d{2})?$/i.exec(v);
  if (!m) return null;
  const min = (Number(m[2]) * 60 + Number(m[3] || 0)) * (m[1] === '-' ? -1 : 1);
  if (Math.abs(min) > 14 * 60) return null;
  if (min === 0) return { offsetMin: 0, label: 'UTC' };
  // 標籤用短寫法: +08:00 -> UTC+8, +05:30 -> UTC+5:30, -05:00 -> UTC-5
  const a = Math.abs(min);
  return { offsetMin: min, label: 'UTC' + m[1] + Math.floor(a / 60) + (a % 60 ? ':' + String(a % 60).padStart(2, '0') : '') };
}

function offsetOf(sign, hh, mm) { return (Number(hh) * 60 + Number(mm || 0)) * (sign === '-' ? -1 : 1); }

// 數字時間 (epoch): 依大小判斷秒 / 毫秒 / 微秒 / 奈秒. 1973 年之後的時間四種大小不重疊
function fromEpoch(n) {
  if (!(n > 0)) return NaN;
  if (n < 1e11) return n * 1000;
  if (n < 1e14) return n;
  if (n < 1e17) return n / 1000;
  return n / 1e6;
}

const RE_NGINX = /^(\d{2})\/([A-Za-z]{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2})(?:\s+([+-])(\d{2})(\d{2}))?$/;
const RE_ISO = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;
const RE_FPM = /^(\d{2})-([A-Za-z]{3})-(\d{4}) (\d{2}):(\d{2}):(\d{2})$/;
const RE_NUM = /^\d+(?:\.\d+)?$/;

// 回傳 epoch 毫秒, 認不得回傳 NaN. tzMin: 字串沒寫時區時採用的位移 (分鐘)
function parseTime(value, tzMin) {
  if (typeof value === 'number') return fromEpoch(value);
  if (typeof value !== 'string') return NaN;
  const s = value.trim();
  let m;
  if ((m = RE_ISO.exec(s))) {
    const frac = m[7] ? Number('0.' + m[7]) * 1000 : 0;
    let off = tzMin;
    if (m[8]) off = /^z$/i.test(m[8]) ? 0 : offsetOf(m[8][0], m[8].slice(1, 3), m[8].replace(':', '').slice(3, 5));
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) + frac - off * 60000;
  }
  if ((m = RE_NGINX.exec(s))) {
    const mon = MON[m[2].toLowerCase()];
    if (mon === undefined) return NaN;
    const off = m[7] ? offsetOf(m[7], m[8], m[9]) : tzMin;
    return Date.UTC(+m[3], mon, +m[1], +m[4], +m[5], +m[6]) - off * 60000;
  }
  if ((m = RE_FPM.exec(s))) {
    const mon = MON[m[2].toLowerCase()];
    if (mon === undefined) return NaN;
    return Date.UTC(+m[3], mon, +m[1], +m[4], +m[5], +m[6]) - tzMin * 60000;
  }
  if (RE_NUM.test(s)) return fromEpoch(Number(s));
  return NaN;
}

// epoch 毫秒 -> 報表時區的 "YYYY-MM-DD HH:mm:ss"
function stamp(t, tzMin) { return new Date(t + tzMin * 60000).toISOString().slice(0, 19).replace('T', ' '); }
// 報表時區的整點序號 (自 epoch 起第幾小時) 與日期序號
function hourIndex(t, tzMin) { return Math.floor((t + tzMin * 60000) / HOUR_MS); }
function hourKey(idx) { return new Date(idx * HOUR_MS).toISOString().slice(0, 13).replace('T', ' '); }
function dayOfHour(idx) { return Math.floor(idx / 24); }
function dayKey(dayIdx) { return new Date(dayIdx * DAY_MS).toISOString().slice(0, 10); }

module.exports = { parseTz, parseTime, stamp, hourIndex, hourKey, dayOfHour, dayKey };
