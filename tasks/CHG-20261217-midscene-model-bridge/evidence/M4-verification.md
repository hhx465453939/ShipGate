# M4 验证证据 — 全量过闸、发版 `0.6.1`、推送 `main` + `v0.6.1` 与 CI / npm 正式包核验

- 日期：2026-12-17
- 升版提交：`f83309a`（`chore(release): ShipGate 0.6.1 — Midscene 模型网关自动桥接、--version 修复与 puppeteer 自愈`）
- 标签：`v0.6.1`（已推送，触发 `release.yml`）

## 1. 发版前本地全量门禁（全部 EXIT=0）

| 门禁 | 命令 | 实测结果（脱敏） |
|---|---|---|
| 敏感扫描（工作区） | `node scripts/check-sensitive.mjs` | `EXIT=0`，316 files，0 命中 |
| 敏感扫描（历史） | `node scripts/check-sensitive.mjs --history` | `EXIT=0`，38 commits，0 命中 |
| 全量单测 | `node --test "test/*.test.mjs"` | `EXIT=0`，tests 238 / pass 234 / fail 0 / skipped 4（Windows 平台跳过项） |
| 干净空 HOME 隔离回归 | 临时 `HOME`/`USERPROFILE` 指向一次性目录后运行 `midscene-bridge` / `midscene-cli` / `midscene` / `harness-coverage` 单测 | `EXIT=0`，tests 37 / pass 37 / fail 0；临时目录已删除 |
| 技能包体检 | `node scripts/migrate-skillpack.mjs --check` | `EXIT=0`，`技能目录 33 个（27 full-dev + 6 shipgate）；命令 24；subagent 2` |
| 发布一致性检查 | `node scripts/check-release-consistency.mjs` | `EXIT=0`，`✔ 发布一致性检查通过（技能目录 33 个）` |
| 契约闸 | `node bin/shipgate.mjs spec check` | `EXIT=0`，28 个变更契约成立 |
| 质量闸（全仓） | `node bin/shipgate.mjs quality .` | `EXIT=0`，score 89 ≥ 80，无 error 级发现 |
| 本地安全闸 | `node bin/shipgate.mjs security .` | `EXIT=0`，扫描 316 文件，0 error（npm audit 未完成提示为非阻断） |
| 打包预检 | `npm pack --dry-run` | `EXIT=0`，173 files |

## 2. GitHub Actions 实测

| 工作流 | run ID | 触发 | 结论 | 任务结果 |
|---|---|---|---|---|
| `ci.yml` | `49962535146` | push `main` @ `f83309a` | `completed / success` | `verify (20)`、`verify (22)`、`verify (24)`、`quality` 全部 `success` |
| `release.yml` | `49962649796` | tag `v0.6.1` @ `f83309a` | `completed / success` | `verify`、`publish` 全部 `success` |

- `release.yml` 的 `publish` 任务实际执行 `npm publish --access public`，日志输出 `+ shipgate-cli@0.6.1`、`Publishing to https://registry.npmjs.org/ with tag latest and public access`。
- 存在 `NPM_TOKEN` 时 npm 优先使用 OIDC（Trusted Publishing），token 仅兜底；Node 20 action 弃用提示为非阻断 warning。

## 3. npm 正式包核验

- `npm view shipgate-cli@0.6.1 version dist.shasum --registry https://registry.npmjs.org`（发布后 CDN 短暂延迟，重试后成功）：
  - `version = 0.6.1`
  - `dist.shasum = 1dde210d0c02c325c27ee1f5714e888297d75e0f`
- 在系统临时目录执行 `npm pack shipgate-cli@0.6.1 --registry https://registry.npmjs.org` 并解压核验（核验完已删除临时目录）：
  - 包体共 173 个文件；
  - 必含文件全部存在：`src/lib/midscene-bridge.mjs`、`src/commands/midscene.mjs`、`src/lib/midscene.mjs`、`src/lib/network.mjs`、`skills/shipgate-midscene/SKILL.md`、`templates/agents-snippet.md`；
  - 不含 `tasks/`、`.aislop/`、`cache/`、`shipgate/`（各 0 个文件）。
