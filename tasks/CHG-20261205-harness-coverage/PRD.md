---
change_id: CHG-20261205-harness-coverage
version: 1
status: approved
approved_by: maintainer
approved_at: 2026-12-05
---

# PRD — 把有程序级证据的 7 个 agent 接进 ShipGate

> 授权来源：维护者 2026-12-05 的指令「全局部署 shipgate」与「其他你说的任务」（把 ShipGate 扩展到没覆盖到的 agent，每个路径都要有程序级证据）。本 CHG 只做仓库改动；本机落地并进 `CHG-20261205-agent-fleet-ops` TRACEABILITY 记录的那一次 `shipgate install`。

## 1. 背景（有据可查）

2026-12-05 部署 ShipGate 0.5.0 之后，本机盘点的顶部计数是「规则 11/18，skill 15/18」，隐患里有 8 条 `SHIPGATE_NOT_VISIBLE`。逐个核对 `agent-fleet-ops` 的配置卡（证据分级见 `skills/agent-fleet-ops/references/evidence-and-verification.md`）：

| agent | 现在为什么看不到 | 技能根 | 规则文件 | 四项是否都有 A 级证据 |
|---|---|---|---|---|
| Kiro | 技能根不读任何共享目录 | `~/.kiro/skills` | `~/.kiro/steering/` 下的 `.md`（递归读，无固定上限） | 是（0.12.200） |
| Trae | 同上 | `~/.trae/skills` | `~/.trae/user_rules.md` | 是（3.5.73）；上限数值由服务端下发、未核实 |
| WorkBuddy | 同上 | `~/.workbuddy/skills` | 没有合适的（人设文件应用自己会改写，`MEMORY.md` 是用户笔记） | 是（5.11.3）；规则一项的结论是「不放」 |
| CodeBuddy | IDE 能扫到 `~/.claude/skills`，但命令行只读第一个技能根；规则没有 | `~/.codebuddy/skills` | `~/.codebuddy/rules/` 下的 `.md` / `.mdc` | 是（IDE 1.106.1 · 命令行核心 2.176.0）；IDE 的上限未核实 |
| Qoder CLI | 规则没有（skill 经 `~/.agents/skills` 已可见） | `~/.qoder/skills`、`~/.agents/skills` | `~/.qoder/AGENTS.md` | 是（1.1.3） |
| Cline | 规则没有（skill 经 `~/.agents/skills` 已可见） | `~/.cline/skills`、`~/.agents/skills` | `~/.cline/rules/*.md`、`~/.agents/AGENTS.md` | 是（4.1.28） |
| Qwen Code | 规则没有；**没有 skills 机制** | 无 | `~/.qwen/QWEN.md` | 是（0.0.13） |
| Roo Code | 规则不是文件（存在 VS Code 的 globalState）；`~/.roo/rules/` 的加载条件未实测 | `~/.roo/skills`、`~/.agents/skills` | — | **否**（规则一项缺证据） |

OpenCode、Grok CLI、GitHub Copilot 三个会直接读 `~/.claude/CLAUDE.md` 与 `~/.claude/skills`，已经被 Claude Code 那一份覆盖，盘点里是 ✓，不需要适配。

## 2. 目标与非目标

### 目标

- **G1 接进内置表**：上表前 7 个 agent 各加一条内置 harness，每个路径都与配置卡里 A 级的事实相同，代码注释写明依据。
- **G2 落点选择有理由**：Qoder、Cline 用它们也会读的共享技能根 `~/.agents/skills`（与 pi、dsh 同一份，不多占一份磁盘）；CodeBuddy、WorkBuddy、Kiro、Trae 用各自的技能根；Qwen 只注入规则区块。
- **G3 表、卡、档案、文档一起改**：`agents.json` 的 `shipgate` 字段翻过来，配置卡与本机档案的「未接入」改掉；README、`docs/HARNESS.md`、`shipgate-install` skill、注入区块模板里的名单与数量（内置 9 → 16）同步。
- **G4 拆分预留不被模板撑破**：`fit-rule-file.mjs` 为托管区块预留的字节数不小于区块的实际大小，并用测试钉住。

### 非目标

- 不给新接入的 agent 挂命令、子代理、钩子：格式是否兼容没有证据，留空，不硬造目录。
- 不接 Roo Code（规则一项没有 A 级证据）。
- 不在 ShipGate 里做按字符计的上限检查：CodeBuddy 的 40,000 是字符上限，由 `agent-fleet-ops` 盘点脚本按字符查；ShipGate 给 CodeBuddy 写的是专用文件，不写 `ruleLimitBytes`。
- 不替用户做「真读到了」的验证：那是各 agent 新会话里的哨兵确认，如实记「待用户确认」。

## 3. 用户故事

1. 作为同时装了 Kiro、Trae、WorkBuddy 的人，我希望 `shipgate install` 之后它们也能看到 ShipGate 的 skill 和规则，而不是只有盘点脚本报一句「看不到」。
2. 作为换机器部署的人，我希望内置表里的路径都有据可查，不会把文件写到一个没人读的目录。
3. 作为维护者，我希望以后有人改了注入区块模板，预留字节数不够时测试会变红，而不是等到 Antigravity 读不到区块才发现。

## 4. 依赖与风险

| # | 风险 | 对策 |
|---|---|---|
| 1 | 路径取证时的 agent 版本与本机不同，升级后路径变了 | 代码注释写明取证版本；卡片注明「版本变了就重取证」；装完用哨兵法确认 |
| 2 | 共享技能根被多个 harness 引用，`revoke` 一个会动到别的 | 这是 pi / dsh 已有的性质，盘点脚本会报 `SHARED_SKILLS_ROOT` 说明；文档写明 |
| 3 | 往用户自己的单文件规则（Trae `user_rules.md`、Qoder `AGENTS.md`、Qwen `QWEN.md`）里追加区块 | 只追加托管区块、首次修改前留 `.shipgate-bak.<日期>`；本机这三个文件现在都不存在，等于新建 |
| 4 | 模板里的 harness 名单变长，区块超过拆分脚本的预留值 | 预留值上调，并加用例：`renderBlock` 的字节数 + 余量 ≤ 默认预留值 |

## 5. 成功指标

- 本机部署后盘点顶部：`规则 17/18，skill 18/18`（剩下那 1 条是 Roo Code 的规则，明确不接）；`SHIPGATE_NOT_VISIBLE` 从 8 条降到 1 条。
- `shipgate status`：受管的 harness 从 8 个变成 15 个，全部 0.5.0、32 个 skill；`shipgate doctor` 退出码 0。

## 6. 完成定义（DoD）

1. 契约三件套齐全，`shipgate spec check` 通过。
2. 新增用例先红后绿；全量测试、技能包体检、敏感扫描、quality 闸、安全闸全部通过。
3. 文档、两个 skill、注入模板同步，不再出现「内置 9 个」。
4. 本机落地结果逐条写进 TRACEABILITY；需要用户侧确认的如实标注。
