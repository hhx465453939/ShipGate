---
change_id: CHG-20261129-public-repo-desensitization
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
extends: CHG-20261129-loop-engine-context-memory
approved_by: maintainer
approved_at: 2026-11-29
---

# PRD — 公开仓库脱敏：清掉本地身份、硬编码路径与审批 ID

## 1. 背景（有据可查）

ShipGate 是公开仓库，但历史契约与少量代码/测试里留下了本机事实：

| 类别 | 现状（已全仓扫描） | 风险 |
|---|---|---|
| Windows 用户目录 | 3 处实测记录含 `C:\Users\<真实用户名>\...` | 暴露本机账户名 |
| POSIX 家目录 | 1 个测试夹具用 `/home/<真实用户名>/...` | 暴露另一个账户名 |
| 本地开发路径 | `<repo>/...`、`<private-src>/...`、`ssh <host>` 别名 | 暴露本机目录结构与内网主机别名 |
| 审批 ID / handle | 多个 CHG frontmatter 的 `approved_by` | 稳定标识可跨站关联 |
| 提交元数据 | 29 个历史提交的作者/邮箱 | 公开可查的个人邮箱 |

扫描口径：`git grep` 覆盖全部 tracked 文件 + 未跟踪新文件；历史提交单独检查。
本 CHG 的 PRD/SPEC/TRACEABILITY **不记录任何真实值**，只记录类别与替换形态。

## 2. 目标

| # | 目标 | 判据 |
|---|---|---|
| G1 | 当前工作树零敏感命中 | 新增 `scripts/check-sensitive.mjs` 对 tracked 文件扫描退出 0 |
| G2 | 历史提交零敏感命中 | 重写后的远端历史任意 commit 扫描退出 0 |
| G3 | 硬编码路径消失 | `migrate-skillpack` 无默认私有源路径；文档示例统一 `<user>` / `$SKILLPACK_SRC` / `<host>` |
| G4 | 提交元数据脱敏 | 新历史作者为中性维护者身份，无个人邮箱 |
| G5 | 远端清理 | 旧 tag/release 删除；强制推送脱敏历史；`v0.3.0` 发布 |
| G6 | 防回归 | 敏感扫描进 `package.json` scripts、CI 与 AGENTS 收尾清单 |

## 3. 非目标

1. ❌ 不改功能：`loop` / 四闸 / 硬门控行为零变化。
2. ❌ 不改公开仓库地址与包名（`shipgate-cli` 与 GitHub 仓库 URL 是公开身份，不是本机泄露）。
3. ❌ 不删除任何人的本地未提交工作（并行 CHG 的改动保持原样）。
4. ❌ 不把 `{{...}}` 形态的运行期占位符当成泄露（它们是注入/发布时的变量，不是硬编码值）。

## 4. 范围

- 全部 tracked 文件（`tasks/`、`skills/`、`scripts/`、`test/`、`docs/`、`templates/`、`agents/`、`commands/`、`.github/`、根文件）。
- Git 历史与提交元数据（远端 `main` 与旧 tag）。
- npm 侧旧版本：能安全处理的范围内（deprecate）说明，不静默删除。

## 5. 验收标准（DoD）

| # | 验收项 | 判据 |
|---|---|---|
| A1 | 扫描器可用 | `node scripts/check-sensitive.mjs` 退出 0；命中时退出 1 并列出 `file:line:rule` |
| A2 | 扫描器自检有效 | 单测注入合成样本能命中、干净样本不误报、自身源码不触发自身规则 |
| A3 | 当前树干净 | 扫描 tracked + 本 CHG 新增文件均 0 命中 |
| A4 | 历史干净 | 脱敏后的远端历史逐 commit 扫描 0 命中（`--all-history`） |
| A5 | 路径去硬编码 | `grep -R "mnt/500G-1\|<repo>/|C:\\\\Users\\\\<真实名>"` 无命中；`migrate --src` 缺失时明确报错 |
| A6 | 提交元数据 | 新历史唯一提交作者为中性身份；`git log --format='%ae'` 无个人邮箱 |
| A7 | 远端与发布 | 旧 tag 删除；`v0.3.0` tag 推送后 CI 发布成功；`npm view shipgate-cli version` = 0.3.0 |
| A8 | 防回归接线 | `package.json` 有 `sensitive:check`；CI 跑该脚本；AGENTS「改完跑」含该命令 |

## 6. 风险与回滚

| 风险 | 缓解 |
|---|---|
| 历史重写导致本地 `main` 与远端分叉 | 重写前 `git bundle create` 备份；文档写明恢复命令；不改并行 agent 的工作区 |
| 误伤公开身份变量 | 明确保留 `{{...}}` 占位符与仓库 URL |
| 旧版本被外部依赖 | 只做 deprecate 提示，不静默 unpublish；删除版本需主人另行明确授权 |
| 扫描规则误报 | 允许占位形态（`<user>`、`$HOME`、`/srv/a` 等）显式列入 allowlist |

回滚：备份 bundle 恢复 `main` 与 tags；代码层删除本 CHG 文件与 `scripts/check-sensitive.mjs` 即回到 0.3.0 前状态。
