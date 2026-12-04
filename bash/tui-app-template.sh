#!/usr/bin/env bash
# >>> 載入區開始 >>>
TUI_APP_PATH=${BASH_SOURCE[0]}
[[ $TUI_APP_PATH == */* ]] || TUI_APP_PATH=./$TUI_APP_PATH
TUI_APP_DIR=${TUI_APP_PATH%/*}
TUI_LIB=${TUI_LIB:-$TUI_APP_DIR/tui-lib.sh}
TUI_MOD_TABLE=${TUI_MOD_TABLE:-$TUI_APP_DIR/tui-mod-table.sh}
TUI_MOD_PROGRESS=${TUI_MOD_PROGRESS:-$TUI_APP_DIR/tui-mod-progress.sh}
TUI_MOD_FILE=${TUI_MOD_FILE:-$TUI_APP_DIR/tui-mod-file.sh}

for TUI_SOURCE in "$TUI_LIB" "$TUI_MOD_TABLE" "$TUI_MOD_PROGRESS" "$TUI_MOD_FILE"; do
    if [[ ! -f $TUI_SOURCE || ! -r $TUI_SOURCE ]]; then
        printf 'tui-app: 無法載入 %s. 請檢查腳本開頭的完整路徑與讀取權限.\n' "$TUI_SOURCE" >&2
        exit 1
    fi
    source "$TUI_SOURCE" || exit 1
done
unset TUI_APP_PATH TUI_APP_DIR TUI_SOURCE
# <<< 載入區結束 <<<
tui_require 2.0

# 先改分頁清單與標籤, 再改各分頁的 init、render、key。
TABS=(files long table multi progress)
TUI_TAB_LABELS=([files]='檔案' [long]='長列表' [table]='表格' [multi]='多選' [progress]='進度')
TUI_MIN_W=40 TUI_MIN_H=10
FILES_ROOT=${TUI_FILES_ROOT:-/usr/bin}

declare -a FILES_DATA=() FILES_MATCHES=() FILES_DETAILS=()
declare -a FILES_SCROLL_KEYS=()
FILES_FOCUS=0
FILES_SELECTED=''
FILES_PREVIOUS=''

tab_files_init() {
    local path
    if ! command -v ls >/dev/null; then
        printf '%s\n' '缺少 ls. Ubuntu 可執行 sudo apt install coreutils.' >&2
        return 127
    fi
    if [[ ! -d $FILES_ROOT || ! -r $FILES_ROOT || ! -x $FILES_ROOT ]]; then
        printf '無法讀取目錄: %s\n' "$FILES_ROOT" >&2
        return 2
    fi
    for path in "$FILES_ROOT"/*; do
        if [[ -e $path || -L $path ]]; then FILES_DATA+=("${path##*/}"); fi
    done
    tui_list_init files FILES_DATA FILES_MATCHES
}

files_sync_selection() {
    local selected=''
    if tui_list_current files; then selected=$TUI_LIST_VALUE; fi
    if [[ $selected != "$FILES_SELECTED" ]]; then
        FILES_SELECTED=$selected FILES_SCROLL_KEYS=()
        tui_view_reset files
    fi
}

files_update_details() {
    local path info action
    files_sync_selection
    if [[ $FILES_SELECTED == "$FILES_PREVIOUS" ]]; then return 0; fi
    FILES_PREVIOUS=$FILES_SELECTED
    if [[ -z $FILES_SELECTED ]]; then FILES_DETAILS=(); return 0; fi
    path=$FILES_ROOT/$FILES_SELECTED
    local -a metadata=("路徑: $path")
    if info=$(ls -ldb -- "$path" 2>/dev/null); then metadata+=("$info"); fi
    tui_file_read --defer "$path" FILES_DETAILS "${metadata[@]}"
    # A new preview's line count is available after this batch's only read.
    for action in "${FILES_SCROLL_KEYS[@]}"; do
        tui_view_key files "$action" "$1" "$((${#FILES_DETAILS[@]} - 1))"
    done
    FILES_SCROLL_KEYS=()
}

tab_files_render() {
    local x=$1 y=$2 w=$3 h=$4 split=$(( $3 / 2 ))
    # render 在一批按鍵都處理完之後才讀取選中的檔案.
    files_update_details "$((h - 5))"
    tui_panel "$x" "$y" "$w" "$h" "$split" "$FILES_FOCUS"
    tui_list_render files "$((x + 1))" "$((y + 3))" "$((split - 1))" "$((h - 4))" "$((1 - FILES_FOCUS))"
    tui_file_render files "$((x + split + 1))" "$((y + 3))" "$((w - split - 2))" "$((h - 4))" FILES_DETAILS "$FILES_FOCUS"
}

tab_files_key() {
    if tui_list_editing files || [[ $1 == esc ]]; then
        tui_list_key files "$1" || return
        files_sync_selection
        return 0
    fi
    case $1 in
        tab|btab) FILES_FOCUS=$((1 - FILES_FOCUS)) ;;
        *)
            if (( FILES_FOCUS )); then
                if [[ $FILES_SELECTED != "$FILES_PREVIOUS" ]]; then
                    case $1 in
                        up|down|pgup|pgdn|home|end) FILES_SCROLL_KEYS+=("$1") ;;
                        *) return 1 ;;
                    esac
                else
                    tui_view_key files "$1" "$(($3 - 5))"
                fi
            else
                tui_list_key files "$1" "$(($3 - 5))" || return
                files_sync_selection
            fi
            ;;
    esac
}

declare -a LONG_DATA=() LONG_MATCHES=()

tab_long_init() {
    local i label
    local detail='  這是一段用來測試終端寬度與截斷的合成文字. This sample also includes a long English sentence to demonstrate how text is clipped.'
    LONG_DATA=()
    for ((i = 1; i <= 300; i++)); do
        printf -v label '%06d  合成資料 (Sample)' "$i"
        if (( i == 1 || i == 299 )); then label+=$detail; fi
        LONG_DATA+=("$label")
    done
    tui_list_init long LONG_DATA LONG_MATCHES
}

tab_long_render() {
    tui_panel "$@"
    tui_list_render long "$(($1 + 1))" "$(($2 + 3))" "$(($3 - 2))" "$(($4 - 4))" 1
}
tab_long_key() { tui_list_key long "$1" "$(($3 - 5))"; }

# 表格接受 Tab 分隔的資料. [ ] 選目前欄, s 切換排序.
declare -a TABLE_HEADERS=('品項' '庫存' '狀態' '備註' '分類' '區域' '負責人' '批次' '更新日' '來源')
declare -a TABLE_DATA=(
    $'C3 維修零件\t03\t待補貨\t用於戶外設備的替換零件, 可和既有組件配合使用\t零件\t台中\t維修組\tA12\t12-01\t外購'
    $'A1 網路線\t12\t有庫存\t十公尺\t線材\t台北\t網路組\tB15\t12-02\t外購'
    $'B2 鍵盤\t08\t有庫存\t中文注音\t周邊\t台南\t設備組\tC25\t12-03\t調撥'
)
declare -a TABLE_MATCHES=()
tab_table_init() { tui_table_init table TABLE_HEADERS TABLE_DATA TABLE_MATCHES; }
tab_table_render() {
    tui_panel "$@"
    tui_table_render table "$(($1 + 1))" "$(($2 + 3))" "$(($3 - 2))" "$(($4 - 4))" 1
}
tab_table_key() { tui_table_key table "$1" "$(($3 - 6))"; }

# 多選在 Enter 時確認, 每個選取項目會獨立輸出一行.
declare -a MULTI_DATA=('待辦: 整理檔案' '待辦: 更新庫存' '待辦: 檢查設備' '完成: 備份資料' '完成: 確認交付')
declare -a MULTI_MATCHES=()
tab_multi_init() { tui_list_init multi MULTI_DATA MULTI_MATCHES '' multi; }
tab_multi_render() {
    tui_panel "$@"
    tui_list_render multi "$(($1 + 1))" "$(($2 + 3))" "$(($3 - 2))" "$(($4 - 4))" 1
}
tab_multi_key() { tui_list_key multi "$1" "$(($3 - 5))"; }

# 背景工作每完成一步就輸出一個整數, 回傳值是工作的 exit code.
progress_worker() {
    local steps=$1 status=$2 i
    for ((i=1; i<=steps; i++)); do
        sleep 0.24 || return
        printf '%d\n' "$i"
    done
    return "$status"
}

tab_progress_init() { return 0; }
tab_progress_render() {
    tui_panel "$@"
    tui_progress_render progress "$(($1 + 1))" "$(($2 + 3))" "$(($3 - 2))" \
        'Enter 開始  u 未知總量  f 示範失敗  ←→ 分頁  ? 說明  q 離開' \
        'Enter 開始  u 未知總量' 'f 示範工作失敗'
}
TUI_INPUT_KEYS[u]=progress-unknown
TUI_INPUT_KEYS[f]=progress-fail
tab_progress_key() {
    case $1 in
        enter) tui_progress_start progress 10 progress_worker 10 0 ;;
        progress-unknown) tui_progress_start progress 0 progress_worker 10 0 ;;
        progress-fail) tui_progress_start progress 10 progress_worker 5 7 ;;
        *) return 1 ;;
    esac
}

# TUI_DEMO_BROKEN=1 可查看單一分頁出錯時的畫面。
if [[ ${TUI_DEMO_BROKEN-} == 1 ]]; then
    TABS+=(broken)
    TUI_TAB_LABELS[broken]='故障示範'
    tab_broken_init() { printf '%s\n' '故障示範' >&2; return 42; }
    tab_broken_render() { return 0; }
    tab_broken_key() { return 1; }
fi

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then tui_main "$@"; fi
