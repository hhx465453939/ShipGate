---
change_id: CHG-20261205-harness-coverage
version: 1
status: approved
approved_by: maintainer
approved_at: 2026-12-05
---

# TRACEABILITY — 把有程序级证据的 7 个 agent 接进 ShipGate

对应 CHG：`CHG-20261205-harness-coverage` ｜ SPEC v2 ｜ 内置表 9 → 16、agent 表与文档同步、拆分预留值钉住、ship 闸的受管范围不漏只注入规则的 harness

## 1. 需求 → 设计 → 里程碑 → 验收

| # | PRD 目标 | SPEC 落点 | 里程碑 | 验收 |
|---|---|---|---|---|
| G1 | 有 A 级证据的 7 个 agent 接进内置表 | §2.1 | M2 | AC-2、AC-3 |
| G2 | 落点选择有理由（共享根 / 专属根 / 只注入） | §2.1 | M2 | AC-3、AC-9 |
| G3 | 表、卡、档案、文档一起改 | §2.2、§2.4 | M4 | AC-4、AC-11 |
| G4 | 拆分预留不被模板撑破 | §2.3 | M3、M4 | AC-6 |
| — | 契约成立、无回归 | — | M1 | AC-1、AC-5、AC-7、AC-8 |
| — | 本机落地 | §3 M5 | M5 | AC-10 |
| — | 只注入规则的 harness 不漏检（v2） | §2.6 | M2b | AC-12 |

## 2. 验收执行记录（实测填写，不许预先勾选）

实测环境（2026-12-05）：Windows · Node v24.22.1 · aislop 0.23.0。「先红」在隔离的临时目录里取证（`git archive HEAD` 导出基线树，只换入新测试文件）。假主目录演练用 `USERPROFILE` 指向临时目录，真实文件只在 AC-10、AC-12 动一次。

| AC | 命令 / 场景 | 实测结果 | 时间 |
|---|---|---|---|
| AC-1 | `node bin/shipgate.mjs spec check` | 退出码 0；「24 个变更契约成立」，列表含 `CHG-20261205-harness-coverage` | 18:36 |
| AC-2 | 先红：基线树 + `test/harness-coverage.test.mjs`；后绿：工作树 | 先红：6 个用例 0 通过、6 失败（内置表里没有这 7 个 harness）。后绿：工作树上该文件 8 个用例全部通过 | 先红 17:42 · 后绿 18:34 |
| AC-3 | `test/harness-coverage.test.mjs`：7 条逐项、软约束形状、共享根与注入文件、内置表共 16 条 | 4 个用例通过 | 18:34 |
| AC-4 | `checkHarnessSync(table, BUILTIN)` | 返回空数组；用例「agents.json 与内置 harness 表一致」通过（改坏路径、读取上限、harness id 都能报出） | 18:34 |
| AC-5 | 随包 32 个 skill 对照最严格式（Kiro / Roo Code） | 通过：name 等于目录名、小写连字符、name + description ≤ 1,024 字符 | 18:34 |
| AC-6 | `renderBlock({ version: '0.0.0', min: 80 })` 与 `DEFAULT_BLOCK_ROOM` | 区块 6,997 字节 + 256 字节余量 = 7,253 ≤ 默认预留值 7,300；本机落盘的 14 份区块同为 6,997 字节 | 18:34 |
| AC-7 | `node --test test/*.test.mjs`；`migrate-skillpack.mjs --check`；`check-sensitive.mjs` | 178 个用例：174 通过、0 失败、4 跳过，3.3 秒（跳过的 4 个是原有用例里写明「只在非 Windows 上跑」的，Linux CI 上会跑）；技能包体检通过（32 个 skill、24 个 command、2 个 subagent）；敏感扫描通过（273 个文件，0 命中） | 18:34–18:36 |
| AC-8 | `shipgate quality .`；`shipgate security .` | quality：score 90 ≥ 80、无 error 级发现，退出码 0；security：273 个文件 0 error，退出码 0。安全闸日志有一行「依赖漏洞审计未完成」，已核实原因：仓库零依赖、没有 lockfile，`npm audit` 报 `ENOLOCK`，没有可审计的对象 | 18:36 |
| AC-9 | 假主目录（`USERPROFILE` 指向临时目录，建 8 个配置根）依次跑 `install --dry-run`、`install --yes`、`doctor`、`status`、盘点 | 5 条命令退出码都是 0，安装日志无异常行；6 个技能根各 32 个 skill；6 个注入文件各 1 个 v4 区块（`shipgate.mdc` 7,108 字节、带 frontmatter，其余 6,998 字节）；3 个单文件规则由安装器新建；`workbuddy` 目录下只有 `skills`；`status` 列出 8 个受管 harness、全部 0.5.0；真实主目录 manifest 的修改时间与大小不变 | 18:38 |
| AC-10 | 本机 `shipgate install --yes --hooks --prune`，再跑 `doctor` / `status` / `status --strict` / 盘点 | 安装退出码 0（7 秒，无异常行）：每个技能根更新 2 个有改动的 skill、其余 30 个哈希一致，14 个注入文件「无变化」；`status` 15 个受管 harness、全部 0.5.0、区块 v4；`doctor` 退出码 0；`status --strict` 退出码 0；盘点「已装 19 / 表内 20；规则 17/18，skill 18/18」，`SHIPGATE_NOT_VISIBLE` 只剩 roo-code 一条，本机档案「与实测一致」；9 个真实技能根与 2 个链接根里，两个改动文件与仓库逐字节相同 | 18:39–18:42 |
| AC-11 | §2.4 列出的文件；全仓搜旧数量 | `templates/agents-snippet.md`、`README.md`、`README.zh-CN.md`、`docs/HARNESS.md`、`docs/ARCHITECTURE.md`、`skills/shipgate-install/SKILL.md`、`AGENTS.md`（确实不写数量）逐项核对完毕，另同步了 `docs/GATES.md`（受管范围的定义）与 `agents.json` / `agent-cards.md` / `host-profile.md`；「内置 9」「9 Harnesses」「9 个内置」「9 大 Harness」在全仓 0 命中（`tasks/` 里的历史记录除外） | 18:36 |
| AC-12 | 新增 2 个用例；换回旧判据；本机计数 | 2 个用例通过（端到端那条 1.0 秒：假主目录里装 `qwen`、删掉规则文件后 `doctor` 与 `status --strict` 都退出码 1）。能红：判据换回「只看 skills」后 0 通过、2 失败。本机 `doctor` 与 `status --strict` 都报「15 个 harness 的产物与 manifest 一致」；修复前同一命令报 14 个（漏 `qwen`） | 先红 18:03 · 本机 18:19、18:39 |

补一项实测（不在 AC 里，但和「装了等于读到了」直接相关）：本机 14 份带托管区块的规则文件逐份比对，每份都等于当前模板渲染后的结果（模板里的 `{{VERSION}}`、`{{MIN}}` 两个占位符已填），每份都归一个内置 harness 管，没有落在别的文件里的孤儿区块。

推送后（提交 `c1b9d84`，19:40–19:46）：`ci` 运行 47515635294 四个作业全部成功（`verify` Node 20 / 22 / 24 + `quality` 90 分）。AC-7 里「Linux CI 上会跑」的那 4 条在 CI 上全部真跑并通过：Linux 上 178 个用例 177 通过、0 失败、1 跳过（跳过的是只在 Windows 上跑的 `.cmd` 垫片用例）。标签 `v0.5.0` 触发 `release` 运行 47515834158（`verify` → `publish`）成功，npm `latest` = 0.5.0；已发布的包内 167 个文件与提交逐字节相同。

## 3. 影响面与回归关注

| 面 | 说明 |
|---|---|
| 共享技能根 | `~/.agents/skills` 现在由 pi、dsh、qoder、cline 四个 harness 引用；本机它是指向 `~/.claude/skills` 的链接，安装器跟随链接、只留一份 |
| 用户自己的规则文件 | Trae、Qoder、Qwen 的规则文件是单文件；安装器只追加托管区块，首次修改前留 `.shipgate-bak.<日期>` |
| 读取上限未核实 | Trae（服务端下发）与 CodeBuddy IDE 没有可写的 `ruleLimitBytes`，ship 闸查不了它们；装完要做哨兵验证 |
| 用户侧确认 | 这 7 个 agent 新会话里是否真读到了 skill 与规则，只有各 agent 自己能确认，记「待用户确认」 |

## 4. 交付记录

| 项 | 值 |
|---|---|
| 改动文件 | 代码：`src/harness/index.mjs`、`src/lib/state.mjs`、`src/commands/deploy.mjs`。测试：`test/harness-coverage.test.mjs`（新增）、`test/fleet-ops-fit.test.mjs`（新增，预留值那条）。分发面：`templates/agents-snippet.md`、`README.md`、`README.zh-CN.md`、`docs/HARNESS.md`、`docs/ARCHITECTURE.md`、`docs/GATES.md`、`skills/shipgate-install/SKILL.md`、`skills/agent-fleet-ops/scripts/agents.json`、`skills/agent-fleet-ops/references/agent-cards.md`、`skills/agent-fleet-ops/references/host-profile.md` |
| 新增契约 | `tasks/CHG-20261205-harness-coverage/{PRD,SPEC,TRACEABILITY}.md` |
| 本机部署 | 已执行（2026-12-05 18:39，`shipgate install --yes --hooks --prune`）：15 个 harness 受管、全部 0.5.0，`doctor` 退出码 0 |
| 发布 | 已随 0.5.0 发布（标签 `v0.5.0`，`release` 运行 47515834158 成功，npm `latest` = 0.5.0） |
| 交付状态 | 已实现、已验收（AC-1 ～ AC-12 全部实测通过）、已部署到本机、已提交并推送（`c1b9d84`）、已随 0.5.0 发布。待用户确认：7 个 agent 在新会话里是否真读到了 skill 与规则（Trae、CodeBuddy 的读取上限没有程序级证据，只能靠哨兵验证） |
| 另行记录、不在本 CHG 范围 | ① `shipgate doctor --json` 在 JSON 提前返回处恒为退出码 0，ship 闸没跑到；② 安装器只把 aislop 钩子扩展拷到 `~/.dsh/extensions/`，`cordis.patch.yml` 的挂载要手工做（本机已手工挂上并留了备份）；③ `shipgate install --hooks` 之后仍打印「钩子需显式启用 → shipgate install --hooks」的提示（提示在装钩子之前打印、没看 `--hooks` 开关）；④ Roo Code 的规则文件一项没有 A 级证据，未接入；⑤ 发布后核对时发现：把 npm 包里的代码解出来对本机跑 `doctor`，会报「skill 与源不一致」而退出码 1——已部署的 65 个 skill 源文件里 50 个只差换行符、0 个内容不同。原因是本机的分发物复制自 `autocrlf=true` 检出的工作区（CRLF），npm 包里是 LF，而体检（`runShipGate`）拿「正在运行的那份代码的 `skills/`」逐字节比对。同一份源自己装、自己查不受影响（本机的 `shipgate doctor` 仍退出码 0），只有「用一份源装、拿另一份源查」才出现，重跑一次 `shipgate install` 即消失；根治要让比对忽略换行符（安装器 `installSkills` 与体检是同一判据，两处一起改），需另立契约 |
