// 已彙總的每支 API 統計 -> views
//   row: { date (選), method, path, count, total_ms, avg_ms, p50_ms, p95_ms, p99_ms, max_ms, slow, status_4xx, status_5xx, bytes }
//   數值缺 = null. 同一組 (日期, method, path) 出現多列時合併:
//     count, total, slow, 4xx, 5xx, bytes 相加 (有任一列缺就是 null); max 取最大
//     avg = total / count (total 缺但 avg 有: total = avg * count, 這是等式換算)
//     percentile 無法由多列合出來 -> null. 只有一列時照抄
//   每個 view 的 summary 一樣規則; summary 的 percentile 一律 null (各 API 的 percentile 湊不出全體)
'use strict';
const { stripQuery } = require('./path-rules');

const SUMS = ['count', 'total_ms', 'slow', 'status_4xx', 'status_5xx', 'bytes'];
const PCTS = ['p50_ms', 'p95_ms', 'p99_ms'];
const r2 = require('./fields').round2;

function fillTotal(r) {
  if (r.total_ms == null && r.avg_ms != null) r.total_ms = r.avg_ms * r.count;
  return r;
}

function combine(rows, keepPercentiles) {
  const out = {};
  for (const k of SUMS) out[k] = rows.every((r) => r[k] != null) ? rows.reduce((s, r) => s + r[k], 0) : null;
  out.max_ms = rows.every((r) => r.max_ms != null) ? Math.max(...rows.map((r) => r.max_ms)) : null;
  out.avg_ms = out.total_ms != null && out.count ? out.total_ms / out.count : null;
  for (const k of PCTS) out[k] = keepPercentiles && rows.length === 1 ? rows[0][k] : null;
  for (const k of ['total_ms', 'avg_ms', 'max_ms', ...PCTS]) out[k] = r2(out[k]);
  return out;
}

// opts: { normalize, includePrefixes, excludeMethods }
function buildRouteViews(rows, opts) {
  const prefixes = opts.includePrefixes || [];
  const excludedMethods = new Set((opts.excludeMethods || []).map((m) => m.toUpperCase()));
  const groups = new Map(); // date -> Map(key -> rows)
  const excluded = new Map(); // date -> 請求數
  let excludedAll = 0;
  for (const raw of rows) {
    const r = fillTotal(Object.assign({}, raw));
    const date = r.date || '';
    const method = (r.method || '').toUpperCase();
    if ((method && excludedMethods.has(method)) || (prefixes.length && !prefixes.some((p) => stripQuery(r.path).startsWith(p)))) {
      excluded.set(date, (excluded.get(date) || 0) + r.count);
      excludedAll += r.count;
      continue;
    }
    const key = method + ' ' + opts.normalize(r.path);
    let g = groups.get(date);
    if (!g) groups.set(date, (g = new Map()));
    if (g.has(key)) g.get(key).push(r); else g.set(key, [r]);
  }
  const dates = [...groups.keys()].sort();
  const dated = dates.filter(Boolean);
  if (dated.length && dated.length !== dates.length) {
    throw new Error('已彙總資料有的列有日期, 有的沒有. 請全部都填日期, 或全部不填');
  }

  function routesOf(map) {
    const list = [];
    for (const [key, rs] of map) {
      const sp = key.indexOf(' ');
      list.push(Object.assign({ method: key.slice(0, sp), path: key.slice(sp + 1) }, combine(rs, true)));
    }
    return list.sort((a, b) => (b.total_ms || 0) - (a.total_ms || 0) || b.count - a.count);
  }
  function viewOf(id, label, map, exc) {
    const routes = routesOf(map);
    const included = routes.reduce((s, r) => s + r.count, 0);
    return { id, label, span: null, counts: { included, excluded: exc }, summary: combine(routes, false), routes, hours: null };
  }

  const views = [];
  if (!groups.size) return { views, excluded: excludedAll };
  // all: 跨日合併
  const all = new Map();
  for (const d of dates) for (const [key, rs] of groups.get(d)) {
    const merged = combine(rs, true);
    if (all.has(key)) all.get(key).push(merged); else all.set(key, [merged]);
  }
  const allFlat = new Map();
  for (const [key, list] of all) allFlat.set(key, list);
  views.push(viewOf('all', dated.length > 1 ? '全部日期' : (dated[0] || '全部'), allFlat, excludedAll));
  if (dated.length > 1) for (const d of dated) views.push(viewOf(d, d, groups.get(d), excluded.get(d) || 0));
  return { views, excluded: excludedAll };
}

// 頁底 "資料範圍與指標定義" 要說明的限制
const NOTES = [
  '來源是已彙總的每支 API 統計: 全體的 P50 / P95 / P99 無法由各 API 的值算出, 不顯示; 同一支 API 有多列 (例 跨日合併) 時 percentile 也不顯示',
  '慢請求數照來源的欄位, 門檻以來源的定義為準'
];

module.exports = { buildRouteViews, NOTES };
