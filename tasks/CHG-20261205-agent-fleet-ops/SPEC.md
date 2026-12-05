---
change_id: CHG-20261205-agent-fleet-ops
version: 2
status: approved
prd_ref: PRD.md
supersedes: null
extends: null
approved_by: maintainer
approved_at: 2026-12-05
---

# SPEC — 多 agent 运维 skill：`agent-fleet-ops`

> **v2（2026-12-05）**：随 PRD v2 修订。§2.1 增加本机档案；§2.2 的表结构按实现改准（19 个 agent，新增 `rules.also` / `rules.dirs` / `limitChars` / `noSkills` / `noRules`）；§2.3 的隐患表按实现改准（新增 `SHIPGATE_NOT_VISIBLE`、`PROFILE_DRIFT`、`BROKEN_SKILLS_ROOT`、`SKILL_LINKS`；`SHIPGATE_BLOCK_TRUNCATED` / `DSH_EXT_UNMOUNTED` / `ANTIGRAVITY_LEGACY_DIR` 三个旧名对应改为 `RULE_BLOCK_TRUNCATED` / `EXT_UNMOUNTED` / `LEGACY_DIR`）；新增 §2.7；验收增加 AC-15 ～ AC-18，AC-12 写明部署落点。v1 其余内容不变。

## 1. 上下文与既有接口

沿用（**不改**）：

- `src/lib/skills.mjs` 的 `listSkillNames()`：从 `skills/` 磁盘扫描，新增 skill 目录即自动成为分发物，不需要改代码。
- `scripts/migrate-skillpack.mjs --check`、`test/skills.test.mjs`：对每个 `SKILL.md` 校验 frontmatter 的 `name` / `description`（`^[a-z0-9-]+$`、≤ 64、≤ 1024）。
- `src/harness/index.mjs` 的 `BUILTIN` 表：本 CHG 只读它（用于一致性测试），不改。

约束：

- skill 会被整目录复制到每个 harness 的技能目录（`hashTree`），运行时拿不到 ShipGate 的 `src/`。脚本必须自包含，只用 Node 内置模块。
- 本仓库是公开仓库（`scripts/check-sensitive.mjs` 把关）：skill 里只写 `~/` 相对路径，不写本机用户名、主目录别名、内网地址、本地盘符绝对路径、令牌。
- skill 的部署落点是 `~/.claude/skills/agent-fleet-ops/`，由 `shipgate install` 安装（不手工复制：手工复制会绕过 manifest，下次安装还要再处理一遍备份）。本机 `~/.agents/skills`、`~/.gemini/config/skills` 都指向 `~/.claude/skills`，装一次多端可见。

### 1.1 基线（2026-12-05，Windows · Node v24.22.1 · aislop 0.23.0）

```
$ node --test test/*.test.mjs
ℹ tests 145 / pass 140 / fail 1 / skipped 4
  失败：test/topology.test.mjs:32 antigravity 用例 —— 断言的是跟随链接后的真实路径，
  而本机 ~/.gemini/config/skills 是指向 ~/.claude/skills 的链接（由 CHG-20261205-rule-read-limit 修）
$ node scripts/migrate-skillpack.mjs --check
技能目录 31 个（26 full-dev + 5 shipgate）；命令 24；subagent 2            退出码 0
$ node scripts/check-sensitive.mjs        敏感扫描通过（245 files，0 命中）
$ node bin/shipgate.mjs spec check        ✔ 21 个变更契约成立
$ node bin/shipgate.mjs quality .         score 89 ≥ 80                     退出码 0
$ node bin/shipgate.mjs security .        本地静态安全审计通过               退出码 0
```

本机实况：`~/.gemini/GEMINI.md` 36,286 字节，托管区块 6,831 字节、起于第 29,442 字节；按「24,000 字节、整行截断」应保留前 308 行（23,901 字节）。

## 2. 设计

### 2.1 目录

```
skills/agent-fleet-ops/
├── SKILL.md                              铁律 + 六步流程 + 任务速查 + 索引
├── references/
│   ├── agent-cards.md                    每个 agent 一张配置卡（路径、上限、谁在写、坑），逐条带证据等级与日期
│   ├── host-profile.md                   本机档案：这台机器装了哪些 agent、技能目录怎么连、本机特有的坑
│   ├── evidence-and-verification.md      证据分级、每类事实怎么取证、装完怎么证明「真读到了」
│   └── failure-casebook.md               按症状查的故障案例
└── scripts/
    ├── agents.json                       机器可读的 agent 表（脚本与一致性测试的唯一数据源）
    ├── fleet-inventory.mjs               只读盘点的入口：参数、输出、退出码
    ├── inventory-inspect.mjs             盘点的读盘部分：agent、规则来源、技能根、manifest、本机档案对比
    ├── inventory-issues.mjs              盘点的隐患检查：每种隐患一个函数
    └── fit-rule-file.mjs                 规则文件拆分（默认干跑）
```

### 2.2 `scripts/agents.json`

```jsonc
{
  "schema": 1,
  "agents": [
    {
      "id": "antigravity",                 // 稳定 id，表内唯一
      "label": "Antigravity",
      "kind": "cli" | "desktop" | "ide" | "vscode-extension",
      "shipgate": "antigravity" | null,    // ShipGate 内置 harness id；null = 未接入
      "detect": ["~/.gemini/antigravity"], // 任一存在即判「已装」
      "unless": ["…"], "also": ["…"],      // 可选：unless 存在且 also 都不存在时判「未装」（gemini 与 antigravity 共用 ~/.gemini）
      "rules": {
        "file": "~/.gemini/GEMINI.md",     // 主规则文件；接入 ShipGate 的条目必须等于 harness 的 inject
        "also": ["…"],                     // 可选：它同样会整份读的其他规则文件
        "dirs": ["…"],                     // 可选：它会递归读的规则目录
        "limitBytes": 24000,               // 可选：单文件硬上限（字节）
        "limitChars": 40000                // 可选：单文件硬上限（字符）
      },                                   // 没有合适规则文件的条目写 {} 并给 noRules
      "noRules": "…", "noSkills": "…",     // 可选：说明为什么是空的
      "skills": ["~/.gemini/config/skills"],   // 读取用户级 skill 的目录，按读取顺序；没有就写 [] 并给 noSkills
      "legacy": ["…"],                     // 可选：ShipGate 旧版本写过、该 agent 已不读的落点
      "fit": {                             // 可选：fit-rule-file.mjs 的预设
        "side": { "dir": "~/.gemini/config/plugins/user-rules-ext", "file": "rules/ext.md", "name": "user-rules-ext" },
        "frontmatter": "trigger: always_on"
      }
    }
  ]
}
```

三条一致性规则，都由测试钉死：

1. **与 ShipGate 内置表**：标了 `shipgate` 的条目，`detect` 含 harness 的 `detect`、`rules.file` 等于 harness 的 `inject`、`skills` 含 harness 的 `skills`；内置表里每个 harness 都有对应条目。`limitBytes` 与 harness 的 `ruleLimitBytes` 是否一致，由 `CHG-20261205-rule-read-limit` 在 harness 表加上该字段后钉死。
2. **不留空条目**：每个条目有 `rules.file` / `rules.dirs` / 非空 `noRules` 之一，以及非空 `skills` 或 `noSkills`。
3. **文档不另造路径**：卡片原样写出表里的每个路径（含 `rules.also`、`rules.dirs`、`legacy`、`fit`）；本机档案总表里的每个 `~/` 路径都是该 agent 在表里的路径。

### 2.3 `scripts/fleet-inventory.mjs`

- 参数：`--home <dir>`（默认 `os.homedir()`）、`--table <agents.json>`、`--profile <本机档案.md>`（默认 `../references/host-profile.md`，写 `-` 关闭对比）、`--json`。退出码：0（无 error 级隐患）、1（有 error 级隐患，报告照常输出）、2（用法错误）。**任何情况下不写盘。**
- 顶部一行：`已装 N / 表内 M；其中看得到 ShipGate 的：规则 x/y，skill x/y`。y 只数有对应机制的 agent。
- 每个 agent 一块：已装 / ShipGate 接入与受管状态（读 `<home>/.config/shipgate/manifest.json`）/ 规则来源（文件：字节数或字符数、上限、超出多少；目录：几个规则文件）/ 技能根（是链接则给出指向与技能数）/ **可见**行。

「可见」是实测出来的，不是查 manifest：

| 项 | 判据 | ✓ / ✗ / — |
|---|---|---|
| 规则 | `rules.file`、`rules.also`、`rules.dirs` 里的文件，任一含 ShipGate 托管区块 | ✓ 有一处；✗ 都没有；— 条目没有规则来源 |
| skill | 任一存在且未断开的技能根里有 `shipgate` 这个 skill | ✓ 有；✗ 没有；— 条目没有 skills 机制 |

- 隐患检查（全部只报告）：

| code | 判据 | 级别 |
|---|---|---|
| `RULE_OVER_LIMIT` | 已装 agent 的 `rules.file` / `rules.also` 里的文件：字节数 > `limitBytes`，或字符数 > `limitChars` | error |
| `RULE_BLOCK_TRUNCATED` | 文件含托管区块，且区块起点 ≥ `limitBytes`（整块读不到）或区块终点 > `limitBytes`（读到前半段） | error |
| `BROKEN_SKILLS_ROOT` | 技能根是断开的链接 | error |
| `LEGACY_DIR` | 条目的 `legacy` 路径存在且非空 | warn |
| `EXT_UNMOUNTED` | `~/.dsh/extensions/<name>/` 存在，但任何一层 `cordis.patch.yml` 都没有 `id: <name>` | warn |
| `SUBAGENT_MISSING_NAME` | `~/.claude/agents/*.md` 的 frontmatter 缺 `name` | warn |
| `SHIPGATE_NOT_VISIBLE` | 已装 agent，规则或 skill 任一项「可见」为 ✗ | warn |
| `PROFILE_DRIFT` | 本机档案总表与实测已装清单不一致 | info |
| `SHARED_SKILLS_ROOT` | 多个路径指向同一份技能目录 | info |
| `SKILL_LINKS` | 技能目录里一部分 skill 是链接 | info |

- 纯函数 `buildReport(home, table, profile)`、`checkHarnessSync(table, harnesses)` 导出供测试；`main()` 只在直接运行时执行。

### 2.4 `scripts/fit-rule-file.mjs`

- 参数：`--home`、`--agent <id>`（取 `agents.json` 的预设；默认 `antigravity`）、`--limit`、`--margin`（默认 1024）、`--block-room`（默认 6900）、`--apply`。**不带 `--apply` 只打印计划。**
- 算法：按行读主文件 → 定位托管区块（`<!-- shipgate:begin vN -->` … `<!-- shipgate:end -->`）→ 以 `## ` 行把区块之前的部分切成「前言 + 章节」→ 取最长的前缀，使「前缀 + 区块 + 区块之后的行」≤ `limit − margin`；区块不在文件里时按 `--block-room` 预留 → 其余章节逐字搬进旁路文件。
- 旁路文件 = frontmatter（预设）+ 生成标记注释 + 一句说明 + 搬来的章节。插件清单 `plugin.json`（`{"name": …}`）缺失才写，已存在且内容不同则不覆盖并报告。
- 写盘：先把主文件备份为 `<主文件>.fleet-ops-bak.<YYYY-MM-DD>`，再写主文件与旁路文件；旁路文件已存在但没有生成标记 → 退出码 3，不覆盖。
- 重复运行（规则文件会被别的工具整份重渲染，拆分必须能重跑）：旁路文件带生成标记时，本次搬出的章节追加到它末尾；与旁路文件里已有章节逐字节相同的不再搬（不产生副本）；同名章节内容不同 → 退出码 3 并指出是哪一节，两份文件都不动。追加后旁路文件超过 `limit` → 退出码 3。
- 自检（写盘后重新读回）：主文件 ≤ `limit − margin` 且含完整区块；旁路文件 ≤ `limit`；两份文件的行多重集等于原文件。
- 退出码：0（完成或无需拆分）、2（用法错误）、3（放不下 / 旁路文件不是本脚本生成的）。

### 2.5 测试

用 `test/tmpdir.mjs` 的 `scratch()` 造假主目录；脚本一律以 `spawnSync` + `--home <假主目录>` 运行。`test/fleet-ops.test.mjs` 管盘点与三份文档的一致性，`test/fleet-ops-fit.test.mjs` 管拆分脚本。

1. 每个 `SKILL.md` 有 `name` / `description`（沿用全量用例）+ `agent-fleet-ops` 在必需清单里。
2. `agents.json` 与 `BUILTIN` 一致；把任一条路径改坏，`checkHarnessSync` 必须报出（能红）。
3. 表自检：id 唯一；每个条目有规则来源或 `noRules`、有技能根或 `noSkills`。
4. 卡片原样写出表里的每个路径；本机档案总表的每个 `~/` 路径都是该 agent 在表里的路径，总表的 id 都在表里。
5. 盘点：假主目录里造「超限规则文件 + 区块在截断区 + dsh 扩展未挂载」，报告含对应 code；运行前后目录清单与文件 mtime 不变。
6. 可见：已装、未接入的 agent（规则文件没有区块、技能根没有 `shipgate`）→ `SHIPGATE_NOT_VISIBLE`，消息写明缺的是「规则」还是「skill」；放进区块与 `shipgate/SKILL.md` 后隐患消失，顶部计数跟着变。
7. 字符上限：`limitChars` 的条目字符数超限 → `RULE_OVER_LIMIT`，按字符报告。
8. 档案对比：档案 id 与已装清单一致 → 不报 `PROFILE_DRIFT`；档案多一个、少一个、写了表里没有的 id → 报，并写明哪边多了什么。
9. 拆分：样本 36,286 字节 / 区块 6,831 字节 → 干跑不写盘；`--apply` 后主文件 ≤ 22,976、区块完整、行多重集守恒、旁路文件 ≤ 24,000、`plugin.json` 存在；再跑一次报告无需拆分且不改文件。
10. 拆分：旁路文件是外来文件 → 退出码 3；`--limit` 小到连前言都放不下 → 退出码 3；两者都不写盘。
11. 拆分：文件里没有区块时按 `--block-room` 预留，之后追加一个不超过预留量的区块仍 ≤ `limit − margin`。
12. 用法错误 → 退出码 2。

### 2.6 分发面同步

| 文件 | 改动 |
|---|---|
| `test/skills.test.mjs` | 必需清单加 `agent-fleet-ops`；标题「26 个 full-dev」→ 27 |
| `README.md`、`README.zh-CN.md` | 31 → 32（标题、锚点、清单、注释） |
| `package.json` | 版本 `0.5.0`；描述里 `31` → `32` |
| `templates/agents-snippet.md` | 注入区块里的「31 个开发 skill」→ 32 |

`skills/dev-host-init`、`docs/` 里与本 CHG 无关的数字漂移由 `CHG-20261205-rule-read-limit` 统一改准，不在这里重复改。

### 2.7 本机档案 `references/host-profile.md`

通用卡片回答「某个版本的 agent 怎么读配置」；本机档案回答「**这台机器**上装了什么、目录怎么连、有哪些本机特有的坑」。两页分开，各自的更新时机不同（卡片随 agent 升级，档案随本机装/卸与改链接）。

- **固定分节**：一页总表 / 技能目录怎么连 / 规则文件：谁在写、多大 / 本机特有的坑 / 本机没有或不适用的 / 在这台机器上的固定动作 / 维护规则。
- **一页总表**每行第一格是 `` `id` ``（与 `agents.json` 的 id 对应），列：名称与形态 / 版本 / 配置根 / 规则文件 / 技能根 / ShipGate。盘点脚本按这个格式读 id。
- **脱敏界线**：只写 `~/` 相对路径；不写用户名、主目录别名、内网地址、本地盘符绝对路径、凭据。链接指向主目录之外时，只写「指向哪里」，不写绝对路径。
- **档案是日期事实**：版本、字节数、技能数会变。档案里写明取证日期；盘点实测与档案不一致时报 `PROFILE_DRIFT`（info）——实测有、档案没有 =「本机多出」；档案有、实测没有 =「档案有而未探到」；档案里出现 `agents.json` 没有的 id =「档案写错」。完全一致时不报。
- `PROFILE_DRIFT` 是 info 级：换一台机器运行时它必然出现，这是正确行为（提醒「这一页不描述这台机器」），不该让脚本退出码变成 1。

## 3. 里程碑 → 独占文件

| M | 文件 | 改动 |
|---|---|---|
| M1 | `tasks/CHG-20261205-agent-fleet-ops/{PRD,SPEC,TRACEABILITY}.md` | 立契约 |
| M2 | `skills/agent-fleet-ops/**` | 新 skill（含本机档案） |
| M3 | `test/fleet-ops.test.mjs`、`test/fleet-ops-fit.test.mjs`、`test/skills.test.mjs` | 测试 |
| M4 | `README.md`、`README.zh-CN.md`、`package.json`、`templates/agents-snippet.md` | 分发面同步 |
| M5 | 部署 | 一次 `shipgate install`（与 `CHG-20261205-rule-read-limit`、harness 覆盖扩展合并为同一次安装，见各自的 TRACEABILITY）；skill 落在 `~/.claude/skills/agent-fleet-ops/` |
| M6 | 提交 | 需用户授权；推送后以 CI 结果回填 AC-14 |

## 4. 验收判据（AC）

- **AC-1** `node bin/shipgate.mjs spec check` 退出码 0，输出含 `CHG-20261205-agent-fleet-ops`。
- **AC-2** 先红：基线树（`git archive HEAD`）换入本 CHG 的 `test/fleet-ops.test.mjs`、`test/fleet-ops-fit.test.mjs` 后两个文件退出码 1（skill 目录不存在）。后绿：工作树上 `node --test test/fleet-ops.test.mjs test/fleet-ops-fit.test.mjs` 失败 0。
- **AC-3** 本机 `node skills/agent-fleet-ops/scripts/fleet-inventory.mjs` 列出全部 ShipGate 内置已装 agent；拆分前退出码 1，隐患报告含 antigravity 的 `RULE_OVER_LIMIT` 与 `RULE_BLOCK_TRUNCATED`。
- **AC-4** 盘点脚本对一个假主目录运行前后，目录内文件清单与 mtime 完全相同。
- **AC-5** 对真实 `~/.gemini/GEMINI.md` 的副本跑拆分：默认不写盘；`--apply` 后主文件 ≤ 22,976 字节且区块完整，旁路文件 ≤ 24,000 字节且带 `trigger: always_on`，行多重集守恒，`plugin.json` 存在；第二次 `--apply` 报告无需拆分且不写盘。
- **AC-6** 旁路文件为外来文件、或 `--limit` 放不下时，退出码 3，且假主目录无任何新文件。
- **AC-7** `agents.json` 与 `BUILTIN` 一致性用例通过，且对被改坏的条目能报出问题。
- **AC-8** `node scripts/migrate-skillpack.mjs --check` 退出码 0，输出「技能目录 32 个（27 full-dev + 5 shipgate）」。
- **AC-9** `node scripts/check-sensitive.mjs` 退出码 0（公开分发的 skill 含本机档案，但不含个人路径）。
- **AC-10** `node --test test/*.test.mjs` 失败 0（含基线上那条依赖本机链接的旧红——它由 `CHG-20261205-rule-read-limit` 修，记录时注明）。
- **AC-11** `node bin/shipgate.mjs quality .` 与 `node bin/shipgate.mjs security .` 均退出码 0。
- **AC-12** 本机部署后 `~/.claude/skills/agent-fleet-ops/` 是真实目录（不是链接），与仓库 `skills/agent-fleet-ops/` 逐字节一致，manifest 记录了它的哈希；`~/.gemini/config/skills/agent-fleet-ops/`、`~/.agents/skills/agent-fleet-ops/` 可达（同一份）。
- **AC-13** 本机真实文件：`node <skill>/scripts/fit-rule-file.mjs --apply` 之后 `~/.gemini/GEMINI.md` ≤ 22,976 字节、含完整托管区块，备份 `GEMINI.md.fleet-ops-bak.<日期>` 存在，`~/.gemini/config/plugins/user-rules-ext/` 下有 `plugin.json` 与 `rules/ext.md`；盘点脚本不再报 antigravity 的两条规则隐患。Antigravity 在新会话里确认读到旁路文件属于用户侧验证，如实记「待用户确认」。
- **AC-14** 推送后 GitHub Actions `ci`（main）成功；未推送则记「未执行」。
- **AC-15** 本机档案存在、七个分节齐全，一页总表逐行列出本机已装的 agent（行数 = 盘点的「已装 N」）；档案用例通过（总表 id 都在 `agents.json` 里，每个 `~/` 路径都是该 agent在表里的路径）；`check-sensitive` 0 命中。
- **AC-16** 本机盘点的顶部计数与逐个 agent 的「可见」行自洽：✓ 的个数等于 `x/y` 里的 `x`，每个 ✗ 都对应一条 `SHIPGATE_NOT_VISIBLE`（部署前、部署后各记一次实测数字）。
- **AC-17** `PROFILE_DRIFT`：本机盘点在档案与实测一致时不报；把档案里的一个 id 改掉后再跑，同一条隐患里写明「本机多出」与「档案有而未探到」各一个。
- **AC-18** Claude Code 新会话里能列出 `agent-fleet-ops`（非交互方式启动一次新会话问它；启动不了就如实记「待用户确认」）。

## 5. 回滚

- `git revert` 本次提交，恢复 skill 目录、测试、文档与版本号。
- 已装机器：重跑 `shipgate install` 不会删除 skill 目录；需要时 `shipgate install --prune` 会清掉 manifest 记录过的 `agent-fleet-ops`。
- 已拆分的规则文件：把 `GEMINI.md.fleet-ops-bak.<日期>` 复制回 `GEMINI.md`，删除插件目录 `~/.gemini/config/plugins/user-rules-ext/`。
