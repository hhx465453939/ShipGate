---
change_id: CHG-20261129-public-repo-desensitization
version: 1
status: approved
approved_by: maintainer
approved_at: 2026-11-29
---

# TRACEABILITY — 公开仓库脱敏

对应 CHG：`CHG-20261129-public-repo-desensitization` ｜ SPEC v1 ｜ 承接 `CHG-20261129-loop-engine-context-memory`

## 1. 需求 → 设计 → 文件 → 验收

| # | PRD 目标 | SPEC 落点 | 交付文件 | 验收 |
|---|---|---|---|---|
| G1 | 当前树零命中 | §3、§4 | `scripts/check-sensitive.mjs`、`src/lib/sensitive.mjs`、逐文件清理 | AC-1、AC-5 |
| G2 | 历史零命中 | §5.3、§5.4 | 临时克隆 orphan 历史 | AC-7 |
| G3 | 去硬编码路径 | §4 | `scripts/migrate-skillpack.mjs`、文档示例 | AC-5、AC-6 |
| G4 | 提交元数据脱敏 | §5.3 | 中性作者身份 | AC-7 |
| G5 | 远端清理与发布 | §5.5、§5.6 | 旧 tag 删除、`v0.3.0` | AC-8 |
| G6 | 防回归 | §3、§4 | `package.json` scripts、CI、AGENTS | AC-2、AC-4 |

## 2. 验收执行记录（实测，2026-11-29）

| AC | 判据 | 实测命令 / 证据 | 结果 |
|---|---|---|---|
| AC-1 | 扫描器退出码与输出形态 | `node scripts/check-sensitive.mjs`；`test/sensitive.test.mjs` 的临时 git 仓用例 | ✔ 干净退 0；临时仓注入样本退 1，输出仅 `file:line:rule`（不回显内容） |
| AC-2 | 扫描器单测 | `node --test test/sensitive.test.mjs` | ✔ `tests 5 / pass 5 / fail 0`：分类命中、允许形态不误报、自身源码不触发、临时仓 worktree+history 命中、仓库当前干净 |
| AC-3 | 全量测试与技能包体检 | `node --test test/*.test.mjs`；`node scripts/migrate-skillpack.mjs --check` | ✔ `tests 118 / pass 114 / fail 0 / skipped 4`（4 个为既有平台门控）；`技能目录 31 个（26 full-dev + 5 shipgate）；命令 24；subagent 2` + `✔ 迁移体检通过` |
| AC-4 | 契约闸 | `node bin/shipgate.mjs spec check` | ✔ `17 个变更契约成立`，含本 CHG |
| AC-5 | 当前树零命中 | `node scripts/check-sensitive.mjs` | ✔ `216 files，0 命中`；真实 Windows 家目录、`/home/<真实名>`、私有卷、本机开发盘、审批 ID、handle、个人邮箱全部清零 |
| AC-6 | migrate 缺源显式报错 | `node scripts/migrate-skillpack.mjs --apply`（无 `--src`） | ✔ 退出码 2，输出「缺少源目录：--apply 需要 --src <dir>（技能包的 .claude 目录）或环境变量 SKILLPACK_SRC。」；`--check` 仍通过 |
| AC-7 | 历史与作者脱敏 | 本地与发布克隆内 `node scripts/check-sensitive.mjs --all-history`；`git log --format='%ae'` | ✔ 本地 `2 commits，0 命中`（`0328327` 根提交 + `4813f4d` 验收记录）；发布克隆根提交同验 0 命中；作者=提交者=`ShipGate Maintainers <noreply@example.com>`；`git rev-list --all` 仅 2（旧 tag 本地/远端均已删） |
| AC-8 | 远端与 npm | `git push --force`；`git ls-remote --tags`；`gh run list`；`npm view` / registry HTTP | ✔ 远端已脱敏：强推 `3d9f6b1 → 0328327`；旧 tag `v0.2.1`/`v0.2.2` 已删；`v0.3.0` 已推；CI `46234530603` success、release `46234552574` success，publish 日志 `+ shipgate-cli@0.3.0`（147 files / 381 kB）。初查 registry 404 属发布处理延迟；复测 `registry.npmjs.org/shipgate-cli/0.3.0` → **HTTP 200**，`dist-tags.latest = 0.3.0` |
| AC-9 | 质量闸 | `node bin/shipgate.mjs quality .` | ✔ `score 88 ≥ 80，无 error 级发现` |

## 3. 影响面

| 面 | 说明 |
|---|---|
| 功能 | 零变化：只改文档字面量、测试夹具、migrate 默认源与发布元数据 |
| 并行工作区 | `skills/dev-host-init/**` 的未提交改动属于并行 CHG，本 CHG 未提交；该文件里的 1 处本机路径在发布克隆中单独替换（`<backup-dir>/` → `<repo>/`），本地工作区保留并行 agent 的编辑 |
| 历史 | 远端/本地 `main` 都已是单个脱敏根提交 `0328327`；本地旧 29 个提交已通过 `--soft` 迁移 + `gc --prune=now` 从引用链上移除 |
| npm | 只发布 `0.3.0`；旧版本 deprecate 需登录凭据，本机 `npm whoami` 未登录 → 待主人执行；未做 unpublish（72h 策略 + 依赖风险） |
| 扫描器 | 规则用片段拼接，源码不触发自身规则；输出不回显命中内容；历史规则对允许占位（`<user>`/`/mnt/dev/xxx`/`<repo>`）逐行放行 |

## 4. 真机/远端执行记录

| 项 | 值 |
|---|---|
| 备份 bundle | `<backup-dir>/shipgate-pre-scrub.bundle`（678 KB，**含旧敏感历史**，确认新仓库无误后删除） |
| 远端强推 | 两次：`3d9f6b1 → 0328327`（脱敏根提交）、`e072989 → 4813f4d`（修回被索引带回的未脱敏文件）；最终 `main = 4813f4d` |
| 旧 tag 删除 | `- [deleted] v0.2.1`、`- [deleted] v0.2.2`；`git ls-remote --tags` 仅剩 `v0.3.0` |
| `v0.3.0` 发布 | tag `0328327`；CI `46234530603` success；release `46234552574` success；npm publish 打印 `+ shipgate-cli@0.3.0`；registry 复测 `0.3.0 → HTTP 200`，`latest = 0.3.0`（初查 404 为发布处理/传播延迟） |
| npm 旧版本 deprecate | 未执行（本机未登录）：`npm deprecate shipgate-cli@0.2.1 "脱敏重发，请升级 0.3.0"`、`npm deprecate shipgate-cli@0.2.2 "同上"` |
| 踩坑记录 | `git reset --soft` **不重置索引**，会把并行分支的未脱敏文件带进下一次提交；正确做法是 `reset --mixed` 后再只 `git add` 目标文件。该问题已修复并强推覆盖 |
| 本地工作区 | `git reset --soft origin/main` 后 HEAD = `0328327`（1 个提交），并行 agent 的未提交改动原样保留；本地旧对象已 gc 清理 |
| 恢复命令（备用） | 远端回滚：`git bundle unbundle <backup-dir>/shipgate-pre-scrub.bundle` 后 `git push --force` 对应 ref（需主人授权） |
