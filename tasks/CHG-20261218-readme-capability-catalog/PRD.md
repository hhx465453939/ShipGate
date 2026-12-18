# PRD — README 能力总览补齐与开发管理约定沉淀

- **变更编号**：`CHG-20261218-readme-capability-catalog`
- **版本**：`v1`
- **日期**：`2026-12-18`
- **参考文档**：`README.md`、`README.zh-CN.md`、`AGENTS.md`、`skills/github-org-security-ops/SKILL.md`、`tasks/CHG-20261217-github-org-security-ops/`

---

## 一、背景与问题

1. **最新能力只出现在名单里**：0.7.1 把 `github-org-security-ops` 作为第 35 个随包技能发布，但中英文 README 只在标题与技能清单中出现其名字，没有说明它能做什么（只读组织审计、套餐感知的 P0/P1/P2 评估、外部合作方隔离决策矩阵、默认 dry-run 的加固脚本、Python 脚本入口），新用户无法据此判断是否适用、如何调用。
2. **缺少一眼可见的能力总览**：README 的四道闸、双模式安全、Midscene、前端参考库、Harness 矩阵与 Loop 分散在不同章节；外部项目（aislop、Midscene、Claude-BugHunter、前端参考库）与随包能力「能做什么、怎么调用」没有集中呈现。
3. **项目约定未固化**：当前开发管理规范没有写明「每次合入或链接新的开发相关能力/外部项目后，需在 README 列出能力与用法」，导致新能力容易只进清单、不进能力说明。
4. **AGENTS.md 有陈旧数字**：目录地图仍写「随包分发的 33 个 skill」，与当前 35 个不一致。

---

## 二、目标（Goals）与非目标（Non-Goals）

### Goals

- **G1 · 能力总览**：在 `README.md` 与 `README.zh-CN.md` 的 Why ShipGate 之后增加简洁的「Capability Map / 能力总览」表，覆盖契约闸、质量闸、日常安全审计、授权外打、Midscene 视觉 E2E、前端参考库、GitHub 组织安全治理、多 Harness 部署与 Loop 引擎，每行写清「能做什么 + 入口命令/路径」。
- **G2 · 0.7.1 新能力说明**：在中英文 README 增加 `GitHub Organization Security Governance — Bundled Skill github-org-security-ops`（中文对应标题）小节，说明随包分发、只读审计脚本与参数、套餐感知检查、默认 dry-run 的加固脚本、外部合作方决策矩阵与红线。
- **G3 · 开发管理约定**：更新 `AGENTS.md`：目录地图技能数 33 → 35；新增「文档同步约定」小节，明确合入/链接新开发相关能力（引擎、外部项目、随包 skill、参考库）时必须同步更新双语 README 的能力总览与对应说明（能做什么、怎么调用、上游或托管链接），只加进技能清单不算完成。
- **G4 · 校验与留痕**：新增本 CHG 契约三件套；中英文 README 保持能力描述一致；通过仓库既有校验（单测、技能包体检、发布一致性、敏感扫描、contract gate），并在 TRACEABILITY 中回填实测结果。

### Non-Goals

- 不修改四道闸、引擎、安装器、技能与命令的行为或计数（技能仍为 35）。
- 不新增技能、命令、依赖，不升版本号，不改发布工作流与 `PACK_REQUIRED`。
- 不改动 `templates/agents-snippet.md` 托管区块（仍为 v8）与 `docs/` 既有结构。
- 不写入真实组织名、私有仓库名、本机用户名、绝对路径或任何凭据。

---

## 三、用户故事（User Stories）

- **US-1（快速判断价值）**：作为首次访问仓库的用户，我能在 README 顶部附近看到 ShipGate 各项能力「能做什么 + 怎么调用」的总览，而不是在长文中自行拼接。
- **US-2（理解 0.7.1 新增能力）**：作为 GitHub 组织管理员，我能从 README 知道 `github-org-security-ops` 提供只读审计、套餐感知 P0/P1/P2 检查、外部合作方隔离决策矩阵与默认 dry-run 的加固脚本，并知道脚本入口。
- **US-3（维护者约定可执行）**：作为维护者/编码 agent，我能从 `AGENTS.md` 明确知道下次合入或链接新能力时，必须同步更新双语 README 的能力列表与说明。
- **US-4（公开仓库洁净）**：所有修改保持公开仓库脱敏要求，校验全部通过且无测试产物残留。

---

## 四、DoR & DoD

- **DoR**：本目录 `PRD.md`、`SPEC.md`、`TRACEABILITY.md` 三件齐全，`SPEC.md` 的 `status` 非 `draft`，`node bin/shipgate.mjs spec check` 退出码 0；已读取 `AGENTS.md`、中英文 README 与 `github-org-security-ops/SKILL.md`。
- **DoD**：G1–G4 全部落地；中英文 README 能力总览与新增小节内容一致；`AGENTS.md` 数字与约定同步；`node --test test/*.test.mjs`、`node scripts/migrate-skillpack.mjs --check`、`node scripts/check-release-consistency.mjs`、`node scripts/check-sensitive.mjs`、`node bin/shipgate.mjs spec check` 全绿；TRACEABILITY 按实测回填；工作区仅保留本轮明确修改的文件（不改动既有未追踪目录）。
