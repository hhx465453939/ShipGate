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
| M1 | 契约三件套立项（SPEC `approved`） | `5307c9f` | done |
| M2 | 技能文件合入 + 跨 harness 路径泛化 + Python 质量清理 | `3873b5d` | done |
| M3 | 一致性锚点 + 文档 + 离线单测 + CI 隔离回归清单 | `3873b5d` | done |
| M4 | 本地全量门禁（敏感/单测/技能包/发布一致性/spec/quality/security/pack） | 无单独代码提交（实测记录见下表） | done |
| M5 | 功能与升版提交、tag `v0.7.1`、Actions `ci` / `release`、npm、Release | `25392bd`（升版发版）· tag `v0.7.1` | done |
| M6 | 本机升级 0.7.1、全局同步验收、回填提交、最终 CI | 本文件所在回填提交（SHA 见 `git log`） | done（最终 CI 见交付回执） |

---

## 三、验收执行记录（实测回填）

| AC | 验证命令 / 场景 | 实测结果（严格脱敏） | 时间 |
|---|---|---|---|
| AC-1 | 契约三件套齐全 + `node bin/shipgate.mjs spec check` | `EXIT=0`，`30 个变更契约成立`（含本 CHG）；`SPEC.md` frontmatter 为 `change_id: CHG-20261217-github-org-security-ops`、`version: 1`、`status: approved`、`prd_ref: PRD.md`、`supersedes: null`、`approved_by: user`、`approved_at: 2026-12-17`；基础提交 `5307c9f` | 2026-12-17 |
| AC-2 | 4 文件齐全 + frontmatter/路径静态检查 + `node scripts/migrate-skillpack.mjs --check` | `EXIT=0`；`skills/github-org-security-ops/` 下 `SKILL.md`、`references/baseline-checklist.md`、`scripts/audit_github_orgs.py`、`scripts/harden_github_org.py` 齐全；`SKILL.md` `name: github-org-security-ops`、`description` 触发词合规且 `name+description` ≤ 1024；`SKILL.md` / checklist / harden 末尾提示均已改为 `scripts/...` 相对路径并含执行位置说明，无写死的单一 harness 技能根路径；输出 `技能目录 35 个（27 full-dev + 8 shipgate）；命令 24；subagent 2`；提交 `3873b5d` | 2026-12-17 |
| AC-3 | `py_compile` + `--help` + `evaluate_org_flags`（Free / `business_plus` / 默认权限 P0）+ `node --test test/github-org-security-ops.test.mjs` | `EXIT=0`，5/5 通过；两个 `.py` 均 `py_compile` 通过、`--help` 退出码 0，纯标准库、`subprocess.run` 无 `shell=True`；已删除未使用 `Optional` 导入、死变量 `non_owner_private_exposures` 与 `audit_single_org` 的未使用 `current_user` 参数，并拆分 `audit_teams` / `audit_private_repos`；实测 Free 套餐该 Enterprise 专属字段不进入 `p1` 而进入 `plan_notes`，`business_plus` / `enterprise` 套餐进入 `p1`，`default_repository_permission` 为 `read` / `write` / `admin` 时 `p0` 均命中 | 2026-12-17 |
| AC-4 | `node --test test/inject.test.mjs test/harness-coverage.test.mjs` + `node scripts/check-release-consistency.mjs` + 区块字节测量 | `EXIT=0`；区块版本 `v8`，含 `github-org-security-ops` 与 `35 个开发 skill`；LF 渲染字节 `7445 ≤ 7544`（`DEFAULT_BLOCK_ROOM=7800`），新增阶段表行 `72B ≤ 80B`；`migrate-skillpack` 的 `SKIP_SKILLS`、`PACK_REQUIRED` 3 个新文件、`test/inject.test.mjs`、`package.json`（35 dev skills）、双语 README 4 条声明 + Quality & Security 行、`docs/ARCHITECTURE.md`（28+7）、`ci.yml` 离线隔离清单均已同步；`check-release-consistency` `EXIT=0`（技能目录 35 个） | 2026-12-17 |
| AC-5 | `node --test test/*.test.mjs` + `node scripts/check-sensitive.mjs`（工作区与历史）+ CI 隔离清单核对 | 全量单测 `EXIT=0`：tests 258 / pass 254 / fail 0 / skipped 4（Windows 平台既有跳过项）；敏感扫描 `EXIT=0`：345 files 0 命中、`--history` 47 commits 0 命中，`npm run sensitive:check` `EXIT=0`；`ci.yml` 离线隔离回归清单已包含 `test/github-org-security-ops.test.mjs` | 2026-12-17 |
| AC-6 | `node bin/shipgate.mjs quality .` + `node bin/shipgate.mjs security .` + `npm pack --dry-run` 清单核对 | `quality .` `EXIT=0`：score 87 ≥ 80，无 error；`security .` `EXIT=0`：345 文件 0 error（npm audit 未完成提示为非阻断）；`npm pack --dry-run` `EXIT=0`：183 files，包含 `skills/github-org-security-ops/` 全部 4 个文件，`tasks/`、`.aislop/`、`cache/`、`shipgate/` 命中 0 | 2026-12-17 |
| AC-7 | `git push origin main` + tag `v0.7.1` + `gh run watch`（`ci` / `release`）+ `npm view shipgate-cli@0.7.1 version` + `gh release create` | 提交 `5307c9f` / `3873b5d` / `25392bd`（tag `v0.7.1` 指向 `25392bd`）；`ci` run `50068962118`：`completed / success`（`quality`、`verify (20)`、`verify (22)`、`verify (24)` 全部 success）；`release` run `50068998031`：`completed / success`（`verify`、`publish` 全部 success，publish 日志输出 183 files 与 `+ shipgate-cli@0.7.1`）；`npm view shipgate-cli@0.7.1 version` 返回 `0.7.1`；GitHub Release 已创建：`https://github.com/hhx465453939/ShipGate/releases/tag/v0.7.1`（非 draft / 非 prerelease） | 2026-12-17 |
| AC-8 | 本机 `shipgate --version` / `doctor` / `GEMINI.md` 字节 / `fleet-inventory.mjs` / 只读审计冒烟 / `TRACEABILITY.md` 回填提交 / 最终 `ci` | 本机全局 CLI 升级 `npm i -g shipgate-cli@0.7.1` 后 `shipgate --version` = `0.7.1`；先移除手工 Junction `~/.zcode/skills/github-org-security-ops`（移除后目标 `~/.claude/skills/github-org-security-ops` 完好），再 `shipgate install --yes` `EXIT=0`，各受管 harness 均 `skills 1 个（共 35 个可分发）`、注入区块更新为 v8、policy 同步 `pi/dsh bypass`；`shipgate doctor` `EXIT=0`：附 `ShipGate 0.7.1 · 可分发 skill 35 个`，`15 个 harness 的产物与 manifest 一致`（受管 harness 全部 35/35 + v8，`gemini` 未安装 0/35 但共享注入文件为 v8）；`~/.gemini/GEMINI.md` = `23,472` 字节 < 24,000；`fleet-inventory.mjs` `EXIT=0`：19/20 已装、规则可见 17/18、skill 可见 18/18，受管 agent 全部显示 `受管 0.7.1（35 个 skill）`，隐患 `error 0 / warn 1 / info 3`（唯一 warn 为既有未接入 `roo-code` 的 `SHIPGATE_NOT_VISIBLE`，无新增）；逐文件核对 14 份注入规则文件均为 `shipgate:begin v8` 且含 `35 个开发 skill`；`~/.zcode/skills/github-org-security-ops` 已是真实目录非符号链接；只读审计冒烟（组织名脱敏）`--org <ORG>` `EXIT=0`，`PASS`（P0=0、P1=0、P2=1）；本表回填后显式提交推送，最终 `ci` 结果见交付回执 | 2026-12-17 |

---

## 四、发布与本机验收摘要

| 项 | 实测记录（脱敏） |
|---|---|
| 契约提交 SHA | `5307c9f`（`docs(chg): 新建立项契约 ...`） |
| 功能提交 SHA | `3873b5d`（`feat(skills): 新增 github-org-security-ops 技能与托管区块 v8`） |
| 升版提交 SHA / tag | `25392bd`（`chore(release): ShipGate 0.7.1 ...`）· tag `v0.7.1` |
| GitHub Actions `ci` run ID & 结果 | `50068962118` · `completed / success`（quality + verify 20/22/24 全 success） |
| GitHub Actions `release` run ID & 结果 | `50068998031` · `completed / success`（verify、publish 全 success；183 files `+ shipgate-cli@0.7.1`） |
| GitHub Release URL | `https://github.com/hhx465453939/ShipGate/releases/tag/v0.7.1`（正式发布，非 draft/prerelease） |
| npm `shipgate-cli@0.7.1` 核验 | `npm view shipgate-cli@0.7.1 version` → `0.7.1`（首次查询有发布传播延迟，后续轮询确认） |
| 本机 `shipgate --version` | `0.7.1`（`npm i -g shipgate-cli@0.7.1`，changed 1 package） |
| 本机 `shipgate doctor` | `EXIT=0`；`ShipGate 0.7.1 · 可分发 skill 35 个`；`15 个 harness 的产物与 manifest 一致`；受管 harness 全部 `35/35` skills + `v8`（qwen 仅注入区块 / workbuddy 仅 skills，语义不变） |
| 本机 `~/.gemini/GEMINI.md` 字节数 | `23,472` 字节（< 24,000），含 `shipgate:begin v8` 与 `35 个开发 skill` |
| 本机 `fleet-inventory.mjs` 摘要 | `EXIT=0`；`已装 19 / 表内 20；规则 17/18，skill 18/18`；15 个受管 harness 全部 `受管 0.7.1（35 个 skill）`；`隐患 error 0 / warn 1 / info 3`（warn 为既有 `roo-code SHIPGATE_NOT_VISIBLE`） |
| 注入区块版本抽查 | 14/14 份受管规则文件均含 `shipgate:begin v8` + `35 个开发 skill`（claude / pi / dsh / codex / GEMINI / cursor / kimi / zcode / kiro / trae / qoder / cline / codebuddy / qwen） |
| 手工临时联接清理 | 已确认 `~/.zcode/skills/github-org-security-ops` 原为指向 `~/.claude/skills/github-org-security-ops` 的 Junction；移除链接后 `install --yes` 分发为真实技能目录（非 symlink） |
| 本机只读审计冒烟 | `python ~/.claude/skills/github-org-security-ops/scripts/audit_github_orgs.py --org <ORG>` `EXIT=0`，汇总行状态 `PASS`（P0=0、P1=0、P2=1；组织名脱敏） |
| 最终回填提交 SHA / 最终 `ci` | 回填提交为本文件所在提交（SHA 见 `git log`）；推送后最终 `ci` 结果见交付回执 |

---

## 五、待关注

- `fleet-inventory.mjs` 的 1 条 warn 为既有未接入 `roo-code` 的 `SHIPGATE_NOT_VISIBLE`，不在本 CHG 范围；info 为共享技能根/链接提示，均为既有状态。
- 本机未安装 Gemini CLI（doctor 中 `gemini no 0/35`），Antigravity 规则文件 `~/.gemini/GEMINI.md` 已刷新为 v8 且 `< 24,000B`。
- npm 发布后存在短暂传播延迟，`npm view shipgate-cli@0.7.1 version` 在窗口内最终返回 `0.7.1`；如遇失败可重试查询。
- `release.yml` 的 publish 日志提示已检测到 `NPM_TOKEN` 但 npm 优先使用 OIDC（与既有工作流一致，非阻断）。
