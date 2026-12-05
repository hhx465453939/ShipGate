---
change_id: CHG-20261205-rule-read-limit
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
extends: null
approved_by: maintainer
approved_at: 2026-12-05
---

# SPEC — 规则文件读取上限：能测出来、能停用旧落点、重渲染不再复发

## 1. 上下文与既有接口

沿用（**不改**）：

- `src/inject/render.mjs` 的 `upsertBlock`：区块内容与模板不同就整块重渲染（不依赖头部版本号）；本 CHG 不动注入逻辑。
- `src/lib/skills.mjs` 的 `hashTree` / `installSkills` / `pruneSkills` 与 manifest 的记录形态（`record.skills[name].hash` 是整目录摘要，`record.commands[file].hash` 是单文件哈希）。
- `skills/agent-fleet-ops/scripts/fit-rule-file.mjs`（`CHG-20261205-agent-fleet-ops` 交付）：按 `## ` 整段章节拆分，默认干跑，写盘前备份并自检；`--block-room` 为还没写入的托管区块预留位置。
- Antigravity 的 `commands: '~/.gemini/config/global_workflows'`：保留（PRD §1 末段）。

约束：

- 安装器不搬用户的规则正文，只检测、给命令（PRD 非目标；写进 `AGENTS.md` 硬约束）。
- 删除类动作只作用于 manifest 记录且哈希匹配的路径（`AGENTS.md` 既有硬约束）：停用旧落点必须逐条过这一关，不跟随链接。
- 运行时零依赖；`render-now.py` 调用外部命令只用标准库，按 UTF-8 解码输出（Windows 中文系统默认 GBK）。
- 公开仓库：文档与 skill 里只写 `~/` 相对路径。

### 1.1 基线（2026-12-05，含 `CHG-20261205-agent-fleet-ops` 的工作树）

```
$ node --test test/*.test.mjs
ℹ tests 160 / pass 155 / fail 1 / skipped 4
  失败：test/topology.test.mjs:32 antigravity 用例（断言跟随链接后的真实路径；本机该路径是链接）
$ node scripts/migrate-skillpack.mjs --check
技能目录 32 个（27 full-dev + 5 shipgate）；命令 24；subagent 2            退出码 0
$ node scripts/check-sensitive.mjs        敏感扫描通过（261 files，0 命中）
$ node bin/shipgate.mjs spec check        ✔ 22 个变更契约成立
$ shipgate quality .                      score 90 ≥ 80                     退出码 0
$ shipgate security .                     本地静态安全审计通过               退出码 0
```

本机实况：manifest 里 8 个 harness 的记录都是 0.4.0（0.4.2 的落点修复从未在本机执行过安装）；antigravity 记录 31 个 skill、24 个 command，与 `~/.gemini/antigravity/global_skills/`、`global_workflows/` 里的文件哈希逐个一致，两个目录里没有 manifest 之外的条目；`~/.gemini/config/global_workflows/` 不存在。

## 2. 设计

### 2.1 harness 表（`src/harness/index.mjs`）

`BUILTIN` 条目新增两个可选字段，`resolveHarness` 透传：

| 字段 | 含义 | 取值（均为 A 级证据） |
|---|---|---|
| `ruleLimitBytes` | 该 agent 单个规则文件的读取上限。超过它，后面的内容读不到（antigravity 在最后一个换行处截断；dsh 整份不加载；zcode 保留头部）。是**必要条件**：单个文件超了就一定有问题；不超不代表链路合计没超 | antigravity `24000`、dsh `65536`、zcode `102400`；其余不写（没有查到硬上限） |
| `legacy` | 旧版本写过、现在已不被读取的落点 | antigravity：`[{ kind: 'skills', dir: '~/.gemini/antigravity/global_skills' }, { kind: 'commands', dir: '~/.gemini/antigravity/global_workflows' }]` |

- `resolveHarness` 增加 `ruleLimitBytes` 与 `legacyPaths: [{ kind, dir }]`（`dir` 已展开）。
- 自定义 harness（`cfg.custom[id]`）可以写 `ruleLimitBytes`；不是正整数 → 抛 `自定义 harness <id> 的 ruleLimitBytes 必须是正整数`（配置损坏按抛出处理）。自定义 harness 不支持 `legacy`。

### 2.2 ship 闸的读取上限检查（`src/gates/ship.mjs`）

新增导出 `ruleFileFindings(harness)`，只在「注入文件存在、带当前托管区块、harness 声明了 `ruleLimitBytes`」时判断，按**字节**算：

| 情形 | code | 级别 | 为什么是这个级别 |
|---|---|---|---|
| 区块结束位置 > 上限（区块整体或尾部落在上限之外） | `RULE_BLOCK_TRUNCATED` | error | ShipGate 的规则 agent 读不到，等于没装 |
| 文件 > 上限，但区块结束位置 ≤ 上限 | `RULE_FILE_OVER_LIMIT` | warn | 丢的是用户自己的规则，要提醒；托管区块完好，不算 ShipGate 的产物不一致 |
| 文件 ≤ 上限 | 无 finding | — | — |

- finding 形态：`{ code, level, harness, message, remedy }`。message 说人话并带数字（总字节数、区块起止、上限、超出多少）。
- `remedy`：`skills/agent-fleet-ops/scripts/agents.json` 里该 agent 有 `fit` 预设时给 `node <skillsSource>/agent-fleet-ops/scripts/fit-rule-file.mjs --agent <id>（先看计划，确认后加 --apply）`；没有预设时给「把上限之后的章节挪到 <label> 支持的其他规则来源」。agents.json 不存在时按「没有预设」处理。
- `runShipGate` 调用它；`ok` 改为「没有 error 级 finding」。summary：通过且无提醒 = `N 个 harness 的产物与 manifest 一致`；通过但有提醒 = `…一致，另有 M 条提醒`；不通过 = `K 处产物不一致`（K 只数 error）。

### 2.3 呈现（`src/commands/deploy.mjs`）

- `installOne`：注入之后，对每条 `ruleFileFindings` 打一行 `warn`（message）和一行 `info`（`处理：<remedy>`）。安装照常完成——安装器不搬正文。
- `doctor` 表格 `inject` 列：没有注入文件的 harness 显示 `-`（原来显示 `missing`，把「本来就没有」说成「缺」）；文件超限时版本号后加 `（超限）`。
- `doctor` 新增小节「过时落点」：对本机已探测、声明了 `legacyPaths` 的 harness，用 §2.4 的函数做一次干跑分类——
  - 有可停用条目：`warn`「<id> 的过时落点还在（agent 不读这里）：<dir>，其中 n 项可停用 → shipgate install --prune」；
  - 有不能动的条目：`warn`「其中 m 项不是 ShipGate 现在分发的那一份（manifest 没记，或内容被改过），没动：名字」。
  - 不影响 doctor 的退出码（退出码只跟 ship 闸走）。

### 2.4 停用旧落点（`src/lib/skills.mjs` 新增 `retireLegacyArtifacts`）

```js
retireLegacyArtifacts(harness, record, { dryRun = false })
  → { removed: [{ kind, name }], kept: [{ kind, name, reason }], removedDirs: [dir] }
```

对 `harness.legacyPaths` 的每一项，目录不存在就跳过；存在则逐个条目分类：

| 条目 | 判定 | 处理 |
|---|---|---|
| skills：目录；commands：`.md` 文件 | 形状不对（含链接，一律不跟随） | `kept`（`形状不对，不是 ShipGate 分发的`） |
| `record[kind][name]` 不存在 | manifest 没记 | `kept`（`manifest 没记`） |
| 实际哈希（skills 用 `hashTree`，commands 用 `hashFile`）≠ manifest 记录的哈希 | 被改过 | `kept`（`哈希与 manifest 不一致`） |
| 其余 | ShipGate 写的、没被动过 | 干跑：计入 `removed`；真跑：删除 |

一轮之后目录是空的（干跑 = 原有条目全部可停用）→ 删除该目录并计入 `removedDirs`；还有条目就留着。**不改 manifest**：记录条目对新的落点仍然有效（随后的 `installSkills` / `installCommands` 继续用它们）。

调用点：`installOne` 开头、`installSkills` 之前，且只在带了 `--prune` 时调用——必须在 `installSkills` 更新记录哈希之前，旧目录里的文件才还对得上 manifest。

日志：停用了 → `ok`「旧落点已停用 n 项：<目录>」；有不能动的 → `warn`「旧落点里有 m 项 manifest 没记或哈希对不上，没动：名字」。

### 2.5 `dev-host-init` 渲染器的收尾（`skills/dev-host-init/scripts/render-now.py`）

只在**全局作用域、非 `--dry-run`** 下，四份主文档写完之后依次做两件事；任何一步失败都只往 stderr 打 `[WARN]` 和可照抄的命令，渲染结果照常保留：

1. **`GEMINI.md` 超限自动拆分**：`node <agent-fleet-ops 的 fit-rule-file.mjs> --agent antigravity --home <主目录> --apply`。拆分脚本自己判断需不需要拆，并为还没写入的托管区块留位；退出码 0 = 打印结果（`[拆分]` 或 `[OK]`），非 0 = `[WARN]` 带上脚本的说明。脚本按相对位置找（`../agent-fleet-ops/scripts/`），仓库与装好的技能目录里都成立；找不到就告警并给出命令。
2. **托管区块写回**：`w()` 在改名备份前看一眼旧文件，记下「哪几份主文档原本含 `<!-- shipgate:begin`」→ 跑 `shipgate inject --harness <这些主文档对应的 harness id>`（用 `shutil.which` 解析出真正的可执行文件；npm 在 Windows 上给的是 `.cmd`）。退出码 0 打印 `[恢复]`，否则 `[WARN] shipgate inject --harness …`。
   - 主文档 → harness 的对照表是 `skills/dev-host-init/scripts/shipgate-mirrors.json`（`~/.claude/CLAUDE.md` → claude；`~/.codex/AGENTS.md` → codex；`~/.gemini/GEMINI.md` → gemini、antigravity；通用 `~/AGENTS.md` 没有内置 harness），由测试钉死与内置表一致。
   - **必须带 `--harness`**：不带的话 `shipgate inject` 会给本机每一个探测到的 agent 补上区块——用户明确 revoke 掉的会被加回来。一份主文档都没带区块时就什么都不做。

顺序不能反：先拆分留位，再写回区块。`skills/dev-host-init/SKILL.md` 与 `commands/dev-host-init.md` 写明这两步，让执行 init 的 agent 知道输出里会有这几行、失败了该跑什么。

### 2.6 文档同步

| 文件 | 改什么 |
|---|---|
| `docs/GATES.md` | ship 闸细节补第 4 条（读取上限）与「warn 级提醒不算失败」 |
| `docs/HARNESS.md` | harness 表补上限列；新增「规则文件读取上限」「过时落点」两小节；Antigravity 段写明 workflows 落点保留的依据 |
| `docs/ARCHITECTURE.md` | ship 闸判据一句同步 |
| `skills/shipgate-install/SKILL.md` | 矩阵后补上限与过时落点；排障表加「doctor 报区块被截断」一行；自定义配置示例补 `ruleLimitBytes` |
| `skills/dev-host-init/SKILL.md`、`commands/dev-host-init.md` | 渲染器的两步收尾 |
| `AGENTS.md` | 硬约束表加一行：安装器不搬规则正文 |
| `README.md`、`README.zh-CN.md` | ship 闸的拦截判据补「托管区块超出 agent 读取上限」 |
| `skills/agent-fleet-ops/scripts/agents.json`、`references/agent-cards.md` | Antigravity 的过时落点只列两个 `~/.gemini/antigravity/global_*` 目录；`~/.gemini/config/global_workflows` 仍被读取，不再算过时落点（否则装完 commands 盘点就误报 `LEGACY_DIR`）。盘点对已接入 ShipGate 的 agent 把 `LEGACY_DIR` 的处置改成 `shipgate install --prune` |
| `skills/agent-fleet-ops/scripts/inventory-issues.mjs` | `checkHarnessSync` 增加上限一致性：`rules.limitBytes` 与 `ruleLimitBytes` 必须同在且相等（§2.7） |

### 2.7 测试

新增 `test/rule-limit.test.mjs`（临时目录一律走 `test/tmpdir.mjs` 的 `scratch()`）：

1. ship 闸：区块被截断 → `RULE_BLOCK_TRUNCATED`（error，`ok=false`）；上限之后才超、区块完好 → 只有 `RULE_FILE_OVER_LIMIT`（warn，`ok=true`）；不超 → 无 finding；harness 没声明上限 → 多大都不报。
2. remedy：antigravity（表里有 `fit` 预设）的 finding 带拆分命令；dsh 的不带。
3. `retireLegacyArtifacts`：记过且哈希一致 → 删；没记 → 留；改过 → 留；链接 → 留且不跟随；目录空了 → 删目录；还有别的条目 → 留目录；干跑 → 一个字节不写。
4. 自定义 harness 的 `ruleLimitBytes`：合法值透传；`0`、`"24000"`、`-1` → 抛错。
5. `skills/dev-host-init/scripts/shipgate-mirrors.json` 与内置表一致：渲染器全局覆写的每份主文档，对应的 harness id 与 `BUILTIN` 的 `inject` 逐个相等；对照表里没有渲染器不覆写的文件。

改 `test/topology.test.mjs` 的 antigravity 用例：断言**声明路径**（`skills`、`skillsDeclaredPath`）而不是跟随链接后的真实路径，并补 `ruleLimitBytes`、`legacy`、`commands` 保留的断言。改 `test/fleet-ops.test.mjs` 的一致性用例：`agents.json` 的 `rules.limitBytes` 与 harness 的 `ruleLimitBytes` 必须同时有、数值相等，改坏能报出。

渲染器没有自动化用例（Python、要跑整机探测）：用隔离的假主目录端到端跑一遍，把断言结果记进 TRACEABILITY（AC-9）。

## 3. 里程碑与验收

| 里程碑 | 文件 | 产出 |
|---|---|---|
| M1 | `tasks/CHG-20261205-rule-read-limit/` | 契约三件套 |
| M2 | `src/harness/index.mjs`、`src/gates/ship.mjs`、`src/lib/skills.mjs`、`src/commands/deploy.mjs` | 上限字段、ship 闸检查、旧落点停用、呈现 |
| M3 | `test/rule-limit.test.mjs`、`test/topology.test.mjs`、`test/fleet-ops.test.mjs` | 用例 |
| M4 | `skills/dev-host-init/scripts/render-now.py`、`skills/dev-host-init/scripts/shipgate-mirrors.json`、`skills/dev-host-init/SKILL.md`、`commands/dev-host-init.md` | 渲染器收尾 |
| M5 | §2.6 其余文件 | 文档 |

> 修订（2026-12-05，实现中）：§2.6 补 `skills/agent-fleet-ops` 三处——workflows 落点保留的决定（PRD §1）在 agent 表里要同步，否则 `~/.gemini/config/global_workflows` 装上 commands 后盘点会误报过时落点。
| M6 | 本机 | 与 `CHG-20261205-agent-fleet-ops`、harness 覆盖扩展合并成一次 `shipgate install`（执行记录写在 `CHG-20261205-agent-fleet-ops` 的 TRACEABILITY） |

### 验收判据

- **AC-1** `node bin/shipgate.mjs spec check` 退出码 0，输出含 `CHG-20261205-rule-read-limit`。
- **AC-2** 先红：基线树（`git archive HEAD`）换入 `test/rule-limit.test.mjs` 后退出码 1（要导出的函数不存在）。后绿：工作树上该文件失败 0。
- **AC-3** ship 闸分界：三种情形的 code、级别、`ok` 与 §2.2 的表逐项一致；没有声明上限的 harness 不报。
- **AC-4** 一致性用例通过：`agents.json` 与 `BUILTIN` 的上限相等；把 antigravity 的上限改成 24001 能被指名报出。
- **AC-5** `retireLegacyArtifacts` 的七种情形全部符合 §2.4 的表。
- **AC-6** 本机 `node --test test/*.test.mjs` 失败 0（原来那条依赖本机链接的红消失）。
- **AC-7** `node scripts/migrate-skillpack.mjs --check`、`node scripts/check-sensitive.mjs` 均退出码 0。
- **AC-8** `shipgate quality .`、`shipgate security .` 均退出码 0。
- **AC-9** 隔离的假主目录里跑 `render-now.py`（全局作用域）：`GEMINI.md` 最终 ≤ 24,000 字节且托管区块结束位置 ≤ 24,000；旁路插件目录下有 `plugin.json` 与 `rules/ext.md`；被整份重写的文件里，凡是内置 harness 的注入文件（`~/.claude/CLAUDE.md`、`~/.codex/AGENTS.md`、`~/.gemini/GEMINI.md`、`~/.pi/agent/APPEND_SYSTEM.md`）都含当前托管区块；不在对照表里的 agent 文件一个字节不动；真实主目录的文件 mtime 不变。（通用 `~/AGENTS.md` 没有内置 harness 以它为注入文件，渲染后不带区块——2026-12-05 实测本机那一份里留着 0.2.1 时代的 v3 区块，属残留，见 PRD §1。）
- **AC-10** 本机部署后：`~/.gemini/GEMINI.md` ≤ 24,000 字节、含完整托管区块，备份 `GEMINI.md.fleet-ops-bak.<日期>` 存在；`~/.gemini/antigravity/global_skills`、`global_workflows` 不存在，`~/.gemini/antigravity/` 仍在；manifest 的 antigravity 记录为 0.5.0；`shipgate doctor` 退出码 0。
- **AC-11** 本机盘点不再对 antigravity 报 `RULE_OVER_LIMIT`、`RULE_BLOCK_TRUNCATED`、`LEGACY_DIR`。
- **AC-12** §2.6 列出的文件都已同步：逐个文件读到新增内容，旧的相反说法（如「`-` 以外 harness 无上限」）不再出现。

## 4. 影响面与回归关注

| 面 | 说明 |
|---|---|
| ship 闸语义 | `ok` 从「零 finding」变为「零 error」。现有 finding 全是 error，行为对它们不变 |
| `--prune` | 多做一件事（停用旧落点），且只在 harness 声明了 `legacy` 时发生；现有 `pruneSkills` 行为不变 |
| doctor | 表格 `inject` 列对「没有注入文件」的 harness 从 `missing` 变 `-`；多一个只报告的小节；退出码规则不变 |
| `dev-host-init` | 全局渲染多两步收尾，会写旁路插件目录、会调用 `shipgate inject`；项目级渲染与 `--dry-run` 不受影响 |
| 不改 | 四道闸的其余判定、注入逻辑、Antigravity 的 commands 落点、harness 清单（覆盖扩展另立契约） |
| 本机回滚 | `GEMINI.md`：把 `.fleet-ops-bak.<日期>` 复制回去，删旁路插件目录；旧落点：部署前另做的手工备份在 `~/.config/shipgate/backups/` 下 |

## 5. 上线与回滚

1. 仓库改动过全部检查后，与其他两个 CHG 合并成一次 `shipgate install --dry-run` → `shipgate install --yes --hooks --prune`。
2. `--prune` 之前手工备份两个旧落点目录。
3. 拆分真实 `GEMINI.md`：先干跑看计划，再 `--apply`；随后 `shipgate doctor`、盘点脚本复测。
4. 回滚：代码按 commit 回退；本机按 §4「本机回滚」一行恢复。

## 6. 授权边界

- 仓库改动：维护者 2026-12-05 指令授权（目标 3、4）。
- 本机落地（安装、停用旧落点、拆分 `GEMINI.md`）：同一指令授权；执行前干跑、留备份。
- 提交与推送：**不在授权内**，另请维护者确认。
- 不改硬门控策略，不降低任何闸的阈值。
