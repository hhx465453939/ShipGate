---
change_id: CHG-20261204-subagent-frontmatter-name
version: 1
status: approved
approved_by: maintainer
approved_at: 2026-12-04
---

# TRACEABILITY — subagent frontmatter 补 `name`

对应 CHG：`CHG-20261204-subagent-frontmatter-name` ｜ SPEC v1 ｜ 承接 `CHG-20261126-skillpack-gates`

## 1. 需求 → 设计 → 里程碑 → 验收

| # | PRD 目标 | SPEC 落点 | 里程碑 | 验收 |
|---|---|---|---|---|
| G1 | 两个 agent 补 `name`，可被 Claude Code 注册 | §2.1 | M2、M6 | AC-2、AC-8 |
| G2 | 体检覆盖 agents，`--apply` 自动补齐 | §2.2 | M3 | AC-3、AC-4 |
| G3 | 回归测试 | §2.3 | M4 | AC-2、AC-4 |
| G4 | 约束入文 | §2.4 | M5 | AC-10 |
| G5 | 0.4.1 发布，npm 包内 agent 带 `name` | §2.4 | M5、M7 | AC-9 |
| G6 | 契约成立、无回归 | — | M1 | AC-1、AC-5、AC-6、AC-7 |

## 2. 验收执行记录（实测填写，不许预先勾选）

实测环境（2026-12-04）：Node v26.14.0 与 v20.20.2 · aislop 0.23.0（与 CI 同版）· Claude Code 2.1.336。「先红」一律在隔离的临时目录里取证：`git archive 8541758`（0.4.0）导出基线树，只换入本次新增的用例或脚本，不回滚工作树。

| AC | 命令 / 场景 | 实测结果 | 时间 |
|---|---|---|---|
| AC-1 | `node bin/shipgate.mjs spec check` | ✅ 退出码 0：`19 个变更契约成立`，列表含 `CHG-20261204-subagent-frontmatter-name` | 2026-12-04 |
| AC-2 | 先红：基线树 + 新用例；后绿：修复后的工作树 | ✅ 红：`AssertionError [ERR_ASSERTION]: context-builder.md 缺 name`，退出码 1。绿：`node --test test/*.test.mjs` → `tests 137 / pass 136 / fail 0 / skipped 1`，Node 26.14.0 与 Node 20.20.2 结果相同。基线 133 条，多出的 4 条正是本 CHG 新增的用例；`skipped 1` 在基线里同样存在（`test/core.test.mjs` 的 `.cmd` 垫片用例，`skip: process.platform !== 'win32'`） | 2026-12-04 |
| AC-3 | 先红：基线树 + 新脚本；后绿：修复后的工作树 | ✅ 红：`✖ 2 处问题`，`agents/context-builder.md: missing-name`、`agents/debug-executor.md: missing-name`，退出码 1。绿：`✔ 迁移体检通过`（技能目录 31 个 / 命令 24 / subagent 2），退出码 0 | 2026-12-04 |
| AC-4 | `node --test test/skillpack.test.mjs` | ✅ `tests 3 / pass 3 / fail 0`：`--check` 报出 `agents/helper.md: missing-name` 与 `agents/bare.md: no-frontmatter` 并退出码 1；字段齐全时退出码 0；`--apply --src` 给两个 agent 补出 `name: helper` / `name: bare`，日志 `补齐 frontmatter 3 个：demo, agents/bare.md, agents/helper.md` | 2026-12-04 |
| AC-5 | `node scripts/check-sensitive.mjs` | ✅ 退出码 0：`敏感扫描通过（234 files，0 命中）` | 2026-12-04 |
| AC-6 | `node bin/shipgate.mjs quality .` | ✅ 退出码 0：`score 89 ≥ 80，无 error 级发现` | 2026-12-04 |
| AC-7 | `node bin/shipgate.mjs security .` | ✅ 退出码 0：`本地静态安全审计通过（secrets + aislop-security，扫描 234 文件，0 error）` | 2026-12-04 |
| AC-8 | 本机部署（`npm pack` → 全局安装 → `shipgate install --harness claude`）后派发 | ✅ `sed -n '2p' ~/.claude/agents/context-builder.md` → `name: context-builder`，`debug-executor.md` → `name: debug-executor`；两份部署副本与仓库的 sha256 一致（`31a83de0f232…`、`7eab09767c67…`）；`shipgate doctor`、`shipgate status --strict` 均退出码 0。Claude Code 2.1.336 **新会话**内用 Agent 工具按名派发：`context-builder` → `OK`，`debug-executor` → `OK`。部署前就已开着的会话里派发仍报 `Agent type '…' not found`（推断：该会话启动时 `~/.claude/agents/` 尚不存在），重开会话后正常 | 2026-12-04 |
| AC-9 | 推 `main` → `ci`；推 `v0.4.1` → `release`；npm 侧核对 | ✅ `ci` run `47318526730`（`884958b`）：`verify (20)`、`verify (22)`、`verify (24)`、`quality` 四个 job 均 success；三个 Node 版本的单测都是 `tests 137 / pass 136 / fail 0 / skipped 1`，敏感扫描 `234 files，0 命中`，`✔ 迁移体检通过`，`19 个变更契约成立`，`score 89 ≥ 80`，与本机一致。`release` run `47319232905`（轻量标签 `v0.4.1` → `884958b`）：`verify`、`publish` 均 success，`npm publish` 输出 `+ shipgate-cli@0.4.1`（156 个文件，shasum `53ed939c27c6…`）。`npm view shipgate-cli@0.4.1 version` → `0.4.1`，`dist-tags.latest` 为 `0.4.1`；下载已发布的 tarball（sha1 与发布日志一致），两个 `agents/*.md` 第 2 行为 `name: …`，sha256 与仓库一致，包内 156 个文件与 `884958b` 逐字节比对无差异。npm 发布后约 2~3 分钟才可见（npm 自身提示 `Your package is being processed and may take a few minutes to become available`）。本机全局安装随后换成 npm 包：`npm i -g shipgate-cli@0.4.1` → `changed 1 package`，`shipgate install --harness claude` → skills 31 个无变化、注入 unchanged，`shipgate doctor`、`shipgate status --strict` 均退出码 0 | 2026-12-04 |
| AC-10 | `grep -c '^\| agent 的' AGENTS.md`；`grep -c 'frontmatter 必须带' docs/HARNESS.md` | ✅ `1` / `1` | 2026-12-04 |

## 3. 影响面与回归关注

| 面 | 说明 |
|---|---|
| 分发内容 | 只有 2 个 agent 文件的 frontmatter 各多一行 `name:`，正文与 `description` 未动。已装 0.4.0 的机器 hash 会变，下次 `shipgate install` 重拷 |
| 生效时机 | Claude Code 新会话才读得到补了 `name` 的 agent：装完或升级后要重开会话，已开着的会话照样报 not found |
| `--check` 收紧 | `agents/*.md` 无 frontmatter、缺 `name`、缺 `description`、`name` 非法都会让 CI 的「技能包体检」步骤变红。这是本 CHG 要的效果，不是回归 |
| `--apply` 行为变化 | 以前只给 skill 补 frontmatter，现在也给 agent 补；只在缺字段时写盘，齐全的文件不动。重跑 `--apply` 不会再把修好的 agent 冲回缺 `name` 的版本 |
| 回归证据 | 四条检查在 Node 20.20.2 与 26.14.0 下全绿；quality `score 89`、security `0 error`，与 SPEC §1.1 基线持平 |
| 不动 | 安装器 `src/lib/skills.mjs`、harness 矩阵、`commands/`、`skills/` |
| 范围外、未处理 | `docs/HARNESS.md`「装备清单」里的 `27 个 / 22 个` 是既有的数字漂移（PRD §2 非目标）；安装器仍不校验 agent 的 frontmatter，拦截点在源头的体检与单测 |

## 4. 交付记录

| 项 | 值 |
|---|---|
| 改动文件 | `agents/context-builder.md`、`agents/debug-executor.md`（frontmatter 补 `name`）· `scripts/migrate-skillpack.mjs`（抽出 `listMarkdown` / `completeFrontmatter`，`fixFrontmatter` 与 `check` 覆盖 agents）· `test/skills.test.mjs`（+1 用例）· `test/skillpack.test.mjs`（新增，3 用例）· `AGENTS.md`、`docs/HARNESS.md`（约束入文）· `package.json`（`0.4.1`） |
| 新增契约 | `tasks/CHG-20261204-subagent-frontmatter-name/{PRD,SPEC,TRACEABILITY}.md` |
| 本机部署 | 全局安装 0.4.1 的本地 tarball → `shipgate install --harness claude`：skills 31 个无变化、agents 2 个更新、注入区块更新为 0.4.1 |
| 发布 | `884958b` 推 `main` → `ci` 全绿；轻量标签 `v0.4.1` → `release` 成功，`shipgate-cli@0.4.1` 已上架并逐字节核对（AC-9）。本机全局安装已从本地 tarball 换成 npm 包 |
| 交付状态 | 全部完成：AC-1 ~ AC-10 均为实测结果 |
