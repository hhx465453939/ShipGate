# TRACEABILITY — 将 github-org-security-ops 纳入 ShipGate 随包技能库（v0.7.1）

对应 CHG：`CHG-20261217-github-org-security-ops` ｜ SPEC v1（approved，`approved_by: user`，`approved_at: 2026-12-17`）｜ 目标版本 `shipgate-cli@0.7.1`

---

## 一、需求 → 里程碑 → 验收映射

| Goal | 里程碑 | 对应 AC |
|---|---|---|
| G1 随包技能入库（35 个） | M2, M3 | AC-2, AC-4 |
| G2 跨 16 harness 路径泛化 | M2 | AC-2 |
| G3 Python 质量清理与套餐感知单测 | M2, M3 | AC-3, AC-5 |
| G4 一致性锚点与文档同步（v8 / 35） | M3, M4 | AC-1, AC-4, AC-6 |
| G5 0.7.1 发布、CI 全绿、本机升级与回填 | M4, M5, M6 | AC-6, AC-7, AC-8 |

---

## 二、里程碑台账（实测回填）

| M | 主题 | Commit SHA | 状态 |
|---|---|---|---|
| M1 | 契约三件套立项（SPEC `approved`） | 待回填 | 进行中 |
| M2 | 技能文件合入 + 跨 harness 路径泛化 + Python 质量清理 | 待回填 | 待执行 |
| M3 | 一致性锚点 + 文档 + 离线单测 + CI 隔离回归清单 | 待回填 | 待执行 |
| M4 | 本地全量门禁（敏感/单测/技能包/发布一致性/spec/quality/security/pack） | 待回填 | 待执行 |
| M5 | 功能与升版提交、tag `v0.7.1`、Actions `ci` / `release`、npm、Release | 待回填 | 待执行 |
| M6 | 本机升级 0.7.1、全局同步验收、回填提交、最终 CI | 待回填 | 待执行 |

---

## 三、验收执行记录（实测回填）

| AC | 验证命令 / 场景 | 实测结果（严格脱敏） | 时间 |
|---|---|---|---|
| AC-1 | 契约三件套齐全 + `node bin/shipgate.mjs spec check` | 待实测回填 | — |
| AC-2 | 4 文件齐全 + frontmatter/路径静态检查 + `node scripts/migrate-skillpack.mjs --check` | 待实测回填 | — |
| AC-3 | `py_compile` + `--help` + `evaluate_org_flags`（Free / `business_plus` / 默认权限 P0）+ `node --test test/github-org-security-ops.test.mjs` | 待实测回填 | — |
| AC-4 | `node --test test/inject.test.mjs test/harness-coverage.test.mjs` + `node scripts/check-release-consistency.mjs` + 区块字节测量 | 待实测回填 | — |
| AC-5 | `node --test test/*.test.mjs` + `node scripts/check-sensitive.mjs`（工作区与历史）+ CI 隔离清单核对 | 待实测回填 | — |
| AC-6 | `node bin/shipgate.mjs quality .` + `node bin/shipgate.mjs security .` + `npm pack --dry-run` 清单核对 | 待实测回填 | — |
| AC-7 | `git push origin main` / tag `v0.7.1` + `gh run watch`（`ci` / `release`）+ `npm view shipgate-cli@0.7.1 version` + `gh release create` | 待实测回填 | — |
| AC-8 | 本机 `shipgate --version` / `doctor` / `GEMINI.md` 字节 / `fleet-inventory.mjs` / 只读审计冒烟 / `TRACEABILITY.md` 回填提交 / 最终 `ci` | 待实测回填 | — |

---

## 四、发布与本机验收摘要

| 项 | 实测记录（脱敏） |
|---|---|
| 功能提交 SHA | 待回填 |
| 升版提交 SHA / tag | 待回填 |
| GitHub Actions `ci` run ID & 结果 | 待回填 |
| GitHub Actions `release` run ID & 结果 | 待回填 |
| GitHub Release URL | 待回填 |
| npm `shipgate-cli@0.7.1` 核验 | 待回填 |
| 本机 `shipgate --version` | 待回填 |
| 本机 `shipgate doctor`（受管 harness 一致性、区块版本、技能数） | 待回填 |
| 本机 `~/.gemini/GEMINI.md` 字节数（< 24,000） | 待回填 |
| 本机 `fleet-inventory.mjs` 摘要 | 待回填 |
| 本机只读审计冒烟（`audit_github_orgs.py --org <ORG>`） | 待回填 |
| 最终回填提交 SHA / 最终 `ci` run ID & 结果 | 待回填 |

---

## 五、待关注

- 待实测后回填。
