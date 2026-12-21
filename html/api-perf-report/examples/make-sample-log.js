#!/usr/bin/env node
// 產生虛構的線上書店 (Bookshelf) nginx access log 與 PHP-FPM slowlog. 用來做 data.js 範例與效能測試
// 用法: node make-sample-log.js --lines 500000 --days 2 --out access.log [--slowlog php-slow.log] [--seed 7]
//   格式: combined + $request_time + $upstream_response_time (nginx 內建名稱 combined_rt_urt)
//   時間寫成 +08:00 (nginx 帶 +0800; slowlog 不帶時區, 由 build.js 的 --tz 預設 +08:00 解讀)
//   同樣的 seed 產生同樣的內容. 資料全是虛構的
'use strict';
const fs = require('fs');

const args = { lines: 50000, days: 2, out: '', slowlog: '', seed: 7, start: '2026-12-15' };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) {
  const k = argv[i].replace(/^--/, '');
  if (!(k in args)) { process.stderr.write('不認得的參數: ' + argv[i] + '\n'); process.exit(2); }
  args[k] = typeof args[k] === 'number' ? Number(argv[i + 1]) : argv[i + 1];
}
if (!args.out) { process.stderr.write('用法: node make-sample-log.js --lines N --days D --out FILE [--slowlog FILE] [--seed N]\n'); process.exit(2); }

// 決定性亂數 (mulberry32)
let s = args.seed >>> 0;
function rnd() { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
function gauss() { return Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd()); }
const pick = (a) => a[Math.floor(rnd() * a.length)];
const hex = (n) => { let o = ''; for (let i = 0; i < n; i++) o += '0123456789abcdef'[Math.floor(rnd() * 16)]; return o; };
const uuid = () => hex(8) + '-' + hex(4) + '-4' + hex(3) + '-a' + hex(3) + '-' + hex(12);
const id = (max) => String(1 + Math.floor(rnd() * max));

// [權重, 方法, 路徑產生器, 中位數 ms, 離散度, 回應 bytes, 4xx 機率, 5xx 機率, slowlog 位置]
const ROUTES = [
  [180, 'POST', () => '/api/events', 9, 0.5, 2, 0.002, 0, null],
  [120, 'GET', () => '/api/books/' + id(90000), 45, 0.6, 5200, 0.01, 0, null],
  [70, 'GET', () => '/api/books?page=' + id(40) + '&sort=' + pick(['new', 'popular', 'price']), 80, 0.6, 24000, 0, 0, null],
  [60, 'GET', () => '/api/search?q=' + pick(['dune', 'tolkien', 'cooking', 'python', 'history', 'poetry']), 260, 0.9, 18000, 0.002, 0.0005, 'app/Services/SearchService.php:88'],
  [45, 'GET', () => '/api/covers/' + hex(32), 18, 0.7, 48000, 0.02, 0, null],
  [40, 'GET', () => '/api/recommendations/' + id(400000), 620, 0.8, 9000, 0, 0.002, 'app/Services/RecommendationService.php:142'],
  [35, 'GET', () => '/api/books/' + id(90000) + '/reviews', 70, 0.7, 7000, 0, 0, null],
  [30, 'GET', () => '/api/cart', 35, 0.5, 1800, 0.03, 0, null],
  [22, 'POST', () => '/api/cart/items', 60, 0.6, 1900, 0.04, 0.0005, null],
  [18, 'GET', () => '/api/users/me', 25, 0.5, 900, 0.08, 0, null],
  [14, 'GET', () => '/api/authors/' + id(12000), 55, 0.6, 3100, 0.01, 0, null],
  [12, 'GET', () => '/api/categories', 15, 0.4, 4000, 0, 0, null],
  [10, 'POST', () => '/api/auth/login', 180, 0.4, 600, 0.12, 0, null],
  [9, 'POST', () => '/api/auth/refresh', 30, 0.4, 500, 0.05, 0, null],
  [8, 'GET', () => '/api/orders', 120, 0.7, 6500, 0.01, 0, 'app/Repositories/OrderRepository.php:57'],
  [7, 'GET', () => '/api/orders/' + uuid(), 90, 0.6, 2600, 0.03, 0, null],
  [6, 'GET', () => '/api/wishlist', 40, 0.5, 2100, 0.01, 0, null],
  [5, 'GET', () => '/api/inventory/978' + String(Math.floor(rnd() * 1e10)).padStart(10, '0'), 140, 0.7, 300, 0.02, 0.001, 'app/Clients/WarehouseClient.php:31'],
  [4, 'POST', () => '/api/purchase', 900, 0.6, 1200, 0.05, 0.01, 'app/Services/PaymentService.php:203'],
  [3, 'POST', () => '/api/books/' + id(90000) + '/reviews', 110, 0.5, 700, 0.06, 0, null],
  [3, 'DELETE', () => '/api/cart/items/' + id(5000000), 45, 0.5, 0, 0.02, 0, null],
  [2, 'PATCH', () => '/api/users/me', 95, 0.5, 900, 0.05, 0, null],
  [2, 'POST', () => '/api/wishlist', 50, 0.5, 300, 0.02, 0, null],
  [1, 'GET', () => '/api/reports/sales?month=' + pick(['2026-10', '2026-11']), 2400, 0.5, 90000, 0, 0.02, 'app/Reports/SalesReport.php:64'],
  [15, 'OPTIONS', () => pick(['/api/cart', '/api/events', '/api/books/' + id(90000)]), 1, 0.3, 0, 0, 0, null],
  [12, 'GET', () => pick(['/static/app.js', '/static/app.css', '/favicon.ico', '/health']), 2, 0.4, 30000, 0.01, 0, null]
];
// 長尾: 流量少的 API (示範分頁與篩選)
const TAIL = ['publishers', 'series', 'genres', 'awards', 'bookclubs', 'events/calendar', 'gift-cards', 'coupons', 'newsletter', 'stores',
  'stores/nearby', 'shipping/rates', 'returns', 'invoices', 'addresses', 'wallet', 'notifications', 'preferences', 'reading-list',
  'highlights', 'notes', 'badges', 'quotes', 'audiobooks', 'ebooks', 'samples', 'bundles', 'preorders', 'bestsellers', 'new-releases',
  'staff-picks', 'banners', 'faq', 'help/articles', 'feedback', 'admin/users', 'admin/orders', 'admin/books', 'admin/imports',
  'admin/exports', 'admin/audit-log', 'admin/settings', 'admin/reports/daily', 'admin/cache', 'admin/jobs'];
TAIL.forEach((name, i) => {
  const median = 15 + Math.floor(rnd() * (name.startsWith('admin') ? 900 : 250));
  ROUTES.push([0.1 + rnd() * 1.2, 'GET', () => '/api/' + name, median, 0.5 + rnd() * 0.5, 800 + Math.floor(rnd() * 12000), 0.02, name.startsWith('admin') ? 0.004 : 0, null]);
  if (i % 3 === 0) ROUTES.push([0.05 + rnd() * 0.4, 'GET', () => '/api/' + name + '/' + id(3000), median * 0.7, 0.5, 1500, 0.04, 0, null]);
  if (i % 4 === 1) ROUTES.push([0.05 + rnd() * 0.3, pick(['POST', 'PUT', 'PATCH']), () => '/api/' + name, median * 1.4, 0.5, 600, 0.08, 0.002, null]);
});
const TOTAL_W = ROUTES.reduce((a, r) => a + r[0], 0);
function route() { let x = rnd() * TOTAL_W; for (const r of ROUTES) { x -= r[0]; if (x <= 0) return r; } return ROUTES[0]; }

// 一天的流量曲線 (+08:00 的小時): 晚上高, 清晨低
const CURVE = [0.6, 0.45, 0.35, 0.3, 0.3, 0.35, 0.5, 0.7, 0.85, 0.9, 0.95, 1, 1, 0.95, 0.9, 0.95, 1.05, 1.15, 1.3, 1.45, 1.5, 1.4, 1.1, 0.8];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n) => String(n).padStart(2, '0');
const OFFSET_MS = 8 * 3600000; // +08:00
// t 轉成 +08:00 的牆上時間: 先加 8 小時, 再用 getUTC* 讀
function nginxTime(t) { const d = new Date(t + OFFSET_MS); return p2(d.getUTCDate()) + '/' + MON[d.getUTCMonth()] + '/' + d.getUTCFullYear() + ':' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + ':' + p2(d.getUTCSeconds()) + ' +0800'; }
function fpmTime(t) { const d = new Date(t + OFFSET_MS); return p2(d.getUTCDate()) + '-' + MON[d.getUTCMonth()] + '-' + d.getUTCFullYear() + ' ' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + ':' + p2(d.getUTCSeconds()); }
const UA = ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_2) Safari/605.1', 'Bookshelf-iOS/3.2.1', 'Bookshelf-Android/3.2.0'];

// 時間: 從 start 00:00 (+08:00) 起 days 天, 依曲線分配
const start = Date.parse(args.start + 'T00:00:00+08:00');
const hours = args.days * 24;
const weights = []; for (let h = 0; h < hours; h++) weights.push(CURVE[h % 24]);
const wsum = weights.reduce((a, b) => a + b, 0);
const out = fs.openSync(args.out, 'w');
const slow = args.slowlog ? fs.openSync(args.slowlog, 'w') : null;
let buf = [];
let sbuf = [];
let written = 0;
const FLUSH = 5000;

for (let h = 0; h < hours; h++) {
  const n = Math.round(args.lines * weights[h] / wsum);
  // 第一天 04:00-06:00 推薦服務變慢 (示範圖上的尖峰)
  const incident = h === 4 || h === 5;
  const times = []; for (let i = 0; i < n; i++) times.push(start + h * 3600000 + Math.floor(rnd() * 3600000));
  times.sort((a, b) => a - b);
  for (const t of times) {
    const r = route();
    const [, method, mk, median, sigma, bytes, p4, p5, loc] = r;
    let ms = median * Math.exp(sigma * gauss());
    if (incident && mk === ROUTES[5][2]) ms *= 4;
    if (incident) ms *= 1.3;
    let status = method === 'POST' && rnd() < 0.5 ? 201 : 200;
    const x = rnd();
    if (x < p5) status = pick([500, 502, 504]);
    else if (x < p5 + p4) status = pick([400, 401, 404, 422, 429]);
    else if (rnd() < 0.002) status = 499;
    const p = mk();
    const rt = (ms / 1000).toFixed(3);
    const urt = p.startsWith('/static') || p === '/favicon.ico' ? '-' : (Math.max(0, ms - 1) / 1000).toFixed(3);
    const ip = '10.' + Math.floor(rnd() * 255) + '.' + Math.floor(rnd() * 255) + '.' + Math.floor(rnd() * 255);
    buf.push(ip + ' - - [' + nginxTime(t) + '] "' + method + ' ' + p + ' HTTP/1.1" ' + status + ' ' + (status >= 400 ? 120 : Math.round(bytes * (0.6 + rnd() * 0.8))) +
      ' "-" "' + pick(UA) + '" ' + rt + ' ' + urt);
    if (slow && loc && ms > 1500 && rnd() < 0.5) {
      const top = pick(['PDOStatement->execute()', 'curl_exec()', 'usleep()', 'Redis->get()']);
      const st = top === 'curl_exec()' ? 'vendor/guzzlehttp/guzzle/src/Handler/CurlHandler.php:44' : 'vendor/laravel/framework/src/Illuminate/Database/Connection.php:416';
      sbuf.push('\n[' + fpmTime(t) + ']  [pool www] pid ' + (1000 + Math.floor(rnd() * 9000)) + '\nscript_filename = /srv/bookshelf/public/index.php\n' +
        '[0x00007f' + hex(10) + '] ' + top + ' /srv/bookshelf/' + st + '\n' +
        '[0x00007f' + hex(10) + '] handle() /srv/bookshelf/' + loc + '\n' +
        '[0x00007f' + hex(10) + '] dispatch() /srv/bookshelf/vendor/laravel/framework/src/Illuminate/Routing/Router.php:740\n');
    }
    if (buf.length >= FLUSH) { fs.writeSync(out, buf.join('\n') + '\n'); written += buf.length; buf = []; }
    if (sbuf.length >= 500) { fs.writeSync(slow, sbuf.join('')); sbuf = []; }
  }
  // 少量壞行 (TLS 掃描)
  if (h % 7 === 3) buf.push('10.9.9.9 - - [' + nginxTime(start + h * 3600000 + 1000) + '] "\\x16\\x03\\x01\\x00\\xA5" 400 157 "-" "-" 0.001 -');
}
if (buf.length) { fs.writeSync(out, buf.join('\n') + '\n'); written += buf.length; }
if (slow) { if (sbuf.length) fs.writeSync(slow, sbuf.join('')); fs.closeSync(slow); }
fs.closeSync(out);
process.stderr.write('寫入 ' + written + ' 行: ' + args.out + (args.slowlog ? ', slowlog: ' + args.slowlog : '') + '\n');
