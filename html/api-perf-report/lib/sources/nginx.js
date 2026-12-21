// 來源: Nginx access log 文字 (一行一筆)
//   用 log_format 字串解析: 每個 $變數 變成一個欄位, 其他字照字面比對
//   --nginx-format 可給內建名稱或完整 log_format 字串; 沒給就拿檔案前幾行試內建格式
//   需要的變數: 時間 ($time_local / $time_iso8601 / $msec), 請求 ($request, 或 $request_method + $request_uri / $uri),
//   耗時 ($request_time, 或用 --field duration=upstream_response_time). 選用: $status, $body_bytes_sent / $bytes_sent
'use strict';
const F = require('../fields');
const T = require('../time');

const COMBINED = '$remote_addr - $remote_user [$time_local] "$request" $status $body_bytes_sent "$http_referer" "$http_user_agent"';
const PRESETS = {
  'combined_rt': COMBINED + ' $request_time',
  'combined_rt_urt': COMBINED + ' $request_time $upstream_response_time',
  'main_rt': COMBINED + ' "$http_x_forwarded_for" $request_time',
  'main_rt_urt': COMBINED + ' "$http_x_forwarded_for" $request_time $upstream_response_time'
};

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// log_format 字串 -> { re, vars }
function compile(format) {
  const vars = [];
  let re = '^';
  const tokens = format.split(/(\$[A-Za-z_][A-Za-z0-9_]*)/);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t) continue;
    if (t[0] !== '$') { re += escapeRe(t).replace(/ /g, '\\s+'); continue; }
    vars.push(t.slice(1));
    // 變數的值一直到下一段字面文字的第一個字元為止
    let next = '';
    for (let k = i + 1; k < tokens.length; k++) if (tokens[k]) { next = tokens[k]; break; }
    if (!next) re += '(\\S*)';
    else if (next[0] === '$') throw new F.FieldError('log_format 裡兩個變數之間沒有分隔字元, 無法解析: ' + t + next);
    else if (next[0] === ' ') re += '(\\S*)';
    else re += '([^' + escapeRe(next[0]) + ']*)';
  }
  return { re: new RegExp(re + '\\s*$'), vars };
}

// 前幾行有 8 成以上符合才算這個格式
function fits(format, sample) {
  const { re } = compile(format);
  const ok = sample.filter((l) => re.test(l)).length;
  return ok > 0 && ok >= sample.length * 0.8;
}

// 使用者給的 --nginx-format (內建名稱或 log_format 字串) -> log_format 字串
function given(opts) {
  if (!opts.nginxFormat) return null;
  const f = PRESETS[opts.nginxFormat] || opts.nginxFormat;
  if (!f.includes('$')) throw new F.FieldError('--nginx-format 不是內建名稱 (' + Object.keys(PRESETS).join(', ') + '), 也不像 log_format 字串');
  return f;
}

// 有給 --nginx-format 就用它; 沒給就拿前幾行試內建格式. 都不符合回傳 null
function resolveFormat(opts, sample) {
  const f = given(opts);
  if (f) return f;
  for (const name of Object.keys(PRESETS)) if (fits(PRESETS[name], sample)) return PRESETS[name];
  return null;
}

module.exports = {
  name: 'nginx',
  kind: 'records',
  summary: 'Nginx access log 文字 (combined 後面帶 $request_time 等, 或用 --nginx-format 指定 log_format)',
  PRESETS,
  compile,
  detect(sample, opts) {
    const f = given(opts || {});
    return f ? fits(f, sample) : resolveFormat({}, sample) !== null;
  },
  createReader(ctx) {
    const format = resolveFormat(ctx.opts, ctx.sample);
    if (!format) {
      throw new F.FieldError('前幾行不符合內建的 nginx 格式 (' + Object.keys(PRESETS).join(', ') + '). 請用 --nginx-format \'你的 log_format 字串\' 指定');
    }
    const { re, vars } = compile(format);
    const idx = (n) => vars.indexOf(n) + 1; // match 的 group 序號, 0 = 沒有
    const pick = (...names) => { for (const n of names) if (idx(n)) return idx(n); return 0; };
    const fieldOverride = F.parseFieldFlags(ctx.opts.fieldList, ['time', 'method', 'path', 'status', 'bytes', 'duration']);
    const over = (key) => (fieldOverride[key] ? idx(fieldOverride[key].replace(/^\$/, '')) || -1 : 0);
    for (const k of Object.keys(fieldOverride)) if (over(k) < 0) throw new F.FieldError('--field ' + k + '=' + fieldOverride[k] + ': log_format 裡沒有這個變數');

    const gTime = over('time') || pick('time_iso8601', 'time_local', 'msec');
    const gReq = pick('request');
    const gMethod = over('method') || pick('request_method');
    const gPath = over('path') || pick('request_uri', 'uri');
    const gStatus = over('status') || pick('status');
    const gBytes = over('bytes') || pick('body_bytes_sent', 'bytes_sent');
    const gDur = over('duration') || pick('request_time');
    let unit = ctx.opts.durationUnit || 's'; // nginx 的 *_time 變數單位都是秒
    if (fieldOverride.duration && !ctx.opts.durationUnit) unit = F.unitFromName(fieldOverride.duration) || 's';

    if (!gTime) throw new F.FieldError('log_format 沒有時間變數 ($time_local / $time_iso8601 / $msec)');
    if (!gReq && !(gMethod && gPath)) throw new F.FieldError('log_format 沒有 $request (或 $request_method + $request_uri)');
    if (!gDur) throw new F.FieldError('log_format 沒有 $request_time. 若要用其他耗時變數, 加 --field duration=變數名');

    const tz = ctx.opts.tzMin;
    const durVar = vars[gDur - 1];
    const note = durVar === 'request_time'
      ? '耗時用 Nginx $request_time: 從讀到請求到送完回應, 包含等待上游 (例 PHP-FPM) 與傳輸的時間'
      : durVar === 'upstream_response_time'
        ? '耗時用 Nginx $upstream_response_time: 只算等待上游回應的時間, 不含傳給用戶端的時間'
        : '耗時用 Nginx $' + durVar + ' (單位 ' + unit + ')';
    return {
      note,
      push(line) {
        const m = re.exec(line);
        if (!m) return ctx.invalid(line, '不符合 log_format');
        const t = T.parseTime(m[gTime], tz);
        if (isNaN(t)) return ctx.invalid(line, '時間認不得: ' + m[gTime]);
        let method, path;
        if (gMethod && gPath) { method = m[gMethod]; path = m[gPath]; }
        else {
          const r = F.splitRequest(m[gReq]);
          if (!r) return ctx.invalid(line, '$request 認不得: ' + m[gReq].slice(0, 80));
          method = r.method; path = r.path;
        }
        // 耗時是 "-" 之類的值時 ms 為 NaN: 先看會不會被排除, 沒被排除才算解析失敗 (彙總時判斷)
        ctx.emit({
          t, method, path,
          ms: F.toMs(m[gDur], unit),
          status: gStatus ? F.toInt(m[gStatus]) : NaN,
          bytes: gBytes ? F.toInt(m[gBytes]) : NaN
        }, line);
      },
      end() {}
    };
  }
};
