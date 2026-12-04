---
change_id: CHG-20261204-subagent-frontmatter-name
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
extends: CHG-20261126-skillpack-gates
approved_by: maintainer
approved_at: 2026-12-04
---

# SPEC — subagent frontmatter 补 `name` + 体检补位

## 1. 上下文与既有接口

沿用（**不改**）：`src/lib/skills.mjs#installAgents`（按 `agents/*.md` 逐文件复制并记 hash）、`src/harness/index.mjs`（claude 的 `agents: '~/.claude/agents'`）、两个 agent 的正文。

本 CHG 只改三件事：agent 文件的 frontmatter、迁移脚本对 agent 的体检与补齐、把这条约束写进约定文档。外加一次补丁发版。

### 1.1 基线（2026-12-04，Claude Code 2.1.336 / aislop 0.23.0）

```
$ sed -n '2p' agents/context-builder.md                        → description: 上下文构建专家 - …（无 name）
$ node scripts/migrate-skillpack.mjs --check                   → ✔ 迁移体检通过（漏检）
$ Agent(subagent_type: 'context-builder')                      → Agent type 'context-builder' not found
$ node bin/shipgate.mjs quality .                              → score 89 ≥ 80，无 error 级发现
```

## 2. 设计

### 2.1 `agents/*.md`：补 `name`

frontmatter 统一为 `name` 在前、`description` 在后，值取文件名（去 `.md`）：

```yaml
---
name: context-builder
description: <原文不变>
---
```

Claude Code 只按 frontmatter 的 `name` 注册 subagent，文件名不是回退，所以字段本身是修复；值取文件名，是为了让 `~/.claude/agents/` 里看到的和实际注册的名字一致。

### 2.2 `scripts/migrate-skillpack.mjs`：agent 与 skill 同等体检、同等补齐

- 「补齐单个文件的 frontmatter」抽成 `completeFrontmatter(file, name)`；`fixFrontmatter()` 对 `skills/<name>/SKILL.md` 传目录名，对 `agents/<name>.md` 传文件名。skill 路径的行为不变。
- `check()` 对每个 `agents/*.md` 跑既有的 `frontmatterIssue()`：无 frontmatter、缺 `name`、缺 `description`、`name` 非法都记为 `agents/<file>: <issue>`，退出码 1。

### 2.3 测试

- `test/skills.test.mjs`：遍历 `listAgentNames()`，断言每个文件的 frontmatter 含 `name:` 与 `description:`（与既有的 skill 用例同形）。
- `test/skillpack.test.mjs`（新增）：把脚本拷进临时目录当包根，用子进程跑 `--check` / `--apply`，断言「缺 `name` 的 agent 被报出且退出码 1」「`--apply` 给缺字段的 agent 补上文件名」。

### 2.4 约束入文与版本

- `AGENTS.md` 硬约束表新增一行：agent 的 `.md` 必须带 `name:` 与 `description:`。
- `docs/HARNESS.md`「装备清单」之后补一段 agent 的 frontmatter 要求。
- `package.json` 版本 `0.4.0` → `0.4.1`（补丁：只修缺陷 + 加体检，没有新功能）。

## 3. 里程碑 → 独占文件

| M | 文件 | 改动 |
|---|---|---|
| M1 | `tasks/CHG-20261204-subagent-frontmatter-name/{PRD,SPEC,TRACEABILITY}.md` | 立契约 |
| M2 | `agents/context-builder.md`、`agents/debug-executor.md` | frontmatter 补 `name` |
| M3 | `scripts/migrate-skillpack.mjs` | 抽 `completeFrontmatter`；`fixFrontmatter` 覆盖 agents；`check` 校验 agents |
| M4 | `test/skills.test.mjs`、`test/skillpack.test.mjs` | 回归测试 |
| M5 | `AGENTS.md`、`docs/HARNESS.md`、`package.json` | 约束入文 + 0.4.1 |
| M6 | 分发 | 本机 `npm pack` → 全局安装 → `shipgate install --harness claude` → 会话内派发验证 |
| M7 | 发布 | 推 `main` → CI → 推 `v0.4.1` → release 工作流发布 → npm 侧核对 |

## 4. 验收判据（AC）

- **AC-1** `node bin/shipgate.mjs spec check` 退出码 0，输出含 `CHG-20261204-subagent-frontmatter-name`。
- **AC-2** 修复前，`test/skills.test.mjs` 新增的 agent frontmatter 用例失败；修复后 `node --test test/*.test.mjs` 失败 0。
- **AC-3** 修复前，`node scripts/migrate-skillpack.mjs --check` 退出码 1 且输出 `agents/context-builder.md: missing-name`；修复后退出码 0。
- **AC-4** `node --test test/skillpack.test.mjs` 全过（`--check` 报出缺 `name` 的 agent；`--apply` 补齐）。
- **AC-5** `node scripts/check-sensitive.mjs` 退出码 0。
- **AC-6** `node bin/shipgate.mjs quality .` 退出码 0（aislop 0.23.0，与 CI 同版）。
- **AC-7** `node bin/shipgate.mjs security .` 退出码 0。
- **AC-8** 本机部署后：`sed -n '2p' ~/.claude/agents/{context-builder,debug-executor}.md` 均为 `name: <文件名>`；Claude Code 会话内 `Agent(subagent_type: 'context-builder')` 与 `'debug-executor'` 均能启动；`shipgate doctor` 退出码 0。
- **AC-9** 推送后 GitHub Actions `ci`（main）成功；推送 `v0.4.1` 后 `release` 成功；`npm view shipgate-cli@0.4.1 version` 输出 `0.4.1`，且该版本 tarball 内 `agents/*.md` 带 `name:`。
- **AC-10** `grep -c '^| agent 的' AGENTS.md` 输出 `1`；`grep -c 'frontmatter 必须带' docs/HARNESS.md` 输出 `1`。

## 5. 回滚

- `git revert <commit>` 恢复 2 个 agent 文件、脚本、测试、文档与版本号。
- 已装 0.4.1 的机器：`npm i -g shipgate-cli@0.4.0` 后 `shipgate install --harness claude`（hash 变化会重拷）。
- npm 侧不 unpublish；需要时 `npm deprecate shipgate-cli@0.4.1 "<原因>"`。
