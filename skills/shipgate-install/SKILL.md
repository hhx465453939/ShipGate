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
#    默认自动部署必选引擎 Midscene（midscene-skills + @midscene/web & @midscene/cli）；
#    离线或只需分发 harness 时可加 --skip-midscene

# 4) 体检闭环（确认 0 处产物漂移、引擎与上游状态清晰，必选引擎硬门禁全绿）
shipgate doctor
shipgate engines status
shipgate engines status --strict
```

## 二、引擎稳健部署（内置国内镜像 fallback）

| 引擎 | 一键命令 | 容错机制 |
|---|---|---|
| `aislop` | `npm i -g aislop` 或 `shipgate engines install aislop` | 装在 PATH 上一次，所有 harness 共享 |
| `Midscene`（**必选** · 前后端视觉 E2E） | `shipgate engines install midscene` | 先跑 `shipgate engines probe` 做本地网络探测，再按择优结果克隆官方轻量技能库 `web-infra-dev/midscene-skills` 到 `~/.config/shipgate/engines/midscene-skills`（临时目录原子切换不留坏目录），并全局安装 `@midscene/web` 与 `@midscene/cli`；已探测到本机 Chrome/Chromium/Edge 时默认跳过 Chromium 下载，镜像模式无浏览器时注入国内下载镜像地址。安装后冒烟 `midscene --version`，若命中全局 `puppeteer` 嵌套冲突会自动补装 `puppeteer` 并复测。`shipgate install --yes` 默认自动部署 |
| `Claude-BugHunter`（`cbh` + 85 技能源码） | `shipgate engines install cbh` | 克隆按 `github.com` → `ghfast.top` → `gh-proxy.com` → `mirror.ghproxy.com` 依次 fallback，临时目录原子切换不留坏目录；CLI 安装优先 `pipx`，否则 `pip` 按 `pypi.org` → 清华源 → 阿里源依次 fallback |

**本地网络前置探测**：所有引擎安装/更新前先自动运行 `probeNetworkEnv`（GitHub / npm / PyPI 直连 vs 国内镜像，默认 3 秒超时并发），按实测延迟择优并保留全量兜底链；也可独立诊断：

```bash
shipgate engines probe          # 文本：直连/镜像延迟与择优策略
shipgate engines probe --json   # JSON：mode / 各源策略 / 代理变量名（绝不输出代理 URL 值）
```

**零配置模型网关桥接**：Midscene 不需要手工配 4 个环境变量——`shipgate midscene bridge [--json]` 会按「显式 `MIDSCENE_MODEL_*` → `shipgate` 配置 → `OPENAI_*` / `DEEPSEEK_*` → 活跃智能体优先的 `pi`/`dsh`/`opencode`/`codex`/`kimi`/`claude` 本地配置」自动解析网关；`shipgate midscene verify` 直调 `midscene model verify`，`shipgate midscene connect|act|assert|query|take_screenshot` 同步透传到 `midscene-web`。密钥只在内存注入子进程 `env`，绝不落盘或打印。

若处于受限网络，可显式指定镜像前缀：

```bash
SHIPGATE_GITHUB_MIRROR=https://ghfast.top/ shipgate engines install cbh
```

当 `shipgate doctor` / `shipgate update --check` / `shipgate engines status` 提示 `Claude-BugHunter` 上游有新提交时，运行：

```bash
shipgate engines update cbh
```

## 三、内置 16 个 Harness 矩阵

| harness | 探测目录 | skills | commands / workflows | agents | 注入区块 | 门控分级 |
|---|---|---|---|---|---|---|
| `claude` | `~/.claude` | `~/.claude/skills` | `~/.claude/commands` | `~/.claude/agents` | `~/.claude/CLAUDE.md` | 软约束 |
| `pi` | `~/.pi` | `~/.agents/skills` | `~/.pi/agent/prompts` | — | `~/.pi/agent/APPEND_SYSTEM.md` | **硬拦截** + `--hooks` |
| `dsh` | `~/.dsh` | `~/.agents/skills` | — | — | `~/.dsh/AGENTS.md` | **硬拦截** + `--hooks`（自带扩展） |
| `codex` | `~/.codex` | `~/.codex/skills` | — | — | `~/.codex/AGENTS.md` | 软约束 |
| `antigravity` | `~/.gemini/antigravity` | `~/.gemini/config/skills` | `~/.gemini/config/global_workflows` | — | `~/.gemini/GEMINI.md` | 软约束 |
| `zcode` | `~/.zcode` | `~/.zcode/skills` | `~/.zcode/commands` | — | `~/.zcode/AGENTS.md` | 软约束 |
| `gemini` | `~/.gemini` | `~/.gemini/skills` | — | — | `~/.gemini/GEMINI.md` | 软约束 |
| `cursor` | `~/.cursor` | `~/.cursor/skills` | — | — | `~/.cursor/rules/shipgate.mdc` | 软约束 |
| `kimi` | `~/.kimi-code` | `~/.kimi-code/skills` | — | — | `~/.kimi-code/AGENTS.md` | 软约束 |
| `kiro` | `~/.kiro` | `~/.kiro/skills` | — | — | `~/.kiro/steering/shipgate.md` | 软约束 |
| `trae` | `~/.trae` | `~/.trae/skills` | — | — | `~/.trae/user_rules.md` | 软约束 |
| `qoder` | `~/.qoder` | `~/.agents/skills` | — | — | `~/.qoder/AGENTS.md` | 软约束 |
| `cline` | `~/.cline` | `~/.agents/skills` | — | — | `~/.cline/rules/shipgate.md` | 软约束 |
| `codebuddy` | `~/.codebuddy` | `~/.codebuddy/skills` | — | — | `~/.codebuddy/rules/shipgate.mdc` | 软约束 |
| `qwen` | `~/.qwen` | —（没有 skills 机制） | — | — | `~/.qwen/QWEN.md` | 软约束（只有注入区块） |
| `workbuddy` | `~/.workbuddy` | `~/.workbuddy/skills` | — | — | —（没有合适的规则文件） | 软约束（只装 skill） |

- 高智能体（上表除 `pi`、`dsh` 外的 14 个）一律走软约束，不装硬门控。其中后接入的 7 个（`kiro`、`trae`、`qoder`、`cline`、`codebuddy`、`qwen`、`workbuddy`）连命令、子代理、`--hooks` 也不装：这几项的格式是否与现有分发物兼容没有证据，就不硬造目录。
- 表里每一行只写有程序级证据的路径（证据取自 agent 自己的程序包，带版本记在 `agent-fleet-ops` skill 的 `references/agent-cards.md`）。后 7 个的落点各有原因，不要为了整齐改到别的目录：`qoder`、`cline` 与 pi / dsh 共用 `~/.agents/skills`；`codebuddy` 的命令行只读第一个技能根，所以用专属根；`qwen` 的程序包里没有读 `SKILL.md` 的逻辑，只注入区块；`workbuddy` 没有放托管区块的安全位置，只装 skill。原因与证据见 `docs/HARNESS.md`「后接入的 7 个 agent：落点怎么选」。
- `shipgate install --hooks` 为 `claude` / `codex` / `cursor` / `gemini` / `pi` / `antigravity` 安装 `aislop` 钩子，并为 `dsh` 落盘 ShipGate 自带的 `~/.dsh/extensions/aislop-hook/` 扩展（需在 `cordis.patch.yml` 挂载）。
- 注入一律是托管区块：只改 `<!-- shipgate:begin vN -->…<!-- shipgate:end -->` 之间，其余手写内容一个字节不动；首次改动前自动备份 `*.shipgate-bak.<日期>`。
- `shipgate doctor` 与 `shipgate status --strict` 检查的是「manifest 里记了任一类产物」的 harness：skill、命令、子代理至少一项，或注入区块。只注入区块的 `qwen` 也在内——它没有 skill，规则文件丢了同样报错。
- 体检比 skill 时只看内容，换行符不计（CRLF / LF）。npm 包里是 LF、`core.autocrlf=true` 的 git 检出是 CRLF，所以拿 npm 包里的代码去查一台从源码装出来的机器，结论和拿那份源码自己查一样。`install` 不受影响，照旧按字节覆盖。
- 装完不等于读到了。后接入的 7 个证据只到「程序包会读这个路径」，装完一律做哨兵验证：让 agent 在新会话里复述规则文件的最后一行、列出能用的 skill；复述不出就按 `agent-fleet-ops` skill 的 `references/evidence-and-verification.md` 排查。

**规则文件读取上限**（装了不等于读到了）：三个 agent 读规则文件到固定字节数就停——`antigravity` 24,000 字节、`dsh` 65,536 字节（整条指令链合计）、`zcode` 102,400 字节。托管区块排在上限之外时 `doctor` / `status --strict` 报 error `RULE_BLOCK_TRUNCATED`（退出码 1）；文件超限但区块完好只给 warn `RULE_FILE_OVER_LIMIT`。两者的处置都是拆分脚本，安装器自己不动用户的规则正文：

```bash
node <skills 根>/agent-fleet-ops/scripts/fit-rule-file.mjs --agent antigravity           # 只看计划
node <skills 根>/agent-fleet-ops/scripts/fit-rule-file.mjs --agent antigravity --apply   # 备份后拆分
```

**过时落点**：旧版 ShipGate 写过、agent 现在不读的目录（目前是 Antigravity 的 `~/.gemini/antigravity/global_skills` 与 `global_workflows`）。`shipgate doctor` 的「过时落点」小节列出还在的目录和可停用的项数；`shipgate install --prune` 只删「manifest 记过、内容没被动过」的条目，其余指名留下，目录空了才删目录。不带 `--prune` 什么都不删。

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
      "inject": "~/.myagent/AGENTS.md",
      "ruleLimitBytes": 24000
    }
  }
}
```

`ruleLimitBytes` 可省略；写的话必须是有程序级证据的字节上限（正整数），ship 闸才会判断托管区块有没有被截断。接新 agent 的路径先按 `agent-fleet-ops` skill 的 `references/evidence-and-verification.md` §4 取证，装完做「agent 真读到了」的验证。

## 五、升级、受管、撤回、回滚与排障

```bash
shipgate update --check    # 检查 ShipGate、Claude-BugHunter 与 Midscene 技能库上游更新
shipgate update            # 全局升级 ShipGate 并重装已探测 harness
shipgate status --strict   # 校验产物与 manifest 一致性（漂移返回 exit 1）
shipgate adopt <id>        # 纳入受管
shipgate revoke <id>       # 撤回受管并恢复最初备份
shipgate rollback <id>     # 回滚到最近一次备份
```

| 症状 | 排查方式 |
|---|---|
| agent 不知道有闸或区块是旧版 | 跑 `shipgate doctor` / `shipgate inject` 刷到最新 `v6` 区块（随包 33 个 skill，含 `shipgate-midscene`） |
| `doctor` 报 `skill 与源不一致，需要重装：<名字>` | 已部署的 skill 与当前这份源内容对不上：被改过、拷了一半、缺文件。跑 `shipgate install` 重装。只差换行符不会报这一条；成片地报、而重装后换一份代码再查又全报，是 0.5.0 及更早版本体检的误报，见 `agent-fleet-ops` skill 的 `references/failure-casebook.md` FC-18 |
| `doctor` 报 `RULE_BLOCK_TRUNCATED`（托管区块超出 agent 的读取上限） | 规则文件太大、区块排在了 agent 读不到的位置：按输出的「处理：」一行跑 `fit-rule-file.mjs --agent <id>`（先看计划，确认后加 `--apply`），再跑 `shipgate doctor` |
| `doctor` 的「过时落点」小节还有目录 | 旧版写错位置、agent 不读的残留：`shipgate install --prune` 停用（只删 manifest 记过且没被动过的）；被指名留下的条目由你决定 |
| 跑完 `dev-host-init` 后 `doctor` 报 `RULE_BLOCK_TRUNCATED` | 重渲染会把 `GEMINI.md` 整份重写。新版渲染器收尾时自动「拆分 → 写回托管区块」，输出里应有 `[拆分]`/`[OK]` 与 `[恢复]`；看到 `[WARN]` 就按它给的命令手跑 |
| `cbh` 克隆超时 | 跑 `shipgate engines install cbh`（自动切国内镜像）或设 `SHIPGATE_GITHUB_MIRROR` |
| Midscene 安装慢/卡住或缺失 | 先跑 `shipgate engines probe` 看择优策略，再 `shipgate engines install midscene`（自动 fallback）；`shipgate engines status --strict` 会因缺必选引擎返回退出码 3。模型环境变量未配只影响真实 AI 视觉断言，不影响部署 |
| Midscene 模型未配置 / 视觉断言不可用 | 先跑 `shipgate midscene bridge --json` 看自动桥接来源；`shipgate midscene verify` 实测连通 + 图像理解 + 视觉定位；需要手工覆盖时才设 `MIDSCENE_MODEL_*` |
| `quality` 报退出码 3 | 跑 `shipgate doctor` 与 `aislop doctor`，区分未安装与引擎不兼容 |
| 旧 harness（如迁移到 Antigravity 的 `gemini`）报缺失 | 跑 `shipgate revoke gemini` 清理旧受管记录 |
