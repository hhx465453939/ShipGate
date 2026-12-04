---
change_id: CHG-20261204-antigravity-config-paths
version: 1
status: approved
approved_by: maintainer
approved_at: 2026-12-04
---

# TRACEABILITY — Antigravity 全局落点改到 `~/.gemini/config/`

对应 CHG：`CHG-20261204-antigravity-config-paths` ｜ SPEC v1 ｜ 更正 `CHG-20261204-engine-harness-security-overhaul` 的 antigravity 路径

## 1. 需求 → 设计 → 里程碑 → 验收

| # | PRD 目标 | SPEC 落点 | 里程碑 | 验收 |
|---|---|---|---|---|
| G1 | skills / commands 落到 `~/.gemini/config/` | §2.1 | M2、M6 | AC-2、AC-3、AC-4、AC-9 |
| G2 | 回归测试锁住路径，禁写 `antigravity/global_*` | §2.2 | M3 | AC-2 |
| G3 | 六个文档同步 | §2.3 | M4 | AC-10 |
| G4 | 补丁版本 0.4.2 | §2.4 | M5、M7 | AC-9、AC-11 |
| — | 契约成立、无回归 | — | M1 | AC-1、AC-5、AC-6、AC-7、AC-8 |

## 2. 验收执行记录（实测填写，不许预先勾选）

实测环境（2026-12-04）：Windows · Node v24.22.1 · aislop 0.22.3（CI 固定 0.23.0）· Antigravity 44.9.1。「先红」在隔离的临时目录里取证：`git archive 3b3f006` 导出基线树，只换入本 CHG 改动的 `test/topology.test.mjs`，不回滚工作树。隔离演练用 `USERPROFILE=<假主目录>` 加 `SHIPGATE_STATE_DIR=<一次性 state>`，不触碰本机的真实配置。

| AC | 命令 / 场景 | 实测结果 | 时间 |
|---|---|---|---|
| AC-1 | `node bin/shipgate.mjs spec check` | ✅ 退出码 0：`✔ [spec] 20 个变更契约成立（…）`，列表含 `CHG-20261204-antigravity-config-paths` | 2026-12-04 |
| AC-2 | 先红：基线树 + 新用例；后绿：修复后的工作树 | ✅ 红：`node --test test/topology.test.mjs` 退出码 1，两条用例失败——antigravity 用例 `AssertionError: actual: '~/.gemini/antigravity/global_skills', expected: '~/.gemini/config/skills'`；守卫用例 `antigravity.skills 不得指向 antigravity/global_*`。绿：`node --test test/*.test.mjs` → `tests 138 / pass 134 / fail 0 / skipped 4`。本机基线（0.4.1，提交 3b3f006）是 `tests 137 / pass 133 / fail 0 / skipped 4`：多出的 1 条正是新增的守卫用例；4 条 skipped 前后相同，是 Windows 上既有的平台相关跳过（两条 `quality：…`、两条 `pi 适配器 /gate mode…`） | 2026-12-04 |
| AC-3 | `node bin/shipgate.mjs install --dry-run --harness antigravity` | ✅ `skills → <home>/.gemini/config/skills`、`commands → <home>/.gemini/config/global_workflows`、`注入 → <home>/.gemini/GEMINI.md` | 2026-12-04 |
| AC-4 | 隔离演练（修复后的工作树） | ✅ 安装退出码 0（`skills 31 个`、`commands 24 个`、`注入 [created]`）；`<假主目录>/.gemini/config/skills/` 31 个目录、`.gemini/config/global_workflows/` 24 个文件；`.gemini/antigravity/global_skills` 与 `global_workflows` 均不存在；`GEMINI.md` 为 `shipgate:begin v4`、内容版本 `ShipGate 0.4.2`；`status` 记 `antigravity managed 31 / 24 / v4 / 0.4.2`，`doctor` 退出码 0。同一演练在基线树上的结果见 SPEC §1.1（落在 `antigravity/global_*`，`doctor` 同样退出码 0） | 2026-12-04 |
| AC-5 | `node scripts/migrate-skillpack.mjs --check` | ✅ 退出码 0：`技能目录 31 个（26 full-dev + 5 shipgate）；命令 24；subagent 2`，`✔ 迁移体检通过` | 2026-12-04 |
| AC-6 | `node scripts/check-sensitive.mjs` | ✅ 退出码 0：`敏感扫描通过（237 files，0 命中）` | 2026-12-04 |
| AC-7 | `node bin/shipgate.mjs quality .` | ✅ 退出码 0：`score 90 ≥ 80，无 error 级发现`（本机 aislop 0.22.3） | 2026-12-04 |
| AC-8 | `node bin/shipgate.mjs security .` | ✅ 退出码 0：`本地静态安全审计通过（secrets + aislop-security，扫描 237 文件，0 error）`。输出另有一行 `package.json Dependency audit did not complete (npm audit)`：仓库运行时零依赖、没有 lockfile，`npm audit` 报 `ENOLOCK`，这一步没有内容可查，闸的判定不依赖它 | 2026-12-04 |
| AC-9 | 本机部署后核对落点、`shipgate doctor`、`shipgate status --strict` | ✅ 部署顺序：`shipgate revoke gemini`（撤掉本机 0.3.0 的遗留清单记录，Gemini CLI 本机未装；输出 `gemini 没有可用备份，未改动注入文件`，规则文件修改时间未变）→ `shipgate install --yes`（9 个 harness，退出码 0）。落点：`~/.gemini/config/skills/` 下 31 个 ShipGate skill 齐全，目录共 32 个，另 1 个是用户原有的 `drawio-xml-roadmap`，未被动；`~/.gemini/config/global_workflows/` 24 个文件；`~/.gemini/antigravity/global_skills` 与 `global_workflows` 不存在；`~/.gemini/GEMINI.md` 为 `shipgate:begin v4` / `ShipGate 0.4.2`，区块之外的内容与部署前快照逐字节一致；Antigravity 自身的 `config.json`、`hooks.json`、`mcp_config.json`、`skills.json` 修改时间均未变。状态：`shipgate status` 9 个 harness 均为 0.4.2（gemini 记录已无）；`shipgate doctor` 退出码 0（`✔ 9 个 harness 的产物与 manifest 一致`，部署前为 99 处不一致）；`shipgate status --strict` 退出码 0 | 2026-12-04 |
| AC-10 | 六个文档里 antigravity 的落点 | ✅ 旧落点只剩 `docs/HARNESS.md` 中「所以**不要**写到 `~/.gemini/antigravity/global_skills` 或 `global_workflows`」一句；四个矩阵的 antigravity 行同时含 `~/.gemini/config/skills` 与 `~/.gemini/config/global_workflows`（`docs/HARNESS.md`、`README.md`、`README.zh-CN.md`、`skills/shipgate-install/SKILL.md`）；`docs/ARCHITECTURE.md` 为 `~/.gemini/config/skills`；`templates/agents-snippet.md` 为 `~/.gemini/config/` | 2026-12-04 |
| AC-11 | 推送后 GitHub Actions `ci`（main） | ✅ 提交 `98bd9af` 推送后，`ci` 工作流 `completed / success`（verify：Node 20 / 22 / 24 上的敏感扫描、单测、技能包体检、契约闸；quality：aislop 0.23.0）——https://github.com/hhx465453939/ShipGate/actions/runs/47322550033 。CI 固定的 aislop 0.23.0 也通过，补上了本机 0.22.3 验证不到的那一环 | 2026-12-04 |

## 3. 影响面与回归关注

| 面 | 说明 |
|---|---|
| 分发内容 | `skills/`、`commands/`、`agents/` 的内容不变。`skills/shipgate-install/SKILL.md` 与 `templates/agents-snippet.md` 改了文字，已装机器上这两处的 hash 会变，下次 `shipgate install` 重拷 / 重渲染 |
| 生效时机 | Antigravity 新会话才读得到新落点下的 skill 与 workflow |
| 旧落点残留 | 已用 0.4.0 / 0.4.1 装过 antigravity 的机器，`~/.gemini/antigravity/global_*` 不会被自动清理；无害，可手工删除 |
| 用户已有目录 | `~/.gemini/config/skills/` 是用户可能已有内容的目录：安装只写 ShipGate 自己的 31 个 `<name>/`，不碰其余 |
| `gemini` 与 `antigravity` 共用注入文件 | 两者都写 `~/.gemini/GEMINI.md` 的同一个托管区块。`shipgate revoke <其一>` 会把该文件恢复成最早备份，等于撤掉另一个的区块——回滚时不要对二者之一单独 `revoke`。本机撤 gemini 遗留记录时刻意选在该文件旁还没有备份的时候执行 |
| 本机清单 | 部署前撤掉了 gemini 的 0.3.0 遗留记录（`~/.config/shipgate/manifest.json`，撤前副本在 `<home>/.config/shipgate/backups/` 下）。以后装了 Gemini CLI 再 `shipgate install --harness gemini` 即可重建 |
| 不动 | `gemini` harness 的路径与探测逻辑、安装器 `src/lib/skills.mjs`、`commands/`、`skills/` 其余内容、历史 CHG 文档 |
| 范围外、未处理 | Antigravity 已把 workflows 标为过时；若上游停止读取 `global_workflows/`，commands 需改为按 skills 分发（另立 CHG）。用户自建的 Claude → Antigravity 同步桥与本分发之间的 skill 重复，属于机器本地配置。安全闸的依赖审计步骤在零依赖、无 lockfile 的仓库里始终无法执行（见 AC-8），是否改成显式跳过提示不属于本 CHG |

## 4. 交付记录

| 项 | 值 |
|---|---|
| 改动文件 | `src/harness/index.mjs`（antigravity 的 `skills` / `commands` 两行 + 依据注释）· `test/topology.test.mjs`（antigravity 用例改为对声明路径的精确断言；新增 1 条「无内置 harness 写进 `antigravity/global_*`」用例）· `docs/HARNESS.md`（内置矩阵 + 落点说明重写，含依据与项目级路径更正）· `docs/ARCHITECTURE.md`、`README.md`、`README.zh-CN.md`、`skills/shipgate-install/SKILL.md`、`templates/agents-snippet.md`（文档同步）· `package.json`（`0.4.2`） |
| 新增契约 | `tasks/CHG-20261204-antigravity-config-paths/{PRD,SPEC,TRACEABILITY}.md` |
| 本机部署 | `shipgate revoke gemini` → `shipgate install --yes`：9 个 harness 全部 0.4.2。antigravity 首次落到 `~/.gemini/config/`；其余 harness 各重拷 1 个 skill（`shipgate-install`），claude 另更新 2 个 agent（0.4.1 的 frontmatter 修复在本机首次落地）；全部注入区块更新为 0.4.2 |
| 发布 | 不在本 CHG 授权内（维护者另行打 `v0.4.2` 标签） |
| 交付状态 | 代码、文档、本机部署、本机验收（AC-1 ~ AC-10）与 CI（AC-11）均已完成；发布不在本 CHG 授权内 |
