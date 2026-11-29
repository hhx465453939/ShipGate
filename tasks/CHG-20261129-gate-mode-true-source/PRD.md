---
change_id: CHG-20261129-gate-mode-true-source
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
extends: CHG-20261128-machine-override-single-source
approved_by: maintainer
approved_at: 2026-11-29
---

# PRD — `/gate mode` 恢复为可用开关：写入真源而不是死 key

## 1. 背景（有据可查）

`CHG-20261128-machine-override-single-source` 把 `destructive_mode` 的唯一真源收敛到
`~/.config/shipgate/gate-policy.json`，并让 `sanitizeOverride()` 从任何 override 文件里
**丢弃** `destructive_mode`。那次改动只改了**读侧**，写侧（pi 适配器的 `/gate mode`）没跟上。

| 事实 | 证据 |
|---|---|
| `/gate mode bypass` 写 override 的 mode | `assets/gates/pi/index.js:1013-1021`：`read.doc.config.destructive_mode = action`，写 `machineGateConfigPath()`（`~/.config/shipgate/machine-override.json`） |
| 读侧丢弃该键 | `assets/gates/policy.js:2124-2138`：`OVERRIDE_ALLOWED_KEYS = ['destructive_grants','protected_worktrees']`，`sanitizeOverride()` 不保留 mode |
| 真源只能经 CLI 改 | `src/lib/gate.mjs:66-70` `setMode()` 写 `globalPolicyPath()`；`src/commands/policy.mjs:31-36` `--mode` 后 `syncPolicyToHarnesses()` 投影到各 harness |
| 本机现场 | 真源 `enforce`；`machine-override.json` 残留 `{"config":{"destructive_mode":"bypass","destructive_mode_until":0}}`（2026-11-29 01:38，无效）；`/gate mode` 仍显示 ENFORCE |
| 受影响的命令 | `/gate mode bypass`、`/gate mode bypass 8h`、`/gate mode enforce` 全部无效；仅 `... session` 有效（内存态） |

### 1.1 危害

1. **开关失灵**：用户唯一能在输入框里用的模式开关提示“已切到 BYPASS”，实际一次都没生效；
   下次会话仍是 ENFORCE。用户以为门控被关掉了，行为与信念相反。
2. **诚实性**：写盘 + 成功提示 + 实测无效，是比“功能缺失”更坏的形态——它训练用户不再相信提示。
3. **有界 bypass 也断**：`8h` 这类自动收紧的安全设计一起失效。
4. **安全旁路（同源缺陷）**：`isGateFile` 未把 `~/.config/shipgate/gate-policy.json` 列为门控自身文件，
   因此 agent 可以用普通写工具直接改真源 mode —— 等同于 `no-self-grant` 想拦却漏掉的那扇门。

## 2. 目标与非目标

### 目标

- **G1** `/gate mode bypass|enforce [时长]` 在输入框里可用，且**真正**改变运行时生效模式（本会话立即生效）。
- **G2** 单一写入者：mode 只由 `shipgate policy --mode` 写 `gate-policy.json`，`/gate mode` 成为它的
  输入框封装；override 继续只承载 grants / protected_worktrees。
- **G3** 有界 bypass（`/gate mode bypass 8h`）在真源里可表达，到期由读侧自动回落 enforce。
- **G4** 展示诚实：真源里 `bypass` 但 `until` 已过期时，`shipgate policy` 与 `/gate mode` 都不再显示 BYPASS。
- **G5** 封堵 G4 反向的提权口：agent 不得通过工具写入 `gate-policy.json`（`no-self-grant` 覆盖）。
- **G6** 不依赖 Chromium / 网络 / 新运行时依赖；失败必须显式报错，不静默写垃圾。

### 非目标

- 不改门控判定规则（红线清单、危险命令识别、grant 档位语义）。
- 不改 `destructive_grants` / `protected_worktrees` 的持久化位置（仍是 `machine-override.json`）。
- 不提供 dsh 的 `/gate` 命令（dsh 无该 slash 命令；`policy --mode` 会同步它的 `policy.json`）。
- 不清理磁盘上已存在的死键（读侧已丢弃，删除动作留给主人）。

## 3. 用户故事

1. 作为主人，我在 pi 输入框敲 `/gate mode bypass 30m`，希望 30 分钟内删除/git 重写等只需一次确认，
   到期自动回 enforce，且 `shipgate policy` 看到的是同一件事。
2. 作为主人，我希望 `/gate mode enforce` 能立刻收回，不必记得“先写另一个文件再同步”。
3. 作为主人，我希望 `/gate mode` 的提示告诉我真源路径与剩余时间，而不是一个永远读不到的文件。
4. 作为安全维护者，我希望 agent 不能自己把 `gate-policy.json` 改成 bypass 来绕过门控。

## 4. 依赖与风险

| 项 | 说明 |
|---|---|
| 依赖 | `assets/gates/pi/index.js`（`/gate` handler）、`assets/gates/policy.js`（`isGateFile`）、`src/lib/gate.mjs`（`setMode` / `syncPolicyToHarnesses`）、`src/commands/policy.mjs`、`bin/shipgate.mjs` |
| 风险 1 | `/gate` 需要调用 `shipgate` 可执行文件；PATH 缺失时必须明确报错并给手工命令（不静默、不写无效文件） |
| 风险 2 | CLI 与 pi 侧时长解析若不一致，会出现“写了但和用户说的不一样”；两处共用同一规则并由测试锁死 |
| 风险 3 | 同会话内存里的 policy 是启动时快照，写完真源后必须重新加载，否则界面仍显示旧模式 |
| 风险 4 | `policy --mode` 会重写各 harness 的 `policy.json`；已有备份机制（`backupOnce`），回滚靠真源改回 + `--sync` |
| 回滚 | `/gate mode` 改回直接写 override（一行布尔开关），CLI `--until` 保留不影响旧用法 |

## 5. 成功指标

- 本机实测：`shipgate policy --mode bypass --until 30m` 后，`gate-policy.json` 与 pi 的 `policy.json`
  同时为 `bypass` 且 `until ≈ now + 30m`；`/gate mode` 首行显示 `BYPASS（全局，剩 …）`。
- 过期后 `shipgate policy` 与 `/gate mode` 均显示 ENFORCE（文件里仍是 bypass 也算到期）。
- agent 写 `gate-policy.json` 被 `no-self-grant` 拒绝（单测）。
- `node --test test/*.test.mjs` 0 失败；`shipgate spec check` / `quality` 通过。
- 部署后用户敲一次 `/gate mode bypass` 即生效，无需手工编辑任何文件。

## 6. Definition of Ready / Done

**DoR**：根因已用代码行号 + 本机现场实证（§1）；改动文件范围锁定；运行时零依赖不变。

**DoD**：三件套成立（`spec check` 过并含本 CHG）；实现 + 单测 + `docs/HARNESS.md` 同步；
`node --test` / `migrate-skillpack --check` / `spec check` / `quality` 全绿；本机 `install --harness pi`
后交付物与 manifest 一致；TRACEABILITY 每条 AC 填实测输出，不许预先勾选。
