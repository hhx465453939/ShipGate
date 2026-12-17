---
change_id: CHG-20261216-midscene-engine-network-probe
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
extends: CHG-20261204-engine-harness-security-overhaul
approved_by: user
approved_at: 2026-12-16
---

# SPEC — Midscene 必选引擎接入、本地网络环境探测与 CI/CD 发布一致性闭环

> 本文档为**执行器无关的防呆级工程总契约**。下层执行智能体（如 DeepSeek 4.1 Flash on `dsh`/`zcode`）须严格按 §〇 纪律与 §三 原子施工卡（M1 → M9）逐项落地，**不得擅改架构裁决、不得跳过 TDD 红测、不得猜写未定义的接口**。

---

## §〇 · 执行纪律与铁律红线（每轮动手前必读）

1. **零运行时依赖**：`package.json` 绝不添加 `dependencies`，所有代码仅使用 Node.js ≥ 20 内置模块（`node:fs`、`node:path`、`node:os`、`node:child_process`、`node:url`、`globalThis.fetch`、`AbortController` 等），纯 ESM（`.mjs`）。
2. **绝不搬运第三方源码**：严禁把 `web-infra-dev/midscene` 或 `web-infra-dev/midscene-skills` 的源码复制到本仓库。ShipGate 只嵌入上游 GitHub 链接、网络探测与托管部署逻辑，以及轻量路由技能 `skills/shipgate-midscene/SKILL.md`。
3. **显式提交白名单**：工作区存在历史遗留未追踪目录 `.aislop/` 与 `cache/`。**严禁**执行 `git add .` / `git add -A`，也**严禁**删除 `.aislop/` 或 `cache/`；每次 commit 前必跑 `git diff --cached --name-only` 逐项核对，仅提交当前 Milestone 白名单文件。
4. **公开仓库零敏感泄露**：仓库内任何代码、测试、文档、`TRACEABILITY.md`、`evidence/*.md` **严禁出现**本地绝对路径（如 Windows 盘符路径、POSIX `/home/<real-user>/`）、个人用户名、邮箱或真实 API Key/Token。统一用 `~`、`<repo-root>`、`<home>` 占位符。每个 Milestone 提交前必跑 `node scripts/check-sensitive.mjs`。
5. **测试临时目录铁律**：所有单测需要临时目录时，**一律**从 `./tmpdir.mjs` 导入 `scratch`（`import { scratch as tmp } from './tmpdir.mjs'`），严禁直接调用 `fs.mkdtempSync(os.tmpdir()...)`（`test/tmpdir.test.mjs` 会直接拦下）。
6. **托管区块字节红线**：`templates/agents-snippet.md` 渲染结果 `Buffer.byteLength(renderBlock({ version: '0.0.0', min: 80 }))` **必须 ≤ 7,044 字节**（`DEFAULT_BLOCK_ROOM = 7300` 减去 `256` 字节安全余量），严禁突破。
7. **Windows Shell 与 `parseArgs` 铁律**：
   - Windows PowerShell 5.1 **不支持 `&&` / `||`**；请用 `;` 分隔并检查 `$LASTEXITCODE`，单测通配写 `node --test "test/*.test.mjs"`。
   - `src/cli.mjs` 的 `parseArgs()` 会把布尔 flag 后紧跟的非 `--` 参数吃成该 flag 的值，因此命令行调用**一律将位置参数写在 `--flag` 之前**（如 `shipgate engines install midscene --force`，不要写 `--force midscene`）。
8. **代码质量红线**：遵循 `AGENTS.md` 风格——函数短小单一职责、不写“代码在做什么”的叙事注释、不吞异常（必要忽略必须注释说明原因）、无未使用变量/导入。每个代码 Milestone 结束必过 `node bin/shipgate.mjs quality --changes`。

---

## §一 · 上下文、架构设计与 ADR

### 1.1 架构全景（不破既有分层）

```text
bin/shipgate.mjs ─► src/cli.mjs
                       ├─► src/commands/engines.mjs   (probe / status [--strict] / install / update)
                       ├─► src/commands/deploy.mjs    (install 默认部署 Midscene / doctor / update)
                       ├─► src/commands/gates.mjs     (gates 展示 aislop + midscene + cbh)
                       └─► src/lib/
                             ├─ network.mjs  [NEW]    本地网络探测（GitHub / npm / PyPI / proxy）
                             ├─ midscene.mjs [NEW]    Midscene 托管技能库 + CLI 安装 + 环境/上游检查
                             ├─ cbh.mjs      [UPD]    复用 network.mjs 排序候选源（保持向后兼容）
                             ├─ engines.mjs  [UPD]    checkEngines 纳入 midscene [必选]
                             ├─ exec.mjs     [UPD]    Windows 裸命令自动解析 .cmd/.bat 垫片
                             └─ cfg.mjs      [UPD]    新增 network 与 engines.midscene 配置项
```

### 1.2 架构决策记录（ADR）

- **ADR-1：采用 Midscene 官方 Skills + CLI，弃用已下线的 MCP**
  - **背景**：Midscene 官方在 ≥1.10 已正式下线全部 MCP Server 包，当前（`v1.20.1`）的官方智能体接入标准是 `web-infra-dev/midscene-skills`（轻量 615 KB，含 6 个平台技能）+ `@midscene/web`（`midscene-web` CLI）+ `@midscene/cli`（`midscene` YAML/Test CLI）。
  - **决策**：ShipGate 内嵌 `https://github.com/web-infra-dev/midscene`（主项目）与 `https://github.com/web-infra-dev/midscene-skills`（官方技能库）链接，将 `midscene-skills` 托管浅克隆至 `~/.config/shipgate/engines/midscene-skills`，并通过 npm 全局安装 `@midscene/web` 与 `@midscene/cli`；随包新增 `skills/shipgate-midscene/SKILL.md` 作为统一路由入口。
  - **可逆性**：高。不污染仓库源码，删 `~/.config/shipgate/engines/midscene-skills` 与 `npm uninstall -g @midscene/web @midscene/cli` 即可彻底回退。

- **ADR-2：在所有直连 vs 国内镜像切换之前，增加统一本地网络探测（`src/lib/network.mjs`）**
  - **背景**：旧版 `cbh.mjs` 固定先试 `github.com` 直到 90 秒超时才切镜像；`aislop` 未配置 npm 镜像兜底。
  - **决策**：新增零依赖 `src/lib/network.mjs`，在 `probeTimeoutMs`（默认 `3000ms`）内并发探测 `github`（直连 vs 国内镜像）、`npm`（`registry.npmjs.org` vs `registry.npmmirror.com`）、`pypi`（`pypi.org` vs 清华/阿里源），同时感知代理环境变量（只报存在性、绝不泄露含密码 URL）。按实测连通性与延迟动态生成主源+全量兜底候选链；支持 `SHIPGATE_NETWORK_MODE=auto|direct|mirror`、`SHIPGATE_GITHUB_MIRROR`、`SHIPGATE_NPM_REGISTRY`、`SHIPGATE_PYPI_INDEX` 及 `config.json` 覆盖。统一供 `midscene`、`cbh`、`aislop` 复用。
  - **可逆性**：高。`buildGithubCandidates` / `buildPypiCandidates` 无 `network` 入参时严格保持旧行为兼容。

- **ADR-3：Midscene「必选项」的双层落地策略（默认部署 + 严格门禁 + 离线不炸）**
  - **背景**：用户要求任意部署 ShipGate 的电脑默认即获得 Midscene 前后端联调赋能；同时既有 CI 离线单测（`test/harness-coverage.test.mjs`）在 `fetch=503` + 精简 `PATH` 下要求 `shipgate install --yes --harness qwen` 与 `shipgate doctor` 退出码为 `0`。
  - **决策**：
    1. `shipgate install` **默认开启** Midscene 部署（与 `--with-cbh` 可选不同）：若已就绪则快速跳过；若未就绪则先跑本地网络探测再安装 `midscene-skills` + `@midscene/web` & `@midscene/cli`；若处于离线/缺 `git`/`npm` 环境则打印醒目告警与补装命令而不中止 harness 分发；提供 `--skip-midscene`（或 `SHIPGATE_SKIP_MIDSCENE=1`）显式跳过。
    2. `shipgate engines install midscene` 为显式引擎部署命令，任一步失败**严格返回退出码 `1`**。
    3. `shipgate doctor`、`shipgate gates`、`shipgate engines status` 将 `midscene` 显式标为 `[必选]` 并展示完整诊断；新增 `shipgate engines status --strict`，只要 `aislop` 或 `midscene`（CLI 或本地技能库）任一未就绪，**严格返回退出码 `3`**。
  - **可逆性**：高。行为清晰透明，兼顾「默认必装」与「离线可用」。

- **ADR-4：托管注入区块升级 `v4` → `v5` 并严守 ≤ 7,044 字节预算**
  - **背景**：`DEFAULT_BLOCK_ROOM = 7300`（`test/harness-coverage.test.mjs` 要求 `blockBytes + 256 <= 7300`），旧 `v4` 模板已占 `7010` 字节，且 Antigravity 规则上限为 `24,000` 字节。
  - **决策**：升级版本标记为 `<!-- shipgate:begin v5 -->`（使 `shipgate doctor` 自动识别旧 `v4` 机器需要刷新），在引擎节与路由表完整加入 Midscene 与本地网络探测，同时精简可由 `shipgate-install`/`shipgate-security` skill 承接的冗长解释，把 `v5` 渲染体积压缩到 **≤ 7,044 字节**（推荐目标 `6,600–6,950` 字节）。

- **ADR-5：CI/CD 与 Release 门禁强一致（单一脚本 + 双工作流对齐）**
  - **背景**：旧 `release.yml` 缺 `sensitive:check`、`quality .`、`security .`、`npm pack --dry-run`，`ci.yml` 缺 `security .` 与 `npm pack --dry-run`。
  - **决策**：新增 `scripts/check-release-consistency.mjs`（同时验证版本、技能数与模板/package.json 一致、区块字节上限、`ci.yml`/`release.yml` 关键步骤一致、`npm pack --dry-run` 文件白名单与排除项），并将完整验证链写入 `ci.yml` 与 `release.yml` 的 `verify` / `quality` 阶段。

---

## §二 · 接口契约、配置 Schema 与数据流

### 2.1 配置 Schema（`src/lib/cfg.mjs`）

`DEEP_KEYS` 必须包含 `'network'`：
```js
const DEEP_KEYS = ['quality', 'spec', 'security', 'update', 'engines', 'network', 'loop', 'custom'];
```

`DEFAULTS` 增量字段：
```js
  network: {
    mode: 'auto',          // 'auto' | 'direct' | 'mirror'
    probeTimeoutMs: 3000,
    githubMirrors: [],
    npmRegistries: [],
    pypiMirrors: [],
  },
  engines: {
    aislop: 'auto',
    cbh: 'auto',
    midscene: 'auto',
    allowNpx: false,
    cbhSourceDir: null,
    midsceneSkillsDir: null,
    githubMirrors: [],
    npmRegistries: [],
    pypiMirrors: [],
  },
```

### 2.2 本地网络环境探测模块（`src/lib/network.mjs`）

必须导出的常量与函数：
- `DEFAULT_GITHUB_MIRRORS = ['https://ghfast.top/', 'https://gh-proxy.com/', 'https://mirror.ghproxy.com/']`
- `DEFAULT_NPM_DIRECT = 'https://registry.npmjs.org'`
- `DEFAULT_NPM_MIRRORS = ['https://registry.npmmirror.com']`
- `DEFAULT_PYPI_MIRRORS = ['https://pypi.org/simple', 'https://pypi.tuna.tsinghua.edu.cn/simple', 'https://mirrors.aliyun.com/pypi/simple/']`
- `DEFAULT_CHROME_DOWNLOAD_MIRROR = 'https://npmmirror.com/mirrors/chrome-for-testing'`
- `DIRECT_FAST_MS = 1500`
- `detectProxyEnv(env = process.env)` → `{ hasProxy: boolean, vars: string[] }`（检查 `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`, `http_proxy`, `https_proxy`, `all_proxy`，**只返回变量名，严禁返回含凭据的值**）
- `applyGithubMirror(prefix, repoGit)` → `string | null`（规范化镜像前缀，支持 `{url}` 占位符或前缀拼接）
- `probeEndpoint(url, { timeoutMs = 3000, fetchFn = fetch, nowFn = Date.now, method = 'HEAD' } = {})` → `Promise<{ url, ok, status, latencyMs, error }>`
  - `ok` 判定：`res.status >= 200 && res.status < 500`（5xx 视为不可用；网络异常或 `AbortError` 视为 `ok: false`）。
- `probeNetworkEnv({ cfg = {}, env = process.env, timeoutMs, fetchFn = fetch, nowFn = Date.now, scopes = ['github', 'npm', 'pypi'] } = {})` → `Promise<NetworkReport>`
  - 探测端点：
    - `github`：直连 `https://github.com` vs 镜像列表中每个镜像根地址（如 `https://ghfast.top/`、`https://gh-proxy.com/`、`https://mirror.ghproxy.com/`）；
    - `npm`：直连 `https://registry.npmjs.org/-/ping` vs `https://registry.npmmirror.com/-/ping`（自定义镜像若无 `/-/ping` 可直接探根 URL）；
    - `pypi`：直连 `https://pypi.org/simple/` vs `https://pypi.tuna.tsinghua.edu.cn/simple/`、`https://mirrors.aliyun.com/pypi/simple/`。
  - 模式覆盖优先级：`env.SHIPGATE_NETWORK_MODE` > `cfg?.network?.mode` > `'auto'`（非法值退回 `'auto'`）。
  - `mode === 'direct'`：直接返回 `strategy: 'direct'`，不阻塞网络探测（或可按需跳过探测直接排直连在前、镜像在后）。
  - `mode === 'mirror'`：直接返回 `strategy: 'mirror'`，镜像在前、直连在后兜底。
  - `mode === 'auto'`：并发 `Promise.all` 探测；单组选路规则：
    - 找出最快的健康镜像 `bestMirror`（`probes` 中非直连且 `ok === true` 按 `latencyMs` 升序首项）；
    - 若 `direct.ok && (direct.latencyMs <= DIRECT_FAST_MS || !bestMirror || direct.latencyMs <= bestMirror.latencyMs * 1.5)` → `strategy = 'direct'`；
    - 否则若 `bestMirror` 存在 → `strategy = 'mirror'`；
    - 否则若 `direct.ok` → `strategy = 'direct'`；
    - 否则 → `strategy = 'offline'`。
- `orderGithubCandidates({ repoGit, network = null, envMirror = process.env.SHIPGATE_GITHUB_MIRROR, cfgMirrors = [], defaultMirrors = DEFAULT_GITHUB_MIRRORS })` → `string[]`
  - 显式 `envMirror` 与 `cfgMirrors` 始终置顶；
  - 当 `network?.github?.strategy === 'mirror'` 时，按探测延迟排序的健康镜像排在 `repoGit` 之前，`repoGit` 与其余镜像紧随兜底；
  - 否则 `repoGit` 排在默认镜像之前（**与旧 `buildGithubCandidates()` 无 `network` 时 100% 一致**）。
- `orderNpmRegistries({ network = null, envRegistry = process.env.SHIPGATE_NPM_REGISTRY, cfgRegistries = [] })` → `string[]`
  - 显式 `envRegistry` 与 `cfgRegistries` 置顶；
  - `network?.npm?.strategy === 'mirror'` 时健康镜像在前，`DEFAULT_NPM_DIRECT` 兜底；否则 `DEFAULT_NPM_DIRECT` 在前，镜像兜底。
- `orderPypiCandidates({ network = null, envIndex = process.env.SHIPGATE_PYPI_INDEX, cfgMirrors = [], defaultMirrors = DEFAULT_PYPI_MIRRORS })` → `string[]`
  - 显式 `envIndex` 与 `cfgMirrors` 置顶；
  - `network?.pypi?.strategy === 'mirror'` 时健康国内 PyPI 源在前，官方 `https://pypi.org/simple` 兜底；否则官方源在前，国内源兜底。

### 2.3 Midscene 引擎管理器（`src/lib/midscene.mjs`）

必须导出的常量与函数：
- `MIDSCENE_REPO_URL = 'https://github.com/web-infra-dev/midscene'`
- `MIDSCENE_SKILLS_REPO_URL = 'https://github.com/web-infra-dev/midscene-skills'`
- `MIDSCENE_SKILLS_REPO_GIT = 'https://github.com/web-infra-dev/midscene-skills.git'`
- `MIDSCENE_SKILLS_API_COMMIT = 'https://api.github.com/repos/web-infra-dev/midscene-skills/commits/main'`
- `MIDSCENE_PACKAGES = ['@midscene/web', '@midscene/cli']`
- `managedMidsceneDir(cfg = {}, { home = HOME, baseStateDir = null } = {})` → `~/.config/shipgate/engines/midscene-skills`（支持 `cfg.engines.midsceneSkillsDir`）
- `isValidMidsceneSkillsCheckout(dir)` → `boolean`（存在 `skills/` 且至少包含 1 个带 `SKILL.md` 的子目录，优先校验 `skills/browser/SKILL.md` 或任意 `skills/*/SKILL.md`）
- `listMidsceneSkills(skillsDir)` → `string[]`（按字母排序返回含 `SKILL.md` 的技能目录名）
- `resolveMidsceneSource(cfg = {}, { home = HOME, baseStateDir = null, runFn = run } = {})` → `{ repoUrl, skillsRepoUrl, managedDir, sourceDir, exists, isGit, head, skillsDir, skills, skillCount }`
- `detectBrowserBinary({ platform = process.platform, env = process.env, whichFn = which, existsFn = exists } = {})` → `{ found, path, kind }`（优先 `MIDSCENE_CHROME_PATH` / `MIDSCENE_MCP_CHROME_PATH`，再按平台探测常见 Chrome / Chromium / Edge 路径与 PATH）
- `checkNodeCompatForMidscene(nodeVersion = process.version)` → `{ ok, version, required: '^20.19.0 || ^22.12.0 || >=24.0.0' }`
- `checkMidsceneModelEnv(env = process.env)` → `{ configured, present, missing }`（校验 `MIDSCENE_MODEL_API_KEY`、`MIDSCENE_MODEL_NAME`、`MIDSCENE_MODEL_BASE_URL`、`MIDSCENE_MODEL_FAMILY` 是否非空；**绝不返回或打印实际值**）
- `syncMidsceneSkills({ cfg = {}, network = null, targetDir = null, home = HOME, baseStateDir = null, runFn = run, whichFn = which, timeout = 90_000 } = {})`
  - 若 `!whichFn('git')` 直接返回 `{ ok: false, action: 'no-git', dir: dest, attempts: [], error: '未找到 git，无法克隆 midscene-skills' }`；
  - 复用 `orderGithubCandidates` 排序；已有干净 git 仓库则 `fetch --depth 1` + `reset --hard FETCH_HEAD`（有未提交改动则返回 `action: 'dirty'` 拒绝覆盖）；全新克隆写临时兄弟目录 `.tmp-*` 校验后原子 `renameSync` 并 `remote set-url origin <canonical>`，失败自动删临时目录。
- `installMidsceneCli({ cfg = {}, network = null, upgrade = false, runFn = run, whichFn = which, existsFn = exists, env = process.env, timeout = 300_000 } = {})`
  - 若 `!whichFn('npm')` 直接返回 `{ ok: false, attempts: [], error: '未找到 npm，无法安装 Midscene CLI' }`；
  - 必须调用 `runFn(npmBin, ['i', '-g', ...pkgs, '--registry', registry], { timeout, env: installEnv })`（传入解析后的 `npmBin`，修复 Windows `.CMD` 垫片问题）；
  - `pkgs`：`upgrade ? ['@midscene/web@latest', '@midscene/cli@latest'] : ['@midscene/web', '@midscene/cli']`；
  - 浏览器下载防护：
    - 若 `detectBrowserBinary({ env, whichFn, existsFn }).found` 且 `env.PUPPETEER_SKIP_DOWNLOAD !== 'false'`，设置 `PUPPETEER_SKIP_DOWNLOAD: 'true'`（跳过重复 200MB Chromium 下载）；
    - 否则若 `network?.npm?.strategy === 'mirror'` 或 `registry.includes('npmmirror')`，设置 `PUPPETEER_DOWNLOAD_BASE_URL: DEFAULT_CHROME_DOWNLOAD_MIRROR`。
  - 返回 `{ ok, packages, registry, skippedBrowserDownload, browser, attempts, error? }`。
- `checkMidsceneUpstream({ cfg = {}, home = HOME, baseStateDir = null, baseCacheDir = null, force = false, timeoutMs = 5000, fetchFn = fetch, runFn = run } = {})`
  - 日级缓存 `~/.cache/shipgate/last-midscene-update-check.json`，比较本地 `midscene-skills` HEAD 与 `MIDSCENE_SKILLS_API_COMMIT`，离线优雅返回 `{ ok: false, ... }` 不抛栈。

### 2.4 Windows 裸命令修复（`src/lib/exec.mjs`）

在 `run(cmd, args = [], opts = {})` 开头增加：
- 当 `process.platform === 'win32'` 且 `cmd` 不含路径分隔符且无可执行扩展名（`!/[\\/]/.test(cmd) && !/\.(exe|cmd|bat|com)$/i.test(cmd)`）时，尝试 `const resolved = which(cmd); if (resolved && /\.(cmd|bat)$/i.test(resolved)) cmd = resolved;`。
- 保证 `run('npm', ...)`、`run('aislop', ...)`、`run('midscene-web', ...)`、`run('midscene', ...)` 在 Windows 上不会报 `ENOENT`。

### 2.5 CLI 子命令契约

| 命令 | 行为 | 退出码 |
|---|---|---|
| `shipgate engines probe [--json]` | 跑本地网络环境探测（GitHub / npm / PyPI / proxy），打印延迟与择优结论 | `0`（探测模块永不崩溃；离线时 `strategy: 'offline'` 仍退出 `0` 并明示离线） |
| `shipgate engines status [--json] [--strict] [--force]` | 展示 `aislop` [必选]、`midscene` [必选]（CLI、本地技能库、Node 兼容、浏览器、模型变量、上游更新）、`cbh` [可选] 与侦察工具 | 默认 `0`；带 `--strict` 时若 `aislop` 或 `midscene`（任一 CLI 或技能库）未就绪返回 `3` |
| `shipgate engines install [midscene\|cbh\|aislop\|all]` | 先运行本地网络探测并打印所选路由，再按探测结果安装目标引擎 | 全部目标成功 `0`，任一失败 `1`，非法目标 `2` |
| `shipgate engines update [midscene\|cbh\|aislop\|all]` | 同上，执行升级 | 全部目标成功 `0`，任一失败 `1`，非法目标 `2` |
| `shipgate install [--yes\|--ask] [--dry-run] [--hooks] [--with-cbh] [--skip-midscene]` | 装 harness 产物后，**默认自动检查/部署必选引擎 Midscene**（先探测网络；已就绪则快速跳过；离线则醒目告警不阻断 harness 安装） | harness 安装成功 `0`，无 harness `3`，互斥参数 `2` |
| `shipgate doctor [--json]` | 在引擎节完整展示 `aislop`、`midscene` [必选] 与 `cbh`，含上游更新提醒；退出码仍由 `ship` 产物一致性决定 | 一致 `0` / 漂移或区块截断 `1` |

---

## §三 · 原子里程碑施工卡（M1 → M9）

### Milestone M1 · 共享本地网络环境探测模块与配置基座

1. **目标、依赖与并行属性**
   - `depends_on: []` ｜ `parallel_safe_with: []`（基础底座，须先串行落地）
   - 实现 `src/lib/network.mjs` 并发网络探测与候选源动态排序，扩展 `src/lib/cfg.mjs` 配置默认值与深合并键。
2. **先写红测（TDD 钉死）**
   - 新建 `test/network.test.mjs`，覆盖 7 条用例（纯 mock `fetchFn`/`nowFn`，**0 真实外网请求**）：
     1. `detectProxyEnv`：识别 `HTTPS_PROXY`/`http_proxy`，仅返回变量名不回显密码 URL；
     2. `probeNetworkEnv`（`mode: 'auto'`，GitHub 直连快 120ms vs 镜像 300ms）→ `github.strategy === 'direct'`，`orderGithubCandidates` 原生地址排首位；
     3. `probeNetworkEnv`（`mode: 'auto'`，GitHub 超时/报错 vs `ghfast.top` 180ms 成功、`gh-proxy.com` 450ms 成功）→ `github.strategy === 'mirror'`，`orderGithubCandidates` 排 `[ghfast, gh-proxy, github.com, ...]`（保留原生兜底！）；
     4. `probeNetworkEnv`（`mode: 'auto'`，npm 官方失败 vs `registry.npmmirror.com` 90ms 成功）→ `npm.strategy === 'mirror'`，`orderNpmRegistries` 排 `['https://registry.npmmirror.com', 'https://registry.npmjs.org']`；
     5. `probeNetworkEnv`（`SHIPGATE_NETWORK_MODE=mirror` / `direct` 强制覆盖）→ 不发探测请求直接返回指定策略；
     6. `orderGithubCandidates` / `orderNpmRegistries` / `orderPypiCandidates`：显式 env（`SHIPGATE_GITHUB_MIRROR` / `SHIPGATE_NPM_REGISTRY` / `SHIPGATE_PYPI_INDEX`）与 config 项始终置顶；
     7. 全部源失败（全抛网错或 503）→ `strategy === 'offline'` 且仍返回完整兜底候选链、不抛异常。
   - 先跑 `node --test test/network.test.mjs` 验证红测（模块尚不存在报错），把输出写入 `evidence/M1-verification.md`。
3. **多端精确修改清单**
   - `src/lib/network.mjs`（新建）：按 §2.2 实现全部导出函数与常量。
   - `src/lib/cfg.mjs`（锚点 `DEEP_KEYS`、`DEFAULTS`，基线 `e52026d`，动手前 `grep -n` 核对行号）：按 §2.1 增加 `network` 到 `DEEP_KEYS` 与 `DEFAULTS`，并在 `DEFAULTS.engines` 新增 `midscene`、`midsceneSkillsDir`、`npmRegistries`。
   - 其他端（CLI / Skills / Docs / CI）：本 M 免动，留 M2–M7 依次承接。
4. **必须同步迁移的旧测试清单**
   - 无破坏性旧测变更；回归验证 `test/core.test.mjs`（验证 `mergeConfig` 深合并 `network` 正常）。
5. **精确验证与过闸命令**
   - `node --test test/network.test.mjs test/core.test.mjs`
   - `node scripts/check-sensitive.mjs`
   - `node bin/shipgate.mjs quality --changes`
6. **显式 Git 提交白名单**
   - `git add src/lib/network.mjs src/lib/cfg.mjs test/network.test.mjs`
   - 提交信息：`feat(network): 新增共享本地网络环境探测与镜像择优模块 [CHG-20261216-midscene-engine-network-probe]`
7. **部署与运行态验真映射**
   - 本地模块，无长驻进程，单测通过即完成本 M 验真。
8. **回滚与 TRAP 警示框**
   - 回滚：`git revert <M1-sha>`。
   - **TRAP**：`probeEndpoint` 必须 `finally { clearTimeout(timer); }`，防止 Node 进程因未释放定时器挂起退出；`detectProxyEnv` 绝不可在日志或 JSON 中暴露代理 URL 值（可能含 `user:pass@host`）。

---

### Milestone M2 · Midscene 引擎管理器、Windows `npm` 垫片修复与 `cbh`/`engines` 升级

1. **目标、依赖与并行属性**
   - `depends_on: [M1]` ｜ `parallel_safe_with: []`
   - 新增 `src/lib/midscene.mjs`，修复 `src/lib/exec.mjs` Windows 裸命令 `.cmd` 垫片，升级 `src/lib/cbh.mjs` 与 `src/lib/engines.mjs` 统一接入网络探测与 Midscene 探测。
2. **先写红测（TDD 钉死）**
   - 新建 `test/midscene.test.mjs`（全部使用 `scratch` from `./tmpdir.mjs`，纯 mock `runFn`/`whichFn`/`fetchFn`/`existsFn`），覆盖 8 条用例：
     1. `resolveMidsceneSource`：托管目录不存在返回 `exists: false`；写入 `skills/browser/SKILL.md`、`skills/vitest-midscene-e2e/SKILL.md` 后返回 `exists: true, skillCount: 2, skills: ['browser', 'vitest-midscene-e2e']`；
     2. `syncMidsceneSkills`（`network.github.strategy === 'mirror'`）：首源为镜像 URL，镜像失败自动 fallback 到原生 `github.com`，原子落盘并 `remote set-url origin` 设回规范 GitHub 地址，零 `.tmp-*` 残留；
     3. `syncMidsceneSkills`：本地目录存在未提交改动时返回 `{ ok: false, action: 'dirty' }` 拒绝覆盖；无 `git` 时立刻返回 `{ ok: false, action: 'no-git' }`；
     4. `installMidsceneCli`（`network.npm.strategy === 'mirror'` + 已探测本机浏览器）：优先传 `--registry https://registry.npmmirror.com`，传 `PUPPETEER_SKIP_DOWNLOAD=true`；若首源失败自动 fallback 到 `https://registry.npmjs.org`；
     5. `installMidsceneCli`（镜像模式 + 本机无浏览器）：不设置 `PUPPETEER_SKIP_DOWNLOAD=true`，自动设置 `PUPPETEER_DOWNLOAD_BASE_URL=https://npmmirror.com/mirrors/chrome-for-testing`；
     6. `checkNodeCompatForMidscene`：`v20.17.0` → `ok: false`；`v20.19.0` / `v22.12.0` / `v24.22.1` → `ok: true`；
     7. `checkMidsceneModelEnv`：仅返回 `configured`/`present`/`missing`，序列化 JSON 中绝不包含传入的测试 API Key 字符串；
     8. `checkMidsceneUpstream`：离线报错不抛栈；检测到新 SHA 返回 `outdated: true, updateCommand: 'shipgate engines update midscene'`。
   - 在 `test/engines.test.mjs` 追加 2 条新用例：
     - `buildGithubCandidates` 传入 `network`（`strategy: 'mirror'`）时镜像优先、原生兜底；
     - `installCbhCli` 传入 `network`（`pypi.strategy: 'mirror'`）时国内 PyPI 源优先。
   - 在 `test/core.test.mjs` 追加 1 条 Windows 裸命令 `.cmd` 自动解析用例（`skip: process.platform !== 'win32'`）：将临时目录加入 `PATH`，验证 `run('my-shim', ['ok'])` 能解析并执行 `my-shim.cmd`。
3. **多端精确修改清单**
   - `src/lib/exec.mjs`（锚点 `run`）：按 §2.4 在 Windows 上解析无扩展名裸命令的 `.cmd`/`.bat` 路径。
   - `src/lib/midscene.mjs`（新建）：按 §2.3 实现全部导出函数与常量。
   - `src/lib/cbh.mjs`（锚点 `DEFAULT_GITHUB_MIRRORS`、`buildGithubCandidates`、`buildPypiCandidates`、`syncCbhSource`、`installCbhCli`）：
     - 复用 `src/lib/network.mjs` 的常量与 `orderGithubCandidates`/`orderPypiCandidates`；
     - `buildGithubCandidates({ ..., network = null })` 与 `buildPypiCandidates({ ..., network = null })` 保持旧参数调用输出不变；
     - `syncCbhSource` 与 `installCbhCli` 新增可选 `network = null` 参数并透传。
   - `src/lib/engines.mjs`（锚点 `checkEngines`、`reportEngines`、`missingEngineHints`）：
     - 新增 `resolveMidscene(cwd)` 与 `checkEngines(ctx)` 中的 `midscene` 条目（含 `required: true`、`webBin`、`cliBin`、`bin`、`version`、`install: 'shipgate engines install midscene'`、`repoUrl`、`skillsRepoUrl`、`onPath`）；
     - 标记 `aislop.required = true`、`cbh.required = false`；
     - `reportEngines` 缺失必填引擎时打印 `[必选]` 标记。
4. **必须同步迁移的旧测试清单**
   - 核查 `test/engines.test.mjs`（8 条旧用例必须 100% 保持通过，不得修改旧断言！）与 `test/topology.test.mjs`（`checkEngines` 与 `missingEngineHints` 用例必须 100% 保持通过）。
5. **精确验证与过闸命令**
   - `node --test test/network.test.mjs test/midscene.test.mjs test/engines.test.mjs test/core.test.mjs test/topology.test.mjs test/security.test.mjs`
   - `node scripts/check-sensitive.mjs`
   - `node bin/shipgate.mjs quality --changes`
6. **显式 Git 提交白名单**
   - `git add src/lib/exec.mjs src/lib/midscene.mjs src/lib/cbh.mjs src/lib/engines.mjs test/midscene.test.mjs test/engines.test.mjs test/core.test.mjs`
   - 提交信息：`feat(engines): 新增 Midscene 引擎管理并接入网络探测与 Windows npm 垫片修复 [CHG-20261216-midscene-engine-network-probe]`
7. **部署与运行态验真映射**
   - 无长驻进程；本地单测验证完毕即通过。
8. **回滚与 TRAP 警示框**
   - 回滚：`git revert <M2-sha>`。
   - **TRAP #1**：`test/midscene.test.mjs` 中测试 `checkMidsceneModelEnv` 时，构造的假 key **绝不能**匹配 `src/lib/sensitive.mjs` 的 `sk-[A-Za-z0-9]{20,}` 或 `ghp_...` 正则！请像 `test/security.test.mjs` 一样用 `const P = (...a) => a.join('')` 或无前缀短测试串 `'demo-midscene-key'`！
   - **TRAP #2**：`resolveMidscene` 校验 `midscene-web` 与 `midscene` 时，用 `which('midscene-web')` 与 `which('midscene')`；不要调用无超时的子进程。

---

### Milestone M3 · CLI 命令、`install` 默认必选部署、`doctor` / `update` / `gates` 整合

1. **目标、依赖与并行属性**
   - `depends_on: [M2]` ｜ `parallel_safe_with: []`
   - 打通 `shipgate engines probe|status|install|update`、`shipgate install` 默认部署 Midscene（与 `--skip-midscene`）、`shipgate doctor`、`shipgate update --check`、`shipgate gates` 与 `help()`。
2. **先写红测（TDD 钉死）**
   - 新建 `test/engines-cli.test.mjs`（使用 `scratch` + `--require` 注入 `offline-fetch` stub 与独立 `HOME`/`SHIPGATE_STATE_DIR`），覆盖 6 条 CLI 端到端单测：
     1. `node bin/shipgate.mjs engines probe --json`（设 `SHIPGATE_NETWORK_MODE=mirror`）→ 退出码 `0`，JSON 含 `mode: 'mirror'`、`github.strategy: 'mirror'`、`npm.strategy: 'mirror'`；
     2. `node bin/shipgate.mjs engines status --json`（空 `HOME` + 离线 stub）→ 退出码 `0`，JSON 含 `engines.midscene`、`midsceneSource`、`midsceneEnv`；
     3. `node bin/shipgate.mjs engines status --strict`（极简 `PATH` 缺 `aislop`/`midscene`）→ 退出码 `3`；
     4. `node bin/shipgate.mjs engines install nope` → 退出码 `2`（提示可选 `midscene | cbh | aislop | all`）；
     5. `node bin/shipgate.mjs install --dry-run --harness qwen` → 退出码 `0`，输出包含 `Midscene` 必选引擎部署计划与网络探测提示；
     6. `node bin/shipgate.mjs install --yes --harness qwen --skip-midscene` → 退出码 `0`，输出包含跳过 Midscene 提示且不触发网络克隆。
3. **多端精确修改清单**
   - `src/commands/engines.mjs`：
     - 新增 `probe` 子命令：`shipgate engines probe [--json]`；
     - `status` / `check`：打印 `aislop [必选]`、`midscene [必选]`（含 `web-infra-dev/midscene`、`web-infra-dev/midscene-skills`、本地技能数、Node 兼容性、浏览器路径、模型变量状态、上游更新）、`cbh [可选]`；支持 `--strict`（`aislop` 或 `midscene` 任一未就绪返回退出码 `3`）；
     - `install` / `update`：合法目标集合更新为 `new Set(['midscene', 'cbh', 'aislop', 'all'])`；执行前先调用 `await probeNetworkEnv({ cfg: ctx.cfg })` 并打印探测策略；
     - `installOrUpdateAislop(ctx, { upgrade, network })`：显式 `which('npm')` + `orderNpmRegistries` 跨源安装；
     - `installOrUpdateMidscene(ctx, { upgrade, network })`：先 `syncMidsceneSkills` 再 `installMidsceneCli`，全部成功才返回 `true`（任一失败打印详尽 attempts 与修复建议并返回 `false`）；
     - `installOrUpdateCbh(ctx, { upgrade, network })`：透传 `network`。
   - `src/commands/deploy.mjs`：
     - `install(ctx)`：默认部署 Midscene（`!dryRun && !skipMidscene`；`skipMidscene = Boolean(ctx.flags['skip-midscene'] || process.env.SHIPGATE_SKIP_MIDSCENE === '1')`）。若已完整就绪（`webBin && cliBin && midsceneSource.exists`）直接快速打印 `✔` 跳过重装；否则先跑一次 `probeNetworkEnv`（若同时带 `--with-cbh` 则复用同一份 `network` 对象避免重复探测），执行 `syncMidsceneSkills` + `installMidsceneCli`，失败时用 `log.warn` 明确告知用户补装命令但不破坏 harness 部署退出码；
     - `doctor(ctx)`：在「引擎」节展示 `midscene` 上游链接、本地技能数、浏览器、Node 兼容、模型变量配置提示与上游更新提醒，`--json` 输出同步包含 `midsceneSource` 与 `midsceneEnv`；
     - `update(ctx)`：`--check` 同时调用 `checkMidsceneUpstream({ cfg: ctx.cfg, force: true })` 并在文本与 `--json` 输出中报告 Midscene 上游状态；
     - `src/lib/update.mjs`：顺手将 `selfUpdate()` 改为通过 `which('npm')` 调用，确保 Windows 自更新可用。
   - `src/commands/gates.mjs`：确认 `listGates` 正确展示 `midscene` 状态与缺失提示（`midscene` 已在 `checkEngines` 中，检查文本输出是否自然）。
   - `src/cli.mjs`：`help()` 补充 `shipgate engines probe`、`shipgate engines install midscene`、`shipgate engines status --strict`、`--skip-midscene` 与 Midscene 必选引擎说明。
4. **必须同步迁移的旧测试清单**
   - 重点回归 `test/harness-coverage.test.mjs`（特别是离线沙箱 `install --yes --harness qwen` + `doctor` 用例，必须保持退出码 `0` 且不超时！）。
5. **精确验证与过闸命令**
   - `node --test test/engines-cli.test.mjs test/harness-coverage.test.mjs test/topology.test.mjs test/engines.test.mjs test/midscene.test.mjs test/network.test.mjs`
   - `node scripts/check-sensitive.mjs`
   - `node bin/shipgate.mjs quality --changes`
6. **显式 Git 提交白名单**
   - `git add src/commands/engines.mjs src/commands/deploy.mjs src/commands/gates.mjs src/cli.mjs src/lib/update.mjs test/engines-cli.test.mjs`
   - 提交信息：`feat(cli): 接入 engines probe 与 install 默认部署必选 Midscene 引擎 [CHG-20261216-midscene-engine-network-probe]`
7. **部署与运行态验真映射**
   - 暂不覆盖本机全局 `shipgate`；本机端到端部署留到 M9 使用已发布 npm 正式包验证。
8. **回滚与 TRAP 警示框**
   - 回滚：`git revert <M3-sha>`。
   - **TRAP**：在 `install(ctx)` 中若 `which('git')` 和 `which('npm')` 均为空（如 `test/harness-coverage.test.mjs` 的隔离环境），`probeNetworkEnv` 会迅速得到 503，随后 `syncMidsceneSkills` 和 `installMidsceneCli` 会毫秒级返回 `no-git`/`no-npm`，绝不能出现 90s 等待或异常抛出！

---

### Milestone M4 · 新建路由技能 `skills/shipgate-midscene`、跨技能联动与 `migrate-skillpack.mjs` 修复

1. **目标、依赖与并行属性**
   - `depends_on: [M3]` ｜ `parallel_safe_with: []`
   - 新建 `skills/shipgate-midscene/SKILL.md`，在 `shipgate`、`shipgate-install`、`debug-ui`、`code-debugger`、`ux-experience-audit`、`api-first-modular` 中建立路由引用，并修复 `scripts/migrate-skillpack.mjs` 硬编码 `+ 5` 与漏检内置 skill 的缺陷。
2. **先写红测（TDD 钉死）**
   - 在 `test/skillpack.test.mjs` 追加 2 条用例：
     1. `--check` 能够检出内置 `shipgate-*` skill 缺失 `name`/`description` 或 `name` 不合法的缺陷（当前代码会跳过 `SKIP_SKILLS` 导致漏检 → 先红！）；
     2. `--check` 统计总数与实际 `skills/` 下目录数动态一致（不再写死 `+ 5`）。
3. **多端精确修改清单**
   - `skills/shipgate-midscene/SKILL.md`（新建）：
     - Frontmatter：`name: shipgate-midscene`，`description:` 简明精准（确保 `name.length + description.length <= 1024`，建议 150–260 字符），覆盖前后端联调、UI E2E 视觉验证、Midscene 部署/网络探测/模型配置。
     - 正文内容必须包含：
       1. 定位与上游链接：`https://github.com/web-infra-dev/midscene`（主项目）与 `https://github.com/web-infra-dev/midscene-skills`（官方 Agent Skills）；明确提示 **Midscene ≥1.10 已下线 MCP，统一走 Skills + CLI**；
       2. 一键部署与本地网络探测：`shipgate engines probe` → `shipgate engines install midscene` / `shipgate engines update midscene` / `shipgate engines status --strict`；
       3. 本地托管官方技能按需读取路径：`~/.config/shipgate/engines/midscene-skills/skills/`（列出 6 个官方技能：`browser`、`vitest-midscene-e2e`、`computer-automation`、`android-automation`、`ios-automation`、`harmony-automation`），强调前后端联调优先按需读 `browser/SKILL.md`；
       4. 模型环境变量配置模板（`MIDSCENE_MODEL_API_KEY`、`MIDSCENE_MODEL_NAME`、`MIDSCENE_MODEL_BASE_URL`、`MIDSCENE_MODEL_FAMILY`，给出 DeepSeek V4.1 Flash `deepseek-flash` / `deepseek` 示例 + 提醒 `.env` 必须进 `.gitignore` 绝不提交密钥）；
       5. 前后端联调标准闭环步骤（启前后端服务 → `midscene-web connect --url http://localhost:<port>` / `--cdp` / `--bridge` → `act` / `assert` / `query` / `take_screenshot` → `close` → 清理 `midscene_run/` 产物）；
       6. Midscene 官方执行铁律（同步逐条执行、严禁后台跑 `midscene-web`、每次完成后汇报截图与断言实测证据）。
   - `skills/shipgate/SKILL.md`：路由表新增一行「前后端联调 / 页面交互验收 / UI 视觉 E2E」→ `shipgate-midscene`（`midscene-web` / `midscene`）。
   - `skills/shipgate-install/SKILL.md`：更新部署清单（`shipgate install --yes` 默认必装 Midscene、可加 `--skip-midscene`）、引擎稳健部署表新增 `Midscene` 与本地网络探测（`shipgate engines probe`）、更新 `v5` 区块说明与技能数 `33`。
   - `skills/debug-ui/SKILL.md`：在「阶段 2.5 Debug-Checkfix 闭环」补充使用 `shipgate-midscene` 做真浏览器视觉/交互验收，在「关联 Skill」表新增 `shipgate-midscene`。
   - `skills/code-debugger/SKILL.md`：在「技术栈与推荐检查」表补充「前后端联调 / Web UI E2E」行指向 `shipgate-midscene`，并在「关联 Skill」表新增 `shipgate-midscene`。
   - `skills/ux-experience-audit/SKILL.md`：在「五、执行 Checkfix 闭环」与「关联 Skill」表新增路由至 `shipgate-midscene` 用真浏览器复现与验证用户旅程。
   - `skills/api-first-modular/SKILL.md`：在全栈联调/验证段落补充通过 `shipgate-midscene` 完成端到端 UI 闭环验收（不破原有层级职责）。
   - `scripts/migrate-skillpack.mjs`：
     - 将 `'shipgate-midscene'` 加入 `SKIP_SKILLS`（`--apply` 迁移外部 full-dev 包时跳过覆盖内置 shipgate skill）；
     - 新增 `listAllSkills()`（列出 `skills/` 下除 `_archived` 外所有目录），在 `check()` 中校验**全部**技能目录的 `SKILL.md` 与 frontmatter，并动态统计 `full-dev` 与 `shipgate` 数量输出。
4. **必须同步迁移的旧测试清单**
   - 回归 `test/skillpack.test.mjs` 与 `test/harness-coverage.test.mjs`（确认 Kiro/Roo Code 最严 frontmatter 校验全部 33 个 skill 通过！）。
5. **精确验证与过闸命令**
   - `node scripts/migrate-skillpack.mjs --check`
   - `node --test test/skillpack.test.mjs test/harness-coverage.test.mjs`
   - `node scripts/check-sensitive.mjs`
   - `node bin/shipgate.mjs quality --changes`
6. **显式 Git 提交白名单**
   - `git add skills/shipgate-midscene/SKILL.md skills/shipgate/SKILL.md skills/shipgate-install/SKILL.md skills/debug-ui/SKILL.md skills/code-debugger/SKILL.md skills/ux-experience-audit/SKILL.md skills/api-first-modular/SKILL.md scripts/migrate-skillpack.mjs test/skillpack.test.mjs`
   - 提交信息：`feat(skills): 新增 shipgate-midscene 路由技能并打通前后端联调链路 [CHG-20261216-midscene-engine-network-probe]`
7. **部署与运行态验真映射**
   - 无长驻进程；待 M9 随 `0.6.0` 正式包同步到 15 个 harness。
8. **回滚与 TRAP 警示框**
   - 回滚：`git revert <M4-sha>`。
   - **TRAP**：`skills/shipgate-midscene/SKILL.md` 中**绝对不要**写任何真实 API Key 格式或本机路径；`name` 必须严格等于目录名 `shipgate-midscene`，`name + description` 总字符数必须 ≤ 1,024。

---

### Milestone M5 · 托管注入模板升级 `v5`（严守 ≤ 7,044 字节）与旧测迁移

1. **目标、依赖与并行属性**
   - `depends_on: [M3, M4]` ｜ `parallel_safe_with: []`
   - 升级 `templates/agents-snippet.md` 至 `v5`，纳入 Midscene 必选引擎、上游链接、本地网络探测与路由入口，同时严格把渲染字节控制在 `≤ 7,044` 字节；同步迁移 `test/inject.test.mjs`。
2. **先写红测（TDD 钉死）**
   - 更新 `test/inject.test.mjs`：
     - 将 `v4` 断言迁移为 `v5`；
     - 保留既有关键断言（`aislop doctor && cbh --help`、`pypi.org/simple`、`aislop scan . -d`、`shipgate security --scope`、`shipgate engines install cbh`、`shipgate engines update cbh`、`SHIPGATE_GITHUB_MIRROR`、`https://github.com/elementalsouls/Claude-BugHunter`、`hunt-*`、`install.ps1 -All`）；
     - 新增 Midscene 与网络探测断言：`https://github.com/web-infra-dev/midscene`、`https://github.com/web-infra-dev/midscene-skills`、`shipgate engines probe`、`shipgate engines install midscene`、`shipgate-midscene`、`midscene-skills`；
     - 新增显式字节预算断言：`Buffer.byteLength(renderBlock({ version: '0.0.0', min: 80 })) <= 7044`。
   - 先跑 `node --test test/inject.test.mjs` 确认红测。
3. **多端精确修改清单**
   - `templates/agents-snippet.md`：
     - 首行 `<!-- shipgate:begin v4 -->` → `<!-- shipgate:begin v5 -->`；
     - `32 个开发 skill` → `33 个开发 skill`；
     - 全周期技能入口表新增：`前后端联调 / UI 视觉 E2E` → `shipgate-midscene`（必选引擎 `Midscene`）；
     - 引擎节标题升级为 `### 引擎：质量（aislop）、前后端视觉 E2E（Midscene·必选）与外打安全（Claude-BugHunter / cbh）`；
     - 明确嵌入 `https://github.com/web-infra-dev/midscene`、`https://github.com/web-infra-dev/midscene-skills`、托管路径 `~/.config/shipgate/engines/midscene-skills`、`shipgate engines probe`（本地网络探测：直连 vs 国内镜像）、`shipgate engines install midscene` / `update midscene`、`midscene-web`；
     - 将原本冗长的重复描述收紧（保留所有核心命令、表格行与 `test/inject.test.mjs` 断言关键字），实测执行：
       `node -e "import('./src/inject/render.mjs').then(m => console.log('BYTES:', Buffer.byteLength(m.renderBlock({ version: '0.6.0', min: 80 }))))"`
       确保输出 **≤ 7,044 字节**（建议 `6,500–6,950` 字节）！
4. **必须同步迁移的旧测试清单（极高杠杆！）**
   - `test/inject.test.mjs`：显式把 `v4` 改为 `v5` 并追加 Midscene/网络探测断言。
   - 核查但**无需修改**的旧测（跑一遍确认全绿）：
     - `test/harness-coverage.test.mjs`（第 98 行自动测 `renderBlock + 256 <= DEFAULT_BLOCK_ROOM`，是本 M 最核心的守门测试！）；
     - `test/rule-limit.test.mjs`（动态读 `expectedBlockVersion()`，自动跟到 `v5`）；
     - `test/topology.test.mjs`（动态读 `expectedBlockVersion()`）；
     - `test/drift-eol.test.mjs`、`test/fleet-ops.test.mjs`、`test/fleet-ops-fit.test.mjs`。
5. **精确验证与过闸命令**
   - `node --test test/inject.test.mjs test/harness-coverage.test.mjs test/rule-limit.test.mjs test/topology.test.mjs test/drift-eol.test.mjs test/fleet-ops.test.mjs test/fleet-ops-fit.test.mjs`
   - `node scripts/check-sensitive.mjs`
6. **显式 Git 提交白名单**
   - `git add templates/agents-snippet.md test/inject.test.mjs`
   - 提交信息：`feat(inject): 托管区块升级 v5 纳入 Midscene 必选引擎与网络探测 [CHG-20261216-midscene-engine-network-probe]`
7. **部署与运行态验真映射**
   - 待 M9 重装本机 15 个 harness 刷新至 `v5`，并实测确认 Antigravity 规则文件字节 `< 24,000`。
8. **回滚与 TRAP 警示框**
   - 回滚：`git revert <M5-sha>`。
   - **TRAP**：中文字符在 UTF-8 下占 3 字节！每增减一行中文都会变动 60–150 字节。改完 `templates/agents-snippet.md` 后**必须**实测 `Buffer.byteLength`，严禁肉眼估算，且不要动 `DEFAULT_BLOCK_ROOM` 数值来掩盖膨胀！

---

### Milestone M6 · 双语 README、架构/闸门/Harness 文档与 `package.json` 描述齐头并进

1. **目标、依赖与并行属性**
   - `depends_on: [M4, M5]` ｜ `parallel_safe_with: []`
   - 将文档层全面同步至 `33` 个 skill、`v5` 托管区块、Midscene 必选视觉 E2E 引擎、本地网络探测与 CI/CD 发布流程。
2. **先写红测（TDD 钉死）**
   - 本 M 为纯文档/元数据同步；一致性断言将在 M7 的 `scripts/check-release-consistency.mjs` 与 `test/release-consistency.test.mjs` 中自动钉死。
3. **多端精确修改清单**
   - `README.md` 与 `README.zh-CN.md`：
     - `32` → `33`（含 `shipgate-midscene` 加入技能表）；`v4` → `v5`；
     - 引擎托管章节升级覆盖三大引擎：`aislop`（质量与本地安全）、`Midscene`（必选·前后端视觉 E2E，附 `https://github.com/web-infra-dev/midscene` 与 `https://github.com/web-infra-dev/midscene-skills`、托管安装与零源码搬运说明）、`Claude-BugHunter`（可选·授权外打渗透）；
     - 突出**本地网络环境前置探测**（`shipgate engines probe`，自动在直连与国内镜像之间择优并全量兜底）；
     - 补充或对齐「CI/CD 与发版流程」小节（明确 tag `v*` 走 OIDC Trusted Publishing 与 `npm run release:check` 预检）。
   - `docs/ARCHITECTURE.md`：`32` → `33`（`27 full-dev + 6 shipgate`），数据落点补充 `~/.config/shipgate/engines/midscene-skills`、`~/.cache/shipgate/last-midscene-update-check.json`，分层表补充 `src/lib/network.mjs` 与 `src/lib/midscene.mjs`。
   - `docs/GATES.md`：补充 `midscene` 必选引擎定位（不改变四道闸格局，而是作为前后端联调/视觉 E2E 必选路由引擎）、`shipgate engines probe` 与 `shipgate engines status --strict`。
   - `docs/HARNESS.md`：如提及 `32` / `v4` / `engines`，同步更新为 `33` / `v5` / Midscene 与网络探测说明（动手前先 `grep -n "32\|v4\|cbh"` 精准定位）。
   - `AGENTS.md`：目录地图 `32 个 skill` → `33 个 skill`；「改代码前必须做」补充 `node scripts/check-release-consistency.mjs`；「不要做的事」补充「不要把 Midscene 或 `midscene-skills` 源码复制进本仓库」。
   - `package.json`：更新 `description` 中的 `32 dev skills` → `33 dev skills`（并提及 Midscene visual E2E & local network detection）；**本 M 暂不升 `version`，升版留到 M8 单独做 release commit！**
4. **必须同步迁移的旧测试清单**
   - 无。
5. **精确验证与过闸命令**
   - `node scripts/check-sensitive.mjs`
   - `node --test "test/*.test.mjs"`
   - `node scripts/migrate-skillpack.mjs --check`
6. **显式 Git 提交白名单**
   - `git add README.md README.zh-CN.md docs/ARCHITECTURE.md docs/GATES.md docs/HARNESS.md AGENTS.md package.json`
   - 提交信息：`docs: 同步 Midscene 必选引擎、本地网络探测与 33 技能文档 [CHG-20261216-midscene-engine-network-probe]`
7. **部署与运行态验真映射**
   - 无。
8. **回滚与 TRAP 警示框**
   - 回滚：`git revert <M6-sha>`。
   - **TRAP**：同步更新英文 `README.md` 与中文 `README.zh-CN.md`，不得漏一侧；文档内严禁出现任何本地开发路径。

---

### Milestone M7 · CI/CD、发布检查与一致性管理硬化

1. **目标、依赖与并行属性**
   - `depends_on: [M1, M2, M3, M4, M5, M6]` ｜ `parallel_safe_with: []`
   - 补齐 `ci.yml` 与 `release.yml` 门禁一致性缺口，新增 `scripts/check-release-consistency.mjs` 锁死版本/技能数/字节上限/工作流对齐/tarball 白名单。
2. **先写红测（TDD 钉死）**
   - 新建 `test/release-consistency.test.mjs`，覆盖 4 条用例：
     1. 校验 `scripts/check-release-consistency.mjs` 在当前仓返回退出码 `0`（新建脚本前运行先红）；
     2. 校验 `.github/workflows/ci.yml` 与 `.github/workflows/release.yml` 均包含敏感扫描、单测、技能包体检、发布一致性检查、契约闸、质量闸（固定 `aislop@0.23.0`）、本地安全闸与 `npm pack --dry-run`；
     3. 校验 `package.json` `scripts` 包含 `release:check`、`test`、`skillpack:check`、`sensitive:check`；
     4. 构造一份故意写错技能数（如把模板改成 `32 个开发 skill`）的临时检查输入，证明一致性检查函数确实能判红（防恒真假绿！）。
3. **多端精确修改清单**
   - `scripts/check-release-consistency.mjs`（新建，导出纯函数 `runConsistencyChecks(root)` 方便单测 + CLI 入口）：
     1. 校验 `package.json`：`name === 'shipgate-cli'`、`version` 满足 `/^\d+\.\d+\.\d+$/`、`files` 包含 `bin`, `src`, `skills`, `commands`, `agents`, `templates`, `scripts`, `docs`；
     2. 校验技能数一致：扫描 `skills/` 下有效技能目录数 `N`，核对 `templates/agents-snippet.md`、`package.json` `description`、`README.md`、`README.zh-CN.md` 中声明的技能数与 `N` 一致；
     3. 校验托管区块字节余量：`Buffer.byteLength(renderBlock({ version: pkg.version, min: 80 })) + 256 <= DEFAULT_BLOCK_ROOM`；
     4. 校验 CI/Release 工作流对齐：同时读取 `.github/workflows/ci.yml` 与 `.github/workflows/release.yml`，确认两者均包含：
        - `node scripts/check-sensitive.mjs`
        - `node --test test/*.test.mjs`
        - `node scripts/migrate-skillpack.mjs --check`
        - `node scripts/check-release-consistency.mjs`
        - `node bin/shipgate.mjs spec check`
        - `aislop@0.23.0`
        - `node bin/shipgate.mjs quality .`
        - `node bin/shipgate.mjs security .`
        - `npm pack --dry-run`
     5. 校验 `npm pack --dry-run --json`（可用 `--skip-pack` 跳过以加速某些单测，默认执行）：确认包体包含 `src/lib/network.mjs`、`src/lib/midscene.mjs`、`skills/shipgate-midscene/SKILL.md`、`templates/agents-snippet.md`，且**不包含** `tasks/`、`.aislop/`、`cache/`、`shipgate/`。
   - `.github/workflows/ci.yml`：
     - `verify`（矩阵 `node: [20, 22, 24]`）：
       1. `node scripts/check-sensitive.mjs`
       2. `node --test test/*.test.mjs`
       3. 干净 HOME 离线隔离回归：`HOME="$RUNNER_TEMP/sg-empty-home" node --test test/engines.test.mjs test/midscene.test.mjs test/network.test.mjs test/harness-coverage.test.mjs`
       4. `node scripts/migrate-skillpack.mjs --check`
       5. `node scripts/check-release-consistency.mjs`
       6. `node bin/shipgate.mjs spec check`
       7. `npm pack --dry-run`
     - `quality`（`node: 22`）：
       1. `npm i -g aislop@0.23.0`
       2. `node bin/shipgate.mjs quality .`
       3. `node bin/shipgate.mjs security .`
   - `.github/workflows/release.yml`：
     - `verify`（`node: 22`）：补齐 `node scripts/check-sensitive.mjs`、`node --test test/*.test.mjs`、`node scripts/migrate-skillpack.mjs --check`、`node scripts/check-release-consistency.mjs`、`node bin/shipgate.mjs spec check`、`npm i -g aislop@0.23.0`、`node bin/shipgate.mjs quality .`、`node bin/shipgate.mjs security .`、`npm pack --dry-run`；
     - `publish`：保留全部 OIDC Trusted Publishing、npm `^11.15.0` 升级、tag 与 `package.json` 版本强一致性校验、幂等 `npm view` 检测、`npm publish --access public`。
   - `package.json`：在 `scripts` 中增加 `"release:check": "node scripts/check-release-consistency.mjs"`。
4. **必须同步迁移的旧测试清单**
   - 无；全量运行 `node --test "test/*.test.mjs"`。
5. **精确验证与过闸命令**
   - `node scripts/check-release-consistency.mjs`
   - `node --test "test/*.test.mjs"`
   - `python -c "import yaml,sys; [yaml.safe_load(open(p, encoding='utf-8')) for p in sys.argv[1:]]" .github/workflows/ci.yml .github/workflows/release.yml`（若系统无 PyYAML，则用 Node 检查语法缩进与正则，或 `gh workflow view` 复核）
   - `node scripts/check-sensitive.mjs`
   - `node bin/shipgate.mjs spec check`
   - `node bin/shipgate.mjs quality .`
   - `node bin/shipgate.mjs security .`
6. **显式 Git 提交白名单**
   - `git add scripts/check-release-consistency.mjs .github/workflows/ci.yml .github/workflows/release.yml package.json test/release-consistency.test.mjs`
   - 提交信息：`ci(release): 对齐 ci 与 release 全量门禁并新增发布一致性校验 [CHG-20261216-midscene-engine-network-probe]`
7. **部署与运行态验真映射**
   - 推送后将在 M8 通过 GitHub Actions 真实执行验证。
8. **回滚与 TRAP 警示框**
   - 回滚：`git revert <M7-sha>`。
   - **TRAP #1**：`ci.yml` 的 `verify` 跑在 `ubuntu-latest`，`RUNNER_TEMP` 目录必须先 `mkdir -p "$RUNNER_TEMP/sg-empty-home"`！
   - **TRAP #2**：`scripts/check-release-consistency.mjs` 调用 `npm pack --dry-run --json` 在 Windows 上必须使用 `which('npm')`（或复用 `src/lib/exec.mjs` 的 `run`），否则会再次踩中 Windows `npm.CMD` `ENOENT` 坑！
   - **TRAP #3**：`check-release-consistency.mjs` 在 `check-sensitive.mjs` 扫描下绝不可含任何真实路径。

---

### Milestone M8 · 全量过闸、发版 `0.6.0`、推送 `main` + `v0.6.0` 并核验 CI 与 npm 正式包

1. **目标、依赖与并行属性**
   - `depends_on: [M7]` ｜ `parallel_safe_with: []`
   - 完成升版 `0.5.2` → `0.6.0`、推送 `main`、等待 `ci` 全绿、打 `v0.6.0` tag 并推送、等待 `release` 流水线经 OIDC 发布至 npm，并对 npm 线上包体做实测校验。
2. **发版前全量本地过闸清单（全部必须退出码 `0`）**
   - `node scripts/check-sensitive.mjs`（0 命中）
   - `node scripts/check-sensitive.mjs --history`（确认新提交历史 0 命中）
   - `node --test "test/*.test.mjs"`（0 fail）
   - 干净空 `HOME` 隔离回归（临时设 `HOME` / `USERPROFILE` 到临时目录跑 `engines` / `midscene` / `network` / `harness-coverage` 单测，测完删临时目录）
   - `node scripts/migrate-skillpack.mjs --check`（33 技能全过）
   - `node scripts/check-release-consistency.mjs`（全过）
   - `node bin/shipgate.mjs spec check`（27 个契约成立）
   - `node bin/shipgate.mjs quality .`（score ≥ 80，0 error）
   - `node bin/shipgate.mjs security .`（local 静态，0 error）
   - `npm pack --dry-run`
3. **升版、推送与监控步骤**
   - 将 `package.json` `"version"` 从 `"0.5.2"` 改为 `"0.6.0"`（保持 LF 换行）；
   - `git add package.json`
   - `git commit -m "chore(release): ShipGate 0.6.0 — 嵌入 Midscene 必选引擎与本地网络探测 [CHG-20261216-midscene-engine-network-probe]"`
   - `git push origin main`
   - 监控 GitHub Actions `ci` 流水线：`gh run list --workflow ci.yml --limit 3`，用 `gh run watch <run-id> --exit-status` 等待 Node 20 / 22 / 24 + quality/security **全绿**；若红，立刻排查修复并重推，**ci 不绿绝不打 tag**！
   - `ci` 全绿后：`git tag v0.6.0` → `git push origin v0.6.0`；
   - 监控 GitHub Actions `release` 流水线：`gh run list --workflow release.yml --limit 3`，用 `gh run watch <run-id> --exit-status` 等待 `verify` 与 `publish` **全绿**；
   - 核验 npm 正式包：
     - `npm view shipgate-cli@0.6.0 version dist.shasum --registry https://registry.npmjs.org`（若 CDN 短暂延迟可等待 10–20s 重试最多 5 次）；
     - 在系统临时目录中执行 `npm pack shipgate-cli@0.6.0 --registry https://registry.npmjs.org`，解压检查包体包含 `src/lib/network.mjs`、`src/lib/midscene.mjs`、`skills/shipgate-midscene/SKILL.md`、`templates/agents-snippet.md` 且不含 `tasks/`/`.aislop/`/`cache/`，核验完立刻删除该临时目录！
4. **记录证据**
   - 将 `ci` run ID、`release` run ID、npm `version` & `shasum` 与包体校验结果写入 `evidence/M8-verification.md`（脱敏）。
5. **回滚与 TRAP 警示框**
   - **TRAP**：npm 发布不可撤销覆写同版本号；因此 **必须先等 `main` 的 `ci.yml` 全绿后再打 `v0.6.0` tag**！若 `release.yml` 因网络抖动失败，修复后若 `0.6.0` 尚未上 npm 可重跑；若已上 npm 则需升 `0.6.1`。

---

### Milestone M9 · 本机部署 `shipgate-cli@0.6.0` 正式版 + Midscene 框架内端到端实测验收 + 回填 TRACEABILITY

1. **目标、依赖与并行属性**
   - `depends_on: [M8]` ｜ `parallel_safe_with: []`
   - 在本机完成真实已发布的 `shipgate-cli@0.6.0` 全局部署、全部已探测 harness 升级至 `v5` + `33` 技能、以及 Midscene 在 ShipGate 框架内的真实端到端部署与可用性验证。
2. **本机端到端部署与验收步骤（逐条实测，不跳步）**
   1. **全局安装正式包**：
      - `npm i -g shipgate-cli@0.6.0 --registry https://registry.npmjs.org`
      - 校验 `shipgate --version` 输出 `0.6.0`；
   2. **实测本地网络探测**：
      - `shipgate engines probe` 与 `shipgate engines probe --json`（确认输出本机 GitHub / npm / PyPI 延迟、代理状态与择优策略，退出码 `0`）；
   3. **干跑与全量部署（自动触发必选 Midscene 部署）**：
      - `shipgate install --dry-run`（确认列出所有已探测 harness 与 Midscene 必选引擎部署计划）；
      - `shipgate install --yes`（自动刷新 15 个 harness 到 `v5` + `33` 技能，并自动探测本地网络、托管克隆 `web-infra-dev/midscene-skills` 到 `~/.config/shipgate/engines/midscene-skills`、全局安装 `@midscene/web` & `@midscene/cli`）；
      - 若因瞬时网络抖动 `install` 提示 Midscene 告警，立即执行 `shipgate engines install midscene` 补齐直至退出码 `0`；
   4. **主机安全红线复核**：
      - 确认 `shipgate policy` 显示 `pi` / `dsh` 既有策略未被破坏；
      - 确认 Antigravity 规则文件字节数 `< 24,000`（`shipgate doctor` 无 `RULE_BLOCK_TRUNCATED`）；
   5. **全量端到端验真命令（全部必须退出码 `0`）**：
      - `shipgate doctor`（exit `0`：15 harness 一致、`33/33` skills、`v5` 区块、`aislop` OK、`midscene` CLI + `midscene-skills` 6 skills OK、`cbh` OK）
      - `shipgate status --strict`（exit `0`）
      - `shipgate engines status --strict`（exit `0`）
      - `shipgate gates`（exit `0`，显示 `aislop ok`、`midscene ok`、`cbh ok`）
      - `midscene-web --help`（exit `0`）
      - `midscene --version` 与 `midscene --help`（exit `0`）
      - 验证 `~/.config/shipgate/engines/midscene-skills/skills/browser/SKILL.md` 存在且技能目录数 ≥ 6；
      - 验证任意受管 harness 技能根（如 `~/.claude/skills/shipgate-midscene/SKILL.md`、`~/.gemini/config/skills/shipgate-midscene/SKILL.md`、`~/.zcode/skills/shipgate-midscene/SKILL.md`、`~/.agents/skills/shipgate-midscene/SKILL.md`）已落盘最新 `shipgate-midscene` 技能。
   6. **测试产物清理 + 补录 TRACEABILITY + 终提交**：
      - 检查 `git status -sb` 确认无测试残留垃圾（保留既有 `.aislop/` 与 `cache/` 不动）；
      - 将 M1–M9 与全部 `AC-1`..`AC-18` 的真实实测输出（**严格脱敏，禁用盘符/用户名路径**）回填 `tasks/CHG-20261216-midscene-engine-network-probe/TRACEABILITY.md` 与 `evidence/M9-verification.md`；
      - 运行 `node scripts/check-sensitive.mjs`（确认 0 命中！）与 `node bin/shipgate.mjs spec check`；
      - 显式白名单提交并推送：
        `git add tasks/CHG-20261216-midscene-engine-network-probe/`
        `git commit -m "docs(chg): 补记 0.6.0 发布、npm 正式包与本机端到端部署实测 [CHG-20261216-midscene-engine-network-probe]"`
        `git push origin main`
      - 确认最终 `ci` workflow 为 `success`！

---

## §四 · 八大防呆雷区避坑表

| # | 雷区 | 本仓真实坑点 | 必守规避手段 |
|---|---|---|---|
| 1 | **脏工作区卷入雷** | 工作区存在未追踪 `.aislop/` 与 `cache/` | 严禁 `git add .` / `git add -A`；严禁删除这两个目录；每次 commit 前跑 `git diff --cached --name-only` |
| 2 | **敏感路径泄露雷** | `check-sensitive.mjs` 拦截盘符开发路径、用户目录路径、用户名、邮箱与 Token 前缀 | 所有代码/测试/文档/`TRACEABILITY.md`/`evidence/*.md` 统一用 `~`、`<repo-root>`、`<home>`；提交前必跑 `node scripts/check-sensitive.mjs` |
| 3 | **Windows `npm.CMD` 垫片雷** | Node 24 Windows 下 `spawnSync('npm', ...)` 直接 `ENOENT` | `src/lib/exec.mjs` 补齐裸命令 `.cmd` 解析，且所有 `npm` 调用显式用 `whichFn('npm')` |
| 4 | **Puppeteer 下载 Chromium 卡死雷** | `@midscene/cli` 依赖 `puppeteer`，默认从 `storage.googleapis.com` 拉 200MB | 本机已检出 Chrome/Edge 时默认注入 `PUPPETEER_SKIP_DOWNLOAD=true`；否则在镜像模式注入 `PUPPETEER_DOWNLOAD_BASE_URL=https://npmmirror.com/mirrors/chrome-for-testing` |
| 5 | **托管区块字节爆炸雷** | `DEFAULT_BLOCK_ROOM = 7300`，`v4` 已占 `7010B`（余量 34B）；Antigravity 上限 `24,000B` | `v5` 模板必须边加边精简，实测 `Buffer.byteLength(renderBlock({ version: '0.0.0', min: 80 })) <= 7044` |
| 6 | **离线沙箱旧测破坏雷** | `test/harness-coverage.test.mjs` 用 `fetch=503` + 极简 `PATH` 测 `install` 与 `doctor` | `install` 默认部署 Midscene 但离线/缺工具优雅告警不返非 0；`engines status --strict` 负责必选引擎 exit 3 |
| 7 | **PowerShell 5.1 语法与 `parseArgs` 雷** | PowerShell 5.1 不支持 `&&`；`parseArgs` 会把 flag 后紧跟位置参数吃成 flag 值 | PowerShell 用 `;` + `$LASTEXITCODE`；CLI 命令位置参数一律放 `--flag` 之前 |
| 8 | **测试临时目录垃圾雷** | `test/tmpdir.test.mjs` 禁止直接写 `os.tmpdir()` | 所有新测试一律 `import { scratch as tmp } from './tmpdir.mjs'` |

---

## §五 · 验收判据（AC-1 ~ AC-18，全部可执行）

- **AC-1** `node --test test/network.test.mjs` 退出码 `0`：覆盖直连优先、镜像优先、代理变量名识别不泄密、env/config 覆盖与全离线降级。
- **AC-2** `node --test test/midscene.test.mjs` 退出码 `0`：覆盖 `midscene-skills` 校验与镜像克隆原子落盘、脏目录拒绝覆盖、`@midscene/web` & `@midscene/cli` 镜像安装与 Puppeteer 浏览器下载控制、Node 兼容检测、模型变量脱敏检测与上游更新检测。
- **AC-3** `node --test test/engines.test.mjs` 退出码 `0`：既有 8 条 `cbh` 用例全部保持通过，新增网络探测透传用例通过。
- **AC-4** `node --test test/engines-cli.test.mjs` 退出码 `0`：验证 `engines probe --json`、`engines status --json`、`engines status --strict`（缺必选引擎返回 exit `3`）、`install --dry-run`、`install --skip-midscene` 与非法目标返回 exit `2`。
- **AC-5** `node scripts/migrate-skillpack.mjs --check` 退出码 `0`，报告 33 个技能目录（27 full-dev + 6 shipgate，含 `shipgate-midscene`）全部 frontmatter 合法。
- **AC-6** `node --test test/inject.test.mjs` 退出码 `0`：区块版本为 `v5`，包含 `web-infra-dev/midscene`、`web-infra-dev/midscene-skills`、`shipgate engines probe`、`shipgate engines install midscene`、`shipgate-midscene` 以及既有 `aislop`/`cbh` 全部断言，且 `Buffer.byteLength(renderBlock({ version: '0.0.0', min: 80 })) <= 7044`。
- **AC-7** `node --test test/harness-coverage.test.mjs` 退出码 `0`：包含 33 个 skill 的 Kiro/Roo Code 格式校验、`DEFAULT_BLOCK_ROOM` 字节守门与离线沙箱 `install`/`doctor` 回归全绿。
- **AC-8** `node scripts/check-release-consistency.mjs` 与 `node --test test/release-consistency.test.mjs` 退出码 `0`：验证 `ci.yml`/`release.yml` 门禁一致、技能数一致、区块余量达标与 `npm pack --dry-run` 白名单完整。
- **AC-9** `node --test "test/*.test.mjs"` 退出码 `0`（0 fail）；干净空 `HOME` 环境下 `test/engines.test.mjs`、`test/midscene.test.mjs`、`test/network.test.mjs`、`test/harness-coverage.test.mjs` 退出码 `0`。
- **AC-10** `node scripts/check-sensitive.mjs` 与 `node scripts/check-sensitive.mjs --history` 退出码 `0`（0 命中）。
- **AC-11** `node bin/shipgate.mjs spec check` 退出码 `0`（含本 CHG，全部契约成立）。
- **AC-12** `node bin/shipgate.mjs quality .` 退出码 `0`（score ≥ 80，0 error）且 `node bin/shipgate.mjs security .` 退出码 `0`（本地静态，0 error）。
- **AC-13** GitHub Actions `ci.yml`（针对 `0.6.0` 提交的 `main` push）在 Node 20 / 22 / 24 与 `quality` 任务全部 `completed / success`。
- **AC-14** GitHub Actions `release.yml`（针对 `v0.6.0` tag）`verify` 与 `publish` 全部 `completed / success`，且 `npm view shipgate-cli@0.6.0 version --registry https://registry.npmjs.org` 输出 `0.6.0`，正式包 tarball 解压核验无缺文件、无夹带脏目录。
- **AC-15** 本机全局安装 `npm i -g shipgate-cli@0.6.0 --registry https://registry.npmjs.org` 后，`shipgate --version` 输出 `0.6.0`，`shipgate engines probe` 退出码 `0` 并给出真实本地网络延迟与策略判断。
- **AC-16** 本机执行 `shipgate install --yes`（必选 Midscene 自动部署）后，`shipgate doctor`、`shipgate status --strict`、`shipgate engines status --strict` 全部退出码 `0`，且 `pi`/`dsh` 既有策略未受破坏、Antigravity 规则文件未触发 `RULE_BLOCK_TRUNCATED`。
- **AC-17** 本机端到端验证 Midscene 可用性：`midscene-web --help`、`midscene --version`、`midscene --help` 全部退出码 `0`；`~/.config/shipgate/engines/midscene-skills/skills/browser/SKILL.md` 存在且技能数 ≥ 6；受管 harness 技能根已落盘 `shipgate-midscene/SKILL.md`。
- **AC-18** `tasks/CHG-20261216-midscene-engine-network-probe/TRACEABILITY.md` 逐条回填实测证据、脱敏扫描 0 命中、推送后最终 `ci` workflow 为 `success`。

---

## §六 · 回滚总策略

- **代码层回滚**：M1–M7 为独立语义 commit，按逆序 `git revert` 即可无损撤回。
- **发版层回滚**：npm 不可覆写已发布版本；若 `0.6.0` 存在致命回归，执行 `npm dist-tag add shipgate-cli@0.5.2 latest` 或修复后发布 `0.6.1`。
- **本机部署回滚**：`shipgate rollback <id>` 可恢复各 harness 注入文件备份；删除 `~/.config/shipgate/engines/midscene-skills` 与 `npm uninstall -g @midscene/web @midscene/cli` 即可移除本机 Midscene 托管产物。
