# M4 验证记录 — 全量过闸 + 0.7.0 发布 + CI/release/npm 核验

- 提交：`19649f1`（`chore(release): ShipGate 0.7.0 — 前端参考库可选部署与 shipgate kits`）
- 标签：`v0.7.0`

## 本地全量门禁

| 检查 | 命令 | 结果 |
|---|---|---|
| 全量单测 | `node --test test/*.test.mjs` | `EXIT=0`，tests 253 / pass 249 / fail 0 / skipped 4（Windows 平台跳过项） |
| 干净 HOME 离线隔离回归（本地） | `HOME=<empty> USERPROFILE=<empty> node --test test/engines.test.mjs test/midscene.test.mjs test/network.test.mjs test/harness-coverage.test.mjs test/frontend-kit.test.mjs test/frontend-kit-cli.test.mjs` | `EXIT=0`，tests 51 / pass 51 / fail 0 |
| 技能包体检 | `node scripts/migrate-skillpack.mjs --check` | `EXIT=0`，34 个（27 full-dev + 7 shipgate） |
| 发布一致性 | `node scripts/check-release-consistency.mjs` | `EXIT=0`，`发布一致性检查通过（技能目录 34 个）`（含 `npm pack --dry-run` 校验） |
| 敏感扫描（工作区） | `node scripts/check-sensitive.mjs` | `EXIT=0`，327 files，0 命中 |
| 敏感扫描（历史） | `node scripts/check-sensitive.mjs --history` | `EXIT=0`，45 commits，0 命中 |
| 契约闸 | `node bin/shipgate.mjs spec check` | `EXIT=0`，29 个变更契约成立（含 `CHG-20261217-frontend-kit`） |
| 质量闸 | `node bin/shipgate.mjs quality .` | `EXIT=0`，score 88 ≥ 80，无 error 级发现 |
| 安全闸 | `node bin/shipgate.mjs security .` | `EXIT=0`，本地静态安全审计通过（secrets + aislop-security，扫描 327 文件，0 error；`npm audit` 未完成提示为非阻断） |

## GitHub Actions

| 工作流 | run ID | 触发/提交 | 结果 |
|---|---|---|---|
| `ci.yml` | `50012970591` | push `main` @ `19649f1` | `completed / success`；jobs：`quality`、`verify (20)`、`verify (22)`、`verify (24)` 全部 `success` |
| `release.yml` | `50012978095` | push tag `v0.7.0` @ `19649f1` | `completed / success`；jobs：`verify`、`publish` 全部 `success` |

## npm 正式包核验

- `npm view shipgate-cli@0.7.0 version dist.shasum --registry https://registry.npmjs.org`
  → `version = '0.7.0'`，`dist.shasum = '1978858b95a78c9bafa41c59c04f989c7c873020'`
- `npm pack shipgate-cli@0.7.0` tarball：179 files；必含 `src/lib/frontend-kit.mjs`、`src/commands/kits.mjs`、`skills/shipgate-frontend-kit/SKILL.md`、`skills/shipgate-frontend-kit/references/material-links.md`；`tasks/`、`.aislop/`、`cache/`、`shipgate/` 0 个。
- 临时打包检查目录已清理。
