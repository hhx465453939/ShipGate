<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/banner-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/banner.png" />
  <img src="./assets/banner.png" alt="ShipGate — 面向 AI 编码时代的全周期代码闸链" width="100%" />
</picture>

<br />
<br />

**一个零运行时依赖的 CLI，把 35 个全周期开发 skill、4 道确定性出厂闸、进程级硬门控、稳健引擎托管（含 Midscene 视觉 E2E 与本地网络探测）、可选前端参考库（MIT 组件/动效源码 + 素材开发链接）、GitHub 组织安全治理（权限审计与基线加固脚本）与进程外彻夜续航引擎，一次部署到你正在使用的每一个编码智能体。**

<p>
  <a href="./README.md">English</a> &nbsp;·&nbsp; <strong>简体中文</strong>
</p>

<p>
  <a href="https://www.npmjs.com/package/shipgate-cli"><img src="https://img.shields.io/npm/v/shipgate-cli?style=flat-square&color=D93025&labelColor=111315&label=npm" alt="npm version" /></a>
  <a href="https://github.com/hhx465453939/ShipGate/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/hhx465453939/ShipGate/ci.yml?style=flat-square&labelColor=111315&color=111315&label=ci" alt="CI status" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-111315?style=flat-square&labelColor=111315" alt="Node >= 20" />
  <img src="https://img.shields.io/badge/%E8%BF%90%E8%A1%8C%E6%97%B6%E4%BE%9D%E8%B5%96-0-111315?style=flat-square&labelColor=111315" alt="零依赖" />
  <img src="https://img.shields.io/badge/harness-16%20%E4%B8%AA%E5%86%85%E7%BD%AE-111315?style=flat-square&labelColor=111315" alt="内置 16 个 Harness" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-111315?style=flat-square&labelColor=111315" alt="MIT 协议" /></a>
</p>

<p>
  <a href="#agent-first-一键部署">快速开始</a> &nbsp;/&nbsp;
  <a href="#能力总览">能力总览</a> &nbsp;/&nbsp;
  <a href="#四道闸">四道闸</a> &nbsp;/&nbsp;
  <a href="#安全闸双模式midscene-与稳健引擎托管">安全、Midscene 与引擎</a> &nbsp;/&nbsp;
  <a href="#harness-矩阵与门控分级">16 大 Harness</a> &nbsp;/&nbsp;
  <a href="#进程外彻夜续航与三层记忆loop-engine">彻夜续航</a> &nbsp;/&nbsp;
  <a href="#35-个全周期开发-skill">35 个 Skill</a>
</p>

</div>

---

## 为什么需要 ShipGate

AI 编码智能体写代码极快，但也同样擅长跳过契约、留下隐蔽 slop、在不同工具间规则漂移、在长任务里半路失忆。散落在各处 dotfiles 里的规则，往往一周就彼此失步。

ShipGate 把整个交付流水线收束成**一条轻量、确定性、零运行时依赖的出厂闸链**：

```text
  01 / SPEC           02 / QUALITY           03 / SECURITY            04 / SHIP
  ┌───────────────┐   ┌──────────────────┐   ┌────────────────────┐   ┌──────────────────┐
  │ CHG 契约三件套 │──▶│ 反 AI Slop 评分  │──▶│ 本地静态审计 / 密钥 │──▶│ 产物一致性校验   │
  │ PRD+SPEC+TR   │   │ aislop (--staged)│   │ + 外打专项(--scope)│   │ 16 Harness 同步  │
  └───────────────┘   └──────────────────┘   └────────────────────┘   └──────────────────┘
    改代码前            编辑后 / 提交前         提交前 / 授权渗透        部署 / 升级后
```

> **退出码即唯一结论。** `0` 通过 · `1` 闸拦下 · `2` 用法错/缺授权范围 · `3` 环境或引擎缺失。**不静默放行，不造假绿。**

---

## 能力总览

| 能力 | 能做什么 | 入口 |
|---|---|---|
| **契约闸** | 任何非琐碎改动前要求 `PRD` + `SPEC` + `TRACEABILITY` 三件套，拦住 `draft` 或缺验收判据 | `shipgate spec check` |
| **质量闸** | 用 `aislop` 给改动打分，拦住低于阈值、error 级发现或引擎不可用 | `shipgate quality [--changes\|--staged]` |
| **日常安全审计** | 本地静态扫描私钥、Token、含密码连接串与注入/XSS/eval 风险，零外发包 | `shipgate security [--changes\|--staged]` |
| **授权外打渗透** | 必须有书面 `--scope` 的专项模式，由 `cbh` 与本机 85 个 `hunt-*` skill 支撑 | `shipgate security --scope <scope.md>` |
| **视觉 E2E** | 通过 `Midscene` 做真浏览器 UI 验收，自动桥接本机模型网关 | `shipgate midscene verify` · `act` / `assert` / `take_screenshot` |
| **前端参考库（可选）** | 部署 7 个 MIT 组件/动效源码库与 12 条素材开发链接，供 agent 按需读取 | `shipgate kits install frontend` |
| **GitHub 组织安全治理** | 随包提供 `github-org-security-ops`：只读组织审计、套餐感知 P0/P1/P2 检查、外部合作方隔离指引、默认 dry-run 的加固脚本 | `python scripts/audit_github_orgs.py --org <ORG> --deep` |
| **多 Harness 统一部署** | 在 16 个内置 harness 间同步 35 个 skill、命令、子代理、托管区块、钩子与漂移检查 | `shipgate install --yes --hooks` → `shipgate doctor` |
| **彻夜续航与记忆** | 可续跑的进程外轮次，三层记忆文件（`STATE`/`FACTS`/`LOG`）与每轮 4 KB 注入硬上限 | `shipgate loop --task TASK.md --overnight` |

---

## Agent-First 一键部署

直接把下面这段丢给你的编码智能体（**Claude Code / Codex / Antigravity / ZCode / Cursor / pi / dsh**）：

```text
读 https://github.com/hhx465453939/ShipGate，把 ShipGate 稳健部署到我这台机器上：
1. 先跑 `npx shipgate-cli install --dry-run` 给我看会动哪些路径（不写盘）。
2. 我确认后执行全局安装 `npm i -g shipgate-cli`，再运行：
   `shipgate install --yes --hooks --with-cbh`
   （说明：`install --yes` 还会默认部署必选引擎 **Midscene**——先做本地网络探测，再托管 `web-infra-dev/midscene-skills` 并安装 `@midscene/web` 与 `@midscene/cli`，加 `--skip-midscene` 可跳过。`shipgate engines install cbh` 内置原生 GitHub → 国内镜像 fallback 与 PyPI 多源 fallback；若直连慢可先设 `SHIPGATE_GITHUB_MIRROR=https://ghfast.top/`。）
3. 最后跑 `shipgate doctor` 和 `shipgate engines status`，把装了哪些 harness、skill 数量、hooks 与引擎状态完整报给我。
```

或自己三条命令搞定：

```bash
npm i -g shipgate-cli
shipgate install --ask --hooks --with-cbh   # 交互式勾选 + per-edit 钩子 + 预装本地 cbh 源码
shipgate doctor                             # 体检：skills、注入区块、硬门控、引擎与上游更新
```

| 安全护栏 | 实现机制 |
|---|---|
| **非破坏性注入** | 永不整体覆盖你的 `CLAUDE.md`、`AGENTS.md` 或 `GEMINI.md`——只维护 `<!-- shipgate:begin v8 --> … <!-- shipgate:end -->` 托管区块 |
| **每日自动备份** | 首次修改前自动留 `*.shipgate-bak.<日期>`；随时用 `shipgate rollback <id>` 或 `shipgate revoke <id>` 恢复 |
| **幂等可审计** | 每个 skill 逐文件做 hash 校验并记入 manifest；`shipgate status --strict` 发现漂移直接返回退出码 `1` |

---

## 四道闸

| 闸 | 触发时机 | 命令 | 引擎 | 拦截判据 |
|---|---|---|---|---|
| **`spec`** | 任何非琐碎改动之前 | `shipgate spec check [dir]` | 内置 | 缺 `PRD`/`SPEC`/`TRACEABILITY`、仍为 `draft` 或无验收判据 → exit `1` |
| **`quality`** | 每次编辑后 / 提交前 | `shipgate quality [--changes\|--staged]` | [`aislop`](https://github.com/scanaislop/aislop) | 分数 `< min`（默认 80）或有 error 级发现 → exit `1`；引擎异常（`scoreable=false`）→ exit `3` |
| **`security`（日常）** | 提交前 / PR / Loop DoD | `shipgate security [--changes\|--staged]` | 内置 + `aislop` `security/*` | 发现明文私钥、API Token、含密码连接串或注入/XSS/eval 错误 → exit `1`（**绝不发外网包**） |
| **`security`（外打）** | 授权外部渗透 / 漏洞挖掘 | `shipgate security --scope <scope.md>` | [`Claude-BugHunter`](https://github.com/elementalsouls/Claude-BugHunter)（`cbh`） | 无合法 `--scope` → exit `2` 拒绝；缺 `cbh` → exit `3`。**永不自动执行** |
| **`ship`** | 安装 / 升级 / 换 harness 后 | `shipgate doctor` / `shipgate status --strict` | 内置 | 技能漂移、注入区块过期、硬门控不完整，或托管区块落在 agent 的规则文件读取上限之外（装了但 agent 读不到）→ exit `1`；文件超限而区块完好只提醒 |

### 增量质量检查（大仓库提交前秒级出分）

```bash
shipgate quality --changes                # 仅扫相对 HEAD 的改动文件
shipgate quality --staged                 # 仅扫 git 暂存区
shipgate quality --changes --base main    # 相对指定基准分支增量扫描
shipgate quality src --min 90 --json      # 机器可读 Verdict
```

---

## 安全闸双模式、Midscene 与稳健引擎托管

ShipGate 把**日常代码安全开发**与**外打渗透专项任务**清晰分层，互不越界：

<table>
<tr>
<td width="50%" valign="top">

### 01 · 日常本地静态安全审计

`shipgate security [--changes|--staged]`

- **零外发网络包** — 每次提交、PR 和 `shipgate loop` DoD 都能安全运行。
- **零依赖高危凭据扫描** — 拦截明文 `PRIVATE KEY`、GitHub / AWS / npm / OpenAI Token 与含明文密码的连接串，且绝不在日志中回显密钥本身。
- **`aislop` `security/*` 规则层** — 汇总硬编码密钥、SQL/Shell 注入、`eval`、XSS `innerHTML`、不安全反序列化与依赖漏洞。
- **生态探测** — 自动识别 lockfile 与可选本地 SAST 工具（`gitleaks`、`semgrep`、`pip-audit`）。

</td>
<td width="50%" valign="top">

### 02 · 外打渗透专项模式

`shipgate security --scope <scope.md>`

- **书面授权红线** — `--pentest` 缺 `--scope` 直接 exit `2`；永不挂进自动钩子。
- **对接上游 [`Claude-BugHunter`](https://github.com/elementalsouls/Claude-BugHunter)** — `cbh` CLI + **85 个 `hunt-*` skill** + **681 个披露漏洞模式库**托管在本机 `~/.config/shipgate/engines/claude-bughunter`（已有 `~/.local/src/Claude-BugHunter` 自动复用）。
- **按需释放 100% 威力** — `cbh classify <url>` 命中后直接按需读本地 `skills/<hunt-*>/SKILL.md`，不撑爆上下文。
- **多镜像稳健部署** — 克隆自动走 `github.com` → `ghfast.top` → `gh-proxy.com` → `mirror.ghproxy.com`（临时目录原子落盘）+ `pipx` / `pypi.org` → 清华 → 阿里多源 fallback，支持每日上游更新提醒并精准区分 Go/Python 版 `httpx`。

</td>
</tr>
</table>

### Midscene（必选）— 前后端联调的视觉 E2E 引擎

- **上游（ShipGate 不搬运第三方源码）**：[`web-infra-dev/midscene`](https://github.com/web-infra-dev/midscene)（主项目）与 [`web-infra-dev/midscene-skills`](https://github.com/web-infra-dev/midscene-skills)（官方轻量 Agent Skills，含 `browser`、`vitest-midscene-e2e` 等 6 个技能）。
- **托管部署**：官方技能库浅克隆到 `~/.config/shipgate/engines/midscene-skills`，并通过 npm 全局安装 `@midscene/web`（`midscene-web`）与 `@midscene/cli`（`midscene`）。Midscene ≥1.10 已下线 MCP，ShipGate 只走 **Skills + CLI**。`shipgate install --yes` 默认自动部署；`--skip-midscene`（或 `SHIPGATE_SKIP_MIDSCENE=1`）可跳过；离线安装时告警但不阻断 harness 分发。
- **零配置模型网关桥接**：`shipgate midscene bridge|verify` 自动识别当前编码智能体已配好的模型网关（`pi`、`dsh`、`opencode`、`codex`、`kimi`、`claude` 自定义网关或 `OPENAI_*` / `DEEPSEEK_*`），按 Midscene 官方家族规则自动推导 `MIDSCENE_MODEL_FAMILY`，密钥仅在内存中注入子进程 `env`（绝不落盘、绝不打印、绝不出现在 `--json`）。`shipgate midscene verify` 直调内置 `model verify`（连通 + 图像理解 + 视觉定位），`connect|act|assert|query|take_screenshot` 同步透传到 `midscene-web`。`shipgate engines install midscene` 还会在检测到全局 npm `puppeteer` 嵌套冲突时自动补装并复测。
- **路由技能**：`shipgate-midscene` 指引智能体按需读取 `~/.config/shipgate/engines/midscene-skills/skills/browser/SKILL.md`，用真浏览器的 `act` / `assert` / `query` / `take_screenshot` 完成 UI 验收。

### 前端参考库（可选）— 组件/动效源码 + 素材开发链接

- **可选部署** — 不进入 `install --yes` 默认流程，也不进入 `engines status --strict` 必选门禁。显式部署用 `shipgate kits install frontend` 或 `shipgate install --with-frontend-kit`；看状态用 `shipgate kits status [--json]`；更新用 `shipgate kits update frontend`。
- **MIT 白名单源码，部署时浅克隆** — `shadcn-ui`、`magicui`、`motion`、`lenis`、`animejs`、`antv-infographic`、`inspira-ui` 浅克隆（大 monorepo 用 sparse checkout、GitHub 镜像 fallback、临时目录原子落盘、脏目录拒绝覆盖）到 `~/.config/shipgate/kits/frontend/` 并生成 `INDEX.md`；ShipGate 仓库不搬运第三方源码。
- **素材与受限资源只做开发链接** — GSAP（自定义免费许可）、Aceternity UI（无公开仓库/禁模板转售）、three.js（超大仓）、Semi Design（自定义许可）、21st.dev/magic-mcp、CSS-Inspiration、Codrops、CodePen、Awwwards、godly.website、LottieFiles、three.js Journey 只登记在路由 skill 与 `INDEX.md` 的开发链接里，绝不克隆源码。
- **路由技能** — `shipgate-frontend-kit` 以视频项目前端/UI/动效为路由定位，指引按需读取 `~/.config/shipgate/kits/frontend/INDEX.md`，并附带选型矩阵、动效咒语与素材库开发链接（`references/`）。

### GitHub 组织安全治理 — 随包技能 `github-org-security-ops`

- **随包分发（第 35 个 skill）** — 运行 `shipgate install` 后每个受管 harness 都能获得 `SKILL.md`、`references/baseline-checklist.md` 与两个纯标准库 Python 脚本；不需要额外引擎或网络服务。以下命令均在技能目录内执行。
- **先只读审计** — `python scripts/audit_github_orgs.py [--org <ORG> [--deep]] [--json] [--strict]` 扫描当前账号作为管理员的组织，按 P0/P1/P2 基线检查 `default_repository_permission`、Fork/可见性/删除/建 Team 权限、私有仓直授协作者与外部 Team 可见性。检查是套餐感知的：GitHub Free/Team 不会把 Enterprise 专属的 `members_can_invite_outside_collaborators` 误报为 P1。
- **默认 dry-run 的加固脚本** — `python scripts/harden_github_org.py --org <ORG> [--team <slug>]` 默认只预览 API 变更，只有显式传 `--apply` 才写入；只能网页关闭的开关会给出直达链接而不是静默跳过。
- **决策矩阵与 SOP** — 覆盖外部合作方选 Outside Collaborator 还是 `default_repository_permission=none` + secret Team、2FA 强制前核查、毕业/离职清退，以及红线约束（未经用户明确确认绝不写入；共享文档不写真实组织/成员/私有仓库名）。

**本地网络前置探测**：所有引擎安装/更新前先运行 `shipgate engines probe`，并发探测 GitHub / npm / PyPI 的直连与国内镜像，择优主源并保留完整 fallback 链（只感知代理环境变量名，绝不回显其值）。

```bash
shipgate engines probe                    # 本地网络探测：GitHub / npm / PyPI 直连 vs 国内镜像
shipgate engines status [--strict]        # 查 aislop [必选]、midscene [必选]、cbh [可选] 与上游更新
shipgate engines install midscene         # 官方 midscene-skills + @midscene/web & @midscene/cli（多源 fallback）
shipgate engines update midscene          # 更新 Midscene 官方技能库与 CLI
shipgate midscene bridge [--json]         # 零配置模型网关桥接诊断（绝不打印密钥）
shipgate midscene verify                  # 连通 + 图像理解 + 视觉定位实测
shipgate engines status                   # 查 aislop、cbh、本机 85 技能源码、侦察工具与上游更新
shipgate engines install cbh              # 一键预装源码（国内镜像 fallback）+ cbh CLI
shipgate engines update cbh               # 拉取上游新提交并升级 cbh CLI
shipgate engines update all               # 同步更新全部引擎（aislop、midscene、cbh）
shipgate kits status [--json]             # 查看可选前端参考库状态（纯本地）
shipgate kits install frontend            # 部署 MIT 白名单源码 + INDEX.md（含素材开发链接）
shipgate kits update frontend             # 更新已托管的前端参考源码库
```

---

## Harness 矩阵与门控分级

按不同智能体的真实扩展能力诚实分级——**自由度高的给进程级硬拦截，高智能体走轻量软约束，绝不假装有硬门控**：

| Harness | 探测目录 | Skills | Commands / Workflows | Agents | 注入区块 | 门控分级 | `--hooks` |
|---|---|---|---|---|---|---|---|
| **pi agent** | `~/.pi` | `~/.agents/skills` | `~/.pi/agent/prompts` | — | `~/.pi/agent/APPEND_SYSTEM.md` | **硬拦截**（`enforce-rules`） | `aislop hook --pi` |
| **dsh** | `~/.dsh` | `~/.agents/skills` | — | — | `~/.dsh/AGENTS.md` | **硬拦截**（`enforce-rules`） | 自带 `aislop-hook` 扩展 |
| **Claude Code** | `~/.claude` | `~/.claude/skills` | `~/.claude/commands` | `~/.claude/agents` | `~/.claude/CLAUDE.md` | 软约束 | `aislop hook --claude` |
| **Codex CLI** | `~/.codex` | `~/.codex/skills` | — | — | `~/.codex/AGENTS.md` | 软约束 | `aislop hook --codex` |
| **Antigravity** | `~/.gemini/antigravity` | `~/.gemini/config/skills` | `~/.gemini/config/global_workflows` | — | `~/.gemini/GEMINI.md` | 软约束 | 项目级提示 |
| **ZCode** | `~/.zcode` | `~/.zcode/skills` | `~/.zcode/commands` | — | `~/.zcode/AGENTS.md` | 软约束 | — |
| **Gemini CLI** | `~/.gemini` *（非纯 Antigravity）* | `~/.gemini/skills` | — | — | `~/.gemini/GEMINI.md` | 软约束 | `aislop hook --gemini` |
| **Cursor** | `~/.cursor` | `~/.cursor/skills` | — | — | `~/.cursor/rules/shipgate.mdc` | 软约束 | `aislop hook --cursor` |
| **Kimi Code** | `~/.kimi-code` | `~/.kimi-code/skills` | — | — | `~/.kimi-code/AGENTS.md` | 软约束 | — |
| **Kiro** | `~/.kiro` | `~/.kiro/skills` | — | — | `~/.kiro/steering/shipgate.md` | 软约束 | — |
| **Trae** | `~/.trae` | `~/.trae/skills` | — | — | `~/.trae/user_rules.md` | 软约束 | — |
| **Qoder CLI** | `~/.qoder` | `~/.agents/skills` | — | — | `~/.qoder/AGENTS.md` | 软约束 | — |
| **Cline** | `~/.cline` | `~/.agents/skills` | — | — | `~/.cline/rules/shipgate.md` | 软约束 | — |
| **CodeBuddy** | `~/.codebuddy` | `~/.codebuddy/skills` | — | — | `~/.codebuddy/rules/shipgate.mdc` | 软约束 | — |
| **Qwen Code** | `~/.qwen` | — *（没有 skills 机制）* | — | — | `~/.qwen/QWEN.md` | 软约束（只有注入区块） | — |
| **WorkBuddy** | `~/.workbuddy` | `~/.workbuddy/skills` | — | — | — | 软约束（只装 skill） | — |
| **自定义** | `~/.config/shipgate/config.json` | 可配 | 可配 | 可配 | 可配 | 可选硬拦截 | — |

内置的每一行只写有程序级证据的路径——证据取自 agent 自己的程序包，带版本记在 `agent-fleet-ops` skill 的 agent 卡片里；证据不齐的 agent 不进表。`qoder`、`cline` 与 pi / dsh 共用 `~/.agents/skills`；Qwen Code 没有 skills 机制，只注入区块；WorkBuddy 没有合适的规则文件，只装 skill。

### 硬门控策略管理（`pi` / `dsh`）

```bash
shipgate policy                                 # 查看策略真源与各 harness 同步状态
shipgate policy --add-protected /path/to/repo   # 在受保护工作区强拦 git reset/clean/stash
shipgate policy --mode bypass --until 8h        # 有界临时放开（到期自动回 enforce）
shipgate policy --mode enforce                  # 立即恢复强拦截
```

---

## 进程外彻夜续航与三层记忆（Loop Engine）

套在任意无头智能体外部（`pi` / `dsh` / `claude` / `codex` / `gemini` / 自定义），反复驱动直到 `TASK.md` 全部验收项与闸门通过——能扛进程中断、预算封顶与彻夜无人值守：

```bash
shipgate loop --task TASK.md --budget 8h --overnight
shipgate loop --resume                     # 断电 / 达预算后一行续跑
shipgate loop status                       # 轮次 / 预算余量 / 卡死计数
shipgate context compact --deep            # 失忆或超限时冷凝压缩
shipgate facts scan                        # 冷启动生成代码库事实卡
shipgate stats                             # tokens 与每轮注入字节 p50-p95 分布
```

- **仓库内三层文件记忆**（`shipgate/` 已 gitignore，删了即可重来）：`STATE.md`（≤ 2 KB，每轮必进）· `FACTS.md`（≤ 8 KB，关键词命中才进）· `LOG.jsonl`（全量流水，永不进上下文）。
- **每轮注入硬顶 4 KB** — 跑上百轮上下文依然锐利。
- **退出码**：`0` 达成 · `2` 用法/驱动缺失 · `4` 卡死阻断（见 `BLOCKED.md`） · `5` 预算停机（见 `GRACEFUL-STOP.md` 的续跑命令）。

---

## 35 个全周期开发 Skill

<details>
<summary><strong>展开查看 35 个随包分发的 Skill 清单</strong></summary>

| 阶段 | Skill |
|---|---|
| **需求与契约** | `intent-grill` · `prd` · `project-health-audit` · `ai-spec` · `shipgate-spec` |
| **实现** | `goal-driven-development` · `ralph` · `ralph-yolo` · `loop-engineer` · `api-first-modular` · `codebase-context` |
| **调试** | `code-debugger` · `debug-ui` · `shipgate-midscene` · `shipgate-frontend-kit` · `dev-env-scan` |
| **质量与安全** | `code-review` · `security-audit` · `ux-experience-audit` · `shipgate-quality` · `shipgate-security` · `github-org-security-ops` |
| **续航与记忆** | `loop-runner` · `shipgate-context-compact` · `subagent-contract` · `overnight-playbook` |
| **发布与元能力** | `iteration-manager` · `nodejs-npm-auto-release` · `gh-actions-architect` · `fork-sync` · `dev-host-init` · `agent-fleet-ops` · `discover-skill-opportunities` · `shipgate` · `shipgate-install` |

</details>

---

## 架构与本地开发

- **零运行时依赖** — 纯 Node.js ≥ 20 ESM（`.mjs`），启动 `< 200ms`，无构建步骤，8 GiB 老机同样丝滑。
- **职责严格分层**：`src/gates/`（只做判定与 Verdict）· `src/harness/`（适配矩阵）· `src/inject/`（幂等区块渲染）· `src/loop/`（进程外续航与记忆）· `src/lib/`（引擎、镜像、策略与脱敏工具）。
- **深度文档**：[架构设计](./docs/ARCHITECTURE.md) · [四道闸详解](./docs/GATES.md) · [Harness 矩阵](./docs/HARNESS.md) · [Loop 续航引擎](./docs/LOOP.md)。

```bash
npm test                                   # 全量 node:test 单测
npm run skillpack:check                    # 校验 35 个 skill 与 24 个 command 的 frontmatter
npm run sensitive:check                    # 公开仓库零敏感信息泄露检查
node bin/shipgate.mjs spec check           # 校验 CHG 契约完整性
node bin/shipgate.mjs quality --changes    # 增量质量闸（aislop）
node bin/shipgate.mjs security --changes   # 增量本地安全闸
```

### CI/CD 与发版流程

- `ci.yml` 在每次 push/PR 上覆盖 Node 20 / 22 / 24：`node scripts/check-sensitive.mjs`、`node --test "test/*.test.mjs"`、干净 HOME 隔离回归、`node scripts/migrate-skillpack.mjs --check`、`node scripts/check-release-consistency.mjs`、`node bin/shipgate.mjs spec check` 与 `npm pack --dry-run`；独立 `quality` 任务安装 `aislop@0.23.0` 后跑 `shipgate quality .` 与 `shipgate security .`。
- `release.yml` 在 `v*` tag 上跑完全相同的门禁，再通过 **npm OIDC Trusted Publishing** 发布 `shipgate-cli`（无需长期 npm Token）。
- 打 tag 前本地预检：`npm run release:check`。

---

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/logo-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/logo.png" />
  <img src="./assets/logo.png" alt="ShipGate" width="52" />
</picture>

<br />

**ShipGate** — *先立契约，再写代码；先过质量，再谈交付；先签范围，再动探测。*

[MIT License](./LICENSE)

</div>
