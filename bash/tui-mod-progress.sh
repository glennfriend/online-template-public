#!/usr/bin/env bash
if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
    _tui_module_dir=.
    if [[ $0 == */* ]]; then _tui_module_dir=${0%/*}; fi
    if [[ ! -r $_tui_module_dir/tui-lib.sh ]]; then
        printf 'tui-mod-progress: 缺少核心 %s/tui-lib.sh, 需要 tui-lib 2.0.\n' "$_tui_module_dir" >&2
        exit 1
    fi
    source "$_tui_module_dir/tui-lib.sh" || exit 1
    unset _tui_module_dir
fi

# >>> tui-mod-progress v1.0.0 (requires tui-lib 2.0) >>>
if [[ ${_TUI_LIB_LOADED-} != 1 ]]; then
    printf '%s\n' 'tui-mod-progress: 核心未載入. 請先載入 tui-lib 2.0.' >&2
    return 1 2>/dev/null || exit 1
fi
if ! declare -F _tui_version_matches >/dev/null || ! _tui_version_matches 2.0; then
    printf 'tui-mod-progress: 核心版本 %s 不符, 需要 tui-lib 2.0 (主版必須相同).\n' "${TUI_LIB_VERSION:-未知}" >&2
    return 1 2>/dev/null || exit 1
fi
if [[ ${_TUI_MOD_PROGRESS_LOADED-} == 1 ]]; then return 0; fi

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
    _tui_module_watch "$__progress_id" _tui_progress_poll _tui_progress_cancel \
        _tui_progress_cleanup 'q 取消工作' || return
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
        _tui_module_unwatch "$__progress_id"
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
    if _tui_progress_update "$1"; then printf -v "$2" '%s' 1; fi
    if [[ -z $_TUI_PROGRESS_PID ]]; then _tui_module_unwatch "$_TUI_PROGRESS_ID"; fi
    return 0
}

_tui_progress_update() {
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
    local __progress_hint=${5:-'←→ 分頁  ? 說明  q 離開'}
    if [[ -n $_TUI_PROGRESS_PID ]]; then __progress_hint='Esc/q 取消  ←→ 分頁  ? 說明'; fi
    if (( $# >= 5 )); then shift 5; else shift 4; fi
    _tui_module_presentation "$__progress_hint" '' "$@" 'Esc 或 q 確認取消工作' "$_TUI_CFG_HELP_NAV"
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
            _tui_progress_update 0 || :
            if [[ -n $_TUI_PROGRESS_PID ]]; then sleep 0.02; fi
        done
    fi
}

_tui_test_mod_progress() {
    _tui_progress_percent 3 6
    _tui_test_expect 'progress 50 percent' "$_TUI_PROGRESS_PERCENT" 50
    _tui_progress_percent 7 6
    _tui_test_expect 'progress clamps at 100 percent' "$_TUI_PROGRESS_PERCENT" 100
    _tui_progress_percent 3 0
    _tui_test_expect 'progress unknown total' "$_TUI_PROGRESS_PERCENT" 0
}

_TUI_MODULE_TESTS+=(_tui_test_mod_progress)
_TUI_MOD_PROGRESS_LOADED=1
# <<< tui-mod-progress v1.0.0 (requires tui-lib 2.0) <<<

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
    case ${1-} in
        --self-test) _tui_self_test _tui_test_mod_progress ;;
        *) tui_main "${1:---help}" ;;
    esac
fi
