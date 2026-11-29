---
name: subagent-contract
description: 当要派发子代理 / 并行 agent、或子代理输出回灌把主上下文撑爆、调用卡顿、任务交接不清时使用。给出 SUBAGENT-CONTRACT 模板（Objective/Inputs/Outputs/DoD/Budget/Report-back）、先写契约再派发的硬规则、以及「子代理只回写 STATE 增量」的回报纪律。
---

# Subagent Contract — 先契约，后派发

## 为什么

「顺手口头托付」是子代理失控的常见根因：目标含糊 → 子代理自由发挥；输出全量回灌 →
主上下文被撑爆、后续轮次变慢甚至失忆。契约把这两件事都变成可检查的文件。

## 硬规则

1. **先写契约，再派发**：`shipgate/tasks/SUB-xxx.md` 落盘后才调用子代理。
2. **Inputs 精确**：只给必须的文件路径 + ≤1KB 摘要，不给「整个仓库你自己看」。
3. **Outputs 精确**：写到哪个路径、什么格式。禁止「你觉得放哪合适」。
4. **DoD 可机器验证**：复用四闸或明确命令，不写「做得好一点」。
5. **回报只写增量**：完成后向 `shipgate/STATE.md` 的 `done[]` 追加一条并更新 `next[]`；
   失败写 `shipgate/BLOCKED.md`。**不要把子代理全量输出贴回主上下文**。

## 模板

```markdown
<!-- shipgate/subagent-contract SUB-001 -->
## SUBAGENT-CONTRACT
- Objective: <一句话，可验收>
- Inputs: <精确文件路径列表 + 必要上下文（≤1KB 摘要）>
- Outputs: <精确产出路径 + 格式>
- DoD: <可机器验证的完成标准，复用四闸>
- Budget: <token/时间上限>
- Report-back: 完成后向 STATE.md 追加 done[] 并更新 next；失败写 BLOCKED.md
```

## 示例（最小可用）

```markdown
<!-- shipgate/subagent-contract SUB-002 -->
## SUBAGENT-CONTRACT
- Objective: 给 src/loop/budget.mjs 补 ¥ 金额预算的单价缺失用例
- Inputs: src/loop/budget.mjs；test/loop-engine.test.mjs 的 budgetStatus 用例（≤1KB 摘要见下）
- Outputs: test/loop-engine.test.mjs 追加 1 个 test()；不改实现
- DoD: node --test test/loop-engine.test.mjs 全绿；新增用例断言 code=MONEY_PRICE_REQUIRED
- Budget: 10m / 60k tokens
- Report-back: STATE.md done[] += 「SUB-002 单价缺失用例」；next[] 指向 M4
```

## 并行派发的现实边界

- 顺序化契约先落地（本仓库当前策略）：一个 `shipgate loop` 只驱动一个 agent。
- 真并行（`loop --parallel`）是 P2：需要 git worktree 物理隔离 + 每工作区独立 `shipgate/STATE.md`。
  在并行落地前，不要用「同时开几个 loop 写同一个工作区」冒充并行——那只会互相覆盖。
- 需要拆并行时，让 `shipgate loop plan-next` 输出独立子任务清单，再由人决定是否分工作区。

## 卡顿排查清单

| 现象 | 先查 |
|---|---|
| 子代理调用后主上下文暴涨 | 是否把子代理全量输出贴回来了 → 改成只写 STATE 增量 |
| 子代理反复做已经完成的事 | Inputs 里是否给了 `done[]` 摘要；补 STATE 切片 |
| 两个子代理互相覆盖 | 是否同一工作区并行 → 分 worktree，或改顺序执行 |
| 子代理宣称完成但闸不过 | DoD 写得不可验证 → 改成命令/闸，并要求贴退出码 |
