// 慢堆疊 -> 每個 view 的 traces. 依 (fn, location) 分組加總筆數, 由多到少排序
//   item: { date ('' = 不知道日期), fn, location (null = 沒有 app 程式位置), count }
//   all 拿全部; 每日 view 只拿同一天的. 回傳不在任何每日 view 的筆數 (只算進 all)
'use strict';

function group(items) {
  const m = new Map();
  for (const it of items) {
    const key = it.fn + '\u0000' + (it.location == null ? '' : it.location);
    const g = m.get(key);
    if (g) g.count += it.count;
    else m.set(key, { fn: it.fn, location: it.location == null ? null : it.location, count: it.count });
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.fn.localeCompare(b.fn));
}

function attachTraces(views, items) {
  const byDate = new Map();
  for (const it of items) {
    if (byDate.has(it.date)) byDate.get(it.date).push(it); else byDate.set(it.date, [it]);
  }
  let unmatched = 0;
  const dayViews = new Set(views.filter((v) => v.id !== 'all').map((v) => v.id));
  for (const [date, list] of byDate) if (!dayViews.has(date) && views.length > 1) unmatched += list.reduce((s, i) => s + i.count, 0);
  for (const v of views) v.traces = group(v.id === 'all' ? items : byDate.get(v.id) || []);
  return { unmatched };
}

module.exports = { attachTraces };
