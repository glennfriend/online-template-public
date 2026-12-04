#!/usr/bin/env bash
if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
    _tui_module_dir=.
    if [[ $0 == */* ]]; then _tui_module_dir=${0%/*}; fi
    if [[ ! -r $_tui_module_dir/tui-lib.sh ]]; then
        printf 'tui-mod-file: 缺少核心 %s/tui-lib.sh, 需要 tui-lib 2.0.\n' "$_tui_module_dir" >&2
        exit 1
    fi
    source "$_tui_module_dir/tui-lib.sh" || exit 1
    unset _tui_module_dir
fi

# >>> tui-mod-file v1.0.0 (requires tui-lib 2.0) >>>
if [[ ${_TUI_LIB_LOADED-} != 1 ]]; then
    printf '%s\n' 'tui-mod-file: 核心未載入. 請先載入 tui-lib 2.0.' >&2
    return 1 2>/dev/null || exit 1
fi
if ! declare -F _tui_version_matches >/dev/null || ! _tui_version_matches 2.0; then
    printf 'tui-mod-file: 核心版本 %s 不符, 需要 tui-lib 2.0 (主版必須相同).\n' "${TUI_LIB_VERSION:-未知}" >&2
    return 1 2>/dev/null || exit 1
fi
if [[ ${_TUI_MOD_FILE_LOADED-} == 1 ]]; then return 0; fi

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
    for __file_tool in stat od tail head cut tr; do
        if ! command -v "$__file_tool" >/dev/null; then
            __file_preview_lines=("無法預覽 / 缺少 $__file_tool")
            return
        fi
    done
    if ! _tui_file_check "$__file_path"; then
        __file_preview_lines=("$_TUI_FILE_REASON")
        return
    fi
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
        _tui_module_presentation '↑↓ 捲動  Tab 窗格  ←→ 分頁  ? 說明  q 離開' '' \
            '↑↓/jk 捲動  PgUp/PgDn 捲頁' 'Home/g 開頭  End/G 結尾' \
            "$_TUI_CFG_HELP_NAV" 'Tab/Shift-Tab 切換窗格'
    elif [[ $_TUI_APP_WIDGET == list ]]; then
        _tui_module_presentation "$TUI_HINT  Tab 窗格" "Tab 窗格  $TUI_HINT_COMPACT"
    fi
    if (( ! ${#__file_lines[@]} )); then return 0; fi
    _tui_text_fit "${__file_lines[0]-}" "$__file_w"
    _tui_render_put "$(($2 + 1))" "$3" "$__file_w" "$_TUI_CFG_BOLD$_TUI_TEXT_RESULT$_TUI_CFG_RESET"
    _tui_view_render 1 "$1" "$2" "$(($3 + 1))" "$4" "$(($5 - 1))" "$6" 0 "$_TUI_FILE_MAX_CHARS"
}

_tui_test_mod_file() {
    _tui_deps_commands cut head mktemp od rm stat tail tr || return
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
    rm -f -- "$file"
}

_TUI_MODULE_TESTS+=(_tui_test_mod_file)
_TUI_MOD_FILE_LOADED=1
# <<< tui-mod-file v1.0.0 (requires tui-lib 2.0) <<<

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
    case ${1-} in
        --self-test) _tui_self_test _tui_test_mod_file ;;
        *) tui_main "${1:---help}" ;;
    esac
fi
