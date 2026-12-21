// 來源格式登記表. 加新格式: 在這個目錄寫一個模組, 再加進下面的陣列 (順序 = 自動判斷時的優先順序)
//
// 來源模組的介面
//   name          --format / --traces-format 用的名稱
//   kind          'records' (逐筆請求) | 'routes' (已彙總的每支 API) | 'traces' (慢堆疊) | 'canonical' (標準資料檔)
//   summary       一行說明, 列在 --list-formats 與錯誤訊息
//   detect(sample, opts) -> boolean   sample: 檔案前 20 個非空行. 只看內容, 不看副檔名
//   createReader(ctx) -> { push(line), end(), keepBlank?, note? }    (canonical 沒有, 改用 parse(text))
//     keepBlank: 空行也要交給 push (CSV 引號內的空行); note: 一句說明耗時從哪個欄位來, 列在頁底
//     ctx.opts                      CLI 參數 (見 build.js parseArgs)
//     ctx.sample                    同 detect 的 sample
//     ctx.emit(item, rawLine)       交出一筆: records -> { t, method, path, ms, status, bytes } (ms 可為 NaN, 沒被排除才算失敗)
//                                             routes  -> { date, method, path, count, avg_ms, ... }
//                                             traces  -> { date, fn, location, count }
//     ctx.invalid(rawLine, reason)  這行解析失敗 (會計數, 前幾筆印出原文)
//     不是資料的行 (表頭, 堆疊的中間行) 直接略過, 不呼叫任何東西
//   createReader 找不到必要欄位時丟 FieldError, 說明要加什麼參數
'use strict';

const nginx = require('./nginx');
const jsonl = require('./jsonl');
const csv = require('./csv');
const routes = require('./routes');
const fpm = require('./fpm-slowlog');
const traces = require('./traces-table');
const canonical = require('./canonical');

// --input 可用的格式
const INPUT = [canonical, nginx, jsonl, routes.json, routes.csv, csv];
// --traces 可用的格式
const TRACES = [fpm, traces.json, traces.csv];

function find(list, name) { return list.find((s) => s.name === name) || null; }

// 回傳符合的格式清單 (通常 0 或 1 個)
function detect(list, sample, opts) { return list.filter((s) => s.detect(sample, opts || {})); }

module.exports = { INPUT, TRACES, find, detect };
