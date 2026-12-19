#!/usr/bin/env bash
# 发版说明单一事实源同步：docs/releases/<vX.Y.Z>.md → CHANGELOG.md + desktop/server.py 关于页更新卡（APP_INFO.release_notes）。
#
#   ./release_sync.sh vX.Y.Z
#
# 解析规则（发布说明文件）：
#   `## 节名` + 其下的 `- 条目`（`## 下载` 与 `## V2 预告` 之后不再收）；发布日期取 `> 发布日期：…`。
# 派生目标：
#   1. CHANGELOG.md 整体重写为按版本 ascending 排列的全部发版说明
#   2. desktop/server.py 中 APP_INFO 的 "release_notes": [...] 块整体重写（关于页更新卡数据源）
# 幂等：同内容重复执行不产生变化。流程：改发版说明 → 本脚本 → 提交 → ./publish.sh。

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
RAW="${1:-}"
[[ "$RAW" =~ ^v?[0-9]+\.[0-9]+\.[0-9]+([-._a-zA-Z0-9]*)$ ]] || { printf '用法: %s vX.Y.Z\n' "${BASH_SOURCE[0]}" >&2; exit 1; }
TAG="${RAW#v}"; VERSION="${RAW#v}"
NOTES="$ROOT/docs/releases/${RAW}.md"
[[ -f "$NOTES" ]] || { printf '错误: 找不到 %s\n' "$NOTES" >&2; exit 1; }

export NOTES ROOT RAW VERSION TAG

python3 <<'PY'
import json, os, re, sys
from pathlib import Path

root = Path(os.environ["ROOT"])
raw = os.environ["RAW"]
version = os.environ["VERSION"]
notes = Path(os.environ["NOTES"]).read_text(encoding="utf-8")

STOP_SECTIONS = {"下载", "V2 预告", "历史版本"}
date_m = re.search(r"^>\s*发布日期：([0-9-]+)", notes, re.M)
date = date_m.group(1) if date_m else ""
title_m = re.search(r"^#\s*math-graph\s+v[0-9.]+\s*[—-]\s*(.+)$", notes, re.M)
title_suffix = title_m.group(1).strip() if title_m else ""

sections = []
cur = None
for line in notes.split("\n"):
    if line.startswith("## "):
        t = line[3:].strip()
        if t in STOP_SECTIONS:
            cur = None
            continue
        cur = (t, [])
        sections.append(cur)
    elif line.startswith("- ") and cur:
        cur[1].append(line[2:].strip())
sections = [(t, items) for t, items in sections if items]
if not sections:
    sys.exit("错误: 发版说明中未解析到任何 `## 节 + - 条目` 内容")

items = []
for t, its in sections:
    for it in its:
        items.append(f"{t}：{it}")

# ---- 1) desktop/server.py APP_INFO.release_notes 块重写 ----
srv = root / "desktop" / "server.py"
s = srv.read_text(encoding="utf8")
block_obj = {"title": f"v{version}（{date}）· {title_suffix}".strip(),
             "items": items}
dumped = json.dumps(block_obj, ensure_ascii=False, indent=4)
indented = "\n".join(("    " + ln if ln.strip() else ln) for ln in dumped.split("\n"))
new_block = f'    "release_notes": [\n{indented}\n    ],\n}}'
s2, n = re.subn(r'"release_notes": \[.*?\],\n\}', new_block, s, count=1, flags=re.S)
if n != 1:
    sys.exit("错误: 未能在 desktop/server.py 中定位 release_notes 块")
if s2 != s:
    srv.write_text(s2, encoding="utf8")
    print(f"  -> 已重写 desktop/server.py 关于页更新卡（{len(items)} 条）")

# ---- 2) CHANGELOG.md 全量重建（按版本 ascending）----
def vkey(p):
    m = re.match(r"v(\d+)\.(\d+)\.(\d+)\.md", p.name)
    return tuple(map(int, m.groups())) if m else (0, 0, 0)

rows = []
for p in sorted((root / "docs" / "releases").glob("v*.md"), key=vkey):
    txt = p.read_text(encoding="utf8")
    d = re.search(r"^>\s*发布日期：([0-9-]+)", txt, re.M)
    rows.append((vkey(p), p.name, d.group(1) if d else "", txt))

cl_lines = ["# 更新日志", ""]
for _, name, date_, txt in rows:
    title_line = next((l for l in txt.split("\n") if l.startswith("# ")), "").lstrip("# ").strip()
    dm = re.search(r"^>\s*发布日期：([0-9-]+)", txt, re.M)
    cl_lines.append(f"## {name.replace('v', 'v', 1)}（{dm.group(1) if dm else date_}） — {title_line.split('—')[-1].strip() if '—' in title_line else title_line}")
    cur = None
    for line in txt.split("\n"):
        if line.startswith("## "):
            t = line[3:].strip()
            if t in STOP_SECTIONS:
                cur = None
                continue
            cur = t
            cl_lines.append(f"### {t}")
        elif line.startswith("- ") and cur:
            cl_lines.append(f"- {line[2:].strip()}")
    cl_lines.append("")

(root / "CHANGELOG.md").write_text("\n".join(cl_lines), encoding="utf8")
print(f"  -> 已重写 CHANGELOG.md（{len(rows)} 个版本）")
print("同步完成 ✓ 接下来:提交 → ./build.sh apk → ./publish.sh " + raw)
PY
