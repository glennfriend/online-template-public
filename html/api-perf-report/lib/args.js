// CLI 參數: 說明文字與解析. 只做 "字串 -> 選項物件" 與基本檢查, 不讀檔
'use strict';
const F = require('./fields');
const { PRESETS } = require('./sources/nginx');

class UsageError extends Error {}

const DEFAULT_TZ = '+08:00';

const HELP = `用法: node build.js --input 檔案 [--input 檔案2 ...] --out report.html [選項]

輸入
  --input FILE           來源檔, 可重複 (同一種格式才能合併). .gz 直接讀
  --format NAME          來源格式, 預設 auto (看內容判斷)
  --traces FILE          慢堆疊檔 (選填, 第二個分頁), 可重複
  --traces-format NAME   慢堆疊格式, 預設 auto
  --list-formats         列出所有格式

輸出 (至少一個)
  --out FILE.html        單檔報表
  --out-data FILE        標準資料檔: .js (window.API_PERF_DATA = ...) 或 .json

報表文字
  --title TEXT           標題, 預設 "API 效能分析". 要帶產品名就寫進標題
  --source TEXT          --input 資料的來源說明, 例 "Production nginx access log".
                         顯示在 "API 比較" 分頁的工具列與頁底. 沒給就不顯示
  --traces-source TEXT   --traces 資料的來源說明, 例 "Production PHP-FPM slowlog".
                         顯示在慢堆疊分頁的工具列與頁底. 沒給 --traces 時不能用
  --traces-label TEXT    慢堆疊分頁名稱, 預設依格式 (fpm-slowlog: PHP-FPM 慢日誌)

彙總規則 (逐筆請求的來源)
  --tz ZONE              分日, 分小時與顯示用的時區, 預設 ${DEFAULT_TZ} (UTC+8). 可給 UTC 或其他固定位移.
                         來源時間沒寫時區時, 也當作這個時區的時間
  --slow-ms N            慢請求門檻, 預設 1000
  --include-prefix P     只納入路徑以 P 開頭的請求, 可重複. 預設全部
  --exclude-methods L    排除的方法, 逗號分隔, 預設 OPTIONS. 給空字串 = 不排除
  --path-rule 'RE=>REP'  自訂路徑正規化 (JS RegExp, 對整條路徑取代), 可重複

欄位與單位
  --nginx-format F       nginx 格式: 內建名稱 (${Object.keys(PRESETS).join(', ')}) 或完整 log_format 字串
  --field key=欄位       指定欄位對應, 可重複. key: time, method, path, request, status, bytes, duration (逐筆);
                         date, method, path, count, avg, p50, p95, p99, max, total, slow, status_4xx, status_5xx, bytes (已彙總)
  --trace-field key=欄位 慢堆疊表格的欄位對應. key: date, fn, location, count
  --duration-unit U      耗時單位 s / ms / us / ns. 欄位名看不出單位時必填
  --app-prefix P         fpm-slowlog: app 程式碼的路徑前綴, 顯示時去掉
  --csv-delimiter D      CSV 分隔符號, 預設看表頭 (tab 或逗號). 分號分隔的 CSV 要給 ';'
  --max-invalid-ratio R  解析失敗比例上限, 預設 0.2, 超過就停止並印出失敗的行
`;

function parseArgs(argv) {
  const o = {
    inputs: [], format: 'auto', traces: [], tracesFormat: 'auto', out: null, outData: null,
    title: '', source: '', tracesSource: '', tracesLabel: '', tz: DEFAULT_TZ, slowMs: 1000,
    includePrefixes: [], excludeMethods: ['OPTIONS'], pathRules: [],
    nginxFormat: '', fieldList: [], traceFieldList: [], durationUnit: null, appPrefix: '', csvDelimiter: '',
    maxInvalidRatio: 0.2, help: false, listFormats: false
  };
  const single = { '--format': 'format', '--traces-format': 'tracesFormat', '--out': 'out', '--out-data': 'outData', '--title': 'title', '--source': 'source', '--traces-source': 'tracesSource', '--traces-label': 'tracesLabel', '--tz': 'tz', '--nginx-format': 'nginxFormat', '--app-prefix': 'appPrefix', '--csv-delimiter': 'csvDelimiter' };
  const multi = { '--input': 'inputs', '--traces': 'traces', '--include-prefix': 'includePrefixes', '--path-rule': 'pathRules', '--field': 'fieldList', '--trace-field': 'traceFieldList' };
  for (let i = 0; i < argv.length; i++) {
    let a = argv[i];
    let v;
    const eq = a.indexOf('=');
    if (a.startsWith('--') && eq > 0) { v = a.slice(eq + 1); a = a.slice(0, eq); }
    const take = () => {
      if (v !== undefined) return v;
      if (i + 1 >= argv.length) throw new UsageError(a + ' 後面要接值');
      return argv[++i];
    };
    if (a === '--help' || a === '-h') o.help = true;
    else if (a === '--list-formats') o.listFormats = true;
    else if (single[a]) o[single[a]] = take();
    else if (multi[a]) o[multi[a]].push(take());
    else if (a === '--slow-ms') { o.slowMs = Number(take()); if (!(o.slowMs > 0)) throw new UsageError('--slow-ms 必須是 > 0 的數字'); }
    else if (a === '--max-invalid-ratio') { o.maxInvalidRatio = Number(take()); if (!(o.maxInvalidRatio >= 0 && o.maxInvalidRatio <= 1)) throw new UsageError('--max-invalid-ratio 必須在 0 到 1 之間'); }
    else if (a === '--exclude-methods') o.excludeMethods = take().split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
    else if (a === '--duration-unit') {
      try { o.durationUnit = F.parseUnit(take(), '--duration-unit'); } catch (e) { throw new UsageError(e.message); }
    } else throw new UsageError('不認得的參數: ' + a + ' (看 --help)');
  }
  if (o.csvDelimiter === '\\t' || o.csvDelimiter === 'tab') o.csvDelimiter = '\t';
  return o;
}

// 檢查 "要做什麼" 的組合 (help / list-formats 不需要)
function checkJob(o) {
  if (!o.inputs.length) throw new UsageError('缺少 --input (看 --help)');
  if (!o.out && !o.outData) throw new UsageError('缺少輸出: --out FILE.html 或 --out-data FILE.js|.json');
  if (o.outData && !/\.(js|json)$/i.test(o.outData)) throw new UsageError('--out-data 的副檔名要是 .js 或 .json');
}

module.exports = { parseArgs, checkJob, HELP, UsageError };
