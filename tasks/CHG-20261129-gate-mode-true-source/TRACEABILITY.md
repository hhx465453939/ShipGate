---
change_id: CHG-20261129-gate-mode-true-source
version: 1
status: approved
approved_by: maintainer
approved_at: 2026-11-29
---

# TRACEABILITY — `/gate mode` 写入真源

对应 CHG：`CHG-20261129-gate-mode-true-source` ｜ SPEC v1 ｜ 承接 `CHG-20261128-machine-override-single-source`

## 1. 需求 → 设计 → 里程碑 → 验收

| # | PRD 目标 | SPEC 落点 | 里程碑 | 验收 |
|---|---|---|---|---|
| G1 | `/gate mode` 在输入框真正生效 | §2.2 | M4 | AC-7、AC-9、AC-11 |
| G2 | mode 单一写入者 = ShipGate CLI | §2.1、§2.2 | M2、M3、M4 | AC-3、AC-7、AC-8 |
| G3 | 有界 bypass 可表达（--until） | §2.1 | M2、M3 | AC-3、AC-4、AC-5、AC-8 |
| G4 | 到期展示诚实 | §2.1 | M2、M3 | AC-4、AC-9 |
| G5 | agent 不能手写真源 | §2.3 | M5 | AC-6 |
| G6 | 零新依赖、失败显式报错 | §2.2 | M4 | AC-2、AC-9、AC-10 |
| G7 | 文档口径同步 | §2.4 | M7 | AC-11（人工核对） |

## 2. 验收执行记录（实测填写，不许预先勾选）

| AC | 判据 | 实测命令 / 证据 | 结果 |
|---|---|---|---|
| AC-1 | spec check 含本 CHG | `node bin/shipgate.mjs spec check` | ✔ `14 个变更契约成立`，列表含 `CHG-20261129-gate-mode-true-source` |
| AC-2 | 单测与技能包校验通过 | `node --test test/*.test.mjs`；`node scripts/migrate-skillpack.mjs --check` | ✔ `tests 93 / pass 92 / fail 0 / skipped 1`（skip 为 goal-mode/auto-continue 互斥的环境用例）；`✔ 迁移体检通过` |
| AC-3 | setMode 时长/清零正确 | `node --test test/gate-mode-true-source.test.mjs` | ✔ 3 个用例通过：`until === now + 30min`；`enforce` 后 `until === 0`；`enforce + duration` 抛错 |
| AC-4 | 到期视图回落 enforce | 同上 | ✔ `expired:true → mode='enforce'`、`remainingMs=0`；未过期 `mode='bypass'`、`remainingMs=30min` |
| AC-5 | 时长解析两侧一致 | 同上（表驱动对拍 11 组） | ✔ `90s/30m/8h/2d/2/1.5h` 两侧同值；`''/0/abc/1.5x/-5m` 两侧同为 `null` |
| AC-6 | agent 写真源被 GATE_SELF_GRANT 拦 | 同上（`shouldBlock`） | ✔ `gate-policy.json` → `GATE_SELF_GRANT`；`machine-override.json` 的 grants → `GATE_SELF_GRANT`；普通文件不拦 |
| AC-7 | pi 侧不再写 override 的 mode | `grep -n "destructive_mode" assets/gates/pi/index.js` | ✔ 只剩 `modeState()` 的 3 处**读**（825/826/834）；写路径为 `spawnSync('policy','--mode',…)`（1005-1007） |
| AC-8 | CLI `--until` 端到端（隔离 state dir） | `SHIPGATE_STATE_DIR=<tmp> node bin/shipgate.mjs policy --mode bypass --until 30m --dry-run` | ✔ 输出 `destructive_mode = bypass（剩 30m，直到 …）`；真源 `until` 偏差 30.0 分钟；`policy --mode enforce --until 1h` → 退出码 2；`policy` 展示 `bypass（剩 30m）` |
| AC-9 | 本机 install 后实测开关（不自我提权） | `node bin/shipgate.mjs install --harness pi`；`gateStatus()` 实测 | ⚠ 部署后 `gateStatus(pi)= mode bypass / storedMode bypass / protected 4`；真源当前即 bypass（01:49 由主人手动 `shipgate policy --mode bypass` 切成，本 CHG 未改真机模式）。`/gate mode` 的参数与成功重读由端到端用例（假 CLI）覆盖；**真机输入框最终确认需主人敲一次 `/gate mode enforce` 或 `bypass 30m`** |
| AC-10 | quality 无新增 error | `node bin/shipgate.mjs quality .`；`aislop scan . --json` | ⚠ quality `scoreable=false`（本机 lint 引擎失败：i3-2130 无 AVX2，oxlint SIGILL——与既有基线一致，非本 CHG 引入）；`aislop` 5 个 error 全在既有 vendored `assets/`，本 CHG 改动的 7 个文件 0 error |
| AC-11 | 部署产物与 assets 一致 | `diff -r assets/gates ~/.pi/agent/extensions/enforce-rules` | ✔ 只剩：`index.js`（安装器按 harness 生成）、`policy.json`（真源投影）、`README.md`/旧 `.bak`（部署目录自有）——与基线同构 |

## 3. 影响面与回归关注

| 面 | 说明 |
|---|---|
| `/gate mode` 写盘 | 从“写 override 死键”改为“spawn `shipgate policy --mode`”；失败路径必须显式报错 |
| 同会话生效 | 成功后 `reloadPolicy()` 重读本 harness `policy.json`；否则界面仍显示启动快照 |
| 跨 harness | `policy --mode` 走 `syncPolicyToHarnesses`，pi/dsh 的 `policy.json` 同步为同一值 |
| grants 路径不变 | `/gate grant|ask|deny|reset` 仍写 `machine-override.json`，本 CHG 不碰 |
| 安全边界 | `isGateFile` 新增真源路径，只收紧不放宽；不改变任何判定规则 |
| 测试隔离 | `SHIPGATE_STATE_DIR` 仅用于隔离 state 目录（测试/演练），不改变真机默认路径 |

## 4. 发布记录（2026-11-29）

| 项 | 值 |
|---|---|
| 代码提交 | `b70ca7d fix(gate): /gate mode 写入 ShipGate 真源，恢复持久 bypass 开关` |
| 发布提交 | `d879163 chore(release): 0.2.2`（tag `v0.2.2`） |
| CI（main） | run `46173676646` — success（Node 20/22/24 单测 + migrate + spec，quality job 同 run 内 success） |
| release | run `46173680100` — `verify` success、`publish` success（步骤 10 `npm publish` success） |
| npm registry | `shipgate-cli@0.2.2` 于 `2026-11-28T18:04:29Z` 可用，`dist-tags.latest = 0.2.2`；`npx --yes shipgate-cli@0.2.2 policy` 输出 `策略真源：bypass（不过期）· 受保护工作区 4 条` |
| 本机全局 CLI | `~/.nvm/.../bin/shipgate` → symlink 到本仓库 `bin/shipgate.mjs`，故 `/gate mode` spawn 到的已是含 `--until` 的新代码；`shipgate policy --mode bypass --until 45m --dry-run`（隔离 state）实测通过 |
| 仍待主人确认 | 重启 pi 后（适配器代码在启动时加载）敲一次 `/gate mode enforce` 或 `/gate mode bypass 30m`，核对 `/gate mode` 首行与 `shipgate policy` 同源 |
