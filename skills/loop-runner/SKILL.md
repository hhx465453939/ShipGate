---
name: loop-runner
description: 当需要在无人值守、彻夜或长任务中反复驱动 pi / dsh / Claude Code / Codex / Gemini 直到 DoD 达成，或排查「干一半停」「kill 后续跑」「预算停机」「卡死不动」时使用。覆盖 shipgate loop 的 STATE/FACTS/LOG 协议、退出码 0/2/4/5、与进程内 /goal、/auto 的二选一，以及每轮注入 ≤4KB 的纪律。
---

# Loop Runner — 进程外续航

## 什么时候用它

| 场景 | 用哪个 |
|---|---|
| 人在终端盯着，要即时反馈 | pi 的 `/goal` 或 `/auto`（进程内） |
| 彻夜 / 无人值守 / 要扛 `kill -9` | `shipgate loop`（进程外，状态落盘） |
| 两者同开 | **禁止**。先 `/goal stop`、`/auto off`，runner 只负责外部推进 |

`shipgate loop` 不依赖任何 harness 的 hook 面：它把任务喂给 headless 模式，靠**文件协议**记状态。
所以同一个 runner 能驱动 pi / dsh / claude / codex / gemini。

## 最小用法

```bash
# 先有 TASK.md（复选框就是 DoD）
shipgate loop --task tasks/CHG-x/TASK.md --harness pi --budget 8h
shipgate loop --resume                      # kill 之后一条命令继续
shipgate loop status                        # 轮次 / 预算余量 / 卡死计数
shipgate loop plan-next                     # 纯离线算下一步
```

退出码：`0` 达成 · `2` 用法/配置/harness 缺失 · `4` 卡死阻断 · `5` 预算停机。

## 三个协议文件（唯一真源）

```
<repo>/shipgate/STATE.md    # ≤2KB，每轮必进上下文：goal/done[]/next[]/blockers[]/decisions[]
<repo>/shipgate/FACTS.md    # ≤8KB，关键词命中才进：- [api|config|convention|pitfall] 事实 (文件)
<repo>/shipgate/LOG.jsonl   # 永不进上下文，只给 shipgate stats 读
```

- **不要**在 `~/` 或 C 盘堆 session 编号文件夹；状态随任务走，删目录即可重来。
- agent 可以直接编辑 STATE.md 的四段（done/next/blockers/decisions），runner 每轮会以磁盘为准合并。
- 控制字段（round/tokens/budget/stuck）由 runner 写，不要手改。

## DoD（怎么才算完）

1. `TASK.md` 的复选框全部勾上（没有复选框时跳过这一条）；
2. 默认再跑 `spec` 闸（TASK 里写 `dod: spec,quality` 可加质量闸）；
3. `--dod "npm test"` 可追加一条自定义命令；
4. 非 ShipGate 仓库没有 `tasks/CHG-*` 契约时用 `--no-gates`（明确放弃契约闸，不要默认这么干）。

质量闸返回 `3`（引擎缺失）记 `skipped`：既不冒充通过，也不算任务失败。

## 预算与停机

```bash
--budget 8h                # 墙钟
--budget 2M-tokens         # token
--budget ¥50 --price 8     # 金额（必须给 ¥/1M tokens 单价，否则拒绝运行）
--budget 8h,2M-tokens,¥50  # 可组合，先到先停
```

- 超限 = 优雅停机：写 `shipgate/GRACEFUL-STOP.md`（进度/剩余/一行续跑命令），退出码 5。
- 卡死升级 3 级后写 `shipgate/BLOCKED.md`（已试路径/失败原因/人工决策点），退出码 4。
- `--overnight` = 预算拉满 + 默认 1000 轮上限 + 卡死自动降级；睡前布置见 `overnight-playbook`。

## 卡死检测（runner 自动）

| 信号 | 阈值 |
|---|---|
| 连续 next 相同且 done 无增长 | 2 轮 |
| 连续 git 无变化 | 3 轮（非 git 仓库不计） |
| 同一报错重复 | 2 次 |

干预：注入换路提示 → `--fallback` 时切 harness → 阻断停机。有实质进展即清零。

## 排障

| 现象 | 查什么 |
|---|---|
| 立刻退出 5 | `shipgate loop status` 看预算；`STATE.md` 的 `started_at` 是否被手改成很久以前 |
| 退出 4 | `BLOCKED.md`；按「建议人工决策点」拆任务后 `--resume` |
| 退出 2 且提示找不到 harness | `shipgate loop drivers` 看命令；`which pi`；或 `--harness` 换一个 |
| 注入超限 | `shipgate stats` 看 `injection.overLimit`；超了就是设计错，砍 FACTS/指令，不许调大上限 |
| 卡在同一个下一步 | `shipgate facts scan` 补事实卡；把签名/坑写进 FACTS.md 再 resume |

## 硬规则

1. 一轮注入 ≤4KB（STATE ≤2KB + FACTS 切片 + 指令）；超了不许改阈值。
2. 状态只写 repo 内 `shipgate/`；全局只允许 `~/.config/shipgate/` 存 policy/manifest。
3. 不修改 harness 内核；驱动差异只写在 `src/loop/drivers.mjs` 的表里。
4. 子代理派发走 `subagent-contract`，回报只写 STATE 增量，不把全量输出灌回主上下文。
