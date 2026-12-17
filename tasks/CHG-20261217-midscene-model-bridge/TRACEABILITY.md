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

## 二、里程碑台账（按实测回填）

| M | 主题 | Commit SHA | 证据路径 | 状态 |
|---|---|---|---|---|
| M0 | 用户批准契约基准提交（SPEC `approved` / `approved_by: user`） | `afecac8` | `SPEC.md` | done |
| M1 | 模型网关自动桥接核心 (`midscene-bridge.mjs` + `cfg.mjs`) | `16890ae` | `evidence/M1-verification.md` | done |
| M2 | `shipgate midscene` 命令 + `doctor`/`engines` + `--version` + `puppeteer` 自愈 | `ff60b06` | `evidence/M2-verification.md` | done |
| M3 | `v6` 托管区块（6968B ≤ 7044B）+ 技能 + 文档 + 发布一致性校验 | `af9e020` | `evidence/M3-verification.md` | done |
| M4 | 全量过闸 + 发版 `0.6.1` + CI & npm 正式包核验 | `f83309a`（升版发版） | `evidence/M4-verification.md` | done |
| M5 | 本机部署 `0.6.1` + `bridge`/`verify`/`doctor`/`--version` 端到端实测 | 无单独代码提交（本机实测记录） | `evidence/M5-verification.md` | done |
| M6 | 回填 `TRACEABILITY.md` + 终提交 + 最终 CI 全绿 | 本文件所在终提交（见验收回执） | `evidence/M6-verification.md` | done |

---

## 三、验收执行记录（实测回填）

| AC | 验证命令 / 场景 | 实测结果（严格脱敏） | 时间 |
|---|---|---|---|
| AC-1 | `node --test test/midscene-bridge.test.mjs` | `EXIT=0`（与 `core.test.mjs` 合跑：tests 25 / pass 23 / fail 0 / skipped 2）；12 条用例覆盖 9 种来源、活跃智能体优先、family 推导、协议保护与零泄密 | 2026-12-17 |
| AC-2 | `node --test test/midscene-cli.test.mjs` | `EXIT=0`，7/7 通过：`--version` 裸版本、`midscene --help`、`bridge --json` 命中 `pi` 且无密钥明文、空白 HOME `bridge` exit 3、`parseMidsceneArgs` 参数保留、`midscene web --help` stub 透传、`doctor --json` 桥接感知 | 2026-12-17 |
| AC-3 | `node --test test/midscene.test.mjs` | `EXIT=0`，10/10 通过（既有 8 条 + puppeteer 自愈 2 条） | 2026-12-17 |
| AC-4 | `node --test test/inject.test.mjs`（`v6` + `≤ 7044B`） | `EXIT=0`；区块版本 `v6`，含 `shipgate midscene` 等全部断言；渲染字节 `6968 ≤ 7044` | 2026-12-17 |
| AC-5 | `node --test test/harness-coverage.test.mjs` | `EXIT=0`；33 个 skill 格式、`DEFAULT_BLOCK_ROOM` 守门与离线沙箱回归全绿 | 2026-12-17 |
| AC-6 | `migrate-skillpack --check` + `check-release-consistency` + `release-consistency.test` | `migrate-skillpack`: `EXIT=0`，33 个（27 full-dev + 6 shipgate）；`check-release-consistency`: `EXIT=0`（已把 `src/lib/midscene-bridge.mjs` 与 `src/commands/midscene.mjs` 加入包体白名单）；`release-consistency.test.mjs`: 5/5 通过 | 2026-12-17 |
| AC-7 | `node --test "test/*.test.mjs"` + 干净空 `HOME` 隔离回归 | 全量 `EXIT=0`，tests 238 / pass 234 / fail 0 / skipped 4（Windows 平台跳过项）；干净空 HOME 跑 `midscene-bridge`/`midscene-cli`/`midscene`/`harness-coverage` 37/37 通过，临时目录已清理 | 2026-12-17 |
| AC-8 | `node scripts/check-sensitive.mjs` & `--history` | 工作区 `EXIT=0`，316 files，0 命中；`--history` `EXIT=0`，38 commits，0 命中（M6 终提交前；推送后复扫见验收回执） | 2026-12-17 |
| AC-9 | `spec check` + `quality .` + `security .` | `spec check`: `EXIT=0`，28 个契约成立；`quality .`: `EXIT=0`，score 89 ≥ 80，0 error；`security .`: `EXIT=0`，扫描 316 文件，0 error（npm audit 未完成提示为非阻断） | 2026-12-17 |
| AC-10 | GitHub Actions `ci.yml`（`0.6.1` on `main`） | run `49962535146`（`main` @ `f83309a`）：`completed / success`；`verify (20)`、`verify (22)`、`verify (24)`、`quality` 全部 success | 2026-12-17 |
| AC-11 | GitHub Actions `release.yml`（`v0.6.1`）+ `npm view` + tarball 核验 | run `49962649796`（tag `v0.6.1` @ `f83309a`）：`completed / success`；`verify`、`publish` 全部 success；`npm view shipgate-cli@0.6.1 version dist.shasum` → `0.6.1` / `1dde210d0c02c325c27ee1f5714e888297d75e0f`；tarball 173 files，含 `src/lib/midscene-bridge.mjs`、`src/commands/midscene.mjs` 等必含文件，`tasks/`/`.aislop/`/`cache/`/`shipgate/` 均 0，临时目录已清理 | 2026-12-17 |
| AC-12 | 本机 `shipgate --version` == `0.6.1` | `shipgate --version` 精确输出 `0.6.1`，`EXIT=0`（`-v` 同样 `0.6.1`），不再打印帮助文本 | 2026-12-17 |
| AC-13 | 本机 `shipgate install --yes` + `doctor` + `status --strict` + `engines status --strict` | `npm i -g shipgate-cli@0.6.1` 与 `install --yes` 均 `EXIT=0`；15 个受管 harness 刷至 `v6` + 33/33 skills；`doctor` `EXIT=0`（15/15 一致，aislop 0.23.0、midscene 1.20.1、midscene-skills 6）；`status --strict` `EXIT=0`；`engines status --strict` `EXIT=0`（必选引擎严格门禁通过）；`GEMINI.md` = 22,995 字节 < 24,000，无 `RULE_BLOCK_TRUNCATED`；`policy` `EXIT=0`，`pi`/`dsh` 均 `installed / bypass / 0` | 2026-12-17 |
| AC-14 | 本机 `doctor` 与 `midscene bridge --json` 桥接就绪且 0 密钥明文 | `doctor` 显示 `✔ Midscene 模型配置：自动桥接自 dsh（family=deepseek）→ 用 shipgate midscene <cmd> 免配置直调`；`bridge --json` `EXIT=0`，`ok: true`、`source: 'dsh'`、`modelFamily: 'deepseek'`、`hasApiKey: true`，顶层无 `_apiKey`/`apiKey` 字段且 stdout/stderr 无密钥明文；`candidatesTried` 含 `midscene-env, shipgate-config, process-env, dsh` | 2026-12-17 |
| AC-15 | 本机 `midscene web --help` + `midscene verify` | `shipgate midscene web --help` `EXIT=0`（透传 `midscene-web v1.20.1` 帮助）；`shipgate midscene cli --version` `EXIT=0`（`1.20.1`）；`shipgate midscene verify` `EXIT=0`：4 项真实检查全部 PASS——`planning` Text response PASS（1164ms）、`insight` Image understanding PASS（5507ms）、`locate` AI locate PASS（2565ms）、`default` Text response PASS（1315ms）；`Checks: 4 passed, 0 failed`、`✅ Model verify passed.`（端点/密钥不入证据） | 2026-12-17 |
| AC-16 | 回填 `TRACEABILITY.md` + 0 敏感命中 + 最终 `ci.yml` 全绿 | `TRACEABILITY.md` 已按实测回填；终提交前 `check-sensitive.mjs` 0 命中、`spec check` 通过；终提交推送后最终 `ci.yml` 结论见验收回执 | 2026-12-17 |

---

## 四、发布与本机验收摘要（M4 & M5）

| 项 | 实测记录（脱敏） |
|---|---|
| 升版提交 & 标签 | `f83309a`（`chore(release): ShipGate 0.6.1 — Midscene 模型网关自动桥接、--version 修复与 puppeteer 自愈`）· tag `v0.6.1` |
| GitHub Actions `ci` run ID & 结果 | `49962535146` · `completed / success`（`verify (20)`、`verify (22)`、`verify (24)`、`quality` 全 success） |
| GitHub Actions `release` run ID & 结果 | `49962649796` · `completed / success`（`verify`、`publish` 全 success，`npm publish` 输出 `+ shipgate-cli@0.6.1`） |
| npm `shipgate-cli@0.6.1` shasum | `1dde210d0c02c325c27ee1f5714e888297d75e0f`（`npm view shipgate-cli@0.6.1 version dist.shasum --registry https://registry.npmjs.org`） |
| 本机 `shipgate --version` | `0.6.1`（`EXIT=0`，精确裸版本号） |
| 本机 `shipgate midscene bridge` 择优结论 | 自动桥接命中 `source: dsh`，`modelFamily: deepseek`，`hasApiKey: true`，`visionCapable: true`，协议默认 `openai-chat`；密钥仅内存注入，未落盘未打印 |
| 本机 `shipgate doctor` 受管 harness 数与区块版本 | 15 个受管 harness 全部产物一致，注入区块 `v6`，33/33 skills；模型配置显示自动桥接 ✔（不再报缺失环境变量） |
| 本机 Antigravity 规则文件字节数（< 24,000） | `~/.gemini/GEMINI.md` = 22,995 字节（含 `shipgate:begin v6`，无 `RULE_BLOCK_TRUNCATED`） |
| 本机 `pi` / `dsh` 硬门控策略状态 | `pi`、`dsh` 的 `enforce-rules` 均 `installed / bypass / 0`，策略真源 `bypass`（既有策略未受破坏） |
| 本机 `shipgate midscene verify` | `EXIT=0`；4 项真实检查全部 PASS（planning / insight / locate / default），4 passed / 0 failed |

### 待关注

- 本机自动桥接依赖本机编码智能体已配置的可达模型网关；若该网关离线或切换到不兼容 OpenAI Chat Completions 的协议，`verify` 会如实失败（可改用显式 `MIDSCENE_MODEL_*` 或 `--from` 指定来源）。
- `shipgate midscene` 输出只显示 `baseUrlHost`、模型/家族等通用诊断字段；实际网关地址、端点路径与密钥不在本文件与证据中记录。
