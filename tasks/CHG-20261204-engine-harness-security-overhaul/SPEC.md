---
change_id: CHG-20261204-engine-harness-security-overhaul
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
approved_by: maintainer
approved_at: 2026-12-04
---

# SPEC — 引擎整合闭环、高智能体适配升级与品牌化产品页

## 1. 架构与边界

沿用 ShipGate 零运行时依赖（仅 Node ≥ 20 内置模块）、ESM `.mjs`、统一 `Verdict` 输出与开源脱敏红线：

- `src/harness/index.mjs`：更新 `antigravity` 统一路径，新增内置 `zcode` 软约束 profile。
- `src/gates/quality.mjs` & `src/commands/gates.mjs`：透传 `--changes` / `--staged` / `--base`。
- `src/gates/security.mjs`：双模式（默认 `local` 静态安全审计；显式 `--scope` / `--pentest` 外打模式）。
- `src/lib/cbh.mjs` & `src/commands/engines.mjs`：`Claude-BugHunter` 本机源码托管、国内 GitHub 镜像 fallback 克隆/更新、PyPI 镜像 fallback 安装、外打工具探测、每日上游更新检查。
- `assets/dsh-extensions/aislop-hook/` & `src/commands/deploy.mjs`：扩展 `--hooks` 支持 `pi`、`antigravity` 与 `dsh`（安装 ShipGate 自带的轻量 dsh `aislop-hook` 扩展），并新增 `install --with-cbh` 预装入口。
- `templates/agents-snippet.md`（升级 `v4`）、`skills/`、`commands/debug.md`、`docs/`、`README.md`、`README.zh-CN.md`：同步更新。

## 2. 详细设计

### 2.1 高智能体 Harness Profile（`src/harness/index.mjs`）

| id | detect | skills | commands | agents | inject | gate |
|---|---|---|---|---|---|---|
| `antigravity` | `~/.gemini/antigravity` | `~/.gemini/antigravity/global_skills` | `~/.gemini/antigravity/global_workflows` | `null` | `~/.gemini/GEMINI.md` | `null` |
| `zcode` | `~/.zcode` | `~/.zcode/skills` | `~/.zcode/commands` | `null` | `~/.zcode/AGENTS.md` | `null` |
| `codex` | `~/.codex` | `~/.codex/skills` | `null` | `null` | `~/.codex/AGENTS.md` | `null` |

- 三者均不安装硬门控（`gate: null`）。
- `doctor` 不再硬编码输出「未纳入：zcode」。

### 2.2 `aislop` 增量扫描与全量 Hooks

1. `runQualityGate({ cwd, target, min, changes, staged, base, timeout })`：
   - `changes: true` → 追加 `--changes`；
   - `staged: true` → 追加 `--staged`；
   - `base: '<ref>'` → 追加 `--base <ref>`；
   - `evidence.scope` 回显 `'staged' | 'changes' | 'full'`。
2. `installAislopHooks(ctx, harnesses)`：
   - 走 `aislop hook install --<id>`：`claude`, `codex`, `cursor`, `gemini`, `pi`, `antigravity`。
   - 走 ShipGate 自带扩展安装：`dsh` → 复制 `assets/dsh-extensions/aislop-hook/` 到 `~/.dsh/extensions/aislop-hook/`（含 `index.js` + `package.json` `{"type":"module"}`），在 `tools/result` 监听 `edit`/`write`/`apply_patch`/`str_replace_editor`/`create_file`/`multi_edit`，异步调 `aislop hook pi` 协议，发现问题时通过 `agent.steer` 或 stderr 反馈，永不阻塞或炸毁回合，并打印 `cordis.patch.yml` 挂载示例。

### 2.3 安全闸双模式（`src/gates/security.mjs`）

| 调用形态 | 模式 | 行为 | 退出码 |
|---|---|---|---|
| `shipgate security [dir]`（含 `--changes` / `--staged` / `--base` / `--mode local`） | `local` | 绝不发网包。跑 3 层：1) 敏感信息 + 通用私钥/密钥规则；2) `aislop scan --json` 中的 `security/*` 规则；3) 本地依赖文件与可选工具（`npm`/`pip-audit`/`gitleaks`/`semgrep`）探测 | `0` 通过 / `1` 发现凭据泄露或 error 级安全漏洞 |
| `shipgate security --pentest`（无 `--scope`）或 `--mode pentest`（无 `--scope`） | `pentest` | **硬红线拒绝**：未提供书面范围 | `2` |
| `shipgate security --scope <file>`（含 `--dry-run`） | `pentest` | 校验 scope 文件存在且 ≥ 20 字；检查 `cbh` 可用性、本机 `Claude-BugHunter` 源码与 85 个 `hunt-*` skill 路径、外打配套工具（`subfinder` / Go 版 `httpx`，区分 Python `httpx`）与上游更新提示；**永不自动发探测包** | `0` 就绪 / `2` scope 非法 / `3` `cbh` 未装 |

- `src/loop/dod.mjs`：若 `TASK.md` DoD 含 `security`，只允许调用 `runSecurityGate({ cwd, mode: 'local' })`，绝不触发外打模式。

### 2.4 `Claude-BugHunter` 稳健预装、镜像 Fallback 与上游更新（`src/lib/cbh.mjs` + `src/commands/engines.mjs`）

- 上游权威仓库：`https://github.com/elementalsouls/Claude-BugHunter`
- 本机托管源码目录：`~/.config/shipgate/engines/claude-bughunter`；若该目录尚未初始化但 `~/.local/src/Claude-BugHunter` 已存在合法 git 检出，则自动发现并复用（`resolveCbhSource()`），零重复克隆。
- GitHub 镜像 fallback 顺序（支持 `SHIPGATE_GITHUB_MIRROR` 或 `cfg.engines.githubMirrors` 覆盖）：
  1. `https://github.com/elementalsouls/Claude-BugHunter.git`
  2. `https://ghfast.top/https://github.com/elementalsouls/Claude-BugHunter.git`
  3. `https://gh-proxy.com/https://github.com/elementalsouls/Claude-BugHunter.git`
  4. `https://mirror.ghproxy.com/https://github.com/elementalsouls/Claude-BugHunter.git`
  - 克隆写入临时目录，成功后再原子移动至目标目录；单源超时 90s；全部失败时如实列出已尝试源及各自报错。
- `cbh` CLI 安装 fallback：
  1. 若存在 `pipx`：`pipx install <localDir>`（升级用 `--force`）；
  2. 否则 `python/python3 -m pip install --user -i <index> <localDir>`，PyPI 源依次尝试 `https://pypi.org/simple` → `https://pypi.tuna.tsinghua.edu.cn/simple` → `https://mirrors.aliyun.com/pypi/simple/`。
- 上游更新检测（`checkCbhUpstream`）：
  - 缓存于 `~/.cache/shipgate/last-cbh-update-check.json`（按天节流，同日不重复请求）；
  - 对比本地 `git rev-parse HEAD` 与上游默认分支 SHA（超时 5s，离线/失败优雅返回 `{ ok: false }` 不抛栈）；
  - 发现上游落后时，在 `shipgate doctor`、`shipgate engines status`、`shipgate update --check`、`shipgate security --scope` 提示执行 `shipgate engines update cbh`。
- 新增命令：`shipgate engines [status|install|update] [cbh|aislop|all] [--force] [--json]`，并在 `shipgate install --with-cbh` 串接一键预装。

### 2.5 模板、Skill、Docs 与双语品牌 README

- `templates/agents-snippet.md` 升级至 `<!-- shipgate:begin v4 -->`：包含双模式安全闸、`quality --changes/--staged`、9 个内置 harness、`Claude-BugHunter` 上游链接 + 本机托管目录 + 按需读取 `hunt-*` skill 的约定 + `shipgate engines install/update cbh`（含国内镜像 fallback）。
- 同步更新 `skills/shipgate-security/SKILL.md`、`skills/shipgate-quality/SKILL.md`、`skills/shipgate-install/SKILL.md`、`skills/shipgate/SKILL.md`、`commands/debug.md`、`docs/HARNESS.md`、`docs/GATES.md`、`docs/ARCHITECTURE.md`。
- 使用 `taste` 美学体系打造英文 `README.md`（主页面）与中文 `README.zh-CN.md`（顶部互链），清晰突出产品定位、Agent-First 一键部署（含国内镜像稳健性）、四道闸、9-harness 矩阵、Loop 续航与安全双模式。

## 3. 验收判据（可执行）

- **AC-1** `allHarnesses(DEFAULTS)` 包含 `antigravity`（`detect: ~/.gemini/antigravity`、`skills: ~/.gemini/antigravity/global_skills`、`commands: ~/.gemini/antigravity/global_workflows`、`inject: ~/.gemini/GEMINI.md`、`gate: null`）与 `zcode`（`detect: ~/.zcode`、`skills: ~/.zcode/skills`、`commands: ~/.zcode/commands`、`inject: ~/.zcode/AGENTS.md`、`gate: null`）。
- **AC-2** `runQualityGate` 传入 `{ changes: true }`、`{ staged: true }`、`{ base: 'main' }` 正确传递 CLI 参数并在 `evidence.scope` 中准确回显。
- **AC-3** `installAislopHooks` 支持 `pi`、`antigravity` 与 `dsh`；为 `dsh` 安装 `~/.dsh/extensions/aislop-hook/index.js` + `package.json`（ESM 可导入，`apply(ctx)` 正常注册 `tools/result` 监听）。
- **AC-4** `runSecurityGate({ cwd })`（默认本地静态模式）在含明文 token/私钥的临时目录返回 `ok: false, code: 1`；在干净目录返回 `ok: true, code: 0` 且不发起任何网络探测。
- **AC-5** `runSecurityGate({ cwd, mode: 'pentest' })` 无 `--scope` 返回 `code: 2`；传合法 `--scope` 返回 `sourceRepo`、`localSourceDir`、`skillsDir`、`reconTools`、`updateCommand` 且不自动发包。
- **AC-6** `cbh` 镜像列表构造与 fallback 逻辑有完整单测：首源失败自动切下一镜像；自定义 `SHIPGATE_GITHUB_MIRROR` 优先生效；`checkCbhUpstream` 离线/超时返回 `{ ok: false }` 不抛栈。
- **AC-7** `node bin/shipgate.mjs engines status` 退出码 0，输出 `aislop` 与 `cbh` 状态（含本机源码路径与 `hunt-*` skill 数量）。
- **AC-8** `templates/agents-snippet.md` 为 `v4`，包含双模式安全闸、`shipgate engines`、国内镜像 fallback 与 `Claude-BugHunter` 上游链接。
- **AC-9** 英文 `README.md` 与中文 `README.zh-CN.md` 存在且互相链接，无敏感信息泄露。
- **AC-10** `node --test test/*.test.mjs`、`node scripts/migrate-skillpack.mjs --check`、`node scripts/check-sensitive.mjs`、`node bin/shipgate.mjs spec check` 全绿。
- **AC-11** 本机实测重部署后：`pi` / `dsh` 保持 `bypass` 不变；`zcode` / `antigravity` 同步到 `v4` 区块与最新 skills；`shipgate doctor` 退出码 0；`shipgate security` 与 `shipgate quality` 实测通过。
