# 独立深度探查与纠偏报告 — Midscene 必选引擎接入与本地网络探测

- **对应变更**：`CHG-20261216-midscene-engine-network-probe`
- **基线提交**：`e52026d`（`shipgate-cli@0.5.2`）
- **探查方式**：`codebase-memory-mcp` 全仓图谱 + 一手源码核查 + `Midscene` 上游仓库（`v1.20.1`）与 `web-infra-dev/midscene-skills` 一手查证 + 本机运行态实测

---

## 一、独立核查纠偏表（防下层执行器按过时前提白干）

| 类别 | 发现项 | 实测真相（一手证据） | 对本 CHG 的工程约束 |
|---|---|---|---|
| **已过时/误报** | Midscene 通过 MCP Server 接入编码智能体 | `Midscene` 官方文档 `apps/site/docs/zh/mcp.mdx` 明确宣告：**MCP 集成已下线**（最后一个支持 MCP 的版本为 `1.9.8`，现已到 `1.20.1`），官方要求改用 **Agent Skills + 各平台 CLI**（`@midscene/web` / `@midscene/cli`）驱动 | **严禁**再写或安装 `@midscene/mcp` / `@midscene/web-bridge-mcp`；必须走官方 **Skills (`web-infra-dev/midscene-skills`) + CLI (`@midscene/web`、`@midscene/cli`)** 路线 |
| **隐藏更深根因 #1** | Windows 上调用 `run('npm', ...)` 静默失败 | `src/lib/exec.mjs` 仅在 `cmd` 以 `.cmd`/`.bat` 结尾时走 `cmd.exe` 垫片；实测本机 Node 24 下 `spawnSync('npm', ['--version'])` 直接报 `ENOENT`（`npm` 实际为 `npm.CMD`）。既有 `installOrUpdateAislop` 与 `selfUpdate` 直接传 `'npm'` 在 Windows 会炸 | 必须在 `src/lib/exec.mjs` 对 Windows 无扩展名命令解析 `.cmd`/`.bat`，且在 `installMidsceneCli` / `installOrUpdateAislop` 中显式通过 `whichFn('npm')` 获取可执行路径 |
| **隐藏更深根因 #2** | 中国大陆网络下 `npm i -g @midscene/cli` 卡死 | `@midscene/web` 依赖 `puppeteer-core`（不下载 Chromium），而 `@midscene/cli` 依赖完整 `puppeteer`（postinstall 默认从 `storage.googleapis.com` 拉取 ~200MB Chromium，在受限网络会挂起超时） | 安装 `@midscene/cli` 前必须探测本机 Chrome/Chromium/Edge：若本机已有浏览器默认注入 `PUPPETEER_SKIP_DOWNLOAD=true`（除非用户显式设 `false`）；若本机无浏览器且命中镜像模式，注入 `PUPPETEER_DOWNLOAD_BASE_URL=https://npmmirror.com/mirrors/chrome-for-testing` |
| **隐藏更深根因 #3** | `templates/agents-snippet.md` 字节余量仅剩 **34 字节** | `DEFAULT_BLOCK_ROOM = 7300`（`fit-rule-file.mjs`），`test/harness-coverage.test.mjs` 硬断言 `Buffer.byteLength(renderBlock({ version: '0.0.0', min: 80 })) + 256 <= 7300`（上限 `7044` 字节），当前模板已占 `7010` 字节；同时本机 Antigravity 规则文件已占 `23,024 / 24,000` 字节（仅剩 `976` 字节） | 升级托管区块 `v4` → `v5` 新增 Midscene 路由时，**必须同步压缩冗余解释文字**，确保渲染后字节数 **≤ 7,044 字节**，既不触红 `harness-coverage.test.mjs`，也不触发 Antigravity `RULE_BLOCK_TRUNCATED` |
| **隐藏更深根因 #4** | `ci.yml` 与 `release.yml` 校验链路不一致 | `ci.yml` 跑了 `sensitive:check` 和 `quality .`，但漏了 `security .` 和 `npm pack --dry-run`；`release.yml` 漏了 `sensitive:check`、`quality .`、`security .`——直接打 tag 可绕过敏感扫描与质量闸 | 统一抽离 `scripts/check-release-consistency.mjs`，并让 `ci.yml` 与 `release.yml` 运行完全对齐的校验门禁 |
| **隐藏更深根因 #5** | `scripts/migrate-skillpack.mjs` 硬编码 `+ 5` 且跳过内置 `shipgate-*` skill 校验 | `SKIP_SKILLS` 写死 5 个内置 skill，且 `--check` 只校验 `listMigratedSkills()` 并硬编码打印 `migrated.length + 5`；新增 `skills/shipgate-midscene/` 会导致数量失真且漏检 frontmatter | 把 `shipgate-midscene` 加入 `SKIP_SKILLS`（供 `--apply` 跳过覆盖），同时改 `check()` 动态扫描并校验 `skills/` 下全部非 `_archived` 技能目录 |
| **既有旧测试锁死的旧契约** | `test/inject.test.mjs`、`test/engines.test.mjs`、`test/harness-coverage.test.mjs`、`test/topology.test.mjs` | 1) `test/inject.test.mjs` 写死了 `v4` 与多项关键字正则；2) `test/engines.test.mjs` 要求无网络参数调用 `buildGithubCandidates()` 时保持原生 GitHub 首位；3) `test/harness-coverage.test.mjs` 离线沙箱（`fetch` 返回 503 + 极简 `PATH`）跑 `shipgate install --yes --harness qwen` 与 `shipgate doctor`，均断言退出码 `0` | 1) M5 同步迁移 `test/inject.test.mjs` 到 `v5`；2) `buildGithubCandidates()` 无 `network` 参数时保持默认序兼容；3) `shipgate install` 默认部署 Midscene，但在离线/缺 `git`/`npm` 环境以清晰告警降级不炸毁 harness 安装，`shipgate engines status --strict` 负责必选引擎硬门禁（exit 3） |
| **实锤成立** | `web-infra-dev/midscene-skills` 是官方轻量技能库 | 实测仓库大小仅 `615 KB`，默认分支 `main`，含 6 个官方技能目录：`browser`、`computer-automation`、`android-automation`、`ios-automation`、`harmony-automation`、`vitest-midscene-e2e`；`@midscene/web` 与 `@midscene/cli` 最新发布版均为 `1.20.1` | 绝不把 Midscene 或 `midscene-skills` 源码复制进 ShipGate 仓库；ShipGate 仅内嵌仓库链接、网络探测与托管克隆到 `~/.config/shipgate/engines/midscene-skills`，并随包分发轻量路由 skill `skills/shipgate-midscene/SKILL.md` |
| **实锤成立** | 发布链路走 GitHub Actions OIDC，非本机 `npm publish` | 本机 `gh auth status` 已登录（含 `repo`/`workflow` 权限），`npm whoami` 未登录（401），符合 `release.yml` 设计的 tag `v*` 触发 OIDC Trusted Publishing | 禁止本机手工 `npm publish`；必须通过升级 `package.json` → 推 `main` 等 `ci.yml` 绿 → 推 `v0.6.0` tag 等 `release.yml` 绿 → 从 `registry.npmjs.org` 核对并全局安装 `shipgate-cli@0.6.0` |

---

## 二、工作区与本机运行态基线（开工前必知）

1. **仓库既有未追踪目录（严禁触碰与提交）**：工作区中存在历史遗留的未追踪目录 `.aislop/` 与 `cache/`（时间戳早于本任务），不属于 ShipGate 代码资产。全流程禁止 `git add .` / `git add -A`，也禁止删除这两个目录。
2. **本机已部署 Harness 基线**：`shipgate doctor` 实测检测到 15 个已装 harness（`claude`、`pi`、`dsh`、`codex`、`cursor`、`kimi`、`antigravity`、`zcode`、`qwen`、`kiro`、`trae`、`qoder`、`cline`、`codebuddy`、`workbuddy`），当前 `32/32` skill、`v4` 注入区块、`pi`/`dsh` 策略为 `bypass`。
3. **本机工具链基线**：Node `v24.22.1`（满足 Midscene `>=20.19 / >=22.12 / >=24` 要求）、npm `11.18.0`、`aislop 0.23.0`、`cbh` 已装、`Chrome` 与 `Edge` 均已安装于系统标准路径。
4. **敏感扫描基线**：`node scripts/check-sensitive.mjs` 当前 `278 files，0 命中`。本 CHG 所有文档、测试、证据严禁出现任何本地绝对盘符路径、用户名、邮箱或真实凭据。

---

## 三、核心架构问答（给执行端定调）

1. **为什么不直接把 `web-infra-dev/midscene` 整个仓库克隆到每台机器？**
   - `web-infra-dev/midscene` 是包含 20+ monorepo 包、文档站与基准测试的大型源码仓，开发联调用的是它发布的运行时 CLI（`@midscene/web` / `@midscene/cli`）以及官方轻量技能仓 `web-infra-dev/midscene-skills`（615 KB）。ShipGate 在文档、模板、`engines status` 中同时给出主仓库与技能仓 GitHub 链接，托管克隆轻量技能仓并全局安装 CLI，兼顾 100% 能力与秒级部署。
2. **为什么不把 `midscene` 缺失直接让 `shipgate doctor` 返回退出码 1？**
   - ShipGate 的 `ship` 闸在 `docs/GATES.md` 与 `test/harness-coverage.test.mjs` 中已明确定义为「harness 产物与 manifest 一致性」（隔离离线环境无外部引擎时仍须退出码 0）。因此：
     - `shipgate install` **默认自动部署** Midscene（必选引擎），离线时降级告警并给出一键补装命令；
     - `shipgate doctor` 在引擎节高亮标出 `midscene [必选]` 缺失与修复命令；
     - `shipgate engines status --strict` 作为必选引擎硬门禁（缺 `aislop` 或 `midscene` 返回退出码 `3`）；
     - `shipgate engines install midscene` 任一步失败严格返回退出码 `1`。
3. **本地网络探测为什么必须放在镜像选择之前？**
   - 旧版 `cbh.mjs` 无论身处海外还是国内，都先撞 `github.com` 直到 90 秒超时才切国内镜像；而海外/代理通畅机器如果强走国内镜像又会绕远路。统一引入 `src/lib/network.mjs` 在 `2.5–3s` 内并发探针测速后动态排定候选链（同时保留完整兜底列表），所有三大引擎（`midscene`、`cbh`、`aislop`）一次性受益。
