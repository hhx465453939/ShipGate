# 本机档案：这台机器上装了哪些 agent

**取证日期：2026-12-05** ｜ Windows 10 ｜ 主目录下装了 19 个编码 agent（agent 表里共 20 个，Gemini CLI 没装）；ShipGate 0.5.0 已接入 15 个（同日部署：规则可见 17/18、skill 可见 18/18）

[agent-cards.md](agent-cards.md) 回答「某个版本的 agent 怎么读配置」；这一页回答「**这台机器**上装了什么、目录怎么连、有哪些本机特有的坑」。两种事实过期的原因不同（卡片随 agent 升级，这一页随本机装/卸与改链接），所以分开写。

- 盘点脚本每次运行都拿这一页的总表和实测对比：输出顶部写「与实测一致」才能直接照这一页办事；写「不一致」就看隐患 `PROFILE_DRIFT`——本机变了就更新这一页，换了一台机器就别照搬。
- 版本、字节数、skill 个数是取证当时的样子，会变。拿不准以 `fleet-inventory.mjs` 的实测为准。
- 这一页随 skill 公开分发，所以只写 `~/` 相对路径，不写用户名、主目录别名、内网地址、本地盘符路径。

## 1. 一页总表

表里的 id 与 `scripts/agents.json` 一一对应（测试钉死，两处不漂移）。「ShipGate」一栏：**接入** = ShipGate 的内置 harness 会往它的落点装东西（默认是 skill + 规则文件里的托管区块，只装了一样的会注明）；**未接入** = ShipGate 不管它，括号里写的是它靠什么看到 ShipGate。

| id | 名称 | 形态 · 版本 | 配置根 | 规则文件 | 技能根 | ShipGate |
|---|---|---|---|---|---|---|
| `claude` | Claude Code | 命令行 · 2.1.337 | `~/.claude` | `~/.claude/CLAUDE.md` | `~/.claude/skills`（真实目录，其他 agent 的链接都指向它） | 接入：`claude` |
| `codex` | Codex CLI | 命令行 · 0.172.0 | `~/.codex` | `~/.codex/AGENTS.md` | `~/.codex/skills`（自己的）、`~/.agents/skills`（联接） | 接入：`codex` |
| `pi` | pi | 命令行 · 1.7.0 | `~/.pi` | `~/.pi/agent/APPEND_SYSTEM.md` | `~/.agents/skills`（联接）；`~/.pi/agent/skills` 不存在 | 接入：`pi` |
| `dsh` | dsh | 桌面应用 · 0.2.2-rc.2 | `~/.dsh` | `~/.dsh/AGENTS.md`（65,536 字节上限） | `~/.agents/skills`（联接） | 接入：`dsh` |
| `kimi` | Kimi Code | 命令行 · 0.28.1 | `~/.kimi-code` | `~/.kimi-code/AGENTS.md` | `~/.kimi-code/skills`（自己的）、`~/.agents/skills`（联接） | 接入：`kimi` |
| `cursor` | Cursor | IDE · 3.13.10 | `~/.cursor` | `~/.cursor/rules/shipgate.mdc` | `~/.cursor/skills`（自己的，不读 Claude Code 的技能目录） | 接入：`cursor` |
| `antigravity` | Antigravity | IDE · 2.38.0 | `~/.gemini`（数据在 `~/.gemini/antigravity`） | `~/.gemini/GEMINI.md`（24,000 字节上限；已拆分，现在 23,024） | `~/.gemini/config/skills`（联接） | 接入：`antigravity` |
| `zcode` | ZCode | 桌面应用 · 4.0.0 | `~/.zcode` | `~/.zcode/AGENTS.md`（102,400 字节上限） | `~/.zcode/skills`（大部分是指向 Claude Code 技能目录的链接，见第 2 节）、`~/.agents/skills`（联接） | 接入：`zcode` |
| `qwen-code` | Qwen Code | 命令行 · 0.0.13 | `~/.qwen` | `~/.qwen/QWEN.md`（只有托管区块） | 没有 skills 机制 | 接入：`qwen`（只装托管区块） |
| `opencode` | OpenCode | 命令行 · 1.19.6 | `~/.config/opencode` | `~/.config/opencode/AGENTS.md`（不存在，回退读 `~/.claude/CLAUDE.md`） | `~/.claude/skills`、`~/.agents/skills` | 未接入（读 `~/.claude` 的目录，已覆盖） |
| `kiro` | Kiro | IDE · 0.12.200 | `~/.kiro` | `~/.kiro/steering/shipgate.md`（目录里只有这一个规则文件） | `~/.kiro/skills`（32 个，全是 ShipGate 装的） | 接入：`kiro` |
| `trae` | Trae | IDE · 3.5.73 | `~/.trae` | `~/.trae/user_rules.md`（只有托管区块） | `~/.trae/skills`（32 个，全是 ShipGate 装的） | 接入：`trae` |
| `grok-cli` | Grok CLI | 命令行 · 0.2.93 | `~/.grok` | `~/.grok/AGENTS.md`（不存在，兼容读 `~/.claude/CLAUDE.md`） | `~/.grok/skills`（自己的）、`~/.claude/skills` | 未接入（读 `~/.claude` 的目录，已覆盖） |
| `qoder-cli` | Qoder CLI | 命令行 · 1.1.3 | `~/.qoder` | `~/.qoder/AGENTS.md`（只有托管区块） | `~/.agents/skills`（联接） | 接入：`qoder` |
| `codebuddy` | CodeBuddy | CN 版 IDE · 1.106.1（另带命令行） | `~/.codebuddy` | `~/.codebuddy/rules/`（用户自己写的 1 个规则 + ShipGate 的 `shipgate.mdc`）；`~/.codebuddy/CODEBUDDY.md` 只有命令行读 | `~/.codebuddy/skills`（自己的）、`~/.claude/skills`、`~/.agents/skills` | 接入：`codebuddy` |
| `workbuddy` | WorkBuddy | 桌面应用 · 5.11.3 | `~/.workbuddy` | 没有合适的规则文件（人设文件由应用自己改写） | `~/.workbuddy/skills`（自己的，62 个） | 接入：`workbuddy`（只装 skill） |
| `copilot` | GitHub Copilot | VS Code 内置 · VS Code 1.140.1 / copilot-chat 0.77.0 | `~/.copilot` | `~/.copilot/copilot-instructions.md`（不存在）；读 `~/.claude/CLAUDE.md` | `~/.claude/skills`、`~/.agents/skills` | 未接入（读 `~/.claude` 的目录，已覆盖） |
| `cline` | Cline | VS Code 扩展 · 4.1.28 | `~/.cline` | `~/.cline/rules/shipgate.md`（目录里只有这一个规则文件） | `~/.agents/skills`（联接） | 接入：`cline` |
| `roo-code` | Roo Code | VS Code 扩展 · 3.54.0 | `~/AppData/Roaming/Code/User/globalStorage/rooveterinaryinc.roo-cline`（`~/.roo` 不存在） | `~/.roo/rules/`（目录不存在） | `~/.agents/skills`（联接） | 未接入（规则文件一项没有 A 级证据） |

## 2. 技能目录怎么连

真实的那一份只有 `~/.claude/skills`；其余大多数 agent 是经链接读到它的。

```
~/.claude/skills                 真实目录，88 个 skill（80 个真实目录 + 8 个链接）
   ▲
   ├── ~/.agents/skills          目录联接（junction）。读它的有 10 个：
   │                             codex、pi、dsh、kimi、zcode、qoder-cli、cline、roo-code、copilot、codebuddy（IDE）
   └── ~/.gemini/config/skills   目录联接（junction）。读它的只有 antigravity
```

各自独立的真实技能根（与上面那份互不相通，要各装各的）：

| 技能根 | skill 数 | 属于 | 里面的随包 skill 副本 |
|---|---|---|---|
| `~/.codex/skills` | 62 | codex（先读它，再读 `~/.agents/skills`） | 32 个 |
| `~/.kimi-code/skills` | 32 | kimi | 32 个（全部） |
| `~/.cursor/skills` | 33 | cursor（只读这一个） | 32 个 |
| `~/.zcode/skills` | 83 个可用：78 个经链接、5 个是真实目录；另有 3 个失效的链接 | zcode | 32 个（27 个经链接落在 `~/.claude/skills`，5 个是真实目录） |
| `~/.kiro/skills` | 32 | kiro（只读这一个） | 32 个（全部） |
| `~/.trae/skills` | 32 | trae | 32 个（全部） |
| `~/.codebuddy/skills` | 62 | codebuddy（命令行只读这一个） | 32 个（其中 22 个盖掉了同名的旧副本，见第 4 节第 13 条） |
| `~/.workbuddy/skills` | 62 | workbuddy（只读这一个） | 32 个（其中 19 个盖掉了同名的旧副本） |
| `~/.grok/skills` | 8 | grok-cli | 没有（未接入） |

由此得出的事实：

- **装进 `~/.claude/skills` 一处，14 个 agent 看得到**：claude、codex、pi、dsh、kimi、antigravity、zcode、opencode、grok-cli、qoder-cli、codebuddy、copilot、cline、roo-code。
- **看不到 `~/.claude/skills` 的只有 5 个**：cursor、workbuddy、kiro、trae 各有自己的技能根；qwen-code 没有 skills 机制。
- **`~/.zcode/skills` 的链接是逐个建的**：新装进 `~/.claude/skills` 的 skill 不会自动出现在 `~/.zcode/skills`，要另外建链接。ShipGate 往这里装 skill 时，同名位置已经是链接的就顺着链接写（只留一份），没有链接的建成真实目录（现在有 5 个：`agent-fleet-ops`、`loop-runner`、`overnight-playbook`、`shipgate-context-compact`、`subagent-contract`）。
- **从 `~/.claude/skills` 删一个 skill，14 个 agent 同时失去它。**
- **随包的 32 个 skill 在 8 个独立技能根里各有一份副本**（codex、kimi、cursor、zcode、kiro、trae、codebuddy、workbuddy），由 `shipgate install` 覆盖更新；改要改仓库里的源，别手改副本——下次安装会被盖回去。手工装的非随包 skill 不受影响。
- `~/.claude/skills` 里的 8 个链接：7 个指向 `~/AppData/Roaming/CherryStudio/Data/Agents/.claude/skills/` 下的同名 skill（`code-mate-*` 四个、`find-skills`、`office-transform`、`skill-creator`），1 个（`nsfc-grant-crawler`）指向开发目录下的一个项目仓库。它们的主人在别处，这里只是入口。
- `~/.agents/skills` 这个联接是 `agent-config-bridge` 建的（它以 `~/.claude/` 为源往各 agent 桥接，技能这一项用的是目录联接而不是复制；见第 3 节）。

## 3. 规则文件：谁在写、多大

**有五个写入者。** 直接改这些文件，下一次别人写就没了；要改内容，改写入者的源。

| 写入者 | 写哪里 | 怎么写 |
|---|---|---|
| `dev-host-init` 的 `render-now.py` | 把同一份规则正文**整份覆写**到 `~/.claude/CLAUDE.md`、`~/AGENTS.md`、`~/.codex/AGENTS.md`、`~/.gemini/GEMINI.md`；向 `~/.pi/agent/APPEND_SYSTEM.md` 追加。写完后自动做两件事：`GEMINI.md` 超限就拆分；把托管区块写回原本带区块的那几份 | 每次运行都重写 |
| `agent-config-bridge`（开发目录下的工具，不在 PATH 上） | 以 `~/.claude/` 为源桥接到 pi、dsh、kimi：`~/.claude/CLAUDE.md` → `~/.dsh/AGENTS.md`、`~/.kimi-code/AGENTS.md`、`~/AGENTS.md`（整份）；skill → `~/.agents/skills`；命令 → `~/.pi/agent/prompts` | 按它的目标清单整份写。它跑过之后，dsh、kimi 的规则文件会变成 CLAUDE.md 的全文（现在 kimi 那份只有 ShipGate 区块，6,998 字节） |
| ShipGate（`shipgate install`） | 在每个 harness 的注入文件末尾维护托管区块 `<!-- shipgate:begin vN --> … <!-- shipgate:end -->` | 只动区块，不碰其余内容 |
| `agent-fleet-ops` 的拆分脚本（`fit-rule-file.mjs`） | 只动 `~/.gemini/GEMINI.md`：把排在后面的 `## ` 整章原样搬到旁路文件 `~/.gemini/config/plugins/user-rules-ext/rules/ext.md`，主文件里不留指引行 | 整章搬走，一行不丢；写盘前备份、写完自检 |
| aislop 安装器 | `~/.claude/CLAUDE.md` 末尾的 `@AISLOP.md` 一行 | — |
| 未核实 | `~/.zcode/AGENTS.md`：区块之外的正文与 `~/.claude/CLAUDE.md` 逐字节相同 | 同步它的工具没找到。改了 CLAUDE.md 之后，核对这一份有没有跟着变 |

**取证当时的字节数**（全部是 CRLF 换行、无 BOM；手工改写时保持，否则字节数对不上）：

| 文件 | 字节数 | 上限 | 余量 |
|---|---|---|---|
| `~/.gemini/GEMINI.md` | 23,024 | 24,000 | 976。2026-12-05 拆分过，搬走的章节在旁路文件 `~/.gemini/config/plugins/user-rules-ext/rules/ext.md`（13,628 字节，LF 换行） |
| `~/.dsh/AGENTS.md` | 41,418 | 65,536（整条指令链合计） | 24,118 |
| `~/.zcode/AGENTS.md` | 40,736 | 102,400 | 61,664 |
| `~/.claude/CLAUDE.md` | 40,736 | 无 | — |
| `~/.codex/AGENTS.md` | 38,384 | 无 | — |
| `~/.pi/agent/APPEND_SYSTEM.md` | 11,714 | 无 | — |
| `~/AGENTS.md` | 34,417 | 无 | 不带托管区块：没有内置 harness 以它为注入文件 |
| 只含托管区块的 6 份：`~/.kimi-code/AGENTS.md`、`~/.qwen/QWEN.md`、`~/.kiro/steering/shipgate.md`、`~/.trae/user_rules.md`、`~/.qoder/AGENTS.md`、`~/.cline/rules/shipgate.md` | 各 6,998 | Trae 未核实，其余无 | — |
| `~/.cursor/rules/shipgate.mdc`、`~/.codebuddy/rules/shipgate.mdc` | 各 7,108（多出的 111 字节是文件头的元数据） | 无 | — |
| `~/.codebuddy/CODEBUDDY.md` | 4,730 字符 | 40,000 字符 | — |

14 份受管文件里的 ShipGate 托管区块逐字节相同（6,997 字节），所以文件大小的差别全在区块之外的正文。

## 4. 本机特有的坑

每条：**现在是什么样 → 怎么处理**。标「已处理」的是 2026-12-05 这次部署里解决的，留着是为了复发时认得出来。通用判据见 [failure-casebook.md](failure-casebook.md) 对应的条目。

1. **Antigravity 的规则文件曾经超限（已处理；重渲染之后可能复发）。** 现在 `~/.gemini/GEMINI.md` 23,024 字节 < 24,000，托管区块完整；搬走的章节在旁路文件 `~/.gemini/config/plugins/user-rules-ext/rules/ext.md`（插件规则，`trigger: always_on`），插件说明在它上一层的 `plugin.json`。复发路径：`/dev-host-init` 重渲染会把主文件写回 36 KB——渲染器收尾现在会自动拆分并写回区块（输出里的 `[拆分]`、`[恢复]`、`[WARN]` 行要看），渲染完仍要跑 `shipgate doctor` 与盘点，确认没有 `RULE_OVER_LIMIT`、`RULE_BLOCK_TRUNCATED`。Antigravity 新会话里是否真读到了旁路文件和整段区块，要主人做一次哨兵验证（[evidence-and-verification.md](evidence-and-verification.md) §3.1）。（FC-2）
2. **Antigravity 的旧落点已停用（2026-12-05）。** `~/.gemini/antigravity/global_skills`、`global_workflows` 是 ShipGate 0.4.0 写的，Antigravity 2.38.0 不读；已由 `shipgate install --prune` 删除，删之前的整目录备份在 `~/.config/shipgate/backups/pre-0.5.0-20261205/`。→ 盘点再报 `LEGACY_DIR` = 有旧版本的 ShipGate 又写了一遍，重跑 `shipgate install --prune`（它只删 manifest 记过、哈希对得上的东西）。（FC-1）
3. **dsh 的 aislop 扩展要手工挂载（2026-12-05 已挂，待 dsh 启动后确认生效）。** 安装器对 dsh 只把扩展拷到 `~/.dsh/extensions/aislop-hook/`，不写它的配置——dsh 不会自动加载 extensions 目录，`~/.dsh/profiles/desktop/cordis.patch.yml` 里没有条目就不生效。那个配置文件是多方共管的（Magpie、dsh-skin、agent-config-bridge 各管各的段落），这次是在文件末尾追加了一条带 `shipgate` 注释的条目，改前的备份在上面那个备份目录里。→ 换机器或重装后：盘点报 `EXT_UNMOUNTED` 就照扩展说明，在文件末尾加 `- insert:` 一条（`id: aislop-hook`、`name: '../../extensions/aislop-hook/index.js'`），加之前先看 dsh 是否在运行；加完用 YAML 解析器核对「只多了一条」。确认生效：在 dsh 里编辑一个文件，看有没有 aislop 的反馈。（FC-3）
4. **Claude Code 的两个子代理文件曾缺 `name`（已处理）。** ShipGate 0.4.0 装的 `~/.claude/agents/context-builder.md`、`debug-executor.md` 没有 `name`，Claude Code 不注册它们；0.5.0 重装后已带上。→ 判据：盘点报 `SUBAGENT_MISSING_NAME` 就是没装好，重跑 `shipgate install`。（FC-4）
5. **Codex 和 OpenCode 的终端命令曾坏掉（2026-12-05 已修）。** 两处坏法：npm 的安装被打断，命令垫片停在临时文件名上，正式名字的 `codex`、`opencode` 不存在；包本身也不完整——Codex 的平台二进制包缺 `codex.exe`，OpenCode 的 `bin/opencode.exe` 只是「收尾脚本没运行」的占位文件。另有一个无关的老包 `codex@0.2.3`（静态站点文档生成器）占着 `codex` 这个命令名，已卸载。→ 处理顺序：`npm rm -g codex` → `npm i -g @openai/codex@<版本>` → `npm i -g opencode-ai@<版本>` → `codex --version`、`opencode --version`。agent 本体和配置目录（`~/.codex`、`~/.config/opencode`）不受影响，坏的只是启动器。（FC-5）
6. **本机的 npm 只自动运行白名单里的安装脚本。** 用户级 `~/.npmrc` 设了 `allow-scripts`，名单里只有 Claude Code。`opencode-ai` 靠安装后的收尾脚本把真正的程序放到 `bin/opencode.exe`，脚本被跳过时命令会报「postinstall script was not run」。→ 装或升级 `opencode-ai` 之后一定跑一次 `opencode --version`；看到这句就按 npm 自己给的提示执行 `npm install -g --allow-scripts=opencode-ai opencode-ai@<版本>`，或手动 `node <npm 全局目录>/node_modules/opencode-ai/postinstall.mjs`。白名单是主人的安全设置，不要替他改。
7. **规则文件有五个写入者，互相覆写。** 见第 3 节。最容易踩的顺序：改了 `~/.gemini/GEMINI.md` → 跑了一次 `/dev-host-init` 或 `agent-config-bridge` → 内容被整份写回。（FC-6）
8. **`shipgate` 命令运行的就是仓库工作树里的代码。** 全局的 `shipgate` 是 npm link 到开发目录下的 ShipGate 仓库：仓库一改，命令行为立刻变（包括没写完的改动）；而 agent 身上的分发物不会跟着变，要重跑 `shipgate install`。判「装好了」看 `shipgate doctor` 的退出码，不看 `--version`。
9. **日志里的主目录是 8.3 短名。** 系统变量 `TEMP`、`TMP` 里的用户目录名是短名，和长名指向同一个目录，不是「装到别的账户去了」。（FC-8）
10. **常驻的 Magpie 托盘会改写 agent 的模型配置。** `~/.qwen/settings.json`、`~/.kimi-code/config.toml`、`~/.codex/magpie-models.json` 这类文件的修改时间会随它变，不是故障；改这类文件前先想好会不会被下一次同步冲掉。（FC-11）
11. **会话里的 MCP 服务器会在仓库里建 `cache/`。** 文献类的那个每次启动都在当前工作目录建 `cache/`，ShipGate 仓库里就有。→ 仓库的 `.gitignore` 收留它；别当测试产物删，那是运行数据。（FC-12）
12. **四个 agent 只拿得到 ShipGate 的规则。** `~/.kiro/steering/`、`~/.trae/user_rules.md`、`~/.qoder/AGENTS.md`、`~/.cline/rules/` 里现在各只有一个文件，内容只有托管区块——`dev-host-init` 的规则主文档不写它们的目录，所以除了 ShipGate 规则它们得不到任何全局规则。要加就往这几个文件里写（Kiro 把 steering 目录下每个 `.md` 都读；Cline 的规则目录只扫一层）。Trae 的读取上限没有核实，写多了要做哨兵验证。`~/.grok/AGENTS.md` 不存在，grok-cli 兼容读 `~/.claude/CLAUDE.md`。
13. **CodeBuddy、WorkBuddy 的技能根里，随包 skill 盖掉过同名旧副本。** 2026-12-05 部署时 `~/.codebuddy/skills` 有 22 个、`~/.workbuddy/skills` 有 19 个目录与随包 skill 同名，内容是 2026 年 6–9 月的旧拷贝，已被随包版本覆盖。安装器只把旧的 `SKILL.md` 备份成 `SKILL.md.shipgate-bak.<日期>`，目录里其余同名文件直接覆盖、多出来的文件保留；两个技能根的整根备份（tar）在 `~/.config/shipgate/backups/pre-0.5.0-20261205/`。→ 再往这两个根装东西之前，先比对同名目录；要找回旧版去备份里取。
14. **不是注入文件的文件里出现托管区块，没人管它。** `~/AGENTS.md` 里曾留着 ShipGate 0.2.1 时代的旧区块：没有内置 harness 以这个文件为注入文件，`shipgate install` 不刷新它，`shipgate doctor` 也不查它，版本就一直停在旧的上（2026-12-05 已删）。→ 以后在 `~/AGENTS.md` 这种「被别的工具从 CLAUDE.md 整份复制出来、又没有内置 harness 管它」的文件里看到 `shipgate:begin`，它不会跟着 ShipGate 升级：要么删掉那段，要么改写入者的源。判是不是没人管：`shipgate status` 的表里没有哪个 harness 的注入文件是它。

## 5. 本机没有、或不适用的

- **Gemini CLI 没装。** `~/.gemini` 整个目录属于 Antigravity：里面的 `GEMINI.md` 是 Antigravity 在读，`antigravity/` 是它的数据目录，`config/` 是它读配置的位置。
- **`~/.agents/AGENTS.md` 不存在。** dsh、kimi、cline 都会读它，本机没有这份文件；`~/AGENTS.md` 有（`dev-host-init` 与 `agent-config-bridge` 都会写它），ShipGate 不往里写。
- **另一个 Windows 账户下只有 1 个 agent 目录**，没有第二套 agent；运维只针对当前账户的主目录。

## 6. 在这台机器上的固定动作

| 要做的事 | 怎么做 |
|---|---|
| 看一眼现在什么状态 | `node ~/.claude/skills/agent-fleet-ops/scripts/fleet-inventory.mjs`，先看顶部两行（覆盖率、档案是否与实测一致），再按 error → warn 处理 |
| 更新 / 全局部署 ShipGate | 在 ShipGate 仓库里：`shipgate install --dry-run` 看计划 → `shipgate install --yes --hooks`（要清旧落点再加 `--prune`）→ `shipgate doctor`（退出码 0，应报 15 个 harness 一致）→ 盘点 → 看 dsh 的扩展挂载条目还在 → 让 agent 在新会话里确认读到 |
| 跑过 `/dev-host-init` 之后 | `shipgate doctor`（托管区块还在不在）+ 盘点（`~/.gemini/GEMINI.md` 是否又超限）；再看一眼 `~/AGENTS.md` 有没有多出托管区块 |
| 给所有 agent 装一个 skill | 装进 `~/.claude/skills`（14 个看得到）→ cursor、workbuddy、kiro、trae 各自的技能根另装 → 盘点的「可见」行确认。随包的 32 个已经在每个根里有一份，不用手工装 |
| 改全局规则的内容 | 改 `dev-host-init` 的源（规则模板与 `agent-reference/` 下的偏好文件），不要只改那几份镜像；渲染器收尾会自动拆分 `GEMINI.md` 并写回区块，渲染后仍跑 `shipgate doctor` |
| 动过 Trae、CodeBuddy 的规则文件之后 | 这两个的读取上限没有核实，`shipgate doctor` 查不了 → 让该 agent 在新会话里复述规则文件的最后一行（哨兵法） |
| Codex / OpenCode 敲命令没反应 | 先 `codex --version`、`opencode --version`；报错按第 4 节第 5、6 条处理 |

## 7. 维护规则

- **什么时候改这一页**：装了或卸了 agent、改了技能目录的链接、agent 升级后路径或上限变了、第 4 节的坑出现或消除（处理完一条就把状态写回去）。
- **改哪里**：改仓库里的 `skills/agent-fleet-ops/references/host-profile.md`，再 `shipgate install`。已安装目录里的那一份是副本，下次安装会被仓库版本覆盖，别直接改它。
- **新 agent 不在 `scripts/agents.json` 里时，盘点根本看不到它**：先按 [evidence-and-verification.md](evidence-and-verification.md) §4 取证进表，再写进这一页的总表。
- **改完跑盘点**：顶部写「与实测一致」才算改对；总表每一行的路径都必须是 agent 表里那个 agent 的路径（或它的上级目录），测试会拦。
- **只写 `~/` 相对路径**：用户名、主目录别名、内网地址、本地盘符路径、凭据一律不写。
