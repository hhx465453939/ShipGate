---
change_id: CHG-20261128-machine-override-single-source
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
extends: CHG-20261128-gate-bundle-integrity
approved_by: maintainer
approved_at: 2026-11-28
---

# SPEC — 机器级 override 收敛到单一配置根，mode 只由真源决定

## 1. 上下文与既有接口

沿用：`stateDir()`（`~/.config/shipgate`，`src/lib/state.mjs`）、`globalPolicyPath()`（`src/lib/gate.mjs`）、`loadPolicy` / `savePolicy` / `mergePolicy` / `projectPolicy` / `syncPolicyToHarnesses`（`src/lib/gate.mjs`）、`installGateBundle`（`src/lib/gate.mjs`）、`detectLegacyGates`（`src/lib/gate.mjs:264-288`）、`reportLegacyGates`（`src/commands/deploy.mjs:131-169`）、`assets/gates/{policy.js,pi/index.js,dsh/index.js}`、`Verdict` 与退出码约定。

**门控判定规则一行不动**（红线清单、危险命令识别、grant 档位语义、`normalize*` 系列）。本 CHG 只改"override 文件在哪、从哪里读、mode 归谁管"。

### 1.1 复现基线（2026-11-28，本机 Ubuntu / Node 24.22.1）

```
$ node -e "…applyMachineOverride + effectiveDestructiveMode…"
真源 destructive_mode       : enforce
override 文件 destructive_mode: bypass
→ merge 后                   : bypass
→ 运行时实际生效模式          : bypass
→ 有效期                     : 永不到期
→ 受保护工作区               : 4 条
```

`grep -n agent-config-bridge assets/gates/policy.js` → 4 处（1531 文案、2105 路径、3528 文案、3631 `isGateFile`）；`pi/index.js`、`dsh/index.js` 无硬编码，均经 `machineGateConfigPath()` 单点取路径。

## 2. 设计

### 2.1 override 路径迁入 ShipGate 配置根

`assets/gates/policy.js`：

```js
export const machineGateConfigPath = (home = null) => {
  const base = home ?? process.env.HOME ?? process.env.USERPROFILE ?? '';
  return base ? join(base, '.config', 'shipgate', 'machine-override.json') : null;
};

/** 旧 bridge 路径，只读回退用；不再作为写入目标。 */
export const legacyMachineOverridePath = (home = null) => {
  const base = home ?? process.env.HOME ?? process.env.USERPROFILE ?? '';
  return base ? join(base, '.config', 'agent-config-bridge', 'gate-policy.json') : null;
};
```

契约含义：**门控的机器级配置只有 `~/.config/shipgate/machine-override.json` 一个写入目标**；旧 bridge 文件从此只读。

### 2.2 mode 不进 override（机制级保证）

`readMachineOverride()` 读取后立刻做 sanitize，无论来自新路径还是旧路径：

```js
const OVERRIDE_ALLOWED_KEYS = ['destructive_grants', 'protected_worktrees'];

const sanitizeOverride = (doc) => {
  const config = doc?.config;
  if (!config || typeof config !== 'object' || Array.isArray(config)) return null;
  const kept = {};
  for (const key of OVERRIDE_ALLOWED_KEYS) {
    if (config[key] !== undefined) kept[key] = config[key];
  }
  // destructive_mode / destructive_mode_until 一律丢弃：mode 的唯一真源是
  // gate-policy.json。历史上正是一份 `bypass + until:0` 的 override 把真源的
  // enforce 永久盖住，而 doctor 只报"第二份 policy"，没人发现运行时已经没闸。
  return Object.keys(kept).length > 0 ? { config: kept } : null;
};
```

读取顺序：新路径存在 → 用它；否则旧路径存在 → 用它（只读回退）；两者都没有 → `null`。

`sanitizeOverride` 同时用于新路径：即使有人手动往 `machine-override.json` 里写 `"destructive_mode": "bypass"`，也进不了运行时——这是 G2 的机制级落点，不依赖"别忘了"。

### 2.3 文案与 `isGateFile`

- `policy.js:1531` 的改革指引改为 ShipGate 自身：`改 ShipGate 仓库 assets/gates/ → node --test → node bin/shipgate.mjs install`。
- `policy.js:3528` 的登记位置改为 `~/.config/shipgate/machine-override.json`。
- `policy.js:3631` 的 `isGateFile` 判定同时接纳新路径与旧路径（两个都是门控自身文件，不许当普通文件写）。

### 2.4 doctor 口径

`src/lib/gate.mjs detectLegacyGates` 增加：

```js
legacyOverride: exists(legacyMachineOverridePath) ? legacyMachineOverridePath : null,
```

`src/commands/deploy.mjs reportLegacyGates` 把 `LEGACY_POLICY_SOURCE` 换成 `LEGACY_OVERRIDE_FILE`：

- `level: 'info'`（旧文件已被停读，不再影响行为）
- message：`旧 override 文件已停读：<path>（其中 destructive_mode 不再生效；grants 已由新路径接管）。可删除。`
- command：`rm -f <path>`（不再是 `mv .disabled`——后者对活跃 override 无效，正是本 CHG 修掉的错误提示）

旧字段 `bridgePolicy` / `bridgePolicyMode` 语义保留给其他调用方（`dsh` 侧检查），但 doctor 展示改用新字段。

## 3. 里程碑 → 独占文件

| M | 文件 | 改动 |
|---|---|---|
| M1 | `tasks/CHG-20261128-machine-override-single-source/{PRD,SPEC,TRACEABILITY}.md` | 立契约 |
| M2 | `assets/gates/policy.js` | 路径迁移 + `legacyMachineOverridePath` + `sanitizeOverride` + 读取顺序 + 两处文案 + `isGateFile` |
| M3 | `src/lib/gate.mjs` | `detectLegacyGates` 增 `legacyOverride` 字段 |
| M4 | `src/commands/deploy.mjs` | `LEGACY_POLICY_SOURCE` → `LEGACY_OVERRIDE_FILE`（info + 可删除命令） |
| M5 | `test/machine-override.test.mjs` | 六组用例（见 AC-4/5） |
| M6 | `docs/`、`README.md`、`AGENTS.md`（若提及旧路径） | 文档同步 |

## 4. 验收判据（AC）

- **AC-1** `node bin/shipgate.mjs spec check` 退出码 0，输出含 `CHG-20261128-machine-override-single-source`。
- **AC-2** `node --test test/*.test.mjs` 失败 0；`node scripts/migrate-skillpack.mjs --check` 退出码 0。
- **AC-3** `grep -n 'agent-config-bridge' assets/gates/policy.js` 只命中：`legacyMachineOverridePath` 常量、`isGateFile` 的旧路径判定、注释/迁移说明（≤3 处功能代码），且不含"写入旧路径"。
- **AC-4** 迁移用例：临时 HOME 造旧文件 `{config:{destructive_mode:"bypass",destructive_grants:{"db-ddl":"allow"}}}` → `applyMachineOverride(真源)` 后 `destructive_mode === 'enforce'`（真源值）、`destructive_grants['db-ddl'] === 'allow'`（保留）。
- **AC-5** 新路径优先：新文件与旧文件同时存在且内容不同 → 只读新文件；新文件缺失时旧文件的 grants 仍生效。
- **AC-6** `readMachineOverride` 对含 `destructive_mode` 的**新**文件同样丢弃该键（`applyMachineOverride` 后仍为真源 mode）。
- **AC-7** `reportLegacyGates`：旧文件存在时输出 `code === 'LEGACY_OVERRIDE_FILE'` 且 `level === 'info'`，`command` 为删除命令；旧文件不存在时无该 finding。
- **AC-8** `shipgate install --yes` 后本机实测：`applyMachineOverride` 合并结果 `destructive_mode === 'enforce'`、`effectiveDestructiveMode === 'enforce'`、`protected_worktrees.length === 4`。
- **AC-9** `node bin/shipgate.mjs quality .` score ≥ 80 且无 error 级发现。
- **AC-10** `shipgate doctor` 不再出现 `LEGACY_POLICY_SOURCE`。

## 5. 回滚

`machineGateConfigPath` 一行改回 `~/.config/agent-config-bridge/gate-policy.json` 即可恢复旧行为；`sanitizeOverride` 只做过滤不做破坏性操作，回滚无数据迁移。旧 override 文件在原位保留（本 CHG 不删它——门控自保护不允许 agent 删自己的配置目录）。
