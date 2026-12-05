<!-- shipgate:begin v4 -->
## ShipGate 闸链（`shipgate install` 维护的托管区块，勿手改区块内内容）

本机部署了 ShipGate {{VERSION}}：32 个开发 skill + 4 道闸 + 按 harness 分级的门控。

### 一件事先记住：先立契约，再写代码

任何非琐碎改动，先走 `ai-spec` skill 生成 `tasks/CHG-<id>/{PRD,SPEC,TRACEABILITY}.md`，再用 `shipgate spec check` 验证契约成立。没有契约的改动不算完成。

### 四道闸与触发时机

| 闸 | 什么时候过 | 命令 | 对应 skill |
|---|---|---|---|
| spec | 任何代码改动之前 | `shipgate spec check` | `ai-spec` / `shipgate-spec` |
| quality | 每次编辑后 / 提交前 | `shipgate quality [--changes\|--staged]` | `shipgate-quality` |
| security（日常） | 提交前 / 发布前（本地静态，不发包） | `shipgate security [--changes\|--staged]` | `shipgate-security` |
| security（外打） | 授权渗透 / 漏洞挖掘（必须给范围） | `shipgate security --scope <scope.md>` | `shipgate-security` |
| ship | 装 / 升级 / 换 harness 后 | `shipgate status` | `shipgate-install` |

### 全周期技能入口（按阶段找 skill）

| 阶段 | 用哪个 skill |
|---|---|
| 需求模糊 | `intent-grill` |
| 项目没基线 | `project-health-audit` |
| 写 PRD | `prd` |
| 工程契约 | `ai-spec` |
| 实现 | `goal-driven-development`（或用 `/ralph`、`/ralph-yolo` 循环） |
| 长任务 / 彻夜 | `loop-runner` · `overnight-playbook` |
| 子代理交接 | `subagent-contract` |
| 调试 | `code-debugger` / `debug-ui` |
| 审查 | `code-review` / `security-audit` / `ux-experience-audit` |
| 迭代与收尾 | `iteration-manager` / `nodejs-npm-auto-release` |
| 宿主环境初始化 | `dev-host-init` |
| 本机有哪些 agent、给所有 agent 装 skill、装了但不生效 | `agent-fleet-ops` |
| 复盘找可复用流程 | `discover-skill-opportunities` |

### 长任务 / 彻夜：进程外续航（`shipgate loop`）

- 干一半停、或要扛 `kill` → `shipgate loop --task <TASK.md> --budget 8h --overnight`；断了用 `shipgate loop --resume`。
- 记忆三层：`shipgate/STATE.md`（≤2KB，每轮必进）· `shipgate/FACTS.md`（命中才进，≤8KB）· `shipgate/LOG.jsonl`（永不进上下文）。
- 每轮注入硬顶 4KB；失忆/超限 → `shipgate context compact --deep`；冷启动 → `shipgate facts scan`。
- 与 pi 的 `/goal`、`/auto` 二选一；派子代理先写 `SUBAGENT-CONTRACT`，回报只写 STATE 增量。
- 退出码：`4`=卡死（看 `BLOCKED.md`）· `5`=预算停机（看 `GRACEFUL-STOP.md` 的续跑命令）。

### 门控分级（重要，别误判）

- **硬拦截**（进程级）：`pi`、`dsh` 等自由度高的 harness —— 装了 `enforce-rules` 扩展，并可通过 `shipgate install --hooks` 带上 `aislop` per-edit 钩子。
- **软约束**（高智能体，不建硬门控）：`claude`、`codex`、`gemini`、`cursor`、`kimi`、`antigravity`（`~/.gemini/config/` + `~/.gemini/GEMINI.md`）、`zcode`（`~/.zcode/`）、`kiro`、`trae`、`qoder`、`cline`、`codebuddy`、`qwen`、`workbuddy` —— 靠 skills + 注入文档 + 四道闸验收。

### 硬门控策略（仅 pi / dsh 生效）

```bash
shipgate policy                     # 看当前 policy 与受保护工作区
shipgate policy --add-protected <dir>
shipgate policy --mode enforce|bypass [--until 8h]
```

受保护工作区里的 `git stash/reset --hard/clean -f/checkout -- .` 等清场命令会被拦下；需要临时放宽用 `--mode bypass` 并说明原因。

### 引擎：slop 检测（aislop）与外打安全（Claude-BugHunter / cbh）

两者都装在 PATH 上一次，所有 harness 共用；缺了对应闸返回退出码 3，`shipgate doctor` / `shipgate engines status` 会给状态与安装命令。

- **上游源码**：`Claude-BugHunter` → `https://github.com/elementalsouls/Claude-BugHunter`
- **本机预装位置**：`~/.config/shipgate/engines/claude-bughunter`（兼容复用 `~/.local/src/Claude-BugHunter`），内含完整 **85 个 `hunt-*` skill** 与 `docs/disclosed-reports/` 模式库。
- **一键部署 / 更新（Agent-First，内置国内 GitHub 镜像 + PyPI fallback）**：

```bash
npm i -g aislop                          # quality 闸与本地安全规则引擎
shipgate engines install cbh             # 克隆源码（GitHub → 国内镜像自动 fallback）+ 装 cbh CLI
shipgate engines update cbh              # 上游有更新时同步本机源码与 cbh CLI
shipgate engines status                  # 查引擎、本地 85 技能路径、侦察工具与上游更新
aislop doctor && cbh --help              # 自检：aislop 四引擎应全 ready；cbh 无 --version，看子命令
# 若原生 GitHub 慢或断连，可先设 SHIPGATE_GITHUB_MIRROR=https://ghfast.top/ 再跑 shipgate engines install cbh
# 手动兜底（无 pipx）：先 clone 到 ~/.config/shipgate/engines/claude-bughunter，再 python3 -m pip install --user -i https://pypi.org/simple <该目录>
```

什么时候调谁：

| 目的 | 命令 |
|---|---|
| 判定改动能不能提交（快） | `shipgate quality --changes` 或 `shipgate quality --staged`（全仓用 `shipgate quality`） |
| 看具体哪些行是 slop / 机械修复 | `aislop scan . -d` → `aislop fix` → 结构性大改 `aislop agent` |
| 日常代码安全审计（不发网包） | `shipgate security [--changes\|--staged]`（凭据/私钥 + `aislop` `security/*` 规则） |
| 外打渗透：先确认授权范围 | `shipgate security --scope <scope.md>`（只校验范围与工具，不发包） |
| 外打渗透：侦察 / 归类 / 验证 | `cbh recon / surface / diff / classify / triage`，命中 `hunt-*` 后直接按需读本机托管源码下的 `skills/<hunt-*>/SKILL.md` |

如需把 85 个 `hunt-*` 全局注册进 `~/.claude/skills`：到本机预装目录跑 `pwsh scripts/install.ps1 -All`；平时按 `cbh classify` 指向按需读本地 `SKILL.md` 即可，不占上下文。当 `shipgate doctor` / `shipgate engines status` 提示上游有新提交时，运行 `shipgate engines update cbh` 保持最新。

调试走 `code-debugger` / `debug-ui` skill，纯提示词、不需要额外引擎。

### 硬规则

1. `quality` 不通过（score < {{MIN}} 或有 error 级发现）→ 先 `aislop fix`，不许带病提交。
2. `security` 日常提交前跑 `shipgate security`（本地静态，不发包）；外打渗透没有 `--scope` 会被拒绝（退出码 2），主动探测永不自动执行。
3. `spec` 不通过 → 补契约三件套，不许先写代码后补文档。
4. 排查入口：`shipgate doctor` / `shipgate engines status`；不知道怎么走就问 `shipgate gates`。
5. 引擎缺失不是绕过的理由：先跑 `shipgate engines install cbh` 或按 `shipgate doctor` 安装；不要用「我手动看过了」代替 quality / security 闸。

<!-- shipgate:end -->
