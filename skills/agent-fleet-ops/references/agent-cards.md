# Agent 配置卡

一行一个事实，末列是证据等级（A 程序级 / B 文档级 / C 第三方 / U 未核实，定义见 [evidence-and-verification.md](evidence-and-verification.md)）。路径一律写 `~/` 相对形式。每张卡标题下写「取证版本 · 日期」——版本对不上就重取证，不要沿用。

## 速查总表

| agent | 类型 | 全局规则文件 | 读取上限 | 用户级技能根 | ShipGate |
|---|---|---|---|---|---|
| Claude Code | 命令行 | `~/.claude/CLAUDE.md` | 未发现（40,570 字节实测整份读到） | `~/.claude/skills` | `claude` |
| Codex CLI | 命令行 | `~/.codex/AGENTS.md` | 全局文件不限；项目文件合计 32 KiB | `~/.codex/skills`、`~/.agents/skills` | `codex` |
| Gemini CLI | 命令行 | `~/.gemini/GEMINI.md` | U | `~/.gemini/skills` | `gemini` |
| pi | 命令行 | `~/.pi/agent/APPEND_SYSTEM.md` | 未发现 | `~/.agents/skills`、`~/.pi/agent/skills` | `pi` |
| dsh | 桌面应用 | `~/.dsh/AGENTS.md` | 65,536 字节 / 条指令链 | `~/.agents/skills` | `dsh` |
| Kimi Code | 命令行 | `~/.kimi-code/AGENTS.md` | 无硬上限（合计超 32,768 字节告警） | `~/.kimi-code/skills`、`~/.agents/skills` | `kimi` |
| Cursor | IDE | `~/.cursor/rules/*.mdc` | U | `~/.cursor/skills` | `cursor` |
| Antigravity | IDE | `~/.gemini/GEMINI.md` | **24,000 字节 / 文件** | `~/.gemini/config/skills` | `antigravity` |
| ZCode | 桌面应用 | `~/.zcode/AGENTS.md` | 102,400 字节 / 源文件 | `~/.zcode/skills`、`~/.agents/skills` | `zcode` |
| Kiro | IDE | `~/.kiro/steering/**/*.md` | 无固定上限 | `~/.kiro/skills` | `kiro` |
| Trae | IDE | `~/.trae/user_rules.md` | U（服务端下发的上限） | `~/.trae/skills` | `trae` |
| Qwen Code | 命令行 | `~/.qwen/QWEN.md` | 未发现上限 | 没有 skills 机制 | `qwen`（只注入区块） |
| OpenCode | 命令行 | `~/.config/opencode/AGENTS.md`（回退到 `~/.claude/CLAUDE.md`） | U | `~/.config/opencode/skills`、`~/.claude/skills`、`~/.agents/skills` | 未接入（已被 `~/.claude` 回退覆盖） |
| Grok CLI | 命令行 | `~/.grok/AGENTS.md` | U（自带文档互相矛盾） | `~/.grok/skills`、`~/.claude/skills` | 未接入（已被 `~/.claude` 兼容覆盖） |
| Qoder CLI | 命令行 | `~/.qoder/AGENTS.md` | 项目文件 24 KiB / 个（C）；全局未见上限 | `~/.qoder/skills`、`~/.agents/skills` | `qoder` |
| GitHub Copilot（VS Code） | VS Code 内置 | `~/.claude/CLAUDE.md`、`~/.copilot/copilot-instructions.md` | 有条目与总字节上限，数值 U | `~/.copilot/skills`、`~/.claude/skills`、`~/.agents/skills` | 未接入（已被 `~/.claude` 覆盖） |
| Cline（VS Code） | VS Code 扩展 | `~/.cline/rules/*.md`、`~/.agents/AGENTS.md` | 未发现 | `~/.cline/skills`、`~/.agents/skills` | `cline` |
| Roo Code（VS Code） | VS Code 扩展 | 不是文件（存在 VS Code 的 globalState）；规则目录 `~/.roo/rules/` | 未发现 | `~/.roo/skills`、`~/.agents/skills` | 未接入（skill 已被 `~/.agents/skills` 覆盖） |
| CodeBuddy | IDE（命令行与它共用配置目录） | IDE：`~/.codebuddy/rules/` 下的 `.md`、`.mdc`；命令行另有 `~/.codebuddy/CODEBUDDY.md` | 命令行 40,000 字符 / 文件（超了整份不加载）；IDE 未核实 | `~/.codebuddy/skills`（IDE 另扫 `~/.claude/skills` 等 4 个目录） | `codebuddy` |
| WorkBuddy | 桌面应用 | 没有规则文件（人设 `SOUL.md` 等、`MEMORY.md`） | 人设文件 10,000 字符 / 个；`MEMORY.md` 4,000 字符 | `~/.workbuddy/skills` | `workbuddy`（只装 skill） |

「已被覆盖」= 该 agent 会读到另一个 agent 的目录，往那个目录装一次就够，不必单独适配；这种条目的 ShipGate 一栏写「未接入（已被覆盖）」，是刻意的。盘点脚本会实测这件事（每个 agent 的「可见」行）：规则看托管区块在不在它的读取路径里，skill 看它的技能根里有没有 ShipGate 必带的 `shipgate`。

---

## 按症状找 agent

| 想查什么 | 看哪几张卡 |
|---|---|
| 规则文件会被静默截断或拒绝 | Antigravity（24,000 字节）、dsh（65,536 字节）、ZCode（102,400 字节）、CodeBuddy 命令行（40,000 字符） |
| 没有 skills 机制、放 skill 没用 | Qwen Code |
| 技能根不读 `~/.claude/skills`、`~/.agents/skills` | Kiro、Trae、WorkBuddy、Codex CLI、Qwen Code |
| IDE 与命令行的读取规则不一样 | CodeBuddy、Cursor（命令行形态未取证） |

---

## Claude Code

取证版本：2.1.337（`claude --version`，2026-12-05）｜类型：命令行（另有桌面与 IDE 形态）｜ShipGate：`claude`

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.claude` | B |
| 全局规则 | `~/.claude/CLAUDE.md`；文件里的 `@<文件>` 行会导入另一个文件（aislop 安装器靠这个挂 `@AISLOP.md`） | A（本会话实测被导入） |
| 读取上限 | 未发现：40,570 字节的 `CLAUDE.md` 整份进入上下文 | A（本会话实测） |
| 项目规则 | 项目根的 `CLAUDE.md` 与 `AGENTS.md` 都会加载 | A（本会话实测） |
| 技能根 | `~/.claude/skills/<名>/SKILL.md`；项目 `.claude/skills/` | A（本会话实测被列出） |
| 命令 | `~/.claude/commands/*.md`；项目 `.claude/commands/*.md` | A（本会话实测） |
| 子代理 | `~/.claude/agents/<名>.md`；项目 `.claude/agents/`。frontmatter 必须有 `name`（文件名不是回退）与 `description` | A |
| MCP | 用户级 `~/.claude.json`，项目级 `.mcp.json`（含令牌，只看键名） | B |
| 钩子 | `~/.claude/settings.json` 的 `hooks`；项目 `.claude/settings.json`、`.claude/settings.local.json` | A（本会话实测 PostToolUse 钩子在跑） |

**坑**

- 子代理文件缺 frontmatter `name` 时整份不加载，而按文件数统计的安装器照报成功（见 [failure-casebook.md](failure-casebook.md) FC-4）。
- `~/.claude/skills` 常被别的 agent 当作共享根（`~/.agents/skills`、`~/.gemini/config/skills` 等做成指向它的链接）：在这里装或删，多处同时变。

## Codex CLI

取证版本：0.172.0（源码标签 rust-v0.172.0）｜类型：命令行｜ShipGate：`codex`

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.codex`（环境变量 `CODEX_HOME` 可改） | A（源码） |
| 全局规则 | `~/.codex/AGENTS.md`，整份读取，没有字节上限 | A（源码） |
| 项目规则 | 从仓库根到当前目录逐级的 `AGENTS.md`；`project_doc_max_bytes` 默认 32 KiB **只管项目文件**，合计超了告警；`AGENTS.override.md` 优先 | A（源码） |
| 技能根 | `~/.codex/skills`（已标弃用但仍在读）、`~/.agents/skills`；项目 `.codex/skills`、`.agents/skills`。**不读** `~/.claude/skills` | A（源码） |
| 命令 | 没有单独的命令目录，skill 兼作斜杠命令 | A（源码） |
| MCP | `~/.codex/config.toml` 的 `[mcp_servers.<名>]` | A（源码） |
| 钩子 | `~/.codex/hooks.json`，或 `config.toml` 里的 `[[hooks.<事件>]]` | A（源码） |

**坑**

- npm 包可能缺主程序、没有 shim，另可能有无关的包抢同一个命令名（FC-5）。

## Gemini CLI

取证日期：2026-12-05（取证时所在机器未安装，以下只有 ShipGate 内置表的依据）｜ShipGate：`gemini`

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.gemini`；但 `~/.gemini/antigravity` 存在时这个目录属于 Antigravity，要另有 `~/.gemini/skills` 或命令行里的 `gemini` 才算装了 Gemini CLI | B（内置表） |
| 全局规则 | `~/.gemini/GEMINI.md`（与 Antigravity 共用同一个文件） | B |
| 技能根 | `~/.gemini/skills` | B |
| 读取上限、命令、钩子 | 未核实 | U |

**坑**

- 与 Antigravity 共用注入文件，撤销时见 FC-9。

## pi

取证版本：1.7.0｜类型：命令行｜ShipGate：`pi`

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.pi` | A |
| 全局规则 | `~/.pi/agent/APPEND_SYSTEM.md`：单文件，追加在系统提示之后；受信项目里的 `.pi/APPEND_SYSTEM.md` 会覆盖它 | A |
| 其他上下文文件 | `~/.pi/agent/` 下的 `AGENTS.md`、`CLAUDE.md`——**不是** `~/.claude/` | A |
| 读取上限 | 未发现 | A |
| 技能根 | `~/.agents/skills`、`~/.pi/agent/skills` | A |
| 命令 | `~/.pi/agent/prompts/*.md` | A |
| MCP | `~/.pi/agent/mcp.json` | A |
| 扩展 / 钩子 | `~/.pi/agent/extensions/` 下的扩展自动加载（硬门控 `enforce-rules` 在这里） | A |

## dsh

取证版本：0.2.2-rc.2｜类型：桌面应用｜ShipGate：`dsh`

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.dsh` | A |
| 全局规则 | 用户级指令链：`~/.dsh/AGENTS.md` → `~/.agents/AGENTS.md`，作为一条 user 角色的前置消息注入 | A |
| 读取上限 | 每条指令链 65,536 字节；每个源文件 1,048,576 字节（超过则**整个文件不加载**，不报错）。链超限先从最宽的来源起整份略过，再截断 | A |
| 上限怎么算 | 指令链的 65,536 字节是 `~/.dsh/AGENTS.md`、`~/.agents/AGENTS.md` **合计**。盘点脚本只按单文件判断（单文件超了链一定超），两个文件都不超但合计超了，要自己加一下 | A |
| 技能根 | `~/.agents/skills`（与 pi 共用；原生用户技能根不是 `~/.dsh/skills`） | A |
| 扩展 | `~/.dsh/extensions/` **不自动加载**，要在当前配置的层叠里登记：`~/.dsh/profiles/<配置名>/cordis.patch.yml` 或 `~/.dsh/cordis.patch.yml` 里写 `id: <扩展名>` | A |

**坑**

- 扩展落了盘没挂载等于没装（FC-3）。盘点脚本报 `EXT_UNMOUNTED`。
- 规则文件接近 65,536 字节时是静默丢内容，先用盘点脚本看余量。

## Kimi Code

取证版本：0.28.1｜类型：命令行｜ShipGate：`kimi`

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.kimi-code` | A |
| 全局规则 | `~/.kimi-code/AGENTS.md` → `~/.agents/AGENTS.md` → 项目里的规则文件 | A |
| 读取上限 | 没有硬上限；合并后合计超过 32,768 字节会告警 | A |
| 技能根 | 项目 `.kimi-code/skills` → 项目 `.agents/skills` → `~/.kimi-code/skills` → `~/.agents/skills` | A |
| 命令 / 钩子 | 没有自定义命令目录，也没有可挂扩展的钩子面 | B（内置表） |
| MCP | `~/.kimi-code/mcp.json` | A |

## Cursor

取证版本：3.13.10（`cursor --version`，2026-12-05；没有取到程序级证据，路径来自 ShipGate 内置表与本机目录实物）｜类型：IDE｜ShipGate：`cursor`

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.cursor` | B |
| 全局规则 | `~/.cursor/rules/*.mdc`，ShipGate 写其中一份：`~/.cursor/rules/shipgate.mdc` | B（本机同目录有用户自己的 `.mdc`） |
| 项目规则 | 项目 `.cursor/rules/*.mdc` | B |
| 读取上限 | 未核实 | U |
| 技能根 | `~/.cursor/skills/<名>/SKILL.md`；它自带的内置技能在 `~/.cursor/skills-cursor` | B |
| MCP | `~/.cursor/mcp.json` | B（本机文件存在） |
| 钩子 | `~/.cursor/hooks.json` | B（本机文件存在，读取逻辑未核实） |

**坑**

- 没有 A 级证据：装完必须做哨兵验证（[evidence-and-verification.md](evidence-and-verification.md) §3）。

## Antigravity

取证版本：2.38.0（应用）· 框架 44.9.1｜类型：IDE（VS Code 系），另有 `agy` 命令行｜ShipGate：`antigravity`

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.gemini/antigravity`——这是数据目录，只说明装了，**不是读取位置** | A |
| 全局配置根 | `~/.gemini/config/`：`skills/`、`skills.json`、`plugins/`、`hooks.json`、`mcp_config.json`、`config.json` | B（内置文档）+ A（本机实物） |
| 全局规则 | `~/.gemini/GEMINI.md`（也认 `AGENTS.md`） | B |
| 读取上限 | **单个规则文件 24,000 字节**，在最后一个换行处截断，被截的部位显示 `<truncated N 字节>` | A |
| 规则总预算 | 20,000 token；超了把一部分规则降级成「文件路径指针」让 agent 按需去读 | B（内置文档，未实测） |
| 项目规则 | 从当前目录到仓库根逐级找 `GEMINI.md` / `AGENTS.md` | B |
| 插件规则 | `~/.gemini/config/plugins/<名>/rules/*.md`，文件开头写 `---`、`trigger: always_on`、`---` 三行；合并进当前规则集；单文件同样 24 KB | B |
| 技能根 | `~/.gemini/config/skills/<名>/SKILL.md`；`name` 必填、小写连字符；`description` 必填 | B |
| 命令 | workflows 已被标为过时（内置了迁移工具 `migrate-workflows`），skill 本身就是斜杠命令；但框架 44.9.1 的语言服务器仍扫描 `~/.gemini/config/global_workflows/*.md`，所以 ShipGate 暂时仍往这里分发 commands（24 个里有 5 个没有同名 skill：`api-first`、`debug`、`gh-actions`、`loop`、`overnight`，停掉就丢）。上游停止读取后再改成不分发 | A（程序里的路径表）/ B（过时说明） |
| 子代理 | 未核实 | U |
| MCP | `~/.gemini/config/mcp_config.json` | A（本机文件存在） |
| 钩子 | `~/.gemini/config/hooks.json`（具名钩子；事件 SessionStart / PreToolUse / PostToolUse / PreInvocation / PostInvocation / Stop） | B |
| 插件启用 | `config.json` 的 `plugins` 映射按插件**目录名**记；没有条目时默认启用，除非 `plugin.json` 里写了 `"disabled": true` | B |
| 过时落点 | `~/.gemini/antigravity/global_skills`、`~/.gemini/antigravity/global_workflows`（ShipGate ≤ 0.4.1 写的；`~/.gemini/config/global_workflows` 仍被读取，**不是**过时落点） | A |
| 超限拆分预设 | 旁路文件 `~/.gemini/config/plugins/user-rules-ext`，插件清单 `plugin.json`，规则文件 `rules/ext.md` | B（机制有文档证据，加载未实测） |

**坑**

- 数据目录 ≠ 读取位置（FC-1）。
- 内置 `rules.md` 写「单文件无上限」，与实测矛盾：以 24,000 字节为准（FC-14）。
- `aislop hook install --antigravity` 只写项目级的 `.agents/rules/antigravity-aislop-rules.md`，没有全局钩子可装。
- 应用版本（2.38.0）和框架版本（44.9.1）是两个号，报版本要说清是哪个。
- 超限用 `fit-rule-file.mjs` 拆分后，旁路文件读没读到只有让 Antigravity 在新会话里确认才算数。

## ZCode

取证版本：4.0.0｜类型：桌面应用（自带 `cli` 目录）｜ShipGate：`zcode`

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.zcode` | A |
| 全局规则 | 只有用户级的 `~/.zcode/AGENTS.md`；作为 `meta_user` 上下文注入，不是 system 角色 | A |
| 读取上限 | 每个源文件 102,400 字节；保留头部，末尾加 `[File truncated: AGENTS.md]` | A |
| 技能根 | `~/.zcode/skills`、`~/.agents/skills`；项目 `.zcode/skills`、`.agents/skills` | A |
| 命令 | `~/.zcode/commands`、`~/.agents/commands` | A |
| MCP | `~/.zcode/config.json`（回退 `~/.agents/mcp.json`） | A |

## Kiro

取证版本：0.12.200（扩展 kiro-agent 0.3.401）｜类型：IDE｜ShipGate：`kiro`（skill → `~/.kiro/skills`，托管区块 → `~/.kiro/steering/shipgate.md`）

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.kiro` | A |
| 全局规则 | `~/.kiro/steering/` 下的 `.md`，递归读取（ShipGate 的托管区块放在其中一份 `~/.kiro/steering/shipgate.md`）。frontmatter 的 `inclusion: always \| fileMatch \| manual \| auto`，不写即 always | A |
| 读取上限 | 没有固定字节数上限；动态守卫：加进去会超过上下文窗口的 90% 就跳过并告警 | A |
| 合并顺序 | 工作区根的 `AGENTS.md` → 工作区 steering → 全局 steering（全局排最后）；没有全局 `AGENTS.md` | A |
| 技能根 | `~/.kiro/skills/<名>/SKILL.md`；`name` 必须与目录同名，`description` ≤ 1024 字符。本机这个版本的程序包里没有 `~/.agents/skills` | A |
| 命令 | 没有用户级的 commands / prompts 目录 | A |
| 子代理 | `~/.kiro/agents/<名>.md`（也接受 `.json`）；frontmatter 已确认的有 `name`、`description`、`tools`、`model`，`tools` 用 Kiro 自己的标签（read / write / shell / web / spec） | A |
| MCP | 用户级 `~/.kiro/settings/mcp.json`，项目 `.kiro/settings/mcp.json`（项目优先），键 `mcpServers` | A |
| 钩子 | 只有项目级 `.kiro/hooks/**/*.kiro.hook`；本机版本没有用户级全局钩子，且只能软拒绝 | A |

**坑**

- 官网文档对应的是 IDE 1.4.x / CLI 3.x，与本机 0.12.200 不一致（FC-15）。
- 技能根不读 `~/.agents/skills`、`~/.claude/skills`：别的 agent 的共享链接对 Kiro 无效。

## Trae

取证版本：3.5.73（VS Code 基座 1.107.1）｜类型：IDE｜ShipGate：`trae`（skill → `~/.trae/skills`，托管区块 → `~/.trae/user_rules.md`）

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.trae` | A |
| 全局规则 | `~/.trae/user_rules.md`（单文件）；`~/.trae/user_rules/`（目录）也被认作用户规则 | A |
| 项目规则 | 项目 `.trae/rules/**/*.md`（递归 3 层）；项目根的 `AGENTS.md` 默认纳入，`CLAUDE.md` 默认不纳入 | A |
| 读取上限 | 有截断机制（日志里有 `raw_rules_max_chars`、`is_complete`），上限由服务端动态配置下发，默认值未核实 | A（机制）/ U（数值） |
| 技能根 | `~/.trae/skills/<名>/SKILL.md`；项目 `.trae/skills`。`~/.claude/skills` 不读 | A |
| 命令 | `~/.trae/commands/`、项目 `.trae/commands/`（`.md`；文件内部格式未核实） | A / U |
| 子代理 | 未发现用户级子代理目录 | U |
| MCP | 用户级在 VS Code 的用户数据目录 `%APPDATA%\Trae\User\mcp.json`（键 `mcpServers`），不在 `~/.trae` | A |
| 钩子 | 用户级 `~/.trae/hooks.json`，项目 `.trae/hooks.json`；事件 PreToolUse / PostToolUse / UserPromptSubmit / Stop / Notification；输出结构与 Claude Code 钩子兼容，可以硬拒绝 | A |
| 技能状态 | `~/.trae/skill-config.json` 记录技能的启用、禁用、删除、托管状态 | A |

**坑**

- 规则上限未知：写完必须做哨兵验证，让 Trae 复述规则文件的最后一行。
- MCP 配置在另一个目录（VS Code 用户数据目录），不在它自己的数据目录（FC-13）。
- `.trae-cn` 是对等的国内版数据目录，两者会互读对方的技能目录。

## Qwen Code

取证版本：0.0.13｜类型：命令行｜ShipGate：`qwen`（没有 skills 机制，只注入托管区块 → `~/.qwen/QWEN.md`）

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.qwen` | A |
| skills | **没有 skills 机制**：程序包里没有任何读取逻辑，`~/.qwen/skills` 是个没人引用的空目录 | A |
| 全局规则 | `~/.qwen/QWEN.md`；没有发现字节上限 | A |
| 命令 | `~/.qwen/commands/**/*.toml`（TOML，不是 Markdown） | A |
| 子代理 | `~/.qwen/agents/<名>.md` | A |
| MCP | `~/.qwen/settings.json` 的 `mcpServers` | A |
| 钩子 | 没有用户级钩子 | A |

**坑**

- 往 `~/.qwen/skills` 放东西不会有任何效果。要给它规则只能改 `~/.qwen/QWEN.md`。

## OpenCode

取证版本：1.19.6｜类型：命令行｜ShipGate：未接入（已被覆盖）

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.config/opencode` | A（本机目录存在） |
| 全局规则 | `~/.config/opencode/AGENTS.md`，找不到时回退到 `~/.claude/CLAUDE.md` | C |
| 技能根 | `~/.config/opencode/skills`、`~/.claude/skills`、`~/.agents/skills` | C |
| 命令 / 子代理 | `~/.config/opencode/commands/*.md`；`~/.config/opencode/agents/<名>.md` | C |
| MCP | `~/.config/opencode/opencode.json`（或 `.jsonc`） | C（本机文件存在） |
| 钩子 | 只能通过插件挂 | C |

**坑**

- 程序是打包成二进制的，路径只有文档级以下的证据（C）：以哨兵验证为准。
- npm 包可能只剩一个报错的替身程序（FC-5）。

## Grok CLI

取证版本：0.2.93｜类型：命令行｜ShipGate：未接入（已被覆盖）

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.grok`（环境变量 `GROK_HOME` 可改） | B / A |
| 全局规则 | `~/.grok/AGENTS.md`、`~/.grok/CLAUDE.md`、`~/.grok/AGENT.md`、`~/.grok/CLAUDE.local.md`；没有 `GROK.md`。默认同时兼容 `~/.claude/` 下的同名文件，即也会读 `~/.claude/CLAUDE.md` | B / A |
| 读取上限 | 两份自带文档矛盾：一处写「每个文件 10,000 字符，超了带告警截断」，一处写「不限」 | U |
| 技能根 | `~/.grok/skills/<名>/SKILL.md`；兼容 `~/.claude/skills`、`~/.claude/commands`、`~/.cursor/skills`。各层也扫 `.agents/skills/`，但主目录级的 `~/.agents/skills` 是否扫未核实 | B / A |
| 命令 | `~/.grok/commands/*.md` | B / A |
| 子代理 | `~/.grok/agents/*.md`、项目 `.grok/agents/*.md` | B |
| MCP | `~/.grok/config.toml` 的 `[mcp_servers.<名>]`；兼容 `~/.claude.json`、`~/.cursor/mcp.json` | B |
| 钩子 | `~/.grok/hooks/*.json`（全局，始终受信）；项目 `.grok/hooks/*.json` 需要先信任目录 | B |

## Qoder CLI

取证版本：1.1.3｜类型：命令行｜ShipGate：`qoder`（skill → 共享根 `~/.agents/skills`，托管区块 → `~/.qoder/AGENTS.md`）

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.qoder`（环境变量 `QODER_CONFIG_DIR` 可改） | A |
| 全局规则 | `~/.qoder/AGENTS.md`；另有 `~/.qoder/rules/**/*.md` | A / C |
| 读取上限 | 项目 `AGENTS.md`：24 KiB / 个、32 KiB 合计（文档说法，程序里未见对应常量）；内容超过 40,000 字符只告警不截断 | C / A |
| 技能根 | `~/.qoder/skills/<名>/SKILL.md`，**以及 `~/.agents/skills`**；只扫一层子目录，跟随符号链接 | A |
| 命令 | `~/.qoder/commands/<名>.md`、项目 `.qoder/commands/`；`~/.qoder/commands/**/*.md` 同时也会变成 skill | A / C |
| 子代理 | `~/.qoder/agents/*.md`、项目 `.qoder/agents/*.md` | A |
| MCP | `~/.qoder/settings.json` 顶层的 `mcpServers`；项目 `.qoder/settings.json`、`.qoder/settings.local.json` | A |
| 钩子 | 同上三份 `settings.json` 的 `hooks` 键 | A |

**坑**

- 未受信的目录里不加载项目级的设置、钩子、MCP 与 `AGENTS.md`（C）。

## GitHub Copilot（VS Code）

取证版本：VS Code 1.140.1 内置 copilot-chat 0.77.0｜类型：VS Code 内置扩展，命令 `copilot` 是 VS Code 自带的启动器｜ShipGate：未接入（已被覆盖）

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.copilot`（环境变量 `COPILOT_HOME` 可改）。它是 VS Code 内置扩展，`~/.vscode/extensions/` 里没有它 | A |
| 全局规则 | `~/.claude/CLAUDE.md`、`~/.claude/CLAUDE.local.md`（默认开）；`~/.copilot/copilot-instructions.md`。**不读** `~/.copilot/AGENTS.md`、`COPILOT.md` | A |
| 项目规则 | 工作区根的 `AGENTS.md`（默认开）；`.github/instructions/`、`.claude/rules/` | A |
| 读取上限 | 有「条目数上限」与「总字节上限」，数值未核实 | A（机制）/ U（数值） |
| 技能根 | 用户级 `~/.agents/skills`、`~/.copilot/skills`、`~/.claude/skills`；工作区 `.agents/skills`、`.github/skills`、`.claude/skills` | A |
| 命令 / 子代理 | `.github/prompts/*.prompt.md`、`~/.copilot/agents` 下的 `*.agent.md` | B / A |
| MCP | VS Code 用户级 `%APPDATA%\Code\User\mcp.json`（键 `servers`）、工作区 `.vscode/mcp.json`；命令行侧 `~/.copilot/mcp-config.json`（键 `mcpServers`） | A |
| 钩子 | `~/.copilot/hooks`、`.github/hooks`；读 `~/.claude/settings.json` 的钩子需要打开 `chat.useClaudeHooks`（默认关） | A / B |

**坑**

- 名字像 Claude Code 的目录（`~/.claude/CLAUDE.md`、`~/.claude/skills`）它真的会读：给 Claude Code 装的东西 Copilot 也看得到。

## Cline（VS Code）

取证版本：4.1.28｜类型：VS Code 扩展（`saoudrizwan.claude-dev`）｜ShipGate：`cline`（skill → 共享根 `~/.agents/skills`，托管区块 → `~/.cline/rules/shipgate.md`）

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.cline`（环境变量 `CLINE_DIR` 可改） | A |
| 全局规则 | `~/.cline/rules/*.md`（只扫一层；ShipGate 的托管区块放在其中一份 `~/.cline/rules/shipgate.md`）、`~/Documents/Cline/Rules`；全局 `~/.agents/AGENTS.md`（与 dsh、Kimi 的指令链共用同一个文件）。不读 `~/.cline/AGENTS.md`，本版也不引用 `cline-rules.md` | A |
| 读取上限 | 未发现 | A |
| 技能根 | 全局 `~/.cline/skills`、`~/.agents/skills`；项目 `.clinerules/skills`、`.cline/skills`、`.claude/skills`、`.agents/skills`。`SKILL.md` 的 `description` 可选 | A |
| 命令 | 工作流：`~/.cline/workflows`、`~/Documents/Cline/Workflows`、项目 `.clinerules/workflows` | A |
| MCP | `~/.cline/data/settings/cline_mcp_settings.json`（键 `mcpServers`） | A |
| 钩子 | `~/Documents/Cline/Hooks`（全局）、项目 `.clinerules/hooks`；按事件名放脚本（如 `PostToolUse.ps1`） | A |

## Roo Code（VS Code）

取证版本：3.54.0｜类型：VS Code 扩展（`rooveterinaryinc.roo-cline`）｜ShipGate：未接入（已被覆盖）

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.roo`；或 VS Code 的用户数据目录 `~/AppData/Roaming/Code/User/globalStorage/rooveterinaryinc.roo-cline`（Windows）、`~/.config/Code/User/globalStorage/rooveterinaryinc.roo-cline`（Linux）、`~/Library/Application Support/Code/User/globalStorage/rooveterinaryinc.roo-cline`（macOS）。本机只有后者的 Windows 那一份，`~/.roo` 不存在 | A（扩展标识）/ B（各平台目录） |
| 全局指令 | **不是文件**：存在 VS Code 的 globalState 里（界面上编辑）。规则目录 `~/.roo/rules/`、项目 `.roo/rules/`（递归，不解析 frontmatter） | A |
| 读取上限 | 未发现 | A |
| 技能根 | `~/.agents/skills`、`~/.roo/skills`；按模式还有 `~/.agents/skills-<模式>`、`~/.roo/skills-<模式>`。`name` 必填、必须与目录同名、`^[a-z0-9]+(?:-[a-z0-9]+)*$`；`description` 必填、1–1024 字符 | A |
| MCP | VS Code 用户数据目录下 `rooveterinaryinc.roo-cline/settings/mcp_settings.json`；项目 `.roo/mcp.json` | A |
| 钩子 | 没有 | A |

**坑**

- 它对 `SKILL.md` 的 `name`、`description` 校验最严；共享技能根里别的 agent 放的不合规 skill，在 Roo Code 里会被拒。
- 全局指令不是文件，没有地方放托管区块；要给它规则只能往 `~/.roo/rules/` 放文件（该目录的加载条件未实测）。

## CodeBuddy

取证版本：CodeBuddy CN IDE 1.106.1（内置 agent 扩展 genie 3.10.0）· 命令行核心 `@genie/agent-cli` 2.176.0｜类型：IDE（VS Code 分支）；命令行 CodeBuddy CLI 与它共用配置目录｜ShipGate：`codebuddy`（skill → `~/.codebuddy/skills`，托管区块 → `~/.codebuddy/rules/shipgate.mdc`）

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.codebuddy`（环境变量 `CODEBUDDY_CONFIG_DIR` 可改）。`~/.codebuddycn` 是 IDE 自己的数据目录（只有 `argv.json` 与 `extensions/`），**不是** agent 配置目录 | A |
| 本机形态 | IDE 已装；独立的 CodeBuddy CLI **未装**（PATH 上没有 `codebuddy`，npm 全局也没有对应包），命令行核心只以 WorkBuddy 内嵌的形式存在 | A（本机实测） |
| 全局规则（IDE） | 只读 `~/.codebuddy/rules/` 下的 `.md`、`.mdc`（ShipGate 的托管区块放其中一份：`~/.codebuddy/rules/shipgate.mdc`）。**不读** `~/.codebuddy/CODEBUDDY.md`——它只在工作区根读 `CODEBUDDY.md`、`.codebuddy/CODEBUDDY.md`、`AGENTS.md`，项目引导超过 15,000 字符会截断 | A |
| 全局规则（命令行） | `~/.codebuddy/CODEBUDDY.md`（也认 `CODEBUDDY.mdc`），再加载 `~/.codebuddy/rules/`（递归） | A |
| 读取上限（命令行） | 单个规则文件超过 **40,000 字符**（按字符串长度计，不是字节）时**整个文件不加载**并报错，提示拆分或改用 `@import`。是拒绝，不是截断 | A |
| 读取上限（IDE） | 未核实 | U |
| 规则文件的 frontmatter（命令行） | `enabled`（默认 true）、`alwaysApply`（默认 true）、`paths`；`alwaysApply: false` 再配 `paths` 时变成按需加载。本机 IDE 写的那份 `.mdc` 用的是 Cursor 风格的键（`description`、`alwaysApply`、`enabled`） | A |
| 技能根 | `~/.codebuddy/skills/<名>/SKILL.md`。IDE 还会扫 `~/.workbuddy/skills`、`~/.claude/skills`、`~/.agents/skills`、`~/.openclaw/skills`，并接受小写的 `skill.md`；**命令行只读第一个**（递归 5 层、只认 `SKILL.md`、跟随符号链接、同名先到先得） | A |
| `SKILL.md` 格式 | **扫描**技能根时：`name` 缺省取目录名，`description` 缺省回退成 name，全部字段可选。**导入**（IDE 的「添加技能」）是另一个入口：`name`、`description` 当必填校验，缺了报 `SKILL.md format is incorrect` | A |
| 命令 / 子代理 | `~/.codebuddy/commands/*.md`（子目录里的变成 `/目录:名`）、`~/.codebuddy/agents/*.md`；本机两处都不存在 | A |
| MCP | 依次找 `~/.codebuddy/.mcp.json`（推荐）→ `~/.codebuddy/mcp.json`（已弃用）→ `~/.codebuddy.json`，取第一个存在的，同一作用域**不合并**。本机只有 `mcp.json` | A |
| 钩子 | `~/.codebuddy/settings.json` 的 `hooks` 键；非零退出码即拒绝（命令行 29 个事件，IDE 9 个）；Windows 上强制用 Git Bash 执行 | A / C |
| 注入方式（命令行） | 首条消息时把 `CODEBUDDY.md` 装进一段系统提醒里；`CODEBUDDY_DISABLE_SYSTEM_REMINDER_MD=1` 可关 | A / C |

**坑**

- IDE 与命令行对规则、技能的读取规则不一样，命令行的结论套不到 IDE 上（FC-16）。
- 本机的 `~/.codebuddy/CODEBUDDY.md` 现在的 IDE 不读（来源未核实）。盘点脚本仍按命令行的 40,000 字符上限看它。
- 上限按字符计：中文多的文件，按字节数看会高估。

## WorkBuddy

取证版本：5.11.3（内嵌命令行核心 `@genie/agent-cli` 2.176.0）｜类型：桌面应用（Electron）｜ShipGate：`workbuddy`（只装 skill → `~/.workbuddy/skills`；没有放托管区块的位置）

| 项 | 路径 / 事实 | 证据 |
|---|---|---|
| 探测信号 | `~/.workbuddy`。启动时把 `CODEBUDDY_CONFIG_DIR` 与 `WORKBUDDY_CONFIG_DIR` 都指到这里，内嵌命令行核心的路径因此全部落在 `~/.workbuddy/` 下 | A |
| 配置根 | `~/.workbuddy/`：`skills/`、`plugins/`、`settings.json`、`mcp.json`、`binaries/`（自带的 Node、Python、PortableGit） | A |
| 规则：人设层 | `~/.workbuddy/SOUL.md`、`IDENTITY.md`、`USER.md`、`BOOTSTRAP.md`，每次渲染系统提示都注入；**每个文件 10,000 字符截断**。缺失或空白时应用按模板自动重建，应用自己也会改写它们（比如写回名字字段） | A |
| 规则：用户记忆 | `~/.workbuddy/MEMORY.md` 作为「用户指令」注入，**4,000 字符截断**；工作区的 `<工作区>/.workbuddy/memory/MEMORY.md` 是 10,000 字符 | A |
| 规则：命令行核心的规则文件 | `~/.workbuddy/CODEBUDDY.md`（同 CodeBuddy 命令行，超 40,000 字符拒绝）。桌面端会不会走到这段加载逻辑未核实；本机该文件不存在 | A / U |
| 其他规则入口 | `settings.json` 里有 `orderedRules` 键，结构未核实；`settings.personalization.customPrompt` 会包进一段用户自定义指令 | U / A |
| 不读的文件 | `TOOLCHAIN.md`：程序里没有任何引用 | A |
| 技能根 | `~/.workbuddy/skills/<名>/SKILL.md`（递归 5 层、只认 `SKILL.md`、`name` 与 `description` 可缺省）。**不读** `~/.claude/skills`、`~/.agents/skills` | A |
| 与 `~/.codebuddy` 的关系 | 官方设置页说会自动加载用户级的 `.codebuddy` 配置（规则、技能、命令、MCP），但程序里只找到一次性迁移的代码，没有找到实时读取 `~/.codebuddy/skills` 的代码。旧版以 `~/.codebuddy` 为配置目录，现在只做迁移 | C / A |
| 项目级技能 | 宿主扫 `<当前目录>/.workbuddy/skills`；命令行核心扫 `<工作区>/.codebuddy/skills` | A |
| 命令 / 子代理 | `~/.workbuddy/commands`、`~/.workbuddy/agents`。宿主模式下自定义子代理不加载，命令只扫用户目录。本机两处都不存在 | A |
| MCP | `~/.workbuddy/mcp.json`（**不是** `~/.workbuddy/.mcp.json`） | A |
| 钩子 | `~/.workbuddy/settings.json` 的 `hooks` 键（结构同 CodeBuddy 命令行）；宿主是否把钩子配置透传给命令行核心未直接核实。本机没有 `hooks` 键 | A / U |

**坑**

- 没有「用户规则文件」这一层：能放规则的要么是应用自己会改写的人设文件（FC-6），要么是只有 4,000 字符、留给用户自己笔记的 `MEMORY.md`。托管区块不该写进这两处。
- 往 `~/.codebuddy` 放东西对 WorkBuddy 未必生效，官方说法与程序对不上（FC-14）。
