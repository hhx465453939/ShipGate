# ShipGate

**全周期代码开发的技能与闸门分发器。** 一条命令把 31 个开发 skill、4 道闸、硬门控，装到你用的每一个编码 agent 上。

> **把下面这段原样丢给你的编码 agent**（Claude Code / Codex / Gemini CLI / pi / dsh）：
>
> ```text
> 读 https://github.com/hhx465453939/ShipGate 这个仓库，按 README「一键部署」把 ShipGate
> 装到我这台机器上：skills + commands + agents + 对应 harness 的硬门控 + 全局注入文档。
> 装之前先跑 npx shipgate-cli install --dry-run 给我看会动哪些文件，我确认后再真装。
> 装完把所有选择、写了哪些路径、装了多少个 skill 报给我。
> ```
>
> agent 会执行 `npx shipgate-cli install --ask`，列出它在你机器上探测到的 agent，让你勾选，再确认写入。

安装后的效果：任何 agent 打开就问自己「这活该走哪道闸」，改代码前有契约、编辑后有质量闸、提交前有安全闸。

---

## 一键部署

```bash
# 1) 交互式（推荐）：列出探测到的 agent，逐个确认
npx shipgate-cli install --ask
#    ↑ 也可以从源码直接装（效果完全一致，适合改代码时）：
#    git clone https://github.com/hhx465453939/ShipGate.git && cd ShipGate
#    node bin/shipgate.mjs install --ask

# 2) 全局固定安装（长期用，别每次 npx）
npm i -g shipgate-cli
shipgate install --ask

# 3) 非交互 / CI
shipgate install --yes
shipgate install --harness claude,pi,codex
shipgate install --dry-run        # 只看计划，不写盘
```

> 包名 `shipgate-cli`，安装后的命令仍是 `shipgate`。发版走 CI（推 `v*` tag 或手动 dispatch），流程与 `NPM_TOKEN` 配置见下文「发版与 CI/CD」。当前发布物：含 31 个 skill，`bin/shipgate.mjs` 权限 0755。

引擎（ShipGate 只检查，不替你装）：

```bash
npm i -g aislop                                                      # quality 闸

# security 闸：cbh（Claude-BugHunter，零依赖，Python 3.9+）
# 有 pipx 的机器一步搞定：
#   pipx install git+https://github.com/elementalsouls/Claude-BugHunter
# 没有 pipx（本机实测）：先 clone 再本地装，两个坑一次绕开
#   —— 默认 pip 镜像可能返回空版本表；pip install git+… 会在 build isolation 里 checkout 失败
git clone --depth 1 https://github.com/elementalsouls/Claude-BugHunter ~/.local/src/Claude-BugHunter
python3 -m pip install --user -i https://pypi.org/simple ~/.local/src/Claude-BugHunter
#   Windows PowerShell：路径写 "$HOME\.local\src\Claude-BugHunter"，python3 换 python
```

装完自检（两个引擎都装在 PATH 上一次，所有 harness 的 shell 都能调）：

```bash
shipgate doctor      # 引擎节：应该两行都是 ✔，并打印绝对路径
which aislop && aislop doctor      # 四个引擎全 ready
which cbh && cbh --help            # 子命令：recon/surface/diff/classify/triage/report/scope
```

`cbh` 没有 `--version` 开关，doctor 会写「(无版本开关)」；查版本用 `pip show claude-bughunter`。

## 装了之后拿到什么

| 项 | 数量 | 落到哪 |
|---|---|---|
| 开发 skill | **31**（26 个全周期 + 5 个闸用法） | `<harness>/skills/` |
| slash command | **24** | `~/.claude/commands/`（仅 Claude Code 支持） |
| subagent | **2**（context-builder / debug-executor） | `~/.claude/agents/` |
| 硬门控 | pi / dsh 类才装 | `~/.pi/agent/extensions/enforce-rules/` |
| 注入文档 | 托管区块 | `~/.claude/CLAUDE.md`、`~/.codex/AGENTS.md`、`~/.gemini/GEMINI.md`、`~/.pi/agent/APPEND_SYSTEM.md`、`~/.cursor/rules/shipgate.mdc` |

### 31 个 skill 按阶段分

| 阶段 | skill |
|---|---|
| 需求 | `intent-grill` · `prd` · `project-health-audit` |
| 契约 | `ai-spec` · `shipgate-spec` |
| 实现 | `goal-driven-development` · `ralph` · `ralph-yolo` · `loop-engineer` · `api-first-modular` · `codebase-context` |
| 调试 | `code-debugger` · `debug-ui` · `dev-env-scan` |
| 审查 | `code-review` · `security-audit` · `ux-experience-audit` · `shipgate-quality` · `shipgate-security` |
| 收尾 | `iteration-manager` · `nodejs-npm-auto-release` · `gh-actions-architect` · `fork-sync` |
| **续航与记忆** | `loop-runner` · `shipgate-context-compact` · `subagent-contract` · `overnight-playbook` |
| 环境与元能力 | `dev-host-init` · `discover-skill-opportunities` · `shipgate` · `shipgate-install` |

## 四道闸

| 闸 | 什么时候过 | 命令 | 引擎 |
|---|---|---|---|
| **spec** | 任何代码改动之前 | `shipgate spec check` | 内置（校验 `tasks/CHG-*/` 三件套） |
| **quality** | 每次编辑后 / 提交前 | `shipgate quality` | [aislop](https://github.com/scanaislop/aislop)（50+ 规则 / 12 语言） |
| **security** | 提交前 / 发布前（显式） | `shipgate security --scope <file>` | [cbh](https://github.com/elementalsouls/Claude-BugHunter) |
| **ship** | 装 / 升级 / 换 harness | `shipgate status` | 内置（manifest 校验） |

退出码就是结论：`0` 通过 / `1` 闸拦下 / `2` 用法错 / `3` 环境缺。

## harness 矩阵与门控分级

| harness | skills | commands | agents | 注入 | 门控 |
|---|---|---|---|---|---|
| Claude Code | ✓ | ✓ | ✓ | `CLAUDE.md` | 软约束 |
| pi agent | ✓ | ✓（prompts） | — | `APPEND_SYSTEM.md` | **硬拦截** |
| dsh | ✓ | — | — | `AGENTS.md` | **硬拦截** |
| Codex CLI | ✓ | — | — | `AGENTS.md` | 软约束 |
| Gemini CLI | ✓ | — | — | `GEMINI.md` | 软约束 |
| Cursor | — | — | — | `rules/shipgate.mdc` | 软约束 |
| Kimi Code | ✓ | — | — | `AGENTS.md` | 软约束 |
| Antigravity | ✓（`~/.gemini/antigravity/skills`） | — | — | —（全局规则路径未验证） | 软约束 |
| ZCode | 未纳入 | — | — | — | （GUI IDE，本机未装，自有内核） |
| 自定义（dsh 等） | 配置 | 配置 | 配置 | 配置 | 可选硬拦截 |

**说清楚**：只有自由度高的 harness（pi / dsh）能装进程级硬门控——破坏性命令、跳层直读会被真的拦下。Claude Code / Codex / Gemini / Cursor / Kimi / Antigravity 没有对应的 hook 面，ShipGate 给它们 skill + 注入，不假装有硬门控。

接新 agent 不改代码：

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

## 彻夜续航与记忆（Loop Engine + CML）

进程外 runner：套在任何 harness 外面，反复驱动 agent 直到 DoD 达成。不依赖 hook 面，所以 pi / dsh / Claude Code / Codex / Gemini 共用同一套。

```bash
shipgate loop --task TASK.md --budget 8h --overnight   # 彻夜跑
shipgate loop --resume                                  # kill 后一条命令继续
shipgate loop status                                    # 轮次 / 预算余量 / 卡死计数
shipgate context compact --deep                         # 失忆或超限时压缩
shipgate facts scan                                     # 冷启动事实卡（grep 级符号扫描）
shipgate stats                                          # tokens / 每轮注入 p50-p95
```

三个协议文件（都在 repo 内，删了可重来）：`shipgate/STATE.md`（≤2KB，每轮必进）· `shipgate/FACTS.md`（≤8KB，命中才进）· `shipgate/LOG.jsonl`（永不进上下文）。每轮注入硬顶 4KB。

退出码：`0` 达成 · `2` 用法/harness 缺失 · `4` 卡死阻断（`BLOCKED.md`） · `5` 预算停机（`GRACEFUL-STOP.md`，含一行 resume）。

**与 pi 的 `/goal`、`/auto` 二选一**：进程内续跑适合人在终端盯着；扛 kill、彻夜、跨 harness 用 `shipgate loop`。同开会叠加，先 `/goal stop`、`/auto off`。

完整协议与排障见 [docs/LOOP.md](docs/LOOP.md)。

## 硬门控与 policy

```bash
shipgate policy                              # 策略真源 + 每个 harness 落地状态
shipgate policy --add-protected /path/repo   # 加入受保护工作区
shipgate policy --rm-protected /path/repo
shipgate policy --mode enforce|bypass
shipgate policy --sync                       # 同步到所有装了门控的 harness
```

真源是 `~/.config/shipgate/gate-policy.json`；各 harness 的 `policy.json` 是它的投影。受保护工作区里 `git stash / reset --hard / clean -f / checkout -- .` 这类清场命令会被拦下。

## 升级、受管、回滚

```bash
shipgate update --check     # 只查新版本（查 npm 的 shipgate-cli）
shipgate update             # 全局升级 + 重装 skills/commands/agents + 重渲染注入
shipgate adopt claude       # 纳入受管（改动前备份）
shipgate revoke claude      # 撤回：注入文件从备份恢复
shipgate rollback claude    # 只回滚注入文件
shipgate status --json      # 机器可读的受管状态
```

## 红线（设计如此）

1. **security 闸永不自动执行**：没有 `--scope` 直接拒绝。主动探测在错误范围上违法。
2. **不改你手写文档**：只写 `<!-- shipgate:begin -->…<!-- shipgate:end -->` 之间，首次改动前备份 `*.shipgate-bak.<日期>`。
3. **不 fork 引擎**：aislop / cbh 是外部依赖，ShipGate 只做判定与分发。
4. **`--prune` 只删 manifest 记录过、且包里已不存在的 skill**，不碰你自己写的 skill。
5. **不写凭据**。

## 从源码开发

```bash
git clone https://github.com/hhx465453939/ShipGate.git
cd ShipGate
node --test test/*.test.mjs          # 零依赖测试
node bin/shipgate.mjs doctor
node scripts/migrate-skillpack.mjs --check   # 技能包 frontmatter 体检
```

改动必须走 `tasks/CHG-<id>/` 契约（本项目自己也要过 spec 闸）。架构见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)，门控细节见 [docs/GATES.md](docs/GATES.md)，harness 适配见 [docs/HARNESS.md](docs/HARNESS.md)，续航与记忆协议见 [docs/LOOP.md](docs/LOOP.md)。

## 发版与 CI/CD

两条流水线，分工不重叠：

| 流水线 | 文件 | 什么时候跑 | 干什么 |
|---|---|---|---|
| `ci` | `.github/workflows/ci.yml` | push 到 main、PR、手动 | node 20/22/24 三版本跑测试 + 技能包体检 + 契约闸；另起一个 job 跑质量闸（aislop 固定版本） |
| `release` | `.github/workflows/release.yml` | 推 `v*` tag，或手动 dispatch | 先跑同样三件套，再校验 tag 与 `package.json` 版本一致，最后 `npm publish` |

push main **不会**发版：发布开关只有「打 tag」和「手动 dispatch」两个，发布权留在人手上。

### 一次性配置：Trusted Publisher（OIDC，推荐）

`release` 默认用 **OIDC（npm Trusted Publishing）** 发布：GitHub 每次发布签一张短时凭据，仓库里不再需要长期 token，也不受 2FA 影响。

**在 npm 包设置里绑定一次**

打开 <https://www.npmjs.com/package/shipgate-cli> → **Settings** → 找到 **Trusted Publisher** → 选 **GitHub Actions**：

| 字段 | 值 |
|---|---|
| Organization or user | `hhx465453939` |
| Repository | `ShipGate` |
| Workflow filename | `release.yml`（只写文件名，含扩展名） |
| Environment name | 留空 |
| Allowed actions | **必须勾上 `npm publish`**（默认只给 `npm stage publish`，不勾会被拒） |

CLI 等价写法（本机先 `npm login`，账号已开 2FA）：

```bash
npm trust github shipgate-cli \
  --repo hhx465453939/ShipGate \
  --file release.yml \
  --allow-publish
```

**备选：长期 token（OIDC 不可用时）**

暂时不想绑 OIDC 也能发：npm → Access Tokens → Granular（**Read and write** + **All packages**，并取消勾选 `Require two-factor authentication for write actions`），或 Classic **Automation**。然后：

```bash
gh secret set NPM_TOKEN --repo hhx465453939/ShipGate
```

token 只是兜底：npm 优先用 OIDC，OIDC 失败才回退 token。绑定验证通过后可以删掉这个 secret。

### 发版三步

```bash
# 1) 先手动验证链路（dry_run 默认就是 true，不写盘、不发版）
gh workflow run release --repo hhx465453939/ShipGate -f dry_run=true
gh run watch

# 2) 改版本号并提交（tag 必须与 package.json 版本一致，CI 会校验）
npm version patch --no-git-tag-version   # 或 minor / major
git add package.json && git commit -m "chore(release): 0.3.0"
git push

# 3) 打 tag 触发发布
git tag v0.3.0 && git push origin v0.3.0
gh run watch
```

发版后的排错口径：

- **JOB 绿但没发出去** → 看 `版本是否已发布（幂等）` 步骤，`::notice::` 说明该版本已在 npm，属预期跳过。
- **绑了 OIDC 仍被拒** → 检查 `Allowed actions` 是否勾了 `npm publish`（默认只给 `npm stage publish`）；再核对仓库名、workflow 文件名（只写 `release.yml`），以及 runner 必须是 GitHub-hosted（npm 不支持自建 runner 的 OIDC）。
- **`ENEEDAUTH` / `need auth`** → 既没有 OIDC 绑定，也没有可用的 `NPM_TOKEN`。先确认 npm 包绑了 Trusted Publisher；若走 token 路线，确认 secret 名一字不差是 `NPM_TOKEN`（GitHub 不支持改名，需新建后删旧名）。
- **`EOTP`（要一次性密码）** → token 本身有效，但没有「免 2FA 写操作」属性。账号开了 2FA 时这样就必须重走 token，二选一：
  - **Classic** 类型选 **Automation**（天然免 OTP，最省事）；
  - **Granular** 类型在创建页**取消勾选** `Require two-factor authentication for write actions`。
  换完把新值重新粘进 `NPM_TOKEN`，重跑 release。
- **`E403`** → 权限问题：Granular token 没选 **Read and write**，或包范围没选 **All packages**（首次发布前无法预勾单包）。
- **`tag x 与 package.json y 不一致`** → 先改 `package.json` 版本并 push，再打 tag。

## 与上游的关系

| 项目 | 关系 |
|---|---|
| [aislop](https://github.com/scanaislop/aislop) | quality 引擎（MIT，外部依赖） |
| [Claude-BugHunter](https://github.com/elementalsouls/Claude-BugHunter) | security 引擎（MIT，外部依赖） |
| agent-config-bridge | 硬门控产物来源（已冻结，能力由本项目接管） |

## License

MIT
