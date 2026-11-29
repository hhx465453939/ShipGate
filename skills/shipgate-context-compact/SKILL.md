---
name: shipgate-context-compact
description: 当长任务出现失忆、重复已完成工作、上下文超限，或需要把会话压缩成可续跑的 STATE/FACTS 交接时使用。给出三档压缩模板（滚动更新 STATE / FACTS 沉淀 / 深度冷凝）、每轮注入 ≤4KB 的预算纪律、以及「摘要由被驱动的 agent 写，runner 只触发和放置」的边界。
---

# Context Compact — 只留决策与约束

## 触发条件

任一满足就压缩：

1. agent 开始重复已完成的工作、引用不存在的文件（失忆症状）；
2. harness 报 context limit / 输出超长；
3. 每 N 轮例行（runner 默认 N=10）；
4. 换 harness、换人接手、中断后续跑之前。

## 三档（由轻到重）

### 第一档：滚动更新 STATE（最常用，默认）

让 agent 把 `shipgate/STATE.md` 重写为四段，**只写结论**：

```markdown
## done
- M2 预算制：三种额度 + 先到先停（代码 src/loop/budget.mjs）
## next
- M3 压缩三档
## blockers
- 无
## decisions
- 金额预算缺单价时拒绝运行，不猜价格
```

禁止把过程叙事、旧报错、重复探索写进去。runner 每轮以磁盘为准合并这四段。

### 第二档：FACTS 沉淀

把「以后还会用到」的稳定事实追加到 `shipgate/FACTS.md`，一行一条、带标签：

```
- [api] writeState(state, {cwd}) 原子写 + 2KB 硬顶 (src/loop/state.mjs)
- [config] cfg.loop.compactEvery 默认 10 (src/lib/cfg.mjs)
- [convention] 提交信息必须带 CHG id (AGENTS.md)
- [pitfall] aislop 在无 AVX2 的老 CPU 上 SIGILL：scoreable=false 不是通过 (CHG-20261129)
```

预算 ≤8KB；超了从最早条目丢并留 `<!-- facts:trimmed n -->`。
冷启动时按任务关键词 grep 命中注入，**代替读一堆文件试错**。

### 第三档：深度冷凝（只在失忆/超限时）

把上下文压成一段可独立续跑的摘要，只保留：

1. 目标与验收判据（DoD）
2. 已确认的决策与约束（含为什么）
3. 未完成项与下一个具体动作
4. 仍有效的文件/命令入口

**丢弃**：过程细节、旧报错、已废弃方案、重复探索。摘要写进 STATE.md，原始对话抛弃。

## CLI

```bash
shipgate context compact            # 写 shipgate/COMPACT.md（第一档指令）
shipgate context compact --facts    # 第二档
shipgate context compact --deep     # 第三档（含「保留/丢弃」两段）
shipgate context compact --print    # 只打印，不落盘
```

runner 下一轮会把 `COMPACT.md` 当指令注入；你不需要手工复制粘贴。

## 边界（必须诚实）

- **不做自动摘要机器**：摘要是被驱动的 agent 自己写的，runner 只负责触发、放置、记账。
- **不做向量库**：检索 = grep + 标签。可复现、零运维、省 token。
- **不把 LOG.jsonl 喂回上下文**：它只用于审计与 `shipgate stats`。
- 压缩不是删测试、删约束：DoD 与红线必须原样保留进摘要。

## 注入预算（数学基础）

| 层 | 预算 | 进上下文策略 |
|---|---|---|
| STATE | ≤2KB | 每轮必进 |
| FACTS | ≤1200B 切片（文件上限 8KB） | 关键词命中才进 |
| 指令 | ≤600B | 每轮 |

合计硬顶 4096B。`shipgate stats` 的 `injection.p50/p95/max` 是实测值；超限就是设计错。
