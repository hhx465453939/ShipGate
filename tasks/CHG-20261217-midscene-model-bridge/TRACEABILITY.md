# TRACEABILITY — Midscene 模型网关自动桥接层与 0.6.1 自愈修复

对应 CHG：`CHG-20261217-midscene-model-bridge` ｜ SPEC v1 ｜ 目标版本 `shipgate-cli@0.6.1`

---

## 一、需求 → 里程碑 → 验收映射

| Goal / US | 里程碑 | 对应 AC |
|---|---|---|
| G1 / US-1, US-2 本地智能体模型网关自动桥接与零泄密 | M1, M2 | AC-1, AC-2, AC-14 |
| G2 / US-1 `shipgate midscene` 零配置直调与 `verify` | M2, M5 | AC-2, AC-15 |
| G3 / US-3 `doctor`/`engines status` 桥接感知与 `v6` 区块 | M2, M3, M5 | AC-2, AC-4, AC-5, AC-13, AC-14 |
| G4 / US-4 `--version` 修复与 `puppeteer` 冲突自愈 | M2, M5 | AC-2, AC-3, AC-12 |
| G5 0.6.1 CI/CD 过闸、npm 发布与本机端到端验收 | M3, M4, M5, M6 | AC-6..AC-16 |

---

## 二、里程碑台账（由执行端按实测回填）

| M | 主题 | Commit SHA | 证据路径 | 状态 |
|---|---|---|---|---|
| M1 | 模型网关自动桥接核心 (`midscene-bridge.mjs` + `cfg.mjs`) | _待填_ | `evidence/M1-verification.md` | pending |
| M2 | `shipgate midscene` 命令 + `doctor`/`engines` + `--version` + `puppeteer` 自愈 | _待填_ | `evidence/M2-verification.md` | pending |
| M3 | `v6` 托管区块（≤7044B）+ 技能 + 文档 + 发布一致性校验 | _待填_ | `evidence/M3-verification.md` | pending |
| M4 | 全量过闸 + 发版 `0.6.1` + CI & npm 正式包核验 | _待填_ | `evidence/M4-verification.md` | pending |
| M5 | 本机部署 `0.6.1` + `bridge`/`verify`/`doctor`/`--version` 端到端实测 | _待填_ | `evidence/M5-verification.md` | pending |
| M6 | 回填 `TRACEABILITY.md` + 终提交 + 最终 CI 全绿 | _待填_ | `evidence/M6-verification.md` | pending |

---

## 三、验收执行记录（严禁预先勾选；须逐条填入脱敏后的实测结果）

| AC | 验证命令 / 场景 | 实测结果（严格脱敏） | 时间 |
|---|---|---|---|
| AC-1 | `node --test test/midscene-bridge.test.mjs` | _待实测_ | — |
| AC-2 | `node --test test/midscene-cli.test.mjs` | _待实测_ | — |
| AC-3 | `node --test test/midscene.test.mjs` | _待实测_ | — |
| AC-4 | `node --test test/inject.test.mjs`（`v6` + `≤ 7044B`） | _待实测_ | — |
| AC-5 | `node --test test/harness-coverage.test.mjs` | _待实测_ | — |
| AC-6 | `migrate-skillpack --check` + `check-release-consistency` + `release-consistency.test` | _待实测_ | — |
| AC-7 | `node --test "test/*.test.mjs"` + 干净空 `HOME` 隔离回归 | _待实测_ | — |
| AC-8 | `node scripts/check-sensitive.mjs` & `--history` | _待实测_ | — |
| AC-9 | `spec check` + `quality .` + `security .` | _待实测_ | — |
| AC-10 | GitHub Actions `ci.yml`（`0.6.1` on `main`） | _待实测_ | — |
| AC-11 | GitHub Actions `release.yml`（`v0.6.1`）+ `npm view` + tarball 核验 | _待实测_ | — |
| AC-12 | 本机 `shipgate --version` == `0.6.1` | _待实测_ | — |
| AC-13 | 本机 `shipgate install --yes` + `doctor` + `status --strict` + `engines status --strict` | _待实测_ | — |
| AC-14 | 本机 `shipgate midscene bridge --json` 与 `doctor` 自动桥接无泄密 | _待实测_ | — |
| AC-15 | 本机 `shipgate midscene web --help` + `shipgate midscene verify` 实测 | _待实测_ | — |
| AC-16 | 回填 `TRACEABILITY.md` + 0 敏感命中 + 最终 `ci.yml` 全绿 | _待实测_ | — |
