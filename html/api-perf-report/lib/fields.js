// 欄位對應: 來源的欄位名 -> 標準欄位. 內建常見別名, --field key=欄位 可覆寫
//   耗時欄位要知道單位. 別名表裡寫了單位的直接用; 欄位名結尾是 _ms / _s / _us / _ns 也認得
//   其他 (例 duration, latency) 判斷不了, 要用 --duration-unit 指定, 不猜
'use strict';

class FieldError extends Error {}

const UNIT_TO_MS = { s: 1000, ms: 1, us: 0.001, ns: 0.000001 };

// [欄位名, 單位]. 單位 null = 不知道
const DUR = (names) => names.map((n) => (Array.isArray(n) ? n : [n, null]));

// 逐筆請求 (jsonl / csv)
const RECORD_ALIASES = {
  time: ['@timestamp', 'timestamp', 'time', 'time_iso8601', 'time_local', 'msec', 'datetime', 'date', 'ts', 'start_time', 'startTime'],
  method: ['method', 'request_method', 'http.method', 'http.request.method', 'httpMethod', 'verb'],
  path: ['path', 'request_uri', 'uri', 'url.path', 'url', 'http.url_details.path', 'http.url', 'url.original', 'request_path'],
  request: ['request'], // "GET /a?b HTTP/1.1", 沒有 method / path 欄位時才用
  status: ['status', 'status_code', 'http.status_code', 'http.response.status_code', 'response_code', 'statusCode'],
  bytes: ['body_bytes_sent', 'bytes_sent', 'bytes', 'response_size', 'size', 'http.response.body.bytes', 'network.bytes_written'],
  duration: DUR([
    ['duration_ms', 'ms'], ['latency_ms', 'ms'], ['response_time_ms', 'ms'], ['elapsed_ms', 'ms'], ['took_ms', 'ms'],
    ['request_time', 's'], ['upstream_response_time', 's'], ['duration_s', 's'], ['latency_s', 's'],
    ['duration_us', 'us'], ['duration_ns', 'ns'], ['event.duration', 'ns'],
    'duration', 'latency', 'response_time', 'elapsed', 'took'
  ])
};

// 已彙總的每支 API 統計
const ROUTE_ALIASES = {
  date: ['date', 'day'],
  method: ['method', 'http_method', 'http.method', 'verb'],
  path: ['path', 'route', 'endpoint', 'resource', 'uri', 'url', 'url.path', 'resource_name'],
  count: ['count', 'requests', 'request_count', 'total_requests', 'n', 'hits', 'calls'],
  avg: DUR([['avg_ms', 'ms'], ['mean_ms', 'ms'], ['avg_duration_ms', 'ms'], ['avg_s', 's'], ['mean_s', 's'], 'avg', 'mean', 'avg_duration', 'average']),
  p50: DUR([['p50_ms', 'ms'], ['median_ms', 'ms'], ['p50_s', 's'], 'p50', 'median']),
  p95: DUR([['p95_ms', 'ms'], ['p95_s', 's'], 'p95']),
  p99: DUR([['p99_ms', 'ms'], ['p99_s', 's'], 'p99']),
  max: DUR([['max_ms', 'ms'], ['peak_ms', 'ms'], ['max_s', 's'], 'max', 'peak']),
  total: DUR([['total_ms', 'ms'], ['sum_ms', 'ms'], ['total_time_ms', 'ms'], ['total_s', 's'], ['sum_s', 's'], ['total_time_s', 's'], 'total', 'sum', 'total_time']),
  slow: ['slow', 'slow_count', 'slow_requests'],
  status_4xx: ['status_4xx', '4xx', 'errors_4xx', 'client_errors'],
  status_5xx: ['status_5xx', '5xx', 'errors_5xx', 'server_errors'],
  bytes: ['bytes', 'total_bytes', 'bytes_sent', 'size']
};
const ROUTE_DURATION_KEYS = ['avg', 'p50', 'p95', 'p99', 'max', 'total'];

// 慢堆疊 (已彙總)
const TRACE_ALIASES = {
  date: ['date', 'day'],
  fn: ['fn', 'function', 'func', 'top_function'],
  location: ['location', 'app_location', 'file', 'frame'],
  count: ['count', 'n', 'hits']
};

function unitFromName(name) {
  const m = /_(ms|s|us|ns)$/i.exec(name) || /[a-z](Ms|Us|Ns)$/.exec(name);
  return m ? m[1].toLowerCase() : null;
}

function parseUnit(u, flag) {
  if (u == null) return null;
  if (!UNIT_TO_MS[u]) throw new FieldError(flag + ' 必須是 s / ms / us / ns, 收到 ' + JSON.stringify(u));
  return u;
}

// --field key=column 陣列 -> { key: column }
function parseFieldFlags(list, allowed) {
  const out = {};
  for (const f of list || []) {
    const i = f.indexOf('=');
    if (i < 1 || i === f.length - 1) throw new FieldError('--field 格式是 key=欄位名, 收到 ' + JSON.stringify(f));
    const k = f.slice(0, i);
    if (!allowed.includes(k)) throw new FieldError('--field 的 key 只能是 ' + allowed.join(' / ') + ', 收到 ' + k);
    out[k] = f.slice(i + 1);
  }
  return out;
}

// 依可用欄位名決定對應. has(name) 告訴我們來源有沒有這個欄位
//   回傳 { map: { key: column }, units: { key: 'ms' | ... } }
function resolve(aliases, has, overrides, durationKeys, durationUnit) {
  const map = {};
  const units = {};
  for (const key of Object.keys(aliases)) {
    if (overrides[key]) {
      if (!has(overrides[key])) throw new FieldError('--field ' + key + '=' + overrides[key] + ': 來源沒有這個欄位');
      map[key] = overrides[key];
      if (durationKeys.includes(key)) units[key] = unitFromName(overrides[key]);
      continue;
    }
    for (const a of aliases[key]) {
      const name = Array.isArray(a) ? a[0] : a;
      if (has(name)) {
        map[key] = name;
        if (Array.isArray(a)) units[key] = a[1] || unitFromName(name);
        break;
      }
    }
  }
  const unknown = [];
  for (const key of durationKeys) {
    if (!map[key]) continue;
    if (durationUnit) units[key] = durationUnit;
    if (!units[key]) unknown.push(map[key]);
  }
  if (unknown.length) {
    throw new FieldError('判斷不了耗時欄位的單位: ' + unknown.join(', ') + '. 請加 --duration-unit s|ms|us|ns 指定');
  }
  return { map, units };
}

// 取值: 先找字面上的 key (例 "http.method"), 再走巢狀路徑
function getValue(obj, name) {
  if (Object.prototype.hasOwnProperty.call(obj, name)) return obj[name];
  if (!name.includes('.')) return undefined;
  let v = obj;
  for (const p of name.split('.')) {
    if (v === null || typeof v !== 'object') return undefined;
    v = v[p];
  }
  return v;
}

function hasPath(obj, name) { return getValue(obj, name) !== undefined; }

// 耗時值 -> 毫秒. 空值 / "-" / 非數字 -> NaN
//   nginx upstream_response_time 可能是 "0.010, 0.020 : 0.005" (多個 upstream), 相加
const r6 = (x) => Math.round(x * 1e6) / 1e6; // 去掉浮點誤差 (0.035 * 1000 = 35.00000000000001)
function toMs(v, unit) {
  if (typeof v === 'number') return v >= 0 ? r6(v * UNIT_TO_MS[unit]) : NaN;
  if (typeof v !== 'string') return NaN;
  const s = v.trim();
  if (!s || s === '-') return NaN;
  if (/[,:]/.test(s)) {
    let sum = 0;
    for (const p of s.split(/\s*[,:]\s*/)) { const n = Number(p); if (p === '' || isNaN(n)) return NaN; sum += n; }
    return r6(sum * UNIT_TO_MS[unit]);
  }
  const n = Number(s);
  return isNaN(n) || n < 0 ? NaN : r6(n * UNIT_TO_MS[unit]);
}

// 整數欄位 (狀態碼, bytes, 筆數). 有小數就不是整數, 回傳 NaN (由呼叫端記為解析失敗或忽略), 不四捨五入
function toInt(v) {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() && v.trim() !== '-' ? Number(v) : NaN;
  return Number.isInteger(n) ? n : NaN;
}

// 輸出的毫秒數字統一到小數 2 位 (aggregate 與 routes 共用)
function round2(x) { return x === null || x === undefined ? null : Math.round(x * 100) / 100; }

// "GET /a?b HTTP/1.1" -> { method, path }, 認不得回傳 null
const RE_REQUEST = /^([A-Za-z]+) (\S+)(?: HTTP\/[\d.]+)?$/;
function splitRequest(s) {
  if (typeof s !== 'string') return null;
  const m = RE_REQUEST.exec(s);
  return m ? { method: m[1], path: m[2] } : null;
}

module.exports = {
  RECORD_ALIASES, ROUTE_ALIASES, ROUTE_DURATION_KEYS, TRACE_ALIASES,
  resolve, parseFieldFlags, parseUnit, getValue, hasPath, toMs, toInt, round2, splitRequest, unitFromName, FieldError
};
