---
name: github-org-security-ops
description: GitHub 组织管理员（Owner/Admin）安全治理与权限审计基准规范。当用户要求审计自己管理的全部或指定 GitHub Organization、排查私有仓库越权/泄露风险、配置外部合作方隔离（Outside Collaborator vs Base=none + secret Team）、加固组织安全开关、清退毕业/离职成员，或通过 gh CLI 批量管理组织/Team/仓库权限时触发。
---

# GitHub 组织管理员安全治理基线（`github-org-security-ops`）

> **核心原则**：最小权限、默认拒绝、分层隔离、脚本取证、先预览后写入。任何自管 GitHub 组织（尤其是含基金、预实验、未发表论文、商业项目私有仓的组织）均应强制满足本基线，杜绝“拉人进组织看穿全部家底”的权限事故。

---

## 一、管理员安全基线规范（全组织统一标尺）

### 1.1 分级合规标准

| 级别 | 检查项（API 字段） | 合规目标值 | 违规后果 | 可否用 API 改 |
|---|---|---|---|---|
| **P0 · 阻断** | `default_repository_permission` | **`"none"`** | 任一新拉入的 Member 自动获得组织下全部私有仓的读/写权 | ✅ `PATCH /orgs/{org}` |
| **P0 · 阻断** | `members_can_fork_private_repositories` | **`false`** | 成员可将私有仓 Fork 至个人账号后失控/误公开 | ✅ `PATCH /orgs/{org}` |
| **P0 · 阻断** | `members_can_change_repo_visibility` | **`false`** | 拥有单仓 Admin 的成员可将 Private 改为 Public | ❌ 仅网页勾选 |
| **P0 · 阻断** | `members_can_delete_repositories` | **`false`** | 单仓 Admin 可删除或恶意转移仓库 | ❌ 仅网页勾选 |
| **P0 · 阻断** | 单仓直授越权审计（`collaborators?affiliation=all`） | **无非预期成员 / 无离职残留 / 外部人员无 `admin`** | 单仓直授权限不受 `default_repository_permission=none` 约束，易形成隐蔽后门 | ✅ `PUT/DELETE` 协作者 |
| **P1 · 强推荐** | `members_can_create_repositories`（含 public/private） | **`false`** | 普通成员随手在组织下建公开仓造成信息外泄或垃圾仓泛滥 | ✅ `PATCH /orgs/{org}` |
| **P1 · 强推荐** | `members_can_invite_outside_collaborators`（**仅 Enterprise 套餐**） | **`false`** | 单仓 Admin 可绕过组织 Owner 私自拉外人看私仓；**GitHub Free/Team 无此开关**，以“不给非 Owner 单仓 `admin`”等效封口 | ❌ 仅 Enterprise 网页勾选 |
| **P1 · 强推荐** | `members_can_create_teams` | **`false`** | 普通成员随意建 Team 破坏权限结构 | ❌ 仅网页勾选 |
| **P1 · 强推荐** | 外部合作 Team 可见性（`team.privacy`） | **`"secret"`** | `closed` 组名与结构对其他普通成员可见 | ✅ `PATCH /orgs/{org}/teams/{slug}` |
| **P2 · 纵深** | `two_factor_requirement_enabled` | **`true`**（开启前须确认全员已绑 2FA） | 成员弱密码撞库导致私仓泄露 | ❌ 仅网页开启 |
| **P2 · 纵深** | 最高机密隔离（基金/未发表核心预实验） | 独立个人私仓或机房内网 Gitea，不与外部合作仓混放 | 降低误授权爆炸半径 | 架构约定 |

> **关键避坑**：`members_can_change_repo_visibility`、`members_can_delete_repositories`、`members_can_create_teams` 三个字段在 GitHub REST API 中为**只读返回项**（`PATCH /orgs/{org}` 会静默忽略），必须在网页端 `https://github.com/organizations/<ORG>/settings/member_privileges` 手动取消勾选；而第 4 项 `members_can_invite_outside_collaborators` **仅 GitHub Enterprise Cloud / Server 提供网页开关**，Free/Team 套餐看不到此项且 API 恒返回 `true`，在 Free/Team 下靠**绝不给非 Owner 成员授予私有仓单仓 `admin`** 实现完全等效的封口（`audit_github_orgs.py` 已按套餐自动识别，不会对 Free/Team 误报 P1）。

---

## 二、外部合作方接入决策矩阵（选 Outside Collaborator 还是 Team？）

| 场景 | 推荐模式 | 核心前提与效果 |
|---|---|---|
| **单人单仓 / 临时协作 / 连组织成员名单都不想让对方看到** | **Outside Collaborator（外部协作者）** | 仅在目标仓库添加外部协作者（只给 `pull` 或 `push`）；对方看不到任何其他私仓、看不到组织成员列表和其他 Team；不可加入 Team |
| **长期跨组合作 / 多人多仓需统一批量授权与一键清退** | **`default_repository_permission=none` + 专属 `secret` Team**（如 `collaborators-<partner>`） | ① **必须先锁死组织总阀门为 `none`**；② 建 `privacy=secret` 专属 Team；③ 只把指定合作仓挂进该 Team（仅授 `pull`/`push`，绝不给 `admin`）；④ 合作方以 Member 加入该 Team，**只能看 Public 仓 + 该 Team 显式绑定的 Private 仓**，其余私有仓 100% 不可见（注：Member 可见其他组织成员名单） |
| **本实验室内部学生/正式成员** | **单独建内部 Team（如 `lab-internal`）** | 与外部合作 Team 彻底分离，同样保持组织总阀门为 `none`，按项目/课题组 Team 显式授权 |

---

## 三、标准执行流程（SOP）

### Step 0 · 权限前置检查
```bash
gh auth status
# 只读审计需要 read:org + repo
# 执行加固写入需要 admin:org；如缺失先运行：
gh auth refresh -s admin:org
```

> **Windows PowerShell 防坑**：PowerShell 5.1 向 `gh.exe --jq` 传复杂引号极易截断报错，**一律使用本 Skill 自带的跨平台 Python 脚本**，不手拼长 `--jq` 单行命令。

### Step 1 · 全量审计（只读，不改任何线上配置）

> 以下命令假设你当前位于本 skill 目录（`github-org-security-ops/`）执行；若从别处运行，请把 `scripts/...` 替换为你所用 harness 的技能根路径下的同名路径。

```bash
# 1. 扫描当前账号作为 admin 的全部组织（输出 P0/P1/P2 汇总表）
python scripts/audit_github_orgs.py

# 2. 对单个重点组织做【逐私有仓穿透审计】（查出每一个私有仓的实际可见人员与直授 admin）
python scripts/audit_github_orgs.py --org <ORG> --deep

# 3. 输出 JSON 报告或仅在存在 P0 时返回非 0 退出码（适合定期巡检）
python scripts/audit_github_orgs.py --json
```

### Step 2 · 组织基线安全加固（先干跑预览，确认后再写入）

```bash
# 先干跑（默认 dry-run，只打印将要执行的 API 变更与需网页手工关的 4 项）
python scripts/harden_github_org.py --org <ORG>

# 确认无误后正式落盘（必须显式传 --apply）
python scripts/harden_github_org.py --org <ORG> --apply

# 同时创建/加固专属外部合作 secret Team（可选）
python scripts/harden_github_org.py --org <ORG> --team collaborators-<partner> --apply
```

### Step 3 · 网页端补齐只读开关 + 复核闭环
1. 按脚本输出的网页直达链接打开 `https://github.com/organizations/<ORG>/settings/member_privileges`，取消勾选 Free/Team 必检 3 项（Enterprise 多第 4 项，详见 [references/baseline-checklist.md](references/baseline-checklist.md)）。
2. 再次运行 `audit_github_orgs.py --org <ORG> --deep`，确认 **P0 = 0、P1 = 0**，并且逐私有仓的 `collaborators` 名单中无非预期单仓 `admin`，才算验收闭环。

---

## 四、高频运维命令速查（单点授权与清退）

```bash
# 1. 仅把某个指定私有仓挂到外部合作 Team（权限：pull / triage / push，严禁给 admin）
gh api -X PUT orgs/<ORG>/teams/<TEAM_SLUG>/repos/<ORG>/<REPO> -f permission=push

# 2. 拉外部人员进专属 secret Team（前提：已确认 default_repository_permission=none！）
gh api -X PUT orgs/<ORG>/teams/<TEAM_SLUG>/memberships/<USERNAME> -f role=member

# 3. 将单仓直授 admin 降权为普通读写（push）
gh api -X PUT repos/<ORG>/<REPO>/collaborators/<USERNAME> -f permission=push

# 4. 彻底移除某仓库直授协作者（毕业/离职/解约清退）
gh api -X DELETE repos/<ORG>/<REPO>/collaborators/<USERNAME>

# 5. 从 Team 移除成员 / 从组织彻底清退成员
gh api -X DELETE orgs/<ORG>/teams/<TEAM_SLUG>/memberships/<USERNAME>
gh api -X DELETE orgs/<ORG>/members/<USERNAME>

# 6. 应急排查指定私仓最近克隆记录（确认是否被异常 clone）
gh api repos/<ORG>/<REPO>/traffic/clones
```

---

## 五、红线约束（Agent 执行纪律）

1. **绝不未经用户确认擅自修改组织权限或踢人**：`audit_github_orgs.py` 可随时只读运行；任何写入操作（`harden_github_org.py --apply`、增删成员、升降权限、删仓）必须先展示 `--dry-run` 影响范围并获用户明确许可。
2. **开启 2FA 强制前必须先确认全员状态**：绝不盲目要求立即打开 `two_factor_requirement_enabled`，避免把尚未绑 2FA 的正常成员直接踢出组织丢失本地权限。
3. **审计报告对外脱敏**：不在公开仓库、通用文档或共享 Skill 中写入任何私有仓库名、成员真实姓名/邮箱或 Token。

---

## 六、配套文件索引

- [scripts/audit_github_orgs.py](scripts/audit_github_orgs.py) — 全组织 + 逐私有仓穿透只读安全审计脚本（支持 `--org`、`--deep`、`--json`、`--strict`）
- [scripts/harden_github_org.py](scripts/harden_github_org.py) — 组织与外部合作 Team 基线加固脚本（默认 `--dry-run`，需 `--apply` 执行）
- [references/baseline-checklist.md](references/baseline-checklist.md) — 网页手工配置指引（含 Free/Team 与 Enterprise 套餐差异）、人员清退 SOP 与季度巡检清单
