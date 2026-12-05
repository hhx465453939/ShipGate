---
change_id: CHG-20261205-eol-tolerant-check
version: 1
status: approved
approved_by: maintainer
approved_at: 2026-12-05
---

# TRACEABILITY — 体检比内容时忽略换行符；安装器照旧按字节

对应 CHG：`CHG-20261205-eol-tolerant-check` ｜ SPEC v1 ｜ 体检不再把「只差 CRLF / LF」报成 skill 与源不一致；安装器、manifest、过时落点的判据都不动

## 1. 需求 → 设计 → 里程碑 → 验收

| # | PRD 目标 | SPEC 落点 | 里程碑 | 验收 |
|---|---|---|---|---|
| G1 | 体检忽略换行符 | §2.1、§2.2、§2.3 | M2、M3 | AC-2、AC-3、AC-4 |
| G2 | 真漂移照旧报 | §2.4 | M2 | AC-3 |
| G3 | 二进制逐字节 | §2.1、§2.4 | M2、M3 | AC-3 |
| G4 | 安装器行为不变 | §2.2、§2.3 | M3 | AC-3、AC-5 |
| G5 | 测试、文档、故障案例同步 | §2.4、§2.5 | M2、M4 | AC-3、AC-9 |
| — | 契约成立、无回归 | — | M1、M5、M6 | AC-1、AC-6、AC-7、AC-8、AC-10、AC-11 |

## 2. 验收执行记录（实测填写，不许预先勾选）

| AC | 命令 / 场景 | 实测结果 | 时间 |
|---|---|---|---|
| AC-1 | `node bin/shipgate.mjs spec check` | ✅ 退出码 0：`✔ [spec] 25 个变更契约成立（…）`，列表含 `CHG-20261205-eol-tolerant-check` | 2026-12-05 |
| AC-2 | 先红：基线树 + `test/drift-eol.test.mjs`；后绿：工作树 | ✅ 红：基线提交 `ecd0d88` 的树 + 新用例，`tests 4 / pass 0 / fail 4`（断言失败 3 处 `false !== true`、1 处 `true !== false`——只差换行符的被报成漂移，安装器那条用例里的体检也报了）。绿：工作树 `tests 4 / pass 4 / fail 0` | 2026-12-05 |
| AC-3 | `node --test test/drift-eol.test.mjs` | ✅ `tests 4 / pass 4 / fail 0`，§2.4 各行都有对应用例 | 2026-12-05 |
| AC-4 | 本机只读探针（LF 源 / 工作区源） | ✅ 修复前：以提交 `ecd0d88` 的 LF 导出为源，`ok=false`、`errors=378`，全是 skill 与源不一致。修复后以暂存区导出为源（65 个 skill 文件、0 个含 CR，即本次提交将进 npm 的字节；本机已部署的是工作区的副本，65 个里 50 个含 CR）：`ok=true`、`errors=0`（15 个 harness）。以工作区为源：`ok=true`、`errors=0`。反向对照——仍拿 `ecd0d88` 的 LF 导出当源：`errors=28`（`shipgate-install` 14 + `agent-fleet-ops` 14），这两个 skill 的文档在本次改动里真的变了，照报 | 2026-12-05 |
| AC-5 | 安装器不变 | ✅ 新用例「安装器照旧按字节」通过：`sourceTreeDrift()` 的默认值把只差换行符判成漂移；`installSkills` 恰好重装被翻了换行符的那一个，装完与源逐字节相同。全量里其余用到 `installSkills` 的 `test/skills.test.mjs`、`test/topology.test.mjs` 全过 | 2026-12-05 |
| AC-6 | `node --test test/*.test.mjs` | ✅ `tests 182 / pass 178 / fail 0 / skipped 4`，3.46 s；多出的 4 条是新增用例。4 条 skipped 是 Windows 上原有的跳过（`quality` 引擎崩溃 ×2、pi 适配器 `/gate mode` ×2），改动前就有 | 2026-12-05 |
| AC-7 | 技能包体检、敏感扫描 | ✅ `node scripts/migrate-skillpack.mjs --check` 退出码 0：`技能目录 32 个（27 full-dev + 5 shipgate）；命令 24；subagent 2`，`✔ 迁移体检通过`。`node scripts/check-sensitive.mjs` 退出码 0：`敏感扫描通过（274 files，0 命中）` | 2026-12-05 |
| AC-8 | quality 闸、安全闸 | ✅ quality 退出码 0：`score 90 ≥ 80，无 error 级发现`。security 退出码 0：`本地静态安全审计通过（secrets + aislop-security，扫描 274 文件，0 error）` | 2026-12-05 |
| AC-9 | 文档与 skill 同步 | ✅ `docs/GATES.md` ship 闸细节第 1 条（内容一致、换行符不计）；`docs/HARNESS.md` skills 分发判据后新增一段（`ignoreEol`）；`skills/shipgate-install/SKILL.md` 矩阵后的说明加 1 条、§五 排障表加 1 行；`skills/agent-fleet-ops/references/failure-casebook.md` 新增 FC-18 | 2026-12-05 |
| AC-10 | 本机部署后 `doctor` / `status --strict` | ✅ `shipgate install --yes --hooks --prune` 退出码 0：14 个有 skill 的 harness 各重装 3 个（`shipgate-install`、`agent-fleet-ops`、`dev-host-init`），其余 29 个摘要一致没动，14 份注入文件 `unchanged`。随后 `shipgate doctor` 退出码 0（`15 个 harness 的产物与 manifest 一致`），`shipgate status --strict` 退出码 0 | 2026-12-05 |
| AC-11 | 推送后 GitHub Actions `ci`（main） | ✅ 修复提交 `88e95a8` 推送后，`ci` 工作流 `completed / success`，四个任务各自 success：`verify (20)`、`verify (22)`、`verify (24)`、`quality`（score 90）——https://github.com/hhx465453939/ShipGate/actions/runs/47520217388 。三个 Node 版本上都是 `tests 182 / pass 181 / fail 0 / skipped 1`（跳过的是只在 Windows 跑的 `.cmd` 垫片用例），4 条新用例全过 | 2026-12-05 |

## 3. 影响面与回归关注

| 面 | 说明 |
|---|---|
| ship 闸 | `ok` 的含义里，「skill 与源一致」从「逐字节相同」变成「内容相同、换行符不计」。内容不同、文件缺失照旧是 error |
| 安装器 | 不变：仍按整棵目录的原始摘要与逐字节比对决定是否重拷 |
| 删除类动作 | `retireLegacyArtifacts` 不变：记录哈希 = 落盘哈希才停用 |
| 取证 | `git archive` 在 `autocrlf=true` 的机器上会把文本转成 CRLF；要提交里的原始字节须加 `-c core.autocrlf=false` |

## 4. 交付记录

| 项 | 值 |
|---|---|
| 改动文件 | `src/lib/fsx.mjs`（新增 `sameText`）· `src/lib/skills.mjs`（`sourceTreeDrift` 加 `ignoreEol` 选项，默认不变）· `src/gates/ship.mjs`（`runShipGate` 传 `{ ignoreEol: true }`）· `test/drift-eol.test.mjs`（新增，4 用例）· `docs/GATES.md` · `docs/HARNESS.md` · `skills/shipgate-install/SKILL.md` · `skills/agent-fleet-ops/references/failure-casebook.md`；升版提交另动 `package.json`（0.5.0 → 0.5.1），并把 FC-18 里的「0.5.0 之后的版本」写成「0.5.1 起」 |
| 新增契约 | `tasks/CHG-20261205-eol-tolerant-check/{PRD,SPEC,TRACEABILITY}.md` |
| 本机部署 | 2026-12-05：`shipgate install --yes --hooks --prune` 重装 3 个 skill（AC-10），`doctor` / `status --strict` 退出码 0；以 LF 字节为源的探针 `errors=0`（AC-4）。升到 0.5.1 后又跑了一次：14 个有 skill 的 harness 各重装 `agent-fleet-ops`，14 份注入文件 `[updated]`（区块里的版本号），`doctor` / `status --strict` 退出码 0；三份有读取上限的规则文件是 23,024 / 41,418 / 40,736 字节，都没超 |
| 发布 | 主人 2026-12-05 确认后以 `v0.5.1` 发布。升版提交 `12e9d13` 的 `ci` 四个任务全过（run 47525203684）；`release` 的 `verify`、`publish` 都 success（run 47525303861）；npm `latest` = 0.5.1，登记的发布时间 2026-12-05T13:32:24Z，shasum `0e0681550a842c97398f078c3258e43299a270f1`。发布包 167 个文件与标签 `v0.5.1` 上的逐个相同（0 个缺、0 个不同），完整性校验通过。用发布出去的这份代码查本机：`doctor` 退出码 0（0 处 skill 与源不一致），`status --strict` 退出码 0——同一台机器拿 0.5.0 的包查是退出码 1、378 处 |
| 交付状态 | 完成：代码、文档、本机验收、CI（AC-1 ~ AC-11）、0.5.1 发布与发布包核对 |
