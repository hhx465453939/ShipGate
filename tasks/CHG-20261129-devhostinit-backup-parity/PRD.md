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

# PRD — dev-host-init 与源仓功能对齐（备份自清理 + 重复行修复）

## 1. 背景（有据可查）

`/ai-spec init` 的实现权威版本已从 `<repo>/Claude_skill_pool\package\full-dev-脚手架`
迁移进 ShipGate（`CHG-20261126-skillpack-gates`）。迁移发生在 2026-11-26，但取的是源仓
**2026-10-22 提交之前**的快照，导致源仓后来修掉的两个真实缺陷没有进来。

| 事实 | 证据 |
|---|---|
| 源仓 dev-host-init 最后实质修复 | commit `813fa10`（2026-10-22）：`render-now 备份自清理 + PREFERENCES_SUMMARY 修完漏改镜像并去重复行` |
| ShipGate 移植时间 | commit `2026-11-27 feat(skillpack)`，晚于源仓修复 36 天，但内容更旧 |
| 缺陷 A：缺备份自清理 | 源仓 `render-now.py` 有 `_backup_keep()` + `prune_backups()`（4 处引用）；ShipGate 0 处 |
| 缺陷 A 实锤 | 本机 `~/.claude`、`~/.codex`、`~/.gemini`、`~/agent-reference` 下堆积 **9 份** `*.hostinit-bak.*` |
| 缺陷 B：重复行 | ShipGate `render-now.py` 把「完整问卷见 …此处为常驻摘要。」硬编码进 `PREFERENCES_SUMMARY`（2 处），而模板第 417 行已有 `> 完整问卷见 {{REFERENCE_DIR}}/…` |
| 缺陷 B 实锤 | 本机 `~/.claude/CLAUDE.md` 与 `~/AGENTS.md` 中「完整问卷见」各出现 **3 次**，其中两行是同一语义连写（旧摘要行 + 模板对照行） |
| 移植契约漏检 | `CHG-20261126-skillpack-gates` AC-2 只比对「文件数 8=8」，未比对内容哈希/功能等价 |

### 1.1 危害

1. **备份无限堆积**：每次 `init` 都在 `$HOME` 留一份 `*.hostinit-bak.<ts>`，无上限。本机已积 9 份。
2. **产物含重复行**：生成的 `AGENTS.md`/`CLAUDE.md` 同一句「完整问卷见…」连说两遍，规则文档走向「越长越不被读」，稀释有效约束。
3. **权威版本声明落空**：用户已明确 ShipGate 是 `/ai-spec init` 的权威版本，功能比被取代的源仓还旧，等于倒退。

## 2. 目标与非目标

### 目标

- **G1** 移植备份自清理：`init` 写入后，同一目标的 `*.hostinit-bak.*` 只保留最近 N 份（默认 1，`HOSTINIT_BACKUP_KEEP` 可调），兼容历史三种命名格式。
- **G2** 修复重复行：`PREFERENCES_SUMMARY` 不再硬编码「完整问卷见…」，该句只由模板的 `{{REFERENCE_DIR}}` 行提供一次；同时按源仓去掉 `\n` 位置错配导致的空行。
- **G3** SKILL.md 同步：Phase 5 核心原则第 4 条与 Phase 6 第 1 条补「只保留最近 1 份，旧备份自动清理」。
- **G4** 清理本机已堆积的 9 份备份（移入隔离区，可回滚，不硬删）。
- **G5** 重新分发到各受管 harness，使部署副本与仓库源一致。

### 非目标

- 不移植源仓的纯风格差异：`import argparse, json, …` 单行合并（ShipGate 分行更清晰）、`f"\nuv python: "` 的无效 f 前缀（无占位符；ShipGate 现有写法反而正确）。
- 不移植源仓 `render-now.py` 的 `out, import_os = [], None`（`import_os` 仅赋值从未使用，死代码）。
- 不移植源仓 `tools-catalog.py` 的 `note = spec.get("note", "")`（赋值后从未 append 进输出，死代码；ShipGate 未抄反而干净）。
- 不移植源仓 `.codex/skills/dev-host-init/agents/openai.yaml`（codex 平台专属 UI 元数据；ShipGate 是单源整目录分发，塞入会污染 claude/gemini 的 skill 目录）。
- 不改 `/ai-spec init` 的流程、问卷项、模板正文、判定逻辑。
- 不改任何 Python 之外的分发逻辑。

## 3. 用户故事

1. 作为主人，我反复跑 `/ai-spec init` 时，不希望 `$HOME` 里堆满几十份 `hostinit-bak`；希望只有最近一份兜底。
2. 作为主人，我希望生成的 `AGENTS.md` 里「完整问卷见 preferences.md」只说一次，不是同一句连写两行。
3. 作为维护者，我希望 ShipGate 的 dev-host-init 比被封存的源仓**不旧**——它是唯一权威实现。

## 4. 依赖与风险

| 项 | 说明 |
|---|---|
| 依赖 | `skills/dev-host-init/scripts/render-now.py`、`skills/dev-host-init/SKILL.md`；分发器 `src/lib/skills.mjs`（整目录 `copyTree`，无改动） |
| 风险 1 | `prune_backups` 用 `os.remove` 删历史备份；`keep` 默认 1，`HOSTINIT_BACKUP_KEEP=0` 会删光当前目标的所有备份（只剩新写入的文件）——这是显式可调开关，不静默 |
| 风险 2 | 清理本机 9 份备份若硬删不可逆；本 CHG 采用「移入 `~/.config/shipgate/backups/residue-*/`」保留可回滚 |
| 风险 3 | 重新分发靠 hash 漂移检测；若部署副本被手工改过，`sourceTreeDrift` 会触发重写（有 `backupOnce` 兜底） |
| 回滚 | `git revert` 两个文件；本机备份从隔离区移回即可 |

## 5. 成功指标

- 连续模拟两次写入同一目标 → 备份份数恒为 1（`HOSTINIT_BACKUP_KEEP` 未设时）。
- 渲染产物中「完整问卷见」出现次数 = 2（模板触发表散文 1 处 + `>` 对照行 1 处），不再有硬编码摘要行那第 3 处。
- 本机隔离区收纳全部 9 份旧备份，原目录 0 份堆积。
- `node --test test/*.test.mjs` 0 失败；`node scripts/migrate-skillpack.mjs --check` 退出码 0；`shipgate spec check` 含本 CHG。
- 各受管 harness 部署副本的 `render-now.py` 与仓库源 sha256 一致。

## 6. Definition of Ready / Done

**DoR**：根因已用源仓 commit + 本机文件实证（§1）；改动文件范围锁定为 2 个 + 1 次本机清理；运行时零新依赖（仍纯 Python 标准库）。

**DoD**：三件套成立（`spec check` 过并含本 CHG）；两文件改完；本机备份清理完成；`node --test` / `migrate-skillpack --check` / `spec check` 全绿；重新 `install` 后部署副本与源一致；TRACEABILITY 每条 AC 填实测输出，不许预先勾选。
