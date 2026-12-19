#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
APP_DIR="$PROJECT_ROOT/app"
APP_INDEX="$APP_DIR/index.html"
DESKTOP_DIR="$PROJECT_ROOT/desktop"
DIST_DIR="$PROJECT_ROOT/dist"

TARGET="all"
SKIP_FRONTEND=false
OFFLINE=false
NATIVE=false

usage() {
    cat <<'EOF'
用法: ./build.sh [all|linux|win32] [--skip-frontend] [--offline] [--native]

参数说明:
  all              生成 linux / win32 两个平台的安装程序（默认）
  apk              构建 Android 安装包：client 客户端版 + standalone 内嵌 Python 版
                   （需 ANDROID_HOME 或 ~/Android/Sdk；standalone 首次构建需联网拉取 Chaquopy）
  linux            仅生成 Linux 安装包 (.deb；Ubuntu/Deepin/UOS 等 deb 系发行版，
                   内嵌 Python 运行时免装免网；数据目录 ~/.math-atlas 卸载保留)
  win32            仅生成 Windows 安装程序 (Setup.exe，NSIS/LZMA；内嵌 Python 运行时免装免网，
                   需本机 makensis，无则自动跳过安装器；随附发行资产形态的 Setup.zip + sha256)
  --skip-frontend  跳过前端构建，直接复用现有的 app/index.html
  --offline        仅 win32：不构建内嵌运行时（回退目标机 Python 3.12+ 模式）
  --native         若当前环境已安装 PyInstaller，额外构建当前宿主 OS 原生免 Python 应用
                   （PyInstaller 不支持交叉编译：Windows .exe 必须在 Windows 上
                    用 Git Bash 运行 ./build.sh --native 构建）
  -h, --help       显示本帮助信息
EOF
}

for arg in "$@"; do
    case "$arg" in
        all|linux|win32|apk) TARGET="$arg" ;;
        --skip-frontend) SKIP_FRONTEND=true ;;
        --offline) OFFLINE=true ;;
        --native) NATIVE=true ;;
        -h|--help)
            usage
            exit 0
            ;;
        *)
            printf '未知参数: %s\n' "$arg" >&2
            usage >&2
            exit 1
            ;;
    esac
done

PYTHON_BIN="${MATH_GRAPH_PYTHON:-}"
if [[ -z "$PYTHON_BIN" ]]; then
    for cand in python3 python; do
        if command -v "$cand" >/dev/null 2>&1 \
            && "$cand" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 12) else 1)' >/dev/null 2>&1; then
            PYTHON_BIN="$(command -v "$cand")"
            break
        fi
    done
fi
if [[ -z "$PYTHON_BIN" ]]; then
    for cand in python3 python; do
        if command -v "$cand" >/dev/null 2>&1 \
            && "$cand" -c 'import sys' >/dev/null 2>&1; then
            PYTHON_BIN="$(command -v "$cand")"
            break
        fi
    done
fi
if [[ -z "$PYTHON_BIN" ]]; then
    printf '错误: 未找到可用的 python3 / python（建议使用 Python 3.12+）。\n' >&2
    exit 1
fi

CORE_DEPS=("starlette" "uvicorn" "python-multipart" "httpx" "pillow" "PyMuPDF<2" "python-docx")

# pip 生成的 entry-point 脚本（site-packages/bin/*）第一行是构建机 bootstrap venv
# 的解释器绝对路径，会泄漏构建机路径进发行产物；统一改写为可移植 env 调用。
neutralize_pip_scripts() {
    local sp_root="$1"
    [[ -d "$sp_root" ]] || return 0
    "$PYTHON_BIN" - "$sp_root" <<'PY'
import pathlib, sys
root = pathlib.Path(sys.argv[1])
fixed = 0
for p in root.rglob("*"):
    if not (p.is_file() and p.parent.name == "bin"):
        continue
    try:
        if not p.open("rb").read(2).startswith(b"#!"):
            continue
        lines = p.read_text(encoding="utf-8", errors="surrogateescape").splitlines(keepends=True)
    except OSError:
        continue
    if lines and lines[0].startswith("#!"):
        p.write_text("#!/usr/bin/env python\n" + "".join(lines[1:]),
                     encoding="utf-8", errors="surrogateescape")
        fixed += 1
if fixed:
    print(f"  -> 已中性化 {fixed} 个 pip entry-point 脚本的 shebang（去构建机路径）")
PY
}

# 独立引导 venv：隔离宿主已安装包，避免 pip 装后冲突误报；缓存在 dist/.cache 复用。
ensure_build_pip() {
    local venv_dir="$DIST_DIR/.cache/pip-bootstrap-venv"
    if [[ ! -x "$venv_dir/bin/python" && ! -x "$venv_dir/Scripts/python.exe" ]]; then
        mkdir -p "$venv_dir"
        if ! "$PYTHON_BIN" -m venv "$venv_dir"; then
            printf '  [提示] 引导 venv 创建失败，回退宿主 Python（日志可能刷依赖冲突误报）。\n' >&2
            PIP_BIN="$PYTHON_BIN"
            return
        fi
        "$venv_dir/bin/python" -m pip install --quiet --upgrade pip >/dev/null 2>&1 \
            || "$venv_dir/Scripts/python.exe" -m pip install --quiet --upgrade pip >/dev/null 2>&1 || true
    fi
    if [[ -x "$venv_dir/bin/python" ]]; then
        PIP_BIN="$venv_dir/bin/python"
    elif [[ -x "$venv_dir/Scripts/python.exe" ]]; then
        PIP_BIN="$venv_dir/Scripts/python.exe"
    else
        PIP_BIN="$PYTHON_BIN"
    fi
}

VERSION="$("$PYTHON_BIN" - "$DESKTOP_DIR/server.py" <<'PY'
import pathlib, re, sys
text = pathlib.Path(sys.argv[1]).read_text("utf-8")
m = re.search(r"""["']version["']\s*:\s*["']([^"']+)["']""", text)
print(m.group(1) if m else "0.2.0")
PY
)"

build_frontend() {
    if [[ "$SKIP_FRONTEND" == true ]]; then
        if [[ ! -s "$APP_INDEX" ]]; then
            printf '错误: 指定了 --skip-frontend，但找不到 %s\n' "$APP_INDEX" >&2
            exit 1
        fi
        printf '==> 跳过前端构建，复用 %s\n' "$APP_INDEX"
        return
    fi
    printf '==> 构建单文件前端 (app/build.py)...\n'
    "$PYTHON_BIN" "$APP_DIR/build.py"
    if [[ ! -s "$APP_INDEX" ]]; then
        printf '错误: 前端构建未生成 %s\n' "$APP_INDEX" >&2
        exit 1
    fi
}

detect_host_os() {
    local raw
    raw="$(uname -s | tr '[:upper:]' '[:lower:]')"
    case "$raw" in
        mingw*|msys*|cygwin*) printf 'win32\n' ;;
        darwin*) printf 'macos\n' ;;
        linux*) printf 'linux\n' ;;
        *) printf '%s\n' "$raw" ;;
    esac
}

to_native_path() {
    local p="$1"
    if command -v cygpath >/dev/null 2>&1; then
        cygpath -w "$p"
    else
        printf '%s\n' "$p"
    fi
}

copy_app_payload() {
    local dest="$1"
    local platform_key="${2:-}"
    mkdir -p "$dest/app" "$dest/desktop"
    cp "$APP_INDEX" "$dest/app/index.html"
    [[ -f "$APP_DIR/chapters_base.json" ]] && cp "$APP_DIR/chapters_base.json" "$dest/app/chapters_base.json"
    [[ -f "$APP_DIR/kg_base.json" ]] && cp "$APP_DIR/kg_base.json" "$dest/app/kg_base.json"
    "$PYTHON_BIN" - "$DESKTOP_DIR" "$dest/desktop" <<'PY'
import shutil, sys
from pathlib import Path

src = Path(sys.argv[1])
dst = Path(sys.argv[2])
ignore = shutil.ignore_patterns(
    "__pycache__", "*.pyc", "*.pyo", ".pytest_cache", "*.egg-info", "tests", ".venv"
)
shutil.copytree(src, dst, ignore=ignore, dirs_exist_ok=True)
PY
    printf '%s\n' "${CORE_DEPS[@]}" >"$dest/requirements.txt"
    if [[ "$platform_key" == "win32" ]]; then
        printf '%s\n' "tzdata" >>"$dest/requirements.txt"
    fi
    [[ -f "$PROJECT_ROOT/LICENSE" ]] && cp "$PROJECT_ROOT/LICENSE" "$dest/LICENSE"
    [[ -f "$PROJECT_ROOT/README.md" ]] && cp "$PROJECT_ROOT/README.md" "$dest/README.md"
}

download_wheels() {
    local platform_key="$1"
    local wheel_dir="$2"
    if [[ "$OFFLINE" == true ]]; then
        return
    fi
    if ! "$PYTHON_BIN" -m pip --version >/dev/null 2>&1; then
        printf '  [提示] 当前 Python 无 pip 模块，跳过预下载 %s wheels（安装脚本将在线安装）。\n' "$platform_key"
        return
    fi
    mkdir -p "$wheel_dir"
    local -a pkgs=("${CORE_DEPS[@]}")
    local -a plat_args=()
    case "$platform_key" in
        win32)
            pkgs+=("tzdata")
            plat_args=(--platform win_amd64 --python-version 3.12 --only-binary=:all:)
            ;;
    esac
    printf '  -> 尝试预下载 %s wheels（失败将自动降级为目标机在线安装）...\n' "$platform_key"
    if ! "$PYTHON_BIN" -m pip download --quiet --dest "$wheel_dir" --find-links "$wheel_dir" "${plat_args[@]}" "${pkgs[@]}" 2>/dev/null; then
        rm -rf "$wheel_dir"
        printf '  [提示] %s 预下载未完全成功，已转为安装时联网获取依赖。\n' "$platform_key"
    fi
}

# Windows cmd 按系统 OEM 代码页（简体中文系统为 GBK/cp936）解码批处理文件，
# UTF-8 中文必然乱码：bat/说明文件统一转 CRLF 后按 GBK 落盘。
to_windows_text() {
    local file="$1"
    "$PYTHON_BIN" - "$file" <<'PY'
import pathlib, sys
p = pathlib.Path(sys.argv[1])
text = p.read_text("utf-8").replace("\r\n", "\n").replace("\n", "\r\n")
p.write_bytes(text.encode("gbk"))
PY
}

PY_EMBED_VERSION="3.12.10"

build_win_installer() {
    local stage_root="$1" pkg_name="$2"
    local makensis_bin=""
    if command -v makensis >/dev/null 2>&1; then
        makensis_bin="$(command -v makensis)"
    elif [[ -x "/c/Program Files (x86)/NSIS/makensis.exe" ]]; then
        makensis_bin="/c/Program Files (x86)/NSIS/makensis.exe"
    elif [[ -x "/c/Program Files/NSIS/makensis.exe" ]]; then
        makensis_bin="/c/Program Files/NSIS/makensis.exe"
    else
        printf '  [提示] 未安装 makensis（apt install nsis 或 Windows NSIS），跳过 Setup.exe，仅产出 zip 便携版。\n'
        return 0
    fi
    local out_exe="$DIST_DIR/MathGraph-Setup-${VERSION}-x64.exe"
    local nsi="$stage_root/math-graph-setup.nsi"
    local icon="$PROJECT_ROOT/docs/assets/math-graph.ico"
    local has_icon=false
    [[ -f "$icon" ]] && has_icon=true
    local nsi_icon="" nsi_out_exe nsi_pkg_dir nsi_stage_dir nsi_path nsi_stop_script
    local icon_defines="" shortcut_icon="" delete_icon="" uninstall_display_icon=""
    if [[ "$has_icon" == true ]]; then
        nsi_icon="$(to_native_path "$icon")"
        icon_defines=$'!define MUI_ICON "'"$nsi_icon"$'"\n!define MUI_UNICON "'"$nsi_icon"$'"'
        shortcut_icon='"$INSTDIR\math-graph.ico"'
        delete_icon='Delete "$INSTDIR\math-graph.ico"'
        uninstall_display_icon='WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MathGraph" "DisplayIcon" "$\"$INSTDIR\math-graph.ico$\""'
    else
        shortcut_icon='""'
        uninstall_display_icon='WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MathGraph" "DisplayIcon" "$\"$AppLauncher$\""'
    fi
    nsi_out_exe="$(to_native_path "$out_exe")"
    nsi_pkg_dir="$(to_native_path "$stage_root/$pkg_name")"
    nsi_stage_dir="$(to_native_path "$stage_root")"
    nsi_path="$(to_native_path "$nsi")"
    nsi_stop_script="$(to_native_path "$stage_root/$pkg_name/Stop-MathGraph.ps1")"
    cat >"$nsi" <<NSI
Unicode true
!include "MUI2.nsh"

${icon_defines}
Name "math-graph"
OutFile "$nsi_out_exe"
InstallDir "\$LOCALAPPDATA\\MathGraph"
InstallDirRegKey HKCU "Software\\MathGraph" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ManifestDPIAware true
SpaceTexts none
ShowInstDetails nevershow
ShowUninstDetails nevershow
AllowSkipFiles off

Var AppLauncher
Var AppLaunchArgs
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchMathGraph
!define MUI_FINISHPAGE_RUN_TEXT "安装完成后立即启动 math-graph"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

!macro AppStatus text
  SetDetailsPrint textonly
  DetailPrint "\${text}"
  SetDetailsPrint none
!macroend

!macro StopMathGraph
  IfFileExists "\$INSTDIR\\runtime\\*.*" stop_app
  IfFileExists "\$INSTDIR\\.venv\\*.*" stop_app app_stopped
stop_app:
  InitPluginsDir
  File /oname=\$PLUGINSDIR\\Stop-MathGraph.ps1 "$nsi_stop_script"
  nsExec::Exec /TIMEOUT=30000 '"\$SYSDIR\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "\$PLUGINSDIR\\Stop-MathGraph.ps1" -InstallDir "\$INSTDIR"'
  Pop \$0
  StrCmp \$0 "0" app_stopped
  MessageBox MB_OK|MB_ICONSTOP "无法停止此安装目录中的 math-graph 后台服务。请关闭后重新运行本程序。" /SD IDOK
  SetErrorLevel 1
  Abort
app_stopped:
!macroend

!macro RemoveAppDirectory name on_error
  IfFileExists "\$INSTDIR\\\${name}\\*.*" 0 +3
  RMDir /r "\$INSTDIR\\\${name}"
  IfErrors \${on_error}
!macroend

Function .onInit
  ReadRegStr \$R0 HKCU "Software\\MathGraph" "InstallDir"
  StrCmp \$R0 "" +2 0
    StrCpy \$INSTDIR \$R0
FunctionEnd

Function LaunchMathGraph
  ExecShell "open" "\$SMPROGRAMS\\math-graph\\math-graph.lnk"
FunctionEnd

Section "math-graph"
  !insertmacro AppStatus "正在准备安装…"
  !insertmacro StopMathGraph
  IfFileExists "\$INSTDIR\\desktop" 0 install_payload
  IfFileExists "\$INSTDIR\\desktop\\server.py" replace_old_app
  ReadRegStr \$0 HKCU "Software\\MathGraph" "InstallDir"
  StrCmp \$0 "\$INSTDIR" replace_old_app
  MessageBox MB_OK|MB_ICONSTOP "所选位置已有无法识别的 desktop 目录。请选择其他安装位置。" /SD IDOK
  SetErrorLevel 1
  Abort
replace_old_app:
  ClearErrors
  !insertmacro RemoveAppDirectory "app" install_cleanup_failed
  !insertmacro RemoveAppDirectory "desktop" install_cleanup_failed
  IfFileExists "\$INSTDIR\\desktop" install_cleanup_failed install_payload
install_cleanup_failed:
  MessageBox MB_OK|MB_ICONSTOP "无法移除旧版 math-graph 程序文件。请关闭占用文件的程序后重试。" /SD IDOK
  SetErrorLevel 1
  Abort
install_payload:
  !insertmacro AppStatus "正在安装 math-graph…"
  SetOutPath "\$INSTDIR"
  ; .data 与 app/desktop 同级，安装包只写入程序文件。
  !cd "$nsi_pkg_dir"
  File /r *
  !cd "$nsi_stage_dir"
  !insertmacro AppStatus "正在创建快捷方式…"
  WriteRegStr HKCU "Software\\MathGraph" "InstallDir" "\$INSTDIR"
  WriteUninstaller "\$INSTDIR\\Uninstall MathGraph.exe"
  SetOutPath "\$INSTDIR"
  StrCpy \$AppLaunchArgs "$\"\$INSTDIR\\run_math_graph.py$\" --port 8765"
  IfFileExists "\$INSTDIR\\runtime\\python\\MathGraph.exe" use_app_exe use_app_batch
use_app_exe:
  StrCpy \$AppLauncher "\$INSTDIR\\runtime\\python\\MathGraph.exe"
  Goto register_app
use_app_batch:
  StrCpy \$AppLauncher "\$INSTDIR\\MathGraph.bat"
  StrCpy \$AppLaunchArgs ""
register_app:
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MathGraph" "DisplayName" "math-graph"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MathGraph" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MathGraph" "Publisher" "SourceAstra"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MathGraph" "InstallLocation" "\$INSTDIR"
  ${uninstall_display_icon}
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MathGraph" "UninstallString" "$\"\$INSTDIR\\Uninstall MathGraph.exe$\""
  WriteRegDWORD HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MathGraph" "NoModify" 1
  WriteRegDWORD HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MathGraph" "NoRepair" 1
  CreateDirectory "\$SMPROGRAMS\\math-graph"
  CreateShortCut "\$SMPROGRAMS\\math-graph\\math-graph.lnk" "\$AppLauncher" "\$AppLaunchArgs" ${shortcut_icon}
  CreateShortCut "\$SMPROGRAMS\\math-graph\\卸载 math-graph.lnk" "\$INSTDIR\\Uninstall MathGraph.exe" "" ${shortcut_icon}
  CreateShortCut "\$DESKTOP\\math-graph.lnk" "\$AppLauncher" "\$AppLaunchArgs" ${shortcut_icon}
SectionEnd

Section "Uninstall"
  !insertmacro AppStatus "正在关闭 math-graph…"
  !insertmacro StopMathGraph
  !insertmacro AppStatus "正在移除程序文件…"
  SetOutPath "\$TEMP"
  ClearErrors
  ; 仅移除程序目录和随包文件，.data 和运行日志留在原处。
  !insertmacro RemoveAppDirectory "runtime" uninstall_failed
  !insertmacro RemoveAppDirectory ".venv" uninstall_failed
  !insertmacro RemoveAppDirectory "app" uninstall_failed
  !insertmacro RemoveAppDirectory "desktop" uninstall_failed
  !insertmacro RemoveAppDirectory "wheels" uninstall_failed
  Delete "\$INSTDIR\\run_math_graph.py"
  Delete "\$INSTDIR\\requirements.txt"
  Delete "\$INSTDIR\\MathGraph.bat"
  Delete "\$INSTDIR\\Stop-MathGraph.bat"
  Delete "\$INSTDIR\\Stop-MathGraph.ps1"
  Delete "\$INSTDIR\\Uninstall-MathGraph.bat"
  Delete "\$INSTDIR\\install.bat"
  ${delete_icon}
  Delete "\$INSTDIR\\说明.txt"
  Delete "\$INSTDIR\\LICENSE"
  Delete "\$INSTDIR\\README.md"
  IfErrors uninstall_failed
  ReadRegStr \$0 HKCU "Software\\MathGraph" "InstallDir"
  StrCmp \$0 "\$INSTDIR" 0 remove_uninstaller
  Delete "\$DESKTOP\\math-graph.lnk"
  Delete "\$SMPROGRAMS\\math-graph\\math-graph.lnk"
  Delete "\$SMPROGRAMS\\math-graph\\卸载 math-graph.lnk"
  IfErrors uninstall_failed
  RMDir "\$SMPROGRAMS\\math-graph"
  ClearErrors
  DeleteRegValue HKCU "Software\\MathGraph" "InstallDir"
  IfErrors uninstall_failed
  DeleteRegKey HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MathGraph"
remove_uninstaller:
  ClearErrors
  Delete "\$INSTDIR\\Uninstall MathGraph.exe"
  IfErrors uninstall_failed
  RMDir "\$INSTDIR"
  ClearErrors
  Goto uninstall_done
uninstall_failed:
  MessageBox MB_OK|MB_ICONSTOP "部分 math-graph 程序文件无法移除。请关闭占用文件的程序后重试。用户数据仍在原位置。" /SD IDOK
  SetErrorLevel 1
  Abort
uninstall_done:
SectionEnd
NSI
    # nsi 统一转 UTF-16LE + BOM + CRLF：NSIS 的规范 Unicode 输入。
    "$PYTHON_BIN" - "$nsi_path" <<'PY'
import pathlib, sys
p = pathlib.Path(sys.argv[1])
text = p.read_text("utf-8").replace("\r\n", "\n").replace("\n", "\r\n")
p.write_bytes(b"\xff\xfe" + text.encode("utf-16-le"))
PY
    printf '  -> 生成 Windows 安装器（NSIS/LZMA，约 1-3 分钟）...\n'
    if "$makensis_bin" "$nsi_path" >"$stage_root/makensis.log" 2>&1; then
        printf '  -> 已生成 %s\n' "$out_exe"
        sha256sum "$out_exe" >"$out_exe.sha256"
        printf '  -> SHA256 已写入 %s.sha256\n' "$(basename "$out_exe")"
    else
        printf '  [警告] makensis 失败，仅产出 zip 便携版；日志：\n' >&2
        tail -20 "$stage_root/makensis.log" >&2
        return 0
    fi
}

prepare_win_runtime() {
    local stage="$1"
    local runtime_root="$stage/runtime/python"
    local cache_dir="$DIST_DIR/.cache"
    mkdir -p "$cache_dir"
    local zip_cache="$cache_dir/python-$PY_EMBED_VERSION-embed-amd64.zip"
    if [[ ! -s "$zip_cache" ]] || ! "$PYTHON_BIN" - "$zip_cache" <<'PY'
import sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
assert "python.exe" in z.namelist()
PY
    then
        local attempt
        for attempt in 1 2 3; do
            printf '  -> 下载 Windows 内嵌 Python %s（第 %d 次）...\n' "$PY_EMBED_VERSION" "$attempt"
            if curl -fsSL --retry 3 --retry-all-errors --retry-delay 3 -C - -m 900 -o "$zip_cache" \
                "https://www.python.org/ftp/python/$PY_EMBED_VERSION/python-$PY_EMBED_VERSION-embed-amd64.zip" \
                && "$PYTHON_BIN" - "$zip_cache" <<'PY'
import sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
assert "python.exe" in z.namelist()
PY
            then
                break
            fi
            rm -f "$zip_cache"
            sleep 3
        done
    fi
    if [[ ! -s "$zip_cache" ]]; then
        printf '  [提示] 内嵌 Python 下载失败，本包回退为「目标机需 Python 3.12+」模式。\n'
        return 1
    fi
    rm -rf "$stage/runtime"
    mkdir -p "$runtime_root"
    if ! "$PYTHON_BIN" - "$zip_cache" "$runtime_root" <<'PY'
import sys, traceback, zipfile
try:
    zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])
except Exception:
    traceback.print_exc()
    sys.exit(1)
PY
    then
        rm -f "$zip_cache"
        rm -rf "$stage/runtime"
        printf '  [提示] 内嵌 Python 解压失败，回退为「目标机需 Python 3.12+」模式。\n'
        return 1
    fi
    if [[ ! -f "$runtime_root/python.exe" ]]; then
        ls -la "$runtime_root" 2>/dev/null | head -5 >&2
        rm -rf "$stage/runtime"
        printf '  [提示] 内嵌 Python 解压失败（缺 python.exe），回退为「目标机需 Python 3.12+」模式。\n'
        return 1
    fi
    # ._pth 生效时 PYTHONPATH 被忽略，直接登记包内 desktop 与依赖的相对路径。
    "$PYTHON_BIN" - "$runtime_root/python312._pth" <<'PY'
import sys
path = sys.argv[1]
data = open(path, "rb").read()
patched = data.replace(b"#import site", b"import site")
for entry in (b"../../desktop", b"Lib/site-packages"):
    if entry not in patched.splitlines():
        patched = patched.rstrip(b"\r\n") + b"\r\n" + entry + b"\r\n"
open(path, "wb").write(patched)
PY
    printf '  -> 预装依赖到内嵌运行时（win_amd64 wheels）...\n'
    ensure_build_pip
    local ok=false
    for attempt in 1 2 3; do
        if "$PIP_BIN" -m pip install --no-compile --target "$runtime_root/Lib/site-packages" \
            --timeout 60 --retries 5 \
            --platform win_amd64 --python-version 3.12 --only-binary=:all: \
            "${CORE_DEPS[@]}" tzdata; then
            ok=true
            break
        fi
        printf '  [提示] 依赖预装第 %d 次失败，重试...\n' "$attempt"
        sleep 3
    done
    find "$runtime_root/Lib/site-packages" -type d \( -name "__pycache__" -o -name "tests" \) -prune -exec rm -rf {} + 2>/dev/null || true
    rm -rf "$runtime_root/Lib/site-packages/pymupdf/mupdf-devel" "$runtime_root/Lib/site-packages/fitz/mupdf-devel" 2>/dev/null || true
    neutralize_pip_scripts "$runtime_root/Lib/site-packages"
    if [[ "$ok" != true ]]; then
        rm -rf "$stage/runtime"
        printf '  [提示] 依赖预装失败，本包回退为「目标机需 Python 3.12+」模式。\n'
        return 1
    fi
    printf '  -> 内嵌运行时就绪：目标机免装 Python、安装免联网。\n'
}

write_win32_scripts() {
    local stage="$1"

    cat >"$stage/run_math_graph.py" <<'PY'
"""Windows packaged launcher: fixes data dir and pythonw stdio before starting server."""
import os
import runpy
import sys
from pathlib import Path


def main() -> None:
    app_dir = Path(__file__).resolve().parent
    data_dir = app_dir / ".data"
    log_dir = app_dir / "logs"
    data_dir.mkdir(parents=True, exist_ok=True)
    log_dir.mkdir(parents=True, exist_ok=True)
    os.environ.setdefault("MATH_ATLAS_DATA", str(data_dir))
    if sys.stdout is None or sys.stderr is None:
        log_fh = (log_dir / "math-graph.log").open("a", encoding="utf-8", buffering=1)
        if sys.stdout is None:
            sys.stdout = log_fh
        if sys.stderr is None:
            sys.stderr = log_fh
    desktop_dir = str(app_dir / "desktop")
    if desktop_dir not in sys.path:
        sys.path.insert(0, desktop_dir)
    runpy.run_path(str(app_dir / "desktop" / "server.py"), run_name="__main__")


if __name__ == "__main__":
    main()
PY

    cat >"$stage/Stop-MathGraph.ps1" <<'PS1'
param(
    [Parameter(Mandatory = $true)]
    [string]$InstallDir,
    [int]$Port = 0
)

$ErrorActionPreference = 'Stop'

try {
    $root = [System.IO.Path]::GetFullPath($InstallDir)
    $runtime = Join-Path $root 'runtime\python'
    $venv = Join-Path $root '.venv\Scripts'
    $executables = @($runtime, $venv) | ForEach-Object {
        Join-Path $_ 'MathGraph.exe'
        Join-Path $_ 'python.exe'
        Join-Path $_ 'pythonw.exe'
    }

    function Get-AppProcess {
        $processes = Get-CimInstance -ClassName Win32_Process -OperationTimeoutSec 8 -Filter "Name = 'MathGraph.exe' OR Name = 'python.exe' OR Name = 'pythonw.exe'"
        $owned = $processes | Where-Object {
            $_.ExecutablePath -in $executables -and
            ($Port -eq 0 -or $_.CommandLine -match "(?:^|\s)--port\s+$Port(?:\s|$)")
        }
        foreach ($launcher in ($owned | Where-Object { (Split-Path -Parent $_.ExecutablePath) -eq $venv })) {
            $processes | Where-Object {
                $_.ParentProcessId -eq $launcher.ProcessId -and $_.CreationDate -ge $launcher.CreationDate
            }
        }
        $owned
    }

    foreach ($match in (Get-AppProcess)) {
        $process = Get-Process -Id $match.ProcessId -ErrorAction SilentlyContinue
        if ($null -ne $process) {
            try {
                Stop-Process -InputObject $process -Force
                Wait-Process -InputObject $process -Timeout 10
            } catch {
                if (-not $process.HasExited) { throw }
            }
        }
    }

    if (Get-AppProcess) {
        throw 'math-graph is still running in the selected installation directory.'
    }
    exit 0
} catch {
    Write-Error -ErrorAction Continue $_
    exit 1
}
PS1

    cat >"$stage/install.bat" <<'BAT'
@echo off
setlocal EnableExtensions EnableDelayedExpansion

set "SRC_DIR=%~dp0"
if "%SRC_DIR:~-1%"=="\" set "SRC_DIR=%SRC_DIR:~0,-1%"
set "INSTALL_DIR=%~1"
if "%INSTALL_DIR%"=="" set "INSTALL_DIR=%LOCALAPPDATA%\MathGraph"

echo ==================================================
echo   math-graph 初中数学知识图谱 - Windows 安装程序
echo ==================================================
echo 安装目录: "%INSTALL_DIR%"

if not exist "%INSTALL_DIR%\runtime" if not exist "%INSTALL_DIR%\.venv" goto prepare_install
echo 正在关闭 math-graph 后台服务...
powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%SRC_DIR%\Stop-MathGraph.ps1" -InstallDir "%INSTALL_DIR%" || goto install_failed

:prepare_install
if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"
if not exist "%INSTALL_DIR%\.data" mkdir "%INSTALL_DIR%\.data"
if not exist "%INSTALL_DIR%\logs" mkdir "%INSTALL_DIR%\logs"
copy /Y "%SRC_DIR%\Stop-MathGraph.ps1" "%INSTALL_DIR%\Stop-MathGraph.ps1" >nul || goto install_failed

if not exist "%SRC_DIR%\runtime\python\python.exe" goto legacy_install

echo [1/3] 复制应用程序文件（保留已有 .data）...
if exist "%INSTALL_DIR%\app" (rmdir /s /q "%INSTALL_DIR%\app" || goto install_failed)
if exist "%INSTALL_DIR%\desktop" (rmdir /s /q "%INSTALL_DIR%\desktop" || goto install_failed)
xcopy "%SRC_DIR%\app" "%INSTALL_DIR%\app\" /E /I /Y /Q >nul || goto install_failed
xcopy "%SRC_DIR%\desktop" "%INSTALL_DIR%\desktop\" /E /I /Y /Q >nul || goto install_failed
copy /Y "%SRC_DIR%\run_math_graph.py" "%INSTALL_DIR%\run_math_graph.py" >nul || goto install_failed
copy /Y "%SRC_DIR%\requirements.txt" "%INSTALL_DIR%\requirements.txt" >nul
if exist "%SRC_DIR%\LICENSE" copy /Y "%SRC_DIR%\LICENSE" "%INSTALL_DIR%\LICENSE" >nul
if exist "%SRC_DIR%\README.md" copy /Y "%SRC_DIR%\README.md" "%INSTALL_DIR%\README.md" >nul
copy /Y "%SRC_DIR%\MathGraph.bat" "%INSTALL_DIR%\MathGraph.bat" >nul
copy /Y "%SRC_DIR%\Stop-MathGraph.bat" "%INSTALL_DIR%\Stop-MathGraph.bat" >nul
copy /Y "%SRC_DIR%\Uninstall-MathGraph.bat" "%INSTALL_DIR%\Uninstall-MathGraph.bat" >nul

echo [2/3] 复制内置 Python 运行时（目标机无需安装 Python）...
if exist "%INSTALL_DIR%\runtime" (rmdir /s /q "%INSTALL_DIR%\runtime" || goto install_failed)
xcopy "%SRC_DIR%\runtime" "%INSTALL_DIR%\runtime\" /E /I /Y /Q >nul || goto install_failed

echo [3/3] 创建桌面与开始菜单快捷方式...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$s = New-Object -ComObject WScript.Shell; " ^
  "$lnk1 = Join-Path ([Environment]::GetFolderPath('Desktop')) 'math-graph.lnk'; " ^
  "$sc1 = $s.CreateShortcut($lnk1); $sc1.TargetPath = '%INSTALL_DIR%\MathGraph.bat'; $sc1.WorkingDirectory = '%INSTALL_DIR%'; $sc1.Save(); " ^
  "$sm = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\math-graph'; " ^
  "New-Item -ItemType Directory -Force -Path $sm | Out-Null; " ^
  "$sc2 = $s.CreateShortcut((Join-Path $sm 'math-graph.lnk')); $sc2.TargetPath = '%INSTALL_DIR%\MathGraph.bat'; $sc2.WorkingDirectory = '%INSTALL_DIR%'; $sc2.Save();"

echo.
echo 安装完成！可双击桌面「math-graph」快捷方式启动，或直接运行：
goto finish

:legacy_install
echo [提示] 本包未内置 Python 运行时，将使用系统 Python（需 3.12+，安装过程需联网）。

set "PY_CMD="
where py >nul 2>nul
if not errorlevel 1 (
    py -3.12 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 12) else 1)" >nul 2>nul
    if not errorlevel 1 set "PY_CMD=py -3.12"
)
if "%PY_CMD%"=="" (
    where python >nul 2>nul
    if not errorlevel 1 (
        python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 12) else 1)" >nul 2>nul
        if not errorlevel 1 set "PY_CMD=python"
    )
)
if "%PY_CMD%"=="" (
    echo [错误] 未检测到 Python 3.12 及以上版本。请先从 https://www.python.org/downloads/ 安装 Python 3.12+ 并勾选 Add to PATH。
    pause
    exit /b 1
)

echo [1/4] 复制应用程序文件（保留已有 .data）...
if exist "%INSTALL_DIR%\app" (rmdir /s /q "%INSTALL_DIR%\app" || goto install_failed)
if exist "%INSTALL_DIR%\desktop" (rmdir /s /q "%INSTALL_DIR%\desktop" || goto install_failed)
xcopy "%SRC_DIR%\app" "%INSTALL_DIR%\app\" /E /I /Y /Q >nul || goto install_failed
xcopy "%SRC_DIR%\desktop" "%INSTALL_DIR%\desktop\" /E /I /Y /Q >nul || goto install_failed
copy /Y "%SRC_DIR%\run_math_graph.py" "%INSTALL_DIR%\run_math_graph.py" >nul || goto install_failed
copy /Y "%SRC_DIR%\requirements.txt" "%INSTALL_DIR%\requirements.txt" >nul
if exist "%SRC_DIR%\LICENSE" copy /Y "%SRC_DIR%\LICENSE" "%INSTALL_DIR%\LICENSE" >nul
if exist "%SRC_DIR%\README.md" copy /Y "%SRC_DIR%\README.md" "%INSTALL_DIR%\README.md" >nul
copy /Y "%SRC_DIR%\MathGraph.bat" "%INSTALL_DIR%\MathGraph.bat" >nul
copy /Y "%SRC_DIR%\Stop-MathGraph.bat" "%INSTALL_DIR%\Stop-MathGraph.bat" >nul
copy /Y "%SRC_DIR%\Uninstall-MathGraph.bat" "%INSTALL_DIR%\Uninstall-MathGraph.bat" >nul

echo [2/4] 准备 Python 独立虚拟环境...
if not exist "%INSTALL_DIR%\.venv\Scripts\python.exe" (
    %PY_CMD% -m venv "%INSTALL_DIR%\.venv"
    if errorlevel 1 (
        echo [错误] 创建虚拟环境失败。
        pause
        exit /b 1
    )
)

set "VENV_PY=%INSTALL_DIR%\.venv\Scripts\python.exe"
echo [3/4] 安装后端运行依赖...
"%VENV_PY%" -m pip install --upgrade pip >nul 2>nul
if exist "%SRC_DIR%\wheels" (
    "%VENV_PY%" -m pip install --no-index --find-links "%SRC_DIR%\wheels" -r "%INSTALL_DIR%\requirements.txt"
    if errorlevel 1 (
        echo [提示] 离线 wheel 不完整，回退在线安装...
        "%VENV_PY%" -m pip install -r "%INSTALL_DIR%\requirements.txt"
    )
) else (
    "%VENV_PY%" -m pip install -r "%INSTALL_DIR%\requirements.txt"
)
if errorlevel 1 (
    echo [错误] 后端依赖安装失败，请检查网络连接或 Python 环境。
    pause
    exit /b 1
)

echo [4/4] 创建桌面与开始菜单快捷方式...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$s = New-Object -ComObject WScript.Shell; " ^
  "$lnk1 = Join-Path ([Environment]::GetFolderPath('Desktop')) 'math-graph.lnk'; " ^
  "$sc1 = $s.CreateShortcut($lnk1); $sc1.TargetPath = '%INSTALL_DIR%\MathGraph.bat'; $sc1.WorkingDirectory = '%INSTALL_DIR%'; $sc1.Save(); " ^
  "$sm = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\math-graph'; " ^
  "New-Item -ItemType Directory -Force -Path $sm | Out-Null; " ^
  "$sc2 = $s.CreateShortcut((Join-Path $sm 'math-graph.lnk')); $sc2.TargetPath = '%INSTALL_DIR%\MathGraph.bat'; $sc2.WorkingDirectory = '%INSTALL_DIR%'; $sc2.Save();"

echo.
echo 安装完成！可双击桌面「math-graph」快捷方式启动，或直接运行：

:finish
echo   "%INSTALL_DIR%\MathGraph.bat"
pause
exit /b 0

:install_failed
echo [错误] 未能关闭 math-graph 或写入程序文件。请关闭占用程序并重试。
pause
exit /b 1
BAT

    cat >"$stage/MathGraph.bat" <<'BAT'
@echo off
setlocal EnableExtensions

set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"
set "PORT=%~1"
if "%PORT%"=="" set "PORT=8765"

set "VENV_PY=%APP_DIR%\.venv\Scripts\python.exe"
if exist "%APP_DIR%\runtime\python\python.exe" set "VENV_PY=%APP_DIR%\runtime\python\python.exe"
if exist "%APP_DIR%\runtime\python\MathGraph.exe" set "VENV_PY=%APP_DIR%\runtime\python\MathGraph.exe"
if not exist "%VENV_PY%" (
    echo [错误] 未找到 Python 运行环境，请先运行 install.bat 完成安装。
    pause
    exit /b 1
)

set "MATH_ATLAS_DATA=%APP_DIR%\.data"
if not exist "%MATH_ATLAS_DATA%" mkdir "%MATH_ATLAS_DATA%"
if not exist "%APP_DIR%\logs" mkdir "%APP_DIR%\logs"

start "math-graph Server" /B cmd /c ""%VENV_PY%" "%APP_DIR%\run_math_graph.py" --port %PORT% >> "%APP_DIR%\logs\math-graph.log" 2>&1"
echo math-graph 正在后台启动 (http://127.0.0.1:%PORT%/)，日志: "%APP_DIR%\logs\math-graph.log"
BAT

    cat >"$stage/Stop-MathGraph.bat" <<'BAT'
@echo off
setlocal EnableExtensions
set "PORT=%~1"
if "%PORT%"=="" set "PORT=0"

set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"
powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%APP_DIR%\Stop-MathGraph.ps1" -InstallDir "%APP_DIR%" -Port "%PORT%"
if errorlevel 1 exit /b 1
echo 已停止此安装目录中的 math-graph 后台服务。
BAT

    cat >"$stage/Uninstall-MathGraph.bat" <<'BAT'
@echo off
setlocal EnableExtensions

set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"

call "%APP_DIR%\Stop-MathGraph.bat" || goto uninstall_failed
if exist "%APP_DIR%\runtime" (rmdir /s /q "%APP_DIR%\runtime" || goto uninstall_failed)
if exist "%APP_DIR%\.venv" (rmdir /s /q "%APP_DIR%\.venv" || goto uninstall_failed)
if exist "%APP_DIR%\app" (rmdir /s /q "%APP_DIR%\app" || goto uninstall_failed)
if exist "%APP_DIR%\desktop" (rmdir /s /q "%APP_DIR%\desktop" || goto uninstall_failed)

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$d = Join-Path ([Environment]::GetFolderPath('Desktop')) 'math-graph.lnk'; if (Test-Path $d) { Remove-Item -Force $d }; " ^
  "$sm = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\math-graph'; if (Test-Path $sm) { Remove-Item -Recurse -Force $sm }"

if errorlevel 1 goto uninstall_failed
echo 已卸载 math-graph 程序文件与快捷方式。你的试卷与错题数据保留在: "%APP_DIR%\.data"
pause
exit /b 0

:uninstall_failed
echo [错误] 未能关闭 math-graph 或移除程序文件。请关闭占用程序并重试。
pause
exit /b 1
BAT

    cat >"$stage/说明.txt" <<'TXT'
math-graph Windows 安装包
=========================

安装：解压到任意目录后双击 install.bat。
内置 Python 运行时（runtime 目录）时：目标机无需安装 Python，全程免联网。
若无 runtime 目录：需要目标机已安装 Python 3.12+ 并联网安装依赖。

安装完成后桌面会出现「math-graph」快捷方式，双击即可启动并打开浏览器。
数据保存在安装目录的 .data 下，重复安装或升级不会丢数据。

本包不含免 Python 的单文件 .exe。如需原生程序，请在 Windows 上安装
Git Bash 与 PyInstaller 后，于源码目录执行：
    ./build.sh win32 --native
（PyInstaller 不支持交叉编译，Windows .exe 只能在 Windows 上构建。）

卸载：运行 Uninstall-MathGraph.bat；你的试卷与错题数据保留在安装目录的 .data 下。
TXT

    for f in install.bat MathGraph.bat Stop-MathGraph.bat Uninstall-MathGraph.bat; do
        to_windows_text "$stage/$f"
    done
    to_windows_text "$stage/说明.txt"
}

LINUX_EMBED_VERSION="3.12.16"
LINUX_EMBED_TAG="20261201"
LINUX_UNAME="$(uname -m)"
case "$LINUX_UNAME" in
    x86_64)          LINUX_ARCH="amd64" ;;
    aarch64|arm64)   LINUX_UNAME="aarch64"; LINUX_ARCH="arm64" ;;
    *)               LINUX_ARCH="" ;;
esac
LINUX_EMBED_CACHE="$DIST_DIR/.cache/python-${LINUX_EMBED_VERSION}-standalone-linux-${LINUX_UNAME}.tar.gz"
LINUX_EMBED_URL="https://github.com/astral-sh/python-build-standalone/releases/download/${LINUX_EMBED_TAG}/cpython-${LINUX_EMBED_VERSION}%2B${LINUX_EMBED_TAG}-${LINUX_UNAME}-unknown-linux-gnu-install_only.tar.gz"
LINUX_WHEEL_PLATFORM="manylinux2014_${LINUX_UNAME}"

prepare_linux_runtime() {
    local stage="$1"
    local runtime_root="$stage/runtime"
    mkdir -p "$runtime_root" "$DIST_DIR/.cache"

    local ok=false attempt
    for attempt in 1 2 3; do
        if [[ -f "$LINUX_EMBED_CACHE" ]] && tar tzf "$LINUX_EMBED_CACHE" >/dev/null 2>&1; then
            ok=true
            break
        fi
        rm -f "$LINUX_EMBED_CACHE"
        printf '  -> 下载 python-build-standalone %s（约 65MB，走 gh-proxy 镜像，直连兜底）...\n' "$LINUX_EMBED_VERSION"
        curl -sSL -m 240 -C - -o "$LINUX_EMBED_CACHE" \
            "https://gh-proxy.com/${LINUX_EMBED_URL}" || \
            curl -sSL -m 900 --retry 3 --retry-all-errors --retry-delay 3 -C - \
            -o "$LINUX_EMBED_CACHE" "$LINUX_EMBED_URL" || true
        if [[ -f "$LINUX_EMBED_CACHE" ]] && tar tzf "$LINUX_EMBED_CACHE" >/dev/null 2>&1; then
            ok=true
            break
        fi
        [[ "$attempt" == 3 ]] || sleep 3
    done
    if [[ "$ok" != true ]]; then
        printf '  [错误] Linux 内嵌 Python 下载失败（连续 3 次）。\n' >&2
        return 1
    fi
    tar -xzf "$LINUX_EMBED_CACHE" -C "$runtime_root"

    printf '  -> 预装依赖到内嵌运行时（manylinux wheels）...\n'
    ensure_build_pip
    local sp="$runtime_root/python/lib/python3.12/site-packages"
    ok=false
    for attempt in 1 2 3; do
        if "$PIP_BIN" -m pip install --no-compile --target "$sp" \
            --timeout 60 --retries 5 \
            --platform "$LINUX_WHEEL_PLATFORM" --python-version 3.12 --only-binary=:all: \
            "${CORE_DEPS[@]}"; then
            ok=true
            break
        fi
        printf '  [提示] 依赖预装第 %d 次失败，重试...\n' "$attempt"
        sleep 3
    done
    if [[ "$ok" != true ]]; then
        printf '  [错误] Linux 依赖预装失败。\n' >&2
        return 1
    fi
    find "$sp" -type d \( -name "__pycache__" -o -name "tests" \) -prune -exec rm -rf {} + 2>/dev/null || true
    neutralize_pip_scripts "$sp"

    # 瘦身：剔除开发组件与调试符号。
    local py_root="$runtime_root/python"
    rm -rf "$py_root/lib/python3.12/site-packages/pip" \
           "$py_root/lib/python3.12/idlelib" "$py_root/lib/python3.12/tkinter" \
           "$py_root/lib/python3.12/turtledemo" "$py_root/lib/python3.12/lib2to3" \
           "$py_root/lib/python3.12/ensurepip" "$py_root/lib/python3.12/pydoc_data" \
           "$py_root/lib/python3.12/unittest" "$py_root/lib/python3.12"/config-* \
           "$py_root/lib/tcl9.0" "$py_root/lib/tk9.0" "$py_root/lib/tcl9" \
           "$py_root/lib"/libtcl* "$py_root/lib"/libtk* "$py_root/lib"/thread3* \
           "$py_root/lib"/pkgconfig "$py_root/lib"/libpython3.12.a \
           "$py_root/include" "$py_root/share" 2>/dev/null || true
    rm -f "$py_root/bin"/pip* "$py_root/bin"/idle* "$py_root/bin"/pydoc* \
          "$py_root/bin"/2to3* "$py_root/bin"/python3.12-config* 2>/dev/null || true
    if command -v strip >/dev/null 2>&1; then
        find "$py_root" -type f \( -name "python3.12" -o -name "*.so" -o -name "*.so.*" \) -print0 |
            xargs -0 -r strip --strip-unneeded 2>/dev/null || true
        printf '  -> 已剥离运行时二进制调试符号并剔除 GUI/开发组件。\n'
    fi
    printf '  -> Linux 内嵌运行时就绪（目标机免装 Python、安装免联网）。\n'
}

write_linux_deb_payload() {
    # .deb 载荷：/opt/math-graph（app + desktop + 内嵌运行时）+ /usr/bin/math-graph + 桌面入口。
    local stage="$1"
    local debroot="$stage/debroot"
    mkdir -p "$debroot/DEBIAN" "$debroot/opt/math-graph" "$debroot/usr/bin" "$debroot/usr/share/applications"

    cp -R "$stage/app" "$debroot/opt/math-graph/app"
    cp -R "$stage/desktop" "$debroot/opt/math-graph/desktop"
    cp -R "$stage/opt/math-graph/runtime" "$debroot/opt/math-graph/runtime"
    [[ -f "$PROJECT_ROOT/LICENSE" ]] && cp "$PROJECT_ROOT/LICENSE" "$debroot/opt/math-graph/LICENSE"
    [[ -f "$PROJECT_ROOT/README.md" ]] && cp "$PROJECT_ROOT/README.md" "$debroot/opt/math-graph/README.md"

    cat >"$debroot/opt/math-graph/run_math_graph.py" <<'PY'
"""Start math-graph with a product identity in Linux process monitors."""
import ctypes
import runpy
import sys
from pathlib import Path


def main() -> None:
    try:
        libc = ctypes.CDLL(None, use_errno=True)
        libc.prctl.argtypes = [
            ctypes.c_int,
            ctypes.c_char_p,
            ctypes.c_ulong,
            ctypes.c_ulong,
            ctypes.c_ulong,
        ]
        libc.prctl.restype = ctypes.c_int
        libc.prctl(15, ctypes.c_char_p(b"MathGraph"), 0, 0, 0)
    except Exception:
        pass
    desktop_dir = str(Path(__file__).resolve().parent / "desktop")
    if desktop_dir not in sys.path:
        sys.path.insert(0, desktop_dir)
    runpy.run_path(str(Path(desktop_dir) / "server.py"), run_name="__main__")


if __name__ == "__main__":
    main()
PY

    cat >"$debroot/opt/math-graph/math-graph.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
APP_HOME="${MATH_GRAPH_HOME:-/opt/math-graph}"
export MATH_ATLAS_DATA="${MATH_ATLAS_DATA:-$HOME/.math-atlas}"
export PYTHONPATH="$APP_HOME/desktop${PYTHONPATH:+:$PYTHONPATH}"
PY="$APP_HOME/runtime/python/bin/python3.12"
if [[ ! -x "$PY" ]]; then
    PY="$(command -v python3 || command -v python)"
fi
exec "$PY" "$APP_HOME/run_math_graph.py" "$@"
EOF
    chmod +x "$debroot/opt/math-graph/math-graph.sh"

    cat >"$debroot/usr/bin/math-graph" <<'EOF'
#!/usr/bin/env bash
export MATH_GRAPH_HOME="/opt/math-graph"
exec /opt/math-graph/math-graph.sh "$@"
EOF
    chmod +x "$debroot/usr/bin/math-graph"

    cat >"$debroot/usr/share/applications/math-graph.desktop" <<'EOF'
[Desktop Entry]
Type=Application
Name=math-graph
Comment=Junior High Math Knowledge Graph & Exam Reader
Exec=/usr/bin/math-graph
Terminal=false
Categories=Education;Science;Math;
EOF

    cat >"$debroot/DEBIAN/control" <<EOF
Package: math-graph
Version: ${VERSION}
Section: education
Priority: optional
Architecture: ${LINUX_ARCH}
Maintainer: SourceAstra <noreply@github.com>
Homepage: https://github.com/SourceAstra/math-graph
Description: 苏科版初中数学知识图谱与试卷伴读错题系统
 50 个可拖动交互演示、91 个教材小节、知识图谱与 SQLite(FTS5) 原卷伴读/AI 错题根因分析。
 内嵌 Python 运行时，免系统依赖、安装免联网；适用 Ubuntu/Deepin/UOS 等 deb 系发行版。
 数据目录在 ~/.math-atlas，卸载或升级均保留。
EOF

    cat >"$debroot/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -e
chmod +x /opt/math-graph/math-graph.sh /opt/math-graph/runtime/python/bin/python3.12 2>/dev/null || true
if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database /usr/share/applications 2>/dev/null || true
fi
echo "math-graph 安装完成：命令 math-graph（启动并打开界面）；数据目录 ~/.math-atlas"
EOF

    cat >"$debroot/DEBIAN/preinst" <<'EOF'
#!/bin/sh
set -e
case "${1:-}" in
    install|upgrade|remove) ;;
    *) exit 0 ;;
esac

[ -z "${DPKG_ROOT:-}" ] || exit 0
APP_PY=/opt/math-graph/runtime/python/bin/python3.12

app_processes() {
    for proc in /proc/[0-9]*; do
        [ "$proc/root" -ef / ] || continue
        exe=$(readlink "$proc/exe" 2>/dev/null) || continue
        case "$exe" in
            "$APP_PY"|"$APP_PY (deleted)") ;;
            */python|*/python3|*/python3.*)
                grep -zqsE '^PYTHONPATH=/opt/math-graph/desktop(:|$)' "$proc/environ" || continue
                if ! grep -zqsF /opt/math-graph/run_math_graph.py "$proc/cmdline"; then
                    grep -zqsF /opt/math-graph/desktop/server.py "$proc/cmdline" || continue
                fi
                ;;
            *) continue ;;
        esac
        printf '%s\n' "${proc##*/}"
    done
}

pids=$(app_processes)
[ -n "$pids" ] || exit 0
printf '%s\n' '正在停止 math-graph 后台服务…'
for pid in $pids; do
    kill -TERM "$pid" 2>/dev/null || true
done

remaining=15
while [ "$remaining" -gt 0 ]; do
    [ -n "$(app_processes)" ] || exit 0
    sleep 1
    remaining=$((remaining - 1))
done
[ -n "$(app_processes)" ] || exit 0
printf '%s\n' 'math-graph 后台服务仍在运行，请关闭后重试。' >&2
exit 1
EOF
    cp "$debroot/DEBIAN/preinst" "$debroot/DEBIAN/prerm"
    chmod 0755 "$debroot/DEBIAN/preinst" "$debroot/DEBIAN/postinst" "$debroot/DEBIAN/prerm"
}

build_linux_deb() {
    local stage="$1"
    if [[ -z "$LINUX_ARCH" ]]; then
        printf '错误: 不支持的 Linux 架构: %s（仅支持 x86_64/amd64 与 aarch64/arm64）\n' "$LINUX_UNAME" >&2
        return 1
    fi
    local out_deb="$DIST_DIR/math-graph_${VERSION}_${LINUX_ARCH}.deb"
    dpkg-deb --build --root-owner-group "$stage/debroot" "$out_deb" >/dev/null
    sha256sum "$out_deb" >"$out_deb.sha256"
    printf '  -> 已生成 %s（%s）\n' "$out_deb" "$(du -h "$out_deb" | cut -f1)"
}

package_platform() {
    local platform_key="$1"
    local pkg_name="math-graph-${VERSION}-${platform_key}"
    local stage_root
    stage_root="$(mktemp -d "$DIST_DIR/.stage-${platform_key}.XXXXXX")"
    local stage="$stage_root/$pkg_name"
    mkdir -p "$stage"

    printf '==> 打包 %s (%s)...\n' "$platform_key" "$pkg_name"
    copy_app_payload "$stage" "$platform_key"

    case "$platform_key" in
        win32)
            if [[ "$OFFLINE" == true ]]; then
                printf '  [提示] --offline 模式不构建内嵌运行时，包回退为「目标机需 Python 3.12+」模式。\n'
                download_wheels "$platform_key" "$stage/wheels"
            elif prepare_win_runtime "$stage"; then
                if [[ -f "$stage/runtime/python/pythonw.exe" ]]; then
                    cp "$stage/runtime/python/pythonw.exe" "$stage/runtime/python/MathGraph.exe"
                fi
            else
                download_wheels "$platform_key" "$stage/wheels"
            fi
            write_win32_scripts "$stage"
            [[ -f "$PROJECT_ROOT/docs/assets/math-graph.ico" ]] && cp "$PROJECT_ROOT/docs/assets/math-graph.ico" "$stage/math-graph.ico"
            local out_zip="$DIST_DIR/${pkg_name}.zip"
            rm -f "$out_zip"
            "$PYTHON_BIN" - "$stage_root" "$pkg_name" "$out_zip" <<'PY'
import pathlib, sys, zipfile
root = pathlib.Path(sys.argv[1])
pkg = pathlib.Path(sys.argv[2])
out = pathlib.Path(sys.argv[3])
base = root / pkg
with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED) as zf:
    for item in sorted(base.rglob("*")):
        if item.is_file():
            zf.write(item, str(pathlib.Path(pkg) / item.relative_to(base)))
PY
            printf '  -> 已生成 %s\n' "$out_zip"
            sha256sum "$out_zip" >"$out_zip.sha256"
            build_win_installer "$stage_root" "$pkg_name"
            local setup_exe="$DIST_DIR/MathGraph-Setup-${VERSION}-x64.exe"
            if [[ -f "$setup_exe" ]]; then
                "$PYTHON_BIN" - "$setup_exe" <<'PY'
import hashlib
import sys
import zipfile
from pathlib import Path

exe = Path(sys.argv[1])
out = exe.with_suffix(".zip")
with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as zf:
    zf.write(exe, arcname=exe.name)
Path(str(out) + ".sha256").write_text(f"{hashlib.sha256(out.read_bytes()).hexdigest()}  {out.name}\n")
print(f"  -> 已生成 {out}（发行资产形态）")
PY
            fi
            ;;
        linux)
            if [[ "$OFFLINE" == true ]]; then
                printf '  [错误] linux .deb 为内嵌运行时形态，不支持 --offline。\n' >&2
                rm -rf "$stage_root"
                return 1
            fi
            if ! prepare_linux_runtime "$stage/opt/math-graph"; then
                rm -rf "$stage_root"
                return 1
            fi
            write_linux_deb_payload "$stage"
            build_linux_deb "$stage"
            ;;
    esac

    rm -rf "$stage_root"
}

build_native() {
    if ! "$PYTHON_BIN" -m PyInstaller --version >/dev/null 2>&1; then
        printf '[提示] 当前环境未安装 PyInstaller，跳过 --native 原生二进制打包（可执行 pip install pyinstaller 后重试）。\n'
        return
    fi
    local host_os
    host_os="$(detect_host_os)"
    local native_dir="$DIST_DIR/native"
    local work_dir="$native_dir/.work"
    local bundle_name="math-graph-${VERSION}-${host_os}"
    mkdir -p "$native_dir" "$work_dir"
    local sep=":"
    [[ "$host_os" == "win32" ]] && sep=";"

    printf '==> 使用 PyInstaller 构建当前宿主 (%s) 原生可执行包...\n' "$host_os"
    if [[ "$host_os" != "win32" ]]; then
        printf '  [提示] PyInstaller 不支持交叉编译，Windows .exe 请在 Windows 上用 Git Bash 运行 ./build.sh --native 构建。\n'
    fi
    "$PYTHON_BIN" -m PyInstaller \
        --noconfirm \
        --clean \
        --name "$bundle_name" \
        --distpath "$native_dir" \
        --workpath "$work_dir" \
        --specpath "$work_dir" \
        --paths "$DESKTOP_DIR" \
        --add-data "${APP_INDEX}${sep}app" \
        --hidden-import uvicorn.logging \
        --hidden-import uvicorn.loops.auto \
        --hidden-import uvicorn.protocols.http.auto \
        --hidden-import uvicorn.lifespan.on \
        "$DESKTOP_DIR/server.py"
    mkdir -p "$native_dir/$bundle_name/app"
    cp "$APP_INDEX" "$native_dir/$bundle_name/app/index.html"
    [[ -f "$APP_DIR/chapters_base.json" ]] && cp "$APP_DIR/chapters_base.json" "$native_dir/$bundle_name/app/chapters_base.json"
    [[ -f "$APP_DIR/kg_base.json" ]] && cp "$APP_DIR/kg_base.json" "$native_dir/$bundle_name/app/kg_base.json"
    rm -rf "$work_dir"
    printf '  -> 已生成原生目录应用: %s/%s\n' "$native_dir" "$bundle_name"
}

mkdir -p "$DIST_DIR"
build_frontend

# ── Android APK 打包(双 flavor)────────────────────────────────
detect_android_sdk() {
    local cand="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
    [[ -d "$cand" ]] || cand="$HOME/Android/Sdk"
    if [[ -d "$cand/platforms/android-35" ]]; then
        printf '%s' "$cand"
        return 0
    fi
    return 1
}

ensure_gradlew() {
    local adir="$PROJECT_ROOT/android"
    [[ -x "$adir/gradlew" ]] && return 0
    local dist_gradle
    dist_gradle="$(find "$HOME/.gradle/wrapper/dists" -maxdepth 5 -path "*gradle-*/bin/gradle" 2>/dev/null | head -1 || true)"
    if [[ -z "$dist_gradle" ]]; then
        printf '错误: 未找到 Gradle(且 android/gradlew 缺失)。请安装 Gradle 8.11+ 或提交 android/gradlew。\n' >&2
        return 1
    fi
    printf '==> 用 %s 生成 gradle wrapper...\n' "$dist_gradle"
    (cd "$adir" && "$dist_gradle" --no-daemon wrapper --gradle-version 8.11.1 >/dev/null)
    [[ -x "$adir/gradlew" ]]
}

build_apk() {
    build_frontend
    local sdk
    if ! sdk="$(detect_android_sdk)"; then
        printf '错误: 未检测到 Android SDK(尝试 $ANDROID_HOME / ~/Android/Sdk)。\n' >&2
        exit 1
    fi
    printf '==> Android SDK: %s\n' "$sdk"
    printf 'sdk.dir=%s\n' "$sdk" > "$PROJECT_ROOT/android/local.properties"
    ensure_gradlew || exit 1

    local adir="$PROJECT_ROOT/android"
    printf '==> 构建客户端 APK(client release)...\n'
    (cd "$adir" && ./gradlew --no-daemon -PappVersion="$VERSION" assembleClientRelease)
    local client_apk="$adir/app/build/outputs/apk/client/release/app-client-release.apk"
    if [[ ! -s "$client_apk" ]]; then
        printf '错误: client APK 构建失败\n' >&2
        exit 1
    fi
    cp "$client_apk" "$DIST_DIR/math-graph-v${VERSION}-client.apk"
    (cd "$DIST_DIR" && sha256sum "math-graph-v${VERSION}-client.apk" > "math-graph-v${VERSION}-client.apk.sha256")
    printf '==> 客户端 APK 完成: %s\n' "$DIST_DIR/math-graph-v${VERSION}-client.apk"

    printf '==> 构建 standalone APK(内嵌 Python,首次需联网拉取 Chaquopy 组件)...\n'
    if (cd "$adir" && ./gradlew --no-daemon -PwithPython=true -PappVersion="$VERSION" assembleStandaloneRelease); then
        local st_apk="$adir/app/build/outputs/apk/standalone/release/app-standalone-release.apk"
        if [[ -s "$st_apk" ]]; then
            cp "$st_apk" "$DIST_DIR/math-graph-v${VERSION}-standalone.apk"
            (cd "$DIST_DIR" && sha256sum "math-graph-v${VERSION}-standalone.apk" > "math-graph-v${VERSION}-standalone.apk.sha256")
            printf '==> standalone APK 完成: %s\n' "$DIST_DIR/math-graph-v${VERSION}-standalone.apk"
        fi
    else
        printf '[提示] standalone(内嵌 Python)构建失败——不影响 client APK。常见原因:网络拉取 Chaquopy 组件失败。\n' >&2
    fi
}

case "$TARGET" in
    all)
        package_platform linux
        package_platform win32
        ;;
    linux|win32)
        package_platform "$TARGET"
        ;;
    apk)
        build_apk
        ;;
esac

if [[ "$NATIVE" == true ]]; then
    build_native
fi

printf '构建完成，产物位于 %s\n' "$DIST_DIR"
