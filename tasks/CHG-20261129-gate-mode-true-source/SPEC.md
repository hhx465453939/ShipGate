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

# SPEC — `/gate mode` 写入真源（ShipGate CLI 单一写入者）

## 1. 上下文与既有接口

沿用：`globalPolicyPath()` / `loadPolicy` / `savePolicy` / `setMode` / `syncPolicyToHarnesses`
（`src/lib/gate.mjs`）、`parseArgs`（`src/cli.mjs`）、`policyCommand`（`src/commands/policy.mjs`）、
`assets/gates/pi/index.js` 的 `/gate` handler、`assets/gates/policy.js` 的 `isGateFile` / `no-self-grant`、
`stateDir()`（`~/.config/shipgate`）。

**门控判定规则一行不动**（红线、危险命令识别、grant 档位、`normalize*`）。本 CHG 只改
“mode 由谁写、写到哪里、写不进去怎么报、写完了谁重新读”。

### 1.1 复现基线（2026-11-29，本机 Ubuntu / Node 24.22.1）

```
$ cat ~/.config/shipgate/gate-policy.json          → destructive_mode = "enforce"
$ cat ~/.config/shipgate/machine-override.json     → {"config":{"destructive_mode":"bypass","destructive_mode_until":0}}
$ /gate mode                                       → 破坏性命令模式：ENFORCE（全局）
$ 在输入框敲 /gate mode bypass                      → 提示“已切到 BYPASS（写入 machine-override.json）”
$ cat machine-override.json                        → destructive_mode = "bypass"（写进去了）
$ /gate mode                                       → 破坏性命令模式：ENFORCE（全局）   ← 写了但没人读
```

`grep -n "readGateDoc\|writeGateDoc" assets/gates/pi/index.js` 只有 mode 分支在用；
`grep -n destructive_mode assets/gates/policy.js` 显示 `sanitizeOverride` 白名单已排除该键。

## 2. 设计

### 2.1 ShipGate CLI：`policy --mode <m> [--until <dur>]`

`src/lib/duration.mjs`（新）：

```js
/** `90s` / `30m` / `8h` / `2d` / 裸数字(=小时) → 毫秒；不合法返回 null，绝不猜。 */
export function parseDurationMs(text) { ... }
```

规则与 `assets/gates/pi/index.js#parseGateDurationMs` 完全一致（同一正则、同一默认单位），
两处各自实现但由同组用例锁死；任一处改动必须同时改另一处（注释交叉引用 CHG id）。

`src/lib/gate.mjs`：

```js
export function loadPolicy(dir = stateDir())        // 目录可注入，测试不碰真机配置
export function savePolicy(policy, dir = stateDir())
export function setMode(mode, { durationMs = 0, now = Date.now(), dir } = {})
//   enforce：until 恒为 0（旧时长不能残留）
//   bypass ：until = durationMs > 0 ? now + durationMs : 0（0 = 不过期）
export function policyModeView(policy, now = Date.now())
//   → { stored, mode, until, remainingMs, expired }
//   stored=文件值；expired=true 时 mode='enforce'（读侧本来就按到期回落，展示必须一致）
```

`src/commands/policy.mjs`：

- `--mode` 分支：先 `parseDurationMs(flags.until)`；给了 `--until` 但不是 `bypass` → 退出码 2 并报错
  （带时长的 enforce 是矛盾指令，不猜）；解析失败 → 退出码 2。
- 成功后打印 `destructive_mode = bypass（剩 30m，直到 2026-11-29T03:00:00+08:00）`，再 `syncAll`。
- 默认输出（`shipgate policy`）：用 `policyModeView` 展示。
  - `stored=bypass` 且未过期 → `策略真源：bypass（剩 …）`
  - `stored=bypass` 但已过期 → `策略真源：enforce（bypass 已于 … 到期；文件仍记 bypass，可 policy --mode bypass 重新开）`
  - `stored=enforce` → `策略真源：enforce`
- `--json` 附带 `mode_view` 字段；不改变原有 `policy` 结构。

### 2.2 pi 适配器：`/gate mode` 调 CLI，不再写 override

`assets/gates/pi/index.js`：

- `policy` 改为 `let`；新增 `reloadPolicy()`：

  ```js
  // 写完真源后必须重读，否则同会话仍按启动快照显示/执行。
  // 读失败不回退到旧值以外的任何东西：保持旧 policy 并把错误交给调用者。
  const reloadPolicy = () => { const fresh = resolved ? loadPolicy(resolved) : ...;
    if (!fresh.ok) return `...`; policy = applyMachineOverride(fresh.policy); return null; };
  ```

  注意 `resolved` 在 `enforceRules` 内可见；`options.policy`（测试注入）时跳过重读。

- `/gate mode` 非 session 分支：

  ```js
  const bin = process.env.SHIPGATE_BIN || 'shipgate';
  const args = ['policy', '--mode', action];
  if (durationToken) args.push('--until', durationToken);   // 原样透传用户输入，CLI 单点解析
  const run = spawnSync(bin, args, {
    encoding: 'utf8', timeout: 15000, shell: process.platform === 'win32',
  });
  if (run.error?.code === 'ENOENT') → notify(`找不到 ${bin}…手工命令：${args.join(' ')}`, 'error')
  if (run.status !== 0)            → notify((run.stderr || run.stdout || `退出码 ${run.status}`).trim(), 'error')
  const reloadError = reloadPolicy();  // 成功必须重读
  state.destructiveMode = null;        // 全局新决定压过旧会话覆盖
  notify(成功文案：真源路径 + 剩余时间 + “收回：/gate mode enforce”)
  ```

- 删除只服务 mode 的 `readGateDoc` / `writeGateDoc`（`grant` 分支保持原有直接写 override 的实现；
  若确认无其它引用则一并删，避免留死代码）。
- 文案：`modeHelp` 的“持久”两行改为说明“写 ShipGate 真源 `~/.config/shipgate/gate-policy.json`，
  由 `shipgate policy --mode` 同步到本机所有 harness”；`/gate mode` 无参时的 picker 选项文案不变。
- 时长 token 解析仍先跑 `parseGateDurationMs` 做**预检**（拒绝乱写），但真正写盘用 CLI 的解析结果；
  两者规则一致由用例锁死。

### 2.3 安全补点：`gate-policy.json` 属于门控自身文件

`assets/gates/policy.js`：

```js
const isGateFile = (p) => {
  const posix = ...;
  return posix.endsWith('/.config/shipgate/machine-override.json')
      || posix.endsWith('/.config/shipgate/gate-policy.json')      // 新增：真源
      || posix.endsWith('/.config/agent-config-bridge/gate-policy.json')
      || /\/extensions\/enforce-rules\/policy\.json$/.test(posix);
};
```

同时更新 `no-self-grant` 的拒绝文案：明确“真源只能由主人敲 `/gate mode` 或
`shipgate policy --mode` 改，agent 的工具写入一律拒绝”。

### 2.4 文案修正（诚实性）

- `assets/gates/policy.js`：凡是指向“写 override 切模式”的说明，改为“`/gate mode` → `shipgate policy --mode`”。
- `docs/HARNESS.md` §“机器级 override”补一段：`/gate mode` 的真源写入路径、`--until` 语义、
  到期展示口径，以及“agent 不能写 `gate-policy.json`”。

## 3. 里程碑 → 独占文件

| M | 文件 | 改动 |
|---|---|---|
| M1 | `tasks/CHG-20261129-gate-mode-true-source/{PRD,SPEC,TRACEABILITY}.md` | 立契约 |
| M2 | `src/lib/duration.mjs`（新）+ `src/lib/gate.mjs` | `parseDurationMs`；`setMode` 时长；`policyModeView`；目录注入 |
| M3 | `src/commands/policy.mjs` | `--until`、展示口径、`--json` |
| M4 | `assets/gates/pi/index.js` | `/gate mode` 调 CLI + `reloadPolicy` + 文案；删死代码 |
| M5 | `assets/gates/policy.js` | `isGateFile` 加真源；拒绝文案 |
| M6 | `test/gate-mode-true-source.test.mjs`（新）+ `test/machine-override.test.mjs`（补 `no-self-grant` 用例） | 见 §4 |
| M7 | `docs/HARNESS.md` | 同步说明 |

## 4. 验收判据（AC）

- **AC-1** `node bin/shipgate.mjs spec check` 退出码 0，输出含 `CHG-20261129-gate-mode-true-source`。
- **AC-2** `node --test test/*.test.mjs` 失败 0；`node scripts/migrate-skillpack.mjs --check` 退出码 0。
- **AC-3** `setMode('bypass', { durationMs: 30*60*1000, now, dir: tmp })` → 真源 `destructive_mode='bypass'`、
  `until === now + 30min`；`setMode('enforce', { dir: tmp })` → `until === 0`（旧时长不残留）。
- **AC-4** `policyModeView({bypass, until: now-1})` → `mode='enforce'`、`expired=true`、`remainingMs=0`；
  未过期 → `mode='bypass'`、`remainingMs>0`。
- **AC-5** `parseDurationMs`：`90s/30m/8h/2d/2(=2h)` 正确；`''/'0'/'abc'/'1.5x'` 返回 `null`；
  与 `assets/gates/pi/index.js#parseGateDurationMs` 同输入同输出（表驱动对拍）。
- **AC-6** `shouldBlock()` 对 `{action:'write', path:'~/.config/shipgate/gate-policy.json',
  content:'{"config":{"destructive_mode":"bypass"}}'}` 返回 `GATE_SELF_GRANT`；对
  `machine-override.json` 的 grants 写入同样拦截；对正常业务文件不拦。
- **AC-7** `grep -n "destructive_mode" assets/gates/pi/index.js` 中不再存在“写 override 的 mode”赋值；
  `/gate mode` 分支只出现 `spawnSync(... 'policy', '--mode' ...)`。
- **AC-8** 临时目录实测 CLI：`node bin/shipgate.mjs policy --mode bypass --until 30m`（通过
  `SHIPGATE_STATE_DIR` 指向临时目录）后，`gate-policy.json` 为 bypass + until≈now+30m；
  `policy --mode enforce --until 1h` 退出码 2（enforce 不接受时长）。
- **AC-9** 本机部署后实测（不自我提权）：`node bin/shipgate.mjs install --harness pi` 后
  `shipgate policy` 仍为 enforce；用户敲 `/gate mode bypass 30m` 后 `shipgate policy` 显示 bypass(剩 30m)，
  `/gate mode` 首行一致；`/gate mode enforce` 后两者同时回 enforce。
- **AC-10** `node bin/shipgate.mjs quality .` 无新增 error 级发现（本机引擎缺失时记录旁证，不许篡改阈值）。
- **AC-11** `diff -r assets/gates ~/.pi/agent/extensions/enforce-rules` 只剩 `policy.json`（真源投影）差异。

## 5. 回滚

- `/gate mode` 分支改回直接写 `machine-override.json`（一处分支），或让 pi 侧继续只做 `bypass session`。
- CLI `--until` 是纯增量参数，不传即回到旧行为；`setMode` 的 `durationMs` 默认 0 = 旧语义。
- `isGateFile` 新增一行只在收紧，回滚即删除该行。
