---
change_id: CHG-20261205-agent-fleet-ops
version: 2
status: approved
approved_by: maintainer
approved_at: 2026-12-05
---

# PRD — 多 agent 运维 skill：`agent-fleet-ops`

> **v2（2026-12-05）**：按维护者当天的反馈修订三处——(1) 部署落点写明：这个 skill 要装进 `~/.claude/skills`（随 `shipgate install`），不是只留在仓库里；(2) 新增目标 G5「本机档案」，把本机的 agent 实况明确写进 skill；(3) 盘点增加「可见」实测，agent 表扩到 19 个（补上 CodeBuddy、WorkBuddy、Cline、Roo Code、GitHub Copilot、Grok CLI、Qoder CLI、Qwen Code、OpenCode、Kiro、Trae、ZCode）。v1 其余内容不变。

## 1. 背景（有据可查）

本机同时装着十几个编码 agent，配置目录、规则文件、技能根各不相同。2026-12-05 做一次「装了哪些、配置在哪、ShipGate 覆盖到哪」的盘点用了二十多次工具调用，结论只留在那次会话里；下一次换一个 agent 来做，还得从零再盘一遍。

同一天在本机实到的四类「装了 ≠ 生效」：

| 现象 | 证据 |
|---|---|
| 分发物写进了 agent 不读的目录 | `~/.gemini/antigravity/global_skills/`（31 个）与 `global_workflows/`（24 个）是 ShipGate 0.4.0 写的；Antigravity 2.38.0 只读 `~/.gemini/config/`。`shipgate status` / `doctor` 当时照样全绿 |
| 规则文件被静默截断 | `~/.gemini/GEMINI.md` 36,286 字节；Antigravity 自己的会话里该文件以 `<truncated 12386 bytes>` 结尾。按「上限 24,000 字节、整行截断」算是截掉 12,385 字节（差 1 字节是行尾计法），按 24,576 算是 11,712——只有 24,000 对得上。`language_server.exe` 里有 `%s<truncated %d bytes>` 模板。ShipGate 区块从第 29,442 字节开始，整个在截断区里 |
| 扩展落了盘但没挂载 | `~/.dsh/extensions/aislop-hook/` 存在；`~/.dsh/profiles/desktop/cordis.patch.yml` 里 `aislop` 命中 0 次（`enforce-rules` 在第 7562 行挂了） |
| 分发进去了但宿主不注册 | `~/.claude/agents/{context-builder,debug-executor}.md` 当时缺 frontmatter `name`（0.4.1 已修，本机分发物仍是 0.4.0） |

规则文件还不止一个写入者：`dev-host-init` 的 `render-now.py` 每次把同一份正文覆写到四个镜像（`~/AGENTS.md`、`~/.claude/CLAUDE.md`、`~/.codex/AGENTS.md`、`~/.gemini/GEMINI.md`），agent-config-bridge 桥接 pi / dsh / kimi，aislop 安装器写 `@AISLOP.md`，ShipGate 追加托管区块。直接改文件，下一次别人渲染就没了。

现有 skill 的缺口：

- `shipgate-install` 只管 ShipGate 自己的分发物，只认内置 harness，没有「装完验证 agent 真读到」这一步；
- `dev-host-init`、`agent-hard-gates` 各管一段，没有一处按 agent 记录「配置根、规则文件、技能根、上限、谁在写」；
- 没有任何 skill 认识 ShipGate 未适配的 agent（Qwen Code、OpenCode、Kiro、Trae 等）。

## 2. 目标与非目标

### 目标

- **G1** 新增随包分发的 skill `agent-fleet-ops`：`SKILL.md` 给铁律与固定流程，`references/` 按 agent 保存经取证的配置卡、取证与验证方法、故障案例。
- **G2** 只读盘点脚本 `scripts/fleet-inventory.mjs`：一次列出装了哪些 agent、配置根、规则文件字节数（或字符数）与是否超限、技能根是否共享、ShipGate 受管状态，以及已知的「装了不生效」隐患；对每个已装 agent **实测**它看不看得到 ShipGate（规则 / skill 两项），把没接入的 agent 逐个列出来；把实测结果与本机档案对比，不一致时报 `PROFILE_DRIFT`。
- **G3** 规则拆分脚本 `scripts/fit-rule-file.mjs`：把超过读取上限的规则文件按章节拆成「主文件 + 旁路文件」，一个字节不丢，默认干跑。
- **G4** 同步分发面：skill 数 31 → 32（`README.md`、`README.zh-CN.md`、`package.json`、`templates/agents-snippet.md`），版本 0.4.2 → 0.5.0（新增分发物，次版本号）。
- **G5** 本机档案 `references/host-profile.md`：把这台机器上装了哪些 agent（逐个列明名称、形态、版本、配置根、规则文件、技能根、ShipGate 接入状态）、技能目录之间怎么连、谁在写规则文件、本机特有的坑，明确写进 skill。任何 agent 打开 skill 就能读到，不依赖某一次会话的记忆。

### 非目标

- 不改 ShipGate 的安装器、闸与 harness 表——另立 `CHG-20261205-rule-read-limit`。
- 不给未适配的 agent 做适配；没适配的 agent 只记录现状与证据。适配需要每个路径都有程序级证据，做多少、做哪些由证据决定，不属于本 CHG。
- 盘点脚本不写盘、不修任何东西；拆分脚本不自动运行，也不进 `shipgate install`。
- 本机的**与 agent 运维有关的事实**（装了哪些、目录怎么连、特有的坑）写进 skill 的本机档案（G5）；不写进去的是能认出这台机器或这个人的信息：用户名、主目录别名、内网地址、本地盘符绝对路径、凭据。路径一律写 `~/` 相对形式。

## 3. 用户故事

1. 作为任意一个编码 agent，我被要求「给所有 agent 装个 skill」时，能一条命令知道本机有哪些 agent、各自的技能根在哪、哪个是共享链接，而不是挨个目录翻。
2. 作为运维 agent，我改某个 agent 的规则文件前，能查到这个文件的上限是多少、还有谁在写它，改完知道怎么证明 agent 真读到了。
3. 作为维护者，我希望 skill 里的路径有证据等级和核实日期，过期能被看出来，而不是把印象当事实。
4. 作为 Antigravity 用户，我希望规则文件超限时有一条安全的命令把它拆开，而不是手抄 13 KB 到另一个文件。
5. 作为维护者，我希望 skill 里有一页写明「本机装了哪些 agent、目录怎么连、本机特有的坑」——换任何一个 agent 来都能直接读到，而不是只有当初做盘点的那次会话知道。

## 4. 依赖与风险

| 项 | 说明 |
|---|---|
| 依赖 | 脚本只用 Node 内置模块（Node ≥ 20），因为 skill 会被复制到每个 harness 的技能目录，运行时拿不到 ShipGate 的 `src/` |
| 依赖 | skill 的 agent 表与 ShipGate 的 harness 表是两份数据。用单测把两者钉在一起：凡标了 `shipgate` id 的条目，其探测路径、规则文件、技能根、上限必须与 `src/harness/index.mjs` 一致 |
| 风险 1 | 证据会过期（agent 升级后换路径、改上限）。缓解：每条事实带等级与日期；`SKILL.md` 明写「以脚本实测为准，卡片只是起点」 |
| 风险 2 | 拆分脚本改的是用户手写的规则文件。缓解：默认干跑；写盘前备份；只搬整段章节，搬完自检字节数；旁路文件不是自己生成的就拒绝覆盖 |
| 风险 3 | 旁路文件用到的插件规则机制只有官方文档证据（B 级），尚未在新会话里实测。缓解：最坏情况等于不拆（尾部章节本来就读不到），不引入回退；`SKILL.md` 要求拆完由该 agent 在新会话里确认 |
| 风险 4 | 本机档案会过期（装/卸了 agent、改了链接、agent 升级后换了上限）。缓解：盘点脚本每次运行都拿档案与实测对比，不一致报 `PROFILE_DRIFT` 并说明哪边多了什么；单测钉住档案总表里的每个路径都在 `agents.json` 里，两处不漂移 |
| 风险 5 | 本机档案随公开包分发。缓解：只写 agent 的目录结构与运维事实，不写用户名、别名、内网地址、本地盘符路径、凭据（§2 非目标的界线）；`check-sensitive` 把关 |
| 回滚 | `git revert` 本次提交；已装机器重跑 `shipgate install` 不会删除 skill 目录，按 manifest 记录手工处理 |

## 5. 成功指标

- 盘点脚本在本机一次输出全部已装 agent，且运行前后主目录无任何文件变化（测试断言）。
- 拆分脚本对一份 36,286 字节、含 6,831 字节托管区块的样本：主文件 ≤ 24,000 − 余量、区块完整留在主文件、两份文件的行集合与原文件相等；第二次运行报告无需拆分且不改任何文件。
- skill 表与 harness 表一致性用例：改坏任一侧即红。
- 盘点输出顶部一行给出「看得到 ShipGate 的：规则 x/y，skill x/y」，与逐个 agent 的「可见」行自洽；没接入的 agent 逐个列在 `SHIPGATE_NOT_VISIBLE` 里。
- 本机档案的总表与盘点实测一致时，盘点不报 `PROFILE_DRIFT`；把档案里的一个 id 改掉即报。
- skill 装在 `~/.claude/skills/agent-fleet-ops/`（真实目录，不是链接），Claude Code 新会话能列出它。
- 四条仓库检查 + quality + security 全部退出码 0；本机部署后 `~/.claude/skills/agent-fleet-ops/` 与仓库逐字节一致。

## 6. Definition of Ready / Done

**DoR**：四类失效现象都有本机实测证据（§1）；agent 配置卡的每条路径带证据等级；脚本范围与边界写清（见 SPEC §1、§2）；运行时零新依赖。

**DoD**：三件套成立（`spec check` 过并含本 CHG）；文件改完；四条检查 + quality + security 全绿；本机部署后验收通过（skill 在 `~/.claude/skills` 下、档案与实测一致）；TRACEABILITY 每条 AC 填实测输出，不许预先勾选。发布（打 tag）不在本 CHG 的授权范围内。
