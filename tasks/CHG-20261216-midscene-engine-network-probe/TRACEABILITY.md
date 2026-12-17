# TRACEABILITY — Midscene 必选引擎接入、本地网络环境探测与 CI/CD 发布一致性闭环

对应 CHG：`CHG-20261216-midscene-engine-network-probe` ｜ SPEC v1 ｜ 目标版本 `shipgate-cli@0.6.0`

---

## 一、需求 → 设计 → 里程碑 → 验收映射表

| US / Goal | ADR | 里程碑 | 对应验收判据 |
|---|---|---|---|
| G2 / US-1 本地网络环境前置探测 | ADR-2 | M1, M2, M3 | AC-1, AC-3, AC-4, AC-15 |
| G1 / US-2 Midscene 零源码托管嵌入与必选部署 | ADR-1, ADR-3 | M2, M3 | AC-2, AC-4, AC-16, AC-17 |
| G3 / US-4 完整引擎体检与 `--strict` 门禁 | ADR-3 | M2, M3 | AC-4, AC-16 |
| G4 / US-3, US-5 全链路技能路由与 `v5` 区块（≤7044B） | ADR-4 | M4, M5, M6 | AC-5, AC-6, AC-7 |
| G5 / US-6 CI/CD、发布检查与一致性闭环 | ADR-5 | M7, M8 | AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14 |
| G6 / US-7 本机 0.6.0 正式版部署与 Midscene 端到端实测 | ADR-1..5 | M9 | AC-15, AC-16, AC-17, AC-18 |

---

## 二、里程碑进度与独占文件台账（由执行端按实测回填）

| M | 主题 | Commit SHA | 证据路径 | 状态 |
|---|---|---|---|---|
| M1 | 共享本地网络环境探测 + `cfg.mjs` | _待填_ | `evidence/M1-verification.md` | pending |
| M2 | Midscene 引擎管理器 + `cbh`/`engines`/`exec` | _待填_ | `evidence/M2-verification.md` | pending |
| M3 | CLI 命令 + `install` 默认必选部署 + `doctor`/`update` | _待填_ | `evidence/M3-verification.md` | pending |
| M4 | `shipgate-midscene` 路由技能 + 关联技能 + `migrate-skillpack` | _待填_ | `evidence/M4-verification.md` | pending |
| M5 | 托管区块 `v5`（≤7044B）+ `test/inject.test.mjs` 迁移 | _待填_ | `evidence/M5-verification.md` | pending |
| M6 | 双语 README + `docs/*` + `AGENTS.md` + `package.json` 描述 | _待填_ | `evidence/M6-verification.md` | pending |
| M7 | `check-release-consistency.mjs` + `ci.yml`/`release.yml` 对齐 | _待填_ | `evidence/M7-verification.md` | pending |
| M8 | 全量过闸 + 发版 `0.6.0` + CI & npm 正式包核验 | _待填_ | `evidence/M8-verification.md` | pending |
| M9 | 本机部署 `0.6.0` + 框架内 Midscene 端到端实测 + 终提交 | _待填_ | `evidence/M9-verification.md` | pending |

---

## 三、验收执行记录（严禁预先勾选；须逐条填入脱敏后的实测命令结果与时间）

| AC | 验证命令 / 场景 | 实测结果（脱敏） | 时间 |
|---|---|---|---|
| AC-1 | `node --test test/network.test.mjs` | _待实测_ | — |
| AC-2 | `node --test test/midscene.test.mjs` | _待实测_ | — |
| AC-3 | `node --test test/engines.test.mjs` | _待实测_ | — |
| AC-4 | `node --test test/engines-cli.test.mjs` | _待实测_ | — |
| AC-5 | `node scripts/migrate-skillpack.mjs --check` | _待实测_ | — |
| AC-6 | `node --test test/inject.test.mjs`（含 `v5` 与字节数 ≤ 7044） | _待实测_ | — |
| AC-7 | `node --test test/harness-coverage.test.mjs` | _待实测_ | — |
| AC-8 | `node scripts/check-release-consistency.mjs` & `node --test test/release-consistency.test.mjs` | _待实测_ | — |
| AC-9 | `node --test "test/*.test.mjs"` + 干净空 `HOME` 隔离回归 | _待实测_ | — |
| AC-10 | `node scripts/check-sensitive.mjs` & `--history` | _待实测_ | — |
| AC-11 | `node bin/shipgate.mjs spec check` | _待实测_ | — |
| AC-12 | `node bin/shipgate.mjs quality .` & `node bin/shipgate.mjs security .` | _待实测_ | — |
| AC-13 | GitHub Actions `ci.yml`（`0.6.0` on `main`） | _待实测_ | — |
| AC-14 | GitHub Actions `release.yml`（`v0.6.0`）+ `npm view shipgate-cli@0.6.0` + tarball 核验 | _待实测_ | — |
| AC-15 | 本机 `npm i -g shipgate-cli@0.6.0` + `shipgate --version` + `shipgate engines probe` | _待实测_ | — |
| AC-16 | 本机 `shipgate install --yes` + `shipgate doctor` + `shipgate status --strict` + `shipgate engines status --strict` | _待实测_ | — |
| AC-17 | 本机 `midscene-web --help` + `midscene --version` + `midscene --help` + `midscene-skills`（≥6 技能）+ 受管 harness `shipgate-midscene` 落盘核验 | _待实测_ | — |
| AC-18 | 回填 `TRACEABILITY.md` + `check-sensitive.mjs` 0 命中 + 最终 `ci.yml` 全绿 | _待实测_ | — |

---

## 四、发布与本机端到端部署摘要（M8 & M9 完成后填入）

| 项 | 实测记录（严禁含本机绝对路径或敏感信息） |
|---|---|
| 升版提交 & 标签 | _待填_ |
| GitHub Actions `ci` run ID & 结果 | _待填_ |
| GitHub Actions `release` run ID & 结果 | _待填_ |
| npm `shipgate-cli@0.6.0` shasum | _待填_ |
| 本机 `shipgate engines probe` 择优结论 | _待填_ |
| 本机 `shipgate doctor` 受管 harness 数与区块版本 | _待填_ |
| 本机 Antigravity 规则文件字节数（< 24,000） | _待填_ |
| 本机 `pi` / `dsh` 硬门控策略状态 | _待填_ |
| 本机 Midscene CLI 版本与 `midscene-skills` 技能列表 | _待填_ |
