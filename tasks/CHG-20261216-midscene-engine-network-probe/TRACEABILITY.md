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
| M0 | 用户批准契约基准提交（SPEC `approved` / `approved_by: user`） | `9a41006` | `SPEC.md` | done |
| M1 | 共享本地网络环境探测 + `cfg.mjs` | `dbd60d3` | `evidence/M1-verification.md` | done |
| M2 | Midscene 引擎管理器 + `cbh`/`engines`/`exec` | `e72c811` | `evidence/M2-verification.md` | done |
| M3 | CLI 命令 + `install` 默认必选部署 + `doctor`/`update` | `1b469a9` | `evidence/M3-verification.md` | done |
| M4 | `shipgate-midscene` 路由技能 + 关联技能 + `migrate-skillpack` | `3569108` | `evidence/M4-verification.md` | done |
| M5 | 托管区块 `v5`（6909B ≤ 7044B）+ `test/inject.test.mjs` 迁移 | `2731b35` | `evidence/M5-verification.md` | done |
| M6 | 双语 README + `docs/*` + `AGENTS.md` + `package.json` 描述 | `ef43a67` | `evidence/M6-verification.md` | done |
| M7 | `check-release-consistency.mjs` + `ci.yml`/`release.yml` 对齐 | `63573bf` | `evidence/M7-verification.md` | done |
| M8 | 全量过闸 + 发版 `0.6.0` + CI & npm 正式包核验 | `bfd319b`（升版发版）；`7476768`（`--history` 别名门禁修复）；`12a7004`（M8 证据提交） | `evidence/M8-verification.md` | done |
| M9 | 本机部署 `0.6.0` + 框架内 Midscene 端到端实测 + 终提交 | 本文件所在终提交（含 `evidence/M9-verification.md`，见验收回执） | `evidence/M9-verification.md` | done |

---

## 三、验收执行记录（实测回填）

| AC | 验证命令 / 场景 | 实测结果（脱敏） | 时间 |
|---|---|---|---|
| AC-1 | `node --test test/network.test.mjs` | `EXIT=0`；覆盖代理变量名脱敏、直连优先、镜像优先、npm 镜像置顶、env/cfg 强制覆盖、显式候选置顶、全离线兜底链与 `probeEndpoint` 5xx/异常降级 | 2026-12-17 |
| AC-2 | `node --test test/midscene.test.mjs` | `EXIT=0`；覆盖托管目录校验与技能计数、镜像克隆原子落盘/原生兜底/脏目录拒绝/无 git 早退、`@midscene/web` & `@midscene/cli` 镜像安装与浏览器下载控制、Node 兼容、模型变量不泄密、上游更新检测 | 2026-12-17 |
| AC-3 | `node --test test/engines.test.mjs` | `EXIT=0`；既有 8 条 `cbh` 用例全部保持通过，新增 `buildGithubCandidates`（`network` mirror）与 `installCbhCli`（PyPI mirror）用例通过 | 2026-12-17 |
| AC-4 | `node --test test/engines-cli.test.mjs` | `EXIT=0`，6/6 通过：`engines probe --json`（mirror 策略）、`engines status --json`（含 `engines.midscene`/`midsceneSource`/`midsceneEnv`）、`status --strict` 缺必选引擎 exit 3、非法目标 exit 2、`install --dry-run` 计划、`--skip-midscene` 跳过 | 2026-12-17 |
| AC-5 | `node scripts/migrate-skillpack.mjs --check` | `EXIT=0`，`技能目录 33 个（27 full-dev + 6 shipgate）；命令 24；subagent 2`，`✔ 迁移体检通过` | 2026-12-17 |
| AC-6 | `node --test test/inject.test.mjs` | `EXIT=0`；区块版本 `v5`；含 `web-infra-dev/midscene`、`web-infra-dev/midscene-skills`、`shipgate engines probe`、`shipgate engines install midscene`、`shipgate-midscene`、`midscene-skills` 及既有 `aislop`/`cbh` 全部断言；渲染字节 `6909 ≤ 7044` | 2026-12-17 |
| AC-7 | `node --test test/harness-coverage.test.mjs` | `EXIT=0`；33 个 skill 的 Kiro/Roo Code 最严 frontmatter 校验、`DEFAULT_BLOCK_ROOM` 字节守门与离线沙箱 `install`/`doctor` 回归全绿 | 2026-12-17 |
| AC-8 | `node scripts/check-release-consistency.mjs` & `node --test test/release-consistency.test.mjs` | 脚本 `EXIT=0`（技能目录 33 个）；测试 4/4 通过（含模板技能数写错 32 时判红）；`ci.yml`/`release.yml` 九项门禁对齐、YAML 解析通过 | 2026-12-17 |
| AC-9 | `node --test "test/*.test.mjs"` + 干净空 `HOME` 隔离回归 | 全量 `EXIT=0`，tests 216 / pass 212 / fail 0 / skipped 4（Windows 平台跳过项）；空 `HOME` 下 `engines`/`midscene`/`network`/`harness-coverage` 34/34 通过，临时目录已清理 | 2026-12-17 |
| AC-10 | `node scripts/check-sensitive.mjs` & `--history` | 工作区 `EXIT=0`，301 files，0 命中；`--history` 支持后 `EXIT=0`，31 commits，0 命中 | 2026-12-17 |
| AC-11 | `node bin/shipgate.mjs spec check` | `EXIT=0`，27 个变更契约成立（含本 CHG） | 2026-12-17 |
| AC-12 | `node bin/shipgate.mjs quality .` & `security .` | `quality`: `EXIT=0`，score 90 ≥ 80，0 error；`security`: `EXIT=0`，扫描 300 文件，0 error（npm audit 未完成等为非阻断提示） | 2026-12-17 |
| AC-13 | GitHub Actions `ci.yml`（`0.6.0` on `main` @ `bfd319b`） | run `49954372115`：`completed / success`；`verify (20)`、`verify (22)`、`verify (24)`、`quality` 全部 success | 2026-12-17 |
| AC-14 | GitHub Actions `release.yml`（`v0.6.0`）+ npm view + tarball 核验 | run `49954559586`：`completed / success`；`verify`、`publish` 全部 success；`npm view shipgate-cli@0.6.0 version dist.shasum` → `0.6.0` / `78b011efd24867522116c04425e72a0ca630cdc5`；tarball 171 files，必含 4 文件存在、`tasks/`/`.aislop/`/`cache/`/`shipgate/` 均 0 | 2026-12-17 |
| AC-15 | 本机 `npm i -g shipgate-cli@0.6.0 --registry https://registry.npmjs.org` + 版本 + `shipgate engines probe` | 安装 `EXIT=0`；`shipgate -v` 输出 `0.6.0`；`shipgate --version` `EXIT=0` 并打印帮助头部 `shipgate 0.6.0`（既有 `parseArgs` 行为，精确版本用 `-v`）；`engines probe`/`--json` 均 `EXIT=0`，模式 `auto` 无代理，GitHub/npm/PyPI 三组策略均为 `direct`（直连 560/496/930ms vs 最快镜像 524/157/225ms） | 2026-12-17 |
| AC-16 | 本机 `shipgate install --yes` + `doctor` + `status --strict` + `engines status --strict` | `install --yes` `EXIT=0`（15 harness 刷至 v5 + 33/33，Midscene 自动部署）；`doctor` `EXIT=0`（15/15 一致，aislop 0.23.0，midscene 1.20.1，midscene-skills 6）；`status --strict` `EXIT=0`；`engines status --strict` `EXIT=0`（必选引擎严格门禁通过）；`gates` `EXIT=0`（aislop ok / midscene ok / cbh ok）；`policy` `EXIT=0`，pi/dsh `installed / bypass / 0`（既有策略未破坏）；Antigravity `GEMINI.md` 22,936 字节 < 24,000，无 `RULE_BLOCK_TRUNCATED` | 2026-12-17 |
| AC-17 | 本机 `midscene-web --help` + `midscene --version` + `midscene --help` + 技能落盘核验 | 三条命令均 `EXIT=0`（`midscene-web` v1.20.1；`midscene --version` → `1.20.1`；`midscene --help` 正常）；`~/.config/shipgate/engines/midscene-skills/skills/browser/SKILL.md` 存在；技能目录 6 个（`android-automation`、`browser`、`computer-automation`、`harmony-automation`、`ios-automation`、`vitest-midscene-e2e`）；`shipgate-midscene/SKILL.md` 在 `~/.claude/skills`、`~/.gemini/config/skills`、`~/.zcode/skills`、`~/.agents/skills` 均已落盘。注：首次 `midscene --version/--help` 因本机全局 npm 将 `puppeteer` 嵌套在 `@midscene/cli` 下而失败，按 `evidence/M9-verification.md` §3.1 处置后全部通过 | 2026-12-17 |
| AC-18 | 回填 `TRACEABILITY.md` + `check-sensitive.mjs` 0 命中 + 最终 `ci.yml` 全绿 | 本文件已按实测回填；提交前 `check-sensitive.mjs` 0 命中、`spec check` 通过；M9 终提交推送后最终 `ci.yml` 结论见验收回执 | 2026-12-17 |

---

## 四、发布与本机端到端部署摘要（M8 & M9）

| 项 | 实测记录（脱敏） |
|---|---|
| 升版提交 & 标签 | `bfd319b`（`chore(release): ShipGate 0.6.0 — 嵌入 Midscene 必选引擎与本地网络探测`）· tag `v0.6.0` |
| GitHub Actions `ci` run ID & 结果 | `49954372115` · `completed / success`（`verify (20)`、`verify (22)`、`verify (24)`、`quality` 全 success） |
| GitHub Actions `release` run ID & 结果 | `49954559586` · `completed / success`（`verify`、`publish` 全 success，`npm publish --access public` 输出 `+ shipgate-cli@0.6.0`） |
| npm `shipgate-cli@0.6.0` shasum | `78b011efd24867522116c04425e72a0ca630cdc5`（`npm view shipgate-cli@0.6.0 version dist.shasum --registry https://registry.npmjs.org`） |
| 本机 `shipgate engines probe` 择优结论 | 模式 `auto`，未检测到代理；GitHub=`direct`、npm=`direct`、PyPI=`direct`（直连 560/496/930ms，最快镜像 524/157/225ms；按 `DIRECT_FAST_MS=1500` 与 1.5x 规则选直连并保留全部镜像兜底） |
| 本机 `shipgate doctor` 受管 harness 数与区块版本 | 15 个受管 harness 全部产物一致（`claude`、`pi`、`dsh`、`codex`、`cursor`、`kimi`、`antigravity`、`zcode`、`qwen`、`kiro`、`trae`、`qoder`、`cline`、`codebuddy`、`workbuddy`；`gemini` 未探测到），注入区块 `v5`，33/33 skills（qwen 仅注入、workbuddy 仅 skills） |
| 本机 Antigravity 规则文件字节数（< 24,000） | `~/.gemini/GEMINI.md` = 22,936 字节（含 `shipgate:begin v5`，无 `RULE_BLOCK_TRUNCATED`） |
| 本机 `pi` / `dsh` 硬门控策略状态 | `policy` 策略真源 `bypass`（不过期）/ 0 条受保护；`pi` 与 `dsh` 的 `enforce-rules` 均 `installed / bypass / 0`（既有策略未受破坏） |
| 本机 Midscene CLI 版本与 `midscene-skills` 技能列表 | `midscene-web` v1.20.1、`midscene` 1.20.1（`@midscene/web` & `@midscene/cli` 均 1.20.1）；`midscene-skills` 6 个技能：`android-automation`、`browser`、`computer-automation`、`harmony-automation`、`ios-automation`、`vitest-midscene-e2e`；`browser/SKILL.md` 存在；受管 harness 均已落盘 `shipgate-midscene/SKILL.md` |

### 待主人关注

- `MIDSCENE_MODEL_API_KEY`、`MIDSCENE_MODEL_NAME`、`MIDSCENE_MODEL_BASE_URL`、`MIDSCENE_MODEL_FAMILY` 当前均未配置（部署与 CLI 冒烟不受影响；配置后才能跑真实 AI 视觉断言）。
- `shipgate --version` 目前打印帮助头部（内含 `shipgate 0.6.0`），精确版本用 `shipgate -v`；是否通过 `0.6.1` 修复 `parseArgs` 的 `--version` 分支待定。
- 本机全局 npm 的 puppeteer 嵌套布局问题已通过全局安装 `puppeteer@24.43.1` 解决；未来若重置全局 npm 包需留意（是否让 ShipGate 自动自愈待定）。
- Claude-BugHunter 上游有新提交（`de18e364 → 8107feba`），与本 CHG 无关，需要时运行 `shipgate engines update cbh`。
