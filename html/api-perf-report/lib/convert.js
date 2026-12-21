// 轉換流程: 輸入檔 -> 讀取 (read-inputs) -> 依來源種類彙總 -> 標準資料格式
//   只讀檔, 不寫檔. 錯誤一律丟 ConvertError (訊息給人看)
//   來源種類 (kind): canonical 原樣讀入 / records 逐筆請求 / routes 已彙總的每支 API. 慢堆疊另外讀, 掛到每個 view
'use strict';
const S = require('./sources');
const L = require('./lines');
const T = require('./time');
const P = require('./path-rules');
const R = require('./read-inputs');
const aggregate = require('./aggregate');
const routes = require('./routes');
const { attachTraces } = require('./traces');

const { ConvertError } = R;

// 標準資料檔: 原樣讀入, 只套用 --title / --source / --traces-source
//   格式對不對由 build.js 之後的 schema 檢查負責; 這裡只在要覆寫的位置不是 object 時報錯
async function fromCanonical(picked, opts) {
  if (picked.length > 1) throw new ConvertError('標準資料檔一次只能給一個');
  if (opts.traces.length) throw new ConvertError('標準資料檔已含 traces, 不能再加 --traces');
  let data;
  try { data = picked[0].src.parse(await L.readAll(picked[0].file)); }
  catch (e) { throw new ConvertError('標準資料檔讀取失敗: ' + e.message); }
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(data) || !isObj(data.meta)) return data;
  const set = (key, field, value) => {
    if (!value) return;
    if (data.meta[key] == null) data.meta[key] = {};
    if (!isObj(data.meta[key])) throw new ConvertError('標準資料檔的 meta.' + key + ' 不是 object, 無法套用覆寫');
    data.meta[key][field] = value;
  };
  if (opts.title) data.meta.title = opts.title;
  if (opts.tracesSource && !(Array.isArray(data.views) && data.views.some((v) => v && Array.isArray(v.traces)))) {
    throw new ConvertError('--traces-source 說明慢堆疊資料, 但標準資料檔沒有 traces');
  }
  set('requests', 'source', opts.source);
  set('traces', 'source', opts.tracesSource);
  return data;
}

// 逐筆請求 -> 每天每支 API 的統計. 回傳 { views, report, notes }
async function fromRecords(picked, opts, normalize) {
  const agg = aggregate.createAggregator({ tzMin: opts.tzMin, slowMs: opts.slowMs, includePrefixes: opts.includePrefixes, excludeMethods: opts.excludeMethods, normalize });
  const st = await R.readInputs(picked, opts, agg.add);
  R.checkInvalid(st, opts, '--input');
  const r = agg.finish({ lines: st.lines, invalid: st.invalid });
  if (!r.views.length) throw new ConvertError('讀到 ' + st.items + ' 筆, 但全部被排除 (--include-prefix / --exclude-methods), 沒有可彙總的請求');
  return {
    views: r.views,
    report: { lines: st.lines, included: r.included, excluded: r.excluded, invalid: st.invalid, invalidSamples: st.samples, span: r.views[0].span },
    notes: st.notes.concat(aggregate.NOTES)
  };
}

// 已彙總的每支 API -> 照列合併. 回傳 { views, report, notes }
async function fromRoutes(picked, opts, normalize) {
  const rows = [];
  const st = await R.readInputs(picked, opts, (row) => { rows.push(row); });
  R.checkInvalid(st, opts, '--input');
  let r;
  try { r = routes.buildRouteViews(rows, { normalize, includePrefixes: opts.includePrefixes, excludeMethods: opts.excludeMethods }); }
  catch (e) { throw new ConvertError(e.message); }
  if (!r.views.length) throw new ConvertError('讀到 ' + st.items + ' 列, 但全部被排除, 沒有可顯示的 API');
  const all = r.views[0];
  all.counts.lines = st.lines;
  all.counts.invalid = st.invalid;
  return {
    views: r.views,
    report: { lines: st.lines, included: all.counts.included, excluded: r.excluded, invalid: st.invalid, invalidSamples: st.samples, span: all.span || null },
    notes: st.notes.concat(routes.NOTES)
  };
}

const BUILDERS = { records: fromRecords, routes: fromRoutes };

// 慢堆疊: 讀完掛到 views 上. 回傳 { meta (= meta.traces), format, report }
async function addTraces(views, opts) {
  const picked = await R.chooseFormat(opts.traces, opts.tracesFormat, S.TRACES, '--traces', opts);
  const src = picked[0].src;
  const items = [];
  const st = await R.readInputs(picked, opts, (it) => { items.push(it); });
  R.checkInvalid(st, opts, '--traces');
  const { unmatched } = attachTraces(views, items);
  return {
    meta: { label: opts.tracesLabel || src.defaultLabel, note: src.defaultNote, source: opts.tracesSource || '' },
    format: src.name,
    report: { lines: st.lines, items: items.reduce((s, i) => s + i.count, 0), groups: views[0].traces.length, invalid: st.invalid, unmatched }
  };
}

// 頁底說明: 納入範圍與路徑分組規則
function scopeNotes(opts) {
  const inc = opts.includePrefixes.length ? '只納入路徑以 ' + opts.includePrefixes.join(', ') + ' 開頭的請求' : '納入所有路徑';
  const exc = opts.excludeMethods.length ? ', 排除方法 ' + opts.excludeMethods.join(', ') : '';
  return [inc + exc, P.describe(opts.pathRules)];
}

async function convert(opts) {
  const tz = T.parseTz(opts.tz);
  if (!tz) throw new ConvertError('--tz 只接受 UTC 或固定位移 (例 +08:00, -05:00), 收到 ' + JSON.stringify(opts.tz));
  opts.tzMin = tz.offsetMin;
  let normalize;
  try { normalize = P.createNormalizer(opts.pathRules); }
  catch (e) { throw new ConvertError(e.message); }

  const picked = await R.chooseFormat(opts.inputs, opts.format, S.INPUT, '--input', opts);
  const src = picked[0].src;
  const report = { inputFormat: src.name, traceFormat: null, timezone: tz.label, lines: 0, included: 0, excluded: 0, invalid: 0, invalidSamples: [], routes: 0, span: null, traces: null };
  if (src.kind === 'canonical') return { data: await fromCanonical(picked, opts), report };
  if (opts.tracesSource && !opts.traces.length) throw new ConvertError('--traces-source 說明 --traces 的資料, 但沒有給 --traces');

  const built = await BUILDERS[src.kind](picked, opts, normalize);
  Object.assign(report, built.report);
  const views = built.views;
  const tr = opts.traces.length ? await addTraces(views, opts) : null;
  if (tr) Object.assign(report, { traceFormat: tr.format, traces: tr.report });
  report.routes = views[0].routes.length;

  const data = {
    meta: {
      title: opts.title || 'API 效能分析',
      timezone: tz.label,
      slow_ms: opts.slowMs,
      generated_at: T.stamp(Date.now(), opts.tzMin).slice(0, 16) + ' ' + tz.label,
      notes: scopeNotes(opts).concat(built.notes),
      requests: { source: opts.source || '' }
    },
    views
  };
  if (tr) data.meta.traces = tr.meta; // 沒有慢堆疊就不寫, 頁面不顯示第二個分頁
  return { data, report };
}

module.exports = { convert, ConvertError, formatList: R.formatList };
