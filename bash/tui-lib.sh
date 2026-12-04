#!/usr/bin/env bash
# >>> tui-lib v1.1.0 >>>
# CHANGELOG
# 1.1.0: 檔案預覽、表格、多選、背景進度與底部確認.
# 1.0.0: 分頁、列表、文字窗格與變更列繪圖.
# 公開 API 的參數與回傳值見 README.md.
# 入口: tui_require, tui_main
# 分頁: TABS, TUI_TAB_LABELS, tui_panel
# 列表: tui_list_init, tui_list_open_source, tui_list_render, tui_list_key,
#       tui_list_editing, tui_list_current, TUI_LIST_VALUE
# 文字窗格: tui_view_render, tui_view_key, tui_view_reset
# 載入後可覆蓋 TUI_MIN_W/H, TUI_GLYPHS, TUI_SCROLL, TUI_ELLIPSIS,
# TUI_ACCENT/MUTED/ERROR_RGB/256, TUI_HINT, TUI_HINT_COMPACT, TUI_EDIT_HINT,
# TUI_SMALL_NEED, TUI_SMALL_HAVE, TUI_DRAFT, TUI_EMPTY,
# TUI_HELP_TITLE, TUI_HELP_CLOSE, TUI_HELP_KEYS, TUI_HELP_COMPACT, TUI_INPUT_KEYS.
# TUI_PROBE=off 可跳過終端寬度量測.
# TUI_LIB_VERSION 和 TUI_LIST_VALUE 供讀取. _tui_*, _TUI_* 與 __* 為內部名稱.

if [[ ${BASH_SOURCE[0]} != "$0" && ${_TUI_LIB_LOADED-} == 1 ]]; then return 0; fi

TUI_LIB_VERSION=1.1.0
declare -ga TABS=()
declare -gA TUI_TAB_LABELS=()

tui_require() {
    local LC_ALL=C __version_major=${TUI_LIB_VERSION%%.*} __version_minor=0
    local __required_major __required_minor
    if [[ ! ${1-} =~ ^(0|[1-9][0-9]*)(\.(0|[1-9][0-9]*))?$ ]]; then
        printf 'tui-lib: 請以 major 或 major.minor 指定最低版本. 目前 lib 為 %s.\n' "$TUI_LIB_VERSION" >&2
        exit 1
    fi
    __required_major=${BASH_REMATCH[1]} __required_minor=${BASH_REMATCH[3]:-0}
    if [[ $TUI_LIB_VERSION == *.* ]]; then
        __version_minor=${TUI_LIB_VERSION#*.}
        __version_minor=${__version_minor%%.*}
    fi
    if [[ $__version_major != "$__required_major" ]] ||
        (( ${#__version_minor} < ${#__required_minor} )) ||
        { (( ${#__version_minor} == ${#__required_minor} )) && [[ $__version_minor < $__required_minor ]]; }; then
        printf 'tui-lib: lib 版本 %s, app 需要最低版本 %s (主版必須相同).\n' \
            "$TUI_LIB_VERSION" "$1" >&2
        exit 1
    fi
}

# ── config ────────────────────────────────────────────────────────────────
TUI_MIN_W=40
TUI_MIN_H=10
_TUI_CFG_IDLE_TIMEOUT=0.15
_TUI_CFG_ESCAPE_TIMEOUT=0.025
_TUI_CFG_ESCAPE_LIMIT=16
_TUI_CFG_ASCII_PATTERN=$'[!\x20-\x7e]'
_TUI_CFG_UTF8_CONT=$'[\x80-\xbf]'
_TUI_CFG_UTF8_3_PREFIX=$'(\xe0[\xa0-\xbf]|[\xe1-\xec\xee-\xef][\x80-\xbf]|\xed[\x80-\x9f])'
_TUI_CFG_UTF8_4_PREFIX=$'(\xf0[\x90-\xbf]|[\xf1-\xf3][\x80-\xbf]|\xf4[\x80-\x8f])'
_TUI_CFG_UTF8_CHAR=$'[\x01-\x7f]|[\xc2-\xdf]'"$_TUI_CFG_UTF8_CONT|${_TUI_CFG_UTF8_3_PREFIX}$_TUI_CFG_UTF8_CONT|${_TUI_CFG_UTF8_4_PREFIX}${_TUI_CFG_UTF8_CONT}{2}"
_TUI_CFG_UTF8_INCOMPLETE="^($_TUI_CFG_UTF8_3_PREFIX|$_TUI_CFG_UTF8_4_PREFIX$_TUI_CFG_UTF8_CONT?)"
# UTF-8 bytes for U+0080–009F, 061C, 200B–200F, 2028–202E, 2060–206F, FEFF, FFFD.
_TUI_CFG_UNSAFE_UNICODE=$'\xc2\x80-\xc2\x9f\xd8\x9c\xe2\x80\x8b-\xe2\x80\x8f\xe2\x80\xa8-\xe2\x80\xae\xe2\x81\xa0-\xe2\x81\xaf\xef\xbb\xbf\xef\xbf\xbd'
_TUI_CFG_RESET=$'\e[0m'
_TUI_CFG_REVERSE=$'\e[7m'
_TUI_CFG_BOLD=$'\e[1m'
_TUI_CFG_UNDERLINE=$'\e[4m'
TUI_ACCENT_RGB=$'\e[38;2;122;162;247m'
TUI_ACCENT_256=$'\e[38;5;111m'
TUI_MUTED_RGB=$'\e[38;2;134;145;180m'
TUI_MUTED_256=$'\e[38;5;103m'
TUI_ERROR_RGB=$'\e[38;2;247;118;142m'
TUI_ERROR_256=$'\e[38;5;210m'
_TUI_CFG_STATUS_NO_COLOR=NO_COLOR
_TUI_CFG_TAB_LABEL=' %s %s '
_TUI_CFG_POSITION='%d/%d'
_TUI_CFG_RESULTS='%s  /%s  (%d/%d)'
_TUI_CFG_TAB_ERROR='%s/%s 回傳 %d'
_TUI_CFG_HELP_USAGE='用法: %s [--help | --self-test]'
_TUI_CFG_BAD_OPTION='tui-lib: 未知選項: %s'
_TUI_CFG_NEED_BASH='tui-lib: 需要 Bash 4.4 以上. Ubuntu 可執行 sudo apt install bash.'
_TUI_CFG_NEED_COREUTILS='tui-lib: 缺少 %s. Ubuntu 可執行 sudo apt install coreutils.'
_TUI_CFG_NEED_GREP='tui-lib: 缺少 GNU grep. Ubuntu 可執行 sudo apt install grep.'
_TUI_CFG_NEED_LOCALE='tui-lib: 缺少 locale. Ubuntu 可執行 sudo apt install libc-bin.'
_TUI_CFG_LOCALE_FAILED='tui-lib: 找不到可用的 UTF-8 locale. Ubuntu 可執行 sudo apt install locales, 再執行 sudo locale-gen en_US.UTF-8.'
_TUI_CFG_NEED_TTY='tui-lib: 無法開啟 /dev/tty. 請在互動式終端執行.'
_TUI_CFG_STTY_SAVE_ERROR='tui-lib: 無法從 /dev/tty 取得 stty -g.'
_TUI_CFG_STTY_MODE_ERROR='tui-lib: 無法設定終端輸入模式.'
_TUI_CFG_STTY_RESTORE_ERROR='tui-lib: 無法還原終端輸入模式.'
_TUI_CFG_LOG_ERROR='tui-lib: 無法建立分頁記錄. 請確認 TMPDIR 可寫入.'
_TUI_CFG_LOG_PATH='tui-lib: 分頁記錄: %s'
_TUI_CFG_LOG_HEADING='[%s %s/%s 回傳 %d]'
_TUI_CFG_MISSING_FUNCTION='缺少分頁函式'
_TUI_CFG_SELF_RESULT='%s %s'
_TUI_CFG_SELF_SUMMARY='%d 通過, %d 失敗'
_TUI_CFG_SELF_PASS='通過'
_TUI_CFG_SELF_FAIL='失敗'
_TUI_CFG_FILTER_ERROR='grep、cut 或 tr 無法篩選列表'
_TUI_CFG_FILTER_MULTILINE='篩選關鍵字限一行'
_TUI_CFG_LIST_SOURCE_ERROR='無法將列表資料寫入 TMPDIR'
_TUI_CFG_LIST_INDEX_ERROR='列表 %s: 陣列 %s 的索引須從 0 連續排列'
TUI_GLYPHS=(' ' '│' '─' '╰' '│' '│' '╭' '├' '─' '╯' '─' '┴' '╮' '┤' '┬' '┼')
TUI_SCROLL='▐'
TUI_ELLIPSIS='…'

TUI_SMALL_NEED='視窗太小: 需要 %dx%d,'
TUI_SMALL_HAVE='目前 %dx%d'
TUI_HINT='↑↓ 移動  ←→ 分頁  / 篩選  Enter 選取  ? 說明  q 離開'
TUI_HINT_COMPACT='? 說明  q 離開  ↑↓ 移動  ←→ 分頁  / 篩選  Enter 選取'
TUI_EDIT_HINT='文字 輸入關鍵字  Enter 套用  Esc 清除  Ctrl-U 清空關鍵字'
TUI_DRAFT='篩選: %s'
TUI_EMPTY='沒有符合的項目'
_TUI_CFG_ERROR_TITLE='分頁發生錯誤'
_TUI_CFG_NO_STDERR='stderr 無內容'
TUI_HELP_TITLE='按鍵說明'
TUI_HELP_CLOSE='按任意鍵返回'
TUI_HELP_KEYS=(
    '↑ / k, ↓ / j        上移 / 下移'
    'PgUp / PgDn         上一頁 / 下一頁'
    'Home / g, End / G   首筆 / 末筆'
    '← / h, → / l        上個 / 下個分頁'
    '1-9                 切換指定分頁'
    'Tab / Shift-Tab     下個 / 上個窗格'
    '/                   編輯篩選關鍵字'
    'Enter               套用篩選 / 選取'
    'Esc                 清除篩選'
    'Backspace / Ctrl-U  篩選中: 刪一字 / 清空關鍵字'
    '?                   開啟按鍵說明'
    'Ctrl-Z              暫停, 用 fg 繼續'
    'q / Ctrl-C          取消'
)
TUI_HELP_COMPACT=(
    '↑↓/jk 移動  PgUp/PgDn 捲頁'
    'Home/g 首筆  End/G 末筆'
    '←→/hl/1-9 分頁  Tab/Shift-Tab 窗格'
    '/ 篩選  Enter 套用或選取  Esc 清除篩選'
    '篩選中 Backspace 刪一字  Ctrl-U 清空關鍵字'
    '? 說明 q/Ctrl-C 取消 Ctrl-Z 暫停'
)

_tui_config_theme() {
    local color_term=${COLORTERM-}
    _TUI_CFG_FOCUS=$_TUI_CFG_BOLD
    _TUI_CFG_MUTED=''
    _TUI_CFG_ERROR=$_TUI_CFG_BOLD
    if [[ ${NO_COLOR+x} ]]; then
        _TUI_CFG_NO_COLOR=1
    else
        _TUI_CFG_NO_COLOR=0
        case ${color_term,,} in
            truecolor|24bit)
                _TUI_CFG_FOCUS=$TUI_ACCENT_RGB
                _TUI_CFG_MUTED=$TUI_MUTED_RGB
                _TUI_CFG_ERROR=$TUI_ERROR_RGB
                ;;
            *)
                _TUI_CFG_FOCUS=$TUI_ACCENT_256
                _TUI_CFG_MUTED=$TUI_MUTED_256
                _TUI_CFG_ERROR=$TUI_ERROR_256
                ;;
        esac
    fi
    _TUI_CFG_SELECTION_ACTIVE=$_TUI_CFG_FOCUS$_TUI_CFG_REVERSE
    _TUI_CFG_SELECTION_INACTIVE=$_TUI_CFG_MUTED$_TUI_CFG_UNDERLINE
}

# ── deps ──────────────────────────────────────────────────────────────────
_tui_deps_bash() {
    if (( BASH_VERSINFO[0] < 4 || (BASH_VERSINFO[0] == 4 && BASH_VERSINFO[1] < 4) )); then
        printf '%s\n' "$_TUI_CFG_NEED_BASH" >&2
        return 1
    fi
}

_tui_deps_commands() {
    if ! command -v grep >/dev/null; then
        printf '%s\n' "$_TUI_CFG_NEED_GREP" >&2
        return 1
    fi
    local dependency
    for dependency in "$@"; do
        if ! command -v "$dependency" >/dev/null; then
            printf "$_TUI_CFG_NEED_COREUTILS\n" "$dependency" >&2
            return 1
        fi
    done
}

_TUI_LOCALE=''

_tui_deps_locale() {
    local candidate encoding available
    if ! command -v locale >/dev/null; then
        printf '%s\n' "$_TUI_CFG_NEED_LOCALE" >&2
        return 1
    fi
    if encoding=$(LC_ALL=C.UTF-8 locale charmap 2>/dev/null) && [[ $encoding == UTF-8 || $encoding == UTF8 ]]; then
        _TUI_LOCALE=C.UTF-8
        return 0
    fi
    if available=$(LC_ALL=C locale -a 2>/dev/null); then
        while IFS= read -r candidate; do
            [[ -n $candidate ]] || continue
            if encoding=$(LC_ALL="$candidate" locale charmap 2>/dev/null) && [[ $encoding == UTF-8 || $encoding == UTF8 ]]; then
                _TUI_LOCALE=$candidate
                return 0
            fi
        done <<< "$available"
    fi
    printf '%s\n' "$_TUI_CFG_LOCALE_FAILED" >&2
    return 1
}

# ── term ──────────────────────────────────────────────────────────────────
_TUI_TERM_FD=''
_TUI_TERM_SAVED=''
_TUI_TERM_ACTIVE=0
_TUI_TERM_COLS=$TUI_MIN_W
_TUI_TERM_ROWS=1
_TUI_TERM_MEASURED_COLS=0
_TUI_TERM_MEASURED_ROWS=0
_TUI_TERM_RESIZE=0
_TUI_TERM_RESUME=0

_tui_term_open() {
    if ! { exec {_TUI_TERM_FD}<>/dev/tty; } 2>/dev/null || [[ ! -t $_TUI_TERM_FD ]]; then
        printf '%s\n' "$_TUI_CFG_NEED_TTY" >&2
        return 1
    fi
    if ! _TUI_TERM_SAVED=$(stty -g <&"$_TUI_TERM_FD"); then
        printf '%s\n' "$_TUI_CFG_STTY_SAVE_ERROR" >&2
        return 1
    fi
}

_tui_term_enter() {
    # Read Ctrl-Z in the app so it cannot stop a foreground child before
    # Bash can run our TSTP trap and restore the terminal.
    if ! stty -echo -icanon -ixon min 0 time 0 susp undef <&"$_TUI_TERM_FD"; then
        printf '%s\n' "$_TUI_CFG_STTY_MODE_ERROR" >&2
        return 1
    fi
    _TUI_TERM_ACTIVE=1
    printf '\e[?1049h\e[?25l\e[?7l' >&"$_TUI_TERM_FD"
}

_tui_term_restore() {
    if (( _TUI_TERM_ACTIVE )); then
        printf '\e[?2026l\e[0m\e[?1049l\e[?7h\e[?25h' >&"$_TUI_TERM_FD"
        _TUI_TERM_ACTIVE=0
    fi
    if [[ -n $_TUI_TERM_SAVED ]] && ! stty "$_TUI_TERM_SAVED" <&"$_TUI_TERM_FD"; then
        printf '%s\n' "$_TUI_CFG_STTY_RESTORE_ERROR" >&2
    fi
}

_tui_term_suspend() {
    _tui_term_restore
    kill -s STOP "$BASHPID"
}

_tui_term_leave() {
    _tui_term_restore
    _TUI_TERM_SAVED=''
    if [[ -n $_TUI_TERM_FD ]]; then
        exec {_TUI_TERM_FD}>&-
        _TUI_TERM_FD=''
    fi
}

_tui_term_size() {
    local size rows cols
    _TUI_TERM_MEASURED_ROWS=0 _TUI_TERM_MEASURED_COLS=0
    if ! size=$(stty size <&"$_TUI_TERM_FD" 2>/dev/null) ||
        ! read -r rows cols <<< "$size" ||
        [[ ! $rows =~ ^[0-9]+$ || ! $cols =~ ^[0-9]+$ ]]; then
        return 0
    fi
    _TUI_TERM_MEASURED_ROWS=$((10#$rows)) _TUI_TERM_MEASURED_COLS=$((10#$cols))
    # Keep the last drawable area for the warning if the new size is unknown.
    if (( _TUI_TERM_MEASURED_ROWS > 0 && _TUI_TERM_MEASURED_COLS > 0 )); then
        _TUI_TERM_ROWS=$_TUI_TERM_MEASURED_ROWS _TUI_TERM_COLS=$_TUI_TERM_MEASURED_COLS
    fi
}

_tui_term_fits() {
    (( _TUI_TERM_MEASURED_COLS >= TUI_MIN_W && _TUI_TERM_MEASURED_ROWS >= TUI_MIN_H ))
}

# ── probe ─────────────────────────────────────────────────────────────────
_TUI_PROBE_NOTICE=''
_TUI_PROBE_ERROR=''

_tui_probe_widths() {
    [[ ${TUI_PROBE-} != off ]] || return 0
    local fallback='未偵測到終端寬度, 使用預設'
    if (( _TUI_TERM_MEASURED_ROWS < 3 || _TUI_TERM_MEASURED_COLS < 4 )); then
        _TUI_PROBE_NOTICE=$fallback
        return 0
    fi

    local LC_ALL=C timeout=200 now deadline wait fragment row keys=''
    local reply=$'\e''\[([1-3]);([0-9]{1,4})$'
    local -a measured=()
    _TUI_PROBE_ERROR='tui-lib: 無法讀取終端寬度.'
    now=$(date +%s%3N) || return 1
    deadline=$((now + timeout))
    # Conceal the samples. The first frame overwrites these three rows.
    printf '\e[8m\e[1;1H─\e[6n\e[2;1H中\e[6n\e[3;1H✅\e[6n\e[0m' >&"$_TUI_TERM_FD" || return 1
    while (( timeout > 0 && ${#measured[@]} < 3 )); do
        printf -v wait '%d.%03d' "$((timeout / 1000))" "$((timeout % 1000))"
        if ! IFS= read -r -s -d R -t "$wait" -u "$_TUI_TERM_FD" fragment; then
            keys+=$fragment
            break
        fi
        if [[ $fragment =~ $reply ]]; then
            row=${BASH_REMATCH[1]}
            measured[row]=$((10#${BASH_REMATCH[2]} - 1))
            keys+=${fragment%"${BASH_REMATCH[0]}"}
        else
            keys+=${fragment}R
        fi
        now=$(date +%s%3N) || return 1
        timeout=$((deadline - now))
    done
    _TUI_INPUT_BUFFER+=$keys

    local -a samples=('─' '中' '✅')
    for row in "${!measured[@]}"; do
        if (( measured[row] < 1 || measured[row] > 2 || (row == 2 && measured[row] != 2) )); then
            printf -v _TUI_PROBE_ERROR 'tui-lib: 終端不支援 UTF-8 寬度. %s 佔 %d 欄. 請啟用終端的 UTF-8 編碼後重試.' \
                "${samples[row - 1]}" "${measured[row]}"
            return 1
        fi
    done
    if (( ${#measured[@]} < 3 )); then
        _TUI_PROBE_NOTICE=$fallback
        return 0
    fi
    _tui_text_set_widths "${measured[1]}" "${measured[2]}" "${measured[3]}"
}

# ── text ──────────────────────────────────────────────────────────────────
# Globals return values without a subshell. Input is plain text, never ANSI.
_TUI_TEXT_RESULT=''
_TUI_TEXT_WIDTH=0
_TUI_TEXT_AMBIGUOUS=1
_TUI_TEXT_WIDE=2
_TUI_TEXT_EMOJI=2
_TUI_TEXT_ELLIPSIS=''
declare -gA _TUI_TEXT_CELLS=()

_tui_text_set_widths() {
    _TUI_TEXT_AMBIGUOUS=$1 _TUI_TEXT_WIDE=$2 _TUI_TEXT_EMOJI=$3
    _TUI_TEXT_CELLS=()
}

_tui_text_prepare() {
    local LC_ALL=C value=$1 limit=$2 prefix="^($_TUI_CFG_UTF8_CHAR)+"
    local complete=$prefix'$' bound=$((4 * (limit + 1))) budget=$((limit + 1)) replacement plain
    if (( limit >= 0 && ${#value} > bound )); then value=${value:0:bound}; fi
    _TUI_TEXT_PLAIN=$value
    if [[ $value != *$_TUI_CFG_ASCII_PATTERN* ]]; then return 0; fi
    local high=$'[\x80-\xff]'
    if [[ $value != *$high* ]]; then return 1; fi
    # An isolated high byte can never belong to a UTF-8 sequence.
    if [[ $value != *$high$high* ]]; then
        _TUI_TEXT_PLAIN=${value//$high/?}
        return 1
    fi
    if [[ $value =~ $complete ]]; then return 1; fi
    # Some Bash/locale combinations index the entire string by byte after
    # seeing invalid UTF-8. Repair it before measuring cells.
    _TUI_TEXT_PLAIN=''
    # Count a lower bound on decoded characters. Every character occupies at
    # least one cell, so the rest cannot affect clipping after this budget.
    while [[ -n $value ]] && (( limit < 0 || budget > 0 )); do
        if [[ $value == [$'\x01-\x7f']* ]]; then
            plain=${value%%[$'\x80'-$'\xff']*}
            _TUI_TEXT_PLAIN+=$plain
            value=${value:${#plain}}
            budget=$((budget - ${#plain}))
        elif [[ ${#value} == 1 || $value == ?[$'\x01-\x7f']* ]]; then
            _TUI_TEXT_PLAIN+='?'
            value=${value:1}
            budget=$((budget - 1))
        elif [[ $value =~ $prefix ]]; then
            _TUI_TEXT_PLAIN+=${BASH_REMATCH[0]}
            value=${value:${#BASH_REMATCH[0]}}
            budget=$((budget - (${#BASH_REMATCH[0]} + 3) / 4))
        elif [[ $value =~ ^[$'\x80-\xc1\xf5-\xff']+ ]]; then
            printf -v replacement '%*s' "${#BASH_REMATCH[0]}" ''
            _TUI_TEXT_PLAIN+=${replacement// /?}
            value=${value:${#BASH_REMATCH[0]}}
            budget=$((budget - ${#replacement}))
        elif [[ $value =~ $_TUI_CFG_UTF8_INCOMPLETE ]]; then
            _TUI_TEXT_PLAIN+='?'
            value=${value:${#BASH_REMATCH[0]}}
            budget=$((budget - 1))
        else
            _TUI_TEXT_PLAIN+='?'
            value=${value:1}
            budget=$((budget - 1))
        fi
    done
    return 1
}

_tui_text_cache_char() {
    local char=$1 code cells=1
    printf -v code '%d' "'$char"
    if (( code < 32 || code == 127 )) || [[ $char == [$_TUI_CFG_UNSAFE_UNICODE] ]]; then
        cells=0
    elif (( (code >= 0x231a && code <= 0x231b) || (code >= 0x23e9 && code <= 0x23ec) ||
            code == 0x23f0 || code == 0x23f3 || (code >= 0x25fd && code <= 0x25fe) ||
            code == 0x2614 || code == 0x2615 || (code >= 0x2648 && code <= 0x2653) ||
            code == 0x267f || code == 0x2693 || code == 0x26a1 ||
            (code >= 0x26aa && code <= 0x26ab) || (code >= 0x26bd && code <= 0x26be) ||
            (code >= 0x26c4 && code <= 0x26c5) || code == 0x26ce || code == 0x26d4 || code == 0x26ea ||
            (code >= 0x26f2 && code <= 0x26f3) || code == 0x26f5 || code == 0x26fa || code == 0x26fd ||
            code == 0x2705 || code == 0x270a || code == 0x270b ||
            code == 0x2728 || code == 0x274c || code == 0x274e ||
            (code >= 0x2753 && code <= 0x2755) || code == 0x2757 ||
            (code >= 0x2795 && code <= 0x2797) || code == 0x27b0 || code == 0x27bf ||
            code == 0x1f004 || code == 0x1f0cf || code == 0x1f18e ||
            (code >= 0x1f191 && code <= 0x1f19a) || (code >= 0x1f200 && code <= 0x1f202) ||
            (code >= 0x1f210 && code <= 0x1f23b) || (code >= 0x1f240 && code <= 0x1f248) ||
            (code >= 0x1f250 && code <= 0x1f251) || (code >= 0x1f260 && code <= 0x1f265) ||
            (code >= 0x1f300 && code <= 0x1faff) )); then
        cells=$_TUI_TEXT_EMOJI
    elif (( (code >= 0x1100 && code <= 0x115f) || code == 0x2329 || code == 0x232a ||
            (code >= 0x2e80 && code <= 0xa4cf && code != 0x303f) ||
            (code >= 0xac00 && code <= 0xd7a3) || (code >= 0xf900 && code <= 0xfaff) ||
            (code >= 0xfe10 && code <= 0xfe19) || (code >= 0xfe30 && code <= 0xfe6f) ||
            (code >= 0xff01 && code <= 0xff60) || (code >= 0xffe0 && code <= 0xffe6) ||
            (code >= 0x16fe0 && code <= 0x16fe4) || (code >= 0x20000 && code <= 0x3fffd) )); then
        cells=$_TUI_TEXT_WIDE
    # Common ambiguous symbols, including the arrows and bullets used in the UI.
    elif (( (code >= 0x2190 && code <= 0x21ff) || (code >= 0x2500 && code <= 0x259f) ||
            code == 0x00a1 || code == 0x00a7 || code == 0x00a8 || code == 0x00b0 ||
            code == 0x00b1 || code == 0x00b7 || code == 0x00bf || code == 0x00d7 || code == 0x00f7 ||
            (code >= 0x2013 && code <= 0x2016) || (code >= 0x2018 && code <= 0x2019) ||
            (code >= 0x201c && code <= 0x201d) || (code >= 0x2020 && code <= 0x2022) ||
            (code >= 0x2024 && code <= 0x2027) || (code >= 0x2032 && code <= 0x2033) || code == 0x203b )); then
        cells=$_TUI_TEXT_AMBIGUOUS
    fi
    _TUI_TEXT_CELLS[$char]=$cells
}

_tui_text_scan() {
    local value=$1 limit=$2
    local chunk rest cells chars i width=0 output='' elide='' elide_width=0
    if _tui_text_prepare "$value" "$limit"; then
        value=$_TUI_TEXT_PLAIN
        _TUI_TEXT_WIDTH=${#value}
        _TUI_TEXT_RESULT=$value
        if (( limit >= 0 && _TUI_TEXT_WIDTH > limit )); then
            _TUI_TEXT_RESULT=''
            if (( limit > 0 )); then
                _TUI_TEXT_RESULT=${value:0:limit-1}$_TUI_TEXT_ELLIPSIS
            fi
            _TUI_TEXT_WIDTH=$limit
        fi
        return
    fi
    value=$_TUI_TEXT_PLAIN

    local length=${#value}
    # Every codepoint consumes at least one cell in this width model.
    if (( limit >= 0 && length > limit + 1 )); then
        value=${value:0:limit+1}
        length=$((limit + 1))
    fi
    for ((i=0; i<length; i+=chars)); do
        chunk=${value:i:1}
        chars=1 cells=1
        if [[ $chunk != $_TUI_CFG_ASCII_PATTERN ]]; then
            rest=${value:i}
            chunk=${rest%%$_TUI_CFG_ASCII_PATTERN*}
            chars=${#chunk} cells=$chars
        else
            if [[ ! ${_TUI_TEXT_CELLS[$chunk]+x} ]]; then _tui_text_cache_char "$chunk"; fi
            cells=${_TUI_TEXT_CELLS[$chunk]}
            if (( cells == 0 )); then chunk='?' cells=1; fi
        fi
        if (( limit >= 0 && width < limit && width + cells >= limit && chars > 1 )); then
            elide=$output${chunk:0:limit-width-1}
            elide_width=$((limit - 1))
        fi
        if (( limit >= 0 && width + cells > limit )); then
            _TUI_TEXT_RESULT=''
            _TUI_TEXT_WIDTH=0
            if (( limit > 0 )); then
                _TUI_TEXT_RESULT=$elide$_TUI_TEXT_ELLIPSIS
                _TUI_TEXT_WIDTH=$((elide_width + 1))
            fi
            return
        fi
        output+=$chunk
        width=$((width + cells))
        if (( limit >= 0 && width < limit )); then
            elide=$output
            elide_width=$width
        fi
    done
    _TUI_TEXT_RESULT=$output
    _TUI_TEXT_WIDTH=$width
}

_tui_text_width() { _tui_text_scan "$1" -1; }
_tui_text_clip() { _tui_text_scan "$1" "$2"; }

_tui_text_fit() {
    local width=$2
    _tui_text_clip "$1" "$width"
    printf -v _TUI_TEXT_RESULT '%s%*s' "$_TUI_TEXT_RESULT" "$((width - _TUI_TEXT_WIDTH))" ''
}

# ── render ────────────────────────────────────────────────────────────────
# A span is already styled and occupies exactly w columns. Spans must not
# overlap. The renderer fills remaining cells and assembles complete rows.
declare -ga _TUI_RENDER_SPANS=() _TUI_RENDER_WIDTHS=() _TUI_RENDER_END=() _TUI_RENDER_PREVIOUS=()
_TUI_RENDER_FORCE=1

_tui_render_reset() {
    _TUI_RENDER_SPANS=() _TUI_RENDER_WIDTHS=() _TUI_RENDER_END=()
}

_tui_render_put() {
    local x=$1 y=$2 width=$3
    local start=$((y * _TUI_TERM_COLS + x))
    _TUI_RENDER_SPANS[start]=$4
    _TUI_RENDER_WIDTHS[start]=$width
    if (( x + width > ${_TUI_RENDER_END[y]:-0} )); then
        _TUI_RENDER_END[y]=$((x + width))
    fi
}

_tui_render_write() {
    printf '\e[?2026h%s\e[?2026l' "$1" >&"$_TUI_TERM_FD"
}

_tui_render_flush() {
    local y x start base width end line gap frame='' ansi_row
    local spaces
    local -a lines=()
    printf -v spaces '%*s' "$_TUI_TERM_COLS" ''
    for ((y=0; y<_TUI_TERM_ROWS; y++)); do
        line=''
        base=$((y * _TUI_TERM_COLS))
        end=${_TUI_RENDER_END[y]:-0}
        for ((x=0; x<end; )); do
            start=$((base + x))
            width=${_TUI_RENDER_WIDTHS[start]:-0}
            if (( width > 0 )); then
                line+=${_TUI_RENDER_SPANS[start]}
                x=$((x + width))
            else
                gap=$x
                while (( x < end && ${_TUI_RENDER_WIDTHS[base+x]:-0} == 0 )); do
                    x=$((x + 1))
                done
                line+=${spaces:0:x-gap}
            fi
        done
        lines[y]=$line${spaces:0:_TUI_TERM_COLS-x}$_TUI_CFG_RESET
        if (( _TUI_RENDER_FORCE )) || [[ ${lines[y]} != "${_TUI_RENDER_PREVIOUS[y]-}" ]]; then
            printf -v ansi_row '\e[%d;1H%s' "$((y + 1))" "${lines[y]}"
            frame+=$ansi_row
        fi
    done
    if (( ! _TUI_TERM_ACTIVE )); then return 0; fi
    if [[ -n $frame ]]; then
        _tui_render_write "$frame" || return
    fi
    _TUI_RENDER_PREVIOUS=("${lines[@]}")
    _TUI_RENDER_FORCE=0
}

# ── border ────────────────────────────────────────────────────────────────
# Junction masks use up=1, right=2, down=4, left=8. All glyph selection
# and shared edge accents are kept here. Coordinates are zero based.
_TUI_BORDER_ROW=''
_TUI_BORDER_SCROLL=''
declare -ga _TUI_BORDER_GLYPHS=()

_tui_border_theme() {
    if (( _TUI_TEXT_AMBIGUOUS == 2 )); then
        _TUI_BORDER_GLYPHS=(' ' '|' '-' '+' '|' '|' '+' '+' '-' '+' '-' '+' '+' '+' '+' '+')
        _TUI_BORDER_SCROLL='#' _TUI_TEXT_ELLIPSIS='~'
    else
        _TUI_BORDER_GLYPHS=("${TUI_GLYPHS[@]}")
        _TUI_BORDER_SCROLL=$TUI_SCROLL _TUI_TEXT_ELLIPSIS=$TUI_ELLIPSIS
    fi
}

_tui_border_row() {
    local w=$1 first=$2 last=$3 split=$4 cross=$5 left_style=$6 right_style=$7
    local dashes left right
    printf -v dashes '%*s' "$((w - 2))" ''
    dashes=${dashes// /${_TUI_BORDER_GLYPHS[10]}}
    if (( split == 0 )); then
        _TUI_BORDER_ROW=$left_style${_TUI_BORDER_GLYPHS[first]}$dashes${_TUI_BORDER_GLYPHS[last]}$_TUI_CFG_RESET
        return
    fi
    left=${dashes:0:split-1}
    right=${dashes:0:w-split-2}
    _TUI_BORDER_ROW=$left_style${_TUI_BORDER_GLYPHS[first]}$left$_TUI_CFG_RESET
    _TUI_BORDER_ROW+=$_TUI_CFG_FOCUS${_TUI_BORDER_GLYPHS[cross]}$_TUI_CFG_RESET
    _TUI_BORDER_ROW+=$right_style$right${_TUI_BORDER_GLYPHS[last]}$_TUI_CFG_RESET
}

tui_panel() {
    local x=$1 y=$2 w=$3 h=$4 split=${5:-0} focus=${6:-0} header=${7:-1}
    local left_style=$_TUI_CFG_FOCUS right_style=$_TUI_CFG_MUTED line
    local inner_top=$y y_end=$((y + h - 1))
    if (( split && focus == 1 )); then
        left_style=$_TUI_CFG_MUTED right_style=$_TUI_CFG_FOCUS
    elif (( ! split )); then
        right_style=$left_style
    fi
    if (( header )); then
        inner_top=$((y + 2))
        _tui_border_row "$w" 6 12 0 0 "$_TUI_CFG_MUTED" "$_TUI_CFG_MUTED"
        _tui_render_put "$x" "$y" "$w" "$_TUI_BORDER_ROW"
        _tui_border_tabs "$x" "$((y + 1))" "$w"
        _tui_border_row "$w" 7 13 "$split" 14 "$left_style" "$right_style"
    else
        _tui_border_row "$w" 6 12 "$split" 14 "$left_style" "$right_style"
    fi
    _tui_render_put "$x" "$inner_top" "$w" "$_TUI_BORDER_ROW"
    _tui_border_row "$w" 3 9 "$split" 11 "$left_style" "$right_style"
    _tui_render_put "$x" "$y_end" "$w" "$_TUI_BORDER_ROW"

    local vertical=${_TUI_BORDER_GLYPHS[5]}
    local left_edge=$left_style$vertical$_TUI_CFG_RESET right_edge=$right_style$vertical$_TUI_CFG_RESET
    local shared_edge=$_TUI_CFG_FOCUS$vertical$_TUI_CFG_RESET
    for ((line=inner_top+1; line<y_end; line++)); do
        _tui_render_put "$x" "$line" 1 "$left_edge"
        if (( split )); then
            _tui_render_put "$((x + split))" "$line" 1 "$shared_edge"
        fi
        _tui_render_put "$((x + w - 1))" "$line" 1 "$right_edge"
    done
}

_tui_border_tabs() {
    local x=$1 y=$2 w=$3
    local index start key id label run width
    local available=$((w - 2))
    local -a labels=() widths=()
    for index in "${!TABS[@]}"; do
        key=$((index + 1))
        if (( key > 9 )); then key=''; fi
        id=${TABS[index]}
        printf -v label "$_TUI_CFG_TAB_LABEL" "$key" "${TUI_TAB_LABELS[$id]-$id}"
        _tui_text_width "$label"
        labels[index]=$_TUI_TEXT_RESULT
        widths[index]=$_TUI_TEXT_WIDTH
    done

    start=0 width=0
    for ((index=0; index<=_TUI_APP_TAB; index++)); do
        width=$((width + widths[index]))
        while (( width > available && start < index )); do
            width=$((width - widths[start]))
            start=$((start + 1))
        done
    done
    run=$_TUI_CFG_MUTED${_TUI_BORDER_GLYPHS[5]}$_TUI_CFG_RESET
    for ((index=start; index<${#TABS[@]}; index++)); do
        label=${labels[index]}
        width=${widths[index]}
        if (( width > available )); then
            if (( index != _TUI_APP_TAB )); then break; fi
            _tui_text_clip "$label" "$available"
            label=$_TUI_TEXT_RESULT width=$_TUI_TEXT_WIDTH
        fi
        if (( index == _TUI_APP_TAB )); then
            run+=$_TUI_CFG_FOCUS$_TUI_CFG_REVERSE$label$_TUI_CFG_RESET
        else
            run+=$label
        fi
        available=$((available - width))
    done
    printf -v run '%s%*s%s%s%s' "$run" "$available" '' "$_TUI_CFG_MUTED" "${_TUI_BORDER_GLYPHS[5]}" "$_TUI_CFG_RESET"
    _tui_render_put "$x" "$y" "$w" "$run"
}

_tui_border_scroll() {
    local x=$1 y=$2 rows=$3 count=$4 top=$5
    local thumb start row glyph style
    if (( count <= rows )); then
        return 0
    fi
    thumb=$((rows * rows / count))
    if (( thumb < 1 )); then thumb=1; fi
    start=$((top * (rows - thumb) / (count - rows)))
    for ((row=0; row<rows; row++)); do
        glyph=' ' style=''
        if (( row >= start && row < start + thumb )); then
            glyph=$_TUI_BORDER_SCROLL style=$_TUI_CFG_FOCUS
        fi
        _tui_render_put "$x" "$((y + row))" 1 "$style$glyph$_TUI_CFG_RESET"
    done
}

# ── widget: list ──────────────────────────────────────────────────────────
declare -gA _TUI_LIST_DATA=() _TUI_LIST_MATCHES=() _TUI_LIST_QUERY=() _TUI_LIST_POS=() _TUI_LIST_TOP=() _TUI_LIST_ROWS=()
declare -gA _TUI_LIST_SOURCE=() _TUI_LIST_SELECTED=() _TUI_LIST_CHECKED=()
declare -ga _TUI_LIST_CACHE=()
_TUI_LIST_CACHE_LAYOUT=''
_TUI_LIST_CACHE_FIRST=0
_TUI_LIST_CACHE_LAST=-1
_TUI_LIST_EDIT_ID=''
_TUI_LIST_DRAFT=''
TUI_LIST_VALUE=''
_TUI_LIST_WINDOW_POS=0
_TUI_LIST_WINDOW_TOP=0

tui_list_init() {
    local __list_id=$1
    local -n __list_new_data=$2
    local IFS=' ' LC_ALL=C
    local __list_indexes="${!__list_new_data[*]}"
    local __list_count=${#__list_new_data[@]}
    # Bash returns indexed-array keys in ascending order. With n keys, a
    # largest key of n-1 means none are missing.
    if (( __list_count )) && [[ ${__list_indexes##* } != "$((__list_count - 1))" ]]; then
        printf "$_TUI_CFG_LIST_INDEX_ERROR\n" "$__list_id" "$2" >&2
        return 2
    fi
    if [[ ${5-} == multi && ${__list_new_data[*]} == *$'\n'* ]]; then
        printf '%s\n' '多選列表的項目限一行.' >&2
        return 2
    fi
    if [[ -n ${4-} && ${_TUI_LIST_SOURCE[$__list_id]-} != "$4" ]]; then
        printf '列表 %s: 請使用 tui_list_open_source 建立資料檔.\n' "$__list_id" >&2
        return 2
    fi
    if [[ ${_TUI_LIST_SOURCE[$__list_id]+x} && ${_TUI_LIST_SOURCE[$__list_id]} != "${4-}" ]]; then
        rm -f -- "${_TUI_LIST_SOURCE[$__list_id]}" || return 2
        unset '_TUI_LIST_SOURCE[$__list_id]'
    fi
    _TUI_LIST_DATA[$__list_id]=$2 _TUI_LIST_MATCHES[$__list_id]=$3
    if [[ ${_TUI_LIST_SELECTED[$__list_id]+x} ]]; then
        local __list_key
        for __list_key in "${!_TUI_LIST_CHECKED[@]}"; do
            if [[ $__list_key == "$__list_id:"* ]]; then unset '_TUI_LIST_CHECKED[$__list_key]'; fi
        done
        unset '_TUI_LIST_SELECTED[$__list_id]'
    fi
    if [[ ${5-} == multi ]]; then _TUI_LIST_SELECTED[$__list_id]=0; fi
    _TUI_LIST_QUERY[$__list_id]='' _TUI_LIST_POS[$__list_id]=0 _TUI_LIST_TOP[$__list_id]=0 _TUI_LIST_ROWS[$__list_id]=1
    _TUI_LIST_CACHE_LAYOUT=''
}

tui_list_open_source() {
    local __list_id=$1 __list_path
    if [[ ! ${_TUI_LIST_SOURCE[$__list_id]+x} ]]; then
        if ! __list_path=$(mktemp "${TMPDIR:-/tmp}/tui-list.XXXXXXXX"); then
            printf '%s\n' "$_TUI_CFG_LIST_SOURCE_ERROR" >&2
            return 2
        fi
        _TUI_LIST_SOURCE[$__list_id]=$__list_path
    fi
    if [[ -n ${2-} ]]; then printf -v "$2" '%s' "${_TUI_LIST_SOURCE[$__list_id]}"; fi
}

tui_list_editing() { [[ $_TUI_LIST_EDIT_ID == "$1" ]]; }

_tui_list_cleanup() {
    if (( ${#_TUI_LIST_SOURCE[@]} )); then rm -f -- "${_TUI_LIST_SOURCE[@]}"; fi
}

_tui_list_count() {
    local __list_id=$1
    local -n __list_data_ref=${_TUI_LIST_DATA[$__list_id]} __list_matches_ref=${_TUI_LIST_MATCHES[$__list_id]}
    _TUI_LIST_COUNT=${#__list_data_ref[@]}
    if [[ -n ${_TUI_LIST_QUERY[$__list_id]} ]]; then
        _TUI_LIST_COUNT=${#__list_matches_ref[@]}
    fi
}

_tui_list_window() {
    local __list_pos=$1 __list_top=$2 __list_count=$3 __list_rows=$4
    local __list_max_top=$((__list_count - __list_rows))
    if (( __list_max_top < 0 )); then __list_max_top=0; fi
    if (( __list_pos >= __list_count )); then __list_pos=$((__list_count - 1)); fi
    if (( __list_pos < 0 )); then __list_pos=0; fi
    if (( __list_pos < __list_top )); then __list_top=$__list_pos; fi
    if (( __list_pos >= __list_top + __list_rows )); then __list_top=$((__list_pos - __list_rows + 1)); fi
    if (( __list_top > __list_max_top )); then __list_top=$__list_max_top; fi
    if (( __list_top < 0 )); then __list_top=0; fi
    _TUI_LIST_WINDOW_POS=$__list_pos _TUI_LIST_WINDOW_TOP=$__list_top
}

_tui_list_set_window() {
    local __list_id=$1 __list_pos=$2 __list_rows=$3
    _tui_list_count "$__list_id"
    _tui_list_window "$__list_pos" "${_TUI_LIST_TOP[$__list_id]}" "$_TUI_LIST_COUNT" "$__list_rows"
    _TUI_LIST_POS[$__list_id]=$_TUI_LIST_WINDOW_POS _TUI_LIST_TOP[$__list_id]=$_TUI_LIST_WINDOW_TOP
    _TUI_LIST_ROWS[$__list_id]=$__list_rows
}

_tui_list_index() {
    local -n __list_matches_ref=${_TUI_LIST_MATCHES[$1]}
    _TUI_LIST_INDEX=$2
    if [[ -n ${_TUI_LIST_QUERY[$1]} ]]; then
        _TUI_LIST_INDEX=$((${__list_matches_ref[$2]:-0} - 1))
    fi
}

tui_list_current() {
    local -n __list_data_ref=${_TUI_LIST_DATA[$1]}
    _tui_list_index "$1" "${_TUI_LIST_POS[$1]}"
    TUI_LIST_VALUE=''
    if (( _TUI_LIST_INDEX >= 0 )) && [[ -v '__list_data_ref[_TUI_LIST_INDEX]' ]]; then
        TUI_LIST_VALUE=${__list_data_ref[_TUI_LIST_INDEX]}
        return 0
    fi
    return 1
}

_tui_list_apply() {
    local __list_id=$1 __list_query=$2
    local -n __list_data_ref=${_TUI_LIST_DATA[$__list_id]} __list_matches_ref=${_TUI_LIST_MATCHES[$__list_id]}
    local __list_records=''
    if [[ $__list_query == "${_TUI_LIST_QUERY[$__list_id]}" ]]; then return 0; fi
    if [[ $__list_query == *$'\n'* ]]; then
        printf '%s\n' "$_TUI_CFG_FILTER_MULTILINE" >&2
        return 2
    fi
    if [[ -n $__list_query && ${#__list_data_ref[@]} -gt 0 ]]; then
        # NUL records preserve list indexes for filenames containing newlines.
        if [[ ! ${_TUI_LIST_SOURCE[$__list_id]+x} ]]; then
            tui_list_open_source "$__list_id" || return
            if ! (export LC_ALL=C; printf '%s\0' "${__list_data_ref[@]}") > "${_TUI_LIST_SOURCE[$__list_id]}"; then
                printf '%s\n' "$_TUI_CFG_LIST_SOURCE_ERROR" >&2
                return 2
            fi
        fi
        # grep returns 1 for a valid search with no matches.
        if ! __list_records=$(
            set -o pipefail
            { LC_ALL=$_TUI_LOCALE grep -azFin -- "$__list_query" "${_TUI_LIST_SOURCE[$__list_id]}" || [[ $? == 1 ]]; } |
                cut -z -d : -f 1 |
                tr '\000' '\n'
        ); then
            printf '%s\n' "$_TUI_CFG_FILTER_ERROR" >&2
            return 2
        fi
    fi
    __list_matches_ref=()
    if [[ -n $__list_records ]]; then
        local LC_ALL=C
        mapfile -t __list_matches_ref <<< "$__list_records"
    fi
    _TUI_LIST_QUERY[$__list_id]=$__list_query _TUI_LIST_POS[$__list_id]=0 _TUI_LIST_TOP[$__list_id]=0
    _TUI_LIST_CACHE_LAYOUT=''
}

tui_list_render() {
    local __list_id=$1 __list_x=$(($2 + 1)) __list_y=$3 __list_w=$(($4 - 2)) __list_h=$5 __list_focused=$6
    local __list_rows=$((__list_h - 1)) __list_content_w=$((__list_w - 1))
    local -n __list_data_ref=${_TUI_LIST_DATA[$__list_id]}
    local __list_count __list_top __list_pos __list_end __list_prefix
    local __list_row __list_visible __list_style __list_width=$__list_content_w
    local __list_layout=$__list_id:$__list_content_w
    if (( __list_focused )); then
        _TUI_APP_WIDGET=list
        if [[ ${_TUI_LIST_SELECTED[$__list_id]+x} ]]; then _TUI_APP_WIDGET=multi; fi
    fi
    if [[ ${_TUI_LIST_SELECTED[$__list_id]+x} ]]; then __list_width=$((__list_width - 4)); fi
    _tui_list_set_window "$__list_id" "${_TUI_LIST_POS[$__list_id]}" "$__list_rows"
    __list_count=$_TUI_LIST_COUNT
    __list_pos=${_TUI_LIST_POS[$__list_id]} __list_top=${_TUI_LIST_TOP[$__list_id]}
    __list_end=$((__list_top + __list_rows - 1))
    if (( __list_end >= __list_count )); then __list_end=$((__list_count - 1)); fi

    # Cache only this viewport. Moving by one row normally formats one new item.
    if [[ $__list_layout != "$_TUI_LIST_CACHE_LAYOUT" ]]; then
        _TUI_LIST_CACHE=() _TUI_LIST_CACHE_FIRST=0 _TUI_LIST_CACHE_LAST=-1 _TUI_LIST_CACHE_LAYOUT=$__list_layout
    fi
    for ((__list_visible=_TUI_LIST_CACHE_FIRST; __list_visible<=_TUI_LIST_CACHE_LAST; __list_visible++)); do
        if (( __list_visible < __list_top || __list_visible > __list_end )); then unset '_TUI_LIST_CACHE[__list_visible]'; fi
    done
    for ((__list_visible=__list_top; __list_visible<=__list_end; __list_visible++)); do
        if [[ ! -v '_TUI_LIST_CACHE[__list_visible]' ]]; then
            _tui_list_index "$__list_id" "$__list_visible"
            _tui_text_fit "${__list_data_ref[_TUI_LIST_INDEX]}" "$__list_width"
            _TUI_LIST_CACHE[__list_visible]=$_TUI_TEXT_RESULT
        fi
        __list_style=''
        if (( __list_visible == __list_pos )); then
            __list_style=$_TUI_CFG_SELECTION_INACTIVE
            if (( __list_focused )); then __list_style=$_TUI_CFG_SELECTION_ACTIVE; fi
        fi
        __list_prefix=''
        if [[ ${_TUI_LIST_SELECTED[$__list_id]+x} ]]; then
            _tui_list_index "$__list_id" "$__list_visible"
            __list_prefix='[ ] '
            if [[ ${_TUI_LIST_CHECKED[$__list_id:$_TUI_LIST_INDEX]+x} ]]; then __list_prefix='[x] '; fi
        fi
        __list_row=$((__list_y + __list_visible - __list_top))
        _tui_render_put "$__list_x" "$__list_row" "$__list_content_w" "$__list_style$__list_prefix${_TUI_LIST_CACHE[__list_visible]}$_TUI_CFG_RESET"
    done
    _TUI_LIST_CACHE_FIRST=$__list_top _TUI_LIST_CACHE_LAST=$__list_end
    if (( __list_count == 0 )); then
        _tui_text_fit "$TUI_EMPTY" "$__list_content_w"
        _tui_render_put "$__list_x" "$__list_y" "$__list_content_w" "$_TUI_CFG_MUTED$_TUI_TEXT_RESULT$_TUI_CFG_RESET"
    fi
    _tui_border_scroll "$((__list_x + __list_content_w))" "$__list_y" "$__list_rows" "$__list_count" "$__list_top"

    _tui_list_status "$__list_id"
    _tui_text_fit "$_TUI_LIST_STATUS" "$__list_w"
    _tui_render_put "$__list_x" "$((__list_y + __list_h - 1))" "$__list_w" "$_TUI_CFG_MUTED$_TUI_TEXT_RESULT$_TUI_CFG_RESET"
}

_tui_list_status() {
    local __list_id=$1 __list_ordinal=0 __list_summary __list_query=${_TUI_LIST_QUERY[$1]}
    local -n __list_data_ref=${_TUI_LIST_DATA[$1]}
    if (( _TUI_LIST_COUNT )); then __list_ordinal=$((_TUI_LIST_POS[$__list_id] + 1)); fi
    printf -v _TUI_LIST_STATUS "$_TUI_CFG_POSITION" "$__list_ordinal" "$_TUI_LIST_COUNT"
    if [[ ${_TUI_LIST_SELECTED[$__list_id]+x} ]]; then _TUI_LIST_STATUS+="  已選 ${_TUI_LIST_SELECTED[$__list_id]}"; fi
    if [[ $_TUI_LIST_EDIT_ID == "$__list_id" ]]; then
        printf -v __list_summary "$TUI_DRAFT" "$_TUI_LIST_DRAFT"
        _TUI_LIST_STATUS+="  $__list_summary"
    elif [[ -n $__list_query ]]; then
        printf -v _TUI_LIST_STATUS "$_TUI_CFG_RESULTS" "$_TUI_LIST_STATUS" "$__list_query" "$_TUI_LIST_COUNT" "${#__list_data_ref[@]}"
    fi
}

_tui_list_check() {
    local id=$1 key=$1:$2 checked=$3
    if (( checked )) && [[ ! ${_TUI_LIST_CHECKED[$key]+x} ]]; then
        _TUI_LIST_CHECKED[$key]=1
        _TUI_LIST_SELECTED[$id]=$((_TUI_LIST_SELECTED[$id] + 1))
    elif (( ! checked )) && [[ ${_TUI_LIST_CHECKED[$key]+x} ]]; then
        unset '_TUI_LIST_CHECKED[$key]'
        _TUI_LIST_SELECTED[$id]=$((_TUI_LIST_SELECTED[$id] - 1))
    fi
}

_tui_list_check_all() {
    local id=$1 index checked=0
    _tui_list_count "$id"
    for ((index=0; index<_TUI_LIST_COUNT; index++)); do
        _tui_list_index "$id" "$index"
        if [[ ! ${_TUI_LIST_CHECKED[$id:$_TUI_LIST_INDEX]+x} ]]; then checked=1; break; fi
    done
    for ((index=0; index<_TUI_LIST_COUNT; index++)); do
        _tui_list_index "$id" "$index"
        _tui_list_check "$id" "$_TUI_LIST_INDEX" "$checked"
    done
}

_tui_list_confirm_selected() {
    local __list_id=$1 __list_index __list_selected=${_TUI_LIST_SELECTED[$1]}
    local -n __list_data_ref=${_TUI_LIST_DATA[$1]}
    if (( __list_selected )) && tui_confirm "輸出 $__list_selected 個項目?"; then
        _TUI_APP_VALUES=()
        for ((__list_index=0; __list_index<${#__list_data_ref[@]}; __list_index++)); do
            if [[ ${_TUI_LIST_CHECKED[$__list_id:$__list_index]+x} ]]; then
                _TUI_APP_VALUES+=("${__list_data_ref[__list_index]}")
            fi
        done
        _TUI_APP_DONE=1
    fi
}

_tui_list_edit_key() {
    local __list_id=$1
    case $2 in
        enter)  _TUI_LIST_EDIT_ID=''; _tui_list_apply "$__list_id" "$_TUI_LIST_DRAFT" || return ;;
        esc)    _tui_list_apply "$__list_id" ''; _TUI_LIST_EDIT_ID='' ;;
        erase)  _TUI_LIST_DRAFT=${_TUI_LIST_DRAFT%?} ;;
        erase-all) _TUI_LIST_DRAFT='' ;;
        *)
            if [[ -n $_TUI_INPUT_RAW && $_TUI_INPUT_RAW != [[:cntrl:]] && $_TUI_INPUT_RAW != *$'\e'* ]]; then
                _TUI_LIST_DRAFT+=$_TUI_INPUT_RAW
            fi
            ;;
    esac
    return 0
}

tui_list_key() {
    local __list_id=$1 __list_action=$2
    if [[ $_TUI_LIST_EDIT_ID == "$__list_id" ]]; then
        _tui_list_edit_key "$__list_id" "$__list_action"
        return
    fi
    local __list_rows=${3:-${_TUI_LIST_ROWS[$__list_id]}}
    if (( __list_rows != _TUI_LIST_ROWS[$__list_id] )); then
        _tui_list_set_window "$__list_id" "${_TUI_LIST_POS[$__list_id]}" "$__list_rows"
    fi
    local __list_pos=${_TUI_LIST_POS[$__list_id]}
    case $__list_action in
        up)   __list_pos=$((__list_pos - 1)) ;;
        down) __list_pos=$((__list_pos + 1)) ;;
        pgup) __list_pos=$((__list_pos - __list_rows)) ;;
        pgdn) __list_pos=$((__list_pos + __list_rows)) ;;
        home) __list_pos=0 ;;
        end)  _tui_list_count "$__list_id"; __list_pos=$((_TUI_LIST_COUNT - 1)) ;;
        filter) _TUI_LIST_EDIT_ID=$__list_id; _TUI_LIST_DRAFT=${_TUI_LIST_QUERY[$__list_id]}; return 0 ;;
        esc)    _tui_list_apply "$__list_id" ''; return ;;
        check|check-all)
            [[ ${_TUI_LIST_SELECTED[$__list_id]+x} ]] || return 1
            if [[ $__list_action == check-all ]]; then
                _tui_list_check_all "$__list_id"
            elif tui_list_current "$__list_id"; then
                local __list_checked=1
                if [[ ${_TUI_LIST_CHECKED[$__list_id:$_TUI_LIST_INDEX]+x} ]]; then __list_checked=0; fi
                _tui_list_check "$__list_id" "$_TUI_LIST_INDEX" "$__list_checked"
            fi
            return 0
            ;;
        enter)
            if [[ ${_TUI_LIST_SELECTED[$__list_id]+x} ]]; then
                _tui_list_confirm_selected "$__list_id"
            elif tui_list_current "$__list_id"; then
                _TUI_APP_VALUES=("$TUI_LIST_VALUE") _TUI_APP_DONE=1
            fi
            return 0
            ;;
        *) return 1 ;;
    esac
    _tui_list_set_window "$__list_id" "$__list_pos" "$__list_rows"
}

# ── widget: view / bar ────────────────────────────────────────────────────
declare -gA _TUI_VIEW_TOP=() _TUI_VIEW_ROWS=() _TUI_VIEW_COUNT=()
_TUI_BAR_HINT_WIDTH=0
_TUI_BAR_HINT_ROW=''
_TUI_BAR_HINT_SOURCE=''
_TUI_BAR_HINT_COMPACT=''

tui_view_render() { _tui_view_render 0 "$@"; }

_tui_view_render() {
    local __view_skip=$1
    shift
    local __view_id=$1 __view_x=$(($2 + 1)) __view_y=$3 __view_w=$(($4 - 2)) __view_h=$5
    local -n __view_content_ref=$6
    local __view_top=${_TUI_VIEW_TOP[$__view_id]:-0} __view_count=$((${#__view_content_ref[@]} - __view_skip))
    local __view_max_top=$((__view_count - __view_h)) __view_offset
    local __view_clip_w=${8:-$__view_w} __view_padding=''
    if (( __view_clip_w < __view_w )); then
        printf -v __view_padding '%*s' "$((__view_w - __view_clip_w))" ''
    else
        __view_clip_w=$__view_w
    fi
    if (( ${7:-0} )); then _TUI_APP_WIDGET=view; fi
    if (( __view_max_top < 0 )); then __view_max_top=0; fi
    if (( __view_top > __view_max_top )); then __view_top=$__view_max_top; fi
    _TUI_VIEW_TOP[$__view_id]=$__view_top _TUI_VIEW_ROWS[$__view_id]=$__view_h _TUI_VIEW_COUNT[$__view_id]=$__view_count
    for ((__view_offset=0; __view_offset<__view_h && __view_top+__view_offset<__view_count; __view_offset++)); do
        _tui_text_fit "${__view_content_ref[__view_skip+__view_top+__view_offset]}" "$__view_clip_w"
        _tui_render_put "$__view_x" "$((__view_y + __view_offset))" "$__view_w" "$_TUI_TEXT_RESULT$__view_padding$_TUI_CFG_RESET"
    done
}

tui_view_reset() { _TUI_VIEW_TOP[$1]=0; }

tui_view_key() {
    local __view_id=$1 __view_pos=${_TUI_VIEW_TOP[$1]:-0}
    local __view_rows=${3:-${_TUI_VIEW_ROWS[$1]:-1}} __view_count=${4:-${_TUI_VIEW_COUNT[$1]:-0}}
    local __view_max_top=$((__view_count - __view_rows))
    if (( __view_max_top < 0 )); then __view_max_top=0; fi
    if (( __view_pos > __view_max_top )); then __view_pos=$__view_max_top; fi
    case $2 in
        up)   __view_pos=$((__view_pos - 1)) ;;
        down) __view_pos=$((__view_pos + 1)) ;;
        pgup) __view_pos=$((__view_pos - __view_rows)) ;;
        pgdn) __view_pos=$((__view_pos + __view_rows)) ;;
        home) __view_pos=0 ;;
        end)  __view_pos=$__view_max_top ;;
        *) return 1 ;;
    esac
    if (( __view_pos < 0 )); then __view_pos=0; fi
    if (( __view_pos > __view_max_top )); then __view_pos=$__view_max_top; fi
    _TUI_VIEW_TOP[$__view_id]=$__view_pos
}

# ── widget: file ──────────────────────────────────────────────────────────
_TUI_FILE_TAIL_BYTES=1048576
_TUI_FILE_MAX_LINES=2000
_TUI_FILE_MAX_CHARS=1000

_tui_file_check() {
    local path=$1
    _TUI_FILE_REASON=''
    if [[ -f $path ]]; then
        if [[ -r $path ]]; then return 0; fi
        _TUI_FILE_REASON='無法讀取 / 無權限'
    elif [[ -d $path ]]; then _TUI_FILE_REASON='無法預覽 / 目錄'
    elif [[ -p $path ]]; then _TUI_FILE_REASON='無法預覽 / FIFO'
    elif [[ -b $path || -c $path ]]; then _TUI_FILE_REASON='無法預覽 / 裝置'
    elif [[ -S $path ]]; then _TUI_FILE_REASON='無法預覽 / socket'
    elif [[ ! -e $path ]]; then
        local error
        error=$(LC_ALL=C stat -L -- "$path" 2>&1) || :
        case $error in
            *': Permission denied') _TUI_FILE_REASON='無法讀取 / 無權限' ;;
            *': No such file or directory'|*': Not a directory')
                _TUI_FILE_REASON='無法讀取 / 無法找到檔案'
                ;;
            *) _TUI_FILE_REASON='無法讀取 / 無法取得檔案資訊' ;;
        esac
    else _TUI_FILE_REASON='無法預覽 / 特殊檔'
    fi
    return 1
}

_tui_file_size_label() {
    local bytes=$1 scale=1 unit=0 tenths
    local -a units=(B KB MB GB TB)
    while (( unit < ${#units[@]} - 1 && bytes / scale >= 1000 )); do
        unit=$((unit + 1)) scale=$((scale * 1000))
    done
    if (( unit == 0 )); then
        _TUI_FILE_SIZE="$bytes B"
    else
        tenths=$((bytes / scale * 10 + (bytes % scale * 10 + scale / 2) / scale))
        _TUI_FILE_SIZE="$((tenths / 10)).$((tenths % 10)) ${units[unit]}"
    fi
}

_tui_file_tail() {
    local -x LC_ALL=C
    local __file_cap="1-$((4 * (_TUI_FILE_MAX_CHARS + 1)))"
    # A zero-size regular file can generate content as it is read.
    {
        if (( $2 == 0 )); then
            head -c "$_TUI_FILE_TAIL_BYTES" -- "$1"
        else
            tail -c "$_TUI_FILE_TAIL_BYTES" -- "$1" | head -c "$_TUI_FILE_TAIL_BYTES"
            local -a __file_read_status=("${PIPESTATUS[@]}")
            (( (__file_read_status[0] == 0 || __file_read_status[0] == 141) && __file_read_status[1] == 0 ))
        fi
    } |
        tail -n "$_TUI_FILE_MAX_LINES" |
        cut -b "$__file_cap" |
        tr '\000-\011\013-\037\177' '?'
    local -a __file_status=("${PIPESTATUS[@]}")
    (( __file_status[0] == 0 && __file_status[1] == 0 && __file_status[2] == 0 && __file_status[3] == 0 ))
}

_tui_file_preview() {
    local LC_ALL=C
    local -n __file_preview_lines=$2
    local __file_path=$1 __file_tool __file_bytes __file_sample __file_output
    # Coreutils recognizes "-" as stdin even after --.
    if [[ $__file_path == - ]]; then __file_path=./-; fi
    if ! _tui_file_check "$__file_path"; then
        __file_preview_lines=("$_TUI_FILE_REASON")
        return
    fi
    for __file_tool in stat od tail head cut tr; do
        if ! command -v "$__file_tool" >/dev/null; then
            __file_preview_lines=("無法預覽 / 缺少 $__file_tool")
            return
        fi
    done
    if ! __file_bytes=$(LC_ALL=C stat -Lc '%s' -- "$__file_path" 2>/dev/null); then
        _tui_file_check "$__file_path" || :
        __file_preview_lines=("${_TUI_FILE_REASON:-無法讀取 / stat 失敗}")
        return
    fi
    _tui_file_size_label "$__file_bytes"
    if ! __file_sample=$(LC_ALL=C od -An -v -N 8192 -t x1 -- "$__file_path" 2>/dev/null); then
        _tui_file_check "$__file_path" || :
        __file_preview_lines=("${_TUI_FILE_REASON:-無法讀取 / od 失敗}")
        return
    fi
    if (( __file_bytes == 0 )) && [[ -n $__file_sample ]]; then _TUI_FILE_SIZE='大小未知'; fi
    if [[ $__file_sample == *' 00'* ]]; then
        __file_preview_lines=("二進位檔 / $_TUI_FILE_SIZE" '不顯示內容')
        return
    fi
    # A sentinel keeps final blank lines through command substitution.
    if ! __file_output=$(_tui_file_tail "$__file_path" "$__file_bytes" 2>/dev/null && printf '\034'); then
        _tui_file_check "$__file_path" || :
        __file_preview_lines=("${_TUI_FILE_REASON:-無法讀取 / 預覽資料讀取失敗}")
        return
    fi
    __file_preview_lines=()
    __file_output=${__file_output%$'\034'}
    if [[ -n $__file_output ]]; then
        mapfile -t __file_preview_lines <<< "${__file_output%$'\n'}"
        if (( __file_bytes == 0 )); then _TUI_FILE_SIZE='大小未知'; fi
    fi
    if [[ $_TUI_FILE_SIZE == '大小未知' ]]; then
        __file_preview_lines=("顯示 ${#__file_preview_lines[@]} 行 / $_TUI_FILE_SIZE" "${__file_preview_lines[@]}")
    else
        __file_preview_lines=("顯示最後 ${#__file_preview_lines[@]} 行 / $_TUI_FILE_SIZE" "${__file_preview_lines[@]}")
    fi
}

tui_file_read() {
    local __file_defer=0
    if [[ $1 == --defer ]]; then __file_defer=1; shift; fi
    local -n __file_lines=$2
    local __file_utf8='中'
    if (( ${#__file_utf8} != 1 )); then
        if ! _tui_deps_locale; then
            __file_lines=('無法預覽 / 缺少 UTF-8 locale')
            return 0
        fi
        local LC_ALL=$_TUI_LOCALE
    fi
    _tui_file_preview "$1" "$2"
    if (( ! __file_defer )); then
        local __file_i __file_text
        for ((__file_i=1; __file_i<${#__file_lines[@]}; __file_i++)); do
            _tui_text_prepare "${__file_lines[__file_i]}" "$_TUI_FILE_MAX_CHARS" || :
            __file_text=${_TUI_TEXT_PLAIN//[$_TUI_CFG_UNSAFE_UNICODE]/?}
            if (( ${#__file_text} > _TUI_FILE_MAX_CHARS )); then
                __file_text=${__file_text:0:_TUI_FILE_MAX_CHARS-1}…
            fi
            __file_lines[__file_i]=$__file_text
        done
    fi
    if (( $# > 2 )); then
        shift 2
        __file_lines=("${__file_lines[0]}" "$@" "${__file_lines[@]:1}")
    fi
}

tui_file_render() {
    local -n __file_lines=$6
    local __file_w=$(($4 - 2))
    if (( ${7:-0} )); then
        _TUI_APP_WIDGET=file
    elif [[ $_TUI_APP_WIDGET == list ]]; then
        _TUI_APP_WIDGET=file-list
    fi
    if (( ! ${#__file_lines[@]} )); then return 0; fi
    _tui_text_fit "${__file_lines[0]-}" "$__file_w"
    _tui_render_put "$(($2 + 1))" "$3" "$__file_w" "$_TUI_CFG_BOLD$_TUI_TEXT_RESULT$_TUI_CFG_RESET"
    _tui_view_render 1 "$1" "$2" "$(($3 + 1))" "$4" "$(($5 - 1))" "$6" 0 "$_TUI_FILE_MAX_CHARS"
}

# ── widget: table ─────────────────────────────────────────────────────────
declare -gA _TUI_TABLE_HEADERS=() _TUI_TABLE_DATA=() _TUI_TABLE_LEFT=()
declare -gA _TUI_TABLE_SORT_COL=() _TUI_TABLE_DESC=()

tui_table_init() {
    local __table_id=$1
    local -n __table_headers=$2
    if [[ ! $__table_id =~ ^[a-zA-Z_][a-zA-Z_0-9]*$ ]] || (( ! ${#__table_headers[@]} )); then
        printf '%s\n' '表格需要有效的 ID 與至少一欄標題.' >&2
        return 2
    fi
    tui_list_init "$__table_id" "$3" "$4" || return
    declare -ga "_TUI_TABLE_SORTED_$__table_id=()"
    _TUI_TABLE_HEADERS[$__table_id]=$2 _TUI_TABLE_DATA[$__table_id]=$3
    _TUI_TABLE_LEFT[$__table_id]=0 _TUI_TABLE_SORT_COL[$__table_id]=-1 _TUI_TABLE_DESC[$__table_id]=0
}

_tui_table_sort() {
    local __table_id=$1 __table_col=$2 __table_desc=$3
    local -n __table_original=${_TUI_TABLE_DATA[$__table_id]} __table_sorted=_TUI_TABLE_SORTED_$__table_id
    local __table_tmp __table_key=$((__table_col + 1)) __table_query=${_TUI_LIST_QUERY[$__table_id]}
    local __table_rows_name=${_TUI_TABLE_DATA[$__table_id]}
    local -n __table_before=${_TUI_LIST_DATA[$__table_id]}
    local __table_cursor='' __table_occurrence=0 __table_i
    local __table_rows=${_TUI_LIST_ROWS[$__table_id]} __table_top=${_TUI_LIST_TOP[$__table_id]}
    if tui_list_current "$__table_id"; then
        __table_cursor=$TUI_LIST_VALUE
        # Exact duplicates keep their relative order with GNU sort -s.
        for ((__table_i=0; __table_i<=_TUI_LIST_INDEX; __table_i++)); do
            if [[ ${__table_before[__table_i]} == "$__table_cursor" ]]; then
                __table_occurrence=$((__table_occurrence + 1))
            fi
        done
    fi
    if (( __table_desc == 2 )); then
        __table_col=-1 __table_desc=0
        __table_sorted=()
    else
        local -a __table_args=(-s -z -t $'\t' -k "$__table_key,$__table_key")
        if (( __table_desc )); then __table_args+=(-r); fi
        _tui_deps_commands sort || return 2
        __table_tmp=$(mktemp "${TMPDIR:-/tmp}/tui-sort.XXXXXXXX") || return 2
        if (( ${#__table_original[@]} )) &&
            ! (set -o pipefail; printf '%s\0' "${__table_original[@]}" |
                LC_ALL=C sort "${__table_args[@]}" > "$__table_tmp"); then
            rm -f -- "$__table_tmp"
            return 2
        fi
        if ! mapfile -d '' -t __table_sorted < "$__table_tmp"; then
            rm -f -- "$__table_tmp"
            return 2
        fi
        rm -f -- "$__table_tmp" || return 2
        __table_rows_name=_TUI_TABLE_SORTED_$__table_id
    fi
    tui_list_init "$__table_id" "$__table_rows_name" "${_TUI_LIST_MATCHES[$__table_id]}" || return
    _tui_list_apply "$__table_id" "$__table_query" || return
    _TUI_TABLE_SORT_COL[$__table_id]=$__table_col _TUI_TABLE_DESC[$__table_id]=$__table_desc
    if (( __table_occurrence )); then
        local -n __table_after=$__table_rows_name
        _tui_list_count "$__table_id"
        for ((__table_i=0; __table_i<_TUI_LIST_COUNT; __table_i++)); do
            _tui_list_index "$__table_id" "$__table_i"
            if [[ ${__table_after[_TUI_LIST_INDEX]} == "$__table_cursor" ]]; then
                __table_occurrence=$((__table_occurrence - 1))
                if (( ! __table_occurrence )); then
                    _TUI_LIST_TOP[$__table_id]=$__table_top
                    _tui_list_set_window "$__table_id" "$__table_i" "$__table_rows"
                    break
                fi
            fi
        done
    fi
}

# Two spaces separate columns. Start each at up to six cells, then share
# remaining space until every column reaches its preferred width.
_tui_table_widths() {
    local -n __table_natural=$1 __table_widths=$3
    local __table_budget=$(( $2 - 2 * (${#__table_natural[@]} - 1) ))
    local __table_i __table_need __table_used=0 __table_grew
    __table_widths=()
    for ((__table_i=0; __table_i<${#__table_natural[@]}; __table_i++)); do
        __table_need=${__table_natural[__table_i]}
        if (( __table_need > 6 )); then __table_need=6; fi
        if (( __table_need < 1 )); then __table_need=1; fi
        if (( __table_need > __table_budget )); then __table_need=$__table_budget; fi
        __table_widths[__table_i]=$__table_need
        __table_used=$((__table_used + __table_need))
    done
    while (( __table_used < __table_budget )); do
        __table_grew=0
        for ((__table_i=0; __table_i<${#__table_natural[@]} && __table_used<__table_budget; __table_i++)); do
            if (( __table_widths[__table_i] < __table_natural[__table_i] )); then
                __table_widths[__table_i]=$((__table_widths[__table_i] + 1))
                __table_used=$((__table_used + 1)) __table_grew=1
            fi
        done
        if (( ! __table_grew )); then break; fi
    done
}

_tui_table_visible_cells() {
    local __table_record=$1 __table_first=$2 __table_last=$3 __table_i
    local -n __table_cells=$4
    __table_cells=()
    for ((__table_i=0; __table_i<__table_last; __table_i++)); do
        if (( __table_i >= __table_first )); then __table_cells+=("${__table_record%%$'\t'*}"); fi
        if [[ $__table_record == *$'\t'* ]]; then
            __table_record=${__table_record#*$'\t'}
        else
            __table_record=''
        fi
    done
}

tui_table_render() {
    local __table_id=$1 __table_x=$(($2 + 1)) __table_y=$3 __table_w=$(($4 - 3))
    local __table_rows=$(($5 - 2)) __table_first=${_TUI_TABLE_LEFT[$1]} __table_h=$5
    local -n __table_headers=${_TUI_TABLE_HEADERS[$1]} __table_data=${_TUI_LIST_DATA[$1]}
    local __table_cols=$(((__table_w + 2) / 8)) __table_remaining=$((${#__table_headers[@]} - __table_first))
    if (( $6 )); then _TUI_APP_WIDGET=table; fi
    if (( __table_cols < 1 )); then __table_cols=1; fi
    if (( __table_cols > __table_remaining )); then __table_cols=$__table_remaining; fi
    _tui_list_set_window "$__table_id" "${_TUI_LIST_POS[$__table_id]}" "$__table_rows"
    local __table_top=${_TUI_LIST_TOP[$__table_id]} __table_end=$((${_TUI_LIST_TOP[$__table_id]} + __table_rows))
    if (( __table_end > _TUI_LIST_COUNT )); then __table_end=$_TUI_LIST_COUNT; fi

    local __table_row __table_i __table_text __table_line __table_style
    local -a __table_width=() __table_preferred=() __table_grid=() __table_visible_cells=()
    # Row zero is the header. Measure and format only the viewport.
    for ((__table_i=0; __table_i<__table_cols; __table_i++)); do
        __table_grid[__table_i]=${__table_headers[__table_first+__table_i]}
        if (( __table_i == 0 )); then __table_grid[__table_i]="> ${__table_grid[__table_i]}"; fi
        _tui_text_clip "${__table_grid[__table_i]}" "$__table_w"
        __table_preferred[__table_i]=$_TUI_TEXT_WIDTH
    done
    for ((__table_row=__table_top; __table_row<__table_end; __table_row++)); do
        _tui_list_index "$__table_id" "$__table_row"
        _tui_table_visible_cells "${__table_data[_TUI_LIST_INDEX]}" "$__table_first" \
            "$((__table_first + __table_cols))" __table_visible_cells
        for ((__table_i=0; __table_i<__table_cols; __table_i++)); do
            __table_text=${__table_visible_cells[__table_i]}
            __table_grid[(__table_row-__table_top+1)*__table_cols+__table_i]=$__table_text
            _tui_text_clip "$__table_text" "$__table_w"
            if (( _TUI_TEXT_WIDTH > __table_preferred[__table_i] )); then __table_preferred[__table_i]=$_TUI_TEXT_WIDTH; fi
        done
    done
    _tui_table_widths __table_preferred "$__table_w" __table_width
    for ((__table_row=0; __table_row<=__table_end-__table_top; __table_row++)); do
        __table_line='' __table_style=''
        if (( __table_row == 0 )); then
            __table_style=$_TUI_CFG_BOLD
        elif (( __table_top + __table_row - 1 == _TUI_LIST_POS[$__table_id] )); then
            __table_style=$_TUI_CFG_SELECTION_INACTIVE
            if (( $6 )); then __table_style=$_TUI_CFG_SELECTION_ACTIVE; fi
        fi
        for ((__table_i=0; __table_i<__table_cols; __table_i++)); do
            if (( __table_i )); then __table_line+='  '; fi
            _tui_text_fit "${__table_grid[__table_row*__table_cols+__table_i]}" "${__table_width[__table_i]}"
            __table_line+=$_TUI_TEXT_RESULT
        done
        _tui_text_fit "$__table_line" "$__table_w"
        _tui_render_put "$__table_x" "$((__table_y + __table_row))" "$__table_w" "$__table_style$_TUI_TEXT_RESULT$_TUI_CFG_RESET"
    done
    if (( ! _TUI_LIST_COUNT )); then
        _tui_text_fit "$TUI_EMPTY" "$__table_w"
        _tui_render_put "$__table_x" "$((__table_y + 1))" "$__table_w" "$_TUI_CFG_MUTED$_TUI_TEXT_RESULT$_TUI_CFG_RESET"
    fi
    _tui_border_scroll "$((__table_x + __table_w))" "$((__table_y + 1))" "$__table_rows" "$_TUI_LIST_COUNT" "$__table_top"

    _tui_list_status "$__table_id"
    local __table_sort=${_TUI_TABLE_SORT_COL[$__table_id]} __table_direction='升冪'
    __table_line="$_TUI_LIST_STATUS  欄 $((__table_first + 1))-$((__table_first + __table_cols))/${#__table_headers[@]}"
    if (( __table_sort >= 0 )); then
        if (( _TUI_TABLE_DESC[$__table_id] )); then __table_direction='降冪'; fi
        __table_line+="  ${__table_headers[__table_sort]} $__table_direction"
    else
        __table_line+='  原順序'
    fi
    _tui_text_fit "$__table_line" "$((__table_w + 1))"
    _tui_render_put "$__table_x" "$((__table_y + __table_h - 1))" "$((__table_w + 1))" "$_TUI_CFG_MUTED$_TUI_TEXT_RESULT$_TUI_CFG_RESET"
}

tui_table_key() {
    local __table_id=$1 __table_action=$2 __table_left=${_TUI_TABLE_LEFT[$1]} __table_desc=0
    local -n __table_headers=${_TUI_TABLE_HEADERS[$1]}
    if tui_list_editing "$__table_id"; then
        tui_list_key "$@"
        return
    fi
    case $__table_action in
        table-left)  if (( __table_left > 0 )); then _TUI_TABLE_LEFT[$__table_id]=$((__table_left - 1)); fi ;;
        table-right) if (( __table_left + 1 < ${#__table_headers[@]} )); then _TUI_TABLE_LEFT[$__table_id]=$((__table_left + 1)); fi ;;
        table-sort)
            if (( __table_left == _TUI_TABLE_SORT_COL[$__table_id] )); then
                __table_desc=$((_TUI_TABLE_DESC[$__table_id] + 1))
            fi
            _tui_table_sort "$__table_id" "$__table_left" "$__table_desc"
            ;;
        *) tui_list_key "$@" ;;
    esac
}

# ── widget: progress ──────────────────────────────────────────────────────
_TUI_PROGRESS_ID=''
_TUI_PROGRESS_PID=''
_TUI_PROGRESS_FD=''
_TUI_PROGRESS_TOTAL=0
_TUI_PROGRESS_DONE=0
_TUI_PROGRESS_SPIN=0
_TUI_PROGRESS_STATE=''
_TUI_PROGRESS_INPUT=''
_TUI_PROGRESS_EXIT=''
_TUI_PROGRESS_DEADLINE=0
_TUI_PROGRESS_KILL_SENT=0
_TUI_PROGRESS_DRAIN_FRAMES=0

tui_progress_start() {
    local __progress_id=$1 __progress_total=$2
    shift 2
    if [[ -n $_TUI_PROGRESS_PID ]]; then return 1; fi
    if [[ ! $__progress_total =~ ^(0|[1-9][0-9]{0,8})$ || $# == 0 ]]; then
        printf '%s\n' '進度需要總量 (0 到 999999999) 與背景指令.' >&2
        return 2
    fi
    _tui_deps_commands date sleep || return 2
    local -
    set -m
    # Job control gives the coprocess its own group. Its children inherit that
    # group after set +m. The startup byte keeps the pipe open until we own it.
    coproc _TUI_PROGRESS_JOB {
        set +m
        trap 'wait; exit 143' TERM
        IFS= read -r __progress_ready || exit 1
        _tui_app_invoke_plugin "$@" </dev/null 2>>"${_TUI_APP_LOG:-/dev/null}"
    }
    _TUI_PROGRESS_PID=$!
    if ! exec {_TUI_PROGRESS_FD}<&"${_TUI_PROGRESS_JOB[0]}" ||
        ! printf '\n' >&"${_TUI_PROGRESS_JOB[1]}"; then
        kill -s KILL -- "-$_TUI_PROGRESS_PID" 2>/dev/null || :
        wait "$_TUI_PROGRESS_PID" || :
        _tui_progress_close_pipe
        _TUI_PROGRESS_PID=''
        printf '%s\n' '無法開啟背景工作 pipe.' >&2
        return 2
    fi
    _TUI_PROGRESS_ID=$__progress_id _TUI_PROGRESS_TOTAL=$__progress_total _TUI_PROGRESS_DONE=0
    _TUI_PROGRESS_STATE='執行中' _TUI_PROGRESS_SPIN=0 _TUI_PROGRESS_INPUT=''
    _TUI_PROGRESS_EXIT='' _TUI_PROGRESS_DEADLINE=0 _TUI_PROGRESS_KILL_SENT=0 _TUI_PROGRESS_DRAIN_FRAMES=0
}

_tui_progress_close_pipe() {
    if [[ -n $_TUI_PROGRESS_FD ]]; then
        exec {_TUI_PROGRESS_FD}<&-
        _TUI_PROGRESS_FD=''
    fi
}

_tui_progress_drain() {
    [[ -n $_TUI_PROGRESS_FD ]] || return 1
    local LC_ALL=C __progress_chunk __progress_lines __progress_value
    local __progress_read_status __progress_changed=1 __progress_attempt
    for ((__progress_attempt=0; __progress_attempt<4; __progress_attempt++)); do
        IFS= read -r -t 0 -u "$_TUI_PROGRESS_FD" || break
        __progress_read_status=0
        IFS= read -r -d '' -n 8192 -t 0.012 -u "$_TUI_PROGRESS_FD" __progress_chunk ||
            __progress_read_status=$?
        __progress_chunk=$_TUI_PROGRESS_INPUT$__progress_chunk
        if [[ $__progress_chunk == *$'\n'* ]]; then
            # Only the newest complete counter is needed for this frame.
            __progress_lines=${__progress_chunk%$'\n'*}
            __progress_value=${__progress_lines##*$'\n'}
            __progress_chunk=${__progress_chunk##*$'\n'}
            if [[ $__progress_value =~ ^(0|[1-9][0-9]{0,8})$ ]] &&
                (( __progress_value != _TUI_PROGRESS_DONE )); then
                _TUI_PROGRESS_DONE=$__progress_value __progress_changed=0
            fi
        fi
        _TUI_PROGRESS_INPUT=$__progress_chunk
        if (( ${#_TUI_PROGRESS_INPUT} > 9 )); then _TUI_PROGRESS_INPUT='!'; fi
        if (( __progress_read_status == 1 )); then
            _tui_progress_close_pipe
            break
        fi
    done
    return "$__progress_changed"
}

_tui_progress_time() {
    local __progress_uptime __progress_unused __progress_fallback
    _TUI_PROGRESS_NOW=0
    # Linux uptime keeps the shutdown deadline steady across clock changes.
    if [[ -r /proc/uptime ]] &&
        IFS=' ' read -r __progress_uptime __progress_unused < /proc/uptime &&
        [[ $__progress_uptime =~ ^([0-9]+)\.([0-9]{2})$ ]]; then
        _TUI_PROGRESS_NOW=$((10#${BASH_REMATCH[1]} * 1000 + 10#${BASH_REMATCH[2]} * 10))
        return 0
    fi
    __progress_fallback=$(date +%s%3N) && [[ $__progress_fallback =~ ^[0-9]+$ ]] || return 1
    _TUI_PROGRESS_NOW=$__progress_fallback
}

_tui_progress_term() {
    kill -s TERM -- "-$_TUI_PROGRESS_PID" 2>/dev/null || :
    _TUI_PROGRESS_DEADLINE=1
    if _tui_progress_time; then _TUI_PROGRESS_DEADLINE=$((_TUI_PROGRESS_NOW + 1000)); fi
}

_tui_progress_finish() {
    _tui_progress_close_pipe
    _TUI_PROGRESS_PID=''
    if [[ $_TUI_PROGRESS_STATE == '正在取消' ]]; then
        _TUI_PROGRESS_STATE="已取消 / exit ${_TUI_PROGRESS_EXIT:-未知}"
    elif [[ $_TUI_PROGRESS_EXIT == 0 ]]; then
        _TUI_PROGRESS_STATE='已完成 / exit 0'
    else
        _TUI_PROGRESS_STATE="工作失敗 / exit ${_TUI_PROGRESS_EXIT:-未知}"
    fi
}

_tui_progress_poll() {
    [[ -n $_TUI_PROGRESS_PID ]] || return 1
    local __progress_changed=1
    _tui_progress_drain && __progress_changed=0
    if [[ -z $_TUI_PROGRESS_EXIT ]] && ! kill -0 "$_TUI_PROGRESS_PID" 2>/dev/null; then
        _TUI_PROGRESS_EXIT=0
        wait "$_TUI_PROGRESS_PID" || _TUI_PROGRESS_EXIT=$?
    fi
    if [[ -n $_TUI_PROGRESS_EXIT ]]; then
        if (( ! _TUI_PROGRESS_KILL_SENT )) && kill -0 -- "-$_TUI_PROGRESS_PID" 2>/dev/null; then
            if (( ! _TUI_PROGRESS_DEADLINE )); then _tui_progress_term; fi
        else
            # Data can arrive between the first drain and observing the exit.
            # Limit extra reads even if a writer has left the worker group.
            if (( ! _TUI_PROGRESS_KILL_SENT && _TUI_PROGRESS_DRAIN_FRAMES < 4 )) &&
                [[ -n $_TUI_PROGRESS_FD ]] && IFS= read -r -t 0 -u "$_TUI_PROGRESS_FD"; then
                _TUI_PROGRESS_DRAIN_FRAMES=$((_TUI_PROGRESS_DRAIN_FRAMES + 1))
                return "$__progress_changed"
            fi
            _tui_progress_finish
            return 0
        fi
    fi
    if (( _TUI_PROGRESS_DEADLINE )) &&
        { ! _tui_progress_time || (( _TUI_PROGRESS_NOW >= _TUI_PROGRESS_DEADLINE )); }; then
        if (( _TUI_PROGRESS_KILL_SENT )); then
            # Never wait indefinitely on a worker the kernel cannot reap.
            printf '%s\n' '背景工作收到 KILL 後尚未退出, exit code 無法取得.' >>"${_TUI_APP_LOG:-/dev/null}"
            _tui_progress_finish
            return 0
        fi
        kill -s KILL -- "-$_TUI_PROGRESS_PID" 2>/dev/null || :
        _TUI_PROGRESS_KILL_SENT=1
        _TUI_PROGRESS_DEADLINE=$((_TUI_PROGRESS_NOW + 250))
    fi
    if (( $1 && ! _TUI_PROGRESS_TOTAL )) && [[ $_TUI_PROGRESS_STATE == '執行中' ]]; then
        _TUI_PROGRESS_SPIN=$(((_TUI_PROGRESS_SPIN + 1) % 4))
        return 0
    fi
    return "$__progress_changed"
}

_tui_progress_percent() {
    _TUI_PROGRESS_PERCENT=0
    if (( $2 > 0 )); then _TUI_PROGRESS_PERCENT=$(($1 * 100 / $2)); fi
    if (( _TUI_PROGRESS_PERCENT > 100 )); then _TUI_PROGRESS_PERCENT=100; fi
    return 0
}

tui_progress_render() {
    local __progress_id=$1 __progress_x=$(($2 + 1)) __progress_y=$3 __progress_width=$(($4 - 2))
    local __progress_state='等待開始' __progress_label='' __progress_bar='' __progress_spinner='|/-\'
    local __progress_filled __progress_empty
    _TUI_APP_WIDGET=progress
    if [[ $_TUI_PROGRESS_ID == "$__progress_id" ]]; then
        __progress_state=$_TUI_PROGRESS_STATE
        if (( _TUI_PROGRESS_TOTAL )); then
            _tui_progress_percent "$_TUI_PROGRESS_DONE" "$_TUI_PROGRESS_TOTAL"
            __progress_label="進度 $_TUI_PROGRESS_PERCENT%  ($_TUI_PROGRESS_DONE/$_TUI_PROGRESS_TOTAL)"
            __progress_filled=$(((__progress_width - 2) * _TUI_PROGRESS_PERCENT / 100))
            printf -v __progress_empty '%*s' "$((__progress_width - 2 - __progress_filled))" ''
            printf -v __progress_bar '%*s' "$__progress_filled" ''
            __progress_bar="[${__progress_bar// /=}${__progress_empty// /-}]"
        elif [[ $__progress_state == '執行中' ]]; then
            __progress_label="執行中 ${__progress_spinner:_TUI_PROGRESS_SPIN:1}"
        fi
    fi
    _tui_text_fit "$__progress_label" "$__progress_width"
    _tui_render_put "$__progress_x" "$__progress_y" "$__progress_width" "$_TUI_CFG_BOLD$_TUI_TEXT_RESULT$_TUI_CFG_RESET"
    _tui_text_fit "$__progress_bar" "$__progress_width"
    _tui_render_put "$__progress_x" "$((__progress_y + 1))" "$__progress_width" "$_TUI_CFG_FOCUS$_TUI_TEXT_RESULT$_TUI_CFG_RESET"
    _tui_text_fit "$__progress_state" "$__progress_width"
    _tui_render_put "$__progress_x" "$((__progress_y + 2))" "$__progress_width" "$_TUI_TEXT_RESULT$_TUI_CFG_RESET"
}

_tui_progress_cancel() {
    [[ -n $_TUI_PROGRESS_PID ]] || return 1
    if [[ $_TUI_PROGRESS_STATE == '執行中' ]] && tui_confirm '取消背景工作?'; then
        if [[ -n $_TUI_PROGRESS_PID ]]; then
            _TUI_PROGRESS_STATE='正在取消'
            _tui_progress_term
        else
            _TUI_PROGRESS_STATE="已取消 / exit $_TUI_PROGRESS_EXIT"
        fi
    fi
}

_tui_progress_cleanup() {
    if [[ -n $_TUI_PROGRESS_PID ]]; then
        if (( ! _TUI_PROGRESS_DEADLINE )); then _tui_progress_term; fi
        while [[ -n $_TUI_PROGRESS_PID ]]; do
            _tui_progress_poll 0 || :
            if [[ -n $_TUI_PROGRESS_PID ]]; then sleep 0.02; fi
        done
    fi
}

# ── bar / confirmation ────────────────────────────────────────────────────
tui_confirm() {
    if [[ ${__confirm_question+x} ]]; then return 1; fi
    local __confirm_question=$1 __confirm_redraw=1
    while :; do
        _tui_app_refresh_terminal || return 1
        if _tui_app_poll_progress 1 || (( __confirm_redraw || _TUI_RENDER_FORCE )); then
            _tui_app_render || return 1
            __confirm_redraw=0
        fi
        if _tui_input_read; then
            if [[ $_TUI_INPUT_ACTION != suspend ]]; then break; fi
            _tui_term_suspend
        fi
    done
    [[ $_TUI_INPUT_RAW == [yY] ]]
}

_tui_bar_fit_hint() {
    local hint=$1 compact=$2 width=$3
    _tui_text_width "$hint"
    if (( _TUI_TEXT_WIDTH > width )) && [[ -n $compact ]]; then
        hint=$compact
        _tui_text_width "$hint"
    fi
    while (( _TUI_TEXT_WIDTH > width )) && [[ $hint == *'  '* ]]; do
        hint=${hint%'  '*}
        _tui_text_width "$hint"
    done
    _tui_text_fit "$hint" "$width"
}

_tui_bar_render() {
    local hint=$TUI_HINT compact=$TUI_HINT_COMPACT status='' style=$_TUI_CFG_MUTED
    local quit='q 離開'
    if [[ -n $_TUI_PROGRESS_PID ]]; then quit='q 取消工作'; fi
    case $_TUI_APP_WIDGET in
        view) hint='↑↓ 捲動  ←→ 分頁  ? 說明  q 離開'; compact='' ;;
        file-list) hint+='  Tab 窗格'; compact="Tab 窗格  $compact" ;;
        file) hint='↑↓ 捲動  Tab 窗格  ←→ 分頁  ? 說明  q 離開'; compact='' ;;
        table) hint='↑↓ 移動  [ ] 捲欄  s 排序  / 篩選  Enter 選取  ? 說明  q 離開'; compact='' ;;
        multi) hint='↑↓ 移動  Space 勾選  a 全選  / 篩選  Enter 輸出  ? 說明  q 離開'; compact='' ;;
        progress)
            compact=''
            hint='Enter 開始  u 未知總量  f 示範失敗  ←→ 分頁  ? 說明  q 離開'
            if [[ -n $_TUI_PROGRESS_PID ]]; then hint='Esc/q 取消  ←→ 分頁  ? 說明'; fi
            ;;
    esac
    hint=${hint//'q 離開'/$quit}
    compact=${compact//'q 離開'/$quit}
    if [[ -n $_TUI_LIST_EDIT_ID ]]; then hint=$TUI_EDIT_HINT compact=''; fi
    if (( _TUI_BAR_HINT_WIDTH != _TUI_TERM_COLS )) ||
        [[ $_TUI_BAR_HINT_SOURCE != "$hint" || $_TUI_BAR_HINT_COMPACT != "$compact" ]]; then
        _tui_bar_fit_hint "$hint" "$compact" "$_TUI_TERM_COLS"
        _TUI_BAR_HINT_ROW=$_TUI_TEXT_RESULT _TUI_BAR_HINT_WIDTH=$_TUI_TERM_COLS
        _TUI_BAR_HINT_SOURCE=$hint _TUI_BAR_HINT_COMPACT=$compact
    fi
    if [[ -n $_TUI_PROBE_NOTICE ]]; then
        status+="$_TUI_PROBE_NOTICE  "
        _TUI_PROBE_NOTICE=''
    fi
    if (( _TUI_CFG_NO_COLOR )); then status+="$_TUI_CFG_STATUS_NO_COLOR  "; fi
    if [[ -n $_TUI_APP_MESSAGE ]]; then
        status+=$_TUI_APP_MESSAGE style=$_TUI_CFG_ERROR
    fi
    local bar=$_TUI_CFG_MUTED$_TUI_BAR_HINT_ROW
    if [[ ${__confirm_question+x} ]]; then
        _tui_text_clip "$__confirm_question" "$((_TUI_TERM_COLS - 6))"
        _tui_text_fit "$_TUI_TEXT_RESULT [y/N]" "$_TUI_TERM_COLS"
        bar=$_TUI_CFG_BOLD$_TUI_TEXT_RESULT
    fi
    _tui_render_put 0 "$((_TUI_TERM_ROWS - 2))" "$_TUI_TERM_COLS" "$bar$_TUI_CFG_RESET"
    _tui_text_fit "$status" "$_TUI_TERM_COLS"
    _tui_render_put 0 "$((_TUI_TERM_ROWS - 1))" "$_TUI_TERM_COLS" "$style$_TUI_TEXT_RESULT$_TUI_CFG_RESET"
}

# ── input ─────────────────────────────────────────────────────────────────
declare -gA TUI_INPUT_KEYS=(
    [$'\e[A']=up [$'\eOA']=up [k]=up
    [$'\e[B']=down [$'\eOB']=down [j]=down
    [$'\e[C']=right [$'\eOC']=right [l]=right
    [$'\e[D']=left [$'\eOD']=left [h]=left
    [$'\e[5~']=pgup [$'\e[6~']=pgdn
    [$'\e[H']=home [$'\eOH']=home [$'\e[1~']=home [$'\e[7~']=home [g]=home
    [$'\e[F']=end [$'\eOF']=end [$'\e[4~']=end [$'\e[8~']=end [G]=end
    [$'\t']=tab [$'\e[Z']=btab
    [$'\n']=enter [$'\r']=enter [$'\e']=esc
    [$'\x7f']=erase [$'\b']=erase [$'\x15']=erase-all
    ['/']=filter ['?']=help [q]=quit [$'\x03']=quit [$'\x1a']=suspend
    [' ']=check [a]=check-all [s]=table-sort ['[']=table-left [']']=table-right
    [1]=tab-1 [2]=tab-2 [3]=tab-3 [4]=tab-4 [5]=tab-5
    [6]=tab-6 [7]=tab-7 [8]=tab-8 [9]=tab-9
)
_TUI_INPUT_RAW=''
_TUI_INPUT_ACTION=''
_TUI_INPUT_BUFFER=''
_TUI_INPUT_CHAR=''

_tui_input_decode() {
    _TUI_INPUT_RAW=$1
    _TUI_INPUT_ACTION=char
    if [[ -n $_TUI_INPUT_RAW ]]; then
        _TUI_INPUT_ACTION=${TUI_INPUT_KEYS[$_TUI_INPUT_RAW]-char}
        if [[ $_TUI_INPUT_ACTION == char && $_TUI_INPUT_RAW == $'\e'* ]]; then
            _TUI_INPUT_ACTION=unknown
        fi
    fi
}

_tui_input_pending() {
    if [[ -n $_TUI_INPUT_BUFFER ]]; then return 0; fi
    local -a chunks=()
    local IFS=''
    # With min/time set to zero, mapfile returns when the TTY queue is empty.
    # NUL separates records so newlines survive as Enter keys.
    mapfile -d '' -u "$_TUI_TERM_FD" chunks || return
    _TUI_INPUT_BUFFER=${chunks[*]}
    [[ -n $_TUI_INPUT_BUFFER ]]
}

_tui_input_complete_utf8() {
    local LC_ALL=C timeout=$1 remaining part
    case $_TUI_INPUT_CHAR in
        [$'\xc2'-$'\xdf']) remaining=1 ;;
        [$'\xe0'-$'\xef']) remaining=2 ;;
        [$'\xf0'-$'\xf4']) remaining=3 ;;
        *) return 0 ;;
    esac
    # A UTF-8 character can cross the boundary of two terminal writes.
    while (( remaining > 0 )); do
        if ! _tui_input_pending &&
            ! IFS= read -r -s -n1 -d '' -t "$timeout" -u "$_TUI_TERM_FD" _TUI_INPUT_BUFFER; then
            break
        fi
        part=${_TUI_INPUT_BUFFER:0:1}
        if [[ $part != [$'\x80'-$'\xbf'] ]]; then break; fi
        _TUI_INPUT_CHAR+=$part
        _TUI_INPUT_BUFFER=${_TUI_INPUT_BUFFER:1}
        remaining=$((remaining - 1))
    done
}

_tui_input_read_char() {
    local timeout=$1
    if ! _tui_input_pending; then
        IFS= read -r -s -n1 -d '' -t "$timeout" -u "$_TUI_TERM_FD" _TUI_INPUT_CHAR
        return
    fi
    _TUI_INPUT_CHAR=${_TUI_INPUT_BUFFER:0:1}
    _TUI_INPUT_BUFFER=${_TUI_INPUT_BUFFER:1}
    if [[ $_TUI_INPUT_CHAR != [[:print:][:cntrl:]] ]]; then
        _tui_input_complete_utf8 "$timeout"
    fi
}

_tui_input_read_escape() {
    local key=$'\e' prefix part length=0
    if ! _tui_input_read_char "$_TUI_CFG_ESCAPE_TIMEOUT"; then
        _tui_input_decode "$key"
        return
    fi
    prefix=$_TUI_INPUT_CHAR
    key+=$prefix
    if [[ $prefix != '[' && $prefix != O ]]; then
        _tui_input_decode "$key"
        return
    fi
    while _tui_input_read_char "$_TUI_CFG_ESCAPE_TIMEOUT"; do
        part=$_TUI_INPUT_CHAR
        length=$((length + 1))
        if (( length <= _TUI_CFG_ESCAPE_LIMIT )); then key+=$part; fi
        # The Linux console's F1–F5 sequences use CSI [ followed by A–E.
        if (( length == 1 )) && [[ $prefix == '[' && $part == '[' ]]; then continue; fi
        if [[ $part == [@-~] ]]; then
            _tui_input_decode "$key"
            return
        fi
    done
    if [[ $prefix == '[' ]]; then
        # A CSI with no final byte becomes Escape once the input times out.
        _tui_input_decode $'\e'
    else
        _tui_input_decode "$key"
    fi
}

_tui_input_read() {
    _tui_input_read_char "$_TUI_CFG_IDLE_TIMEOUT" || return 1
    if [[ $_TUI_INPUT_CHAR == $'\e' ]]; then _tui_input_read_escape; else _tui_input_decode "$_TUI_INPUT_CHAR"; fi
}

# ── app ───────────────────────────────────────────────────────────────────
declare -gA _TUI_APP_INITIALIZED=() _TUI_APP_ERRORS=() _TUI_APP_ERROR_DETAILS=()
_TUI_APP_TAB=0
_TUI_APP_DONE=0
declare -ga _TUI_APP_VALUES=()
_TUI_APP_WIDGET=''
_TUI_APP_HELP=0
_TUI_APP_LOG=''
_TUI_APP_STDERR=''
_TUI_APP_NESTED_STDERR=''
_TUI_APP_REPORT_FD=''
_TUI_APP_MESSAGE=''
_TUI_APP_CALL_TAB=''
_TUI_APP_CALL_FN=''
_TUI_APP_CALL_STDERR=''

_tui_app_cleanup() {
    local __app_exit=$1
    _tui_term_leave
    _tui_progress_cleanup
    _tui_list_cleanup
    if [[ -n $_TUI_APP_CALL_FN ]] && { (( __app_exit != 0 )) || [[ -s $_TUI_APP_CALL_STDERR ]]; }; then
        _tui_app_log_call "$_TUI_APP_CALL_TAB" "$_TUI_APP_CALL_FN" "$__app_exit" "$_TUI_APP_CALL_STDERR"
    fi
    if [[ -n $_TUI_APP_STDERR ]]; then rm -f -- "$_TUI_APP_STDERR"; fi
    if [[ -n $_TUI_APP_NESTED_STDERR ]]; then rm -f -- "$_TUI_APP_NESTED_STDERR"; fi
    if [[ -n $_TUI_APP_LOG ]]; then
        if [[ -s $_TUI_APP_LOG ]]; then
            printf "$_TUI_CFG_LOG_PATH\n" "$_TUI_APP_LOG" >&2
        else
            rm -f -- "$_TUI_APP_LOG"
        fi
    fi
}

_tui_app_invoke_plugin() {
    # Bash restores shell options on function return, including failure.
    local -
    set +u
    "$@"
}

_tui_app_log_call() {
    local __app_time
    printf -v __app_time '%(%Y-%m-%dT%H:%M:%S%z)T' -1
    {
        printf "$_TUI_CFG_LOG_HEADING\n" "$__app_time" "$1" "$2" "$3"
        if [[ -s $4 ]]; then
            cat -- "$4"
            printf '\n'
        fi
    } >> "$_TUI_APP_LOG"
}

_tui_app_call() {
    local __app_id=$1 __app_phase=$2
    shift 2
    local __app_fn=tab_${__app_id}_$__app_phase __app_status=0 __app_last_line='' __app_summary
    local __app_stderr=$_TUI_APP_STDERR __app_outer_tab=$_TUI_APP_CALL_TAB
    local __app_outer_fn=$_TUI_APP_CALL_FN __app_outer_stderr=$_TUI_APP_CALL_STDERR
    # A confirmation can render while its key callback is still active.
    if [[ -n $__app_outer_fn ]]; then __app_stderr=$_TUI_APP_NESTED_STDERR; fi
    if ! declare -F "$__app_fn" >/dev/null; then
        printf '%s\n' "$_TUI_CFG_MISSING_FUNCTION" > "$__app_stderr"
        __app_status=127
    else
        _TUI_APP_CALL_TAB=$__app_id _TUI_APP_CALL_FN=$__app_fn _TUI_APP_CALL_STDERR=$__app_stderr
        _tui_app_invoke_plugin "$__app_fn" "$@" >/dev/null 2>"$__app_stderr" || __app_status=$?
        _TUI_APP_CALL_TAB=$__app_outer_tab _TUI_APP_CALL_FN=$__app_outer_fn _TUI_APP_CALL_STDERR=$__app_outer_stderr
    fi
    printf -v __app_summary "$_TUI_CFG_TAB_ERROR" "$__app_id" "$__app_fn" "$__app_status"
    if [[ -s $__app_stderr ]]; then
        __app_last_line=$(tail -n 1 -- "$__app_stderr")
        _TUI_APP_MESSAGE="$__app_summary  $__app_last_line"
    fi
    if (( __app_status == 0 )) || { (( __app_status == 1 )) && [[ $__app_phase == key ]]; }; then
        if [[ -s $__app_stderr ]]; then _tui_app_log_call "$__app_id" "$__app_fn" "$__app_status" "$__app_stderr"; fi
        return "$__app_status"
    fi
    _tui_app_log_call "$__app_id" "$__app_fn" "$__app_status" "$__app_stderr"
    _TUI_APP_ERRORS[$__app_id]=$__app_summary
    _TUI_APP_ERROR_DETAILS[$__app_id]=${__app_last_line:-$_TUI_CFG_NO_STDERR}
    _TUI_APP_MESSAGE="$__app_summary  ${_TUI_APP_ERROR_DETAILS[$__app_id]}"
    return 2
}

_tui_app_error_panel() {
    local __app_id=$1 __app_h=$2
    local -a __app_content=("$_TUI_CFG_ERROR_TITLE" '' "${_TUI_APP_ERRORS[$__app_id]}" "${_TUI_APP_ERROR_DETAILS[$__app_id]}")
    tui_panel 0 0 "$_TUI_TERM_COLS" "$__app_h" 0 0 1
    tui_view_render error 1 3 "$((_TUI_TERM_COLS - 2))" "$((__app_h - 4))" __app_content
}

_tui_app_help_panel() {
    local __app_area_h=$1 __app_w=54 __app_h __app_x __app_y __app_top=0
    local -a __app_keys=("${TUI_HELP_KEYS[@]}")
    if (( __app_w > _TUI_TERM_COLS )); then __app_w=$_TUI_TERM_COLS; fi
    if (( __app_w < 54 || ${#__app_keys[@]} > __app_area_h - 4 )); then
        __app_keys=("${TUI_HELP_COMPACT[@]}")
    fi
    local __app_nav='←→/hl/1-9 分頁  q 離開  Ctrl-Z 暫停'
    case $_TUI_APP_WIDGET in
        view|file)
            __app_keys=('↑↓/jk 捲動  PgUp/PgDn 捲頁' 'Home/g 開頭  End/G 結尾' "$__app_nav")
            if [[ $_TUI_APP_WIDGET == file ]]; then __app_keys+=('Tab/Shift-Tab 切換窗格'); fi
            ;;
        table)
            __app_keys=('↑↓/jk 移動  PgUp/PgDn 捲頁'
                '[ ] 選目前欄  s 切換排序'
                '/ 篩選  Esc 清除  Enter 選取' "$__app_nav")
            ;;
        multi)
            __app_keys=('↑↓/jk 移動  Space 勾選或取消'
                'a 全選或取消目前篩選結果'
                '/ 篩選  Esc 清除  Enter 確認輸出' "$__app_nav")
            ;;
        progress)
            __app_keys=('Enter 開始  u 未知總量'
                'f 示範工作失敗'
                'Esc 或 q 確認取消工作' "$__app_nav")
            ;;
    esac
    __app_h=$((${#__app_keys[@]} + 5))
    if (( __app_area_h >= __app_h + 4 )); then
        tui_panel 0 0 "$_TUI_TERM_COLS" "$__app_area_h" 0 0 1
        __app_top=3 __app_area_h=$((__app_area_h - 4))
    fi
    if (( __app_h > __app_area_h )); then __app_h=$__app_area_h; fi
    __app_x=$(((_TUI_TERM_COLS - __app_w) / 2)) __app_y=$((__app_top + (__app_area_h - __app_h) / 2))
    tui_panel "$__app_x" "$__app_y" "$__app_w" "$__app_h" 0 0 0
    _tui_text_fit "$TUI_HELP_TITLE" "$((__app_w - 4))"
    _tui_render_put "$((__app_x + 2))" "$((__app_y + 1))" "$((__app_w - 4))" "$_TUI_CFG_BOLD$_TUI_TEXT_RESULT$_TUI_CFG_RESET"
    tui_view_render overlay "$((__app_x + 1))" "$((__app_y + 2))" "$((__app_w - 2))" "$((__app_h - 4))" __app_keys
    _tui_text_fit "$TUI_HELP_CLOSE" "$((__app_w - 4))"
    _tui_render_put "$((__app_x + 2))" "$((__app_y + __app_h - 2))" "$((__app_w - 4))" "$_TUI_CFG_MUTED$_TUI_TEXT_RESULT$_TUI_CFG_RESET"
}

_tui_app_center_label() {
    local y=$1 label=$2
    _tui_text_clip "$label" "$_TUI_TERM_COLS"
    _tui_render_put "$(((_TUI_TERM_COLS - _TUI_TEXT_WIDTH) / 2))" "$y" "$_TUI_TEXT_WIDTH" "$_TUI_CFG_BOLD$_TUI_TEXT_RESULT$_TUI_CFG_RESET"
}

_tui_app_small_panel() {
    local need have y=$((_TUI_TERM_ROWS / 2))
    printf -v need "$TUI_SMALL_NEED" "$TUI_MIN_W" "$TUI_MIN_H"
    printf -v have "$TUI_SMALL_HAVE" "$_TUI_TERM_MEASURED_COLS" "$_TUI_TERM_MEASURED_ROWS"
    _tui_text_width "$need $have"
    if (( _TUI_TEXT_WIDTH <= _TUI_TERM_COLS || _TUI_TERM_ROWS < 2 )); then
        _tui_app_center_label "$y" "$need $have"
    else
        _tui_app_center_label "$((y - 1))" "$need"
        _tui_app_center_label "$y" "$have"
    fi
}

_tui_app_init_tab() {
    local __app_id=$1
    if [[ ! ${_TUI_APP_INITIALIZED[$__app_id]+x} ]]; then
        _TUI_APP_INITIALIZED[$__app_id]=1
        _tui_app_call "$__app_id" init || :
    fi
}

_tui_app_render() {
    local __app_h=$((_TUI_TERM_ROWS - 2)) __app_id=${TABS[_TUI_APP_TAB]}
    _tui_render_reset
    if ! _tui_term_fits; then
        _tui_app_small_panel
        _tui_render_flush
        return
    fi

    # Keys can change focus and open Help in the same input batch. Lay out the
    # selected widget first to obtain its help without sending an extra frame.
    if (( _TUI_APP_HELP != 1 )); then
        _TUI_APP_WIDGET=''
        _tui_app_init_tab "$__app_id"
        if [[ ! ${_TUI_APP_ERRORS[$__app_id]+x} ]] && ! _tui_app_call "$__app_id" render 0 0 "$_TUI_TERM_COLS" "$__app_h"; then
            _tui_render_reset
        fi
        if [[ ${_TUI_APP_ERRORS[$__app_id]+x} ]]; then _tui_app_error_panel "$__app_id" "$__app_h"; fi
    fi
    if (( _TUI_APP_HELP )); then
        _TUI_APP_HELP=1
        _tui_render_reset
        if (( __app_h < ${#TUI_HELP_COMPACT[@]} + 4 )); then
            _tui_app_help_panel "$_TUI_TERM_ROWS"
            _tui_render_flush
            return
        fi
        _tui_app_help_panel "$__app_h"
    fi
    _tui_bar_render
    _tui_render_flush
}

_tui_app_dispatch() {
    local __app_action=$1 __app_id=${TABS[_TUI_APP_TAB]} __app_status=0 __app_target
    if [[ $__app_action == suspend ]]; then
        kill -s TSTP "$BASHPID"
        return 1
    fi
    if [[ $__app_action == unknown ]]; then return 1; fi
    if (( _TUI_APP_HELP )); then
        _TUI_APP_HELP=0
        return 0
    fi
    if ! _tui_term_fits; then
        if [[ $__app_action == quit ]]; then return 130; fi
        return 1
    fi
    _tui_app_init_tab "$__app_id"
    if [[ ! ${_TUI_APP_ERRORS[$__app_id]+x} ]]; then
        _tui_app_call "$__app_id" key "$__app_action" "$_TUI_TERM_COLS" "$((_TUI_TERM_ROWS - 2))" || __app_status=$?
        if (( __app_status != 1 )); then return 0; fi
    fi
    case $__app_action in
        left)  _TUI_APP_TAB=$(((_TUI_APP_TAB + ${#TABS[@]} - 1) % ${#TABS[@]})) ;;
        right) _TUI_APP_TAB=$(((_TUI_APP_TAB + 1) % ${#TABS[@]})) ;;
        tab-[1-9])
            __app_target=$((${__app_action#tab-} - 1))
            if (( __app_target < ${#TABS[@]} )); then _TUI_APP_TAB=$__app_target; fi
            ;;
        help) _TUI_APP_HELP=2 ;;
        quit) _tui_progress_cancel || return 130 ;;
        esc)
            [[ $__app_id == "$_TUI_PROGRESS_ID" ]] || return 1
            _tui_progress_cancel
            ;;
        *) return 1 ;;
    esac
}

_tui_app_refresh_terminal() {
    local __app_new_frame=$_TUI_TERM_RESIZE
    local __app_rows=$_TUI_TERM_MEASURED_ROWS __app_cols=$_TUI_TERM_MEASURED_COLS
    if (( _TUI_TERM_RESUME )); then
        _TUI_TERM_RESUME=0
        if (( ! _TUI_TERM_ACTIVE )); then _tui_term_enter || return; fi
        __app_new_frame=1
    fi
    if (( __app_new_frame || ! __app_rows || ! __app_cols )); then
        _TUI_TERM_RESIZE=0
        _tui_term_size
        if (( __app_new_frame || __app_rows != _TUI_TERM_MEASURED_ROWS || __app_cols != _TUI_TERM_MEASURED_COLS )); then
            _TUI_RENDER_FORCE=1
        fi
    fi
}

_tui_app_input_batch() {
    local __app_status __app_redraw=0
    while :; do
        _tui_app_refresh_terminal || return
        __app_status=0
        _tui_app_dispatch "$_TUI_INPUT_ACTION" || __app_status=$?
        if (( __app_status == 130 )); then return 130; fi
        if (( _TUI_APP_DONE )); then return 0; fi
        if (( __app_status == 0 )); then __app_redraw=1; fi

        # Ctrl-Z restored the shell's mode. Re-enter before checking for keys.
        if (( _TUI_TERM_RESUME )); then _tui_app_refresh_terminal || return; fi
        if ! _tui_input_pending || ! _tui_input_read; then break; fi
    done
    _tui_app_refresh_terminal || return
    if _tui_app_poll_progress 0; then __app_redraw=1; fi
    if (( __app_redraw || _TUI_RENDER_FORCE )); then _tui_app_render; fi
}

_tui_app_poll_progress() {
    local __app_previous_pid=$_TUI_PROGRESS_PID
    _tui_progress_poll "$1" &&
        [[ ${TABS[_TUI_APP_TAB]} == "$_TUI_PROGRESS_ID" || $__app_previous_pid != "$_TUI_PROGRESS_PID" ]]
}

_tui_app_run() {
    local -a __app_dependencies=(cut tr stty mktemp rm cat tail)
    [[ ${TUI_PROBE-} == off ]] || __app_dependencies+=(date)
    _tui_deps_commands "${__app_dependencies[@]}" || return
    local __app_id
    if (( ${#TABS[@]} == 0 )); then
        printf '%s\n' 'tui-lib: 請在 TABS 設定至少一個分頁.' >&2
        return 2
    fi
    for __app_id in "${TABS[@]}"; do
        if [[ ! $__app_id =~ ^[a-zA-Z_][a-zA-Z_0-9]*$ ]]; then
            printf 'tui-lib: 無效的分頁 ID: %s\n' "$__app_id" >&2
            return 2
        fi
    done
    _tui_config_theme
    # EXIT can run while a plugin's stderr is still redirected to its log.
    exec {_TUI_APP_REPORT_FD}>&2 || return
    trap '_tui_app_cleanup "$?" 2>&"$_TUI_APP_REPORT_FD"' EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    trap '_TUI_TERM_RESIZE=1' WINCH
    trap _tui_term_suspend TSTP
    trap '_TUI_TERM_RESUME=1 _TUI_TERM_RESIZE=1' CONT
    _tui_term_open || return
    _tui_term_size
    if ! _TUI_APP_LOG=$(mktemp "${TMPDIR:-/tmp}/tui.XXXXXXXX") ||
        ! _TUI_APP_STDERR=$(mktemp "${TMPDIR:-/tmp}/tui-stderr.XXXXXXXX") ||
        ! _TUI_APP_NESTED_STDERR=$(mktemp "${TMPDIR:-/tmp}/tui-stderr.XXXXXXXX"); then
        printf '%s\n' "$_TUI_CFG_LOG_ERROR" >&2
        return 1
    fi
    _tui_term_enter || return
    if ! _tui_probe_widths; then
        _tui_term_leave
        printf '%s\n' "$_TUI_PROBE_ERROR" >&2
        return 1
    fi
    _tui_border_theme
    _tui_app_refresh_terminal || return
    _tui_app_render || return
    while (( ! _TUI_APP_DONE )); do
        if (( _TUI_TERM_RESUME )); then _tui_app_refresh_terminal || return; fi
        if _tui_input_read; then
            _tui_app_input_batch || return
        else
            _tui_app_refresh_terminal || return
            if _tui_app_poll_progress 1 || (( _TUI_RENDER_FORCE )); then
                _tui_app_render || return
            fi
        fi
    done
    _tui_term_leave
    printf '%s\n' "${_TUI_APP_VALUES[@]}"
}

# ── self-test / entry ─────────────────────────────────────────────────────
_TUI_TEST_PASS=0
_TUI_TEST_FAIL=0

_tui_test_expect() {
    if [[ $2 == "$3" ]]; then
        printf "$_TUI_CFG_SELF_RESULT\n" "$_TUI_CFG_SELF_PASS" "$1"
        _TUI_TEST_PASS=$((_TUI_TEST_PASS + 1))
    else
        printf "$_TUI_CFG_SELF_RESULT\n" "$_TUI_CFG_SELF_FAIL" "$1"
        printf '  實際 %q, 預期 %q\n' "$2" "$3"
        _TUI_TEST_FAIL=$((_TUI_TEST_FAIL + 1))
    fi
}

_tui_test_plugin_unset() {
    local __test_unset
    if [[ -z $__test_unset ]]; then return 42; fi
}

_tui_test_input_batch() (
    local -a data=(one two three) matches=()
    local frames=0
    TABS=(test)
    _TUI_TERM_MEASURED_ROWS=24 _TUI_TERM_MEASURED_COLS=80 _TUI_RENDER_FORCE=0
    _TUI_APP_STDERR=/dev/null
    tab_test_init() { tui_list_init test data matches; }
    tab_test_key() { tui_list_key test "$1"; }
    _tui_app_render() { frames=$((frames + 1)); }
    exec {_TUI_TERM_FD}< <(printf '%s' $'\e[B/q2中') || return
    _tui_input_read && _tui_app_input_batch || return
    printf '%s\n' "$frames:${_TUI_LIST_POS[test]}:$_TUI_LIST_DRAFT"
)

_tui_test_widgets() {
    local -a natural=(4 12 12) widths=()
    _tui_table_widths natural 24 widths
    _tui_test_expect 'table columns share available width' "${widths[*]}" '4 8 8'
    _tui_table_widths natural 40 widths
    _tui_test_expect 'table columns stop at content width' "${widths[*]}" '4 12 12'
    local -a cells=()
    _tui_table_visible_cells $'資料\t\t欄三\t尾欄' 1 3 cells
    _tui_test_expect 'table preserves empty fields when scrolled' "${cells[0]}:${cells[1]}" ':欄三'
    local -a headings=(項目 編號) entries=($'A\t2' $'B\t1' $'C\t1') filtered=()
    tui_table_init units headings entries filtered || return
    _tui_table_sort units 1 0 && tui_list_current units
    local -n sorted_units=${_TUI_LIST_DATA[units]}
    _tui_test_expect 'table stable ascending sort and retained cursor' "${sorted_units[0]}:$TUI_LIST_VALUE" $'B\t1:A\t2'
    _tui_table_sort units 1 1 && tui_list_current units
    _tui_test_expect 'table descending sort by column' "$TUI_LIST_VALUE" $'A\t2'
    _tui_list_apply units B
    _tui_table_sort units 0 0 && tui_list_current units
    _tui_test_expect 'table sort retains filter and caller data' "$TUI_LIST_VALUE:${entries[0]}" $'B\t1:A\t2'
    _tui_list_apply units 1
    _tui_table_sort units 0 1 && tui_list_current units
    _tui_test_expect 'table descending sort retains filtered cursor' "$TUI_LIST_VALUE:${_TUI_LIST_POS[units]}" $'B\t1:1'
    _tui_table_sort units 0 2 && tui_list_current units
    _tui_test_expect 'table restores input order and retains filter' "$TUI_LIST_VALUE:${_TUI_LIST_QUERY[units]}" $'B\t1:1'

    local -a options=(keep 'match 1' 'match 2') matches=()
    tui_list_init units_multi options matches '' multi
    _tui_list_check units_multi 0 1
    _tui_list_apply units_multi match
    _tui_list_check_all units_multi
    _tui_test_expect 'multi check all filtered rows' "${_TUI_LIST_SELECTED[units_multi]}" 3
    _tui_list_check_all units_multi
    _tui_test_expect 'multi uncheck filtered rows retains hidden selection' "${_TUI_LIST_SELECTED[units_multi]}:${_TUI_LIST_CHECKED[units_multi:0]-0}" '1:1'
    _tui_list_check units_multi 0 0
    _tui_test_expect 'multi uncheck updates count' "${_TUI_LIST_SELECTED[units_multi]}" 0

    _tui_progress_percent 3 6
    _tui_test_expect 'progress 50 percent' "$_TUI_PROGRESS_PERCENT" 50
    _tui_progress_percent 7 6
    _tui_test_expect 'progress clamps at 100 percent' "$_TUI_PROGRESS_PERCENT" 100
    _tui_progress_percent 3 0
    _tui_test_expect 'progress unknown total' "$_TUI_PROGRESS_PERCENT" 0

    _tui_bar_fit_hint '↑↓ 移動  Space 勾選  Enter 輸出' '' 22
    _tui_test_expect 'hint drops only whole trailing key pairs' "${_TUI_TEXT_RESULT%"${_TUI_TEXT_RESULT##*[! ]}"}" '↑↓ 移動  Space 勾選'

    _tui_test_expect 'preview production limits' "$_TUI_FILE_TAIL_BYTES:$_TUI_FILE_MAX_LINES:$_TUI_FILE_MAX_CHARS" '1048576:2000:1000'
    local _TUI_FILE_TAIL_BYTES=8 _TUI_FILE_MAX_LINES=2 _TUI_FILE_MAX_CHARS=3
    local file
    local -a preview=()
    file=$(mktemp "${TMPDIR:-/tmp}/tui-test-file.XXXXXXXX") || return
    printf 'prefix\nxyz\n1\n2\n中中中中\n' > "$file"
    tui_file_read "$file" preview
    _tui_test_expect 'preview keeps only bounded tail bytes and lines' "${preview[*]}" '顯示最後 1 行 / 28 B ?中中'
    _TUI_FILE_TAIL_BYTES=100
    printf 'first\nsecond\n1234\n\n' > "$file"
    tui_file_read "$file" preview
    _tui_test_expect 'preview limits lines and characters and retains blank line' "${#preview[@]}:${preview[1]}:${preview[2]}" '3:12…:'
    _TUI_FILE_MAX_CHARS=1000
    printf '%s\n' $'\e\xff中\xe4\xb8|\xc2\x85\xd8\x9c\xe2\x80\x8b\xe2\x80\x8f\xe2\x80\xae\xe2\x81\xa9\xef\xbb\xbf\xef\xbf\xbdZ' > "$file"
    tui_file_read "$file" preview
    _tui_test_expect 'preview replaces invalid UTF-8 and control characters' "${preview[1]}" '??中?|????????Z'
    printf '%8192s%s\0%s\n' '' 'a' 'b' > "$file"
    tui_file_read "$file" preview
    _tui_test_expect 'preview masks NUL beyond binary sample' "${preview[1]##* }" 'a?b'
    : > "$file"
    tui_file_read "$file" preview
    _tui_test_expect 'empty regular file reports zero bytes' "${preview[0]}" '顯示最後 0 行 / 0 B'
    _tui_text_width '⌚⌛⏩⏪⏫⏬⏰⏳◽◾☔☕'
    _tui_test_expect 'common emoji presentation widths' "$_TUI_TEXT_WIDTH" 24
    _tui_text_width '中𖿣'
    _tui_test_expect 'East Asian ideographic joining mark width' "$_TUI_TEXT_WIDTH" 4
    rm -f -- "$file"
}

_tui_app_self_test() {
    _tui_deps_commands cut head od stat tr mktemp rm sort tail || return
    # The filter tests use the same temporary corpus as the interactive widget.
    trap _tui_list_cleanup EXIT
    _tui_config_theme
    _tui_border_theme
    _tui_text_width 'plain'; _tui_test_expect 'ASCII width' "$_TUI_TEXT_WIDTH" 5
    _tui_text_width 'A中Ａ文'; _tui_test_expect 'CJK and fullwidth width' "$_TUI_TEXT_WIDTH" 7
    _tui_text_width '🈁A'; _tui_test_expect 'enclosed emoji width' "$_TUI_TEXT_WIDTH" 3
    _tui_text_fit '🈁A' 2; _tui_test_expect 'enclosed emoji clipping' "$_TUI_TEXT_RESULT" '… '
    _tui_text_width '✅A'; _tui_test_expect 'symbol emoji width' "$_TUI_TEXT_WIDTH" 3
    _tui_text_fit '✅A' 2; _tui_test_expect 'symbol emoji clipping' "$_TUI_TEXT_RESULT" '… '
    _tui_text_width '☀A'; _tui_test_expect 'text-style symbol width' "$_TUI_TEXT_WIDTH" 2
    _tui_text_clip 'abcdef' 4; _tui_test_expect 'ASCII clipping' "$_TUI_TEXT_RESULT" 'abc…'
    _tui_text_clip '甲乙丙' 4; _tui_test_expect 'CJK clipping' "$_TUI_TEXT_RESULT" '甲…'
    _tui_text_fit '甲乙丙' 4; _tui_test_expect 'CJK clipping and padding' "$_TUI_TEXT_RESULT" '甲… '
    _tui_text_fit 'A中' 6; _tui_test_expect 'mixed padding' "$_TUI_TEXT_RESULT" 'A中   '
    _tui_text_fit $'a\e\tb' 4; _tui_test_expect 'control bytes replaced' "$_TUI_TEXT_RESULT" 'a??b'
    _tui_text_fit $'a\xfféb' 4; _tui_test_expect 'invalid text byte replaced' "$_TUI_TEXT_RESULT" 'a?éb'
    _tui_list_window 30 0 100000 18
    _tui_test_expect 'scroll into view' "$_TUI_LIST_WINDOW_POS:$_TUI_LIST_WINDOW_TOP" '30:13'
    _tui_list_window 100001 99990 100000 18
    _tui_test_expect 'clamp at end' "$_TUI_LIST_WINDOW_POS:$_TUI_LIST_WINDOW_TOP" '99999:99982'
    _tui_list_window 8 4 0 18
    _tui_test_expect 'clamp empty list' "$_TUI_LIST_WINDOW_POS:$_TUI_LIST_WINDOW_TOP" '0:0'
    _tui_input_decode $'\e[A'; _tui_test_expect 'Up' "$_TUI_INPUT_ACTION" up
    _tui_input_decode $'\eOB'; _tui_test_expect 'SS3 Down' "$_TUI_INPUT_ACTION" down
    _tui_input_decode $'\e[5~'; _tui_test_expect 'Page Up' "$_TUI_INPUT_ACTION" pgup
    _tui_input_decode $'\e[7~'; _tui_test_expect 'alternate Home' "$_TUI_INPUT_ACTION" home
    _tui_input_decode $'\eOF'; _tui_test_expect 'SS3 End' "$_TUI_INPUT_ACTION" end
    _tui_input_decode $'\e[Z'; _tui_test_expect 'Shift-Tab' "$_TUI_INPUT_ACTION" btab
    _tui_input_decode $'\e'; _tui_test_expect 'Escape' "$_TUI_INPUT_ACTION" esc
    _tui_input_decode $'\eq'; _tui_test_expect 'Alt-q ignored' "$_TUI_INPUT_ACTION" unknown
    _tui_input_decode $'\e[[A'; _tui_test_expect 'Linux F1 ignored' "$_TUI_INPUT_ACTION" unknown
    _tui_input_decode $'\x1a'; _tui_test_expect 'Ctrl-Z queues suspension' "$_TUI_INPUT_ACTION" suspend
    _tui_input_decode $'\n'; _tui_test_expect 'Enter' "$_TUI_INPUT_ACTION" enter
    _tui_input_decode G; _tui_test_expect 'capital G' "$_TUI_INPUT_ACTION" end
    _tui_input_decode 3; _tui_test_expect 'direct tab' "$_TUI_INPUT_ACTION" tab-3
    _tui_test_expect 'queued keys applied in order with one render' "$(_tui_test_input_batch)" '1:1:q2中'
    local -a TEST_DATA=('Alpha' '其他' 'aLPHa[] 中文' 'alpha*' $'line\nbreak: 猫' $'bad:\xff') TEST_MATCHES=()
    tui_list_init test TEST_DATA TEST_MATCHES
    _tui_list_apply test 'aLpHa'
    _tui_test_expect 'case-insensitive filter' "${TEST_MATCHES[*]}" '1 3 4'
    _tui_list_apply test '[]'
    _tui_test_expect 'literal filter' "${TEST_MATCHES[*]}" 3
    _tui_list_apply test '中文'
    _tui_test_expect 'CJK filter' "${TEST_MATCHES[*]}" 3
    _tui_list_apply test 'BREAK:'
    tui_list_current test
    _tui_test_expect 'multiline item filter and index' "$TUI_LIST_VALUE" $'line\nbreak: 猫'
    _tui_list_apply test 'bad:'
    tui_list_current test
    _tui_test_expect 'invalid UTF-8 item filter' "$TUI_LIST_VALUE" $'bad:\xff'
    _tui_list_apply test 'missing'; _tui_list_count test
    _tui_test_expect 'empty result' "$_TUI_LIST_COUNT" 0
    _tui_list_apply test ''; _tui_list_count test
    _tui_test_expect 'clear filter' "$_TUI_LIST_COUNT" 6
    local -a sparse=([0]=first [2]=third [3]=fourth)
    local -a rows=(alpha beta) records=() offset=(example)
    local sparse_status=0 sparse_message expected_sparse plugin_status=0
    sparse_message=$(tui_list_init test sparse TEST_MATCHES 2>&1) || sparse_status=$?
    printf -v expected_sparse "$_TUI_CFG_LIST_INDEX_ERROR" test sparse
    _tui_test_expect 'sparse list rejected with diagnostic' "$sparse_status:$sparse_message" "2:$expected_sparse"
    tui_list_init shadow rows records
    _tui_list_apply shadow beta
    tui_list_render shadow 0 0 20 4 1
    _tui_test_expect 'list accepts former local names' "${_TUI_LIST_CACHE[0]%% *}:${records[0]}" 'beta:2'
    _tui_render_reset
    tui_view_render shadow 0 0 20 1 offset
    _tui_test_expect 'view accepts former local name' "${_TUI_RENDER_SPANS[1]%% *}" example
    _tui_app_invoke_plugin _tui_test_plugin_unset || plugin_status=$?
    _tui_test_expect 'plugin can read unset variable' "$plugin_status" 42
    _tui_test_expect 'core nounset restored' "${-//[^u]/}" u
    _tui_test_widgets || return
    _tui_text_width '…↑─中✅'; _tui_test_expect 'default widths' "$_TUI_TEXT_WIDTH" 7
    _tui_text_fit '…↑─中✅' 8; _tui_test_expect 'default widths padded' "$_TUI_TEXT_RESULT" '…↑─中✅ '
    _tui_text_set_widths 2 2 1
    _tui_border_theme
    _tui_text_width '…↑─中✅'; _tui_test_expect 'double ambiguous, single emoji' "$_TUI_TEXT_WIDTH" 9
    _tui_text_width '·•▐↓←→'; _tui_test_expect 'ambiguous punctuation, blocks and arrows' "$_TUI_TEXT_WIDTH" 12
    _tui_text_fit '↑中✅abcdef' 7; _tui_test_expect 'mixed clipping with ASCII ellipsis' "$_TUI_TEXT_RESULT" '↑中✅a~'
    _tui_text_fit '…↑─中✅' 10; _tui_test_expect 'double ambiguous padded' "$_TUI_TEXT_RESULT" '…↑─中✅ '
    _tui_text_set_widths 1 1 2
    _tui_border_theme
    _tui_text_width '…↑─中✅'; _tui_test_expect 'synthetic single wide' "$_TUI_TEXT_WIDTH" 6
    _tui_text_fit '中✅a' 3; _tui_test_expect 'synthetic single wide clipped' "$_TUI_TEXT_RESULT" '中… '
    printf "$_TUI_CFG_SELF_SUMMARY\n" "$_TUI_TEST_PASS" "$_TUI_TEST_FAIL"
    (( _TUI_TEST_FAIL == 0 ))
}

tui_main() {
    _tui_deps_bash || return
    local -
    set -u
    # Keep the printable ASCII fast path independent of locale collation.
    shopt -s globasciiranges
    if [[ -z ${1-} || $1 == --self-test ]]; then
        local LC_ALL
        _tui_deps_locale || return
        export LC_ALL=$_TUI_LOCALE
    fi
    case ${1-} in
        '') _tui_app_run ;;
        --help) printf "$_TUI_CFG_HELP_USAGE\n" "${0##*/}" ;;
        --self-test) (_tui_app_self_test) ;;
        *) printf "$_TUI_CFG_BAD_OPTION\n" "$1" >&2; return 2 ;;
    esac
}

_TUI_LIB_LOADED=1
# <<< tui-lib v1.1.0 <<<

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
    case ${1-} in
        ''|--help) printf "$_TUI_CFG_HELP_USAGE\n" "${0##*/}" ;;
        --self-test) tui_main "$@" ;;
        *) printf "$_TUI_CFG_BAD_OPTION\n" "$1" >&2; exit 2 ;;
    esac
fi
