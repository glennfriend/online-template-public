#!/usr/bin/env bash
if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
    _tui_module_dir=.
    if [[ $0 == */* ]]; then _tui_module_dir=${0%/*}; fi
    if [[ ! -r $_tui_module_dir/tui-lib.sh ]]; then
        printf 'tui-mod-table: 缺少核心 %s/tui-lib.sh, 需要 tui-lib 2.0.\n' "$_tui_module_dir" >&2
        exit 1
    fi
    source "$_tui_module_dir/tui-lib.sh" || exit 1
    unset _tui_module_dir
fi

# >>> tui-mod-table v1.0.0 (requires tui-lib 2.0) >>>
if [[ ${_TUI_LIB_LOADED-} != 1 ]]; then
    printf '%s\n' 'tui-mod-table: 核心未載入. 請先載入 tui-lib 2.0.' >&2
    return 1 2>/dev/null || exit 1
fi
if ! declare -F _tui_version_matches >/dev/null || ! _tui_version_matches 2.0; then
    printf 'tui-mod-table: 核心版本 %s 不符, 需要 tui-lib 2.0 (主版必須相同).\n' "${TUI_LIB_VERSION:-未知}" >&2
    return 1 2>/dev/null || exit 1
fi
if [[ ${_TUI_MOD_TABLE_LOADED-} == 1 ]]; then return 0; fi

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
    if (( $6 )); then
        _tui_module_presentation '↑↓ 移動  [ ] 捲欄  s 排序  / 篩選  Enter 選取  ? 說明  q 離開' '' \
            '↑↓/jk 移動  PgUp/PgDn 捲頁' '[ ] 選目前欄  s 切換排序' \
            '/ 篩選  Esc 清除  Enter 選取' "$_TUI_CFG_HELP_NAV"
    fi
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
    if [[ $__table_action == char ]]; then
        case $_TUI_INPUT_RAW in
            '[') __table_action=table-left ;;
            ']') __table_action=table-right ;;
            s) __table_action=table-sort ;;
        esac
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

_tui_test_mod_table() {
    _tui_deps_commands cut mktemp rm sort tr || return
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
}

_TUI_MODULE_TESTS+=(_tui_test_mod_table)
_TUI_MOD_TABLE_LOADED=1
# <<< tui-mod-table v1.0.0 (requires tui-lib 2.0) <<<

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
    case ${1-} in
        --self-test) _tui_self_test _tui_test_mod_table ;;
        *) tui_main "${1:---help}" ;;
    esac
fi
