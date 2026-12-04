---
change_id: CHG-20261204-antigravity-config-paths
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
extends: CHG-20261204-engine-harness-security-overhaul
approved_by: maintainer
approved_at: 2026-12-04
---

# PRD — Antigravity 的全局 skills / workflows 落点配错（装了等于没装）

## 1. 背景（有据可查）

`CHG-20261204-engine-harness-security-overhaul` 把 `antigravity` 纳入内置软约束 harness：skills 写到 `~/.gemini/antigravity/global_skills`，commands 写到 `~/.gemini/antigravity/global_workflows`。这两条路径是按旧版资料写的，没有对照 Antigravity 程序本身核实。

| 事实 | 证据 |
|---|---|
| Antigravity 实际读哪里 | Antigravity 44.9.1 的语言服务器内嵌一份「migrate-workflows」说明：全局技能的落点写的是 `~/.gemini/config/skills/<name>/SKILL.md`，全局工作流扫描的是 `~/.gemini/config/global_workflows/*.md` 与 `~/.gemini/config/workflows/*.md`。同一份程序里的配置说明把全局配置根定为 `~/.gemini/config/`（`mcp_config.json`、`hooks.json`、`sidecars/` 都在这下面） |
| 旧路径不被读取 | 对 `Antigravity.exe`、`resources/app.asar`、`resources/bin/language_server.exe` 三个程序文件做字符串扫描：`global_skills` 命中 0 次，`antigravity/global` 命中 0 次 |
| 实机目录吻合 | 装了 Antigravity 的机器上 `~/.gemini/config/skills/` 已存在并放着用户自己的 skill；`~/.gemini/antigravity/` 下既没有 `global_skills/` 也没有 `global_workflows/` |
| ShipGate 仍写旧路径 | 0.4.1 上 `node bin/shipgate.mjs install --dry-run --harness antigravity` 输出 `skills → <home>/.gemini/antigravity/global_skills`、`commands → <home>/.gemini/antigravity/global_workflows` |
| 测试锁的是错路径 | `test/topology.test.mjs` 的 antigravity 用例断言 `skillsPath` 以 `.gemini/antigravity/global_skills` 结尾，在 0.4.1 上通过 |
| 文档跟着错 | `docs/HARNESS.md`、`docs/ARCHITECTURE.md`、`README.md`、`README.zh-CN.md`、`skills/shipgate-install/SKILL.md` 的 harness 矩阵都是 `antigravity/global_skills` 与 `antigravity/global_workflows`（`ARCHITECTURE.md` 甚至是更早的 `antigravity/skills`） |
| 缺陷从哪来 | 0.4.0 的 PRD 写「Antigravity 路径已统一在 `~/.gemini/antigravity/`（`global_skills/`、`global_workflows/`）」，未对照程序实测 |

### 1.1 危害

1. **静默失效**：31 个 skill + 24 个 command 共 55 个文件写进 Antigravity 不读的目录，用户在 Antigravity 里一个也用不上。
2. **造假绿**：`status`、`doctor`、ship 闸都过——它们核对的是「manifest 记录的 hash 与落点内容一致」，不核对「落点是否被 harness 读取」。
3. **误导排查**：照着 README 或 HARNESS.md 手工核对的人，会去 `~/.gemini/antigravity/` 下找文件，找到的是一份永远不生效的副本。

## 2. 目标与非目标

### 目标

- **G1** `antigravity` 的 skills 落点改为 `~/.gemini/config/skills`，commands 落点改为 `~/.gemini/config/global_workflows`；探测根 `~/.gemini/antigravity` 与注入文件 `~/.gemini/GEMINI.md` 不变。
- **G2** 回归测试锁住这两条声明路径（精确字符串），并禁止任何内置 harness 再把分发物写进 `~/.gemini/antigravity/global_*`。
- **G3** 文档同步：`docs/HARNESS.md`（矩阵 + 落点说明，含依据）、`docs/ARCHITECTURE.md`、`README.md`、`README.zh-CN.md`、`skills/shipgate-install/SKILL.md`、`templates/agents-snippet.md`。
- **G4** 以补丁版本 0.4.2 标记这次修复（只改落点与文档，没有新功能）。

### 非目标

- 不改探测根。`~/.gemini/antigravity` 是 Antigravity 的数据目录，在 44.9.1 上仍然存在，适合继续做探测信号；`gemini` 的「纯 Antigravity 机器不误判」逻辑依赖它。
- 不改 `gemini` harness 的路径与探测逻辑。
- 不把 commands 改写成 skills。Antigravity 已把 workflows 标为过时（内置迁移技能会建议迁成 skills），但 44.9.1 仍读取 `global_workflows/`；改成分发形态是另一个 CHG。
- 不处理用户自建的「Claude → Antigravity 同步桥」与本分发之间的 skill 重复，那是机器本地配置。
- 不修 `docs/` 里与本缺陷无关的既有数字漂移（「27 个 skill / 22 个 command」）。

## 3. 用户故事

1. 作为 Antigravity 用户，我装完 ShipGate 后希望在 Antigravity 里真能用上 `ai-spec`、`/code-review`，而不是只看到安装日志里的「skills 31 个」。
2. 作为维护者，我希望以后再有人按旧资料改回 `antigravity/global_*` 时，单测在 CI 就拦住。
3. 作为维护者，我希望文档里的落点有可复核的依据，而不是又一次凭印象写路径。

## 4. 依赖与风险

| 项 | 说明 |
|---|---|
| 依赖 | `src/harness/index.mjs` 的 harness 表是唯一真源；文档矩阵与 `shipgate-install` skill 是它的投影 |
| 风险 1 | 已经用 0.4.0 / 0.4.1 装过 antigravity 的机器：旧落点下的 55 个文件不会被自动清掉。manifest 只记 hash，不记「上一版的落点」；`shipgate install` 会在新落点重装，旧目录留着无害，需要时手工删除 |
| 风险 2 | `~/.gemini/config/skills/` 是用户已有的目录（可能放着自己的 skill）。安装只写 ShipGate 自己的 31 个 `<name>/` 目录，不触碰其余内容；只有 `--prune` 会删，且只删 manifest 记过且 hash 匹配的路径 |
| 风险 3 | 上游若在某版停止读取 `global_workflows/`，commands 会重演今天的静默失效。缓解：HARNESS.md 写明依据与版本，TRACEABILITY 记录核对方法 |
| 回滚 | `git revert` 本次提交；已装 0.4.2 的机器回到 0.4.1 后重跑 `install`（hash 不变，skills 不重拷） |

## 5. 成功指标

- 新增 / 改写的 antigravity 路径用例：基线树上是红的，修复后是绿的；全量单测 0 失败。
- 隔离复现：同一套「假主目录 + 一次性 state 目录」演练，修复前分发物落在 `.gemini/antigravity/global_*`，修复后落在 `.gemini/config/skills` 与 `.gemini/config/global_workflows`。
- 本机部署后，`~/.gemini/config/skills/` 下有 31 个 ShipGate skill、`~/.gemini/config/global_workflows/` 下有 24 个 command，旧落点没有被创建；`shipgate doctor` 与 `shipgate status --strict` 均退出码 0。
- 四条仓库检查（单测 / 技能包体检 / 敏感扫描 / 契约闸）+ `quality` + `security` 全部退出码 0。

## 6. Definition of Ready / Done

**DoR**：根因用程序内嵌文档 + 字符串扫描 + 实机目录三方面实证（§1）；改动文件范围锁定（见 SPEC §3）；运行时零新依赖。

**DoD**：三件套成立（`spec check` 过并含本 CHG）；文件改完；四条检查 + quality + security 全绿；本机部署后验收通过；TRACEABILITY 每条 AC 填实测输出，不许预先勾选。发布（打 `v0.4.2` 标签触发 release）不在本 CHG 的授权范围内，由维护者另行决定。
