# PRD — ShipGate 必选 Midscene 视觉 E2E 引擎、本地网络环境探测与发布一致性闭环

- **变更编号**：`CHG-20261216-midscene-engine-network-probe`
- **版本**：`v1`
- **日期**：`2026-12-16`

---

## 一、背景与问题

1. **前后端联调与真实 UI 验收缺位**：ShipGate 已具备契约闸（`spec`）、反 AI Slop 质量闸（`quality` / `aislop`）与双模式安全闸（`security` / `Claude-BugHunter`），但在前后端联调与页面交互验证上仍停留在纯文本提示词（`debug-ui` / `code-debugger` / `ux-experience-audit`），缺少统一的视觉驱动真浏览器 E2E 引擎作为路由目的地。
2. **网络路由盲试耗时长**：现有引擎安装（如 `cbh` 克隆）未做本地网络环境探测，直接先试原生 GitHub 直到 90 秒超时再切国内镜像；`aislop` 与未来 npm 引擎也缺少 npm 官方源 vs 国内镜像的自动检测切换。
3. **CI/CD 与发版门禁存在一致性缺口**：`ci.yml` 与 `release.yml` 的检查项尚未完全对齐（`release.yml` 缺少 `sensitive:check`、`quality .`、`security .` 与 `npm pack` 产物校验），且技能数、区块字节余量缺少自动化一致性脚本锁死。

---

## 二、目标用户与定位

- **目标用户**：使用任意主流编码智能体（Claude Code / Codex / Antigravity / ZCode / Cursor / pi / dsh / Kiro / Trae / Qoder / Cline 等）进行全栈前后端开发的开发者与 AI 编码智能体自身。
- **产品定位**：ShipGate 继续坚持**「路由工具箱，不搬运源码」**原则——不把 `Midscene` 源码拷贝进 ShipGate，而是内嵌其官方 GitHub 链接、自动化部署与更新机制、路由技能与托管区块指引，让任意安装了 ShipGate 的电脑默认即获得 Midscene 视觉 E2E 联调能力。

---

## 三、核心目标（Goals）与非目标（Non-Goals）

### Goals

- **G1 · 零源码嵌入 Midscene**：在 ShipGate 中内嵌 `https://github.com/web-infra-dev/midscene`（主项目）与 `https://github.com/web-infra-dev/midscene-skills`（官方 Agent Skills 仓库）的链接、托管部署、上游更新检测与技能路由，不拷贝第三方源码进仓库。
- **G2 · 本地网络环境前置探测**：在所有外部引擎执行「直连官方源 vs 国内镜像部署」之前，统一先运行轻量、快速的本地网络环境探测（覆盖 GitHub、npm、PyPI 及代理感知），自动选定最优主源并保留全量 fallback 链，并提供 `shipgate engines probe` 命令独立诊断。
- **G3 · Midscene 作为前后端联调必选引擎**：
  - `shipgate install` 默认自动部署 Midscene（托管克隆 `midscene-skills` + 全局安装 `@midscene/web` & `@midscene/cli`）；
  - 已就绪时幂等快速跳过；离线/无工具时优雅告警不阻断 harness 分发；支持 `--skip-midscene` 显式跳过；
  - `shipgate doctor`、`shipgate gates`、`shipgate engines status` 明确展示 `midscene [必选]` 的完整就绪状态（CLI、本地技能库、Node 版本兼容性、本机浏览器、模型环境变量配置状态与上游更新）；`shipgate engines status --strict` 在缺失必选引擎时返回退出码 `3`。
- **G4 · 全链路前后端联调路由赋能**：新增随包路由技能 `skills/shipgate-midscene/SKILL.md`，升级托管注入区块 `v4` → `v5`（严格守住 `DEFAULT_BLOCK_ROOM` 字节预算），并在 `shipgate`、`shipgate-install`、`debug-ui`、`code-debugger`、`ux-experience-audit`、`api-first-modular` 中建立到 `shipgate-midscene` 的清晰路由。
- **G5 · CI/CD、发布检查与一致性闭环**：新增自动化一致性校验脚本并让 `ci.yml` 与 `release.yml` 门禁完全对齐，完成 `shipgate-cli@0.6.0` 的 GitHub Actions CI + OIDC npm 正式发布与包体核验。
- **G6 · 本机端到端实测部署验收**：在本机全局安装已发布的 `shipgate-cli@0.6.0`，完成全量 harness 更新与 Midscene 框架内端到端部署验证，实测证据全部回填 `TRACEABILITY.md`。

### Non-Goals

- 不把 `web-infra-dev/midscene` 或 `web-infra-dev/midscene-skills` 的源码文件提交到 ShipGate 仓库。
- 不支持已下线的 Midscene MCP server 包（`@midscene/mcp` 等，官方 ≥1.10 已弃用）。
- 不新增任何 ShipGate 运行时 npm 依赖（继续保持 `dependencies` 为空，纯 Node ≥ 20 内置模块）。
- 不替用户填写、存储或提交模型 API Key（`MIDSCENE_MODEL_API_KEY` 仅检测是否存在，永不回显其值）。
- 不改动 `assets/gates/` 硬门控拦截逻辑，也不在 `shipgate loop` 中自动启动真实浏览器操作。

---

## 四、用户故事（User Stories）

- **US-1（网络自适应）**：作为身处中国大陆或海外不同网络环境的开发者，我希望 ShipGate 在安装或更新引擎前先快速检测本地到 GitHub / npm / PyPI 的直连与国内镜像连通性，自动走最快的通路，失败时自动兜底，而不是傻等 90 秒超时。
- **US-2（开箱即用的前后端联调赋能）**：作为部署 ShipGate 的开发者，我希望运行一次 `shipgate install --yes` 后，系统自动把 Midscene 必选引擎（官方技能库 + `@midscene/web` & `@midscene/cli`）部署到位，不需要额外查文档折腾环境。
- **US-3（编码智能体自动路由）**：作为使用 Claude Code / Antigravity / ZCode / Codex / dsh / pi 开发前后端应用的用户，我希望智能体通过注入区块与路由 skill 自动知道：写完前端或前后端联调后必须按需读取本地 `midscene-skills/skills/browser/SKILL.md`，用 `midscene-web` / `midscene` 真浏览器视觉验收，而非嘴上说“编译通过就行”。
- **US-4（完整体检与可观测）**：作为运维/开发者，我希望通过 `shipgate engines probe`、`shipgate engines status [--strict]` 和 `shipgate doctor` 一眼看到网络策略、三大引擎状态、本机浏览器、Node 版本兼容性、Midscene 模型变量是否已配以及上游是否有新提交。
- **US-5（不破坏既有约束与字节预算）**：作为 Antigravity / dsh / ZCode 用户，我希望升级到 `v5` 注入区块后，不会因为模板变胖触发 `RULE_BLOCK_TRUNCATED`，也不破坏既有 `pi`/`dsh` 策略或离线单测。
- **US-6（可靠的 CI/CD 与一致发布）**：作为维护者，我希望 `ci.yml` 与 `release.yml` 跑完全一致的敏感扫描、单测、技能包体检、一致性检查、质量闸、安全闸与 `npm pack` 预检，任何漂移在合并或打 tag 前就被自动拦下。
- **US-7（发布后本机端到端验收）**：作为交付把关人，我希望 `0.6.0` 发上 npm 后，在本机用真实已发布的 `shipgate-cli@0.6.0` 走完整安装与 Midscene 端到端冒烟，证明用户拿到手就能跑通。

---

## 五、成功判据摘要（详表见 SPEC §五）

- 全部新旧 `node:test` 单测（含新增 `network.test.mjs`、`midscene.test.mjs`、`engines-cli.test.mjs`、`release-consistency.test.mjs` 与迁移后的 `inject.test.mjs`）0 失败，且在干净空 `HOME` 离线环境下 0 失败。
- `node scripts/check-sensitive.mjs`（工作区 + 新提交历史）0 命中。
- `node scripts/migrate-skillpack.mjs --check` 通过（33 个技能目录全量校验通过）。
- `node scripts/check-release-consistency.mjs` 通过（技能数、区块字节上限、`ci.yml`/`release.yml` 对齐、`npm pack` 白名单全绿）。
- `node bin/shipgate.mjs spec check`、`quality .`（score ≥ 80，0 error）、`security .`（本地静态，0 error）全绿。
- GitHub Actions `ci`（Node 20/22/24 + quality/security）与 `release`（`v0.6.0`）全部 `success`，npm 可拉取 `shipgate-cli@0.6.0`。
- 本机安装 `shipgate-cli@0.6.0` 后，`shipgate engines probe`、`shipgate install --yes`、`shipgate doctor`、`shipgate status --strict`、`shipgate engines status --strict`、`midscene-web --help`、`midscene --help` 全部退出码 `0`。

---

## 六、Definition of Ready (DoR) & Definition of Done (DoD)

- **DoR**：独立探查完成（`DIAGNOSIS-REPORT.md` 落盘）、PRD/SPEC/TRACEABILITY/RUNBOOK 齐备、SPEC `status` 经用户明确批准为 `approved`、`node bin/shipgate.mjs spec check` 退出码 `0`。
- **DoD**：M1–M9 全部完成并各自留证于 `evidence/M*-verification.md`，`TRACEABILITY.md` 所有 AC 填入实测输出，`0.6.0` 发布与本机端到端部署全部验证通过，工作区零新增测试垃圾文件。
