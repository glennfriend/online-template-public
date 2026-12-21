// 逐筆請求的彙總: 依 method + 正規化路徑分組, 依日期分出 all 與每日, 另算每小時
//   耗時存在 Float32Array (每筆 4 bytes, 存兩份: API x 日 與 小時), 幾百萬筆也只佔幾十 MB
//   percentile 用最近秩法: 排序後取第 ceil(p/100 * n) 筆
'use strict';
const T = require('./time');
const { stripQuery } = require('./path-rules');

class Bucket {
  constructor() {
    this.count = 0; this.sum = 0; this.max = 0; this.slow = 0;
    this.c4 = 0; this.c5 = 0; this.bytes = 0; this.codes = null;
    this.durs = new Float32Array(16); this.len = 0;
  }
  add(ms, status, bytes, slowMs) {
    this.count++;
    this.sum += ms;
    if (ms > this.max) this.max = ms;
    if (ms >= slowMs) this.slow++;
    if (status >= 400) {
      if (status < 500) this.c4++; else if (status < 600) this.c5++;
      (this.codes || (this.codes = {}))[status] = (this.codes[status] || 0) + 1;
    }
    if (bytes > 0) this.bytes += bytes;
    if (this.len === this.durs.length) {
      const next = new Float32Array(this.len * 2);
      next.set(this.durs);
      this.durs = next;
    }
    this.durs[this.len++] = ms;
  }
}

// 多個 bucket 合成一個 (all 的 API, 每個 view 的 summary)
function merge(buckets) { // buckets: 陣列 (會走訪兩次)
  const out = new Bucket();
  let len = 0;
  for (const b of buckets) len += b.len;
  out.durs = new Float32Array(Math.max(len, 1));
  for (const b of buckets) {
    out.count += b.count; out.sum += b.sum; out.slow += b.slow;
    out.c4 += b.c4; out.c5 += b.c5; out.bytes += b.bytes;
    if (b.max > out.max) out.max = b.max;
    if (b.codes) for (const c in b.codes) (out.codes || (out.codes = {}))[c] = (out.codes[c] || 0) + b.codes[c];
    out.durs.set(b.durs.subarray(0, b.len), out.len);
    out.len += b.len;
  }
  return out;
}

// 最近秩法. sorted 已由小到大排序
function percentile(sorted, n, p) {
  if (!n) return null;
  const rank = Math.max(1, Math.ceil((p / 100) * n));
  return sorted[rank - 1];
}

const r2 = require('./fields').round2;

// bucket -> 標準資料格式的指標. has: 來源有沒有 status / bytes
function stats(b, has) {
  const sorted = b.durs.subarray(0, b.len).slice().sort();
  const o = {
    count: b.count,
    total_ms: r2(b.sum),
    avg_ms: b.count ? r2(b.sum / b.count) : null,
    p50_ms: b.count ? r2(percentile(sorted, b.len, 50)) : null,
    p95_ms: b.count ? r2(percentile(sorted, b.len, 95)) : null,
    p99_ms: b.count ? r2(percentile(sorted, b.len, 99)) : null,
    max_ms: b.count ? r2(b.max) : null,
    slow: b.slow
  };
  if (has.status) { o.status_4xx = b.c4; o.status_5xx = b.c5; o.status_codes = b.codes || {}; }
  if (has.bytes) o.bytes = b.bytes;
  return o;
}

function createAggregator(opts) {
  const tz = opts.tzMin || 0;
  const slowMs = opts.slowMs || 1000;
  const prefixes = opts.includePrefixes || [];
  const excluded = new Set((opts.excludeMethods || []).map((m) => m.toUpperCase()));
  const normalize = opts.normalize;
  // 來源有沒有狀態碼 / 回應大小: 看有沒有任何一筆帶了合法值. 都沒有就不輸出那些欄位
  const has = { status: false, bytes: false };

  const days = new Map(); // dayIdx -> { routes: Map(key -> Bucket), excluded, first, last }
  const hours = new Map(); // hourIdx -> Bucket
  const counts = { included: 0, excluded: 0 };
  let first = Infinity;
  let last = -Infinity;

  function day(idx) {
    let d = days.get(idx);
    if (!d) days.set(idx, (d = { routes: new Map(), excluded: 0, first: Infinity, last: -Infinity }));
    return d;
  }

  // rec: { t (epoch ms), method, path, ms, status (NaN 可), bytes (NaN 可) }
  //   回傳 false: 沒被排除但耗時不是數字 (呼叫端記為解析失敗)
  function add(rec) {
    const h = T.hourIndex(rec.t, tz);
    const d = day(T.dayOfHour(h));
    const method = rec.method.toUpperCase();
    const bare = stripQuery(rec.path);
    if (excluded.has(method) || (prefixes.length && !prefixes.some((p) => bare.startsWith(p)))) {
      counts.excluded++;
      d.excluded++;
      return;
    }
    if (!(rec.ms >= 0)) return false; // 耗時沒有值: 由呼叫端記為解析失敗
    counts.included++;
    if (!has.status && rec.status > 0) has.status = true;
    if (!has.bytes && rec.bytes >= 0) has.bytes = true;
    if (rec.t < d.first) d.first = rec.t;
    if (rec.t > d.last) d.last = rec.t;
    if (rec.t < first) first = rec.t;
    if (rec.t > last) last = rec.t;
    const key = method + ' ' + normalize(rec.path);
    let b = d.routes.get(key);
    if (!b) d.routes.set(key, (b = new Bucket()));
    b.add(rec.ms, rec.status, rec.bytes, slowMs);
    let hb = hours.get(h);
    if (!hb) hours.set(h, (hb = new Bucket()));
    hb.add(rec.ms, rec.status, rec.bytes, slowMs);
  }

  function routeList(map) {
    const out = [];
    for (const [key, b] of map) {
      const sp = key.indexOf(' ');
      out.push(Object.assign({ method: key.slice(0, sp), path: key.slice(sp + 1) }, stats(b, has)));
    }
    return out.sort((a, b) => b.total_ms - a.total_ms || b.count - a.count);
  }

  // 從第一個到最後一個有資料的小時, 中間沒資料的小時補 count 0 (圖上看得出空檔)
  function hourList(fromIdx, toIdx) {
    const out = [];
    for (let i = fromIdx; i <= toIdx; i++) {
      const b = hours.get(i);
      out.push(Object.assign({ hour: T.hourKey(i) }, b ? stats(b, has) : { count: 0 }));
    }
    return out;
  }

  function view(id, label, routesMap, f, l, c) {
    return {
      id, label,
      span: [T.stamp(f, tz), T.stamp(l, tz)],
      counts: c,
      summary: stats(merge([...routesMap.values()]), has),
      routes: routeList(routesMap),
      hours: hourList(T.hourIndex(f, tz), T.hourIndex(l, tz))
    };
  }

  // 回傳 { views, included, excluded, first, last }. 沒有任何納入的請求時 views 為空
  function finish(extraCounts) {
    const views = [];
    if (!counts.included) return { views, included: 0, excluded: counts.excluded };
    const dayIdx = [...days.keys()].filter((k) => days.get(k).routes.size).sort((a, b) => a - b);
    // all: 跨日合併同一支 API
    const all = new Map();
    for (const k of dayIdx) for (const [key, b] of days.get(k).routes) {
      const list = all.get(key);
      if (list) list.push(b); else all.set(key, [b]);
    }
    const allMerged = new Map();
    for (const [key, list] of all) allMerged.set(key, list.length === 1 ? list[0] : merge(list));
    views.push(view('all', dayIdx.length > 1 ? '全部日期' : T.dayKey(dayIdx[0]), allMerged, first, last,
      Object.assign({ included: counts.included, excluded: counts.excluded }, extraCounts)));
    if (dayIdx.length > 1) {
      for (const k of dayIdx) {
        const d = days.get(k);
        let inc = 0;
        for (const b of d.routes.values()) inc += b.count;
        views.push(view(T.dayKey(k), T.dayKey(k), d.routes, d.first, d.last, { included: inc, excluded: d.excluded }));
      }
    }
    return { views, included: counts.included, excluded: counts.excluded, first, last };
  }

  return { add, finish };
}

// 頁底 "資料範圍與指標定義" 要說明的計算方式
const NOTES = [
  'P50, P95, P99 用最近秩法 (nearest-rank) 由逐筆耗時算出, 樣本少時容易受極端值影響',
  '累計耗時是並行請求的耗時加總, 不能直接換算成 CPU 用量'
];

module.exports = { createAggregator, percentile, NOTES };
