# 故障案例（按症状查）

每条：**症状 → 判据（怎么确认是这个原因）→ 处理 → 依据**。遇到新坑按这个格式加一条。

## FC-1 分发物写进了 agent 不读的目录

- **症状**：安装工具报成功、`status` 全绿，agent 里看不到 skill 或命令。
- **判据**：文件确实在盘上，但那个目录不在 agent 的读取路径表里。程序包里搜不到该路径（[evidence-and-verification.md](evidence-and-verification.md) §2），或哨兵法读不到。
- **处理**：改到程序里能搜到的读取路径重装；旧目录确认无用后整目录删除。安装器自己要有「内置 harness 不得指向已知死目录」的回归用例。
- **依据**：Antigravity 2.38.0 只读 `~/.gemini/config/`；ShipGate ≤ 0.4.1 把 skills 与 workflows 写进了 `~/.gemini/antigravity/global_skills` 与 `~/.gemini/antigravity/global_workflows`，文件齐全、工具全绿，agent 一个都读不到（A：程序里的路径表；盘点脚本报 `LEGACY_DIR`）。同类：CodeBuddy CN IDE 的外壳数据目录 `~/.codebuddycn` 里只有 `argv.json` 与 `extensions/`，agent 配置在 `~/.codebuddy`（A）。

## FC-2 规则文件被静默截断或整份丢弃

- **症状**：agent 不知道规则文件后半部分的规则；排在文件末尾的托管区块（ShipGate）完全不生效。另一种形态：agent 启动时报「规则文件过大」，整份不加载。
- **判据**：文件字节数（或字符数）超过该 agent 的单文件上限；agent 读文件时末尾出现 `<truncated N bytes>` 之类的标记。盘点脚本报 `RULE_OVER_LIMIT` / `RULE_BLOCK_TRUNCATED`。
- **处理**：卡片有 `fit` 预设的用 `fit-rule-file.mjs`（先干跑）；没有的精简文件，或拆到该 agent 会读的另一个来源。拆完让 agent 在新会话里确认旁路内容读到了。
- **依据**：Antigravity 单个规则文件上限 24,000 字节、整行截断（A：36,286 字节的文件截掉 12,385 字节，只有 24,000 对得上；程序里有 `<truncated %d bytes>` 模板）。同一台机器上 dsh 是 65,536 字节一条指令链、ZCode 是 102,400 字节一个源文件，都是超限后截断。整份丢弃的：dsh 单个源文件超过 1,048,576 字节不加载（A）；CodeBuddy 命令行单个规则文件超过 40,000 字符直接拒绝并报错（A）。

## FC-3 扩展落了盘但没挂载

- **症状**：装好的钩子、门控从不触发。
- **判据**：扩展目录存在，但「已挂载」清单里没有它（有的 agent 要在配置里显式登记才加载）。
- **处理**：在该 agent 的挂载配置里登记。登记格式与生效的配置层以程序为准，不要照别的 agent 的格式抄。
- **依据**：dsh 0.2.2-rc.2 不自动加载 `~/.dsh/extensions/`，要看当前配置的 `cordis.patch.yml` 里有没有 `id: <扩展名>`（A）。盘点脚本报 `EXT_UNMOUNTED`。

## FC-4 子代理文件在，agent 不认

- **症状**：`~/.claude/agents/` 里有 `.md`，Claude Code 派不出这个 subagent，安装器却报「agents N 个」。
- **判据**：文件顶部 frontmatter 没有 `name:`。
- **处理**：补 `name:`（小写连字符）与 `description:`。安装器要校验 frontmatter，不能只数文件。
- **依据**：Claude Code 只按 frontmatter 的 `name` 注册 subagent，文件名不是回退（ShipGate 0.4.1 修复，A）。盘点脚本报 `SUBAGENT_MISSING_NAME`。

## FC-5 包在、命令没了

- **症状**：终端报「不是内部或外部命令」，但 `npm ls -g` 里有这个包。
- **判据**：
  - npm 全局的 shim 不在了，旁边留着 `.codex.cmd-*`、`.opencode.cmd-*` 这类改名备份；
  - 包目录里主程序缺失，只剩一个报错的替身文件（内容是「postinstall 脚本没有运行」）；
  - 另有一个无关的包抢了同一个命令名。
- **处理**：卸掉抢名的无关包 → 重装正确的包让 postinstall 跑完、shim 重建 → `where <命令>` 确认指向正确 → `<命令> --version`。重装前先看清旧版本的残留目录，别让两个版本并存。
- **依据**：Codex 0.172.0 的 npm 包缺主程序、无 shim，另有一个无关包 `codex@0.2.3` 抢了 `codex` 命令名；OpenCode 1.19.6 的 `bin` 里只有 479 字节的报错替身（A：包目录实物）。

## FC-6 手工改动被整份覆写

- **症状**：上次改的规则文件过了几天变回原样，或托管区块不见了。
- **判据**：同目录出现别的工具留下的备份（`.hostinit-bak.<时间>`、`.bak.<前缀>-<时间>`）；那个工具的脚本里有「把同一份正文写到多个镜像」的逻辑。
- **处理**：
  1. 改源模板，不要只改镜像；
  2. 覆写之后重跑依赖它的安装器（ShipGate 的托管区块会被 `shipgate doctor` 报出来）；
  3. 规则文件超限的拆分要能重跑：`fit-rule-file.mjs` 对逐字节相同的章节不重复搬。
- **依据**：`dev-host-init` 的 `render-now.py` 每次把同一份正文覆写到 `~/AGENTS.md`、`~/.claude/CLAUDE.md`、`~/.codex/AGENTS.md`、`~/.gemini/GEMINI.md`（A：脚本源码）。同类：`agent-config-bridge` 以 `~/.claude/CLAUDE.md` 为源，整份写 dsh、kimi 的 `AGENTS.md`（A：它的目标清单）。

## FC-7 技能根是链接

- **症状**：给 A 装的 skill 在 B、C、D 里也出现了；删掉一处，别处一起消失。工具显示的落点和声明的落点不一样。
- **判据**：盘点脚本报 `SHARED_SKILLS_ROOT`（技能根是链接，多个 agent 指向同一份）或 `SKILL_LINKS`（技能目录里一部分 skill 是链接）。
- **处理**：当作一份来管理：装一次、验一次、删一次都想到所有共用的 agent。安装器跟随链接写入是对的，不要为了「各装各的」把链接换成副本，除非确认各 agent 需要不同内容。
- **依据**：链接型技能根在安装器里会被跟随到真实目录再比较哈希（ShipGate 的 `resolveSkillsPath`，A）；断开的链接会 fail-closed。

## FC-8 「装到别的主目录去了」

- **症状**：日志里的路径是 `C:\Users\<短名>\...`，而主目录是 `C:\Users\<长名>`，像是装进了另一个账户。
- **判据**：两个路径是不是同一个目录：`dir /X <父目录>` 看 8.3 短名；或比较两者的真实路径（Node：`fs.realpathSync`）。系统变量 `TEMP`、`TMP` 常常写成短名。
- **处理**：是同一个目录就没事，不要去「清理」另一个账户。判「装到哪」一律看真实路径。
- **依据**：Windows 的 8.3 短文件名（A：`dir /X` 实测）。

## FC-9 两个 harness 共用一个注入文件

- **症状**：撤掉其中一个 harness，另一个的托管区块也没了。
- **判据**：两个 harness 的注入路径相同。
- **处理**：回滚时不要对二者之一单独撤销；先备份注入文件。
- **依据**：`gemini` 与 `antigravity` 都写 `~/.gemini/GEMINI.md` 的同一个托管区块（ShipGate 内置表）。

## FC-10 工具全绿，agent 还是不按规则做

- **症状**：`status`、`doctor` 都通过，agent 的行为却像没读过规则。
- **判据**：按 FC-1 到 FC-4 逐条排除；都不中，用哨兵法确认规则到底读没读到。盘点里它是 ✗ 的，先看 FC-17。
- **处理**：读到了但不遵守，是规则本身的写法或权重问题，不是分发问题——改规则的表达，不要反复重装。
- **依据**：分发链路上有四类「装了 ≠ 生效」，任何一类都能让工具全绿而 agent 无感（本文件 FC-1 到 FC-4）。

## FC-11 配置文件时间一直在变

- **症状**：刚核对过的 `settings.json`、`config.toml`，过几分钟修改时间又变了。
- **判据**：有没有常驻的模型路由、托盘类工具在后台改写各 agent 的模型配置（看进程表与文件内容里多出来的字段）。
- **处理**：不是故障时不要动它；改这类文件前先看它是否被别的进程托管，否则改动会被下一次同步冲掉。
- **依据**：本机有常驻托盘工具改写多个 agent 的模型配置（观测：文件修改时间随进程活动变化）。

## FC-12 仓库里冒出不认识的未跟踪目录

- **症状**：`git status` 里多出一个没人建过的目录（如 `cache/`），里面有 `index.json`。
- **判据**：看文件里的创建时间与会话启动时间的先后；看内容结构像不像某个 MCP 服务器的缓存；换一个目录启动会话看它是否跟着出现。
- **处理**：确认是 MCP 服务器在工作目录下建的缓存后，加进 `.gitignore`。不要在没查清来源前删——分不清是测试产物还是运行数据时，逐项问用户。
- **依据**：一个文献类 MCP 服务器每次会话启动都在当前工作目录下建 `cache/{endnote,fulltext,papers}/` 与 `index.json`（A：`created` 时间戳与会话启动时间吻合）。

## FC-13 同一个 agent 的不同产物各有各的目录

- **症状**：规则生效了，MCP 没反应；或往 IDE 外壳的数据目录里放了 agent 配置，没用。
- **判据**：卡片里这个 agent 列了两个以上的目录，用途各不相同（IDE 外壳的数据 / agent 的配置 / MCP / 技能）。
- **处理**：每一类产物按卡片里它自己的目录放；没取证的那一处标「未核实」，不要假设它们互通。
- **依据**：CodeBuddy CN IDE 的外壳数据在 `~/.codebuddycn`，agent 配置在 `~/.codebuddy`（A）；Trae 的规则与 skill 在 `~/.trae`，MCP 在 VS Code 的用户数据目录（A）；Roo Code 的全局指令与 MCP 在 VS Code 的 globalStorage，规则目录与技能根在 `~/.roo`（A）。

## FC-14 内置文档互相矛盾

- **症状**：同一个 agent 的两份自带文档对上限、`.gitignore` 是否生效等说法相反。
- **判据**：两处原文并列；到程序里找对应的常量或模板串。
- **处理**：以程序级证据为准，矛盾记进卡片；程序里也找不到的标「未核实」，并用哨兵法实测。
- **依据**：Antigravity（单文件上限）、Grok CLI 0.2.93（规则文件 10,000 字符上限、skills 是否看 `.gitignore`）、Qoder CLI 1.1.3（`SKILL.md` 的 frontmatter 是否必填）都有自带文档打架的情况。WorkBuddy 的官方设置页说会加载用户级 `.codebuddy` 配置，程序里只找到一次性迁移的代码。

## FC-15 agent 升级后路径或上限变了

- **症状**：原来好用的落点升级后失效；或原本不超限的文件开始被截断。
- **判据**：版本号变了；卡片里的取证版本与当前版本不一致。
- **处理**：按 [evidence-and-verification.md](evidence-and-verification.md) §2 重取证，更新 `agents.json` 与卡片；不要沿用旧版本的事实。
- **依据**：Kiro 官网文档对应的是 1.4.x / CLI 3.x，本机 0.12.200 的钩子、`.agents/skills` 支持都与文档不符（A：程序包）；Antigravity 已把 workflows 标为过时并内置迁移工具（B）。

## FC-16 同一个 agent，IDE 和命令行读取规则不一样

- **症状**：给命令行取的证（读哪个规则文件、扫哪些技能根）用到 IDE 上不成立，或反过来。
- **判据**：两种形态在程序里是两套加载代码。卡片里把 IDE、命令行分成两行的，就是这种情况。
- **处理**：两种形态分别取证、分别记录；要共用一份落点时，选两套代码都读的那个。
- **依据**：CodeBuddy 的 IDE 不读 `~/.codebuddy/CODEBUDDY.md` 而命令行读；IDE 扫 5 个技能根而命令行只读 `~/.codebuddy/skills`；两套代码都读 `~/.codebuddy/rules/`（A）。

## FC-17 装了却看不到 ShipGate，工具不会提醒

- **症状**：盘点显示这个 agent 已安装，但它没有 ShipGate 的规则或 skill；`shipgate status` 里也没有它（它不是受管 harness，工具根本不看它）。
- **判据**：盘点脚本「可见」行是 ✗，隐患里有 `SHIPGATE_NOT_VISIBLE`。
- **处理**：先看它是不是读了别的 agent 的目录（✗ 后面有路径就不是）。要接入，按 [evidence-and-verification.md](evidence-and-verification.md) §4 取证，四项都有程序级证据再写适配器；取证不够就保持现状，不要往没验证过的目录写。
- **依据**：ShipGate 的 `status` / `doctor` 只检查内置表里的 harness；共享技能根（`~/.claude/skills`、`~/.agents/skills`）让一批没接入的 agent 也看得到 skill，但规则要另外看——本机实测里两者并不一致。

## FC-18 体检报「skill 与源不一致」，其实只差换行符

- **症状**：`shipgate doctor` / `status --strict` 报几十到几百条 `skill 与源不一致，需要重装：…`，退出码 1；按提示重装之后，换一份代码再来查，又全报。
- **判据**：查的那份代码和装的那份不是同一份副本（一个是 npm 包，一个是 `core.autocrlf=true` 的 git 检出）。逐文件比对已部署的 skill 与源：字节不同，但把 `\r\n` 都看成 `\n` 之后完全相同；用装它的那份代码自己来查是一致的。
- **处理**：ShipGate 0.5.0 及更早版本的体检逐字节比，这是它的误报，不是分发坏了——用同一份代码装和查即可，不要去改已部署的文件。0.5.0 之后的版本比内容时忽略换行符，不再报。要提交里的原始字节时记得 `git -c core.autocrlf=false archive …`：不带这个开关，导出的已经被转成了 CRLF。
- **依据**：2026-12-05 发 0.5.0 后核对：以 npm 包里的字节为源，查一台从 `autocrlf` 检出装出来的机器，`ok=false`、378 处全是 skill 与源不一致；65 个源文件里 50 个只差换行符、0 个内容不同（A：只读探针 + 逐文件比对）。`doctor` 只列前 10 条 finding，误报一多，真漂移就挤出了列表。
