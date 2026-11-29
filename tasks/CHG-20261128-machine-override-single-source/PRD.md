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

# PRD — 机器级 override 收敛到单一配置根，mode 只由真源决定

## 1. 背景（有据可查）

| 事实 | 证据 |
|---|---|
| 真源说 enforce，运行时实际 bypass | 本机实测（2026-11-28）：`~/.config/shipgate/gate-policy.json` 为 `enforce`；`~/.config/agent-config-bridge/gate-policy.json` 为 `{"destructive_mode":"bypass","destructive_mode_until":0}` |
| override 优先级高于真源 | `assets/gates/policy.js` `applyMachineOverride`：`config = { ...policy.config, ...override }` |
| `bypass + until:0` 是永久放行 | `effectiveDestructiveMode`（2073-2081）：`until > 0 && now >= until` 才回落；`until=0` 永不到期。`destructiveModeRemainingMs` 对 `until<=0` 返回 `null` |
| 合并实证 | 用门控自身函数实测：`merge 后 = bypass`、`运行时实际生效 = bypass`、`有效期 = 永不到期`、受保护工作区 4 条未被覆盖 |
| 该文件是活跃 override 存储位 | `machineGateConfigPath()` 返回 `~/.config/agent-config-bridge/gate-policy.json`；`pi/index.js:272,838,1095` 与 `dsh/index.js:360` 均消费它 |
| 唯一写入者是 `/gate` 命令 | `pi/index.js` 的 `writeGateDoc`（809-829、1055-1096）；无守护进程会重建该文件 |
| 真源与 override 分处两个配置目录 | `stateDir()` = `~/.config/shipgate`；override 在 `~/.config/agent-config-bridge` |
| `shipgate doctor` 持续报遗留冲突 | `reportLegacyGates` 的 `LEGACY_POLICY_SOURCE`（`src/commands/deploy.mjs:131-169`） |
| 该路径来自已收缩的 bridge | bridge 仓库 `0517f89 feat(targets): 收缩为纯桥，门控与续跑迁出到 ShipGate`；`assets/gates/policy.js` 与门控迁移前的 bridge bundle 同源，ShipGate 侧才是当前权威源 |

### 1.1 危害

1. **安全**：operator 以为门控在 enforce，实际所有破坏性命令（`git reset --hard`、递归删除、`rm -rf` 非红线目标等）无条件放行，只有 6 类红线仍拦。这类"看着有闸、实际没有"是最难发现的失效形态。
2. **真源失去权威**：ShipGate 的 `gate-policy.json` 写着 enforce，任何据此做的审计、报告、验收结论都是错的。
3. **告警疲劳**：`doctor` 每次报 `LEGACY_POLICY_SOURCE`，而"清理命令"（`mv` 成 `.disabled`）对活跃 override 无效——文件还在，照样被读。

## 2. 目标与非目标

### 目标

- **G1** override 与 policy 真源同处一个配置根（`~/.config/shipgate/`），机器上只有一个门控配置目录。
- **G2** `destructive_mode` 的唯一真源是 `gate-policy.json`；override 即使被写入 mode 字段也不得影响运行时（机制级保证，不靠纪律）。
- **G3** 旧 override 里的用户资产（`destructive_grants`、`protected_worktrees`）平滑继承，不丢授权、不丢红线。
- **G4** `doctor` 口径诚实：旧文件报"已停读、可删除"，不再报"第二份真源 / 取决于加载顺序"。
- **G5** 可回滚：保留旧路径的只读回退与一行回滚点。

### 非目标

- 不改任何门控判定规则（红线清单、危险命令识别、grant 档位语义）。
- 不动 `destructive_grants` 的持久化位置（仍由 `/gate grant` 写 override）。
- 不做跨 harness 的 override 共享（每台机一份，本来如此）。
- 不改 bridge 仓库（其门控已迁出，不再维护该 bundle）。

## 3. 用户故事

1. 作为机器主人，我希望 `~/.config/shipgate/gate-policy.json` 里写的 mode 就是实际生效的 mode，不需要记住"还有个 override 文件会盖住它"。
2. 作为机器主人，我希望以前用 `/gate grant db-ddl allow` 做的授权在升级后仍然有效。
3. 作为机器主人，我希望 `shipgate doctor` 不再每次警告一个我按提示清理也不消失的文件。
4. 作为 agent，我需要在 `~/.config/agent-config-bridge/` 被误 `rm -rf` 时不会丢掉受保护工作区红线（红线随真源走）。

## 4. 依赖与风险

| 项 | 说明 |
|---|---|
| 依赖 | `assets/gates/policy.js`（vendored 门控源，ShipGate 内唯一权威副本）；`src/lib/gate.mjs` 的 `detectLegacyGates`；`src/commands/deploy.mjs` 的 `reportLegacyGates` |
| 风险 1 | 老用户只有旧 override、没有新文件 → 必须靠只读回退保住 grants（G3/AC-5 覆盖） |
| 风险 2 | 有人手改过 `applyMachineOverride` 的语义 → 测试锁死"mode 不进 override"这条结论 |
| 风险 3 | dsh 适配器与 pi 适配器路径分叉 → 两者都从 `machineGateConfigPath` 单点取，不各自拼路径 |
| 回滚 | `machineGateConfigPath` 改回旧常量一行即可；旧路径只读回退可保留长期 |

## 5. 成功指标

- 本机实测：`merge 后 destructive_mode = enforce`、`effectiveDestructiveMode = 'enforce'`，与真源一致。
- 旧 grants 实测保留：造一份含 `destructive_grants` 的旧文件，迁移后 grant 仍生效、`destructive_mode` 被丢弃。
- `shipgate doctor` 不再出现 `LEGACY_POLICY_SOURCE`（改为 `LEGACY_OVERRIDE_FILE` / info 级）。
- `node --test` 0 失败，`shipgate quality` score ≥ 80 无 error。

## 6. Definition of Ready / Done

**DoR**：根因已用门控自身函数实证（见 §1）；改动文件范围已锁定；无新增运行时依赖。

**DoD**：三件套契约成立（`spec check` 过）；实现 + 测试 + 文档同步；`node --test` / `migrate-skillpack --check` / `quality` 全绿；本机 `shipgate install` 后实测 enforce 且 4 条受保护工作区未丢；TRACEABILITY 每条 AC 填实测输出而非打勾。
