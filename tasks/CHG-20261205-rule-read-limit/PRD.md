---
change_id: CHG-20261205-rule-read-limit
version: 1
status: approved
approved_by: maintainer
approved_at: 2026-12-05
---

# PRD — 规则文件读取上限：能测出来、能停用旧落点、重渲染不再复发

> 授权来源：维护者 2026-12-05 的指令「核查 Antigravity 说的目录和 24K rule 问题，一趟解决掉」「其他你说的任务」。本 CHG 只做仓库改动；本机落地并进 `CHG-20261205-agent-fleet-ops` 记录的那一次 `shipgate install`。

## 1. 背景（有据可查）

**问题一：区块在文件里，但 agent 读不到，工具全绿。**

| 事实 | 证据 |
|---|---|
| Antigravity 每个规则文件只读前 **24,000 字节**，在最后一个换行处截断 | A：本机实到 `<truncated 12386 bytes>` 与 36,286 − 24,000 对得上；`language_server.exe` 里有 `%s<truncated %d bytes>` 模板 |
| 本机 `~/.gemini/GEMINI.md` 36,286 字节，托管区块排在第 29,442–36,273 字节 | 盘点脚本实报 `RULE_OVER_LIMIT`、`RULE_BLOCK_TRUNCATED` |
| 超限不是 ShipGate 一家造成的：`dev-host-init` 的 `render-now.py` 渲染出来的正文约 29.4 KB（托管区块标记之前就有 29,442 字节），本身已经超了约 5.4 KB；`shipgate install` 再把 6.8 KB 的区块追加到末尾 | A：脚本源码（整份覆写四个镜像）+ 本机文件 |
| `shipgate doctor` / `status --strict` 只查「区块在、版本对」，不看 agent 读不读得到 | A：`src/gates/ship.mjs` |

**问题二：旧落点没人清。** ShipGate 0.4.0 把 Antigravity 的 skills / workflows 写进了 `~/.gemini/antigravity/global_skills/`（31 个）与 `global_workflows/`（24 个）；0.4.2（`CHG-20261204-antigravity-config-paths`）把落点改到 `~/.gemini/config/`，但旧目录没有任何机制去停用。`--prune` 只管当前技能根里「包里已经没有的 skill」。本机 manifest 里 antigravity 的 31 + 24 条记录，哈希与旧目录里的文件逐个对得上。

**问题三：修好了还会复发。** `render-now.py` 每次运行都把四份规则主文档整份重写：正文回到约 29.4 KB，原先由 `shipgate install` 写入的托管区块被一并移走（进了 `*.hostinit-bak.*` 备份），skill 文档里没有一句话提到这件事。

**问题四：一条依赖本机目录形态的测试。** `test/topology.test.mjs` 的 antigravity 用例断言的是「跟随链接之后」的 skills 路径；本机 `~/.gemini/config/skills` 是指向 `~/.claude/skills` 的链接，所以本机全量测试永远是 1 红，CI 看不到。

**问题五：一段没人管的旧区块。** 本机通用的 `~/AGENTS.md`（39,078 字节，2026-11-29 渲染）第 436–517 行留着 ShipGate **0.2.1** 的 v3 托管区块（「27 个开发 skill + 4 道闸」）。内置 harness 表从来没有哪一个以它为注入文件（A：`git log --all -S"~/AGENTS.md" -- src` 无命中），所以 `shipgate doctor` / `status` 不看它，盘点脚本也不扫它：两边都是绿的，文件里却躺着三版之前的规则。它是不是真被哪个 agent 读到，没有程序级证据（agent 卡里没有谁把它记成规则文件）。处置：本机落地时备份后把这一段移除；「没人管的文件里出现托管区块 / 各文件区块版本不一致」这类情况的盘点归 `CHG-20261205-agent-fleet-ops`（agent-fleet-ops）。

**核实过、决定不改的一件事：Antigravity 的 workflows 落点保留。** Antigravity 说「workflows 已过时，24 个里 19 个与 skill 重名」。核对结果：过时属实（内置 `migrate-workflows`，B），但当前框架 44.9.1 **仍然读取** `~/.gemini/config/global_workflows/`（A：语言服务器程序里的路径说明）；24 个命令里 19 个与 skill 同名，另外 5 个（`api-first`、`debug`、`gh-actions`、`loop`、`overnight`）没有同名 skill，取消落点就丢这 5 个命令。所以 `commands` 不动，本 CHG 只停用**不被读取**的两个旧目录。

## 2. 目标与非目标

### 目标

- **G1 测得出来**：ship 闸按 agent 的读取上限检查托管规则文件——区块被截断是 error（闸变红），只有上限之后的内容丢是 warn（提醒但不拦）；`install`、`doctor`、`status --strict` 都给同一条结论和可直接执行的拆分命令。
- **G2 上限有唯一出处**：harness 表写明 `ruleLimitBytes`（antigravity 24,000、dsh 65,536、zcode 102,400，均为 A 级证据），与 `agent-fleet-ops` 的 agent 表用测试钉住，两边改得不一样就红。
- **G3 旧落点能安全停用**：`shipgate install --prune` 只停用「manifest 记过、且哈希与 manifest 一致」的旧落点条目，目录空了才删目录；没记的、改过的一律不动并由 `doctor` 指名列出。
- **G4 重渲染不再复发**：`dev-host-init` 渲染完（全局作用域）自己收尾——`GEMINI.md` 超限时自动用 `fit-rule-file.mjs` 拆分并为托管区块留位；渲染前的文件里有 ShipGate 托管区块的，用 `shipgate inject --harness <这些文件对应的 harness>` 原样写回——只写给原本就有区块的文件，不顺带给别的 agent 新添。两步失败都只告警，不打断渲染。
- **G5 测试与文档跟上**：修掉依赖本机目录形态的测试；文档、`shipgate-install` / `dev-host-init` 两个 skill、`AGENTS.md` 硬约束同步。

### 非目标

- 安装器不替用户搬规则正文：`shipgate install` 只检测、给命令。规则正文是用户的资产，能搬它的只有写出这份正文的工具（`dev-host-init`）。
- 不改 Antigravity 的 `commands` 落点（见背景末段）。
- 不管项目级的 `GEMINI.md` / `AGENTS.md`（旁路文件是用户级插件机制，没有项目级预设）。
- 不验证 Antigravity 是否真的加载了旁路插件文件——那是用户侧确认项，如实记「待用户确认」。
- 不做 harness 覆盖扩展（新增 Kiro / Trae / CodeBuddy 等）——另立契约。

## 3. 用户故事

1. 作为运维者，我希望「区块根本读不到」的时候 `shipgate doctor` 是红的，而不是告诉我一切一致。
2. 作为 Antigravity 用户，我希望新会话能读到完整的 ShipGate 规则，被挪走的章节也还在。
3. 作为重跑 `/dev-host-init` 的人，我希望跑完不会悄悄回到超限状态、也不会把 ShipGate 区块弄丢，更不需要自己记住两条善后命令。
4. 作为从 0.4.0 升级上来的用户，我希望 `--prune` 把没人读的旧目录清掉，且绝不碰我自己放进去的或改过的文件。
5. 作为在本机跑全量测试的人，我希望测试结果不取决于我的主目录里有没有链接。

## 4. 依赖与风险

| # | 风险 | 对策 |
|---|---|---|
| 1 | 停用旧落点是删除类动作，判错就丢文件 | 只删「manifest 记过 + 树哈希/文件哈希与 manifest 一致」的条目；不跟随链接；目录空了才删；干跑不写盘；本机执行前另做一份手工备份 |
| 2 | ship 闸的 `ok` 从「零 finding」改成「零 error」，语义变了可能放过问题 | 只新增两种 code，均为本 CHG 定义；warn 只允许出现在「区块完好、仅上限之后丢」这一种情形；用例把 warn / error 的分界钉死 |
| 3 | 渲染器去调 `node` 和 `shipgate`，环境里没有就失败 | 两步都是「尽力而为」：找不到、跑不起来、退出码非 0 → 打印告警和可照抄的命令，渲染结果照常写完 |
| 4 | 上限数字写错或过时 | harness 表与 agent 表各写一份，用测试钉成必须相等；每条都带证据等级 |
| 5 | 拆分时为托管区块预留的字节数小于区块实际大小 | 预留值 6,900 字节对 6,831 字节的区块；模板改动后在本机部署时实测「装完 ≤ 24,000」 |

## 5. 成功指标

- 本机部署后：`~/.gemini/GEMINI.md` ≤ 24,000 字节且托管区块完整；`shipgate doctor` 退出码 0。
- 盘点脚本不再对 antigravity 报 `RULE_OVER_LIMIT`、`RULE_BLOCK_TRUNCATED`、`LEGACY_DIR`。
- 两个旧目录消失，`~/.gemini/antigravity/` 本身还在（探测信号不动）。
- 本机全量测试 0 失败。
- 在隔离的假主目录里跑一遍 `render-now.py`：`GEMINI.md` 落在 24,000 字节以内、旁路文件存在；渲染前带托管区块的四份注入文件（`~/.claude/CLAUDE.md`、`~/.codex/AGENTS.md`、`~/.gemini/GEMINI.md`、`~/.pi/agent/APPEND_SYSTEM.md`）区块都回来了，没带的文件不新添；真实主目录里各文件的修改时间不变。
- 本机落地后 `~/AGENTS.md` 里不再有 ShipGate 托管区块（备份后移除），其余正文一字不动。

## 6. 完成定义（DoD）

1. 契约三件套齐全，`shipgate spec check` 通过。
2. 新增用例先红后绿；全量测试、技能包体检、敏感扫描、quality 闸、安全闸全部通过。
3. 文档与两个 skill 同步，`AGENTS.md` 硬约束表补一行。
4. 本机落地结果逐条写进 TRACEABILITY；需要用户侧确认的（Antigravity 是否读到旁路文件）如实标注。
