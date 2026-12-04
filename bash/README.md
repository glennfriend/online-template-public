# Bash TUI 範本

TUI 是在終端內操作的文字介面. 先載入核心, 再選用需要的模組
可從 `tui-app-template.sh` 開始. 範本預設有五個分頁, 使用全部三個模組

## 模組一覽

| 檔名 | 功能 | 大小 | 依賴 | 公開 API |
| --- | --- | ---: | --- | --- |
| `tui-lib.sh` | 終端、框線、列表、多選、文字窗格、確認與分頁 | 77.9 KB | Bash 4.4+、GNU grep、coreutils、`locale` | `tui_main`、`tui_require`、`tui_panel`、`tui_list_*`、`tui_view_*`、`tui_confirm` |
| `tui-mod-table.sh` | 表格、排序、橫向捲動 | 13.6 KB | 核心 2.0、GNU `sort` | `tui_table_init`、`tui_table_render`、`tui_table_key` |
| `tui-mod-progress.sh` | 背景工作、進度與取消 | 11.2 KB | 核心 2.0、`date`、`sleep` | `tui_progress_start`、`tui_progress_render` |
| `tui-mod-file.sh` | 讀取並顯示檔案預覽 | 9.2 KB | 核心 2.0、`stat`、`od`、`head`、`tail`、`cut`、`tr` | `tui_file_read`、`tui_file_render` |

## 建立工具

1. 複製 `tui-app-template.sh` 為自己的腳本. 在載入區保留核心與需要的模組. 檔案預設放同一目錄, 也可用 `TUI_LIB`、`TUI_MOD_TABLE`、`TUI_MOD_PROGRESS`、`TUI_MOD_FILE` 指定完整路徑
2. 修改 `TABS` 與 `TUI_TAB_LABELS`. 每個 ID 需唯一, 以英文字母或底線開頭, 後接英數字或底線. 保留需要的分頁函式
3. 直接執行腳本. 按 `?` 查看按鍵. 選取值會寫入 stdout, 畫面顯示在 `/dev/tty`

合併單檔時, 保留開頭的 `#!/usr/bin/env bash`. 依序貼上核心整段、需要的模組整段、自己的程式
每段從 `# >>>` 到 `# <<<` 都保留原文. 範本可直接用這些區段取代整個載入區
模組都只依賴核心, 模組彼此的順序可交換. 列表工具只需貼核心
更新時, 將含標記的區段整段換掉

以下分頁可貼到 app 入口之前. 範本的 `TUI_DEMO_BROKEN=1` 會額外開啟故障示範

```bash
declare -a HELLO_LINES=('你好, Bash')
tab_hello_init() { return 0; }
tab_hello_render() {
    tui_panel "$@"
    tui_view_render hello "$(($1 + 1))" "$(($2 + 3))" "$(($3 - 2))" "$(($4 - 4))" HELLO_LINES
}
tab_hello_key() { tui_view_key hello "$1" "$(($3 - 4))"; }
TABS+=(hello)
TUI_TAB_LABELS[hello]='問候'
```

## 公開 API

`source` 只載入函式和初始狀態. 重複載入同一區段會保留設定
模組需要相同主版且至少 2.0 的核心. 缺少核心或版本不符時, 模組會向 stderr 報錯並回傳 1
`tui_main` 是 app 的最後一步, 由它管理終端與訊號

| 函式或變數 | 用法 |
| --- | --- |
| `TUI_LIB_VERSION`, `tui_require major[.minor]` | 讀取 semver (主版.次版.修補版) 或檢查最低版本. 主版必須相同, 次版須達到指定版本. 不符時以狀態 1 離開 |
| `tui_main "$@"` | 啟動 app. 選取回傳 0, 取消回傳 130. 支援 `--help` 與 `--self-test` |
| `TABS`, `TUI_TAB_LABELS[id]` | 分頁 ID 順序與顯示名稱. 未設名稱時顯示 ID |
| `tui_panel x y w h [split [focus [header]]]` | 畫外框. 預設單窗格且顯示分頁列. `split` 為分隔線欄位, `focus` 為左 0 或右 1 |
| `tui_list_init id items matches [source [multi]]` | 登記資料與篩選結果陣列的名稱. 資料索引從 0 開始連續排列. 傳入 `'' multi` 可啟用多選, 每個項目限一行 |
| `tui_list_open_source id output_var` | 將暫存資料檔路徑存到指定變數. 可選用. 寫入以 NUL (零位元組) 分隔的資料, 順序須與陣列相同. 將路徑傳入 `tui_list_init`, lib 會清理檔案. 省略路徑時, lib 會在首次套用非空篩選時建立檔案 |
| `tui_list_render id x y w h focused`, `tui_list_key id action [rows]` | 畫列表與處理按鍵. 畫面含一列狀態. `rows` 為可見資料列數. 省略時沿用上次畫面. Enter 選取會結束 app |
| `tui_list_editing id`, `tui_list_current id`, `TUI_LIST_VALUE` | 查詢是否在編輯篩選, 或讀取游標所在值. 成功時函式回傳 0. 當前值會放進 `TUI_LIST_VALUE` |
| `tui_view_render id x y w h lines [focused]`, `tui_view_key id action [rows [count]]`, `tui_view_reset id` | 畫唯讀文字窗格, 處理捲動, 回到第一列. 傳入文字陣列名稱. `focused=1` 顯示捲動提示. 省略捲動尺寸時沿用上次畫面 |
| `tui_file_read [--defer] path lines [info ...]`, `tui_file_render id x y w h lines [focused]` | 讀取預覽到指定陣列, 將額外資訊放在固定標題下方. `--defer` 將字元清理留到繪圖, 陣列須交給 `tui_file_render`. 捲動沿用 `tui_view_key`, 可見列數為 `h - 1` |
| `tui_table_init id headers rows matches`, `tui_table_render id x y w h focused`, `tui_table_key id action [rows]` | 登記標題、資料及篩選結果陣列, 再繪圖與處理按鍵. 每筆資料為 Tab 分隔的一列. 可見資料列數為 `h - 2`, 省略時沿用上次畫面 |
| `tui_progress_start id total command [args ...]`, `tui_progress_render id x y w [idle_hint [help ...]]` | 啟動工作並畫三列進度. `id` 使用分頁 ID, `total=0` 顯示未知總量. 執行中再次啟動會回傳 1. 可附開始前的提示與說明列 |
| `tui_confirm "訊息"` | 在底部提示列追加 `[y/N]` 並讀取一個按鍵. `y` 或 `Y` 回傳 0, 其餘回傳 1 |

分頁首次開啟才呼叫 `tab_<id>_init`. `tab_<id>_render x y w h` 將內容寫入畫面緩衝
座標從 0 開始. `w` 和 `h` 是面板的寬和高. 列表與文字窗格各有左右內距
登記用的資料與結果陣列需存續到 app 結束. 同類元件各用唯一 ID, 列表與表格也共用 ID 空間
`tab_<id>_key action w h` 收到動作與當下的面板寬高
回傳 0 表示已處理, 1 交給全域按鍵, 2 以上顯示分頁錯誤
`init` 或 `render` 回傳非零也會顯示分頁錯誤. 離開時會從 stderr 印出錯誤記錄的路徑

可在 `source` 之後, `tui_main` 之前覆蓋這些預設設定

| 設定 | 用途 |
| --- | --- |
| `TUI_MIN_W`, `TUI_MIN_H` | 最小尺寸, 預設 40 欄, 10 列. 調整時需保留各元件所需空間 |
| `TUI_GLYPHS`, `TUI_SCROLL`, `TUI_ELLIPSIS` | 框線, 捲軸及省略字元. 請用單欄字元. 框線索引為相接方向的加總. 上 1, 右 2, 下 4, 左 8. 雙欄 ambiguous 環境使用 ASCII 字元組 |
| `TUI_ACCENT_RGB`, `TUI_MUTED_RGB`, `TUI_ERROR_RGB` 與各自的 `_256` 版本 | 焦點, 次要文字及錯誤的顏色. 只要設定 `NO_COLOR` 就停用顏色 |
| `TUI_HINT`, `TUI_HINT_COMPACT`, `TUI_EDIT_HINT`, `TUI_DRAFT`, `TUI_EMPTY` | 底部提示, 篩選草稿 (`%s`) 及空結果提示 |
| `TUI_SMALL_NEED`, `TUI_SMALL_HAVE` | 尺寸警告, 各接受欄數與列數兩個 `%d` |
| `TUI_HELP_TITLE`, `TUI_HELP_CLOSE`, `TUI_HELP_KEYS`, `TUI_HELP_COMPACT`, `TUI_INPUT_KEYS` | 說明文字與按鍵到動作的對照表. 改按鍵時可一併更新說明 |
| `TUI_PROBE=off` | 跳過終端量測, 使用預設字寬 |

`_tui_*` 函式, `_TUI_*` 狀態及 `__*` 區域變數由 lib 保留
公開 API 有不相容變更時才提高主版號. 範本用 `tui_require 2.0` 檢查最低版本

### 隨附模組使用的核心介面

| 介面 | 契約 |
| --- | --- |
| `_tui_module_presentation hint compact [help ...]` | 在繪圖時提供焦點元件的提示與說明. 省略說明列沿用核心預設. 共用導覽列可取 `_TUI_CFG_HELP_NAV` |
| `_tui_module_watch tab poll cancel cleanup quit_hint` | 登記每個分頁最多一個工作. 主迴圈與確認問句都呼叫 `poll idle changed_var`. `idle=1` 表示等鍵空檔. 回呼應迅速返回, 要重畫該分頁時將 `changed_var` 設為 1 |
| `_tui_module_unwatch tab` | 工作已釋放資源後移除登記. 核心會更新離開提示 |
| `_TUI_MODULE_TESTS` | 模組將測試函式附加到此陣列. `_tui_self_test` 建立共同測試環境. `_tui_test_expect` 比對預期值並計數 |

`Esc` 呼叫當前分頁的 `cancel`. `q` 呼叫 `TABS` 中第一個進行中的工作, 並使用它的 `quit_hint`
離開時核心呼叫尚在登記中的 `cleanup`. 回呼須以 0 表示成功
回呼回傳非零或缺少函式時, 核心記錄錯誤到所屬分頁, 並執行清理

## 範本分頁

按 `1` 到 `5` 切換預設分頁. 按 `?` 開啟當前元件的按鍵說明覆蓋層

- `1` 檔案. 範本預設列出 `/usr/bin`, 可用 `TUI_FILES_ROOT` 指定目錄. 按 `Tab` 切到右窗格捲動. 每批按鍵結束才讀取當前檔案
- 檔案預覽取最後 1 MiB 內的最後 2000 行. 每行最多 1000 個字元, 開頭可能接在原始行中間. 標題顯示預覽行數和整檔大小. 回報零位元組但實際可讀的檔案會取開頭最多 1 MiB, 標示大小未知. 前 8 KiB 含 NUL (零位元組) 會標示二進位檔. 目錄、特殊檔與讀取錯誤會顯示原因. 控制字元和無效 UTF-8 以 `?` 代替
- `2` 長列表. 有 300 筆合成資料, 用來測試捲動與篩選
- `3` 表格. 用 `[` 和 `]` 左右捲欄並選擇目前欄. 目前欄是標有 `>` 的最左欄. `s` 依目前欄的文字排序, 同欄依序切換升冪、降冪、原順序, 游標會跟著原資料列. 欄寬由標題、可見內容與面板寬度決定. `/` 搜尋整列, `Enter` 將選取列以 Tab 分隔寫入 stdout
- `4` 多選. `Space` 勾選或取消當前項目. `a` 全選目前篩選結果, 若已全選則取消這些項目. 總數保留篩掉的勾選項目. `Enter` 確認後, 依資料原順序將所有已選項目各輸出一行
- `5` 進度. `Enter` 示範已知總量, `u` 示範未知總量, `f` 示範工作失敗. 可切換分頁. 在此分頁按 `Esc` 或在任一分頁按 `q` 會確認是否取消執行中的工作

進度元件同時管理一個背景工作. 工作以 pipe (程序間的資料通道) 回報累計數量, 每次用一次 `printf '%d\n'` 寫一個整數. 讀鍵空檔及等待確認時都會取值. 取消或離開會對工作行程群組送 `TERM`, 約 1 秒後對仍在執行的群組送 `KILL`. Bash `wait` 取得 exit code. 工作應讓子行程留在同一群組, 自訂 `TERM` 處理時須等待自己的子行程退出. 背景 stderr 會寫入分頁記錄

## 終端相容性

啟動時優先使用 `C.UTF-8`. 缺少時從 `locale -a` 尋找可用的 UTF-8 語系
選定的 `LC_ALL` 會傳給子行程, 讓 Bash 與插件工具用同一種編碼
篩選的 `grep` 使用選定語系

啟動後詢問終端游標位置. 量測 `─`, `中`, `✅` 的欄數, 分別用於 ambiguous (字寬不定), 寬字及 emoji
首幀會覆蓋量測位置. 最多等待約 200 ms

| 情況 | 結果 |
| --- | --- |
| `LANG=C`, `LC_ALL=C` 或 UTF-8 | app 選用已安裝的 UTF-8 語系. 支援中英混寫 |
| ambiguous 為 1 欄 | 使用原設定的框線, 捲軸及省略字元 |
| ambiguous 為 2 欄 | 框線, 捲軸及省略字元切換成 ASCII. 文字照常顯示 |
| 終端未完整回覆 | 使用預設欄寬 `1 / 2 / 2`. 狀態列提示一次 |
| `TUI_PROBE=off` | 直接使用預設欄寬 `1 / 2 / 2` |
| `中` 量得非 2 欄或字元疑似被拆開 | 還原終端後報錯並退出 |
| 系統缺少 UTF-8 語系 | 提示 Ubuntu 安裝 `locales` 並產生 UTF-8 語系 |

在 tmux / screen 內, 量到的是該程式判斷的字寬. 外層終端的差異無法量到
請以 UTF-8 啟動兩層, 並將外層的 ambiguous 字寬設成一致. 本機 tmux 3.4 使用 1 欄
GNU screen 可用 `cjkwidth off` 設為 1 欄, 或用 `cjkwidth on` 設為 2 欄. 設好後重啟 app 重新量測. [GNU screen 手冊](https://www.gnu.org/software/screen/manual/screen.pdf#page=74)

## 相依與限制

- Bash 4.4+, GNU grep, coreutils 和提供 `locale` 的 libc-bin. 檔案預覽使用 Bash 與 coreutils, 範本用 `ls` 取得檔案資訊
- 若一般檔案在檢查後、開檔前被替換成 FIFO (具名管道), 預覽可能阻塞
- 需要可顯示 UTF-8 的互動式 ANSI 終端. 量測使用 GNU `date`
- `bash tui-lib.sh --self-test` 驗證核心. 對模組檔用同一選項可單跑該模組, 並載入同目錄的核心
- `bash tui-app-template.sh --self-test` 執行核心及已載入模組的測試. 測試自動選用 UTF-8 語系, 無需終端
- 各終端的複合 emoji, 組合字元、罕見寬字與模糊字寬可能不同. 支援 synchronized output 的終端可同時呈現一批變更列
- 篩選只在 Enter 時掃描暫存資料. 替換資料後需重新呼叫 `tui_list_init`. 單按 Esc 會等約 25 ms, 用於辨識按鍵序列
- 分頁與主迴圈共用 Bash 行程. 請用 `return` 回報失敗. `exit` 或 Bash 致命錯誤會結束整個程式
- Ctrl-Z 暫停後用 `fg` 繼續. 確認問句會在恢復時重新顯示. 其他分頁回呼忙碌時會等回呼返回. 離開時會顯示游標並開啟自動換行
- Bash 的 `$(...)` 會移除選取值末尾的換行. SIGTERM 若剛好在建立暫存檔後, 登記前到達, 可能留下暫存檔

## CHANGELOG

- 2.0.0: 表格、背景進度與檔案預覽移至各自模組. 從 1.x 升級時, 使用這些 API 的 app 必須載入對應模組, 並改用 `tui_require 2.0`
