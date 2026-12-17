# 架构

三层，职责不许越界：

```
bin/shipgate.mjs ─► src/cli.mjs（解析 argv、加载配置、分发）
                        │
        ┌───────────────┼────────────────┬──────────────────┐
        ▼               ▼                ▼                  ▼
   src/gates/*     src/harness/*    src/inject/*       src/lib/*
   判断过不过       知道装到哪        幂等写注入          fsx/exec/cfg/state/skills/update/network/midscene/bridge
```

## 1. 闸层（`src/gates/`）

每个闸输出统一的 `Verdict`：

```js
{ gate, ok, code, summary, findings[], evidence }
```

- `code` 就是路由结论：`0` 通过 / `1` 拦下 / `2` 用法错 / `3` 环境缺。
- 闸不写文件、不装东西。`quality` / `security` 只做**委派**（调 aislop / 检查 cbh），不重写引擎逻辑。
- `spec` 与 `ship` 是内置判据（契约完整性、manifest 一致性）。`ship` 只有 error 级 finding 才拦：托管区块落在 agent 的规则文件读取上限之外（装了但 agent 读不到）算 error；文件超限而区块完好只是 warn，附上拆分命令，不改退出码。

## 2. 适配层（`src/harness/`）

一份 `harness profile`：

```js
{ id, label, detect, skills, commands, agents, inject, ruleLimitBytes, legacy, gate }
```

`gate` 只有自由度高的 harness 才需要（pi / dsh），指向 `assets/gates/` 里那份 vendored 硬门控产物（classifier / policy 引擎 / pi 与 dsh 两套适配 / profiles）。其余 14 个（Claude Code / Codex / Gemini / Cursor / Kimi / Antigravity / ZCode / Kiro / Trae / Qoder / Cline / CodeBuddy / Qwen / WorkBuddy）不带 `gate`，靠 skill 与注入区块约束（Qwen 只有区块、WorkBuddy 只有 skill）——文档里明确写"软约束"，不假装有硬门控。

`ruleLimitBytes` 是该 agent 读单个规则文件的字节上限（只有查到程序级证据的才写）；`legacy` 是旧版本写过、agent 现在不读的落点，只有带 `--prune` 的 install 会逐条停用它，且只停用 manifest 记过、哈希一致的条目。

技能落点：pi、dsh、qoder、cline 共用 `~/.agents/skills`（dsh 的原生用户技能根；`~/.dsh/skills` 不是，写那里会变成 dsh 读不到的死代码），Antigravity 用 `~/.gemini/config/skills`，其余见 `docs/HARNESS.md` 的矩阵。

## 3.5 技能包

`skills/` 是随包分发的 35 个开发 skill（28 个全周期与运维 + 7 个闸用法、Midscene 与前端参考库路由；含 GitHub 组织安全治理技能 `github-org-security-ops`），`commands/` 24 个 slash command，`agents/` 2 个 subagent。安装时按 harness 能力落到对应目录（见 `docs/HARNESS.md`），清单从磁盘扫描而来，新增 skill 不需要改代码。

自定义 harness 从 `~/.config/shipgate/config.json` 的 `custom` 读取，不改代码就能接新 agent。

## 3.6 引擎与网络探测（`src/lib/network.mjs` / `src/lib/midscene.mjs`）

- `network.mjs`：本地网络前置探测。并发探测 GitHub / npm / PyPI 的直连与国内镜像，按实测延迟给出 `direct` / `mirror` / `offline` 策略与主源，同时保留全量 fallback 候选链；只感知代理环境变量名，绝不回显含凭据的 URL。`cbh`、`midscene`、`aislop` 的安装/更新与 `shipgate engines probe` 共用同一套探测与排序结果。
- `midscene.mjs`：Midscene 必选引擎管理。托管浅克隆官方轻量技能库 `web-infra-dev/midscene-skills` 到 `~/.config/shipgate/engines/midscene-skills`（临时目录原子切换，脏目录拒绝覆盖），通过 npm 全局安装 `@midscene/web` 与 `@midscene/cli`，并做 Node 版本兼容、本机浏览器探测、模型环境变量存在性检查（不回显值）与日级上游更新提醒。ShipGate 仓库不搬运 Midscene / midscene-skills 源码。
- `midscene-bridge.mjs`：本地智能体模型网关自动桥接。按「显式 `MIDSCENE_MODEL_*` → `shipgate` 配置 `engines.midsceneModel` → `OPENAI_*` / `DEEPSEEK_*` → 活跃智能体优先的 `pi` / `dsh` / `opencode` / `codex` / `kimi` / `claude` 本地配置」解析网关；自动推导 `MIDSCENE_MODEL_FAMILY`（未命中已知家族则省略）、保护 `openai-responses` 仅用于 GPT-5/6，密钥只留在内存中注入子进程 `env`，所有诊断/JSON 输出经 `sanitizeBridgeResult` 剥离密钥。
- `src/commands/midscene.mjs`：`shipgate midscene bridge|verify|web|cli|<subcmd>` 零配置直调；子命令后参数原样透传到 `midscene-web` / `midscene`（`runInherited` 兼容 Windows `.cmd` 垫片与交互式输出）。
- `frontend-kit.mjs`（可选前端参考库）与 `src/commands/kits.mjs`：`shipgate kits status|install|update` 与 `shipgate install --with-frontend-kit`。部署时按 MIT 白名单浅克隆（大 monorepo 用 sparse checkout，镜像 fallback、临时目录原子切换、脏目录拒绝覆盖）`shadcn-ui`、`magicui`、`motion`、`lenis`、`animejs`、`antv-infographic`、`inspira-ui` 到 `~/.config/shipgate/kits/frontend/` 并生成 `INDEX.md`；GSAP、Aceternity UI、three.js、Semi Design、灵感与素材站只登记为开发链接（不克隆）。未进入 `install --yes` 默认路径，也不参与 `engines status --strict` 必选门禁。路由 skill 为 `shipgate-frontend-kit`。

## 3. 渲染层（`src/inject/`）

注入 = 托管区块，幂等是硬要求：

- 区块内不含时间戳 → 同样输入必出同样字节。
- 区块外内容永不改写；没有区块时只**追加**。
- 每次改写前留 `*.shipgate-bak.<YYYYMMDD>`（每天一份，避免刷屏）。

## 数据落点

| 文件 | 作用 |
|---|---|
| `~/.config/shipgate/config.json` | 全局配置（harness 列表、阈值、自动更新） |
| `~/.config/shipgate/manifest.json` | 受管状态（每 harness 的 skills hash、注入版本、安装时间） |
| `~/.cache/shipgate/last-update-check` | 每日一次更新检查的日期戳 |
| `~/.cache/shipgate/last-midscene-update-check.json` | Midscene 技能库上游更新检查缓存 |
| `~/.config/shipgate/engines/midscene-skills` | 托管的官方 Midscene Agent Skills（`web-infra-dev/midscene-skills` 浅克隆） |
| `~/.config/shipgate/kits/frontend` | 可选前端参考库：MIT 白名单源码浅克隆 + `INDEX.md` 开发链接索引（不随 ShipGate 仓库分发） |
| `<repo>/.shipgate/config.json` | 项目级覆盖（阈值、spec 目录、scope） |

## 零依赖

运行时只用 Node 内置模块（`fs` / `path` / `child_process` / `crypto` / `fetch`）。理由：这台机器只有 8 GiB 内存且常年吃紧，任何依赖都会让 `install` 变成不确定事件。

## 测试

- 单测 `node --test test/*.test.mjs`，每个文件在独立子进程里跑。
- 临时目录只经 `test/tmpdir.mjs` 的 `scratch(prefix)` 创建：每个测试进程一个根目录，进程退出时自动删除。直接在系统临时目录里建目录没人清理——每跑一次全量测试会留下 64 个，新旧残留混在一起。`test/tmpdir.test.mjs` 会拦住绕过助手的写法。
- 清理失败会让这次运行以非 0 退出并写明原因；删除不跟随目录链接（Windows 的 junction、POSIX 的 symlink）。进程被强杀时根目录会留下，是一个 `sg-test-*` 目录而不是几十个。
