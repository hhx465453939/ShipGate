# PRD — 将 github-org-security-ops 纳入 ShipGate 随包技能库（v0.7.1）

- **变更编号**：`CHG-20261217-github-org-security-ops`
- **版本**：`v1`（APPROVED：用户指令批准合入、发布 0.7.1 并完成本机升级验收）
- **日期**：`2026-12-17`
- **参考文档**：`skills/github-org-security-ops/`（GitHub 组织管理员安全治理技能源文件）、`tasks/CHG-20261217-frontend-kit/`（上一版随包技能合入契约结构）

---

## 一、背景与问题

ShipGate 0.7.0 随包分发 34 个开发 skill，但 GitHub 组织管理员（Owner/Admin）安全治理能力仍只存在于本机 Claude skills 目录中：

1. **未随包分发**：`github-org-security-ops` 拥有完整的组织安全基线、外部合作方隔离决策矩阵、只读审计脚本与默认 dry-run 的加固脚本，但没有进入公开仓库 `skills/`，其他 harness 与用户无法获得。
2. **写死单一 harness 路径**：技能文档与加固脚本末尾复检提示写死了某个 harness 的技能根路径，换到 pi / dsh / antigravity / qoder 等 16 个 harness 时会指向不存在的目录，属于「装了但跑不起来」的静默失败。
3. **Python 脚本存在 lint/slop 隐患**：审计脚本有未使用的 `Optional` 导入、只写未读的死变量与未使用的函数参数，并在 CI 的 aislop 质量闸与 Python 代码卫生要求下存在扣分/报错风险；审计脚本与加固脚本缺少离线单测与套餐感知回归。
4. **一致性锚点会失配**：新增技能后，技能计数、托管区块版本、发布一致性校验清单、npm 打包白名单、CI 离线隔离回归和 README/架构文档必须同步，否则 `check-release-consistency` 或 `ci` 会失败。
5. **需要一次小版本发布闭环**：发布 `shipgate-cli@0.7.1`（npm + GitHub Release），并完成本机全局 CLI 升级、`install --yes` 全局同步与多 agent 验收。

---

## 二、目标（Goals）与非目标（Non-Goals）

### Goals

- **G1 · 随包技能入库**：把 `github-org-security-ops` 的 `SKILL.md`、`references/baseline-checklist.md`、`scripts/audit_github_orgs.py`、`scripts/harden_github_org.py` 纳入 `skills/github-org-security-ops/`，随包技能总数由 34 → 35。
- **G2 · 跨 16 harness 路径泛化**：技能文档与脚本中不再写死单一 harness 的技能根路径；统一改为「在当前 skill 目录执行，或替换为你所用 harness 的技能根路径」的相对形式 `scripts/audit_github_orgs.py` / `scripts/harden_github_org.py`。
- **G3 · Python 质量清理与离线测试**：清理 `audit_github_orgs.py` 的未使用导入、死变量、未使用参数，必要时拆分过长函数；两个脚本保持纯标准库、零第三方依赖、`subprocess.run` 不使用 `shell=True`；新增离线单测验证语法、`--help` 退出码 0、套餐感知（Free 不误报 P1、Enterprise `business_plus` 正确报 P1）与 `default_repository_permission != "none"` 必报 P0。
- **G4 · 一致性锚点与文档同步**：同步 `scripts/migrate-skillpack.mjs`、`scripts/check-release-consistency.mjs`、`templates/agents-snippet.md`（v7 → v8、34 → 35、精炼新增 1 行）、`test/inject.test.mjs`、`package.json`、`README.md`、`README.zh-CN.md`、`docs/ARCHITECTURE.md` 与 `.github/workflows/ci.yml` 离线隔离回归；托管区块 LF 渲染字节 ≤ 7544B。
- **G5 · 0.7.1 发布与本机升级验收**：全量本地门禁（敏感扫描、单测、技能包体检、发布一致性、契约闸、quality、security、`npm pack --dry-run`）全绿；升版 `0.7.1`、提交并推送 `main` 与 tag `v0.7.1`；GitHub Actions `ci` 与 `release` 全绿；npm `shipgate-cli@0.7.1` 可查；创建 GitHub Release；本机升级 `0.7.1`、清理手工临时联接、`shipgate install --yes` 将 35 个技能 + v8 区块同步到全部受管 harness；`shipgate doctor`、`fleet-inventory.mjs` 与只读冒烟审计退出码 0；`TRACEABILITY.md` 按实测回填并推送终提交，最终 `ci` 全绿。

### Non-Goals

- 不修改四道闸（`spec` / `quality` / `security` / `ship`）的判定逻辑与 `assets/gates/` 硬门控引擎。
- 不修改 `shipgate install --yes` 的默认引擎链（Midscene 必选引擎、可选 cbh / frontend kit 行为不变）。
- 不新增 slash command 或 subagent，不改变既有 24 个 command / 2 个 subagent 的 frontmatter 约定。
- 不引入任何 Node/Python 第三方运行时依赖，不安装或执行外部脚本。
- 不把真实组织名、成员姓名、私有仓库名、Token、本机用户名或本机绝对路径写入公开仓库。
- 不调整质量/安全阈值，不删除或弱化既有测试断言，不改动未追踪目录 `.aislop/`、`cache/`。

---

## 三、用户故事（User Stories）

- **US-1（随包可用）**：作为 ShipGate 用户，我希望升级或安装 ShipGate 后，所有受管 harness 的技能目录里都出现 `github-org-security-ops`，无需手工拷贝技能文件。
- **US-2（跨 harness 可运行）**：作为在任意受管 harness 中工作的 agent，我希望按技能文档在当前 skill 目录执行 `python scripts/audit_github_orgs.py --org <ORG> --deep` 即可审计，不会被写死的目录路径误导。
- **US-3（先干跑后写入）**：作为组织管理员，我希望加固脚本默认 dry-run，只展示将要修改的字段与需网页手工确认项，必须显式 `--apply` 才写入。
- **US-4（套餐感知不误报）**：作为 GitHub Free 套餐管理员，我希望审计脚本不会把仅 Enterprise 可关闭的 `members_can_invite_outside_collaborators` 误报为 P1，而是归入 `plan_notes` 提示等效防线；在 Enterprise 套餐下则正确报 P1。
- **US-5（公开仓库洁净）**：作为开源维护者，我希望新增文件、文档与测试不含任何私密信息，敏感扫描 0 命中，npm 包不含 `tasks/`、`.aislop/`、`cache/`。
- **US-6（0.7.1 可追溯）**：作为维护者，我希望本次发布有完整契约、实测门禁记录、CI/release 运行 ID、npm 版本与 Release 链接留痕。

---

## 四、DoR & DoD

- **DoR**：`tasks/CHG-20261217-github-org-security-ops/{PRD.md,SPEC.md,TRACEABILITY.md}` 三件齐全；`SPEC.md` frontmatter 为 `status: approved`、`approved_by: user`、`approved_at: 2026-12-17`；`node bin/shipgate.mjs spec check` 退出码 0；已读取既有仓库约定与基线文件。
- **DoD**：G1–G5 全部落地；新增与既有单测、CI 离线隔离回归、敏感扫描（工作区与历史）、技能包体检（35 个，frontmatter 合法）、发布一致性检查、`spec check`、`quality .`、`security .`、`npm pack --dry-run` 全绿；托管区块 v8 且 LF 渲染 ≤ 7544B；`templates/agents-snippet.md` 仅新增 1 行；CI `ci` 与 `release`（tag `v0.7.1`）全部 `completed / success`；npm `shipgate-cli@0.7.1` 可查；GitHub Release `v0.7.1` 创建成功；本机 `shipgate --version` = `0.7.1`、`shipgate doctor` 退出码 0 且无产物不一致、`~/.gemini/GEMINI.md` < 24,000B、`fleet-inventory.mjs` 显示 35 个 skill 与 v8 区块、只读审计冒烟退出码 0 且 PASS；`TRACEABILITY.md` 按实测回填并显式提交推送，最终 `ci` 绿灯；无测试产物/临时残留。

---

## 五、验收摘要（明细见 SPEC §9 与 TRACEABILITY）

- **AC-1**：契约三件套齐全、frontmatter 合规，`node bin/shipgate.mjs spec check` 退出码 0。
- **AC-2**：`skills/github-org-security-ops/` 4 个文件齐全，`SKILL.md` frontmatter 合法，跨端路径已泛化且无写死的单一 harness 路径，`migrate-skillpack --check` 通过且技能目录 35 个。
- **AC-3**：Python 质量清理完成、纯标准库零新依赖，`py_compile` 通过、`--help` 退出码 0，套餐感知与 P0 判据单测通过（含 Free 不误报 P1、Enterprise `business_plus` 报 P1、默认权限非 `none` 报 P0）。
- **AC-4**：一致性锚点全部同步（`SKIP_SKILLS`、`PACK_REQUIRED`、`agents-snippet` v8/35/1 行、`inject.test`、`package.json`、双语 README、`docs/ARCHITECTURE.md`、`ci.yml` 隔离回归清单），托管区块 ≤ 7544B。
- **AC-5**：新增离线单测 `test/github-org-security-ops.test.mjs` 通过；全量 `node --test test/*.test.mjs` 通过；`check-release-consistency` 通过；敏感扫描工作区与历史 0 命中。
- **AC-6**：仓库全量门禁（`quality .`、`security .`、`npm pack --dry-run`）全绿；npm 包清单含 4 个技能文件，且不含 `tasks/`、`.aislop/`、`cache/`。
- **AC-7**：提交升版 `0.7.1`、推送 `main` 与 tag `v0.7.1`；Actions `ci`（Node 20/22/24 + quality）与 `release` 全绿；`npm view shipgate-cli@0.7.1 version` 返回 `0.7.1`；GitHub Release `v0.7.1` 创建成功。
- **AC-8**：本机完成 `0.7.1` 升级与全局同步，清理手工临时联接；`shipgate doctor`、`fleet-inventory.mjs`、只读审计冒烟均实测通过；`TRACEABILITY.md` 回填并推送，最终 `ci` 全绿。
