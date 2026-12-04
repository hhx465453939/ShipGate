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

# PRD — subagent 补 frontmatter `name`（Claude Code 没有注册随包分发的 2 个 agent）

## 1. 背景（有据可查）

`agents/*.md` 随 `CHG-20261126-skillpack-gates` 从私有技能包迁入，和 `skills/`、`commands/` 一起分发给 Claude Code（落到 `~/.claude/agents/`）。
两个文件的 frontmatter 都只有一行 `description`，没有 `name`。

| 事实 | 证据 |
|---|---|
| 加载器的要求 | Claude Code 文档 sub-agents「Frontmatter reference」：`Only name and description are required`，字段表里 `name` 的 Required 为 Yes（`https://code.claude.com/docs/en/sub-agents`） |
| 文件现状 | `agents/context-builder.md`、`agents/debug-executor.md` 的 frontmatter 各只有 1 行 `description:` |
| 实测未注册 | Claude Code 2.1.336 会话内派发 `Agent(subagent_type: 'context-builder')` → `Agent type 'context-builder' not found`；`debug-executor` 同样 |
| 安装器照报成功 | `shipgate install --harness claude` 输出 `agents 2 个`；`shipgate doctor`、`shipgate status --strict` 均退出码 0 |
| 体检漏检 | `node scripts/migrate-skillpack.mjs --check` 输出 `subagent 2` 与 `✔ 迁移体检通过`：对 `agents/` 只查「目录非空」，frontmatter 校验只覆盖 `skills/` |
| 缺陷从哪来 | `migrate-skillpack.mjs` 里 `copyFromSource()` 对 `agents/` 只做整目录复制，`fixFrontmatter()` 只遍历 `skills/`：agent 文件从头到尾没有人补 `name` |

### 1.1 危害

1. **静默失效**：2 个 subagent 被复制到每个 Claude Code 用户的 `~/.claude/agents/`，却一个都没被注册；按名字派发时直接 not found。
2. **造假绿**：安装日志、`doctor`、`status --strict` 都报成功，没有任何一道闸能发现。
3. **再迁移就复发**：`--apply` 从源包重拷 `agents/` 时缺陷原样回来，体检也不拦。

## 2. 目标与非目标

### 目标

- **G1** 两个 agent 文件补上 frontmatter `name`（与文件名一致），Claude Code 能注册并派发。
- **G2** 体检补位：`migrate-skillpack.mjs --check` 对每个 `agents/*.md` 跑与 skill 相同的 frontmatter 校验；`--apply` 给缺字段的 agent 自动补齐。
- **G3** 回归测试锁住两件事：分发内容里每个 agent 都带 `name` 与 `description`；体检脚本对缺 `name` 的 agent 必须报错。
- **G4** 约束入文：`AGENTS.md` 硬约束表与 `docs/HARNESS.md` 写明 agent 的 frontmatter 要求。
- **G5** 以补丁版本 0.4.1 发布到 npm：用户 `npm i -g shipgate-cli@0.4.1` 后重新 `install`，两个 agent 生效。

### 非目标

- 不改安装器 `src/lib/skills.mjs`：缺陷在源头（体检 + 测试）拦截，不给安装路径加新的失败模式。
- 不改两个 agent 的正文与 `description`，不新增 agent。
- 不动 `commands/`、`skills/`。
- 不修 `docs/` 里与本缺陷无关的既有数字漂移（如「27 个 skill / 22 个 command」）。

## 3. 用户故事

1. 作为 Claude Code 用户，我装完 ShipGate 后希望 `context-builder`、`debug-executor` 真能被派发，而不是只出现在安装日志里。
2. 作为维护者，我希望再有 agent 缺 `name` 时，`--check` 和单测在 CI 就拦住，而不是发布后靠人发现。
3. 作为维护者，我希望重跑 `--apply` 不会把修好的 agent 冲回缺 `name` 的版本。

## 4. 依赖与风险

| 项 | 说明 |
|---|---|
| 依赖 | `agents/*.md`（已在 `package.json#files` 内）、`scripts/migrate-skillpack.mjs`、`test/skills.test.mjs` |
| 风险 1 | `--apply` 现在也会改写 `agents/`：只在缺 `name` / `description` 时写盘，齐全的文件不动；末尾照旧跑 `check()` |
| 风险 2 | 已安装的用户不会自动拿到修复：需 `npm i -g shipgate-cli@0.4.1` 后重新 `install`；`shipgate doctor` / `update --check` 会提示新版本 |
| 回滚 | `git revert` 本次提交；npm 侧不 unpublish，需要时 `npm deprecate` |

## 5. 成功指标

- 新增的 agent frontmatter 用例：修复前失败，修复后通过；全量单测 0 失败。
- 本机部署后，Claude Code 会话内按名字派发两个 agent 都能启动。
- 四条仓库检查（单测 / 体检 / 敏感扫描 / 契约闸）+ `quality` + `security` 全部退出码 0。
- npm 上 `shipgate-cli@0.4.1` 的 tarball 内，两个 agent 文件带 `name:`。

## 6. Definition of Ready / Done

**DoR**：根因用加载器文档 + 会话内实测 + 脚本源码实证（§1）；改动文件范围锁定（见 SPEC §3）；运行时零新依赖。

**DoD**：三件套成立（`spec check` 过并含本 CHG）；文件改完；四条检查 + quality + security 全绿；本机部署后两个 agent 可派发；`v0.4.1` 的 CI 与 release 工作流成功；TRACEABILITY 每条 AC 填实测输出，不许预先勾选。
