// 路徑正規化: 去掉 query string 與 #, 把數字 / UUID / hash 類片段換成 :id, 再套自訂規則
//   預設規則逐段比對 (以 / 切開的每一段整段符合才換)
//   自訂規則 "REGEX=>REPLACEMENT" 對整條路徑做取代 (JS RegExp, 全域), 依序套用在預設規則之後
'use strict';

const DEFAULT_SEGMENT_RULES = [
  { name: '數字', re: /^\d+$/ },
  { name: 'UUID', re: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i },
  { name: '16 碼以上的 hex (含數字)', re: /^(?=[a-f]*\d)[0-9a-f]{16,}$/i },
  { name: '20 碼以上的英數 token (含數字)', re: /^(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{20,}$/ }
];

class PathRuleError extends Error {}

// "REGEX=>REPLACEMENT" -> { re, rep, text }
function parseRule(text) {
  const i = text.indexOf('=>');
  if (i < 1) throw new PathRuleError('--path-rule 格式是 "REGEX=>取代文字", 收到 ' + JSON.stringify(text));
  let re;
  try { re = new RegExp(text.slice(0, i), 'g'); }
  catch (e) { throw new PathRuleError('--path-rule 的 REGEX 不合法: ' + e.message); }
  return { re, rep: text.slice(i + 2), text };
}

// rules: 自訂規則字串陣列. 回傳 normalize(rawPath) -> 正規化路徑
function createNormalizer(rules = []) {
  const custom = rules.map(parseRule);
  const seg = DEFAULT_SEGMENT_RULES;
  return function normalize(rawPath) {
    let p = rawPath;
    const q = p.search(/[?#]/);
    if (q >= 0) p = p.slice(0, q);
    const parts = p.split('/');
    for (let i = 0; i < parts.length; i++) {
      const s = parts[i];
      if (!s) continue;
      for (let k = 0; k < seg.length; k++) if (seg[k].re.test(s)) { parts[i] = ':id'; break; }
    }
    p = parts.join('/');
    for (const r of custom) p = p.replace(r.re, r.rep);
    return p || '/';
  };
}

// 給頁底 "資料範圍" 的一句說明
function describe(rules = []) {
  return '依 HTTP 方法與路徑分組, 去掉 query string, 數字, UUID, hash 類片段換成 :id' +
    (rules.length ? ', 自訂規則 ' + rules.join(' ; ') : '') + '. 路徑是規則推定, 可能合併不同資源';
}

// 只取路徑, 不含 query / # (給 include prefix 比對用)
function stripQuery(p) { const q = p.search(/[?#]/); return q >= 0 ? p.slice(0, q) : p; }

module.exports = { createNormalizer, describe, stripQuery, DEFAULT_SEGMENT_RULES, PathRuleError };
