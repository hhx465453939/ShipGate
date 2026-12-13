# TRACEABILITY — dsh 注入消息的身份字段修复与已有日志抢救

对应 CHG：`CHG-20261213-dsh-gate-message-identity` ｜ SPEC v1 ｜ PRD 已批准 ｜ 承接
`CHG-20261128-gate-parity-null-engine`

## 1. 需求 → 设计 → 里程碑 → 验收

| # | PRD 目标 | SPEC 落点 | 里程碑 | 验收 |
|---|---|---|---|---|
| G1 | 本仓不再写出缺 v4 身份的注入消息 | §2.1 | M1 | AC-1、AC-2 |
| G2 | 已损坏日志能被抢救回可加载状态 | §2.2 | M3 | AC-4、AC-5 |
| G3 | 抢救过程可复核（备份 / 自检 / 幂等） | §2.2 | M3 | AC-4 |
| G4 | 根因写进契约，阻止下一个 agent 猜字段 | §1.2、§5 | M4 | AC-6 |
| G5 | 字段名回退必须能被测试抓住 | §2.3 | M5 | AC-7 |

## 2. 里程碑 → 独占文件清单

| M | 独占文件 | 实际改动 |
|---|---|---|
| M1 | `assets/gates/dsh/index.js` | `messageCandidates` 第一候选改为 `{ id, role, content, source }`；旧 `messageId` 形状降为兼容候选；重写注释说明「dsh 写盘不校验身份，猜形状必然写坏」 |
| M2 | 无（部署动作） | 同步 `~/.dsh/extensions/enforce-rules/dsh/index.js` 与 `~/.pi/agent/extensions/enforce-rules/dsh/index.js` |
| M3 | `~/.dsh/tools/repair-session-identity.mjs` | 逐帧修复器（切帧用 `scanZstdFrames` 同算法，只重压含坏事件的帧；`--file` 支持单文件复核） |
| M4 | `tasks/CHG-20261213-dsh-gate-message-identity/` | PRD / SPEC / TRACEABILITY |
| M5 | `test/gate-message-identity.test.mjs` | 执行适配器的 `messageCandidates` 本体，钉死首选候选带 `id`、兼容候选复用同一 id |

## 3. 验收执行记录（实测填入）

| AC | 命令 / 场景 | 结果 | 时间 |
|---|---|---|---|
| AC-1 | `node _sessionfix/ac1-verify.mjs`（从源与两个落点各取 `messageCandidates` 并**执行**，把产出喂给身份判据） | ✅ 三处全 PASS。`candidate[0] = {"id":"enforce-rules-mxlub0za-1","role":"user","content":[{"type":"text",…}],"source":{"kind":"enforce-rules"}}`；`identity ok=true`、`retired-field-in-primary=false`、兼容候选仍带 `messageId` 且与首选共享同一 id 值 | 2026-12-13 20:47 |
| AC-2 | 同上脚本的源码断言 | ✅ 首选行 `{ id, role: 'user', content, source: { kind: 'enforce-rules' } },`；代码中 `messageId` 仅剩 1 处，位于兼容候选 `{ role: 'user', messageId: id, … }` | 2026-12-13 20:47 |
| AC-3 | `Get-FileHash -Algorithm SHA256` 三处对比 | ✅ 源与两个落点哈希一致（SHA256 前缀 `26058BB18DF0…`，三行同值） | 2026-12-13 20:46 |
| AC-4 | `repair-session-identity.mjs --file <已修日志> --dry-run` / `--file <修复前备份> --dry-run` | ✅ 已修日志：`OK … (no defective events; 856 frames, 1642 records)`、`would repair=0`（幂等）；修复前备份：`WOULD FIX … events=20 frames=20/856`（**判据可红**，不是永远报 OK） | 2026-12-13 20:48 |
| AC-5 | 全量扫描 18 份 `~/.dsh/sessions/**/session.v4.jsonl.zstd` + 逐份自检 | ✅ 16 份 `OK`（记录数 4/5/5/11/57/112/776/783/907/1118/1472/1642/1715/2725/3090），`failed=0`；2 份因**正在写入**被跳过（见 §4-1）。修复的 8 份均满足：首帧仍为单行 header、帧数不变、逐帧解压拼接全等、`seq` 连续、每条消息事件带身份。修复前 9 份坏（最严重 43 条坏事件），修复后 8 份转 `ok` | 2026-12-13 20:49 |
| AC-6 | `node bin/shipgate.mjs spec check` / `quality` | 见 §3.1 | 2026-12-13 |
| AC-7 | `node --test test/gate-message-identity.test.mjs`，并把首选候选临时改回 `messageId` 复跑 | ✅ 绿：2/2 通过。红向验证：把首选候选取回 `{ role: 'user', messageId: id, … }` 后测试失败（`compatibility.messageId` 为 `enforce-rules-mxlvhyyv-2`、`primary.id` 为 `undefined`），还原后恢复 2/2 通过 —— 断言不是恒真 | 2026-12-13 21:24 |

### 3.1 AC-6 实测

| 闸 | 命令 | 结果 | 时间 |
|---|---|---|---|
| spec | `node bin/shipgate.mjs spec check` | ✅ `26 个变更契约成立`，含本 CHG | 2026-12-13 20:52 |
| quality（改动范围） | `node bin/shipgate.mjs quality --changes` | ✅ `score 100 ≥ 80，无 error 级发现` | 2026-12-13 20:52 |
| quality（全仓，CI 口径） | `node bin/shipgate.mjs quality .`（aislop 0.23.0，与 ci.yml 固定版本一致） | ✅ `score 91 ≥ 80，无 error 级发现` | 2026-12-13 21:26 |

### 3.2 推送前本地复跑 CI 四道检查（2026-12-13 21:25）

`ci.yml` 的 verify job 的四步 + quality job，在本机逐条跑通：

| CI 步骤 | 本地命令 | 结果 |
|---|---|---|
| 敏感扫描 | `node scripts/check-sensitive.mjs` | ✅ `278 files，0 命中` |
| 单元测试 | `node --test "test/*.test.mjs"` | ✅ 184 tests / 180 pass / 0 fail / 4 skipped（含新增 2 条） |
| 技能包体检 | `node scripts/migrate-skillpack.mjs --check` | ✅ `32 个技能目录；命令 24；subagent 2` 通过 |
| 契约闸 | `node bin/shipgate.mjs spec check` | ✅ 26 个契约成立 |
| 质量闸（全仓） | `node bin/shipgate.mjs quality .` | ✅ score 91 |

注：`node --test test/`（传目录）在本机 Node 24 会报一条空测试失败，CI 与 `package.json`
用的都是 `test/*.test.mjs` 通配写法，已验证该写法全绿；不改 `package.json`。

### 3.3 0.5.2 发布与 npm 正式包实测核对（2026-12-13）

| 项 | 实测结果 |
|---|---|
| 升版与标签 | 升版提交 `664f318`（`package.json` `0.5.1` → `0.5.2`，blob 保持 `i/lf`），标签 `v0.5.2` |
| 升版前本地闸 | `sensitive:check` 0 命中（278 文件）；`node --test "test/*.test.mjs"` 184 tests / 180 pass / 0 fail / 4 skipped；`skillpack:check` 通过；`spec check` 26 契约成立；`quality .` score 91；`security` 0 error；`npm pack --dry-run` 167 文件 |
| GitHub Actions `ci` | `completed / success`（run `49117483450`：`verify (20)` / `verify (22)` / `verify (24)` / `quality` 全过） |
| GitHub Actions `release` | `completed / success`（run `49117489100`，`v0.5.2`：`verify` 与 `publish` 均通过） |
| npm 登记状态 | `npm view shipgate-cli version` = `0.5.2`，`dist-tags.latest` = `0.5.2`，发布时间 `2026-12-13T13:50:54.506Z`，shasum `5d0c2b045d86fbcc5f0414909237b61c1a8f6dd9` |
| 正式包字节与运行态核对 | 下载 `shipgate-cli-0.5.2.tgz` 校验 SHA1 匹配；解压后 167 个文件与 `v0.5.2` 标签逐字节一致（`missing=0`、`diff=0`）；从正式包加载 `assets/gates/dsh/index.js` 执行 `messageCandidates`，首选候选键为 `id,role,content,source`（无 `messageId`），兼容候选复用同一 `id` |

## 4. 风险、边界与遗留

1. **两份日志此刻正被写入，已按设计跳过**：`session-bdb1b71f…`（本次会话自身）与
   `session-5e1e5673…`（20:49 仍在增长）。修复器只重写"安静 ≥120 秒"的日志，
   避免在写入方脚下替换文件。安静后跑一次
   `node ~/.dsh/tools/repair-session-identity.mjs` 即可补齐，幂等、有备份。
2. **M1 需要重启 dsh 才生效**：桌面端进程已加载旧模块，本次改动只改磁盘上的适配器。
   重启后新注入的提醒才会带 `id`。
3. **备份位置**：每份被修日志同目录 `session.v4.jsonl.zstd.bak-<YYYYMMDD-HHMMSS>`，
   原字节完整保留，可直接回滚。
4. **上游缺陷已记录未修**：dsh 的写盘路径（`agent.inject`/`steer`）不对消息身份做校验，
   `assertMessageEventShape` 只挂在读路径（`adoptSessionEvent` 的入向调用者仅
   `session-query` 与 `session-persistence` 的存储校验）。因此任何插件写错形状都会
   "当时成功、下次加载全毁"。本 CHG 不碰 dsh 本体（见 SPEC §5）。
5. **门控规则未动**：`assets/gates/policy.js`、`classifier.js` 一行未改。
