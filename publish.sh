#!/usr/bin/env bash
# 一键发布：守卫（干净工作树 / 版本一致 / 发版说明在 main / APK 已构建）→ 强制 tag 到 HEAD
# → push main + tag → GitHub Release（发版说明正文 + 双 APK 附件）。
#
#   ./publish.sh v0.1.0        # 发布指定版本（推荐）
#   ./publish.sh               # 版本号自动读 desktop/server.py
#
# 前置（2026-12-19 定稿，参考 ~/mica 发布纪律）：
#   1. 发版说明单一事实源已同步：./release_sync.sh vX.Y.Z 已跑且结果已提交
#   2. dist/ 里有 ./build.sh apk 产出的双 APK(+.sha256)；缺失先 ./build.sh apk（不在本脚本内代跑构建）
#   3. 工作区干净（发布内容 = 已提交代码；release_sync 的变化要先提交）
# 守卫（mica 2026-12-05 教训）：发布一律从 refs/heads/main 派生，防旧 tag；
# tag 采用 -f 强指 HEAD，保证「仓库上的 v0.1.0」永远是最新发布提交。

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
GITHUB_REMOTE="${GITHUB_REMOTE:-origin}"
GITHUB_OWNER_REPO="SourceAstra/stem-graph"

TAG="${1:-}"
if [[ -z "$TAG" ]]; then
    TAG="$(grep -oP '"version"\s*:\s*"\K[^"]+' "$ROOT/desktop/server.py" | head -1 | sed 's/^/v/')"
fi
[[ "$TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || { printf '用法: %s vX.Y.Z（或让脚本自动读版本）\n' "${BASH_SOURCE[0]}" >&2; exit 1; }
VERSION="${TAG#v}"
DRY_RUN=false

for arg in "$@"; do
    case "$arg" in
        --dry-run) DRY_RUN=true ;;
    esac
done

# ── 发布守卫 ─────────────────────────────────────────────────
fail=0
if ! git -C "$ROOT" diff --quiet || ! git -C "$ROOT" diff --cached --quiet; then
    printf '✗ 拒发：工作区有未提交改动（发布内容必须先提交）\n' >&2
    git -C "$ROOT" status --short | head -10 >&2
    fail=1
fi
branch="$(git -C "$ROOT" branch --show-current)"
[[ "$branch" == "main" ]] || { printf 'ℹ 当前分支 %s；tag 将从该分支 HEAD 派生\n' "$branch" >&2; }

master_version="$(git -C "$ROOT" show "refs/heads/$branch:desktop/server.py" 2>/dev/null \
    | grep -oP '"version"\s*:\s*"\K[^"]+' | head -1)" || true
if [[ "$master_version" != "$VERSION" ]]; then
    printf '✗ 拒发：%s 上的版本是 %s，不是要发布的 %s（先改 desktop/server.py APP_INFO 并提交）。\n' \
        "$branch" "${master_version:-<读取失败>}" "$VERSION" >&2
    fail=1
fi
git -C "$ROOT" cat-file -e "refs/heads/$branch:docs/releases/$TAG.md" 2>/dev/null \
    || { printf '✗ 拒发：%s 上没有 docs/releases/%s.md（发版说明也要在公开线）\n' "$branch" "$TAG" >&2; fail=1; }

for f in "math-graph-${TAG}-standalone.apk" "math-graph-${TAG}-client.apk"; do
    [[ -s "$ROOT/dist/$f" ]] || { printf '✗ 拒发：dist/%s 缺失（先跑 ./build.sh apk）\n' "$f" >&2; fail=1; }
done
[[ "$fail" -eq 0 ]] || exit 1

# ── 发布动作 ─────────────────────────────────────────────────
if [[ "$DRY_RUN" == true ]]; then
    printf '[dry-run] 守卫通过。将执行：tag %s 强指 %s HEAD → push main+tag → GitHub Release（standalone+client APK + sha256 + 发版说明正文）。\n' "$TAG" "$branch"
    exit 0
fi

git tag -f "$TAG"
git push -f "$GITHUB_REMOTE" "$TAG"
git push "$GITHUB_REMOTE" "$branch"

NOTES="$ROOT/docs/releases/$TAG.md"
if gh release view "$TAG" -R "$GITHUB_OWNER_REPO" >/dev/null 2>&1; then
    gh release edit "$TAG" -R "$GITHUB_OWNER_REPO" --title "math-graph $TAG · 首个公开版本" --notes-file "$NOTES"
    gh release upload "$TAG" -R "$GITHUB_OWNER_REPO" --clobber \
        "$ROOT/dist/math-graph-${TAG}-standalone.apk" \
        "$ROOT/dist/math-graph-${TAG}-standalone.apk.sha256" \
        "$ROOT/dist/math-graph-${TAG}-client.apk" \
        "$ROOT/dist/math-graph-${TAG}-client.apk.sha256"
else
    gh release create "$TAG" -R "$GITHUB_OWNER_REPO" \
        --title "math-graph $TAG · 首个公开版本" \
        --notes-file "$NOTES" \
        "$ROOT/dist/math-graph-${TAG}-standalone.apk" \
        "$ROOT/dist/math-graph-${TAG}-standalone.apk.sha256" \
        "$ROOT/dist/math-graph-${TAG}-client.apk" \
        "$ROOT/dist/math-graph-${TAG}-client.apk.sha256"
fi

printf '\n✅ 发布完成：https://github.com/%s/releases/tag/%s\n' "$GITHUB_OWNER_REPO" "$TAG"
printf '   官网：https://math.sourceastra.com\n'
