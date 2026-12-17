# M9 验证证据 — 本机部署 `shipgate-cli@0.6.0` 正式版 + Midscene 框架内端到端实测验收

- 日期：2026-12-17
- 机器环境（脱敏）：Windows，Node v24.22.1，npm 11.18.0；无本地代理环境变量；Chrome 位于系统标准路径；`~` 代表用户主目录
- 交付包：`shipgate-cli@0.6.0`（npm 正式包，shasum 见 `evidence/M8-verification.md`）

## 1. 全局安装与版本

- `npm i -g shipgate-cli@0.6.0 --registry https://registry.npmjs.org` → `EXIT=0`（changed 1 package）
- `shipgate -v` → 输出 `0.6.0`，`EXIT=0`
- `shipgate --version` → `EXIT=0`，输出帮助头部 `shipgate 0.6.0 — 全周期代码开发的技能与闸门分发器`（`parseArgs` 将 `--version` 视为 flag 的既有行为，非本次 0.6.0 引入；精确版本号请用 `shipgate -v`，是否在 0.6.1 修复待主人决定）

## 2. 本地网络探测（`shipgate engines probe`）

- `shipgate engines probe` → `EXIT=0`；`shipgate engines probe --json` → `EXIT=0`
- 实测结论（文本模式）：
  - 模式：`auto`，未检测到代理
  - `github`：`direct`（直连 560ms；最快镜像 `https://gh-proxy.com/` 524ms）
  - `npm`：`direct`（直连 496ms；最快镜像 `https://registry.npmmirror.com/-/ping` 157ms）
  - `pypi`：`direct`（直连 930ms；最快镜像 `https://mirrors.aliyun.com/pypi/simple` 225ms）
  - 择优规则按 `DIRECT_FAST_MS=1500` 与 `direct <= bestMirror * 1.5` 判定，三组均选直连并保留全量镜像兜底。

## 3. 一键部署（`shipgate install`）

- `shipgate install --dry-run` → `EXIT=0`：列出全部已探测 harness，并输出 Midscene 必选引擎部署计划与 `shipgate engines probe` 提示。
- `shipgate install --yes` → `EXIT=0`：
  - 15 个已探测受管 harness 全部刷新：注入区块 `v5`、33/33 skills（qwen 仅注入区块，workbuddy 仅 skills）、commands/agents 同步；`policy` 同步到 pi / dsh（`bypass`，0 条受保护）。
  - 引擎节：`aislop 0.23.0`、`cbh` 已就绪、`midscene [必选]` 自动部署进行。
  - Midscene 部署结果：`midscene-skills` 托管克隆成功（`https://github.com/web-infra-dev/midscene-skills.git`）；`@midscene/web` 与 `@midscene/cli` 经 `registry.npmjs.org` 安装成功。

### 3.1 环境修复记录（脱敏）

- 初次执行 `midscene --version` / `midscene --help` 时 `EXIT=1`，报 `Cannot find module 'puppeteer'`：本机全局 npm 已存在 `@modelcontextprotocol/server-puppeteer`（依赖 puppeteer 23.11.1），npm 将 `@midscene/cli@1.20.1` 的 `puppeteer@24.43.1` 嵌套在 `@midscene/cli/node_modules` 下，`@midscene/web` 运行时无法从全局根解析到它。
- 处置：`PUPPETEER_SKIP_DOWNLOAD=true npm i -g puppeteer@24.43.1 --registry https://registry.npmjs.org` → `EXIT=0`（全局根出现 `puppeteer@24.43.1`，未下载 Chromium）。
- 修复后复测全部通过（见 §5）。此为本机既有全局依赖布局冲突的环境处置；是否让 ShipGate 未来版本自动探测/自愈该场景，留待后续版本决定。

## 4. 体检、门禁与策略

| 命令 | 退出码 | 关键结果（脱敏） |
|---|---|---|
| `shipgate doctor` | `0` | ShipGate 0.6.0 · Node v24.22.1 · 33 个可分发 skill；15 个受管 harness 产物与 manifest 一致（v5 注入区块，skills 33/33）；`aislop 0.23.0`、`midscene 1.20.1`、`cbh`（无版本开关）；`midscene-skills` 6 个技能；Node 兼容 `^20.19.0 \|\| ^22.12.0 \|\| >=24.0.0`；本机 Chrome 已探测；模型环境变量 4 项缺失（不打印值，待配置）；Midscene 技能库上游已是最新；Claude-BugHunter 源码 85 个 skill（复用 `~/.local/src/Claude-BugHunter`），上游有更新提示（非阻断） |
| `shipgate status --strict` | `0` | 15 个 harness 的产物与 manifest 一致 |
| `shipgate engines status --strict` | `0` | `aislop [必选] 0.23.0`、`midscene [必选] 1.20.1`（`midscene-web` 与 `midscene` CLI 均在 PATH）、本地技能库 6 个技能；`必选引擎严格门禁通过` |
| `shipgate gates` | `0` | `aislop ok   midscene ok   cbh ok` |
| `shipgate policy` | `0` | 策略真源 `bypass`（不过期）· 受保护工作区 0 条；`pi` 与 `dsh` 的 `enforce-rules` 均 `installed / bypass / 0`（既有策略未受破坏） |

## 5. Midscene 端到端冒烟与落盘核验

| 检查 | 结果 |
|---|---|
| `midscene-web --help` | `EXIT=0`（输出 `midscene-web v1.20.1` 与命令列表） |
| `midscene --version` | `EXIT=0`，输出 `1.20.1` |
| `midscene --help` | `EXIT=0`（输出 Usage 与命令列表） |
| `~/.config/shipgate/engines/midscene-skills/skills/browser/SKILL.md` | 存在 |
| `midscene-skills/skills/` 技能目录（6 个） | `android-automation`、`browser`、`computer-automation`、`harmony-automation`、`ios-automation`、`vitest-midscene-e2e` |
| 受管 harness 技能根落盘 `shipgate-midscene/SKILL.md` | `~/.claude/skills/`、`~/.gemini/config/skills/`、`~/.zcode/skills/`、`~/.agents/skills/` 均存在 |
| Antigravity `~/.gemini/GEMINI.md` | 22,936 字节（< 24,000），包含 `<!-- shipgate:begin v5 -->` 托管区块，无 `RULE_BLOCK_TRUNCATED` |

## 6. 后续事项

- 配置 `MIDSCENE_MODEL_API_KEY`、`MIDSCENE_MODEL_NAME`、`MIDSCENE_MODEL_BASE_URL`、`MIDSCENE_MODEL_FAMILY` 后才能执行真实的 AI 视觉断言；本机当前 4 项均未配置（部署与 CLI 冒烟不受影响）。
- `shipgate --version` 仅打印帮助头部（内含 0.6.0）；精确版本建议用 `shipgate -v`。是否在 0.6.1 修复待定。
- 全局 npm 存在 puppeteer 版本冲突历史；未来若升级/重置全局 npm 包，可能需要重新确认 `puppeteer` 在全局根可解析（或由 ShipGate 后续版本自愈）。
- Claude-BugHunter 上游有新提交（`de18e364 → 8107feba`），非本 CHG 范围；需要时运行 `shipgate engines update cbh`。
