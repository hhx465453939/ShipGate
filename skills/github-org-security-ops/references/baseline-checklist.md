# GitHub 组织管理员安全治理基线清单

## 一、组织网页端必检项（REST API 不可直接改，必须手工取消勾选）

访问地址：`https://github.com/organizations/<ORG>/settings/member_privileges`

### 全套餐（含 GitHub Free / Team / Enterprise）必检 3 项

| 界面位置 / 选项名称 | 对应 API 字段 | 要求 |
|---|---|---|
| **Admin repository permissions → Repository visibility change** → `Allow members to change repository visibilities for this organization` | `members_can_change_repo_visibility` | ❌ **取消勾选** |
| **Admin repository permissions → Repository deletion and transfer** → `Allow members to delete or transfer repositories for this organization` | `members_can_delete_repositories` | ❌ **取消勾选** |
| **Member team permissions → Team creation rules** → `Allow members to create teams` | `members_can_create_teams` | ❌ **取消勾选** |

### 仅 GitHub Enterprise Cloud / Server 额外有的第 4 项

| 界面位置 / 选项名称 | 对应 API 字段 | 适用套餐与 Free/Team 等效防线 |
|---|---|---|
| **Repository outside collaborators** → `Allow repository administrators to invite outside collaborators` | `members_can_invite_outside_collaborators` | 仅 Enterprise 套餐提供该开关；**GitHub Free / Team 套餐页面无此选项且 API 恒返 `true`**。Free/Team 等效防线：**严禁给非 Owner 成员授予任何私有仓的单仓 `admin` 权限**（只授 `pull`/`push`/`maintain`，无单仓 `admin` 就无法拉外协） |

---

## 二、开启全员强制 2FA 前置核查

访问地址：`https://github.com/organizations/<ORG>/settings/security`

1. 先查看 `People` 页面，筛选 `2FA: Disabled`，确认没有正常协作者未开启 2FA；
2. 通知未开启者在个人设置中开启 2FA（推荐 Authenticator App 或 Passkey）；
3. 全员开启后再勾选 `Require two-factor authentication for everyone in the <ORG> organization`。

---

## 三、外部人员 / 毕业生 / 外包清退 SOP（5 步闭环）

> 以下命令假设你当前位于本 skill 目录（`github-org-security-ops/`）执行；若从别处运行，请把 `scripts/...` 替换为你所用 harness 的技能根路径下的同名路径。

1. **先盘点**：运行 `python scripts/audit_github_orgs.py --org <ORG> --deep`，记下该账号出现在哪些 Team 与哪些私有仓的直授 `collaborators` 中；
2. **先清直授、再清 Team/组织**：
   - 逐仓移除单仓直授权限（若需降级仅保留某合作仓则改为 `Outside Collaborator` + `pull`）；
   - 从相关 Team 移除，必要时从 Organization 移除；
3. **核查挂起邀请**：检查 `orgs/<ORG>/invitations`，撤回未接受的历史邀请；
4. **查访问留痕**：对高敏私有仓执行 `gh api repos/<ORG>/<REPO>/traffic/clones` 确认近期克隆记录；
5. **复跑审计**：再跑一次 `--deep` 审计，确认该账号已从目标私仓彻底消失。

---

## 四、建议巡检节奏

| 触发时机 | 必跑动作 |
|---|---|
| **每次新建组织 / 拉入新成员 / 新建合作 Team 前** | 跑 `audit_github_orgs.py --org <ORG> --deep`，确保总阀门为 `none` 后再拉人 |
| **每月或每季度例行体检** | 跑 `audit_github_orgs.py` 扫全账号下全部 `admin` 组织，清理漂移项 |
| **学生毕业 / 合作结题当天** | 执行第三节清退 SOP，并轮换曾共享给对方的任何项目凭据/Deploy Key |
