# M8 验证证据 — 全量过闸、发版 `0.6.0`、推送 `main` + `v0.6.0` 与 npm 正式包核验

- 日期：2026-12-17
- 升版提交：`bfd319b`（`chore(release): ShipGate 0.6.0 — 嵌入 Midscene 必选引擎与本地网络探测`）
- 标签：`v0.6.0`（已推送，触发 `release.yml`）
- 关联修复提交：`7476768`（`fix(sensitive): 支持 --history 作为 --all-history 别名`，因契约门禁要求 `node scripts/check-sensitive.mjs --history`，实测原脚本仅支持 `--all-history`）

## 1. 发版前本地全量门禁（全部 EXIT=0）

| 门禁 | 命令 | 实测结果（脱敏） |
|---|---|---|
| 敏感扫描（工作区） | `node scripts/check-sensitive.mjs` | `EXIT=0`，300 files，0 命中 |
| 敏感扫描（历史） | `node scripts/check-sensitive.mjs --history` | `EXIT=0`，31 commits，0 命中 |
| 全量单测 | `node --test "test/*.test.mjs"` | `EXIT=0`，tests 216 / pass 212 / fail 0 / skipped 4（Windows 平台跳过项） |
| 干净空 HOME 隔离回归 | 临时 `HOME`/`USERPROFILE` 指向一次性目录后运行 `engines`/`midscene`/`network`/`harness-coverage` 单测 | `EXIT=0`，tests 34 / pass 34 / fail 0；临时目录已删除 |
| 技能包体检 | `node scripts/migrate-skillpack.mjs --check` | `EXIT=0`，`技能目录 33 个（27 full-dev + 6 shipgate）；命令 24；subagent 2`，`✔ 迁移体检通过` |
| 发布一致性检查 | `node scripts/check-release-consistency.mjs` | `EXIT=0`，`✔ 发布一致性检查通过（技能目录 33 个）` |
| 契约闸 | `node bin/shipgate.mjs spec check` | `EXIT=0`，27 个变更契约成立 |
| 质量闸（全仓） | `node bin/shipgate.mjs quality .` | `EXIT=0`，score 90 ≥ 80，无 error 级发现 |
| 本地安全闸 | `node bin/shipgate.mjs security .` | `EXIT=0`，扫描 300 文件，0 error（附注：`package.json Dependency audit did not complete (npm audit)` 为非阻断提示） |
| 打包预检 | `npm pack --dry-run` | `EXIT=0`，`shipgate-cli-0.6.0.tgz`，171 files（本地 dry-run 哈希略，正式包以 npm 注册表为准） |

## 2. GitHub Actions 实测

| 工作流 | run ID | 触发 | 结论 | 任务结果 |
|---|---|---|---|---|
| `ci.yml` | `49954372115` | push `main` @ `bfd319b` | `completed / success` | `verify (20)`、`verify (22)`、`verify (24)`、`quality` 全部 `success` |
| `release.yml` | `49954559586` | tag `v0.6.0` @ `bfd319b` | `completed / success` | `verify`、`publish` 全部 `success` |

- `release.yml` 的 `publish` 任务实际执行了 `npm publish --access public`，日志输出 `+ shipgate-cli@0.6.0`、`Publishing to https://registry.npmjs.org/ with tag latest and public access`。
- 工作流提示：存在 `NPM_TOKEN` 时 npm 优先使用 OIDC（Trusted Publishing），token 仅兜底；`actions/checkout@v4` / `actions/setup-node@v4` 的 Node 20 弃用提示为非阻断 warning。

## 3. npm 正式包核验

- `npm view shipgate-cli@0.6.0 version dist.shasum --registry https://registry.npmjs.org`（发布后 CDN 短暂延迟，重试后成功）：
  - `version = 0.6.0`
  - `dist.shasum = 78b011efd24867522116c04425e72a0ca630cdc5`
- 在系统临时目录执行 `npm pack shipgate-cli@0.6.0 --registry https://registry.npmjs.org` 并解压核验（核验完已删除临时目录）：
  - 包体共 171 个文件；
  - 必含文件全部存在：`src/lib/network.mjs`、`src/lib/midscene.mjs`、`skills/shipgate-midscene/SKILL.md`、`templates/agents-snippet.md`；
  - 不含 `tasks/`、`.aislop/`、`cache/`、`shipgate/`（各 0 个文件）。
