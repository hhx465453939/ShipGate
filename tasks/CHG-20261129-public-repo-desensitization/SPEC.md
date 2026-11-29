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

# SPEC — 公开仓库脱敏：扫描器 + 工作树清理 + 历史重写 + 0.3.0 发布

## 1. 上下文与既有接口

| 既有资产 | 复用方式 | 不改什么 |
|---|---|---|
| `scripts/migrate-skillpack.mjs` | 去掉默认私有源路径，改成显式 `--src`/`SKILLPACK_SRC` | `--check` 行为不变 |
| `package.json` scripts / `files` | 新增 `sensitive:check`；版本 0.3.0 | 包名、仓库 URL、`files` 清单不变 |
| `.github/workflows/ci.yml` | 加一步敏感扫描 | 测试矩阵与 quality job 不变 |
| `AGENTS.md` 收尾清单 | 加一条扫描命令 | 既有约定条目不变 |
| `tasks/CHG-*/` 历史契约 | 只改 frontmatter 的 `approved_by` 与路径字面量 | 契约结论、AC、证据不改写 |
| 发布链路 | 沿用 `release.yml`（OIDC / tag 触发） | 不改 workflow 逻辑 |

**本 SPEC 不记录任何真实敏感值**：只描述规则与替换形态。

## 2. 敏感类别与允许形态

| 规则 id | 命中形态（描述） | 允许形态（不拦） |
|---|---|---|
| `windows-user-path` | 盘符 + `Users` + 真实用户名 | `C:\Users\<user>`、`%USERPROFILE%` |
| `posix-home-path` | `/home/<真实名>/`、`/Users/<真实名>/` | `/home/<user>/`、`$HOME/`、`~` |
| `local-dev-path` | 本机开发盘路径、私有卷挂载、具体开发目录 | `<repo>/`、`/srv/a`、`/mnt/dev/xxx`、`$SKILLPACK_SRC` |
| `approval-id` | 审批系统生成的稳定 ID 形态 | `maintainer`、`shpc_<redacted>` |
| `known-handle` | 已识别的个人 handle（片段拼接，不在文档复述） | 无 |
| `secret-token` | GitHub/npm/云厂商 token 前缀 | `secrets.NPM_TOKEN` 引用 |
| `personal-email` | 真实个人邮箱 | `users.noreply.github.com`、`example.com`、`<user>@<host>` |
| `private-ip` | RFC1918 私网地址 | `127.0.0.1`、`192.0.2.x`（文档示例段） |

## 3. 扫描器（新 `scripts/check-sensitive.mjs`）

```js
node scripts/check-sensitive.mjs            // 默认：git ls-files + 未跟踪（排除 .gitignore）
node scripts/check-sensitive.mjs --staged   // 只扫 staged（pre-commit 用）
node scripts/check-sensitive.mjs --all-history
node scripts/check-sensitive.mjs --json
```

- 规则表用**片段拼接**构造正则，扫描器自身源码不触发自身规则（自检用例锁定）。
- 默认排除：`.git/`、`node_modules/`、`.codebase-memory/`、`shipgate/`、二进制文件（含 NUL 字节）。
- 输出：每命中一行 `file:line:rule`（**不打印命中内容**，避免二次泄露）；摘要只给规则名与计数。
- 退出码：`0` 干净 / `1` 有命中 / `2` 用法错误。
- `--all-history`：`git rev-list --all` 逐 commit `git grep -I -l -E <每条规则>`；命中只报 commit 短 sha + 规则。
- `--staged` 用 `git diff --cached --name-only --diff-filter=ACM` 取文件。

## 4. 工作树清理（逐文件）

| 文件 | 改动 |
|---|---|
| `tasks/CHG-*/PRD.md`、`SPEC.md`、`TRACEABILITY.md` | `approved_by:` 统一为 `maintainer`；真实 Windows 用户目录 → `C:\Users\<user>`；POSIX 家目录 → `/home/<user>/`；私有卷路径 → `$SKILLPACK_SRC/...`；本机开发盘路径 → `<repo>/...` |
| `test/gate-mode-true-source.test.mjs` | 夹具家目录改为中性 `/home/user/...` |
| `scripts/migrate-skillpack.mjs` | 删除默认私有源常量；`--src` 或 `SKILLPACK_SRC` 缺失时抛错并给用法；`--check` 不依赖源路径 |
| `skills/dev-host-init/SKILL.md` | 去掉本机绝对路径引用，改为“官方部署文档（随工具仓提供）” |
| `agents/debug-executor.md`、`commands/debug.md`、`skills/code-debugger/SKILL.md` | `ssh <真实别名>` → `ssh <host>`；`/mnt/dev/xxx` 保留（显式占位） |
| `README.md`、`package.json` | **保留**公开仓库 URL 与 `{{...}}` 运行期占位符；版本 0.2.2 → 0.3.0；README 发版示例同步 0.3.0 |
| `AGENTS.md` | 「改完跑」加 `node scripts/check-sensitive.mjs` |
| `.github/workflows/ci.yml` | 测试矩阵前加敏感扫描步骤 |

## 5. 历史重写与远端清理

1. **备份**：`git bundle create <tmp>/shipgate-before-scrub.bundle --all`（含 tags）。
2. **脱敏提交**：在当前工作区只 `git add` 本 CHG 明确列出的路径（不碰并行 agent 的 `skills/dev-host-init/**` 改动）。
3. **临时克隆**：`git clone <repo> <tmp>/shipgate-publish`；在克隆里 `git checkout --orphan clean-main`，
   `git add -A` 后以中性身份提交（`user.name="ShipGate Maintainers"`，`user.email` 用 GitHub noreply 形态），
   使新历史只含一个已脱敏的根提交。
4. **历史自检**：在克隆里跑 `node scripts/check-sensitive.mjs --all-history`，必须 0 命中。
5. **强推**：`git push --force origin main`；删除旧 tag `v0.2.1`、`v0.2.2`（`git push origin --delete`）。
   无 GitHub Release 可删（`gh release list` 为空）。
6. **发布**：打 `v0.3.0` tag → 推送 → `release.yml` 走 OIDC 发布；`gh run watch` 核对。
7. **npm 旧版本**：本机 `npm whoami` 未登录，`npm deprecate` 无法执行；记录命令与影响，交由主人执行或后续 CI 凭据处理。
   **不执行 unpublish**（72h 策略 + 可能打断依赖）。

## 6. 版本

`package.json` → `0.3.0`（新增 `loop/context/facts/stats` CLI 与 4 个 skill，向后兼容）。
`src/version.mjs` 从 `package.json` 读取，无需改。

## 7. 验收判据（AC）

- **AC-1** `node scripts/check-sensitive.mjs` 退出 0；对注入的合成样本（临时 git 仓库）退出 1 且只报 `file:line:rule`。
- **AC-2** `node --test test/sensitive.test.mjs` 通过：命中/不误报/自身源码不触发/`--staged` 与 `--json`。
- **AC-3** `node --test test/*.test.mjs` 失败 0；`node scripts/migrate-skillpack.mjs --check` 退出 0。
- **AC-4** `node bin/shipgate.mjs spec check` 退出 0，含本 CHG。
- **AC-5** 当前树扫描 0 命中（含 `tasks/` 历史契约），无 `shpc_`/真实家目录/私有卷/本机开发盘路径。
- **AC-6** `scripts/migrate-skillpack.mjs --apply` 未给 `--src` 时退出 2 并打印用法；`--check` 仍退出 0。
- **AC-7** 脱敏历史 `--all-history` 0 命中；`git log --format='%ae'` 无个人邮箱。
- **AC-8** 远端 `main` 为脱敏历史；旧 tag 已删；`v0.3.0` 发布成功且 `npm view shipgate-cli version` = 0.3.0。
- **AC-9** `node bin/shipgate.mjs quality .` 无 error 级发现。

## 8. 回滚

- 代码/文档：`git checkout <bundle> -- .` 或从备份 bundle 恢复；删除 `scripts/check-sensitive.mjs`、`test/sensitive.test.mjs` 与本 CHG 目录。
- 远端：用备份 bundle `git push --force origin main` 与 `git push --tags --force` 恢复旧历史（在确认授权后）。
- 发布：`npm deprecate shipgate-cli@0.3.0 "回滚中"`；不删除已发布版本。
