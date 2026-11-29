# Loop Engine + Context Memory Layer

> 位置：`src/loop/`（协议与驱动）· `src/commands/{loop,context,facts,stats}.mjs`（CLI）
> 技能：`loop-runner` · `shipgate-context-compact` · `subagent-contract` · `overnight-playbook`

## 1. 它解决什么

| 痛点 | 现象 | 本层的对策 |
|---|---|---|
| 干一半停 | 彻夜任务凌晨自己停了 | **进程外 runner**：每轮读状态 → 驱动 harness → 过 DoD 闸 → 卡死/预算检查 |
| 忘事情 | 长任务丢上下文、子代理卡顿 | **三层文件记忆**：STATE（每轮必进）· FACTS（命中才进）· LOG（永不进） |
| 子代理不顺 | 输出回灌撑爆主上下文 | **交接契约**：先写 `SUBAGENT-CONTRACT`，回报只写 STATE 增量 |

铁律：**不修改 pi / dsh / Claude Code / Codex 内核**。推进力在进程层，记忆在文件层，契约在文档层——
所以同一个 runner 能驱动所有 harness。

## 2. 三个协议文件

```
<repo>/shipgate/
  STATE.md     ≤2048B   当前状态卡（每轮必进上下文）
  FACTS.md     ≤8192B   稳定事实卡（关键词命中才进）
  LOG.jsonl    无上限   事件流 append-only（永不进上下文）
```

产物（不是状态，可删可重生成）：`COMPLETE.md` / `GRACEFUL-STOP.md` / `BLOCKED.md` / `COMPACT.md` / `tasks/SUB-*.md`。

**存储纪律**：绝不在 `~/` 或 C 盘堆 session 编号目录；状态随 repo 走，删 `shipgate/` 即重来。
全局目录只保留 `~/.config/shipgate/`（policy / manifest / config）。

### 2.1 STATE.md 权威字段

```yaml
---
goal: 一句话目标
task: tasks/CHG-x/TASK.md
status: running | done | blocked | paused
round: 7
started_at: 2026-11-29T12:00:00.000Z
updated_at: ...
tokens_in / tokens_out / tokens_total
budget_raw / budget_wall_ms / budget_tokens / budget_money / budget_left
stuck_level / stuck_repeat / stuck_nodiff / stuck_error
last_next_hash / last_done_count / last_git_hash
---
## done / ## next / ## blockers / ## decisions
```

- 四段（done/next/blockers/decisions）agent 可写；runner 每轮**以磁盘为准合并**。
- 控制字段由 runner 写。超 2KB 抛 `STATE_TOO_LARGE`，runner 改写精简态并记 `state_truncated`。

### 2.2 LOG 事件

`loop_start` `loop_resume` `round_start`（含 `injection_bytes`）`harness_exit`（耗时/用量/退出码）
`gate`（pass/fail/skipped）`stuck` `intervene` `compact` `state_truncated` `loop_end`。

## 3. CLI

```bash
shipgate loop --task TASK.md [--budget 8h|2M-tokens|¥50] [--overnight]
              [--resume] [--harness pi|dsh|claude|codex|gemini] [--fallback [id]]
              [--max-rounds N] [--compact-every N] [--price ¥/1M-tokens]
              [--dod "命令"] [--no-gates] [--dry-run]
shipgate loop status [--json]
shipgate loop plan-next [--json]
shipgate loop drivers
shipgate context compact [--facts|--deep] [--print]
shipgate facts scan [path] [--dry-run] [--limit N] [--json]
shipgate stats [--json]
```

### 3.1 退出码

| 码 | 含义 |
|---|---|
| 0 | DoD 达成（查询类命令成功） |
| 2 | 用法/配置错误（预算非法、缺单价、harness 不存在/未安装） |
| 4 | 卡死阻断 → `BLOCKED.md` |
| 5 | 预算/轮数停机 → `GRACEFUL-STOP.md`（含一行 resume） |

## 4. DoD（怎么才算完）

1. `TASK.md` 复选框全勾（无复选框则跳过）；
2. 默认跑 `spec` 闸；TASK 里写 `dod: spec,quality` 可加质量闸；
3. `--dod "<命令>"` 追加自定义命令；
4. 质量闸 `code=3`（引擎缺失）记 `skipped`：不冒充通过，也不算任务失败；
5. 非 ShipGate 仓库确需 `--no-gates` 时，收尾必须补跑闸。

## 5. 预算与停机

`--budget` 支持时长（复用 `parseDurationMs`）、token（`2M-tokens`/`500k-tokens`）、金额（`¥50`）任意组合，
先到先停。金额必须有 `--price`（¥/1M tokens）或 `config.loop.pricePerMTok`，**否则拒绝运行**（不猜价格）。

## 6. 卡死检测

| 信号 | 阈值 | 备注 |
|---|---|---|
| next 相同 + done 无增长 | 2 轮 | 有进展立即清零 |
| git 无变化 | 3 轮 | 非 git 仓库不计（`null`） |
| 同一报错重复 | 2 次 | 去数字/空白后比较 |

升级：`hint`（3 条换路建议）→ `fallback`（仅 `--fallback`，默认目标 `config.loop.fallbackHarness`）→ `blocked`。
干预后计数停在「阈值-1」：同类动作再来一轮就升级；真换路会重置。

## 7. 记忆与压缩

- 注入 = STATE 全文 + FACTS 命中切片（≤1200B）+ 本轮指令（≤600B）+ 固定纪律，**硬顶 4096B**。
- 每 N 轮（默认 10）注入「滚动更新 STATE」指令；输出命中 context-limit 症状时写 `COMPACT.md`。
- 三档：滚动更新 STATE → FACTS 沉淀 → 深度冷凝（只留目标/决策/约束/未完成项）。
- **不做向量库、不做自动摘要机器**：检索 = grep + 标签；摘要由被驱动的 agent 写，runner 只触发与放置。

## 8. 断点续跑

- 每轮先落盘再进下一轮；`kill -9` 最多丢当前轮。
- `shipgate loop --resume` 从 STATE + FACTS 恢复，不重放 LOG、不依赖 harness 会话。
- harness 原生 `--continue` 只作加速项，不作为依赖。

## 9. Harness 矩阵

| harness | headless 命令 | resume | 用量解析 |
|---|---|---|---|
| pi | `pi -p --mode json` | `--continue` | JSON `usage` |
| dsh | `dsh run` | — | 尽力 |
| claude | `claude -p --output-format json` | `--continue` | JSON `usage` |
| codex | `codex exec` | — | 尽力 |
| gemini | `gemini -p --output-format json` | — | JSON `stats` |
| custom | `cfg.custom.<id>.loop = { cmd, args, resumeArgs? }` | `resumeArgs` | 同上 |

解析不到用量时按 `(注入字节 + 输出字节)/4` 估算，LOG 标 `tokens_estimated: true`。
二进制缺失（ENOENT）立即退 2，不假装跑过。

## 10. 与 `goal-mode` / `auto-continue` 的二选一

| | 进程内（`/goal`、`/auto`） | 进程外（`shipgate loop`） |
|---|---|---|
| 状态 | 进程内存 + `.pi/goal-state.json` | `shipgate/STATE.md`（可 kill） |
| 适合 | 人在终端盯着 | 彻夜 / 无人值守 / 扛 kill |
| 上限 | 轮数/小时 | 预算（墙钟/token/金额） |

**禁止同开**：先 `/goal stop`、`/auto off`。runner 会向子进程注入 `SHIPGATE_LOOP=1`。

## 11. 文件地图

| 文件 | 职责 |
|---|---|
| `src/loop/state.mjs` | STATE/FACTS/LOG 读写、2KB/8KB 硬顶、事实切片 |
| `src/loop/budget.mjs` | 预算解析/判定、用量解析、token 估算 |
| `src/loop/task.mjs` | TASK.md 复选框、`plan-next`、git 进展指纹 |
| `src/loop/guard.mjs` | 卡死计数与升级状态机 |
| `src/loop/inject.mjs` | ≤4KB 注入拼装与截断 |
| `src/loop/drivers.mjs` | harness headless 命令表 + custom |
| `src/loop/runner.mjs` | 主循环、DoD、停机、续跑 |
| `src/loop/report.mjs` | COMPLETE/BLOCKED/GRACEFUL-STOP/COMPACT |
| `src/loop/facts.mjs` | grep 级符号扫描（不做 tree-sitter） |
| `src/loop/stats.mjs` | LOG 聚合与注入分位数 |

## 12. 已知边界

- `loop --parallel` 未实现（P2）：需要 git worktree 隔离；当前不要用多个 loop 写同一工作区。
- 真机 ≥6h 长跑、四 harness 连通属于发布后演练项，见 CHG-20261129 TRACEABILITY §4。
- 报告只证明「DoD 闸通过」，不证明代码优雅；收尾仍要 code review。
