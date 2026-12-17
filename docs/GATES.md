# 四道闸

| 闸 | 管什么 | 触发 | 引擎 | 通过判据 |
|---|---|---|---|---|
| spec | 改动有没有成立的契约 | 任何代码改动前 | 内置 | `tasks/CHG-*/` 三件齐全 + SPEC status 非 draft + 有 AC |
| quality | AI 留下的 slop | 每次编辑后 / 提交前 | aislop | `score >= min` 且无 error 级发现 |
| security | 授权范围内的漏洞面 | 提交前 / 发布前（显式） | cbh | scope 合法 + 引擎在 + 人为确认 |
| ship | 产物是否装到位 | 装 / 升级 / 换 harness | 内置 | manifest 与磁盘一致 |

## 退出码

| 码 | 含义 | 下一步 |
|---|---|---|
| 0 | 通过 | 继续 |
| 1 | 闸拦下 | 读 findings，修完重跑；不要改阈值绕过 |
| 2 | 用法错 | 例如 security 缺 `--scope` |
| 3 | 环境缺 | 引擎未装 / 输出无法解析 |

code 3 有两种含义，先分清再动手：

| 现象 | 含义 | 处置 |
|---|---|---|
| `aislop 未安装` / `cbh 未安装` | 引擎不在 PATH | `shipgate doctor` 里的 install 列给的命令可直接执行 |
| `aislop 输出无法解析（exit=…）` | 引擎在但跑不起来 | 单独跑 `aislop scan . --json` 看真实报错；`.cmd` 垫片启动问题、引擎崩溃都在这一类 |

### 引擎自检

```bash
shipgate doctor            # 引擎节：绝对路径 + 版本 +「bin 目录不在 PATH」告警
shipgate engines probe                    # 本地网络前置探测（GitHub / npm / PyPI 直连 vs 国内镜像）
shipgate engines status --strict          # 必选引擎硬门禁：缺 aislop 或 midscene → 退出码 3
which aislop && aislop doctor          # Formatting/Linting/Code Quality/AI Slop 全 ready
which cbh && cbh --help                # cbh 无 --version，只能看子命令
```

引擎是**进程级共享**的：装在 PATH 上一次，所有 harness 的 shell 工具都能调；只有**闸用法 skill** 是按 harness 分发的。

### 必选引擎与视觉 E2E 路由（不新增第五道闸）

- **`aislop`**（必选）：`quality` 闸与本地安全规则引擎。
- **`Midscene`**（必选）：前后端联调与 UI 视觉 E2E 路由引擎，**不改变四道闸格局**。`shipgate install` 默认自动部署（本地网络探测 → 托管 `web-infra-dev/midscene-skills` → 安装 `@midscene/web` 与 `@midscene/cli`），`--skip-midscene` 可跳过；离线时告警但不阻断 harness 分发。`shipgate doctor` / `shipgate gates` / `shipgate engines status` 会把 `midscene` 标为 `[必选]` 并展示 CLI、技能库、Node 兼容、浏览器与模型变量状态。路由技能为 `shipgate-midscene`（上游：`https://github.com/web-infra-dev/midscene`、`https://github.com/web-infra-dev/midscene-skills`）。
- **`cbh`**（可选）：授权外打渗透专项模式使用。
- **零配置模型网关桥接**：`shipgate midscene bridge [--json]` 自动解析当前智能体已配好的模型网关（`pi`/`dsh`/`opencode`/`codex`/`kimi`/`claude` 自定义网关或 `OPENAI_*`/`DEEPSEEK_*`），密钥仅内存注入子进程 `env`，绝不落盘或打印；`shipgate midscene verify` 直调 `midscene model verify`（连通 + 图像理解 + 视觉定位）；`shipgate doctor` / `engines status` 显示自动桥接就绪 ✔ 而不再误报环境变量缺失。`shipgate engines install midscene` 检测到全局 npm `puppeteer` 嵌套冲突时会自动补装并复测。
- `shipgate engines status --strict` 在 `aislop` 缺失或 `midscene`（`midscene-web` + `midscene` CLI + 本地技能库）未就绪时返回退出码 `3`；`shipgate engines install midscene` / `update midscene` 任一步失败返回 `1`。
- **前端参考库（可选，不是引擎）**：`shipgate kits status|install|update`（或 `shipgate install --with-frontend-kit`）把 MIT 白名单组件/动效源码浅克隆到 `~/.config/shipgate/kits/frontend/` 并生成 `INDEX.md`；GSAP、Aceternity UI、three.js、Semi Design 与灵感素材只做开发链接。它不进入 `install --yes` 默认路径、不参与 `--strict` 门禁、不改变四道闸格局；路由 skill 为 `shipgate-frontend-kit`。
- 所有引擎安装/更新前都会先跑本地网络探测（`shipgate engines probe`），在直连与国内镜像之间择优并保留全量兜底链。

## spec 闸细节

- 扫描 `cfg.spec.dir`（默认 `tasks`）下的 `CHG-*` 目录；也可直接指向一个 CHG 目录。
- 缺件、`status: draft`、无验收判据都判不通过。
- **没有 CHG 目录也判不通过**——"无契约"正是它要拦的情况。

## quality 闸细节

- 调 `aislop scan <dir> --json`，自己按 `--min` 判定，不依赖项目 `.aislop/config.yml`。
- 支持增量扫描：`--changes`（相对 HEAD）、`--staged`（暂存区）、`--base <ref>`（指定基准分支）。
- `scoreable: false`（引擎未跑起来）按不通过处理，summary 里列出 `coverage.failedEngines`。
- 阈值优先级：`--min` > 项目 `.shipgate/config.json` > 全局配置 > 80。

### 引擎级错误（`engine-error`）与“未安装”、“输出无法解析”的区别

| 现象 | 含义 | 退出码 | 处置 |
|---|---|---|---|
| `aislop 未安装` / `cbh 未安装` | 引擎不在 PATH | 3 | 按 `shipgate doctor` 给的命令装 |
| `aislop 输出无法解析（exit=…）` | aislop 本身没跑起来 | 3 | 单独跑 `aislop scan . --json` 看真实报错 |
| `无法评分（ruff 引擎报错）` | aislop 跑了，但底层引擎崩了（诊断里是 `<engine>/engine-error`） | 3 | 看 `evidence.hint`；典型是老 glibc 上 aislop 自带的 Python 引擎加载失败 |
| `score < min` / `N 个 error 级发现` | 代码问题 | 1 | `aislop fix` 或改代码 |

判据：只有 `rule` 以 `engine-error` 结尾的诊断算引擎级错误；普通 finding 仍按 error 计，不会被降级成“环境问题”。

典型根因（实测）：aislop 0.23.0 的 `tools/python/linux-x64/aislop-python` 要求 GLIBC ≥ 2.34。Ubuntu 20.04（2.31）上它静默失败，ruff 输出为空 → aislop 记一条 `ruff/engine-error`。处置：`chmod a-x <该二进制>`（回退到 PATH 上的 ruff），`shipgate doctor` 会在引擎节直接报 `AISLOP_PYTHON_ENGINE_UNUSABLE` 并给出带绝对路径的命令。

## security 闸细节（双模式）

### 1. 日常本地静态安全审计（默认：`shipgate security [dir]`）

- 绝不发外网包，支持 `--changes` / `--staged` / `--base <ref>`，也可接入 `shipgate loop` DoD。
- 执行三层检查：
  1. 内置高危凭据/私钥/连接串明文密码扫描（零依赖，非 git 目录也可跑）；
  2. `aislop` 静态 `security/*` 规则（硬编码密钥、SQL/Shell 注入、`eval`、XSS、不安全反序列化、漏洞依赖）；
  3. 生态与可选工具探测（lockfile、`gitleaks`、`semgrep`、`pip-audit`）。
- 发现任何 error 级漏洞或明文凭据 → 退出码 `1` 拦截。

### 2. 外打渗透专项模式（`shipgate security --scope <scope.md>` / `--pentest`）

- 强红线：无 `--scope` 直接拒绝（退出码 `2`）；永不自动发探测包、永不挂自动钩子。
- 校验 scope 存在、非空、有范围段落，并核查 `cbh` CLI、本机预装的 `Claude-BugHunter` 源码与 85 个 `hunt-*` skill 目录（`~/.config/shipgate/engines/claude-bughunter`，兼容复用 `~/.local/src/Claude-BugHunter`）、外打配套侦察工具（`subfinder`、区分 Python/Go 版的 `httpx`）及上游更新提醒。
- 一键预装与更新：`shipgate engines install cbh` / `shipgate engines update cbh`（内置国内 GitHub 镜像 + PyPI fallback）。
- `cbh` 实际子命令：`recon` / `surface` / `diff` / `classify` / `triage` / `report` / `scope`；**没有 `--version`**（查版本用 `pip show claude-bughunter`）。

## ship 闸细节

校验每个受管 harness。「受管」= manifest 里记了任一类已装产物（skill、命令、子代理至少一项，或注入区块）；只注入区块的 `qwen` 也在内，只登记、还没装东西的不在内：

1. manifest 里记录的 skill 文件都在，且与源逐文件**内容**一致（目的自加文件不算漂移；**换行符不计**——npm 包里是 LF、`core.autocrlf=true` 的检出是 CRLF，同一份内容换一份副本来查不该报漂移。安装器不受影响，照旧按字节覆盖）；
2. 注入文件里有 `<!-- shipgate:begin vN -->` 区块，**且版本等于当前模板的版本**（旧版残留区块算漂移）；
3. 带 gate 的 harness 有 `policy.js` 等硬门控产物；
4. 声明了读取上限的 harness，托管区块整体落在上限之内。几个 agent 读规则文件读到固定字节数就停（Antigravity 24,000、dsh 65,536、ZCode 102,400；见 `docs/HARNESS.md`「规则文件读取上限」），区块排在上限之外就是「装了、校验通过、agent 从没读到」。

**只有 error 级 finding 算失败。** warn 级是「确有其事，但不是 ShipGate 自己的产物」：规则文件超限而托管区块完好（`RULE_FILE_OVER_LIMIT`，丢的是用户自己写在后面的规则），闸照常通过，只列出数字和处置命令——安装器不搬用户的规则正文。

谁能让它失败：

| 命令 | 行为 |
|---|---|
| `shipgate doctor` | 跑一遍一致性检查；有 error 级 finding 时退出码 1（体检必须能红）；只有提醒时退出码 0 |
| `shipgate status --strict` | 同样的检查；不一致时退出码 1，适合 CI |
| `shipgate status` | 默认只是状态表，不校验、不改退出码 |

## 技能包与闸的联动

四道闸不是孤立的命令：技能包里的 skill 会在对应时机调用它们。

| 阶段 | skill | 触发哪道闸 |
|---|---|---|
| 立项 / 改需求 | `ai-spec`、`prd`、`intent-grill` | 写完后 `shipgate spec check` |
| 写代码 | `goal-driven-development`、`ralph` | 每次编辑后 `shipgate quality` |
| 调试 | `code-debugger`、`debug-ui` | 修完 `shipgate quality` |
| 前后端联调 / 视觉 E2E | `shipgate-midscene`（`shipgate midscene bridge\|verify` / `midscene-web`） | 真浏览器 `act`/`assert` 实测 + `shipgate quality` |
| 审查 | `code-review`、`security-audit` | `shipgate quality` + `shipgate security --scope` |
| 发布 | `nodejs-npm-auto-release`、`gh-actions-architect` | 提交前两道闸都要绿 |

纪律：skill 负责「怎么做」，闸负责「过不过」。skill 写完代码不能自己宣告完成，必须跑闸拿到退出码。

## 硬门控与闸的区别（别混）

| | 硬门控（gate bundle） | 四道闸（shipgate gates） |
|---|---|---|
| 作用时机 | agent 执行命令时 | 阶段交付时 |
| 拦截方式 | 进程级：直接拦下命令 | 退出码：判不通过，交给人/agent 修 |
| 覆盖 harness | pi / dsh（有 hook 面） | 全部 |
| 策略来源 | `shipgate policy` | `shipgate quality --min` 等 |
