---
change_id: CHG-20261218-readme-capability-catalog
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
approved_by: user
approved_at: 2026-12-18
---

# SPEC — README 能力总览补齐与开发管理约定沉淀

## §0 · 执行纪律与红线

1. **公开仓库脱敏**：不写入真实组织名、成员名、私有仓库名、本机用户名、本机绝对路径或任何 Token；示例统一用 `<ORG>`、`<slug>`、`<scope.md>` 等占位符。
2. **显式文件修改**：只修改计划内的 README / AGENTS / CHG 文件；不触碰既有未追踪目录 `.aislop/`、`cache/` 与并行 agent 的在途改动。
3. **不改行为与计数**：不改动技能数（35）、托管区块版本（v8）、命令数（24）、subagent 数（2）、版本号（0.7.1）及任何脚本逻辑。
4. **双语一致**：`README.md` 与 `README.zh-CN.md` 新增的能力总览、github-org-security-ops 小节含义一致；既有计数声明保持满足 `check-release-consistency` 的匹配模式。
5. **不夸大能力**：只描述 `skills/github-org-security-ops/SKILL.md` 与脚本中已实现的能力；不承诺 README 未验证的行为。

---

## §1 · 需求与目标

见 PRD G1–G4。验收判据如下：

- **AC-1**：`README.md` 与 `README.zh-CN.md` 在 Why ShipGate 之后各新增一个能力总览表，至少覆盖：契约闸、质量闸、日常安全审计、授权外打、Midscene 视觉 E2E、前端参考库、GitHub 组织安全治理、多 Harness 部署与 Loop 引擎；每行包含「做什么 + 入口命令/路径」。
- **AC-2**：双语 README 均新增 `github-org-security-ops` 能力小节，包含随包分发、`audit_github_orgs.py` 只读审计与 `--org/--deep/--json/--strict`、套餐感知（Free/Team 不误报 Enterprise 专属开关）、`harden_github_org.py` 默认 dry-run 且 `--apply` 才写入、外部合作方决策矩阵与红线约束。
- **AC-3**：`AGENTS.md` 目录地图技能数由 33 更新为 35，并新增「文档同步约定」小节，规定合入/链接新开发相关能力时同步更新双语 README 的能力总览与说明（能做什么、怎么调用、上游或托管链接），仅加进技能清单不算完成。
- **AC-4**：CHG 三件套齐全且 `node bin/shipgate.mjs spec check` 退出码 0。
- **AC-5**：仓库校验全绿：`node --test test/*.test.mjs`、`node scripts/migrate-skillpack.mjs --check`、`node scripts/check-release-consistency.mjs`、`node scripts/check-sensitive.mjs`；`git status` 改动范围仅限本轮文件。

---

## §2 · 变更文件清单

| 文件 | 变更内容 |
|---|---|
| `README.md` | 新增 `## Capability Map` 总览表；在 Frontend Reference Kit 之后新增 `### GitHub Organization Security Governance — Bundled Skill github-org-security-ops` 小节；顶部导航补能力总览链接 |
| `README.zh-CN.md` | 对称新增 `## 能力总览` 与 `### GitHub 组织安全治理 — 随包技能 github-org-security-ops` 小节；顶部导航补链接 |
| `AGENTS.md` | 目录地图 33 → 35；新增「文档同步约定」小节 |
| `tasks/CHG-20261218-readme-capability-catalog/` | PRD.md / SPEC.md / TRACEABILITY.md（本契约） |

---

## §3 · 里程碑

- **M1**：建立本 CHG 契约并通过 `spec check`。
- **M2**：更新双语 README 的能力总览与 github-org-security-ops 小节；更新 AGENTS.md 数字与文档同步约定。
- **M3**：运行全量校验并把实测结果回填到 TRACEABILITY。
