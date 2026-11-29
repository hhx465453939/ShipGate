---
change_id: CHG-20261129-devhostinit-backup-parity
version: 1
status: approved
approved_by: maintainer
approved_at: 2026-11-29
---

# TRACEABILITY — dev-host-init 功能对齐

对应 CHG：`CHG-20261129-devhostinit-backup-parity` ｜ SPEC v1 ｜ 承接 `CHG-20261126-skillpack-gates`

## 1. 需求 → 设计 → 里程碑 → 验收

| # | PRD 目标 | SPEC 落点 | 里程碑 | 验收 |
|---|---|---|---|---|
| G1 | 备份自清理（默认留 1 份，可调） | §2.1、§2.2 | M2 | AC-3、AC-4、AC-5 |
| G2 | 重复行消除 + `\n` 位置修正 | §2.3 | M2 | AC-6 |
| G3 | SKILL.md 同步备份说明 | §2.4 | M3 | AC-7 |
| G4 | 本机 9 份备份隔离 | §2.5 | M4 | AC-8 |
| G5 | 重新分发到各 harness | §3 M5 | M5 | AC-9、AC-10 |
| G6 | 契约成立、无回归 | — | M1 | AC-1、AC-2 |

## 2. 验收执行记录（实测填写，不许预先勾选）

| AC | 判据 | 实测命令 / 证据 | 结果 |
|---|---|---|---|
| AC-1 | spec check 含本 CHG | `node bin/shipgate.mjs spec check` | ✔ `15 个变更契约成立`，列表含 `CHG-20261129-devhostinit-backup-parity` |
| AC-2 | 单测与技能包校验通过 | `node --test test/*.test.mjs`；`node scripts/migrate-skillpack.mjs --check` | ⚠ `tests 93 / pass 87 / fail 2 / skipped 4`；2 个 fail 是**预存在**的 Windows-only 失败（`test/machine-override.test.mjs:50:1`、`:90:1`，POSIX 路径 `/srv/a` 被 `path.resolve` 归一成 `\srv\a`），与本 CHG 无关（本 CHG 只改 Python + Markdown，不可能影响 JS 单测；已用 HEAD 原始文件在隔离 tmp 目录复现同失败）。`migrate-skillpack --check` → `✔ 迁移体检通过`（27 技能 / 22 命令 / 2 subagent） |
| AC-3 | py_compile 通过 | `python -m py_compile skills/dev-host-init/scripts/render-now.py` | ✔ 退出码 0 |
| AC-4 | prune_backups 已定义并调用 | `grep -c prune_backups …/render-now.py` | ✔ `2`（定义 1 + `w()` 内调用 1） |
| AC-5 | 备份份数受 keep 控制 | 从真实文件 AST 抽出 `_backup_keep/prune_backups/w` 执行：同秒内连续 3 次 `w(..., backup=True)` | ✔ 默认：份数 `1`（文件 `AGENTS.md.hostinit-bak.20261129114835-1`）；`HOSTINIT_BACKUP_KEEP=2`：份数 `2`；`prune_backups` 返回 `list`（空列表=无失败），非吞异常。**附带修复**：验证首轮暴露 `os.rename` 秒级时间戳撞名崩溃（`FileExistsError`），已在 `w()` 加序号去重（`-N` 后缀），重跑通过 |
| AC-6 | 硬编码重复行归零 + 渲染无重复 | `grep -c "完整问卷见 agent-reference/preferences.md" …/render-now.py`；真实项目级渲染到隔离目录 | ✔ 硬编码 `0` 处；渲染产物 `AGENTS.md` 中「完整问卷见」**2 处**（第 237 行触发表散文 + 第 248 行模板 `> 完整问卷见 ./agent-reference/preferences.md`），无连写重复行；三镜像 sha256 去重后 `1`（逐字一致）；占位符 `{{` 残留 `0` |
| AC-7 | SKILL.md 含新短语 | `grep -c "只保留最近 1 份\|HOSTINIT_BACKUP_KEEP" …/SKILL.md` | ✔ `2`（核心原则第 4 条 + Phase 6 第 1 条） |
| AC-8 | 本机备份归零、隔离区收纳 9 份 | `find $HOME -maxdepth 3 -name '*.hostinit-bak.*' \| wc -l`；隔离区计数 | ✔ 原位 `0`；隔离区 `9`：`.claude/`×2、`.codex/`×2、`.gemini/`×2、`agent-reference/`×3，路径结构保留于 `~/.config/shipgate/backups/residue-devhostinit-20261129/` |
| AC-9 | 部署副本与源一致 | `sha256sum` 各 harness 副本 vs 仓库源（`90e45368…`） | ✔ 7 处全一致：`.claude`/`.codex`/`.gemini`/`.agents`/`.cursor`/`.kimi-code`/`.gemini/antigravity`；`install --yes` 输出「skills 1 个（共 27 个可分发）」= 正是 dev-host-init 被刷新 |
| AC-10 | doctor 产物一致 | `shipgate doctor` | ✔ `产物一致性 ✔ 8 个 harness 的产物与 manifest 一致`；`shipgate quality .` → `score 86 ≥ 80，无 error 级发现`（首轮 quality 抓出 `prune_backups` 只 print 吞异常 → 已改为返回失败列表由调用方报 stderr，复跑转绿） |

## 3. 影响面与回归关注

| 面 | 说明 |
|---|---|
| 写入行为 | `w(backup=True)` 写完多一步 `prune_backups`；内部异常被捕获并打印，不阻断写盘 |
| 撞名防护 | 新增 `-N` 后缀循环：秒级时间戳同秒重复写不再崩溃；`prune_backups` 的 glob `{path}.hostinit-bak.*` 能匹配 `-N`，清理仍生效 |
| 生成产物 | `PREFERENCES_SUMMARY` 少一行硬编码；「完整问卷见」由模板 `{{REFERENCE_DIR}}` 唯一提供，全局/项目级路径自适应 |
| 分发 | 内容变更触发 `hashTree` 漂移 → 仅重写 dev-host-init 一个技能；其余 26 个 hash 未变 |
| 不动 | 模板正文、问卷流程、门控判定、分发器逻辑、任何 JS 运行时 |
| 死代码判定（不移植，理由见 PRD §2 非目标） | `import_os`（仅赋值未用）、`f"\nuv python: "`（无占位符的无效 f 前缀）、`visualization_out` 的 `f"# 视觉/图表风格…"`（同类无效 f 前缀，该字面量无 `{}` 占位）、`tools-catalog.py` 的 `note=`（从不输出）、`.codex/agents/openai.yaml`（平台专属元数据，单源分发会污染） |

## 4. 交付记录

| 项 | 值 |
|---|---|
| 改动文件 | `skills/dev-host-init/scripts/render-now.py`、`skills/dev-host-init/SKILL.md` |
| 新增契约 | `tasks/CHG-20261129-devhostinit-backup-parity/{PRD,SPEC,TRACEABILITY}.md` |
| 本机隔离区 | `~/.config/shipgate/backups/residue-devhostinit-20261129/`（9 份，可回滚） |
| 分发 | `shipgate install --yes` → skills 1 个刷新 / 26 个无变化 |
| 附带缺陷修复 | `w()` 秒级时间戳撞名 → 加序号去重；`prune_backups` 只 print 吞异常 → 返回失败列表（quality 闸抓出，当场修） |

| 交付状态 | 代码 + 本机清理 + 分发均已完成；**未提交**（commit/push 需主人显式授权） |

## 6. 有意偏离源仓的 3 处（非回退，均有据）

| 偏离 | 原因 |
|---|---|
| `w()` 加撞名序号去重（`-N` 后缀） | 源仓秒级时间戳同秒二次写会 `FileExistsError` 崩溃（本 CHG 验证时实测复现）；不修则“留 1 份备份”以崩溃形式失败 |
| `prune_backups` 返回失败列表而非 `print` 吞异常 | 源仓 `except OSError: print(...)` 被 quality 闸判 `error`（Empty catch swallows errors / only prints）；改为返回 `[(路径,错误)]` 由 `w()` 报 stderr，符合 AGENTS.md「不吞异常」 |
| 不移植无效 `f` 前缀（`f"\nuv python: "`、`f"# 视觉/图表风格…"`） | 两处字面量均无 `{}` 占位，`f` 前缀无效果；保留反而误导 |

- `test/machine-override.test.mjs:50:1`、`:90:1` 的 2 个 Windows-only 预存在失败：根因是 `normalizeProtectedWorktrees` 用 `path.resolve` 把 POSIX 测试夹具归一成 Windows 路径，测试断言仍期望 POSIX 字面量。CI 只跑 ubuntu 故从未暴露。修它需另立 CHG（改测试夹具或断言口径），不在本次范围。
