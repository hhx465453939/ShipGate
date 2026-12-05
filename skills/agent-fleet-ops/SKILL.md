---
name: agent-fleet-ops
description: 多 agent 运维。本机装了哪些编码 agent、各自的配置根 / 规则文件 / 技能根 / MCP 配置在哪、规则文件的读取上限是多少、还有谁在写它、装完怎么证明 agent 真读到了。内附本机档案（维护机上装了哪些 agent、技能目录怎么连、本机特有的坑）。给所有 agent 装 skill、改全局规则、全局部署 ShipGate、排查「装了但不生效」「规则文件被截断」「落点写错」「包在但命令没了」时使用。当用户说「本机有哪些 agent」「给所有 agent 装/更新 xx」「antigravity 读不到」「GEMINI.md 超过 24K」「全局部署」时触发。
---

# 多 agent 运维

一句话：**「装好了」= agent 在新会话里真的读到了。** 文件在盘上、`status` 全绿，都不算。

## 本机档案

[references/host-profile.md](references/host-profile.md) 是**这一台机器**的实况：装了哪 19 个 agent（逐个列明形态、版本、配置根、规则文件、技能根、ShipGate 接入状态）、技能目录怎么连、规则文件有谁在写、本机特有的 11 个坑、在这台机器上做事的固定动作。处理本机的事先读它。

- 盘点脚本每次运行都拿档案和实测对比。输出顶部写「与实测一致」→ 照档案办事；写「不一致」→ 看隐患 `PROFILE_DRIFT`：本机变了就更新档案，换了一台机器就以实测为准、别照搬档案。
- 档案会过期（装/卸 agent、改链接、agent 升级）。它是日期事实，拿不准以盘点实测为准。

## 铁律

1. **先盘点，后动手。** 第一条命令永远是盘点脚本；卡片和本机档案是起点，不是事实本身。
2. **不猜路径。** 卡片里没有的 agent、版本对不上的事实，先取证（[evidence-and-verification.md](references/evidence-and-verification.md)）；没有程序级或官方文档级证据，不往磁盘写。
3. **改规则文件前查三件事：** 读取上限多少字节、还有谁在写这个文件、ShipGate 托管区块落在第几字节。
4. **写盘三件套：** 先干跑 → 写前备份 → 让那个 agent 在新会话里确认读到了（哨兵法）。
5. **用脚本，不手抄。** 盘点、拆分都有脚本；手抄十几 KB 一定出错。
6. **分发内容脱敏。** 进公开仓库或共享 skill 的文字只写 `~/` 相对路径；不输出任何配置文件里的令牌、密钥。

## 流程

| 步 | 做什么 | 产出 |
|---|---|---|
| S1 盘点 | `node scripts/fleet-inventory.mjs`（只读；加 `--json` 给程序用） | 已装哪些、每个 agent 看不看得到 ShipGate（规则 / skill）、隐患清单（error / warn / info）、本机档案与实测是否一致 |
| S2 查资料 | 本机的事读 [references/host-profile.md](references/host-profile.md)；按 agent 读 [references/agent-cards.md](references/agent-cards.md) | 规则文件、上限、技能根、MCP 配置、钩子、坑 |
| S3 取证 | 卡片与实测对不上、或卡片标着「未核实」时才做 | 带等级与日期的新事实，回填卡片 |
| S4 执行 | 装 skill 走各 agent 的技能根；装 ShipGate 用 `shipgate-install`；超限用 `scripts/fit-rule-file.mjs` | 先看干跑结果，再 `--apply` |
| S5 验证 | 按 [evidence-and-verification.md](references/evidence-and-verification.md) §3 让 agent 自己读一遍 | 「读到了」的证据，而不是「写进去了」 |
| S6 回填 | 新坑写进 [references/failure-casebook.md](references/failure-casebook.md)；路径或上限变了改卡片和 `scripts/agents.json`；本机变了（装/卸 agent、改链接）改本机档案 | 下一个 agent 不用再踩一遍 |

## 任务速查

| 要做的事 | 从哪开始 |
|---|---|
| 本机有哪些 agent、哪里不对劲 | S1；看隐患清单，error 先处理 |
| 这台机器装了什么、目录怎么连、本机有哪些坑 | 直接看本机档案 [references/host-profile.md](references/host-profile.md)；拿不准档案是否最新就先跑 S1 |
| 「全局部署」到底覆盖了哪些 agent | S1 顶部的「看得到 ShipGate 的」计数，加上隐患里的 `SHIPGATE_NOT_VISIBLE`。`shipgate status` 只看受管的 harness，没接入的 agent 它不管；盘点脚本是按 agent 实际的读取路径实测的 |
| 给所有 agent 装一个 skill | 卡片里每个 agent 的「技能根」；`SKILL.md` 必须带 `name`（小写连字符，与目录同名）和 `description`；技能根是链接的（清单里有 `SHARED_SKILLS_ROOT`）只装一次 |
| 全局部署 / 更新 ShipGate | `shipgate-install` skill 装完后，用本 skill 的 S1 + S5 验收：`shipgate doctor` 退出码 0 只说明产物在，读没读到要 agent 确认 |
| 规则文件超过读取上限（清单报 `RULE_OVER_LIMIT` / `RULE_BLOCK_TRUNCATED`） | 该 agent 卡片有 `fit` 预设的：`node scripts/fit-rule-file.mjs`（干跑）→ `--apply`；没有的：按卡片手动精简 |
| 「装了但 agent 没反应」 | [failure-casebook.md](references/failure-casebook.md) 按症状查 |
| 把一个新 agent 接进 ShipGate | [evidence-and-verification.md](references/evidence-and-verification.md) §4 的取证清单，四项都拿到程序级证据再谈适配 |

## 两个脚本

```bash
# 只读盘点。退出码 0 没有 error 级隐患；1 有；2 用法错误。不写盘。
node scripts/fleet-inventory.mjs [--home <主目录>] [--profile <本机档案.md>|-] [--json]
#   --profile 默认是 references/host-profile.md；写 - 不对照档案。

# 把超限的规则文件拆成「主文件 + 旁路文件」，整段章节原样搬走，一行不丢。
node scripts/fit-rule-file.mjs                       # 干跑：只打印计划
node scripts/fit-rule-file.mjs --apply               # 写盘：先备份 <主文件>.fleet-ops-bak.<日期>
# 退出码 0 拆好或不需要拆；2 用法错误；3 放不下 / 旁路文件不是本脚本生成的 / 同名章节内容冲突。
# 撤销：把备份复制回去，删除旁路插件目录。
```

`agents.json` 是脚本与配置卡的共同数据源：路径、读取上限、ShipGate 对应的 harness 都记在那里，卡片负责解释和给证据。两处要一起改。盘点脚本拆成三个文件：`fleet-inventory.mjs`（参数与输出）、`inventory-inspect.mjs`（读盘）、`inventory-issues.mjs`（隐患检查）；它们要放在同一个目录里。

盘点里每个已装 agent 的「可见」行是实测出来的，不是查 manifest：**规则**看托管区块在不在它的读取路径里；**skill**看它的技能根里有没有 ShipGate 必带的 `shipgate`。`—` 表示这个 agent 没有对应的机制（如 Qwen Code 没有 skills）。

## 文件索引

- [references/host-profile.md](references/host-profile.md)：本机档案——这台机器装了哪些 agent（一页总表）、技能目录怎么连、规则文件谁在写、本机特有的坑、固定动作、维护规则。
- [references/agent-cards.md](references/agent-cards.md)：每个 agent 一张卡（配置根、规则文件与上限、技能根、命令、子代理、MCP、钩子、坑），逐条带证据等级、取证版本与日期。
- [references/evidence-and-verification.md](references/evidence-and-verification.md)：证据怎么分级、每类事实怎么取证、装完怎么证明「真读到了」、新 agent 接入 ShipGate 的取证清单。
- [references/failure-casebook.md](references/failure-casebook.md)：按症状查的故障案例，每条有判据和处理办法。
