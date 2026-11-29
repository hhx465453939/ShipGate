---
name: overnight-playbook
description: 当要安排彻夜或长时间无人值守任务（睡前布置、早上验收、夜间不打扰）时使用。覆盖睡前清单（DoD/预算/卡死降级/工作区保护）、夜间退出码 4/5 的含义、早上如何读 COMPLETE / GRACEFUL-STOP / BLOCKED 与 shipgate stats，以及「不留全局 session 垃圾」的存储纪律。
---

# Overnight Playbook — 睡前布置，早上验收

## 睡前 5 分钟清单

1. **任务写成 TASK.md，DoD 用复选框**
   ```markdown
   # CHG-xxx 实现
   dod: spec,quality
   - [ ] M1 契约三件套
   - [ ] M2 状态协议 + 测试
   - [ ] M3 文档
   ```
   勾选状态就是可机器检查的完成度；没有复选框的 TASK 不要开夜车。
2. **预算给死**：`--budget 8h`（也可加 `,2M-tokens`）。金额预算必须先给 `--price`。
3. **确认工作区干净可恢复**：`git status` 看一眼；不要在有未提交他人改动的工作区开跑。
   受保护工作区里的清场命令是红线，夜里不会有人替你 `reset --hard`。
4. **确认没有进程内续跑叠加**：pi 先 `/goal stop`、`/auto off`。两套续跑同开会不可预测。
5. **开跑**：
   ```bash
   shipgate loop --task TASK.md --harness pi --budget 8h --overnight --fallback claude
   ```
   `--overnight` = 预算拉满 + 默认 1000 轮上限 + 卡死自动降级（切 harness 需 `--fallback`）。

## 夜里会发生什么

| 情况 | runner 行为 | 退出码 |
|---|---|---|
| DoD 达成 | 写 `shipgate/COMPLETE.md` | 0 |
| 预算用尽 | 写 `shipgate/GRACEFUL-STOP.md`（含一行 resume 命令） | 5 |
| 卡死 3 级 | 写 `shipgate/BLOCKED.md`（已试路径/失败原因/决策点） | 4 |
| harness 不存在 | 立刻报错，不假装跑过 | 2 |

进程被 kill：最多丢当前一轮；`shipgate loop --resume` 接着跑。
状态每轮落盘在 `shipgate/STATE.md`，不依赖 harness 内部会话。

## 早上验收（按顺序看）

```bash
ls shipgate/                       # COMPLETE / GRACEFUL-STOP / BLOCKED 哪个在
shipgate loop status               # 轮次 / 预算余量 / 卡死计数
shipgate stats                     # tokens / 每轮注入 p50-p95 / 闸命中
git log --oneline -20              # 实际改了什么（loop 不替你提交）
```

| 看到 | 说明与动作 |
|---|---|
| `COMPLETE.md` | 看「已完成」清单，再自己跑一遍 `shipgate spec check` / `quality` 复核（别只信报告） |
| `GRACEFUL-STOP.md` | 复制报告里的 `shipgate loop --resume …`；或加大预算重跑剩余项 |
| `BLOCKED.md` | 按「建议人工决策点」拆任务 / 换 harness / 补 FACTS，再 resume |
| 没文件但 STATE 有 round | 进程被 kill 且没走到收尾；直接 `--resume` |
| `stats` 里 injection.overLimit > 0 | 注入超限是设计错误：砍 FACTS/指令，不许调大上限 |

## 夜间不要做

- 不要开多个 loop 写同一工作区（会互相覆盖）。
- 不要在夜里跑 `security` 主动探测（授权范围无法实时确认）。
- 不要用 `--no-gates` 掩盖契约/质量缺口；确需如此，早上必须补跑闸。
- 不要把状态写到 `~/` 或 C 盘根目录；一切随 repo 的 `shipgate/` 走，删目录即可重来。

## 无人值守时的诚实边界

- runner 只证明「DoD 闸通过 + 复选框勾完」，不证明「代码优雅」；早上仍要做 code review。
- 真机长跑（≥6h）与多 harness 连通性属于演练项：首次使用先跑 `--max-rounds 2 --dry-run` 冒烟。
