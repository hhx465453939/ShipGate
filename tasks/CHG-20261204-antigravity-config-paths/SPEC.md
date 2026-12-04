---
change_id: CHG-20261204-antigravity-config-paths
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
extends: CHG-20261204-engine-harness-security-overhaul
approved_by: maintainer
approved_at: 2026-12-04
---

# SPEC — Antigravity 全局落点改到 `~/.gemini/config/`

本 CHG 更正 `CHG-20261204-engine-harness-security-overhaul` SPEC 中 AC-1 关于 antigravity `skills` / `commands` 的两条路径。该 CHG 的其余结论（纳入内置、软约束、不建硬门控、注入文件）不变。历史文档不回改，以本 CHG 为准。

## 1. 上下文与既有接口

沿用（**不改**）：

- `src/lib/skills.mjs` 的 `installSkills` / `installCommands`：按 harness 的 `skillsPath` / `commandsPath` 整棵复制并记 hash。
- antigravity 的 `detect: '~/.gemini/antigravity'`、`inject: '~/.gemini/GEMINI.md'`、`gate: null`。
- `gemini` 的探测逻辑（存在 `~/.gemini/antigravity` 且无 skills、无 `gemini` 二进制时不判为 Gemini CLI）。

本 CHG 只改 harness 表里 antigravity 的两个字段，外加测试、文档与一次补丁版本。

### 1.1 基线（2026-12-04，Antigravity 44.9.1 / Node v24.22.1 / aislop 0.22.3）

```
$ node bin/shipgate.mjs install --dry-run --harness antigravity            # 0.4.1
  skills   → <home>/.gemini/antigravity/global_skills
  commands → <home>/.gemini/antigravity/global_workflows

$ 隔离演练（基线树 3b3f006）：USERPROFILE=<假主目录> SHIPGATE_STATE_DIR=<一次性 state>
    node bin/shipgate.mjs install --yes --harness antigravity
✔ skills 31 个（共 31 个可分发）
✔ commands 24 个
✔ 注入 → <假主目录>/.gemini/GEMINI.md [created]                              退出码 0
    node bin/shipgate.mjs status
antigravity  managed  31  24  0  v4  0.4.1  -
    node bin/shipgate.mjs doctor
✔ 1 个 harness 的产物与 manifest 一致                                        退出码 0

$ <假主目录>/.gemini/antigravity/global_skills      → 31 个目录
$ <假主目录>/.gemini/antigravity/global_workflows   → 24 个文件
$ <假主目录>/.gemini/config/skills                  → 不存在
```

`status` 与 `doctor` 核对的是「manifest 记录的 hash 与落点内容一致」，落点本身是否被 harness 读取不在检查范围内，所以一绿到底。

### 1.2 落点依据（同一日实测）

```
$ 字符串扫描 Antigravity 44.9.1 的 Antigravity.exe / resources/app.asar / resources/bin/language_server.exe
  global_skills        0 / 0 / 0 次
  antigravity/global   0 / 0 / 0 次

$ language_server.exe 内嵌的「migrate-workflows」说明（原文摘录）
  Global | `<name>` | `~/.gemini/config/global_workflows/<name>.md` | `~/.gemini/config/skills/<name>/SKILL.md`
  Create the directory: `<target_dir>/<name>/` (e.g. `<workspace>/.agents/skills/<name>/`
  or `~/.gemini/config/skills/<name>/`)
  Workflows (`.agents/workflows/*.md` or `_agents/workflows/*.md`) are deprecated.
```

结论：用户级 skills 在 `~/.gemini/config/skills/`；用户级 workflows 在 `~/.gemini/config/global_workflows/`（旧形态，44.9.1 仍扫描）；项目级 skills 与 workflows 在 `<repo>/.agents/skills/` 与 `<repo>/.agents/workflows/`（`.agent/`、`_agent(s)/` 是同义旧写法）。实机上 `~/.gemini/config/skills/` 已存在且放着用户自己的 skill，与文档一致。

## 2. 设计

### 2.1 `src/harness/index.mjs`：改两个字段

```js
{
  id: 'antigravity',
  detect: '~/.gemini/antigravity',            // 不变：数据目录，继续做探测信号
  skills: '~/.gemini/config/skills',          // 原 ~/.gemini/antigravity/global_skills
  commands: '~/.gemini/config/global_workflows', // 原 ~/.gemini/antigravity/global_workflows
  agents: null,
  inject: '~/.gemini/GEMINI.md',          // 不变
  gate: null,
}
```

探测根不动：`gemini` 的防误判逻辑依赖 `~/.gemini/antigravity` 的存在性，且它是 Antigravity 的数据目录，在各版本上都稳定。注释写明「为什么是这两条」并指向 §1.2 的核对方法，避免下次又有人按旧资料改回去。

### 2.2 测试

- `test/topology.test.mjs` 的 antigravity 用例：把「以 `antigravity/global_skills` 结尾」的断言换成对声明路径的精确断言（`h.skills === '~/.gemini/config/skills'`、`h.commands === '~/.gemini/config/global_workflows'`），并保留 `detectPath` 与 `injectPath` 的断言。
- 新增用例：遍历全部内置 harness 的 `skills` / `commands` / `inject`，任何一个都不得包含 `antigravity/global_`。

### 2.3 文档同步（六个文件）

| 文件 | 改动 |
|---|---|
| `docs/HARNESS.md` | 内置矩阵的 antigravity 行；「Antigravity 统一路径说明」改写为带依据的落点说明（全局 + 项目级），写明为什么不是 `antigravity/global_*` |
| `docs/ARCHITECTURE.md` | 技能落点一句里的 `~/.gemini/antigravity/skills` 改为 `~/.gemini/config/skills` |
| `README.md`、`README.zh-CN.md` | harness 矩阵的 Antigravity 行 |
| `skills/shipgate-install/SKILL.md` | harness 矩阵的 `antigravity` 行 |
| `templates/agents-snippet.md` | 软约束一列里 antigravity 的落点 |

### 2.4 版本

`package.json` 的 `0.4.1` → `0.4.2`（补丁：只改落点与文档，没有新功能）。`src/version.mjs` 从 `package.json` 读版本号，不需要另改；注入区块与 manifest 的版本记录随安装更新。

## 3. 里程碑 → 独占文件

| M | 文件 | 改动 |
|---|---|---|
| M1 | `tasks/CHG-20261204-antigravity-config-paths/{PRD,SPEC,TRACEABILITY}.md` | 立契约 |
| M2 | `src/harness/index.mjs` | antigravity 的 `skills` / `commands` + 依据注释 |
| M3 | `test/topology.test.mjs` | antigravity 用例改为精确断言；新增禁写 `antigravity/global_*` 用例 |
| M4 | `docs/HARNESS.md`、`docs/ARCHITECTURE.md`、`README.md`、`README.zh-CN.md`、`skills/shipgate-install/SKILL.md`、`templates/agents-snippet.md` | 文档同步 |
| M5 | `package.json` | `0.4.2` |
| M6 | 分发 | 本机 `shipgate install --yes` → `status` / `doctor` / 落点核对 |
| M7 | 提交 | 推 `main` → CI。发布（`v0.4.2` 标签）不在本 CHG 授权内 |

## 4. 验收判据（AC）

- **AC-1** `node bin/shipgate.mjs spec check` 退出码 0，输出含 `CHG-20261204-antigravity-config-paths`。
- **AC-2** 先红：基线树 `3b3f006` 换入本 CHG 的 `test/topology.test.mjs` 后，antigravity 用例失败。后绿：修复后的工作树上 `node --test test/*.test.mjs` 失败 0。
- **AC-3** `node bin/shipgate.mjs install --dry-run --harness antigravity` 的两条落点分别以 `.gemini/config/skills` 与 `.gemini/config/global_workflows` 结尾。
- **AC-4** 隔离演练（修复后的工作树，假主目录 + 一次性 state）：`.gemini/config/skills/` 下 31 个目录，`.gemini/config/global_workflows/` 下 24 个文件，`.gemini/antigravity/global_*` 不存在，`GEMINI.md` 区块为当前版本。
- **AC-5** `node scripts/migrate-skillpack.mjs --check` 退出码 0。
- **AC-6** `node scripts/check-sensitive.mjs` 退出码 0。
- **AC-7** `node bin/shipgate.mjs quality .` 退出码 0。
- **AC-8** `node bin/shipgate.mjs security .` 退出码 0。
- **AC-9** 本机部署后：`~/.gemini/config/skills/` 下有 31 个 ShipGate skill，`~/.gemini/config/global_workflows/` 下有 24 个 command，`~/.gemini/antigravity/global_skills` 与 `global_workflows` 不存在，`~/.gemini/GEMINI.md` 的区块为当前版本；`shipgate doctor` 与 `shipgate status --strict` 均退出码 0。
- **AC-10** 文档同步：§2.3 的六个文件里，旧落点只剩 `docs/HARNESS.md` 中说明「为什么不要写」的那一句；四个矩阵（`docs/HARNESS.md` 内置矩阵、`README.md`、`README.zh-CN.md`、`skills/shipgate-install/SKILL.md`）的 antigravity 行同时含 `~/.gemini/config/skills` 与 `~/.gemini/config/global_workflows`；`docs/ARCHITECTURE.md` 写 `~/.gemini/config/skills`，`templates/agents-snippet.md` 写 `~/.gemini/config/`。
- **AC-11** 推送后 GitHub Actions `ci`（main）成功。

## 5. 回滚

- `git revert` 本次提交，恢复 harness 表、测试、文档与版本号。
- 已装 0.4.2 的机器：回 0.4.1 后重跑 `shipgate install`。`~/.gemini/config/` 下的分发物不会被自动删除，需要时按 manifest 记录的目录手工处理。
