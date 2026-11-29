---
change_id: CHG-20261129-devhostinit-backup-parity
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
extends: CHG-20261126-skillpack-gates
approved_by: maintainer
approved_at: 2026-11-29
---

# SPEC — dev-host-init 功能对齐：备份自清理 + 重复行修复

## 1. 上下文与既有接口

沿用：`skills/dev-host-init/scripts/render-now.py`（渲染与写盘主脚本）、
`skills/dev-host-init/templates/host-injection.template.md`（**不改**，第 417 行 `> 完整问卷见 {{REFERENCE_DIR}}/…` 保持不变）、
`src/lib/skills.mjs#installSkills`（整目录 `copyTree` + `hashTree` 漂移检测，**不改**）。

本 CHG 只改「写入函数 `w()` 是否自清理备份」「`PREFERENCES_SUMMARY` 是否重复输出同一句」，
**渲染内容、问卷流程、模板正文、门控判定、分发逻辑一行不动**。

### 1.1 基线（2026-11-29，本机 Windows / Python 3.13）

```
$ grep -c prune_backups skills/dev-host-init/scripts/render-now.py            → 0
$ grep -c "完整问卷见 agent-reference/preferences.md" skills/…/render-now.py   → 2   ← 硬编码进摘要
$ grep -c "完整问卷见" skills/dev-host-init/templates/host-injection.template.md → 2   ← 模板已有对照行
$ grep -c "完整问卷见" ~/.claude/CLAUDE.md                                      → 3   ← 摘要行+对照行+触发表散文
$ find ~ -maxdepth 3 -name '*.hostinit-bak.*' | wc -l                         → 9   ← 无自清理的证据
```

源仓对照（`<repo>/Claude_skill_pool\package\full-dev-脚手架\.claude\skills\dev-host-init`，commit `813fa10`）：
`prune_backups` 4 处引用；`完整问卷见 agent-reference/…` 硬编码 0 处。

## 2. 设计

### 2.1 `render-now.py`：新增备份保留常量与清理函数

在 `w()` 之前插入（位置对齐源仓，便于日后 diff）：

```python
def _backup_keep():
    """hostinit 备份保留份数（默认 1；环境变量 HOSTINIT_BACKUP_KEEP 可调）。"""
    try:
        return max(0, int(os.environ.get("HOSTINIT_BACKUP_KEEP", "1")))
    except ValueError:
        return 1

def prune_backups(path, keep=None):
    """只保留最近 keep 份 hostinit 备份，其余删除；兼容历史三种命名格式。"""
    import glob as _glob
    if keep is None:
        keep = _backup_keep()
    found = set()
    for pat in (f"{path}.hostinit-bak.*", f"{path}.hostinit-bak-*", f"{path}.hostinit-*.bak"):
        found.update(_glob.glob(pat))
    if len(found) <= keep:
        return
    ordered = sorted(found, key=lambda f: (os.path.getmtime(f), f), reverse=True)
    for old in ordered[keep:]:
        try:
            os.remove(old)
            print(f"[清旧] {old}")
        except OSError as e:
            print(f"[清旧失败] {old}: {e}")
```

### 2.2 `render-now.py`：`w()` 备份后触发清理

```python
def w(path, text, backup=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if backup and os.path.exists(path):
        ts = __import__("time").strftime("%Y%m%d%H%M%S")
        os.rename(path, f"{path}.hostinit-bak.{ts}")
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    print(f"[写] {path}  ({len(text)} 字符)")
    if backup:
        prune_backups(path)          # 新增：写完立刻清理，failure 不阻断写盘
```

### 2.3 `render-now.py`：`PREFERENCES_SUMMARY` 去重复行 + 修 `\n` 位置

按源仓实现对齐（外层 `if aliases` 已足够，删内层死判断；末尾不再硬编码「完整问卷见…」；
`\n` 移到「问卷补充」之前，避免与模板换行叠加出空行）：

```python
if aliases:
    values["PREFERENCES_SUMMARY"] = (
        "主力语言：Python + Node.js/TypeScript + R（生信出图）；Bash/批处理辅助。\n"
        "包管理器：Node 用 pnpm(>npm>bun)、Python 用 uv(>conda>pip)、R 用 renv/conda。\n"
        "领域路线图：开发/全栈、量化金融、科研、Data Science、生命科学/生信、可视化美术设计。\n"
        "日常任务：开发/调试/文档/调研/上线运维、生信分析（Seurat/Bioc/R 出图）。\n"
        + f"远程跳板别名（~/.ssh/config 解析）：{', '.join(aliases[:6])}。\n"
        + f"路径约定：开发 {DEV_ROOT}、学术 ~/R、MCP server 开发 {DEV_ROOT} 或 ~/mcp。"
        + (f"\n问卷补充：{prefs_extra}" if prefs_extra else ""))
else:
    values["PREFERENCES_SUMMARY"] = (
        "主力语言：Python + Node.js/TypeScript + R（生信出图）；Bash/批处理辅助。\n"
        "包管理器：Node 用 pnpm(>npm>bun)、Python 用 uv(>conda>pip)、R 用 renv/conda。\n"
        "领域路线图：开发/全栈、量化金融、科研、Data Science、生命科学/生信、可视化美术设计。\n"
        "日常任务：开发/调试/文档/调研/上线运维、生信分析（Seurat/Bioc/R 出图）。\n"
        f"路径约定：开发 {DEV_ROOT}、学术 ~/R、MCP server 开发 {DEV_ROOT} 或 ~/mcp。"
        + (f"\n问卷补充：{prefs_extra}" if prefs_extra else ""))
```

「完整问卷见」由模板第 417 行 `> 完整问卷见 {{REFERENCE_DIR}}/preferences.md，此处为常驻摘要。` 唯一提供
（`{{REFERENCE_DIR}}` 能自适应全局/项目级路径）。

### 2.4 `SKILL.md`：补两处备份保留说明

- §核心原则 4. 改为：`… 再写入（只保留最近 1 份，旧备份自动清理）；增量模式按「分层增量」规则处理（见 Phase 6）`
- §Phase 6 第 1 条改为：`目标文件已存在 → 备份为 <原名>.hostinit-bak.<YYYYmmddHHMMSS> 再写入（同一目标只保留最近 1 份，旧备份自动清理；HOSTINIT_BACKUP_KEEP=N 可调整）`

### 2.5 本机备份清理（隔离，不硬删）

把 `find $HOME -maxdepth 3 -name '*.hostinit-bak.*'` 命中的全部 9 份移入
`~/.config/shipgate/backups/residue-devhostinit-20261129/`，保留目录结构；原位置归零。

## 3. 里程碑 → 独占文件

| M | 文件 | 改动 |
|---|---|---|
| M1 | `tasks/CHG-20261129-devhostinit-backup-parity/{PRD,SPEC,TRACEABILITY}.md` | 立契约 |
| M2 | `skills/dev-host-init/scripts/render-now.py` | `_backup_keep` + `prune_backups` + `w()` 调用 + 摘要去重 |
| M3 | `skills/dev-host-init/SKILL.md` | 两处备份保留说明 |
| M4 | 本机 `~/.claude`、`~/.codex`、`~/.gemini`、`~/agent-reference` | 9 份旧备份移入隔离区 |
| M5 | 分发 | `node bin/shipgate.mjs install --yes` 刷新部署副本 |

## 4. 验收判据（AC）

- **AC-1** `node bin/shipgate.mjs spec check` 退出码 0，输出含 `CHG-20261129-devhostinit-backup-parity`。
- **AC-2** `node --test test/*.test.mjs` 失败 0；`node scripts/migrate-skillpack.mjs --check` 退出码 0。
- **AC-3** `python -m py_compile skills/dev-host-init/scripts/render-now.py` 退出码 0（语法有效）。
- **AC-4** `grep -c prune_backups skills/dev-host-init/scripts/render-now.py` ≥ 2（定义 + 调用）。
- **AC-5** 备份自清理行为：在临时目录连续构造 3 次同目标写入（调 `w(..., backup=True)` ×3），
  断言 `*.hostinit-bak.*` 份数恒为 1；设 `HOSTINIT_BACKUP_KEEP=2` 后重新构造 3 次，断言份数为 2。
- **AC-6** 重复行消除：`grep -c "完整问卷见 agent-reference/preferences.md" skills/…/render-now.py` == 0；
  隔离目录内渲染一次（不写真实 `$HOME`），产物中「完整问卷见」出现次数 ≤ 2 且不含「连写两行同一句」。
- **AC-7** `SKILL.md` 含「只保留最近 1 份」与「HOSTINIT_BACKUP_KEEP」两个新短语。
- **AC-8** 本机清理：`find $HOME -maxdepth 3 -name '*.hostinit-bak.*' | wc -l` == 0；
  隔离区文件计数 == 清理前计数（9）。
- **AC-9** 分发一致：各受管 harness 的 `render-now.py` sha256 与 `skills/dev-host-init/scripts/render-now.py` 相同。
- **AC-10** `shipgate doctor` 产物一致性仍为 `✔ 8 个 harness 的产物与 manifest 一致`。

## 5. 回滚

- `git revert <commit>` 恢复两个文件；`prune_backups` 是纯新增函数，删除即回旧行为。
- 本机 9 份备份在 `~/.config/shipgate/backups/residue-devhostinit-20261129/`，按原路径移回即可。
- 分发回滚：改回源文件后 `node bin/shipgate.mjs install --yes` 会按 hash 漂移重写部署副本。
