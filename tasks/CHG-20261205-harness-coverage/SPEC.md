---
change_id: CHG-20261205-harness-coverage
version: 2
status: approved
approved_by: maintainer
approved_at: 2026-12-05
---

# SPEC — 把有程序级证据的 7 个 agent 接进 ShipGate

对应 PRD：`CHG-20261205-harness-coverage` ｜ 证据出处：`skills/agent-fleet-ops/references/agent-cards.md` 各 agent 的卡片（等级 A 的行）

**v2 修订（2026-12-05，实现中发现）**：接入 `qwen`（只注入规则、没有 skill）后暴露出一个既有缺口——`doctor` 与 `status --strict` 只把「manifest 里有 skill 记录」的 harness 交给 ship 闸，只注入规则的 harness 整个漏检（它的规则文件丢了、区块旧了都不报）。补 §1 末条、§2.5 第 7～8 条、§2.6、里程碑 M2b、AC-12；其余不变。

## 1. 上下文与既有接口

- 内置 harness 表在 `src/harness/index.mjs` 的 `BUILTIN`，现有 9 条；`resolveHarness` 已经允许 `skills` / `commands` / `agents` / `inject` 为 `null`（自定义 harness 一直在用）：`inject` 为 `null` 时安装器不注入、ship 闸不检查该文件、状态表显示 `-`。
- 既有行为：`doctor` 与 `status --strict` 用「manifest 的 `skills` 记录非空」筛选交给 ship 闸的 harness（`src/commands/deploy.mjs` 两处各写一遍）。此前每个受管 harness 都装 skill，所以没出过事；`adopt` 会把记录标成 `managed` 却什么都不装，所以也不能改用 `managed` 标记当判据。
- 注入文件以 `.mdc` 结尾且文件不存在时，安装器自动带上 Cursor 风格的 frontmatter（`description` / `globs` / `alwaysApply: true`）。CodeBuddy IDE 自己写的 `.mdc` 用的是同一组键里的 `description` / `alwaysApply` / `enabled`，命令行对 `enabled`、`alwaysApply` 的默认值都是 true，所以沿用，不另造。
- `AISLOP_CLI_HOOK_HARNESSES` 是显式名单（`claude` / `codex` / `cursor` / `gemini` / `pi`），新 harness 不在名单里，`--hooks` 不会给它们挂任何东西。
- `skills/agent-fleet-ops/scripts/agents.json` 里带 `shipgate` id 的条目必须与内置表一致（`test/fleet-ops.test.mjs` 钉死：`detect` 含 harness 的 `detect`、`rules.file` 等于 `inject`、`skills` 含 harness 的 `skills`、`limitBytes` 等于 `ruleLimitBytes`）。

## 2. 设计

### 2.1 内置表新增 7 条

| id | label | detect | skills | inject | 说明 |
|---|---|---|---|---|---|
| `qwen` | Qwen Code | `~/.qwen` | `null` | `~/.qwen/QWEN.md` | 没有 skills 机制（程序包里没有任何读取 `SKILL.md` 的逻辑），只注入区块；命令是 TOML，不复用 |
| `kiro` | Kiro | `~/.kiro` | `~/.kiro/skills` | `~/.kiro/steering/shipgate.md` | steering 目录下的 `.md` 全部读；没有用户级 commands 目录；子代理用 Kiro 自己的工具标签，不复用 |
| `trae` | Trae | `~/.trae` | `~/.trae/skills` | `~/.trae/user_rules.md` | 读取上限由服务端下发、数值未核实，不写 `ruleLimitBytes` |
| `qoder` | Qoder CLI | `~/.qoder` | `~/.agents/skills` | `~/.qoder/AGENTS.md` | 它读 `~/.qoder/skills` 与 `~/.agents/skills` 两个根；用共享根，与 pi / dsh 同一份 |
| `cline` | Cline | `~/.cline` | `~/.agents/skills` | `~/.cline/rules/shipgate.md` | 规则目录只扫一层，专用文件名 |
| `codebuddy` | CodeBuddy | `~/.codebuddy` | `~/.codebuddy/skills` | `~/.codebuddy/rules/shipgate.mdc` | 命令行只读第一个技能根，所以用专属根；上限按字符计，不写 `ruleLimitBytes` |
| `workbuddy` | WorkBuddy | `~/.workbuddy` | `~/.workbuddy/skills` | `null` | 没有合适的规则文件（人设文件应用自己会改写），只装 skill |

全部 `commands` / `agents` 为 `null`、`gate` 为 `null`（软约束）。每条的代码注释写明依据与取证版本。

### 2.2 `skills/agent-fleet-ops`

- `scripts/agents.json`：`qwen-code` → `qwen`、`kiro`、`trae`、`qoder-cli` → `qoder`、`codebuddy`、`workbuddy`、`cline` 的 `shipgate` 字段由 `null` 改成对应 id；其余 4 个（opencode、grok-cli、copilot、roo-code）保持 `null`。
- `references/agent-cards.md`：速查总表与这 7 张卡标题的「ShipGate」一栏改成接入后的 id；「已被覆盖」的说法只在还成立的条目上保留。
- `references/evidence-and-verification.md` §4：把「四项都要 A 级」说准——路径与「有没有上限、超限后的行为」要 A 级；上限的**数值**查不到可以记 U，但这时适配器不写 `ruleLimitBytes`，装完必须做 §3.1 的哨兵验证。
- `references/host-profile.md`：一页总表 7 行的接入状态改成「接入：`<id>`」，第 4 节的坑按部署后的实况改写（见 §2.4）。

### 2.3 `scripts/fit-rule-file.mjs`

`--block-room` 默认值由 6,900 上调到不小于「注入区块模板渲染后的字节数 + 256」，用例钉住：`renderBlock()` 的字节数超过「默认值 − 256」即红。

### 2.4 分发面同步

| 文件 | 改动 |
|---|---|
| `templates/agents-snippet.md` | 软约束名单补上 7 个新 id |
| `README.md`、`README.zh-CN.md` | 徽章、导航、架构图里的 9 → 16；矩阵表加 7 行 |
| `docs/HARNESS.md` | 矩阵表加 7 行；加一小节说明落点选择与共享技能根 |
| `docs/ARCHITECTURE.md` | harness 数量若有写死则改准 |
| `skills/shipgate-install/SKILL.md` | 「内置 9 个 Harness 矩阵」→ 16，补 7 行 |
| `AGENTS.md` | 无需改（不写数量） |

### 2.5 测试

新文件 `test/harness-coverage.test.mjs`（临时目录一律经 `test/tmpdir.mjs` 的 `scratch()`）：

1. 7 个 id 都在内置表里；`detect` / `skills` / `inject` 与 §2.1 的表逐项相同；全部没有 `commands` / `agents` / `gate` / `ruleLimitBytes` / `legacy`。
2. `qoder` 与 `cline` 的 `skills` 与 `pi`、`dsh` 相同（共享根）；`workbuddy` 的 `injectPath` 为 `null`，其余 6 个非空。
3. 7 个 id 都不在 `AISLOP_CLI_HOOK_HARNESSES` 里。
4. 随包分发的每个 skill 的 `SKILL.md` 满足已知最严的格式要求（Kiro、Roo Code）：`name` 等于目录名、小写字母数字与连字符、`name` + `description` 合计 ≤ 1,024 字符。
5. `renderBlock({ version, min })` 的字节数 + 256 ≤ `fit-rule-file.mjs` 的默认 `--block-room`。
6. 内置表恰好 16 条；`agents.json` 里 `shipgate` 非 `null` 的 id 集合等于内置表的 id 集合（经 `checkHarnessSync`）。
7. ship 闸的受管范围（§2.6）：`skills` / `inject` / `commands` / `agents` 任一有记录的 harness 在内；只 `adopt`（`managed` 为真、什么都没装）与没有记录的不在。
8. 假主目录里只装 `qwen`，删掉 `~/.qwen/QWEN.md` 后 `shipgate doctor` 与 `shipgate status --strict` 退出码都是 1；删除前 `doctor` 退出码 0。子进程不联网（`fetch` 换成固定返回 503 的预加载模块），PATH 只留系统目录让引擎探针立刻落空——否则这条用例要 6 秒，而全量 170 个测试才 3.6 秒。

### 2.6 ship 闸的受管范围（v2 新增）

`src/lib/state.mjs` 新增 `managedHarnesses(harnesses, manifest)`，`doctor` 与 `status --strict` 共用它（原来两处各写一遍筛选条件）。判据：manifest 里该 harness 的记录含任一类已装产物——`skills`、`commands`、`agents` 至少一项，或 `inject` 非空。ship 闸本来就会查「注入文件在不在、区块版本对不对、有没有超限」，只是以前拿不到只注入规则的 harness。

不在本次范围内、另行记录：`doctor --json` 在产物一致性检查之前就返回 0，机器可读的体检结果里没有 ship 闸的结论（既有行为，文档未承诺过 `doctor --json`）。

## 3. 里程碑 → 独占文件

| M | 文件 | 改动 |
|---|---|---|
| M1 | `tasks/CHG-20261205-harness-coverage/{PRD,SPEC,TRACEABILITY}.md` | 立契约 |
| M2 | `src/harness/index.mjs` | 内置表加 7 条 |
| M2b | `src/lib/state.mjs`、`src/commands/deploy.mjs` | ship 闸的受管范围改用 `managedHarnesses()`（v2） |
| M3 | `test/harness-coverage.test.mjs`、`test/fleet-ops-fit.test.mjs` | 测试 |
| M4 | `skills/agent-fleet-ops/**`、`templates/agents-snippet.md`、`README*.md`、`docs/*.md`、`skills/shipgate-install/SKILL.md` | 表、卡、档案、文档同步 |
| M5 | 部署 | 假主目录演练后，本机 `shipgate install --yes`（幂等；落地结果记进 TRACEABILITY） |

## 4. 验收判据（AC）

- **AC-1** `node bin/shipgate.mjs spec check` 退出码 0，输出含 `CHG-20261205-harness-coverage`。
- **AC-2** 先红：基线树（`git archive HEAD`）换入 `test/harness-coverage.test.mjs` 后退出码 1（内置表里没有这些 harness）。后绿：工作树上该文件失败 0。
- **AC-3** §2.5 的 1～3、6 通过。
- **AC-4** `agents.json` 与内置表一致性用例通过（`checkHarnessSync(table, BUILTIN)` 为空）。
- **AC-5** §2.5 的 4 通过。
- **AC-6** §2.5 的 5 通过；记下区块的实际字节数与默认预留值。
- **AC-7** 本机 `node --test test/*.test.mjs` 失败 0；`migrate-skillpack.mjs --check`、`check-sensitive.mjs` 退出码 0。
- **AC-8** `shipgate quality .`、`shipgate security .` 均退出码 0。
- **AC-9** 隔离的假主目录（`USERPROFILE` 指向临时目录，里面建好 7 个 agent 的配置根）跑 `shipgate install --yes`：`shipgate doctor` 退出码 0；6 个技能根各有 32 个 skill；6 个注入文件各含 1 个当前版本的区块，`shipgate.mdc` 带 frontmatter；`workbuddy` 没有注入文件；真实主目录的 manifest 修改时间不变。
- **AC-10** 本机部署后：`shipgate status` 受管 harness 15 个、全部 0.5.0；`shipgate doctor` 退出码 0；盘点顶部「规则 17/18，skill 18/18」，`SHIPGATE_NOT_VISIBLE` 只剩 roo-code 一条。
- **AC-11** §2.4 列出的文件都已同步；全仓不再出现「内置 9 个」「9 Harnesses」「9 个内置」。
- **AC-12**（v2）§2.5 第 7、8 条通过，并且「能红」：把 `managedHarnesses()` 换回旧判据（只看 `skills`）后两条都失败。本机 `shipgate doctor` 与 `shipgate status --strict` 都报「15 个 harness 的产物与 manifest 一致」（修复前 doctor 报 14 个，漏掉 `qwen`）。

## 5. 回滚

- 代码：还原 M2～M4 的文件（一次提交一个逻辑单元）。
- 本机：`shipgate install --harness <id> --prune` 之前先 `shipgate revoke <id>`（只作用于 manifest 记过且哈希匹配的路径）；三个单文件规则里的托管区块由 `shipgate rollback <id>` 用 `.shipgate-bak.<日期>` 还原。共享技能根 `~/.agents/skills` 由 pi / dsh / qoder / cline 共用，撤其中一个不会删它。
