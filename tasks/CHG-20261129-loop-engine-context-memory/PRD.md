---
change_id: CHG-20261129-loop-engine-context-memory
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
extends: CHG-20261126-skillpack-gates
approved_by: maintainer
approved_at: 2026-11-29
---

# PRD — Loop Engine + Context Memory Layer

让轻量 harness（pi / dsh）获得重厂级续航与记忆，重 harness 获得一致性加持。

## 0. 铁律

**不修改 pi / dsh / Claude Code / Codex 的内核源码。** 一切能力通过插件面、注入文档、外部进程实现。

## 1. 愿景与问题定义

ShipGate 的愿景：低成本、可用、可复现、稳定、效率高——让任意新机子上的 pi 智能体快速获得大厂级
harness 体验，且不收大厂税。

当前两大痛点（本 PRD 的全部存在理由）：

| 痛点 | 现象 | 根因 |
|------|------|------|
| **P1 干一半停** | 彻夜任务跑到凌晨 1-2 点自己停了，浪费数小时 | harness 停止条件里没有"任务完成度"项；end_turn 无校验；轮数制循环 |
| **P2 忘事情 / 子代理不顺** | 长任务中丢上下文、子代理调用卡顿，不如 Claude Code 丝滑 | 无自动压缩；无分层记忆；子代理无交接契约 |

**架构对策（总纲）**：

> 推进力放在**进程层**（外部 runner），记忆放在**文件协议层**（状态目录），契约放在**注入文档层**
> （skills + APPEND_SYSTEM/AGENTS.md）。
> 进程层天然全 harness 通用——这解释了为什么 Claude Code / Codex 也能被低成本加持。

### 1.1 既有基座（本 CHG 必须复用而不是重造）

| 既有资产 | 位置 | 本 CHG 如何复用 |
|---|---|---|
| 四道闸 | `src/gates/*`、`shipgate spec/quality` | 作为 DoD 验证器；不新增判定逻辑 |
| goal-mode / auto-continue 扩展 | `assets/pi-extensions/*.ts` | 只在注入文档里说明「与外部 runner 二选一」，不改扩展 |
| 硬门控（动脑子 / 图谱优先 / 不偷懒） | `assets/gates/pi`、`assets/gates/dsh` | Loop 每轮的注入提示必须与硬门控同向，不互相拆台 |
| codebase-memory 部署 | `/ai-spec init`（dev-host-init skill） | `facts scan` 输出可直接作为图谱之外的冷启动注入；不复制 MCP 能力 |
| 状态目录约定 | `~/.config/shipgate`（policy/manifest） | 运行态只进 repo 内 `shipgate/`，全局目录不新增 session 文件夹 |
| 零运行时依赖 | `package.json` | 新增模块只用 `node:*` 标准库 |

## 2. 非目标

1. ❌ 不 fork / 修改 pi、dsh、Claude Code、Codex 内核
2. ❌ 不做 IDE、不做 GUI（ShipGate 是 CLI + 文件协议）
3. ❌ 不引入重依赖（拒绝 LangChain 级框架；新增运行时依赖仅限 Node 标准库 + 现有 0 依赖策略允许的最小集）
4. ❌ 不做向量数据库（记忆用文件 + 关键词检索；可复现、零运维、符合省 token 纪律）
5. ❌ 不追求"看起来智能"，只追求"停不下来、忘不掉事、算得清账"

## 3. 开源思想出处与整合方式

机制均已调研核实（思想出处真实存在），实现时以本仓库落地形态为准：

| # | 来源 | 机制 | 整合方式 |
|---|------|------|---------|
| 1 | Ralph Wiggum loop | 外循环反复喂任务直到完成 | Loop Engine 骨架（§4） |
| 2 | OpenHands | Condenser（分策略冷凝） | CML 压缩策略族（§5.2） |
| 3 | Claude Code | `/compact` + `--continue/--resume` | 压缩模板 + resume 语义（§5.2 / §4.4） |
| 4 | aider | Repo map（符号 + 选择性纳入） | `facts scan` 的简化版（§5.4，不做 tree-sitter） |
| 5 | MemGPT / Letta | 虚拟上下文分页 | STATE / FACTS / LOG 三层（§5.1） |
| 6 | SWE-agent | stuck detection + 预算检查 | 卡死检测与升级干预（§4.5） |
| 7 | Gemini CLI | checkpointing | 断点续跑（§4.4） |
| 8 | Claude Code Task tool / CrewAI | 子代理任务契约 | 子代理契约协议（§6） |
| 9 | Claude Squad / git worktree | 多 agent 物理隔离并行 | P2 预留 `loop --parallel`（§8，本 CHG 不做真并行） |
| 10 | Codex rollout / Claude JSONL | append-only 事件流 | LOG.jsonl（§4.3）；只抄日志思想，不堆 session 文件夹 |

## 4. 模块 A：Loop Engine（治"干一半停"）

### 4.1 定位

外部进程 runner：`shipgate loop`。套在任何 harness 外面，反复驱动 agent 直到 DoD 达成。
不依赖任何 harness 的 hook 面——这是它能同时加持 pi/dsh/Claude Code/Codex 的原因。

### 4.2 核心循环

每轮 = 读状态（增量）→ 算下一步（纯本地）→ 驱动 harness（headless）→ 过闸（DoD）→
卡死检测 → 预算检查 → 完成/继续/停机。

### 4.3 状态协议（存储纪律）

单任务单目录、三个协议文件、预算硬顶：

```
<repo>/shipgate/
  STATE.md     # 当前状态卡：< 2KB 硬顶。goal / done[] / next / blockers / budget_left
  LOG.jsonl    # 事件流 append-only：{ts, event, agent, round, tokens_in, tokens_out, note}
  FACTS.md     # 稳定事实卡：接口签名 / 关键决策 / 环境约束（带标签）
```

- **绝对禁止**：为每次运行在全局目录（~/ 或 C 盘）堆积 session 编号文件夹。状态随任务走（repo 内），可删可复现。
- LOG.jsonl 是唯一"历史"，但不进上下文，只用于审计与统计。

### 4.4 断点续跑（kill-proof）

任意时刻 kill runner 或 agent，`shipgate loop --resume` 必须能继续：
恢复源 = STATE.md + FACTS.md（不重放 LOG，不依赖 harness 内部会话）；harness 原生 resume 只作加速项。

### 4.5 卡死检测与干预

触发任一条件 → 干预：
- 重复检测：连续 2 轮 `next` 相同且 `done` 无增长
- 零进展检测：连续 3 轮 git diff 为空（在有 git 的任务里）
- 错误循环：同一报错信息连续出现 2 次

升级式干预：① 注入卡死提示（3 条备选路径）② 切换 harness（需 `--fallback`）③ 停机写 `BLOCKED.md`，退出码 4。

### 4.6 预算制（替代轮数制）

`--budget 8h` / `--budget 2M-tokens` / `--budget ¥50`（可组合），先到先停。
超限不是崩溃：写 `GRACEFUL-STOP.md`（进度 / 剩余 / 一行 resume 命令），退出码 5。
夜间模式 `--overnight`：预算拉满 + 失败不问人 + 卡死自动降级 + 早上看报告。

## 5. 模块 B：Context Memory Layer（治"忘事情"）

### 5.1 三层分页

| 层 | 文件 | 进上下文策略 | 大小预算 |
|---|------|------------|---------|
| STATE | `shipgate/STATE.md` | 每轮必进 | ≤2KB |
| FACTS | `shipgate/FACTS.md` | 关键词/标签命中才进 | ≤8KB（注入切片更小） |
| LOG | `shipgate/LOG.jsonl` | 永不进 | 无上限 |

每轮注入 = STATE 全文 + FACTS 命中切片 + 本轮指令，**固定开销 ≤4KB**。

### 5.2 压缩触发与流程

触发：① 输出出现失忆/上下文超限症状 ② harness 报 context limit ③ 每 N 轮例行（默认 N=10）。
动作三档：滚动更新 STATE → FACTS 沉淀 → 深度冷凝（只保留目标/决策/约束/未完成项，过程细节与旧报错丢弃）。
压缩提示词模板作为 skill 分发（`shipgate-context-compact`）。

### 5.3 明确不做

❌ 向量库 / 嵌入检索 ❌ 自动摘要机器。检索 = grep + 标签。

### 5.4 FACTS 生成器

`shipgate facts scan [path]`：轻量符号扫描（glob + 正则，不用 tree-sitter）：入口文件、导出签名、
配置键、README 目标段落 → 带标签条目（`#api` `#config` `#convention`），冷启动按任务关键词注入。

## 6. 模块 C：子代理交接契约

契约格式（skill + 注入文档分发）：Objective / Inputs / Outputs / DoD / Budget / Report-back。
规则：先写契约文件 `shipgate/tasks/SUB-xxx.md` 再派发；子代理只回写 STATE 增量，不把全量输出灌回主上下文。

## 7. Harness 差异化加持矩阵

| 能力 | pi / dsh | Claude Code / Codex / Gemini |
|------|---------|------------------------------|
| skills | ✓ | ✓ |
| 注入文档 | APPEND_SYSTEM.md / AGENTS.md（托管区块） | CLAUDE.md / AGENTS.md / GEMINI.md（托管区块） |
| Loop Engine | ✓ 外部 runner 全功能 | ✓ 同一 runner（进程层不挑 harness） |
| 四闸 DoD | ✓ | ✓ |
| 硬门控 | ✓（已有 extensions） | ✗（无 hook 面，诚实不做） |
| 子代理契约 | ✓ | ✓（与原生 Task tool 共存，契约先行） |

## 8. CLI 与交付物

```bash
shipgate loop --task TASK.md [--budget B][--overnight][--resume][--harness X][--fallback]
shipgate loop plan-next
shipgate loop status
shipgate context compact [--deep]
shipgate facts scan [path]
shipgate stats
```

新增 skills：`loop-runner`、`shipgate-context-compact`、`subagent-contract`、`overnight-playbook`。
`loop --parallel` 为 P2 预留，本 CHG 不实现真并行（只输出可并行子任务提示）。

## 9. 验收标准（DoD）

| # | 验收项 | 判据 |
|---|--------|------|
| A1 | 彻夜续航 | 真实 ≥50 步任务 `--overnight` 连续 ≥6h 无人工介入；预算停机产出 GRACEFUL-STOP 且 `--resume` 一条命令继续 |
| A2 | 三杀三活 | 运行中 kill runner 3 次，3 次 resume 后达成 DoD |
| A3 | 卡死自愈 | 死循环任务 ≤3 轮内检测并按升级策略干预 |
| A4 | 失忆自愈 | 迫使压缩后不重复已完成步骤（LOG 无重复 done） |
| A5 | token 纪律 | 每轮注入 ≤4KB；`shipgate stats` 输出每轮开销分布 |
| A6 | 全 harness 通用 | pi / dsh / claude / codex 均可被 `shipgate loop` 驱动（能力缺失时显式报错，不假装成功） |
| A7 | 零内核污染 | harness 安装目录除注入/挂载点外无内核改动（`shipgate ship` 闸可验证） |
| A8 | 可复现 | 新机 `npx shipgate-cli install` 到完整功能 ≤10 分钟，全流程有文档无隐藏步骤 |

A1/A2 的 6 小时真机长跑与 A6 的四 harness 真机连通，需要外部 harness 与真实模型配额；本 CHG 交付
可复现的**机制**与**可脚本化的等价验证**（假 harness 驱动器 + 时钟注入 + kill/resume 压测），
真机长跑作为发布后演练项显式记录，不预先勾选。

## 10. 里程碑

| 阶段 | 交付 | 判定 |
|------|------|------|
| M1 | STATE/FACTS/LOG 协议 + `loop` 基础循环（pi 打通）+ A5/A7 | 能驱动、能记账 |
| M2 | 预算制 + 断点续跑 + 卡死检测 + GRACEFUL-STOP + A1/A2/A3 | 痛点 1 关闭 |
| M3 | 压缩三档 + FACTS 生成器 + 契约 skill + A4 | 痛点 2 关闭 |
| M4 | dsh/claude/codex/gemini 接入 + stats + A6/A8 + 文档 | 全家桶 |

## 11. 工程红线

1. 单文件 ≤300 行；CLI 新增依赖 = 0
2. 状态进 repo 内 `shipgate/`；全局只允许 `~/.config/shipgate/` 存 policy 与 manifest
3. 每轮注入固定开销 ≤4KB——超了就是设计错了
4. 退出码沿用四闸语义（0/1/2/3 + 新增 4=卡死阻断 5=预算停机）
5. 文档中文，代码注释与 CLI help 中英双语
6. 不许"力大砖飞"：凡是想"再读一遍全部文件/再跑一遍全量测试"的地方，先想增量方案
