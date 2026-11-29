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

# SPEC — Loop Engine + Context Memory Layer 工程契约

## 1. 上下文与既有接口（复用优先）

| 既有资产 | 复用方式 | 不改什么 |
|---|---|---|
| `src/cli.mjs` `parseArgs` / `COMMANDS` | 新增 4 个 command 入口 | 不改参数解析语义 |
| `src/lib/exec.mjs#run` | runner 调 harness 只用它（Windows `.cmd` shim 已解决） | 不改实现 |
| `src/lib/duration.mjs#parseDurationMs` | 预算里的 `8h/30m` 复用同一解析 | 不改 |
| `src/lib/log.mjs` `c/log/table` | CLI 输出 | 不改 |
| `src/lib/fsx.mjs` | 文件读写/`ensureDir` | 不改 |
| `src/gates/spec.mjs#runSpecGate` | DoD 的契约闸 | **不新增/不修改判定逻辑** |
| `src/gates/quality.mjs#runQualityGate` | DoD 的质量闸（引擎缺失时显式 `unavailable`） | 不改阈值 |
| `src/harness/index.mjs` `allHarnesses/getHarness` | `--harness` 校验与自定义 harness | 只扩展 `loop` 子配置 |
| `assets/pi-extensions/{goal-mode,auto-continue}.ts` | 注入文档里声明「与外部 runner 二选一」 | **不改扩展代码** |
| `assets/gates/{pi,dsh}` | 硬门控不动；注入提示与硬门控同向 | 不改门控 |

### 1.1 与既有续跑机制的关系（必须诚实）

pi 已有 `goal-mode`（400 轮/12h/空转 3 轮停机）与 `auto-continue`（无轮数上限，靠 `state: DONE`）。
两者都跑在**进程内**，进程被杀即失效；本 CHG 的 `shipgate loop` 跑在**进程外**，是那一层的补集：

| 场景 | 建议 |
|---|---|
| 人在终端交互 | `/goal` 或 `/auto`（进程内，反馈快） |
| 彻夜/无人值守/要扛 kill | `shipgate loop`（进程外，状态落盘） |
| 两者同开 | 禁止：runner 会注入 `SHIPGATE_LOOP=1`，文档要求先 `/goal stop`、`/auto off` |

## 2. 数据协议（唯一真源，先定死）

### 2.1 `<repo>/shipgate/STATE.md`（≤2048 字节，超限抛错）

```markdown
---
goal: <一句话目标>
task: tasks/CHG-x/TASK.md
status: running|done|blocked|paused
round: 7
started_at: 2026-11-29T12:00:00.000Z
updated_at: 2026-11-29T12:35:00.000Z
tokens_in: 120000
tokens_out: 8000
tokens_total: 128000
budget_raw: 8h,2M-tokens
budget_wall_ms: 28800000
budget_tokens: 2000000
budget_money: 0
stuck_level: 0
stuck_repeat: 0
stuck_nodiff: 0
stuck_error: 0
last_next_hash: abc123
last_done_count: 3
---
# STATE

## done
- M2 预算制

## next
- M3 压缩三档

## blockers
- 无

## decisions
- 预算超限走 GRACEFUL-STOP（退出码 5），不抛异常
```

- 解析 `parseState(text)` 对缺失字段回落默认值（永不因手改缺字段崩）。
- `renderState(state)` **不含时间戳以外的不确定内容**；`writeState` 用临时文件 + `renameSync` 原子替换。
- 超 2048 字节：`writeState` 抛 `StateTooLargeError`（`error.code = 'STATE_TOO_LARGE'`，消息含实际字节与超标来源），
  由 runner 捕获后写「精简态」（保留 goal/status/round/预算/卡死计数 + done 末 8 条 + next/blockers），
  LOG 记 `state_truncated`。**绝不静默丢字段**。

### 2.2 `<repo>/shipgate/FACTS.md`（≤8192 字节）

```
<!-- shipgate:facts -->
- [api] src/lib/fsx.mjs: export function readIfExists(p)
- [config] package.json: bin.shipgate = bin/shipgate.mjs
- [convention] AGENTS.md 存在：改代码前先读契约
```

`appendFacts(items)` 按 `formatFact()` 逐行去重（同文同源不重复追加），追加后整体超过 8192 字节时
从**最早**条目开始丢并写一行 `<!-- facts:trimmed n -->`（一条替换，不增长）。

### 2.3 `<repo>/shipgate/LOG.jsonl`

一行一个 JSON：`{ts, event, agent, round, tokens_in, tokens_out, note}`。
事件枚举：`loop_start` `loop_resume` `round_start` `harness_exit` `gate` `stuck` `intervene` `compact`
`state_truncated` `loop_end`。**永不注入上下文**。

### 2.4 输出产物（不是状态，可删可重生成）

`COMPLETE.md` / `BLOCKED.md` / `GRACEFUL-STOP.md` / `COMPACT.md` / `shipgate/tasks/SUB-*.md`。

## 3. 模块与文件（单文件 ≤300 行）

| 文件 | 导出（契约） | 行数上限 |
|---|---|---|
| `src/loop/state.mjs` | `LIMITS` `loopDir` `statePath/factsPath/logPath` `emptyState` `parseState` `renderState` `readState` `writeState` `slimState` `appendLog` `readLog` `nextHash` `doneCount` `StateTooLargeError` | 300 |
| `src/loop/budget.mjs` | `parseBudget` `budgetStatus` `formatRemaining` `moneyToTokens` `parseUsage` | 200 |
| `src/loop/task.mjs` | `readTask` `unchecked` `planNext` `readDod` | 160 |
| `src/loop/guard.mjs` | `observe` `resetProgress` `HINTS` | 160 |
| `src/loop/inject.mjs` | `buildInjection` `INJECT_LIMIT` | 120 |
| `src/loop/drivers.mjs` | `DRIVERS` `driverFor` `buildArgs` `customDriver` `probeHarness` | 220 |
| `src/loop/report.mjs` | `writeComplete` `writeBlocked` `writeGracefulStop` `writeCompactDirective` | 160 |
| `src/loop/facts.mjs` | `scanFacts` `formatFact` `readFacts` `appendFacts` `factsSlice` `FACTS_MARK` `FACT_ROOTS` | 240 |
| `src/loop/dod.mjs` | `evaluateDod` `gateLogs` | 100 |
| `src/loop/stats.mjs` | `summarize` `percentiles` | 160 |
| `src/loop/runner.mjs` | `runLoop` `EXIT` `defaultSpawn` | 300 |
| `src/commands/loop.mjs` | `loopCommand` | 200 |
| `src/commands/context.mjs` | `contextCommand` | 120 |
| `src/commands/facts.mjs` | `factsCommand` | 100 |
| `src/commands/stats.mjs` | `statsCommand` | 100 |

## 4. 设计细节

### 4.1 预算（`--budget`）

`parseBudget('8h,2M-tokens,¥50')` → `{raw, wallMs, tokens, money}`。
- 时长：`parseDurationMs`（`90s/30m/8h/2d/裸数字=小时`），非法 → 抛错（CLI 退出码 2）。
- token：`(\d+(?:\.\d+)?)\s*([kKmM])?-?tokens?`，`2M-tokens`=2_000_000。
- 金额：`[¥$](\d+(?:\.\d+)?)` 或 `(\d+(?:\.\d+)?)元`。
- 金额换算需要 `--price <¥/1M tokens>` 或 `cfg.loop.pricePerMTok`；**两者都没有时拒绝运行**（退出码 2，
  文案给出 `--price` 示例）。禁止猜价格。
- `budgetStatus` 先判 `wall`（`now - started_at`），再判 `tokens`，再判 `money`；返回 `exhausted: null|'wall'|'tokens'|'money'`。

### 4.2 每轮注入（≤4096 字节，硬约束）

顺序与预算：`【STATE】state≤2048` → `【FACTS】factsSlice≤1200` → `【NEXT】directive≤600` → 余量留 248 字节。
`buildInjection` 返回 `{prompt, bytes, parts}`；`bytes > limit` 时按 FACTS → directive 尾部截断并在片段末尾写
`…（已截断）`；**绝不超限**。runner 每轮 LOG 记 `injection_bytes`。

### 4.3 驱动矩阵（`driverFor`）

| harness | 命令 | resume | 用量解析 |
|---|---|---|---|
| pi | `pi -p <prompt>` | `--continue` | JSON 行里的 `usage.input_tokens/output_tokens` 或 `tokens` |
| dsh | `dsh run <prompt>` | 同左 | 同上（尽力） |
| claude | `claude -p <prompt> --output-format json` | `--continue` | JSON `usage` |
| codex | `codex exec <prompt>` | 同左 | 尽力 |
| gemini | `gemini -p <prompt> --output-format json` | 同左 | JSON `stats` |
| custom | `cfg.custom.<id>.loop = { cmd, args, resumeArgs? }` | `resumeArgs` | 同上 |

- `driverFor` 返回 `{ id, bin, args(prompt, {resume}), parseUsage }`；未知 harness 抛错。
- 二进制不存在（`run` 返回 `error.code === 'ENOENT'`）→ 该轮记为 `harness_missing`，不计进展；
  连续 1 次即按「harness 不可用」停机（退出码 2，文案给安装/`--harness` 提示）。**不假装跑过**。
- 解析不到用量时按 `(注入字节 + 输出字节) / 4` 估算，LOG 标 `tokens_estimated: true`。

### 4.4 runner 主循环（`runLoop`）

```
init: resume ? readState() : emptyState({goal, task})
loop (round = state.round + 1 …):
  1 budgetStatus → exhausted？写 GRACEFUL-STOP.md，退出 5
  2 planNext(state, task) → done/blocked/work（纯本地）
  3 compactEvery 命中 → directive 前插「滚动更新 STATE」指令，LOG compact
  4 buildInjection → LOG round_start(+injection_bytes)
  5 driver.run(prompt) → LOG harness_exit（耗时/用量/退出码）
  6 输出含 context-limit 症状 → 写 COMPACT.md（深度冷凝指令），LOG compact
  7 过闸：spec 必过；quality 引擎缺失记 skipped；task 复选框全勾 = DoD
     → 达成：state.status='done'，写 COMPLETE.md，退出 0
  8 guard.observe(repeat/nodiff/same error) → hint/fallback/blocked
     → blocked：写 BLOCKED.md，退出 4
  9 state.round++；writeState（超限走精简态）；继续
```

- 参数：`--max-rounds`（默认 `overnight ? 1000 : 50`）、`--compact-every`（默认 10）、
  `--round-timeout`（默认 `cfg.loop.roundTimeout ?? '30m'`）。
- 可测试性：`runLoop({ driverFactory, spawn, now, gitProgress })` 全部可注入；默认实现用 `exec.run`。
- `SHIPGATE_LOOP=1` 注入子进程环境。

### 4.5 卡死检测（`guard.observe`）

输入：`{state, nextHash, doneCount, gitChanged, errorText, allowFallback}`。
- 重复：`nextHash === state.last_next_hash && doneCount === state.last_done_count` → `stuck_repeat++`，否则清零。
- 零进展：`gitChanged === false` 连续 3 轮 → `stuck_nodiff++`（仅 git 仓库；`null` 视为未知，不计）。
- 错误循环：最近错误文本去空白/数字后相同 2 次 → `stuck_error++`。
- 任一计数达阈值（repeat≥2 / nodiff≥3 / error≥2）→ `stuck_level++`：
  `1 → 'hint'`（注入 3 条备选路径）；`2 → allowFallback ? 'fallback' : 'hint'`；`3 → 'blocked'`。
- 有实质进展（done 增长或 gitChanged）→ 全部计数与 `stuck_level` 归零。

### 4.6 断点续跑

- 每轮结束**先落盘再进入下一轮**；`kill -9` 最多丢当前轮。
- `shipgate loop --resume`（可省 `--task`，从 STATE.frontmatter.task 取）→ `loop_resume` 事件，
  `round` 从落盘值继续；`started_at` 保留（预算按真实墙钟算）。
- 不重放 LOG；不依赖 harness 原生会话（`--continue` 仅是加速）。

### 4.7 压缩（`shipgate context compact [--deep]`）

- 生成指令文件 `shipgate/COMPACT.md`（≤1.5KB），三档：
  1. 滚动更新 STATE（默认）
  2. FACTS 沉淀（`--facts`）
  3. 深度冷凝（`--deep`）：只保留目标/决策/约束/未完成项
- `--print` 只输出不落盘；LOG 记 `compact{deep}`。
- runner 的例行压缩 = 第 2 档注入（≤600B），不做「runner 自己写摘要」——摘要由被驱动的 agent 写。

### 4.8 FACTS 扫描（`shipgate facts scan [path]`）

- 扫描根：`package.json`、`README.md`、`AGENTS.md`/`CLAUDE.md`、`src/`、`bin/`、`scripts/`、`lib/`（存在才扫）。
- 文件上限 120 个、单文件 120KB、跳过 `node_modules/.git/dist/build/.cache` 与 `test/`。
- 提取：`export (async )?function NAME`、`export (const|let) NAME =`、`export class NAME`、`export {…}`、
  `package.json` 的 `bin/main/scripts/engines/type`、README 前 3 个标题 + 首段。
- 输出带标签：`[api]` `[config]` `[convention]` `[entry]`；重复扫描幂等（去重）。

### 4.9 统计（`shipgate stats [--json]`）

读 `LOG.jsonl` 聚合：轮次、harness 累计耗时、tokens in/out/total、闸 pass/fail/skip、卡死/干预次数、
`injection_bytes` 的 min/p50/p95/max/avg 与超限次数（必须为 0）、时间窗。

## 5. 退出码（沿用并扩展）

| 码 | 含义 |
|---|---|
| 0 | DoD 达成（或查询类命令成功） |
| 1 | 闸不通过（DoD 未达成且非停机类） |
| 2 | 用法/配置错误（预算非法、价格缺失、harness 不存在、二进制缺失） |
| 3 | 引擎缺失（沿用 quality/security 闸语义） |
| 4 | 卡死阻断（`BLOCKED.md`） |
| 5 | 预算停机（`GRACEFUL-STOP.md`） |

## 6. 交付物清单

- 代码：`src/loop/*`（9 个）、`src/commands/{loop,context,facts,stats}.mjs`、`src/cli.mjs` 注册、`src/lib/cfg.mjs` 增 `loop` 深合并键。
- 技能（frontmatter 合规，`name`/`description` 齐备）：`skills/loop-runner`、`skills/shipgate-context-compact`、
  `skills/subagent-contract`、`skills/overnight-playbook`。
- 命令模板：`commands/loop.md`、`commands/overnight.md`。
- 文档：`docs/LOOP.md`（协议+CLI+退出码+harness 矩阵+与 goal-mode 二选一）、README 增章节、
  AGENTS.md 目录地图与硬约束补 `shipgate/` 状态纪律、`.gitignore` 加 `/shipgate/`。
- 测试：`test/loop-engine.test.mjs`、`test/context-memory.test.mjs`。

## 7. 验收判据（AC）

- **AC-1** `node bin/shipgate.mjs spec check` 退出码 0，输出含本 CHG。
- **AC-2** `node --test test/*.test.mjs` 失败 0；`node scripts/migrate-skillpack.mjs --check` 退出码 0（新技能 frontmatter 合规）。
- **AC-3** STATE 往返：`parseState(renderState(s))` 关键字段等价；`renderState` 超 4096 字节的胖状态 → `writeState` 抛 `STATE_TOO_LARGE`；精简后写入成功且 `state_truncated` 入 LOG。
- **AC-4** `parseBudget`：`8h`→28800000；`2M-tokens`→2000000；`500k-tokens`→500000；`¥50`→money 50；`8h,2M-tokens,¥50` 三者齐；`abc`/`--`/`¥` 无数字 → 抛错。
- **AC-5** `budgetStatus`：墙钟耗尽、token 耗尽、金额耗尽分别返回 `wall/tokens/money`；无预算（0）返回 `exhausted:null`。
- **AC-6** 注入硬顶：构造 8KB FACTS + 2KB STATE + 长指令 → `buildInjection().bytes ≤ 4096`，且含 `【STATE】`/`【NEXT】`；FACTS 有截断标记。
- **AC-7** 卡死三档：第 2 轮同 next 同 done → `hint`；`allowFallback` 下下一轮 → `fallback`；再下一轮 → `blocked`；有进展后计数归零。
- **AC-8** 断点续跑：假 driver 跑 `maxRounds=1` 后 STOP（预算/轮数），`--resume` 继续到 DoD，最终 `status='done'`、`COMPLETE.md` 存在；中间 `STATE.md` round 单调增长。
- **AC-9** 预算停机：`--budget 0s`（或注入 now 跨过截止）→ 退出码 5、`GRACEFUL-STOP.md` 含一行可复制 resume 命令。
- **AC-10** 卡死停机：假 driver 每轮不动 → 退出码 4、`BLOCKED.md` 含「已试路径/失败原因/人工决策点」。
- **AC-11** 驱动矩阵：`buildArgs` 对 pi/dsh/claude/codex/gemini 的命令与 resume 参数符合 §4.3；未知 harness 抛错；custom `loop` 配置生效。
- **AC-12** FACTS：临时仓库（package.json + 一个 `export function`）扫描后 `FACTS.md` 含 `[api]`/`[config]`/`[entry]`；重复扫描条数不增。
- **AC-13** `shipgate stats --json` 对合成 LOG 输出正确轮次/用量/注入 p95/超限 0。
- **AC-14** `shipgate context compact --deep` 写 `COMPACT.md` 且含「保留/丢弃」两段；`--print` 不落盘。
- **AC-15** 零内核污染：`shipgate ship`（manifest 校验）退出 0；本 CHG 未改 `assets/gates`、`assets/pi-extensions` 与任何 harness 安装目录。
- **AC-16** 文档：README 含 `shipgate loop` 段落；`docs/LOOP.md` 含协议、退出码、harness 矩阵、goal-mode 二选一说明；4 个新技能 `SKILL.md` frontmatter 合规。

## 8. 回滚

- 新增模块全部是**新文件**：删除 `src/loop/`、4 个 command 与 CLI 注册即回到 0.2.2 行为。
- `cfg.loop` 深合并键为纯增量，缺省不影响旧配置读取。
- 4 个新技能/2 个命令模板/文档为纯增量，删除即回滚。
- 不改任何闸判定、不改 pi/dsh 门控、不改 pi 扩展 → 无行为回滚风险。
