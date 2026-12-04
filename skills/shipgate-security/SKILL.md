---
name: shipgate-security
description: 安全闸使用方法（双模式：日常本地静态安全审计 + Claude-BugHunter / cbh 外打渗透专项模式）。当需要提交前查自家代码凭据泄露/注入/XSS，或做授权范围内的外部漏洞挖掘、接口面排序、按需读取 85 个 hunt-* skill、7-Question 门控与上游更新时使用。
---

# security 闸 — 双模式安全审计

ShipGate 的安全闸拆成两层，互不混淆：

1. **日常开发模式（默认，`shipgate security [dir]`）**：面向自家代码仓库的本地静态安全审计，**绝不向外网发探测包**，可随时在提交前或 `shipgate loop` DoD 里运行。
2. **外打渗透专项模式（显式 `--scope <scope.md>`）**：面向外部 Web/API/云资产的授权漏洞挖掘，委派 `Claude-BugHunter`（`cbh` + 本机预装的 85 个 `hunt-*` skill + 681 个披露案例模式库）。

## 硬红线（先读这条，再读其他）

1. **没有书面 `--scope` 绝不进入外打渗透模式**：`shipgate security --pentest` 缺 `--scope` 直接退出码 2 拒绝。
2. **主动探测永不自动执行**：外打模式永不接编辑钩子、永不在 `install` / `loop` 自动发探测包。
3. **只测 scope 内资产**：越界一条 URL 就可能违法，不是「顺手看看」。
4. **证据脱敏**：报告与日志绝不输出真实密钥、用户 PII、内网主机名。

---

## 模式一：日常本地静态安全审计（提交前必跑）

```bash
shipgate security                  # 全仓本地静态安全审计
shipgate security --changes        # 仅扫相对 HEAD 的改动
shipgate security --staged         # 仅扫 git 暂存区
shipgate security --json           # 机器可读 Verdict
```

它干三件事（全部本地运行，不发外网请求）：
1. **凭据与私钥扫描**（零外部依赖）：拦截明文 `PRIVATE KEY`、常见云/GitHub/npm/OpenAI API Token、带明文密码的连接串。
2. **`aislop` 静态安全规则层**：汇总 `security/*` 规则（`hardcoded-secret`、`shell-injection`、`sql-injection`、`eval`、`innerhtml`、`dangerously-set-innerhtml`、`unsafe-c-call`、`unsafe-deserialization`、`vulnerable-dependency`）。
3. **生态探测**：识别 lockfile（`package-lock.json`、`pnpm-lock.yaml`、`pyproject.toml`、`requirements.txt` 等）以及本机可选工具（`gitleaks`、`semgrep`、`pip-audit`）。

退出码：`0` 通过 / `1` 发现高危安全问题或明文凭据（必须先修复再提交）。

---

## 模式二：外打渗透专项模式（Claude-BugHunter / `cbh`）

- **上游仓库**：`https://github.com/elementalsouls/Claude-BugHunter`
- **本机预装位置**：`~/.config/shipgate/engines/claude-bughunter`（若本机已有 `~/.local/src/Claude-BugHunter` 自动兼容复用）
- **为什么预装源码到本地而不塞进 ShipGate git 仓**：保持 ShipGate 轻量且不 fork 上游，同时让所有智能体（ZCode / Antigravity / Codex / Claude / pi / dsh）都能在本地直接按需读取 85 个 `hunt-*` skill 和 `docs/disclosed-reports/` 案例库，既不撑爆上下文，也能发挥源项目 100% 威力。

### Agent-First 稳健安装与更新（内置国内 GitHub 镜像 + PyPI fallback）

```bash
# 一键预装（原生 GitHub → ghfast.top → gh-proxy.com → mirror.ghproxy.com 自动 fallback；
# CLI 安装优先 pipx，否则 pip 依次尝试 pypi.org → 清华源 → 阿里源）
shipgate engines install cbh

# 查看状态：cbh 二进制、本机 85 个技能目录、侦察工具（subfinder / Go 版 httpx）、上游更新状态
shipgate engines status

# 上游有新提交时一键同步本机源码并升级 cbh CLI
shipgate engines update cbh

# 如需指定自己的镜像前缀：
SHIPGATE_GITHUB_MIRROR=https://ghfast.top/ shipgate engines install cbh
```

手动兜底（无 `pipx` 且需自行执行时）：
```bash
git clone --depth 1 https://github.com/elementalsouls/Claude-BugHunter ~/.config/shipgate/engines/claude-bughunter
python3 -m pip install --user -i https://pypi.org/simple ~/.config/shipgate/engines/claude-bughunter
# Windows PowerShell 把 python3 换成 python；原生 GitHub 不通时在 URL 前加 https://ghfast.top/
```

如需把 85 个 `hunt-*` 全局注册进 `~/.claude/skills`，到本机预装目录跑 `pwsh ./scripts/install.ps1 -All`；平时更推荐按需直读本机源码目录，不污染上下文。

### 外打标准流程

```bash
# 0. 校验授权范围 + 核查本机 85 技能源码、侦察工具与上游更新（绝不发包）
shipgate security --scope ./scope.md

# 1. 侦察（被动优先）
cbh recon <target>            # crt.sh + subfinder + Go 版 httpx
cbh surface <target>          # 按攻击面排序（先打哪里）
cbh diff <target>             # 与上次 recon 快照对比：新增了什么

# 2. 归类 + 按需读取本机 hunt-* skill 与披露模式库
cbh classify "<url>"          # 输出命中的 hunt-* 技能名（如 hunt-idor / hunt-ssrf）
# 然后直接读本机托管源码下的对应文件：
#   ~/.config/shipgate/engines/claude-bughunter/skills/<hunt-*>/SKILL.md
#   ~/.config/shipgate/engines/claude-bughunter/docs/disclosed-reports/<hunt-*>.md

# 3. 验证与出报告
cbh triage findings/<x>.md    # 7-Question Gate：是不是真发现
cbh report findings/<x>.md --platform h1 --out drafts/
cbh scope --help              # 导入程序方 scope 到 scope.md
```

### 外打配套侦察工具自检

`cbh recon` 可选依赖 `subfinder` 和 **ProjectDiscovery Go 版 `httpx`**（注意：Python 的 `httpx` 客户端库自带同名 CLI，不是安全侦察工具，`shipgate engines status` 会明确区分）：

```bash
go install github.com/projectdiscovery/subfinder/v2/cmd/subfinder@latest
go install github.com/projectdiscovery/httpx/cmd/httpx@latest
go install github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest
```

## findings 落盘规范

```
findings/<class>-<yyyy-mm-dd>.md
- 资产 / 端点
- 复现步骤（curl 或 Burp 原始请求）
- 影响（能拿到什么，谁受影响）
- 证据（响应片段，已脱敏）
- 7-Question 结论
- VRT 定级建议
```

## 别做的事

- 不把 `subfinder` / `httpx` 对未授权域名跑。
- 不跳过 `shipgate security` 本地静态审计直接提交含硬编码密钥/注入风险的代码。
- 不把低危卫生问题包装成高危漏洞——一律过 `cbh triage`。
