# harness 矩阵与适配

## 内置

| id | 标签 | 探测路径 | skills | commands | agents | 注入文件 | 硬门控 |
|---|---|---|---|---|---|---|---|
| `claude` | Claude Code | `~/.claude` | `~/.claude/skills` | `~/.claude/commands` | `~/.claude/agents` | `~/.claude/CLAUDE.md` | — |
| `pi` | pi agent | `~/.pi` | `~/.agents/skills` | `~/.pi/agent/prompts` | — | `~/.pi/agent/APPEND_SYSTEM.md` | `~/.pi/agent/extensions/enforce-rules` |
| `dsh` | dsh | `~/.dsh` | `~/.agents/skills`（与 pi 同一链接） | — | — | `~/.dsh/AGENTS.md` | `~/.dsh/extensions/enforce-rules` |
| `codex` | Codex CLI | `~/.codex` | `~/.codex/skills` | — | — | `~/.codex/AGENTS.md` | — |
| `gemini` | Gemini CLI | `~/.gemini` | `~/.gemini/skills` | — | — | `~/.gemini/GEMINI.md` | — |
| `cursor` | Cursor | `~/.cursor` | `~/.cursor/skills` | — | — | `~/.cursor/rules/shipgate.mdc` | — |
| `kimi` | Kimi Code | `~/.kimi-code` | `~/.kimi-code/skills` | —（官方不支持 Claude commands） | — | `~/.kimi-code/AGENTS.md` | — |
| `antigravity` | Antigravity | `~/.gemini/antigravity` | `~/.gemini/config/skills` | `~/.gemini/config/global_workflows` | — | `~/.gemini/GEMINI.md` | — |
| `zcode` | ZCode | `~/.zcode` | `~/.zcode/skills` | `~/.zcode/commands` | — | `~/.zcode/AGENTS.md` | — |

### Cursor 的 skills 依据（2026-11-28 实测）

`skills: null` 是过期声明，已改为 `~/.cursor/skills`：

- 用户级 skill 已存在于 `~/.cursor/skills/shidianguji-fetcher/SKILL.md`；
- `~/.cursor/skills-cursor/` 下有 20 个 Cursor 内置 skill（`create-skill`、`create-rule`、`loop`、`babysit` …），说明 Agent Skills 已在该版本落地；
- 写入用户级路径与官方内置同构，不会覆盖内置集（内置在 `skills-cursor/`，分发只写 `skills/`）。

### 引擎共享，指导分发

`aislop` / `cbh` 是**进程级依赖**：装在 PATH 上一次，claude / pi / dsh / codex / gemini / cursor / kimi / antigravity 的 shell 工具都能调。ShipGate 不需要也不应该给每个 harness 装一份引擎。

按 harness 分发的是**闸用法 skill**（`shipgate-quality` / `shipgate-security`）：每个 harness 的 skills 根各一份，内容相同。所以多 agent 环境下的验收是两件事：

1. `shipgate doctor` 引擎节全绿、且没提示「bin 目录不在 PATH」；
2. 各 harness 的 skills 根里都有这两份 skill（`shipgate status` 的 skills 列不为 0）。

### ZCode 接入说明

ZCode 是高频使用的高智能体，已正式纳入内置软约束 harness（不安装硬门控扩展）：

- 探测：`~/.zcode`
- 分发：`~/.zcode/skills`（31 个 skill）+ `~/.zcode/commands`（24 个命令）+ `~/.zcode/AGENTS.md`（ShipGate 托管区块）

### Antigravity 落点说明（2026-12-04 实测 Antigravity 44.9.1）

`~/.gemini` 整个目录属于 Antigravity（另装了 Gemini CLI 的机器才有 `~/.gemini/skills`）。用户级配置根是 `~/.gemini/config/`，ShipGate 的分发物都落在它下面：

| 用途 | 路径 |
|---|---|
| 探测根目录（Antigravity 的数据目录，只作探测信号） | `~/.gemini/antigravity` |
| 全局 Skills（ShipGate 写这里） | `~/.gemini/config/skills/<name>/SKILL.md` |
| 全局 Workflows（ShipGate 分发 commands） | `~/.gemini/config/global_workflows/<name>.md` |
| 全局 Rules（ShipGate 维护托管区块） | `~/.gemini/GEMINI.md` |
| 项目级 Skills | `<repo>/.agents/skills/<name>/SKILL.md`（或 `_agents/skills/`） |
| 项目级 Workflows | `<repo>/.agents/workflows/*.md`（迁移说明同时列出 `_agents/`、`.agent/`、`_agent/` 下的 `workflows/`） |

依据是语言服务器程序里内嵌的路径说明：「migrate-workflows」把全局技能的落点写作 `~/.gemini/config/skills/<name>/SKILL.md`，全局工作流扫描 `~/.gemini/config/global_workflows/*.md`；实机上 `~/.gemini/config/skills/` 也已存在。对程序文件做字符串扫描，`global_skills` 出现 0 次——所以**不要**写到 `~/.gemini/antigravity/global_skills` 或 `global_workflows`：`status` 与 `doctor` 只核对 manifest 记录的 hash 与落点内容，落点不被读取时它们照样全绿（见 `CHG-20261204-antigravity-config-paths`）。

Antigravity 已把 workflows 标为过时，内置技能会建议迁成 skills；44.9.1 仍读取 `global_workflows/`。上游若停止读取，commands 需改为按 skills 分发。

### `aislop` per-edit 钩子覆盖

`shipgate install --hooks` 为 `claude` / `codex` / `cursor` / `gemini` / `pi` / `antigravity` 调用 `aislop hook install --<id>`；同时为 `dsh` 安装 ShipGate 自带的 `~/.dsh/extensions/aislop-hook/` 扩展（与 pi 的 `tool_result` 事件同构，按需在 `cordis.patch.yml` 挂载）。

能力缺失不是缺陷：harness 没有对应目录就跳过，并在输出里写明「commands 跳过：harness 无 commands 目录」，不静默。

**pi 的 prompts 就是它的 slash command 目录**：格式（frontmatter `description` + `# /name`）与 ShipGate 的 `commands/*.md` 一致，所以 22 个命令原样复用。目标位置已有同名文件时（比如你自己手写的 prompt），ShipGate 会备份为 `*.shipgate-bak.<日期>` 并在输出里明确报出「覆盖了 N 个」，不会静默覆盖。

## 两类 harness，两种约束策略

**成熟 harness（claude / codex / gemini / cursor / kimi / antigravity）**：有各自的权限与工具治理面，ShipGate 没有可挂的 hook。给它们 skills + 注入文档，靠「agent 读到规则后自觉 + `shipgate quality` 可验证」——文档里明确标注**软约束**。

**自由度高的 harness（pi / dsh 等）**：能自由读源码、跑命令。除 skills + 注入外，装一份进程级硬门控产物：破坏性命令分级拦截、跳层直读拦截、受保护工作区清场拦截。

## 装备清单

| 资产 | 源目录 | 目标 |
|---|---|---|
| skills | `skills/<name>/SKILL.md`（27 个） | `<harness>/skills/<name>/` |
| commands | `commands/*.md`（22 个） | `<harness>/commands/`（仅 claude） |
| agents | `agents/*.md`（2 个） | `<harness>/agents/`（仅 claude） |
| 注入 | `templates/agents-snippet.md` | `<harness>` 入口文档的托管区块 |
| 硬门控 | `assets/gates/**` | `<harness gate.dest>` |

skills 的分发判据是**整棵目录摘要**（`hashTree`）：入口 `SKILL.md`、`scripts/`、`references/`、模板任一变化都会重拷；并逐源文件比对目的目录（`sourceTreeDrift`），被篡改或半拷贝的技能会在下次 `install` 自愈。目的端用户自己加的文件不算漂移，不会造成每次安装都报“有变化”。

`agents/*.md` 的 frontmatter 必须带 `name` 与 `description`：Claude Code 只按 frontmatter 的 `name` 注册 subagent（文件名不是回退），缺了整个文件不加载，而安装器照常计入。`scripts/migrate-skillpack.mjs --check` 与 `test/skills.test.mjs` 都会拦。

## 硬门控产物

`assets/gates/` 是 vendored 产物，源出 `agent-config-bridge` 的 `bridge/gates/`：

```
assets/gates/
├── index.js        扩展入口
├── classifier.js   命令分类
├── policy.js       策略引擎
├── pi/index.js     pi 适配
├── pi/policy.json  pi 默认策略
├── dsh/index.js    dsh 适配
├── dsh/policy.json dsh 默认策略
└── profiles/       域配置（ai4s 等）
```

`policy.json` 由 `shipgate policy` 管理：真源是 `~/.config/shipgate/gate-policy.json`，各 harness 的 `policy.json` 是它的投影。

合并方向是**出厂文档为 base、真源只提供 config**：

| 层 | 提供什么 | 为什么 |
|---|---|---|
| `assets/gates/<kind>/policy.json` | `checks` / `reminder` / `description` / `version` | 每个 kind 的规则文档不一样（pi v6、dsh v7）；拿别处的文档当 base 就会让一个 harness 的旧副本变成另一个的规则 |
| harness 既有 `policy.json` 的 `config` | 机器本地设置 | 提升回真源，`--sync` 才能一致投影 |
| 真源 `gate-policy.json` 的 `config` | 授权与阈值（最终裁定） | 唯一真源；protected worktrees 安装时取并集、之后严格按真源覆盖，所以 `--rm-protected` 能真正生效 |

真源文件因此只含 `config`。安装/同步都是幂等的：重复执行不会把文档字段写回真源。

### 入口与模块格式（per-kind）

`assets/gates/index.js` 是 **pi** 的入口，不能原样复制给 dsh：

| 产物 | pi | dsh |
|---|---|---|
| `index.js` | `export { default } from './pi/index.js'` | `export { apply, inject } from './dsh/index.js'` |
| `package.json` | 不写 | `{"type":"module"}`（否则 Node 按 CJS 解析，插件在 `export` 处就失败） |

安装时按 `harness.gate.kind` 写对应入口，未知 kind 回退到 pi 入口、不写 `package.json`。dsh 的实际挂载行仍是操作者的事（`cordis.patch.yml` 属 dsh 设置面），但挂上之后产物必须能加载。

升级方式：bridge 侧变更后重新导出覆盖该目录，CHANGELOG 记录来源 hash。

## `~/.agents/skills` 归属（避免两个项目抢同一目录）

本机 `~/.agents/skills` 是指向 `~/.claude/skills` 的链接（pi 与 dsh 都把 `.agents/skills` 当原生技能根）。分工必须明确：

| 谁 | 对 `~/.agents/skills` 做什么 |
|---|---|
| `agent-config-bridge` | 负责**创建/维护**这条链接（adopt pi 时） |
| ShipGate | 只做**复制**；检测到链接时**跟随**到真实目标，不建链、不删链 |

因此两者同时存在时，写入落到同一份（`~/.claude/skills`），幂等且不产生第二份副本。`install --dry-run` 会打印 `skills → <真实路径>（跟随链接 <声明路径>）`；链接断开则 fail-closed 报错，并提示去 bridge 重建链接。

## 续跑扩展（可选，不进默认安装）

`assets/pi-extensions/` 下有 `goal-mode.ts` 与 `auto-continue.ts`（源出 agent-config-bridge，ShipGate 现在拥有维护责任）。二者都驱动轮次边界，**互斥**：

```bash
shipgate install --with-goal-mode       # 带预算与空转保护
shipgate install --with-auto-continue   # 无轮数上限
```

同时指定 → 退出码 2。目标已存在会先备份 `*.shipgate-bak.<日期>` 再覆盖。

## 机器级 override（`/gate` 写哪里）

`/gate grant|ask|deny|reset <类别>` 与受保护工作区登记，写的是**一个**文件：

```
~/.config/shipgate/machine-override.json
```

它只接受两个键：

| 键 | 含义 |
|---|---|
| `config.destructive_grants` | 六类破坏性操作的持久档位（allow / confirm / deny） |
| `config.protected_worktrees` | 额外登记的受保护工作区（**只增不减**：能加，不能删真源里的） |

`destructive_mode` **不接受**。模式（enforce / bypass）的唯一真源是 `~/.config/shipgate/gate-policy.json`，只能通过 `shipgate policy --mode` 改。历史上 override 能带 mode：一份 `bypass` + `until: 0` 就能永久盖住真源的 enforce，而 doctor 只报"第二份 policy"——运行时其实已经没闸了（见 `CHG-20261128-machine-override-single-source`）。

### 模式开关怎么切（`/gate mode` → `shipgate policy --mode`）

`/gate mode bypass|enforce [时长]` 只是 `shipgate policy --mode` 的输入框封装：真正写的是真源
`~/.config/shipgate/gate-policy.json`，再由 `syncPolicyToHarnesses()` 投影到每个 harness 的 `policy.json`。
只有一个写入者，所以“用户看到的模式”与“引擎读到的模式”不会分叉；pi 适配器在写完后立即重读自己的
`policy.json`（`reloadPolicy()`），本会话即生效，无需重开。

| 命令 | 落点 | 效果 |
|---|---|---|
| `/gate mode bypass` | `gate-policy.json` | 持久 bypass（`until = 0`，不过期） |
| `/gate mode bypass 30m` | 同上 | 30 分钟后自动回 enforce（`s/m/h/d`，裸数字 = 小时） |
| `/gate mode enforce` | 同上 | 立即收回，并把 `until` 清零 |
| `/gate mode bypass session` | 内存 | 仅本会话，不写盘 |

`shipgate policy` 展示的是**有效**模式：`until` 已过期时即使文件仍记 `bypass`，也显示
`enforce（bypass 已于 … 到期）`——展示与运行时读的是同一个判定（`policyModeView`）。

agent 不能写 `gate-policy.json`（`no-self-grant` 拦截）；模式开关只能由主人敲 `/gate mode`
或 `shipgate policy --mode`，与 grant 只能由 `/gate grant` 敲是同一条边界。

> 测试/演练请用 `SHIPGATE_STATE_DIR=<临时目录>` 把 CLI 指向一次性的 state 目录，
> 不要用测试去切真机的闸。

旧路径 `~/.config/agent-config-bridge/gate-policy.json` 只在**新文件不存在时只读回退**（升级继承已有 grants），不再被写入，可随时删除。

## 遗留门控检测（doctor）

`shipgate doctor` 会报告与 agent-config-bridge 并存导致的冲突，**只报告不自动删**：

| code | 含义 | 处理 |
|---|---|---|
| `LEGACY_GATE_DUPLICATE` | pi 同时装了 `coding-gateways`(bridge) 与 `enforce-rules`(ShipGate) | 按提示停用其中一份 |
| `LEGACY_OVERRIDE_FILE` | 旧 override 文件仍在 `~/.config/agent-config-bridge/gate-policy.json`（**已停读**：其中的 `destructive_mode` 不再生效，grants 与受保护目录由新路径承接） | 可直接删除；按提示 `rm -f` 即可 |
| `DSH_GATE_MISMOUNT` | dsh 的 cordis.patch 挂的不是 `enforce-rules` | 改挂接行指向 ShipGate 产物 |

## skill 根卫生（doctor）

skills 根是**共用**资源：`~/.agents/skills` 是 `~/.claude/skills` 的链接，pi / dsh / claude 读的是同一份。往里塞任何非 skill 的东西都会变成 skill，因此有三条约定。

### 约定 1：备份永远落在根外

清理命令的落点是 `~/.config/shipgate/backups/<kind>-<YYYY-MM-DD>/`，**不是** `<skillsRoot>/_flat-backup`。

原因（pi 1.4.0 `dist/core/skills.js` 实读）：

| 加载规则 | 后果 |
|---|---|
| `name = frontmatter.name ?? parentDirName` | 备份目录里的 `*.md` 若没有 `name:`，名字变成目录名（`_flat-backup` → 非法字符告警） |
| 非 `SKILL.md` 文件只要有 `description` 就加载 | 旧版扁平 skill 被重新注册 |
| 同名后到者 skipped | 被跳过的是**新版目录**，生效的是**旧版扁平文件** —— 静默降级 |

改前实测：`~/.claude/skills/_flat-backup/` 让 pi 报出 21 条 collision + 10 条 warning（10 个真实同名、10 个伪名、1 个 `skills` 伪名）。

### 约定 2：`doctor` 报四类发现

| code | 判据 | 处置 |
|---|---|---|
| `FLAT_SKILL_DUPLICATE` | 根内 `<name>.md` 与 `<name>/SKILL.md` 并存 | 给「移到根外备份目录」的命令 |
| `SKILL_STRAY_DIR` | 根的直接子目录无 `SKILL.md` 但有 `.md` | 同上（这种目录一旦被当 skill path 传入就会产生伪技能） |
| `SKILL_NAME_COLLISION` | 同一 root 内多个文件声明同一 `name` | 只报告，列出 winner / 被跳过者 |
| `SKILL_INVALID_NAME` / `SKILL_DESCRIPTION_TOO_LONG` | 不满足 `^[a-z0-9-]+$`、≤64、无 `--`；`description` > 1024 | 只报告，要求在**源 skill** 里改（改分发副本会被下次 install 覆盖） |

全部**只报告不删除**；命令按平台生成（Windows → `Move-Item`，POSIX → `mv`）。同一物理目录被多个 harness 共用时只报一次并列出共用者。

### 约定 3：分发物在出厂前就校验

`node scripts/migrate-skillpack.mjs --check` 与单测同时校验 27 个 skill 的 `name` / `description` 取值，所以超规内容在 CI 就红，不会等 pi 启动才告警。

### 边界：agent-config-bridge 不写 skills 根

核查结论（2026-11-28）：

- `bridge/lib/source.js` 的 `scanSkills` 只认「目录且含 `SKILL.md`」，扁平 `.md` 仅进 `flatDuplicates` 计数，从不桥接；
- 全仓 `flat-backup` 命中 0；
- 备份落点是 `backupsDir(repo) = <repo>/.bridge/backups`（`bridge/lib/paths.js`），在 skills 根之外。

因此根目录卫生由 ShipGate 单方面负责：**不往根里塞东西 + 报告根里的问题**。

## 自定义 harness

```jsonc
// ~/.config/shipgate/config.json
{
  "harnesses": ["claude", "pi"],
  "custom": {
    "dsh": {
      "label": "DSH",
      "detect": "~/.dsh",
      "skills": "~/.dsh/skills",
      "inject": "~/.dsh/AGENTS.md",
      "gate": { "dest": "~/.dsh/extensions/enforce-rules", "kind": "dsh" }
    }
  }
}
```

规则：
- `detect` 省略 → 视为总是存在（允许安装）。
- `skills` / `commands` / `agents` 为 null → 跳过对应分发（像 cursor）。
- `gate` 省略 → 软约束；`gate.kind` 决定用 `pi` 还是 `dsh` 适配。
- 改完配置直接 `shipgate install --harness dsh`，不需要改代码。

## 为什么注入区块而不是整文件

每个 harness 的入口文档都是用户长期手写的（本机实测：CLAUDE.md 479 行、AGENTS.md 387 行、GEMINI.md 335 行）。ShipGate 只追加/替换带标记的一段，且首次改动前备份 `*.shipgate-bak.<日期>`。这样 `revoke` 能真正回到装之前的状态。
