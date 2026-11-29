---
change_id: CHG-20261128-machine-override-single-source
version: 1
status: approved
approved_by: maintainer
approved_at: 2026-11-28
---

# TRACEABILITY — 机器级 override 收敛到单一配置根

对应 CHG：`CHG-20261128-machine-override-single-source` ｜ SPEC v1 ｜ 承接 `CHG-20261128-gate-bundle-integrity`

## 1. 需求 → 设计 → 里程碑 → 验收

| # | PRD 目标 | SPEC 落点 | 里程碑 | 验收 |
|---|---|---|---|---|
| G1 | override 与真源同处一个配置根 | §2.1 | M2 | AC-3、AC-5、AC-8 |
| G2 | mode 唯一真源，override 不得携带 mode | §2.2 | M2 | AC-4、AC-6、AC-8 |
| G3 | 旧 override 的 grants / protected 平滑继承 | §2.2 读取顺序 | M2 | AC-4、AC-5 |
| G4 | doctor 口径诚实（已停读 + 可删除） | §2.4 | M3、M4 | AC-7、AC-10 |
| G5 | 可回滚 | §5 | M2 | AC-2（回归不破） |

## 2. 验收执行记录（实测填写，不许预先勾选）

| AC | 判据 | 实测命令 / 证据 | 结果 |
|---|---|---|---|
| AC-1 | spec check 含本 CHG | `node bin/shipgate.mjs spec check` | ✔ 输出 `13 个变更契约成立`，列表含 `CHG-20261128-machine-override-single-source` |
| AC-2 | 单测与技能包校验通过 | `node --test test/*.test.mjs`；`node scripts/migrate-skillpack.mjs --check` | ✔ `tests 82 / pass 81 / fail 0 / skipped 1`（skip 为 goal-mode/auto-continue 互斥的环境相关用例）；`✔ 迁移体检通过` exit=0 |
| AC-3 | 旧路径仅存于 legacy 常量 / isGateFile / 注释 | `grep -n 'agent-config-bridge' assets/gates/policy.js` | ✔ 仅 2 处：`2118`（`legacyMachineOverridePath` 只读回退常量）、`3693`（`isGateFile` 旧路径保护）；无任何写入旧路径的代码 |
| AC-4 | 旧文件的 mode 被丢弃、grants 保留 | `node --test test/machine-override.test.mjs` | ✔ 用例「旧文件的 bypass 被丢弃，真源 enforce 生效，grants 保留」通过：`mode=enforce`、`effectiveDestructiveMode=enforce`、`grants['db-ddl']=allow` |
| AC-5 | 新路径优先 + 旧文件 grants 不回灌 | 同上（优先级用例） | ✔ 用例「新 override 存在时优先，旧文件的 grants 不再参与」通过：`git-force-push=deny` 生效、旧文件 `db-ddl=allow` 未回灌 |
| AC-6 | 新文件的 `destructive_mode` 也被丢弃 | 同上（sanitize 用例） | ✔ 用例「新 override 里手写的 destructive_mode 同样不生效」通过：手写 `bypass + until:0` 后仍为 `enforce` |
| AC-7 | doctor finding 为 LEGACY_OVERRIDE_FILE / info | 单测 + `reportLegacyGates` 实跑 | ✔ 用例「doctor 把旧 override 报成可删除的遗留文件」+ topology「LEGACY_OVERRIDE_FILE：旧 override 已停读」通过；`level=info`、命令 `rm -f`、无 `LEGACY_POLICY_SOURCE` |
| AC-8 | 本机 install 后运行时为 enforce 且 4 条红线在 | `applyMachineOverride` + `effectiveDestructiveMode` 实测脚本（新产物） | ✔ 实测：`override 写入目标 = ~/.config/shipgate/machine-override.json`；真源 `enforce`；旧文件仍在盘上写着 `bypass`；`merge 后 mode = enforce`；`运行时实际生效 = enforce`；`受保护工作区 = 4 条` |
| AC-9 | quality ≥ 80 无 error | `node bin/shipgate.mjs quality .` | ⚠ 本机无法评分（环境类，非代码）：`scoreable=false, failedEngines=[lint]`，闸返回 code 3——本机 i3-2130 无 AVX2，oxlint 二进制 SIGILL。旁证：`aislop scan . --json` 的 5 个 error 全落在被闸排除的 vendored `assets/`（`ai-slop/swallowed-exception` ×2、`ai-slop/hallucinated-import` ×3），**改动文件 0 条诊断**；该闸由 `.github/workflows/ci.yml` 在 CI 覆盖 |
| AC-10 | doctor 不再报 LEGACY_POLICY_SOURCE | `shipgate doctor` | ✔ 输出 `LEGACY_OVERRIDE_FILE：旧 override 文件已停读…（destructive_mode=bypass 已不生效）`，`level=info`，附 `rm -f` 命令；无 `LEGACY_POLICY_SOURCE`；`✔ 6 个 harness 的产物与 manifest 一致` |

## 3. 影响面与回归关注

| 面 | 说明 |
|---|---|
| `/gate` 命令写盘 | 写入目标切换为新路径；`readGateDoc` / `writeGateDoc` 走 `machineGateConfigPath()`，无需各自拼路径（已确认 `pi/index.js`、`dsh/index.js` 无硬编码旧路径） |
| 旧机器升级 | 无新文件时只读回退旧文件，grants 不丢；旧文件中的 `destructive_mode` 被丢弃（这正是本 CHG 要的） |
| 受保护工作区 | override 的 `protected_worktrees` 仍被合并，红线不因路径迁移丢失（AC-8 实测 4 条） |
| doctor 输出 | 文案与其他 finding 的级别体系保持一致（info 不打断"只有 warn/error 才要人动手"的约定） |
