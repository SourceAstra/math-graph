#!/bin/bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
PORT=8765
ACTION=deploy
SKIP_BUILD=false

for arg in "$@"; do
    case "$arg" in
        deploy|status|stop) ACTION="$arg" ;;
        --skip-build) SKIP_BUILD=true ;;
        -h|--help)
            printf '%s\n' '用法 ./deploy.sh [deploy|status|stop] [PORT] [--skip-build]'
            exit 0
            ;;
        *)
            if [[ "$arg" =~ ^[1-9][0-9]{0,4}$ ]] && (( arg <= 65535 )); then
                PORT="$arg"
            else
                printf '未知参数 %s\n' "$arg" >&2
                exit 1
            fi
            ;;
    esac
done

PYTHON_BIN="${MATH_GRAPH_PYTHON:-}"
if [[ -z "$PYTHON_BIN" ]]; then
    for cand in python3 python; do
        if command -v "$cand" >/dev/null 2>&1 \
            && "$cand" -c 'import uvicorn, starlette, httpx' >/dev/null 2>&1; then
            PYTHON_BIN="$(command -v "$cand")"
            break
        fi
    done
fi
if [[ -z "$PYTHON_BIN" ]]; then
    for cand in python3 python; do
        if command -v "$cand" >/dev/null 2>&1; then
            PYTHON_BIN="$(command -v "$cand")"
            break
        fi
    done
fi
if [[ -z "$PYTHON_BIN" ]]; then
    printf '%s\n' '错误: 未找到可用的 python3 / python。' >&2
    exit 1
fi

APP_DIR="$PROJECT_ROOT/app"
APP_INDEX="$APP_DIR/index.html"
DESKTOP_DIR="$PROJECT_ROOT/desktop"
LOG_DIR="$PROJECT_ROOT/logs"
APP_LOG="$LOG_DIR/math-graph.log"
URL="http://127.0.0.1:${PORT}"

find_workspace_pids() {
    local pid
    for pid in $(pgrep -f "uvicorn server:app --host 127\.0\.0\.1 --port ${PORT}( |$)" || true); do
        if [[ "$(readlink "/proc/${pid}/cwd" 2>/dev/null)" == "$DESKTOP_DIR" ]]; then
            printf '%s\n' "$pid"
        fi
    done
}

stop_workspace() {
    local pid attempt
    local -a pids=()
    mapfile -t pids < <(find_workspace_pids)
    if (( ${#pids[@]} == 0 )); then
        return
    fi
    for pid in "${pids[@]}"; do
        kill "$pid" 2>/dev/null || true
    done
    for (( attempt=0; attempt<15; attempt++ )); do
        if [[ -z "$(find_workspace_pids)" ]]; then
            return
        fi
        sleep 1
    done
    printf '%s\n' '工作区尚未停止，请检查服务日志。' >&2
    return 1
}

health() {
    curl --noproxy '*' --max-time 2 -fsS "$URL/api/health"
}

if [[ "$ACTION" == status ]]; then
    health && printf '\n'
    exit $?
fi

mkdir -p "$LOG_DIR"
exec 8>"$LOG_DIR/deploy.lock"
if ! flock -n 8; then
    printf '%s\n' '已有部署或停止操作正在执行。' >&2
    exit 1
fi

if [[ "$ACTION" == stop ]]; then
    stop_workspace
    exit 0
fi

BUILD_STAGE=""
BUILD_SWAPPED=false
cleanup_frontend_build() {
    if [[ -z "$BUILD_STAGE" ]]; then
        return
    fi
    if [[ "$BUILD_SWAPPED" == false && -f "$BUILD_STAGE/previous.html" && ! -f "$APP_INDEX" ]]; then
        mv -f -- "$BUILD_STAGE/previous.html" "$APP_INDEX" 2>/dev/null || true
    fi
    rm -rf -- "$BUILD_STAGE"
}
trap cleanup_frontend_build EXIT

if [[ "$SKIP_BUILD" == false ]]; then
    BUILD_STAGE=$(mktemp -d "$APP_DIR/.deploy-build.XXXXXX")
    if [[ -f "$APP_INDEX" ]]; then
        cp -p -- "$APP_INDEX" "$BUILD_STAGE/previous.html"
    fi
    if ! "$PYTHON_BIN" "$APP_DIR/build.py"; then
        if [[ -f "$BUILD_STAGE/previous.html" ]]; then
            mv -f -- "$BUILD_STAGE/previous.html" "$APP_INDEX"
        fi
        exit 1
    fi
    BUILD_SWAPPED=true
fi
if [[ ! -s "$APP_INDEX" ]]; then
    printf '找不到前端产物 %s\n' "$APP_INDEX" >&2
    exit 1
fi

stop_workspace

(
    cd "$DESKTOP_DIR"
    exec 8>&-
    exec nohup "$PYTHON_BIN" -m uvicorn server:app --host 127.0.0.1 --port "$PORT" --no-proxy-headers --no-access-log
) >>"$APP_LOG" 2>&1 &
server_pid=$!

for (( attempt=0; attempt<15; attempt++ )); do
    if ! kill -0 "$server_pid" 2>/dev/null; then
        break
    fi
    if result=$(health 2>/dev/null) && [[ "$result" == *'"ok":true'* && "$result" == *'"mode":"desktop"'* ]] && kill -0 "$server_pid" 2>/dev/null; then
        printf 'math-graph %s/\n日志 %s\n' "$URL" "$APP_LOG"
        exit 0
    fi
    sleep 1
done
printf 'math-graph 未就绪，日志 %s\n' "$APP_LOG" >&2
tail -n 20 "$APP_LOG" >&2
exit 1
