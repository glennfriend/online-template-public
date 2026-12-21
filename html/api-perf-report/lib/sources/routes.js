// 來源: 已彙總的每支 API 統計 (SQL / APM 匯出). routes-csv 與 routes-json 兩個格式名共用這個檔
//   必要欄位: 路徑, 請求數. 其他指標有就用, 沒有就是 null (頁面隱藏該欄)
//   沒有 method 欄位但路徑寫成 "GET /api/x" 時會拆開
//   有 date 欄位 (YYYY-MM-DD) 就分出每日 view
'use strict';
const F = require('../fields');
const TR = require('./table-rows');

const KEYS = Object.keys(F.ROUTE_ALIASES);
const names = (key) => F.ROUTE_ALIASES[key].map((a) => (Array.isArray(a) ? a[0] : a));
const looksLikeRoutes = (cols) => {
  const any = (key) => names(key).some((n) => cols.includes(n));
  const timeish = F.RECORD_ALIASES.time.filter((n) => !names('date').includes(n));
  return any('path') && any('count') && !timeish.some((n) => cols.includes(n));
};

function toRow(get, map, units) {
  const path0 = get(map.path);
  if (typeof path0 !== 'string' || !path0.trim()) return '沒有路徑';
  let method = map.method ? get(map.method) : '';
  let path = path0.trim();
  if (!map.method) {
    const m = /^([A-Za-z]+)\s+(\/\S*)$/.exec(path);
    if (m) { method = m[1]; path = m[2]; }
  }
  const count = F.toInt(get(map.count));
  if (!(count >= 0)) return '請求數認不得: ' + JSON.stringify(get(map.count));
  const row = { date: '', method: method == null ? '' : String(method), path, count };
  if (map.date) {
    const d = String(get(map.date) == null ? '' : get(map.date));
    if (!/^\d{4}-\d{2}-\d{2}/.test(d)) return '日期必須是 YYYY-MM-DD: ' + JSON.stringify(d);
    row.date = d.slice(0, 10);
  }
  const dur = { avg: 'avg_ms', p50: 'p50_ms', p95: 'p95_ms', p99: 'p99_ms', max: 'max_ms', total: 'total_ms' };
  for (const k of Object.keys(dur)) {
    if (!map[k]) { row[dur[k]] = null; continue; }
    const v = get(map[k]);
    if (v == null || v === '') { row[dur[k]] = null; continue; }
    const ms = F.toMs(v, units[k]);
    if (isNaN(ms)) return k + ' 認不得: ' + JSON.stringify(v);
    row[dur[k]] = ms;
  }
  for (const k of ['slow', 'status_4xx', 'status_5xx', 'bytes']) {
    if (!map[k]) { row[k] = null; continue; }
    const v = get(map[k]);
    if (v == null || v === '') { row[k] = null; continue; }
    const n = F.toInt(v);
    if (!(n >= 0)) return k + ' 認不得: ' + JSON.stringify(v);
    row[k] = n;
  }
  return row;
}

function make(kind) {
  return {
    name: 'routes-' + kind,
    kind: 'routes',
    summary: '已彙總的每支 API 統計, ' + (kind === 'csv' ? 'CSV / TSV' : 'JSON 陣列或 JSONL') + ' (method, path, 請求數, avg, p95 ...)',
    detect(sample) {
      if (TR.kindOf(sample) !== kind) return false;
      return looksLikeRoutes(TR.sampleColumns(sample, kind));
    },
    createReader(ctx) {
      const lines = [];
      return {
        keepBlank: true,
        push(line) { lines.push(line); },
        end() {
          const { rows, errors } = TR.parseRows(lines.join('\n'), kind, ctx.opts);
          errors.forEach((e) => ctx.invalid(e.raw, e.reason));
          if (!rows.length) return;
          const cols = new Set();
          rows.forEach((r) => Object.keys(r.obj).forEach((k) => cols.add(k)));
          const overrides = F.parseFieldFlags(ctx.opts.fieldList, KEYS);
          const { map, units } = F.resolve(F.ROUTE_ALIASES, (n) => cols.has(n), overrides, F.ROUTE_DURATION_KEYS, ctx.opts.durationUnit);
          if (!map.path || !map.count) {
            throw new F.FieldError('找不到必要欄位: ' + [!map.path && '路徑 (--field path=欄位)', !map.count && '請求數 (--field count=欄位)'].filter(Boolean).join(', '));
          }
          for (const r of rows) {
            const row = toRow((n) => F.getValue(r.obj, n), map, units);
            if (typeof row === 'string') ctx.invalid(r.raw, row); else ctx.emit(row);
          }
        }
      };
    }
  };
}

module.exports = { csv: make('csv'), json: make('json') };
