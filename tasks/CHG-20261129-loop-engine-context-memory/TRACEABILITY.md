---
change_id: CHG-20261129-loop-engine-context-memory
version: 1
status: approved
approved_by: maintainer
approved_at: 2026-11-29
---

# TRACEABILITY — Loop Engine + Context Memory Layer

对应 CHG：`CHG-20261129-loop-engine-context-memory` ｜ SPEC v1 ｜ 承接 `CHG-20261126-skillpack-gates`

## 1. 需求 → 设计 → 文件 → 验收

| # | PRD 目标 | SPEC 落点 | 交付文件 | 验收 |
|---|---|---|---|---|
| G1 | 干一半停（P1） | §4.4 runner 主循环 | `src/loop/runner.mjs`、`src/commands/loop.mjs` | AC-8、AC-9、AC-10 |
| G2 | 状态协议与存储纪律 | §2 | `src/loop/state.mjs`、`.gitignore` | AC-3、AC-15 |
| G3 | 预算制替代轮数制 | §4.1 | `src/loop/budget.mjs` | AC-4、AC-5、AC-9 |
| G4 | 卡死检测与升级干预 | §4.5 | `src/loop/guard.mjs` | AC-7、AC-10 |
| G5 | token 纪律 ≤4KB | §4.2 | `src/loop/inject.mjs` | AC-6、AC-13 |
| G6 | 断点续跑（kill-proof） | §4.6 | `runner.mjs` + `state.mjs` | AC-8 |
| G7 | 记忆层（STATE/FACTS/LOG） | §5 | `state.mjs`、`facts.mjs`、`context.mjs` | AC-6、AC-12、AC-14 |
| G8 | FACTS 生成器 | §4.8 | `src/loop/facts.mjs`、`src/commands/facts.mjs` | AC-12 |
| G9 | 子代理交接契约 | PRD §6 | `skills/subagent-contract/SKILL.md` | AC-16 |
| G10 | 全 harness 通用 | §4.3 | `src/loop/drivers.mjs` | AC-11 |
| G11 | 统计与账目 | §4.9 | `src/loop/stats.mjs`、`src/commands/stats.mjs` | AC-13 |
| G12 | 不碰内核 + 可复现 | PRD §7 / §9 A7/A8 | 纯新增文件；`docs/LOOP.md`、4 个 skill | AC-15、AC-16 |
| G13 | DoD 复用四闸 | §4.4 / §4.5 | `src/loop/dod.mjs` | AC-9、AC-16 |

## 2. 验收执行记录（实测，2026-11-29 本机 Windows / Node 24.22.1）

| AC | 判据 | 实测命令 / 证据 | 结果 |
|---|---|---|---|
| AC-1 | spec check 含本 CHG | `node bin/shipgate.mjs spec check` | ✔ `16 个变更契约成立`，列表含 `CHG-20261129-loop-engine-context-memory` |
| AC-2 | 单测与技能包校验通过 | `node --test test/*.test.mjs`；`node scripts/migrate-skillpack.mjs --check` | ✔ `tests 113 / pass 109 / fail 0 / skipped 4`；`技能目录 31 个（26 full-dev + 5 shipgate）；命令 24；subagent 2` + `✔ 迁移体检通过`。4 个 skip 为既有环境门控（pi 适配器 2 个、aislop 引擎崩溃 2 个），非本 CHG 引入 |
| AC-3 | STATE 往返 + 超限抛错 + 精简写入 | `node --test test/loop-engine.test.mjs` | ✔ `STATE 往返保留控制字段与四段`；`STATE 超 2KB 抛 STATE_TOO_LARGE；精简后可写`（精简后 done=8，bytes≤2048） |
| AC-4 | `parseBudget` 三种额度 + 非法抛错 | 同上 | ✔ `8h`→28800000；`2M-tokens`→2000000；`500k-tokens`→500000；`¥50`→50；组合三项齐；`abc/¥/2M-tokenz/8x` 全部抛错 |
| AC-5 | `budgetStatus` wall/tokens/money 判定 | 同上 | ✔ 三种耗尽分别返回 `wall/tokens/money`；`moneyToTokens(10,0)=null` |
| AC-6 | 注入硬顶 ≤4096B 且含 STATE/NEXT | 同上 + CLI 冒烟 | ✔ 胖 STATE+FACTS+长指令仍 ≤4096B 且含 `【STATE】/【NEXT】/已截断`；真实运行注入 747/756B；`loop --dry-run` 注入 893B |
| AC-7 | 卡死 hint → fallback → blocked | 同上 | ✔ 基线→第 2 轮 continue→第 3 轮 hint→再同轮 fallback→再同轮 blocked；无 `--fallback` 时第 2 级仍 hint；有进展后 level/counters 归零 |
| AC-8 | `maxRounds=1` 中断后 `--resume` 达成 DoD | 同上（假 driver 两段跑） | ✔ 第一段退 5（max-rounds，STATE.round=1，GRACEFUL-STOP.md 存在）；`--resume` 退 0，STATE.status=done，COMPLETE.md 存在，LOG 含 `loop_resume`，共 2 次驱动 |
| AC-9 | 预算停机退 5 且报告含续跑命令 | 同上 | ✔ 跨过 wall 截止后退 5，reason=`budget-wall`；报告含 `shipgate loop --resume --task TASK.md --harness pi` |
| AC-10 | 卡死停机退 4 且 BLOCKED 含三项 | 同上 | ✔ 零进展假 driver 退 4；BLOCKED.md 含「已试路径/失败原因/建议人工决策点」 |
| AC-11 | 驱动矩阵参数 + custom loop 生效 | 同上 + CLI 冒烟 | ✔ pi=`-p --mode json`（resume 前置 `--continue`）；codex=`exec`；未知 harness 抛错；custom `{cmd,args:[run,{prompt}]}` 生效；custom 无 loop 配置时明确报错 |
| AC-12 | FACTS 扫描含 api/config/entry 且幂等 | `node --test test/context-memory.test.mjs`；CLI `facts scan` | ✔ 临时仓提取 `[entry] bin.demo`、`[api] hello(name, times)`、`[config] type = module`、`[convention] AGENTS.md`；二次追加 `added=0`；超 8KB 丢最早条目并写 `facts:trimmed n` |
| AC-13 | `stats` 聚合与 p95、超限 0 | 同上 + CLI 冒烟 | ✔ 合成 LOG：rounds=3、tokens 150/30、gate pass1/skipped1、stuck/intervene/compact 各 1、injection max=4097/overLimit=1；真实运行：min 747B · p50 747B · p95 756B · max 756B · 超限 0 |
| AC-14 | `context compact --deep` 写 COMPACT.md；`--print` 不落盘 | CLI 冒烟（临时目录） | ✔ `--deep` 写 `shipgate/COMPACT.md` 且含「保留」「丢弃」；`--print` 先删文件后执行，文件未重建（no-write ok） |
| AC-15 | 零内核污染 | `git diff --stat -- assets/gates assets/pi-extensions`；`node bin/shipgate.mjs status --json` | ✔ assets/pix-extensions diff 为空；`status --json` 退出 0。本 CHG 只新增 `src/loop/`、4 command、4 skill、2 命令模板、文档与测试 |
| AC-16 | 文档 + 4 技能 frontmatter + 质量 | `docs/LOOP.md`；README；`templates/agents-snippet.md`；`migrate --check`；`shipgate quality .` | ✔ `docs/LOOP.md` 含协议/退出码/harness 矩阵/goal-mode 二选一/文件地图；README 新增「彻夜续航与记忆」段落并链接 LOOP.md；注入模板追加「长任务/彻夜」5 行纪律（块版本仍 v3，内容变更需重跑 install 同步）；4 个 SKILL.md frontmatter 合法（migrate 通过）；`✔ [quality] score 88 ≥ 80，无 error 级发现` |

### 2.1 回归基线对拍（诚实记录）

- 开工前 HEAD（`3d9f6b1`）跑全量测试有 2 个既有失败：`test/machine-override.test.mjs` 的受保护工作区断言把
  POSIX 字面量 `/srv/a` 与 Windows 规范化结果 `\srv\a` 直接比较。已用 `git worktree add HEAD` 对拍确认非本 CHG 引入；
  本 CHG 顺手把断言改为平台无关比较（`samePath`，`path.resolve` + Windows 小写），未放宽任何产品判定。
- `test/skills.test.mjs` 的清单断言随本 CHG 交付更新：command 22→24，required 列表补 4 个新 skill。
- `test/loop-engine.test.mjs` / `test/context-memory.test.mjs` 为本 CHG 新增（19 个用例）。

## 3. 影响面与回归关注

| 面 | 说明 |
|---|---|
| CLI | 新增 `loop/context/facts/stats` 四个命令；旧命令零语义改动（`cli.mjs` 只加注册与 help 段） |
| 配置 | `cfg.loop` 为纯增量深合并键；老配置缺该键不影响读取 |
| 闸 | **未修改任何闸判定逻辑**；loop 通过 `src/loop/dod.mjs` 调用 `runSpecGate` / `runQualityGate` 读取结论 |
| 硬门控 | **未修改** `assets/gates/**`、`assets/pi-extensions/**`（diff 为空）；loop 与进程内续跑二选一由文档约束 |
| 存储 | 运行态只写 `<repo>/shipgate/`（已加 `/shipgate/` 到 `.gitignore`）；全局目录未新增文件 |
| 注入 | `templates/agents-snippet.md` 追加「长任务/彻夜」纪律段；托管区块版本仍为 v3，已安装机器需重跑 `shipgate install` 才会同步内容（`status` 会先报内容漂移，属预期） |
| 日志 | LOG.jsonl 先落盘再打印；半行 JSON 会被换行隔离，kill 后下一条记录仍可解析 |
| 依赖 | 新增 0 个运行时依赖（只用 `node:*`） |
| 测试隔离 | 全部用例用临时目录 + 假 driver / 假 spawn，不触碰真机 harness 与真配置 |

## 4. 真机演练项（本 CHG 不做预先勾选）

| 项 | 为什么不在本轮勾选 | 复现方式 |
|---|---|---|
| A1 6 小时彻夜长跑 | 需要真实模型配额与 ≥6h 墙钟 | `shipgate loop --task <真实 TASK> --budget 8h --overnight`，次晨看 `COMPLETE/GRACEFUL-STOP` |
| A2 三杀三活（真 harness） | 需要真实 harness 进程；断点续跑机制已用假 driver + 落盘轮转等价验证（AC-8） | 运行中 `kill -9` 三次，每次 `shipgate loop --resume` |
| A6 四 harness 真机连通 | 本机只装了 pi/claude/gemini，dsh/codex 未安装（不假装成功） | 各 harness 装好后 `shipgate loop drivers` + 单轮 `--max-rounds 1` 冒烟 |

## 5. 交付记录

| 项 | 值 |
|---|---|
| 代码提交 | 未提交（本 CHG 完成后按 `feat(loop): Loop Engine + Context Memory Layer [CHG-20261129-loop-engine-context-memory]`） |
| 版本 | 未发布（建议 0.3.0：新增 CLI 命令与 4 个技能，向后兼容） |
| 闸记录 | spec ✔ 16 契约 · quality ✔ score 88 · migrate ✔ · tests 113/109/0/4 |
| 已知边界 | `loop --parallel` 未实现（P2，需 worktree 隔离）；真机长跑与四 harness 连通见 §4 |
| 并行工作区 | `skills/dev-host-init/**` 的未提交改动属于并行进行的 `CHG-20261129-devhostinit-backup-parity`，**不要**与本 CHG 混在同一次提交里 |
