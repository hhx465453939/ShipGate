---
name: shipgate-install
description: ShipGate Agent-First 部署、引擎预装与升级指南。当需要在新机器安装、接入 Antigravity/ZCode/Codex/pi/dsh、安装 per-edit hooks、用国内镜像 fallback 预装 Claude-BugHunter、或做 adopt/revoke/rollback 时使用。
---

# shipgate-install — Agent-First 稳健部署、引擎预装与升级

## 一、推荐部署顺序（Agent 执行清单）

```bash
# 1) 全局固定安装（优先于 npx，避免弱网临时拉包超时）
npm i -g shipgate-cli

# 2) 先干跑看计划（不写盘）
shipgate install --dry-run

# 3) 执行部署（交互用 --ask，非交互/agent 用 --yes，按需加 --hooks 与 --with-cbh）
shipgate install --yes --hooks --with-cbh

# 4) 体检闭环（确认 0 处产物漂移、引擎与上游状态清晰）
shipgate doctor
shipgate engines status
```

## 二、引擎稳健部署（内置国内镜像 fallback）

| 引擎 | 一键命令 | 容错机制 |
|---|---|---|
| `aislop` | `npm i -g aislop` 或 `shipgate engines install aislop` | 装在 PATH 上一次，所有 harness 共享 |
| `Claude-BugHunter`（`cbh` + 85 技能源码） | `shipgate engines install cbh` | 克隆按 `github.com` → `ghfast.top` → `gh-proxy.com` → `mirror.ghproxy.com` 依次 fallback，临时目录原子切换不留坏目录；CLI 安装优先 `pipx`，否则 `pip` 按 `pypi.org` → 清华源 → 阿里源依次 fallback |

若处于受限网络，可显式指定镜像前缀：

```bash
SHIPGATE_GITHUB_MIRROR=https://ghfast.top/ shipgate engines install cbh
```

当 `shipgate doctor` / `shipgate update --check` / `shipgate engines status` 提示 `Claude-BugHunter` 上游有新提交时，运行：

```bash
shipgate engines update cbh
```

## 三、内置 9 个 Harness 矩阵

| harness | 探测目录 | skills | commands / workflows | agents | 注入区块 | 门控分级 |
|---|---|---|---|---|---|---|
| `claude` | `~/.claude` | `~/.claude/skills` | `~/.claude/commands` | `~/.claude/agents` | `~/.claude/CLAUDE.md` | 软约束 |
| `pi` | `~/.pi` | `~/.agents/skills` | `~/.pi/agent/prompts` | — | `~/.pi/agent/APPEND_SYSTEM.md` | **硬拦截** + `--hooks` |
| `dsh` | `~/.dsh` | `~/.agents/skills` | — | — | `~/.dsh/AGENTS.md` | **硬拦截** + `--hooks`（自带扩展） |
| `codex` | `~/.codex` | `~/.codex/skills` | — | — | `~/.codex/AGENTS.md` | 软约束 |
| `antigravity` | `~/.gemini/antigravity` | `~/.gemini/antigravity/global_skills` | `~/.gemini/antigravity/global_workflows` | — | `~/.gemini/GEMINI.md` | 软约束 |
| `zcode` | `~/.zcode` | `~/.zcode/skills` | `~/.zcode/commands` | — | `~/.zcode/AGENTS.md` | 软约束 |
| `gemini` | `~/.gemini` | `~/.gemini/skills` | — | — | `~/.gemini/GEMINI.md` | 软约束 |
| `cursor` | `~/.cursor` | `~/.cursor/skills` | — | — | `~/.cursor/rules/shipgate.mdc` | 软约束 |
| `kimi` | `~/.kimi-code` | `~/.kimi-code/skills` | — | — | `~/.kimi-code/AGENTS.md` | 软约束 |

- 高智能体（`claude`、`codex`、`antigravity`、`zcode`、`gemini`、`cursor`、`kimi`）一律走软约束（skills + 注入区块），不装硬门控。
- `shipgate install --hooks` 为 `claude` / `codex` / `cursor` / `gemini` / `pi` / `antigravity` 安装 `aislop` 钩子，并为 `dsh` 落盘 ShipGate 自带的 `~/.dsh/extensions/aislop-hook/` 扩展（需在 `cordis.patch.yml` 挂载）。
- 注入一律是托管区块：只改 `<!-- shipgate:begin vN -->…<!-- shipgate:end -->` 之间，其余手写内容一个字节不动；首次改动前自动备份 `*.shipgate-bak.<日期>`。

## 四、自定义 Harness 配置

```jsonc
// ~/.config/shipgate/config.json
{
  "harnesses": "auto",
  "engines": {
    "githubMirrors": ["https://ghfast.top/"],
    "pypiMirrors": ["https://pypi.tuna.tsinghua.edu.cn/simple"]
  },
  "custom": {
    "myagent": {
      "label": "My Agent",
      "detect": "~/.myagent",
      "skills": "~/.myagent/skills",
      "commands": "~/.myagent/commands",
      "inject": "~/.myagent/AGENTS.md"
    }
  }
}
```

## 五、升级、受管、撤回、回滚与排障

```bash
shipgate update --check    # 检查 ShipGate 与 Claude-BugHunter 上游更新
shipgate update            # 全局升级 ShipGate 并重装已探测 harness
shipgate status --strict   # 校验产物与 manifest 一致性（漂移返回 exit 1）
shipgate adopt <id>        # 纳入受管
shipgate revoke <id>       # 撤回受管并恢复最初备份
shipgate rollback <id>     # 回滚到最近一次备份
```

| 症状 | 排查方式 |
|---|---|
| agent 不知道有闸或区块是旧版 | 跑 `shipgate doctor` / `shipgate inject` 刷到最新 `v4` 区块 |
| `cbh` 克隆超时 | 跑 `shipgate engines install cbh`（自动切国内镜像）或设 `SHIPGATE_GITHUB_MIRROR` |
| `quality` 报退出码 3 | 跑 `shipgate doctor` 与 `aislop doctor`，区分未安装与引擎不兼容 |
| 旧 harness（如迁移到 Antigravity 的 `gemini`）报缺失 | 跑 `shipgate revoke gemini` 清理旧受管记录 |
