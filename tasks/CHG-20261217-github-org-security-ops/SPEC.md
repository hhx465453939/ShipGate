---
change_id: CHG-20261217-github-org-security-ops
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
approved_by: user
approved_at: 2026-12-17
---

# SPEC — 将 github-org-security-ops 纳入 ShipGate 随包技能库（v0.7.1）

> 契约已获用户指令批准（合入技能、发布 0.7.1、本机升级与多 agent 同步验收）；批准后按 §5 里程碑（M1 → M6）实施。

---

## §0 · 执行纪律与红线

1. **公开仓库零敏感信息**：新增/修改的文件、文档、单测、CHG 契约与 Release 说明中不得出现本机用户名、`C:\Users\<user>` 类绝对路径、本机开发盘绝对路径、私有组织名、私有仓库名、真实邮箱或任何 Token/凭据。示例统一用 `<ORG>`、`<REPO>`、`<TEAM_SLUG>`、`<USERNAME>`、`~` 等占位符。
2. **显式白名单提交**：严禁 `git add .` / `git add -A`；每次提交显式列出本轮修改文件；不触碰、不删除既有未追踪目录 `.aislop/`、`cache/` 及任何其他并行 agent 的在途改动。
3. **不扩大自动化边界**：仅新增技能、文档、单测与一致性锚点；不修改四道闸逻辑、`assets/gates/`、`src/loop/`、`src/commands/kits.mjs` 或 `install --yes` 默认引擎链。
4. **零新增依赖**：Python 脚本只用标准库；Node 侧零依赖不变；不新增 `dependencies`、不安装新工具。
5. **Python 安全卫生**：`subprocess.run` 不得使用 `shell=True`；不拼接未转义 shell 命令；不在代码中硬编码凭据；审计脚本保持只读、默认不写入。
6. **托管区块字节红线**：`templates/agents-snippet.md` 只做最小精炼改动（v7 → v8、34 → 35、阶段表新增 1 行 ≤ 80 字节），LF 渲染后必须 ≤ `DEFAULT_BLOCK_ROOM 7800 - 256 = 7544` 字节；本机 `~/.gemini/GEMINI.md` 升级后必须 < 24,000 字节。
7. **测试卫生**：新增测试的临时目录必须经 `test/tmpdir.mjs` 的 `scratch()` 创建；Python 语法检查不得在仓库内留下 `__pycache__` / `.pyc`；测试离线、零网络、不依赖 `gh` 登录。
8. **现有门禁不降级**：不得为过闸调低阈值、删除既有断言、缩小既有测试范围或修改 `PACK_FORBIDDEN_PREFIXES`。
9. **契约先行**：SPEC `status: approved` 且 `spec check` 退出码 0 之后才允许改实现代码。

---

## §1 · 背景、目标、非目标、约束、假设与未决问题

### 1.1 背景

- ShipGate 0.7.0 当前 34 个随包 skill：`migrate-skillpack.mjs` 的 `SKIP_SKILLS` 含 7 个 `shipgate*` 路由/闸用法技能，其余 27 个来自 full-dev 技能包。
- 待合入技能源目录 `github-org-security-ops/` 包含 4 个文件：`SKILL.md`、`references/baseline-checklist.md`、`scripts/audit_github_orgs.py`、`scripts/harden_github_org.py`。
- 现有 Python 审计脚本的已知问题：未使用的 `Optional` 导入；只写未读的 `non_owner_private_exposures` 变量；`audit_single_org` 未使用的 `current_user` 参数；函数偏长；文档与脚本末尾提示写死单一 harness 技能根路径。

### 1.2 目标

见 PRD G1–G5。

### 1.3 非目标

见 PRD Non-Goals。

### 1.4 约束

- 仓库约定：ESM `.mjs`、Node ≥ 20、运行时零依赖；`SKILL.md` 必须带 `name` 与 `description`，`name` 小写连字符 ≤ 64 字符且与目录同名，`description` ≤ 1024 字符；发布一致性由 `scripts/check-release-consistency.mjs` 校验技能计数声明、区块预算、工作流步骤、包内必含/禁含文件。
- 技能包体检由 `scripts/migrate-skillpack.mjs --check` 执行，要求 35 个技能目录的 frontmatter 合法、命令目录不含迁移前旧路径。
- `templates/agents-snippet.md` 当前 LF 渲染为 7,372B（上限 7,544B，余量 172B），因此只允许新增 1 行阶段表条目。
- 本机全局 CLI 为指向仓库的本地链接形态；发布后需确认 `shipgate --version` 为 `0.7.1`（必要时执行 `npm i -g shipgate-cli@0.7.1`）。

### 1.5 假设

- 发布走既有 tag 驱动 `release.yml`：升版 `package.json` 到 `0.7.1`、推送 `main` 与 tag `v0.7.1`，npm OIDC/Token 机制不变。
- CI 的 Ubuntu runner 上存在 `python3`（或 `python`），新增 Python 单测可实际执行；本机若同样存在 Python，则本机也实际执行而非跳过。
- `github-org-security-ops` 由本仓库自有维护，许可与仓库 MIT 兼容，可直接随包分发。

### 1.6 未决问题

- 无。

---

## §2 · 当前架构与债务影响

- `skills/<name>/SKILL.md`：随包技能源，安装器按 harness 能力复制到各自技能根；`scripts/migrate-skillpack.mjs` 的 `SKIP_SKILLS` 决定哪些技能不参与 full-dev 迁移计数，`--check` 输出 `技能目录 N 个（A full-dev + B shipgate）`。
- `scripts/check-release-consistency.mjs`：`SKILL_COUNT_PATTERNS` 校验模板/README/双语 README/package.json 中的技能数声明与磁盘技能数一致；`PACK_REQUIRED` 校验 npm 包必含文件；`PACK_FORBIDDEN_PREFIXES` 禁止 `tasks/`、`.aislop/`、`cache/`、`shipgate/`；`REQUIRED_WORKFLOW_STEPS` 校验 `ci.yml` 与 `release.yml` 步骤存在。
- `templates/agents-snippet.md`：托管区块唯一真源；`src/inject/render.mjs` 用 `{{VERSION}}` / `{{MIN}}` 渲染并写入各 harness 规则文件。
- `.github/workflows/ci.yml`：`verify` 矩阵（Node 20/22/24）执行敏感扫描、全量单测、干净 HOME 离线隔离回归、技能包体检、发布一致性、契约闸、npm pack 预检；另有 `quality` 作业安装 `aislop@0.23.0` 跑质量闸与安全闸。
- 债务影响：仅新增 1 个技能与对应一致性锚点；不改变闸逻辑与安装器代码路径；`migrate-skillpack --check` 的 full-dev/shipgate 分类沿用「不在 full-dev 源包的技能归入 shipgate 桶」语义（约 27 full-dev + 8 shipgate），文档按能力归属描述为「28 个全周期与运维 + 7 个闸用法、Midscene 与前端参考库路由」。

---

## §3 · 设计与实施细节

### 3.1 技能文件清单

目标目录 `skills/github-org-security-ops/`：

| 文件 | 说明 |
|---|---|
| `SKILL.md` | frontmatter：`name: github-org-security-ops`、合法 `description`（含触发词：审计自管 GitHub Organization、私有仓越权/泄露排查、外部协作者隔离、加固安全开关、清退毕业/离职成员、gh CLI 批量管理组织/Team/仓库权限）；正文保留基线表、决策矩阵、SOP、命令速查、红线约束与文件索引 |
| `references/baseline-checklist.md` | 网页端必检项、Free/Team 与 Enterprise 套餐差异、2FA 前置核查、人员清退 SOP、巡检节奏 |
| `scripts/audit_github_orgs.py` | 只读审计：全组织摘要、`--org`、`--deep` 逐私有仓矩阵、`--json`、`--strict`；套餐感知评估 `evaluate_org_flags` |
| `scripts/harden_github_org.py` | 默认 dry-run 加固预览，`--apply` 才 PATCH 组织 API；可选 `--team` 创建/加固 secret 外部合作 Team；末尾复检提示改为相对路径 |

### 3.2 跨 16 harness 路径约定

- 将 `SKILL.md`、`references/baseline-checklist.md`、`scripts/harden_github_org.py` 末尾复检提示中写死的单一 harness 技能根路径统一改为相对路径：
  - `python scripts/audit_github_orgs.py ...`
  - `python scripts/harden_github_org.py ...`
- 在 `SKILL.md` 的 SOP 与 `references/baseline-checklist.md` 的清退 SOP 前加一句说明：**以下命令假设当前位于本 skill 目录（`github-org-security-ops/`）执行；若在别处运行，请将 `scripts/...` 替换为你所用 harness 的技能根路径下的同名脚本。**
- 技能文本中不得残留写死的 `~/.claude/skills/github-org-security-ops` 路径；不新增对其他 harness 专属路径的硬编码。

### 3.3 Python 脚本质量清理

`scripts/audit_github_orgs.py`：

1. 删除未使用的 `Optional` 导入。
2. 删除只写未读的 `non_owner_private_exposures` 变量。
3. 移除 `audit_single_org` 的未使用参数 `current_user`，并同步 `ThreadPoolExecutor.map` 调用处。
4. 为控制函数长度与单一职责，将 Team 审计拆为 `audit_teams(org_name, deep)`，将逐私有仓矩阵审计拆为 `audit_private_repos(org_name, admins)`；两者返回结果列表与新增 findings，由 `audit_single_org` 汇总。
5. 保留 `evaluate_org_flags(org_data)` 的纯函数形态供单测直接导入：Free/Team 套餐下 `members_can_invite_outside_collaborators` 不为 `false` 时写入 `plan_notes` 而非 P1；Enterprise（`enterprise` / `business_plus`）套餐下按 P1 检查；`default_repository_permission` 不等于 `"none"` 必报 P0。
6. 保持 `subprocess.run` 列表参数、`shell=False`（默认），保持 UTF-8 输出配置与 CLI 退出码语义不变。

`scripts/harden_github_org.py`：只更新末尾复检提示为相对路径并补充执行位置提示；不改 API payload、dry-run 逻辑与 `--apply` 行为。

### 3.4 一致性锚点与计数同步（34 → 35，区块 v7 → v8）

| 位置 | 修改 |
|---|---|
| `scripts/migrate-skillpack.mjs` | `SKIP_SKILLS` 追加 `'github-org-security-ops'` |
| `scripts/check-release-consistency.mjs` | `PACK_REQUIRED` 追加 `skills/github-org-security-ops/SKILL.md`、`.../scripts/audit_github_orgs.py`、`.../scripts/harden_github_org.py` |
| `templates/agents-snippet.md` | 第 1 行 `v7` → `v8`；第 4 行 `34 个开发 skill` → `35 个开发 skill`；阶段表新增 1 行（≤ 80 字节）：`\| GitHub 组织安全治理与权限审计 \| \`github-org-security-ops\` \|` |
| `test/inject.test.mjs` | `blockVersion` 断言 `v7` → `v8`；开始标记断言 `<!-- shipgate:begin v8 -->`；`34 个开发 skill` → `35 个开发 skill`；新增 `assert.match(block, /github-org-security-ops/)`；保留 `bytes <= 7544` 断言 |
| `package.json` | `"description"` 中 `34 dev skills` → `35 dev skills`；版本在发布提交升为 `0.7.1` |
| `README.md` | 4 条计数声明同步为 35（`deploy 35 engineering skills`、`## 35 Full-Lifecycle Engineering Skills`、`Expand all 35 bundled skills`、`verify all 35 skills`）；更新锚点与技能清单，在 **Quality & Security** 行加入 `` `github-org-security-ops` ``；概述提及该组织安全治理技能 |
| `README.zh-CN.md` | 4 条计数声明同步为 35（`把 35 个全周期开发 skill`、`## 35 个全周期开发 Skill`、`展开查看 35 个随包分发的 Skill 清单`、`校验 35 个 skill`）；更新锚点与技能清单，在 **质量与安全** 行加入 `` `github-org-security-ops` ``；概述提及该技能 |
| `docs/ARCHITECTURE.md` | 技能段落更新为 `35 个开发 skill（28 个全周期与运维 + 7 个闸用法、Midscene 与前端参考库路由）`，并补充该组织安全治理技能说明 |
| `.github/workflows/ci.yml` | 离线隔离回归测试清单加入 `test/github-org-security-ops.test.mjs` |

> 托管区块只新增 1 行，不得展开长段落或增加其他解释文字，确保 LF 渲染字节保持 ≤ 7544B；双语 README 的安全保证行与区块描述同步为 `v8`。

### 3.5 新增单测 `test/github-org-security-ops.test.mjs`

要求离线、零网络、不依赖 `gh` 登录，临时目录只走 `test/tmpdir.mjs` 的 `scratch()`：

1. 静态断言 4 个文件存在；`SKILL.md` frontmatter 含 `name: github-org-security-ops`、`description` 非空且 `name + description` ≤ 1024 字符；技能文本（`SKILL.md`、`references/baseline-checklist.md`、`scripts/harden_github_org.py`）不含写死的单一 harness 技能根路径（如 `~/.claude/skills/github-org-security-ops`），且包含相对路径调用示例。
2. 自动探测 Python 解释器（`python3` → `python`），均不存在则优雅跳过 Python 相关用例。
3. 对两个 `.py`：复制到 `scratch()` 后用 `py_compile` 做语法校验（避免在仓库内生成 `__pycache__`），并直接运行原脚本 `--help` 断言退出码 0、输出含用法说明。
4. 以子进程方式导入 `scripts/audit_github_orgs.py` 的 `evaluate_org_flags` 并输出 JSON，验证：
   - GitHub Free 套餐（`plan.name = "free"`）下，`members_can_invite_outside_collaborators = True` 不进入 `p1`，而是出现在 `plan_notes`；
   - Enterprise 套餐（`plan.name = "business_plus"`）下，同一字段为 `True` 时进入 `p1`，字段名为 `members_can_invite_outside_collaborators`；
   - `default_repository_permission = "read"`（非 `none`）时，`p0` 必含 `default_repository_permission`。
5. 其余可静态验证的内容：两个脚本 `subprocess.run` 不使用 `shell=True`，且不引入非标准库导入（可做轻量文本断言）。

### 3.6 安全、兼容、迁移、可观测、上线与回滚

- **安全**：测试不联网、不调用 `gh`、不打印真实组织数据；脚本保持只读审计与默认 dry-run；公开仓库零敏感信息；npm 包禁含 `tasks/`、`.aislop/`、`cache/`。
- **兼容**：新增技能不影响既有 34 个技能与 24 个命令；安装器按目录扫描分发，无需改代码；项目命令行为不变。
- **迁移**：无数据迁移；已安装用户执行 `shipgate install --yes` 即新增 1 个技能并刷新托管区块 v8。
- **可观测**：`migrate-skillpack --check` 输出技能总数 35；`check-release-consistency` 输出技能目录 35；`inject.test` 与新增测试报告版本与计数；`doctor` 输出受管 harness 同步结果。
- **上线**：功能提交并推送 `main`；升版 `0.7.1` 提交并推送；打 tag `v0.7.1` 触发 release 工作流；核验 npm 版本来创建 GitHub Release。
- **回滚**：若发布前发现问题则回退功能提交；若已发布 npm 版本存在问题，则撤销 GitHub Release（如已建）并发布新补丁版 `0.7.2` 修复，不重写已发布的 `0.7.1` tag/版本。

---

## §4 · 接口与数据契约

- 技能目录结构：`skills/github-org-security-ops/{SKILL.md,references/baseline-checklist.md,scripts/audit_github_orgs.py,scripts/harden_github_org.py}`。
- 审计脚本 CLI：`--org <ORG>`、`--deep`、`--json`、`--strict`、`--help`；退出码 0 = 无 P0（`--strict` 下要求无 P0 且无 P1），1 = 发现未达标风险项，2 = `gh` 未登录或缺少必要权限。
- 加固脚本 CLI：`--org <ORG>`（必填）、`--team <slug>`、`--team-desc <text>`、`--apply`、`--help`；默认 dry-run 退出码 0；`--apply` 写入失败退出码 1；读取组织失败退出码 2。
- `evaluate_org_flags(org_data)` 返回 `(p0, p1, p2, plan_notes)`，条目字段：`field`、`actual`、`expected`、`fix`、`desc`。
- 托管区块版本：`src/inject/render.mjs` 的 `blockVersion()` 读取模板首行 `<!-- shipgate:begin v8 -->`，返回 `'v8'`。

---

## §5 · 里程碑（依赖有序）

| 里程碑 | 内容 | 验收 |
|---|---|---|
| **M1 · 契约立项** | 创建 `tasks/CHG-20261217-github-org-security-ops/{PRD.md,SPEC.md,TRACEABILITY.md}`，SPEC `approved` | `node bin/shipgate.mjs spec check` 退出码 0 |
| **M2 · 技能合入与清理** | 复制 4 个技能文件到 `skills/github-org-security-ops/`；跨 harness 路径泛化；Python 3 处 lint/slop 清理与函数拆分；`py_compile` 与 `--help` 实测 | 4 文件齐全；无写死路径；`node scripts/migrate-skillpack.mjs --check` 输出 35；Python 校验通过 |
| **M3 · 一致性锚点与单测** | 更新 `migrate-skillpack`、`check-release-consistency`、`agents-snippet.md`（v8/35/1 行）、`inject.test`、`package.json` 描述、双语 README、`docs/ARCHITECTURE.md`、`ci.yml`；新增 `test/github-org-security-ops.test.mjs` | 相关单测通过；区块 LF ≤ 7544B；`check-release-consistency` 通过；离线单测通过 |
| **M4 · 本地全量门禁** | 运行 8 项硬门禁（含敏感扫描、全量单测、技能包体检、发布一致性、`spec check`、`quality .`、`security .`、`npm pack --dry-run`）并核对包清单 | 全部退出码 0；包内含 4 个技能文件且不含 `tasks/`、`.aislop/`、`cache/` |
| **M5 · 提交升版发布** | 显式 `git add` 功能文件并提交；升版 `package.json` 为 `0.7.1` 并再跑 `release:check`；提交升版；推送 `main` 与 tag `v0.7.1`；监控 Actions `ci` 与 `release` 至全部 success；核验 npm `0.7.1`；创建 GitHub Release `v0.7.1` | CI/release 全绿；npm 版本 `0.7.1`；Release 链接可访问 |
| **M6 · 本机升级与回填** | 清理本机手工临时联接；升级/确认本机 CLI `0.7.1`；`shipgate install --yes` 同步 35 技能 + v8；`shipgate doctor`、`GEMINI.md` 字节数、`fleet-inventory.mjs`、只读审计冒烟；回填 `TRACEABILITY.md`、显式提交推送并核验最终 `ci` | 全部退出码 0；回填提交已推送；最终 `ci` success |

---

## §6 · Definition of Ready / Definition of Done

- **DoR**：PRD/SPEC/TRACEABILITY 三件齐全；SPEC frontmatter 为 `approved`、`approved_by: user`、`approved_at: 2026-12-17`；`spec check` 通过；已核对工作区脏文件仅 `.aislop/`、`cache/`，不纳入提交。
- **DoD**：§5 M1–M6 全部完成；§9 全部 AC 有实测证据；没有测试产物/临时文件/`__pycache__` 残留；`TRACEABILITY.md` 逐条按实测回填（禁止预勾选）；`main` 最终 CI 与 tag release 均全绿。

---

## §7 · 评审与交付闸（Review & Delivery Gates）

- **仓库原生检查命令**（全部既有可用）：
  ```bash
  node scripts/check-sensitive.mjs
  node --test test/*.test.mjs
  node scripts/migrate-skillpack.mjs --check
  node scripts/check-release-consistency.mjs
  node bin/shipgate.mjs spec check
  node bin/shipgate.mjs quality .
  node bin/shipgate.mjs security .
  npm pack --dry-run
  ```
- **Review 重点**：技能 4 文件齐全与 frontmatter 合法；无写死单一 harness 路径；Python 清理不改变审计/加固语义；区块只加 1 行且渲染 ≤ 7544B；所有 34 → 35 锚点与 v8 同步；测试离线、临时目录经 `scratch()`；公开仓库敏感扫描 0 命中。
- **Debt treatment**：Python lint/slop 隐患与跨 harness 路径债务在本 CHG 内清零，不遗留。
- **Commit 授权**：用户指令已明确要求提交、推送 `main` 与 tag `v0.7.1`、创建 GitHub Release；按本 SPEC 文件清单显式 `git add`，不带入 `.aislop/`、`cache/` 或无关改动。
- **Push 授权**：范围为 `main` 与 tag `v0.7.1`；若遇非本人改动、敏感命中、CI 连续红灯且非代码问题等边界，先停下汇报，不强行推送。
- **SPEC 批准 Gate**：已满足（`status: approved`）。

---

## §8 · 需求追溯与证据计划

- 追溯矩阵与逐条实测回填见 `TRACEABILITY.md`。
- 回填内容包括：本地 8 项门禁退出码与关键输出、测试计数、npm 包清单核对、commit SHA、CI/release run ID 与状态、npm 版本查询结果、GitHub Release URL、本机 `shipgate --version` / `doctor` / `GEMINI.md` 字节数 / `fleet-inventory` 摘要 / 只读审计冒烟结果。
- 证据保持脱敏：不记录真实组织名、成员名、私有仓库名或本机用户名。

---

## §9 · 验收判据（AC）

- **AC-1 · 契约立项**：`tasks/CHG-20261217-github-org-security-ops/` 下 `PRD.md`、`SPEC.md`、`TRACEABILITY.md` 齐全；`SPEC.md` frontmatter 为 `change_id: CHG-20261217-github-org-security-ops`、`version: 1`、`status: approved`、`prd_ref: PRD.md`、`supersedes: null`、`approved_by: user`、`approved_at: 2026-12-17`；`node bin/shipgate.mjs spec check` 退出码 0 且契约成立。
- **AC-2 · 技能入库与跨端泛化**：`skills/github-org-security-ops/` 4 个文件齐全；`SKILL.md` 的 `name` 为 `github-org-security-ops`（合法小写连字符）、`description` 非空且长度合规；技能文本与加固脚本末尾提示不残留写死的单一 harness 技能根路径，改为相对路径并附带执行位置说明；`node scripts/migrate-skillpack.mjs --check` 退出码 0，输出技能目录 35 个。
- **AC-3 · Python 质量与行为回归**：`audit_github_orgs.py` 已移除未使用 `Optional` 导入、死变量 `non_owner_private_exposures` 与 `audit_single_org` 的未使用 `current_user` 参数，并按职责拆分审计函数；两个 `.py` 均纯标准库、`subprocess.run` 无 `shell=True`、`py_compile` 通过、`--help` 退出码 0；离线单测实测 Free 套餐不误报 P1（进入 `plan_notes`）、Enterprise `business_plus` 套餐正确报 P1、`default_repository_permission != "none"` 报 P0。
- **AC-4 · 一致性锚点与区块预算**：`scripts/migrate-skillpack.mjs`、`scripts/check-release-consistency.mjs`、`templates/agents-snippet.md`（v8 / 35 / 1 行）、`test/inject.test.mjs`、`package.json`、`README.md`、`README.zh-CN.md`、`docs/ARCHITECTURE.md`、`.github/workflows/ci.yml` 已按 §3.4 同步；托管区块 LF 渲染 ≤ 7544B；`node --test test/inject.test.mjs test/harness-coverage.test.mjs` 通过；`node scripts/check-release-consistency.mjs` 退出码 0。
- **AC-5 · 离线单测与敏感扫描**：新增 `test/github-org-security-ops.test.mjs` 离线通过（无 Python 环境时相关用例优雅跳过）；`node --test test/*.test.mjs` 全绿；`node scripts/check-sensitive.mjs` 工作区 0 命中且 `--history` 0 命中（`npm run sensitive:check` 通过）；CI 离线隔离回归清单包含该测试文件。
- **AC-6 · 仓库全量门禁与打包边界**：`node bin/shipgate.mjs quality .`（score ≥ 80 且无 error）与 `node bin/shipgate.mjs security .` 退出码 0；`npm pack --dry-run` 退出码 0，包清单包含 `skills/github-org-security-ops/` 全部 4 个文件，且不包含 `tasks/`、`.aislop/`、`cache/`。
- **AC-7 · 0.7.1 提交、CI/release 与 GitHub Release**：功能与升版提交按显式文件列表完成并推送 `main`；tag `v0.7.1` 已推送；GitHub Actions `ci`（Node 20/22/24 verify + quality）与 `release`（verify + publish）均达到 `completed / success`；`npm view shipgate-cli@0.7.1 version` 返回 `0.7.1`；GitHub Release `v0.7.1` 已创建且链接可访问。
- **AC-8 · 本机升级同步与回填闭环**：本机 `shipgate --version` 为 `0.7.1`；已检查并清理手工临时联接；`shipgate install --yes` 将 35 个技能与 v8 区块同步到全部受管 harness；`shipgate doctor` 退出码 0、无产物不一致、`~/.gemini/GEMINI.md` < 24,000B；`node ~/.claude/skills/agent-fleet-ops/scripts/fleet-inventory.mjs` 显示全部受管 agent 可见 35 个 skill 与 v8 区块且无新增 error 隐患；只读审计冒烟 `python <skill>/scripts/audit_github_orgs.py --org <ORG>` 退出码 0 且 `PASS`；`TRACEABILITY.md` 按实测回填后显式提交推送，最终 `ci` 为 `success`。
