# TRACEABILITY — README 能力总览补齐与开发管理约定沉淀

对应 CHG：`CHG-20261218-readme-capability-catalog` ｜ SPEC v1（approved，`approved_by: user`，`approved_at: 2026-12-18`）

---

## 一、需求 → 里程碑 → 验收映射

| Goal | 里程碑 | 对应 AC |
|---|---|---|
| G1 能力总览 | M2 | AC-1 |
| G2 0.7.1 新能力说明 | M2 | AC-2 |
| G3 开发管理约定与陈旧数字修正 | M2 | AC-3 |
| G4 契约与校验留痕 | M1, M3 | AC-4, AC-5 |

---

## 二、里程碑台账（实测回填）

| M | 主题 | 状态 |
|---|---|---|
| M1 | 立 CHG 三件套并通过 `spec check` | done |
| M2 | 双语 README 能力总览与 `github-org-security-ops` 小节；AGENTS.md 数字与文档同步约定 | done |
| M3 | 全量校验与 TRACEABILITY 实测回填 | done |

---

## 三、验收执行记录（实测回填）

| AC | 验证命令 / 场景 | 实测结果（严格脱敏） | 时间 |
|---|---|---|---|
| AC-1 | 脚本读取双语 README，统计能力总览表行数并核对 8 项入口关键词 | `enCapRows=9`、`zhCapRows=9`（含契约闸、质量闸、日常安全审计、授权外打、视觉 E2E、前端参考库、GitHub 组织安全治理、多 Harness 部署、彻夜续航共 9 行）；`enMissing=[]`、`zhMissing=[]`（`shipgate spec check` / `quality` / `security` / `midscene` / `kits install frontend` / `github-org-security-ops` / `install --yes --hooks` / `loop` 全部命中） | 2026-12-18 |
| AC-2 | 核对双语 README 的 `github-org-security-ops` 小节标题、命令参数与能力关键词 | `enOrgSection=true`、`zhOrgSection=true`；关键项缺失列表 `enOrgKeys=[]`、`zhOrgKeys=[]`（含 `audit_github_orgs.py`、`--deep`、`--json`、`--strict`、`harden_github_org.py`、`--apply`、套餐感知/package-aware、Outside Collaborator、secret Team、红线/redlines）；小节说明随包第 35 个 skill、无需额外引擎、只读审计、默认 dry-run 与决策矩阵 | 2026-12-18 |
| AC-3 | 检查 `AGENTS.md` 技能数声明与文档同步小节 | `agents33=false`、`agents35=true`、`agentsDocRule=true`；目录地图改为「35 个 skill」，新增「文档同步约定」小节，要求合入/链接新开发相关能力时同步双语 README 的能力总览与说明（能做什么、怎么调用、上游或托管链接），仅加进技能清单不算完成 | 2026-12-18 |
| AC-4 | `node bin/shipgate.mjs spec check` | `SPEC_EXIT=0`：`[spec] 31 个变更契约成立`（包含 `CHG-20261218-readme-capability-catalog`）；SPEC frontmatter 为 `change_id: CHG-20261218-readme-capability-catalog`、`version: 1`、`status: approved`、`prd_ref: PRD.md`、`supersedes: null`、`approved_by: user`、`approved_at: 2026-12-18` | 2026-12-18 |
| AC-5 | `node --test test/*.test.mjs`、`node scripts/migrate-skillpack.mjs --check`、`node scripts/check-release-consistency.mjs`、`node scripts/check-sensitive.mjs`、`git status --porcelain` | 全量单测 `TEST_EXIT=0`（tests 258 / pass 254 / fail 0 / skipped 4，Windows 平台既有跳过项）；技能包体检 `MIGRATE_EXIT=0`（技能目录 35 个（27 full-dev + 8 shipgate）；命令 24；subagent 2）；发布一致性 `RELEASE_EXIT=0`（技能目录 35 个）；敏感扫描 `SENSITIVE_EXIT=0`（348 files，0 命中）；`git status` 仅显示 `M AGENTS.md`、`M README.md`、`M README.zh-CN.md` 与新增 `tasks/CHG-20261218-readme-capability-catalog/`，既有未追踪目录 `.aislop/`、`cache/` 未触碰 | 2026-12-18 |
