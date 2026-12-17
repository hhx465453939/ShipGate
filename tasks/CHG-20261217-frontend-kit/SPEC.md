---
change_id: CHG-20261217-frontend-kit
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
approved_by: user
approved_at: 2026-12-17
---

# SPEC — 前端参考库作为 ShipGate 可选部署（v0.7.0）

> 契约已获用户 /ai-spec 指令批准（开发、发布、push 与本机可选部署）；批准后按 §5 里程碑（M1 → M6）由 `goal-driven-development` 执行。

---

## §0 · 执行纪律与红线

1. **不搬运第三方源码**：ShipGate 仓库只提交目录元数据、链接与路由文档；任何上游组件/动效仓源码不得进入 `skills/`、`src/`、`templates/` 等随包目录。
2. **许可证白名单**：只有 `FRONTEND_SOURCE_REPOS` 中 `license: 'MIT'` 的仓库允许被克隆；其他条目只能是 `FRONTEND_LINKS` 开发链接。测试必须钉死：所有 `source` 条目 license ∈ `{MIT}`，非 MIT 条目不得出现在 source 列表。
3. **只读参考**：克隆/更新只执行 `git clone/fetch/reset/remote set-url`（及可选 `sparse-checkout`），严禁执行上游脚本、构建或 `npm install`；不把克隆目录加入模块加载路径。
4. **可选、非阻断**：不修改 `install --yes` 默认路径；`engines status --strict` 仍只要求 `aislop` + Midscene（+ 本地 midscene-skills）；`--with-frontend-kit` 失败只告警，install 仍返回 0；`kits` 独立命令失败返回 1。
5. **零运行时依赖**：仅 Node 内置模块；ESM `.mjs`；Node ≥ 20；`package.json` 不新增 `dependencies`。
6. **显式白名单提交**：严禁 `git add .`/`git add -A`；不触碰/不删除既有未追踪目录 `.aislop/`、`cache/`、`shipgate/`。
7. **测试临时目录铁律**：所有测试临时目录经 `test/tmpdir.mjs` 的 `scratch()` 创建；克隆逻辑测试注入假 `runFn`/`whichFn`/`network`，离线可跑。
8. **脱敏**：测试与文档只用 `https://github.com/...` 公共地址、`gateway.example` 类占位域名，不出现本机用户名、盘符绝对路径或真实密钥。
9. **不写死视频项目路径**：`shipgate-frontend-kit` 的“视频项目”仅作为场景路由触发词，不绑定具体仓库路径。
10. **契约未批准前不动代码**：`status: draft` 期间仅可完善契约文档；不 commit/push 实现。

---

## §1 · 背景、目标、非目标、约束、假设与未决问题

### 1.1 背景
- 评估报告（`frontend-motion-libs-evaluation-20261217.md`）给出“组件底座 + 动效引擎 + 灵感池”三层架构与协议红线，并明确 Star/协议随时点变化；本 SPEC 只固化架构性内容与首次登记清单，不在代码里固化 Star 数。
- ShipGate 0.6.1 已具备：`network.mjs` 的本地网络探测与 GitHub 镜像 fallback、`midscene.mjs`/`cbh.mjs` 的托管浅克隆模式（临时目录原子切换、脏目录拒绝覆盖、上游更新检测）、`skills/` 随包分发与托管区块注入（v6）。

### 1.2 目标
见 PRD G1–G5。

### 1.3 非目标
见 PRD Non-Goals。

### 1.4 约束
- 项目硬约束：注入只写托管区块；第三方源码不搬运进仓库；运行时零依赖；技能 `SKILL.md` 必须带 `name`/`description`；测试临时目录走 `scratch()`；不先写代码后补契约。
- **基线债务修复（需在本 CHG 内完成）**：本机 Windows `core.autocrlf=true` 时工作区 `templates/agents-snippet.md` 为 CRLF，`renderBlock` 直接读原始模板导致 `test/inject.test.mjs`（7069B > 7044B）与 `node scripts/check-release-consistency.mjs` 在本机失败；Linux CI 用 LF 通过。本次需统一按 LF 归一化后计量，保证本机与 CI 结论一致。
- `templates/agents-snippet.md` 预算：当前 LF 渲染 6968B（≤7044B）。v7 需新增 1 个路由行与 kits 部署提示，预计增长 200–350B；计划将 `DEFAULT_BLOCK_ROOM` 由 `7300` 调整为 `7800`，区块硬上限相应为 `7800 - 256 = 7544B`（`check-release-consistency` 与 `inject.test` 同口径更新；`test/harness-coverage.test.mjs` 动态读取常量保持通过）。

### 1.5 假设
- “视频项目”无需写死仓库路径：以场景触发词（视频项目前端/动效/组件/官网/产品页）作为路由定位即可满足“只是一个仓库路由的定位”。
- 发布走既有 tag 驱动 release workflow：升 `package.json` 版本到 `0.7.0`，推 `main` 与 tag `v0.7.0`；npm OIDC/ token 机制不变。
- 本机全局 `shipgate-cli` 当前指向仓库（本地 link 形态）；M5 以 `npm i -g shipgate-cli@0.7.0` 或核验全局版本为 `0.7.0` 为准，随后执行可选部署。

### 1.6 未决问题
- 无（若审批时用户要求“视频项目”写具体仓库名，可在批准前追加为触发词别名，不改架构）。

---

## §2 · 当前架构与债务影响

- `src/cli.mjs`：命令表 `COMMANDS`，`parseArgs` 解析 `--flag`，help 文案集中；`midscene` 有原始参数透传特例。
- `src/lib/engines.mjs` / `src/commands/engines.mjs`：`engines status --strict` 只校验 `aislop` + `midscene` 必选；`cbh` 可选。`checkEngines` 返回结构被 doctor/engines 共用。
- `src/lib/midscene.mjs`：`managedMidsceneDir`、`resolveMidsceneSource`、`syncMidsceneSkills`（候选镜像、`git clone --depth 1` 到临时目录、校验 `skills/*/SKILL.md`、原子 rename、脏目录拒绝）、`orderGithubCandidates` 复用模式；本 CHG 复用其思路但独立实现多仓库循环与许可证守卫。
- `src/commands/deploy.mjs`：`install` 在 harness 分发后执行 `deployMidscene`，`--with-cbh` 可选钩子（失败告警不阻断）；`doctor` 汇总一致性/引擎/策略。
- `src/inject/render.mjs`：`renderBlock` 当前直接 `readText(templatePath())`，CRLF 下字节膨胀；将改为读入后统一 `replace(/\r\n/g, '\n')` 归一化。
- `scripts/check-release-consistency.mjs`：校验技能数声明（`SKILL_COUNT_PATTERNS`）、区块预算、workflow 必含步骤、`PACK_REQUIRED` 文件与 `PACK_FORBIDDEN_PREFIXES`。CRLF 工作区下 `readText` 直接按 CRLF 计算字节，需同样归一化。
- `docs/ARCHITECTURE.md:42`、`README*`、`package.json`、`templates/agents-snippet.md` 均声明技能总数 33；新增 1 个 shipgate skill 后须同步为 34。
- 债务影响：不修改四道闸判定、不修改 `assets/gates/`、不修改 `src/loop/`、不修改 Midscene/cbh 行为；唯一既有基线模式改动是 EOL 归一化（修复本机误报，不改变 Linux 结果）。

---

## §3 · 选型设计与 ADR 权衡

### ADR-1：可选参考库的入口形态（选定 B）

| 选项 | 方案 | 结论 |
|---|---|---|
| A | 并入 `engines`（`shipgate engines install frontend`） | 否：engines 语义是“可执行工具”，`checkEngines`/`reportEngines`/`missingEngineHints`/`--strict` 都以 `bin` 判定安装态；参考库没有可执行文件，强行并入会让可选资产污染必选门禁与状态输出，边界变糊涂。 |
| B | 新增 `shipgate kits` 命令 + `shipgate install --with-frontend-kit` 开关 | **选**：语义清晰（参考资产≠可执行引擎），可独立演进多 kit；`--strict` 与默认安装路径完全不受影响；实现复用 `network.mjs` 与 midscene 的克隆模式。 |

- 可逆性：高（若日后要并入 engines，可加别名桥接，不动数据格式）。
- 代价：新增 1 个命令模块与 help 文档；可接受。

### ADR-2：源码克隆 vs 开发链接（选定白名单分级）

- 选定：MIT 且体积可控的组件/动效仓 → 部署时浅克隆；非 MIT / 超大仓 / 灵感素材站 → 仅登记开发链接（skill references + INDEX.md）。
- 理由：遵守评估报告协议红线；避免 C 盘空间压力与仓库体积失控；部署时拉源码满足“不是现在搞源码，而是部署时搞源码”。
- 克隆策略：默认 `git clone --depth 1`；对大 monorepo（shadcn-ui、magicui、motion、inspira-ui）配置可选 `sparsePaths`，执行 `--filter=blob:none --sparse` + `git sparse-checkout set`，若 sparse 失败则回退为普通 `--depth 1` 浅克隆（确保强壮）。克隆产物校验：目标目录存在且有非空 README/package.json/清单文件（具体最小校验函数 `isValidSourceCheckout(dir, entry)` 允许按仓库声明 `marker` 相对路径，默认目录非空）。

### ADR-3：可选部署不进入默认安装

- 选定：不进入 `install --yes` 默认流程；入口为 `shipgate kits install frontend` 或 `shipgate install --with-frontend-kit`。
- 理由：用户明确“作为一个可选部署”；参考库体积与网络开销不应成为每次默认安装的不确定性来源。

---

## §4 · 接口、数据、安全、兼容、迁移、可观测、上线与回滚

### 4.1 核心库 `src/lib/frontend-kit.mjs`

导出常量与函数（纯 ESM，零外部依赖）：

```js
export const FRONTEND_KIT_ID = 'frontend';
export const FRONTEND_KIT_NAME = '前端参考库';
export const SOURCE_LICENSES = ['MIT'];            // 允许克隆的唯一许可集合

export const FRONTEND_SOURCE_REPOS = [
  // { id, name, repoUrl, repoGit, license: 'MIT', description, sparsePaths?: string[], marker?: string }
];
export const FRONTEND_LINKS = [
  // { id, name, url, category: 'component'|'motion'|'inspiration'|'learning'|'asset', licenseNote, usage }
];
```

**1) 源码白名单（部署时浅克隆）**

| id | 名称 | 仓库 | 许可 | 备注 |
|---|---|---|---|---|
| `shadcn-ui` | shadcn/ui | https://github.com/shadcn-ui/ui | MIT | 组件底座（copy-paste） |
| `magicui` | Magic UI | https://github.com/magicuidesign/magicui | MIT | 展示型动效组件 |
| `motion` | Motion | https://github.com/motiondivision/motion | MIT | React 动效引擎 |
| `lenis` | Lenis | https://github.com/darkroomengineering/lenis | MIT | 丝滑滚动 |
| `animejs` | anime.js | https://github.com/juliangarnier/anime | MIT | 轻量动效引擎 |
| `antv-infographic` | AntV Infographic | https://github.com/antvis/Infographic | MIT | 信息图/长图 |
| `inspira-ui` | Inspira UI | https://github.com/unovue/inspira-ui | MIT | Vue/Nuxt 平替（可选） |

**2) 开发链接（不克隆源码）**

| id | 名称 | URL | 类别 | 许可/说明 |
|---|---|---|---|---|
| `gsap` | GSAP + ScrollTrigger | https://github.com/greensock/GSAP | motion | 自定义免费许可（非 OSI）；项目内 `npm i gsap`，不打包源码 |
| `aceternity-ui` | Aceternity UI | https://ui.aceternity.com | component | 无公开仓库；禁止模板整体转售/再分发 |
| `threejs` | three.js | https://github.com/mrdoob/three.js | motion | MIT 但仓库巨大；项目内 npm 安装，仅留链接/文档 |
| `semi-design` | Semi Design | https://github.com/DouyinFE/semi-design | component | 自定义许可，集成前人工核对 LICENSE |
| `magic-mcp` | 21st.dev / magic-mcp | https://github.com/21st-dev/magic-mcp | component | ISC；可选 MCP 检索组件路径 |
| `css-inspiration` | CSS-Inspiration | https://github.com/chokcoco/CSS-Inspiration | inspiration | 仓库未标 SPDX，学习参考 |
| `codrops` | Codrops | https://tympanus.net/codrops/ | inspiration | 部分 demo CC BY-NC，借鉴思路 |
| `codepen` | CodePen | https://codepen.io | inspiration | 单文件效果检索 |
| `awwwards` | Awwwards | https://www.awwwards.com | inspiration | 获奖网站日榜 |
| `godly` | godly.website | https://godly.website | inspiration | 精选高级感网站 |
| `lottiefiles` | LottieFiles | https://lottiefiles.com | asset | AE 动画 JSON 素材 |
| `threejs-journey` | three.js Journey | https://threejs-journey.com | learning | 3D 学习课程 |

**3) 函数契约**

- `managedFrontendKitDir(cfg = {}, { home = HOME, baseStateDir = null } = {})`
  - 优先 `cfg.kits.frontendDir`（经 `expand`）；否则 `path.join(baseStateDir ?? stateRoot, 'kits', 'frontend')`（`home === HOME` 时用 `stateDir()`，否则 `path.join(home, '.config', 'shipgate')`，与 midscene 同模式）。
- `frontendKitCatalog()` → `{ sources: FRONTEND_SOURCE_REPOS, links: FRONTEND_LINKS }`（返回只读副本或原常量）。
- `isValidSourceCheckout(dir, entry)` → `exists(dir)` 且目录下有非空条目；若 entry.marker 声明则 `exists(path.join(dir, entry.marker))`。
- `resolveFrontendKitSource(cfg = {}, { home = HOME, baseStateDir = null, runFn = run } = {})` → `{ managedDir, exists, libs: [{ id, name, repoUrl, license, dir, exists, head, dirty }], libCount, missing: [id], links: FRONTEND_LINKS }`；`head` 通过 `git -C dir rev-parse HEAD`；`dirty` 用 `git -C dir status --porcelain`（存在 `.git` 时）；只读、不抛异常。
- `syncFrontendKit({ cfg = {}, network = null, targets = null, home = HOME, baseStateDir = null, runFn = run, whichFn = which, timeout = 90_000 } = {})`
  - `targets`: `null | 'all' | 'frontend' | id[]`；未知 id 返回 `{ ok:false, action:'unknown-target', errors:[...] }`；`all`/`frontend` 选中全部 source repos。
  - 无 `git` → `{ ok:false, action:'no-git', dir, errors, results: [] }`。
  - 对每个选中 repo：
    - 若 `dir/.git` 存在：先 `git status --porcelain`，非空 → 该项 `{ ok:false, action:'dirty' }` 拒绝覆盖；否则按 `orderGithubCandidates({ repoGit, network, cfgMirrors: cfg?.engines?.githubMirrors })` 依次 `git -C dir fetch --depth 1 <url> HEAD` → 成功则 `git -C dir reset --hard FETCH_HEAD` + `git remote set-url origin <repoGit>`，该项更新成功；全部失败记入 attempts。
    - 若不存在：`mkdir -p dirname`；tmp 目录 `<dir>.tmp-<pid>-<timestamp>`；按候选 URL 依次 `git clone --depth 1 <url> <tmp>`（若 entry.sparsePaths 非空，先尝试 `git clone --depth 1 --filter=blob:none --sparse <url> <tmp>` + `git -C tmp sparse-checkout set --no-cone ...`，失败则清理 tmp 用普通浅克隆重试一次）；校验 `isValidSourceCheckout(tmp, entry)`；成功则 `git remote set-url origin <repoGit>`、`rm(realdir)`、`rename(tmp, dir)`，action 记 `cloned`；失败清理 tmp 记录 attempt。
  - 全部成功后 `writeFrontendKitIndex(dir, { home... })` 生成 `INDEX.md`；部分失败也写已成功项。
  - 返回 `{ ok, action: 'cloned'|'updated'|'mixed'|'partial'|'no-git'|'unknown-target', dir, results: [{ id, ok, action, dir, head?, error?, attempts? }], errors? }`。
- `writeFrontendKitIndex(dir, { runFn })`：写入 `dir/INDEX.md`（LF 换行），内容固定：标题、托管根、源码库清单（名称/许可/仓库 URL/本地相对目录/head 短 SHA/入口提示）、开发链接清单（名称/类别/URL/许可说明/用法）。不写时间戳（幂等可测）。

### 4.2 命令 `src/commands/kits.mjs` 与 `src/cli.mjs`

- `src/cli.mjs`：`COMMANDS.kits = kitsCommand`；help 新增“前端参考库（可选）”段：
  ```
  shipgate kits status [--json]        查看可选前端参考库状态（不改文件、不联网）
  shipgate kits install [frontend|<id>...]  部署可选前端参考库（MIT 白名单浅克隆 + 生成 INDEX.md）
  shipgate kits update [frontend|<id>...]   更新已托管源码库（脏目录拒绝覆盖）
  ```
  以及 `shipgate install --with-frontend-kit` 帮助行。`--with-frontend-kit` 解析沿用现有 `parseArgs`。
- `src/commands/kits.mjs`：`export async function kitsCommand(ctx)`：
  - `action = ctx.args[0] ?? 'status'`，`targets = ctx.args.slice(1)`。
  - `status`：`ctx.flags.json` → 输出 `{ ok: true, kit: 'frontend', source: resolveFrontendKitSource(ctx.cfg), catalog: { sources: [...meta], links: FRONTEND_LINKS } }` 并返回 0；文本模式打印每库 `✔ 已安装 <name> <head短SHA>` / `▲ 未安装 <name> → shipgate kits install frontend`、链接数量与 managedDir。
  - `install` / `update`：先 `probeNetworkEnv({ cfg: ctx.cfg })` 打印本地网络探测（与 engines 一致）；调 `syncFrontendKit({ cfg: ctx.cfg, network, targets: targets.length ? targets : 'all' })`；逐项打印成功/失败（含候选源 attempts 首行）；`unknown-target` 返回 2；全部成功返回 0，部分/全部失败返回 1；`update` 对未安装库提示先 install（可自动按 clone 流程处理，不强制报错）。
  - 未知 action 返回 2 并列出可用子命令。
- `src/commands/deploy.mjs`：
  - 在 `install` 流程、Midscene 部署之后处理 `ctx.flags['with-frontend-kit']`（dry-run 只打印计划，含“将克隆 MIT 白名单前端参考库到 ~/.config/shipgate/kits/frontend 并生成 INDEX.md”），非 dry-run 调 `syncFrontendKit`（复用 `getNetwork()`）：成功 `log.ok`，失败 `log.warn` 但不改 install 退出码。
  - `doctor`：在引擎区附近输出可选前端参考库状态（已安装库数/缺失安装提示），不加入 `ship`/doctor 的不一致计数与退出码。
- `src/lib/cfg.mjs`：`DEFAULTS` 增加 `kits: { frontendDir: null }`，`DEEP_KEYS` 增加 `'kits'`。

### 4.3 路由 skill 与随包资产

- 新增 `skills/shipgate-frontend-kit/SKILL.md`（必须含 frontmatter `name` 与 `description`；`name` 与目录同名、小写连字符；`name + description ≤ 1024` 字符）：
  - description 触发场景：视频项目前端、官网/产品页/落地页、UI 动效选型、高级感页面、组件库参考、前端开发组件库。
  - 正文：三层选型矩阵（组件底座/动效引擎/灵感池）、协议红线（GSAP/Aceternity/three.js/Semi/Codrops 注意）、按需读取本地托管目录 `~/.config/shipgate/kits/frontend/INDEX.md` 与各库子目录、未部署时给出 `shipgate kits install frontend`、引用 `references/` 下三份文档；声明“视频项目只是路由定位，不把参考库源码拷进视频项目仓库”。
- `skills/shipgate-frontend-kit/references/selection-matrix.md`：报告一、二、三节的选型表与协议说明（不含星标数硬编码亦可）。
- `skills/shipgate-frontend-kit/references/motion-recipes.md`：报告第四节集成路径 + 第五节万能动效咒语 + 第六节大厂味三条心法。
- `skills/shipgate-frontend-kit/references/material-links.md`：素材/灵感/学习/受限资源的开发链接清单（与 `FRONTEND_LINKS` 一致，不复制源码）。
- `scripts/migrate-skillpack.mjs`：`SKIP_SKILLS` 增加 `shipgate-frontend-kit`（归类为 shipgate skill 而非 full-dev）；预期 `--check` 输出 `技能目录 34 个（27 full-dev + 7 shipgate）`。

### 4.4 托管区块 v7 与计数/文档同步

- `templates/agents-snippet.md`：
  - `<!-- shipgate:begin v6 -->` → `v7`；`33 个开发 skill` → `34 个开发 skill`。
  - “全周期技能入口”表新增行：`| 前端页面 / 视频项目 UI / 动效与组件参考 | shipgate-frontend-kit（可选 `shipgate kits install frontend`） |`（措辞可在预算内压缩）。
  - 引擎/命令区补一条 kits 可选部署提示（如 `shipgate kits install frontend`）。
  - 渲染字节（LF 归一化后）必须 ≤ `DEFAULT_BLOCK_ROOM - 256`；本次将 `skills/agent-fleet-ops/scripts/fit-rule-file.mjs` 的 `DEFAULT_BLOCK_ROOM` 改为 `7800`（上限 7544B），并在 `test/inject.test.mjs` 同步断言（建议改为 `bytes <= DEFAULT_BLOCK_ROOM - 256` 或明确 7544）。
- 技能数 33→34 同步点（全部须匹配 `check-release-consistency` 正则）：`package.json`（`34 dev skills`）、`README.md`（4 处 + 锚点 + 技能清单追加条目 + 新增可选前端参考库章节/命令）、`README.zh-CN.md`（4 处 + 锚点 + 技能清单追加 + 对应章节）、`docs/ARCHITECTURE.md`（34 个：27 全周期 + 7 shipgate；§3.6 新增 frontend-kit 说明；数据落点表新增 `~/.config/shipgate/kits/frontend`）、`docs/GATES.md`（说明可选前端参考库不进闸/不改 strict）、`templates/agents-snippet.md`。
- `scripts/check-release-consistency.mjs`：
  - `PACK_REQUIRED` 增加 `src/lib/frontend-kit.mjs`、`src/commands/kits.mjs`、`skills/shipgate-frontend-kit/SKILL.md`。
  - `checkBlockBudget` 读取模板后 `replace(/\r\n/g, '\n')` 再计量；同步 `test/inject.test.mjs` 期望预算。
- `src/inject/render.mjs`：`renderBlock` 读取模板后归一化 CRLF→LF 再替换/trim（保证 Windows 本机注入与 Linux 一致）。

### 4.5 安全、兼容、迁移、可观测、上线与回滚

- **安全**：`GIT_TERMINAL_PROMPT=0` 防交互卡死；不打印凭据；不执行克隆内容；只允许 MIT 白名单；`kits` 命令无网络写操作（除非 install/update）；`status` 纯本地只读。
- **兼容**：不改变现有命令/配置语义；旧配置无 `kits` 字段走默认；`DEFAULTS` 合并自动补全；Node ≥ 20；Windows `.cmd` 无新增子进程类型（仅 git/npm 既有）。
- **迁移**：无数据迁移；`~/.config/shipgate/kits/frontend` 为新增可选目录；回滚时可整目录删除，不影响 harness/manifest/其他引擎。
- **失败/降级**：无 git、离线、镜像全失败、单仓克隆失败、脏目录、未知目标 —— 均有结构化返回与可读提示，不抛未捕获异常；`--with-frontend-kit` 失败不回滚 harness 安装。
- **可观测**：`kits status --json` 返回 source/catalog；`doctor` 输出可选状态行；`INDEX.md` 可供 agent 读取；`syncFrontendKit` 返回逐库 results/attempts。
- **上线/回滚**：升版 `0.7.0` 提交并 push `main`，推 tag `v0.7.0` 走 release 工作流；失败则 `git revert` 相应提交并删除远端 tag（未发布成功时）/发布新补丁版（已发布时）。本机可选部署失败可直接删除 `kits/frontend` 重来。

---

## §5 · 里程碑（依赖有序，每个一轮 implement/check/review）

### M1 · 核心库 `src/lib/frontend-kit.mjs` + 配置 + 单测
- 文件：`src/lib/frontend-kit.mjs`、`src/lib/cfg.mjs`、`test/frontend-kit.test.mjs`。
- 内容：按 §4.1 实现常量/白名单/路径解析/同步/更新/INDEX 生成；`DEFAULTS.kits` 与 `DEEP_KEYS`。
- 验收：单测覆盖：① source 全 MIT + link 非源码断言；② `managedFrontendKitDir` 默认路径与 `cfg.kits.frontendDir` 覆盖；③ `resolveFrontendKitSource` 空 HOME/已装/head/dirty；④ `syncFrontendKit` 镜像 fallback 原子 clone、成功生成 INDEX（幂等、无时间戳）、脏目录拒绝、update fetch+reset、无 git、未知 target、部分失败；⑤ 校验失败（marker 缺失）不落盘且清理 tmp。
- 检查：`node --test test/frontend-kit.test.mjs`；`node --test test/core.test.mjs`。

### M2 · CLI `kits` + `install --with-frontend-kit` + doctor + CLI 测试
- 文件：`src/commands/kits.mjs`、`src/cli.mjs`、`src/commands/deploy.mjs`、`test/frontend-kit-cli.test.mjs`（或并入 frontend-kit.test.mjs）。
- 内容：按 §4.2 实现命令、help、install 钩子、doctor 状态行；确保 `install --yes` 默认不部署 kits；`engines status --strict` 语义不变。
- 验收：CLI 子进程测试（离线 stub + minimalPath）：`kits status --json` 空 HOME 返回 0 且 catalog 完整；`kits install nope` 返回 2；`kits --help`/未知 action；`install --dry-run --with-frontend-kit --harness qwen` 输出计划；`install --yes --with-frontend-kit --skip-midscene`（无 git 环境）返回 0 且告警不阻断 harness 注入；`doctor` 显示可选前端参考库状态且退出码 0。
- 检查：`node --test test/frontend-kit-cli.test.mjs test/engines-cli.test.mjs test/gates-harness.test.mjs`。

### M3 · 路由 skill + 托管区块 v7 + 计数/文档/发布校验 + CRLF 基线修复
- 文件：`skills/shipgate-frontend-kit/{SKILL.md,references/*.md}`、`scripts/migrate-skillpack.mjs`、`templates/agents-snippet.md`、`skills/agent-fleet-ops/scripts/fit-rule-file.mjs`、`src/inject/render.mjs`、`scripts/check-release-consistency.mjs`、`package.json`、`README.md`、`README.zh-CN.md`、`docs/ARCHITECTURE.md`、`docs/GATES.md`、`test/inject.test.mjs`、`test/frontend-kit.test.mjs`（skill/素材链接断言）。
- 验收：`migrate-skillpack --check` 显示 34（27+7）；`inject.test` 通过且区块 ≤7544B（LF）；`check-release-consistency` 在本机 Windows CRLF 下也通过；`harness-coverage` 通过（技能格式与预算）；新 skill description 命中视频项目/前端/动效/组件触发词、references 含全部 `FRONTEND_LINKS` URL；`grep` 确认仓库内无第三方源码（git ls-files 无新增上游目录）。
- 检查：`node --test test/inject.test.mjs test/harness-coverage.test.mjs test/skillpack.test.mjs test/frontend-kit.test.mjs`；`node scripts/migrate-skillpack.mjs --check`；`node scripts/check-release-consistency.mjs`。

### M4 · 全量过闸 + 升版 0.7.0 + 推送 + CI/release/npm 核验
- 内容：`package.json` 升 `0.7.0`；按仓库约定提交 M1–M3 改动（显式列文件、带 CHG id）；`node --test test/*.test.mjs`、敏感扫描、`spec check`、`quality .`、`security .`、`migrate-skillpack --check`、`check-release-consistency`、`npm pack --dry-run` 全绿；push `main`；打 tag `v0.7.0` 并推送；用 `gh run` 核验 `ci.yml` 与 `release.yml` 全绿；`npm view shipgate-cli@0.7.0 version dist.shasum` 与 tarball 内容核验。
- 验收：AC-8..AC-11 证据齐全写入 `evidence/`。
- 风险：Windows CRLF 导致本地校验与 CI 不一致 → M3 已归一化；release 版本/tag 不一致 → 升版后确认 `package.json` = `0.7.0`；npm publish 幂等逻辑满足。

### M5 · 本机部署 0.7.0 与可选前端参考库部署实测
- 内容：本机全局升级 `shipgate-cli@0.7.0`（或核验当前 link 指向 0.7.0），`shipgate --version` == 0.7.0；执行可选部署 `shipgate kits install frontend`（真实网络，镜像 fallback 生效）并 `shipgate kits status` 核验 7 个 MIT 库克隆与 `INDEX.md` 生成；`shipgate install --yes` 将所有受管 harness 刷到 34/34 skills + 注入 v7；`shipgate doctor` 0 不一致、`engines status --strict` 退出 0；检查 Antigravity `GEMINI.md` 字节数 < 24,000 无截断；清理本轮测试产物/临时日志。
- 验收：AC-12 实测证据写入 `evidence/M5-verification.md`（脱敏）。

### M6 · TRACEABILITY 回填 + 终提交 + 最终 CI
- 内容：按实测回填 `TRACEABILITY.md` 验收表与里程碑台账；补 `evidence/M4`、`evidence/M5`、`evidence/M6`；显式提交并推送；核验最终 `ci.yml` 全绿；本机清理遗留测试产物。
- 验收：AC-13。

---

## §6 · Definition of Ready / Definition of Done

- **DoR**：用户明确批准本 SPEC（批准后把 frontmatter 从 `draft` 改为 `approved`，填 `approved_by: user`、`approved_at: 2026-12-17`），`node bin/shipgate.mjs spec check` 通过；基线文件已读。
- **DoD**：§5 M1–M6 全部完成；所有 AC 实测通过并有证据；`TRACEABILITY.md` 无预勾选、按实测回填；无测试产物/调试残留；`git add` 仅显式列出的本轮文件；主分支与最终 CI 全绿。

---

## §7 · 评审与交付闸（Review & Delivery Gates）

- **仓库原生检查命令**（均为既有可用，不发明不存在命令）：
  ```bash
  node --test test/*.test.mjs
  node scripts/migrate-skillpack.mjs --check
  node scripts/check-release-consistency.mjs
  node scripts/check-sensitive.mjs
  node bin/shipgate.mjs spec check
  node bin/shipgate.mjs quality .
  node bin/shipgate.mjs security .
  npm pack --dry-run
  ```
- **Review policy**：按里程碑自审 diff；重点核对：不携带第三方源码、白名单许可、不改变 `--yes` 默认行为、`--strict`/doctor 语义、区块字节与技能数声明、CRLF 归一化不改变 Linux 结果、测试临时目录清理。
- **Debt treatment**：本机 CRLF 误报基线在本 CHG 内修复（纳入 M3 验收），不遗留；其他既有债务不顺手扩 scope。
- **Commit 授权（独立 Gate）**：用户在本轮 `/ai-spec` 指令中已要求“开发完了 push 上去”；批准本 SPEC 后，M1–M4/M6 的实现与文档提交、升版提交、体积范围内的 `tasks/` 契约/证据提交可按上述显式文件列表执行；不得夹带无关文件或他人改动。
- **Push 授权（独立 Gate）**：用户已明确授权开发完成后 `push`；执行范围为 `main` 与版本 tag `v0.7.0`；若出现边界情况（例如工作区出现不认识的未提交改动、密钥/敏感命中、CI 连续红灯且非代码问题）则停下汇报，不强行推送。
- **SPEC 批准 Gate**：本文件 `status: draft` 期间禁止实现与提交；必须等用户显式批准。

---

## §8 · 需求追溯与证据计划

- 追溯矩阵与验收执行记录见 `TRACEABILITY.md`。
- 每个里程碑产出一份脱敏证据文件 `evidence/M<n>-verification.md`（M1、M2、M3、M4、M5、M6）；M6 为最终收尾证据。
- 证据只记命令、退出码、测试计数、文件路径（仓库相对路径或 `~` 形式）、脱敏后的关键输出，不记真实密钥/私有地址/本机用户名。

---

## §9 · 验收判据（AC）

- **AC-1 · 白名单许可守卫**：`node --test test/frontend-kit.test.mjs` 通过；断言 `FRONTEND_SOURCE_REPOS` 全部 `license === 'MIT'`，且 GSAP/Aceternity/three.js/Semi Design/灵感素材只存在于 `FRONTEND_LINKS`、不在 source 列表。
- **AC-2 · 托管同步核心行为**：单测覆盖镜像 fallback 原子克隆、生成幂等 `INDEX.md`、脏目录拒绝覆盖、update fetch/reset、无 git、未知目标、部分失败与 tmp 清理；全部通过。
- **AC-3 · `kits` CLI 与可选安装钩子**：`status --json`、非法目标退出 2、`install --dry-run --with-frontend-kit` 计划输出、离线无 git 时 `install --yes --with-frontend-kit --skip-midscene` 仍退出 0 且 harness 注入落盘、`engines status --strict` 语义不变；CLI 测试通过。
- **AC-4 · doctor 可选状态**：`doctor` 展示前端参考库状态与 `shipgate kits install frontend` 提示（未装时不报错、不影响退出码 0）。
- **AC-5 · 路由 skill 与素材开发链接**：`shipgate-frontend-kit/SKILL.md` 含 `name`/`description`（name+description ≤1024）且触发词含视频项目前端/动效/组件；references 含选型矩阵、动效咒语、素材库开发链接（URL 与 `FRONTEND_LINKS` 一致）；不写死视频项目路径。
- **AC-6 · 技能数 34 与区块 v7 预算**：`migrate-skillpack --check` 输出 34（27 full-dev + 7 shipgate）；`inject.test` 通过且 LF 归一化后区块 ≤ 7544B；`harness-coverage.test` 通过；`DEFAULT_BLOCK_ROOM` 同步更新。
- **AC-7 · CRLF 归一化与发布一致性**：本机 Windows CRLF 工作区下 `node --test test/inject.test.mjs`、`node scripts/check-release-consistency.mjs` 均退出 0；`PACK_REQUIRED` 包含新文件；`npm pack --dry-run` 含新 lib/command/skill 且不含 `tasks/`/`.aislop/`/`cache/`/`shipgate/`。
- **AC-8 · 全量测试与离线隔离回归**：`node --test test/*.test.mjs` 全绿；干净空 `HOME` 离线隔离回归（含新增 `test/frontend-kit.test.mjs`）全绿。
- **AC-9 · 仓库四闸与敏感扫描**：`spec check`、`quality .`（score ≥ 80 无 error）、`security .`、`check-sensitive.mjs`（工作区及 `--history`）均退出 0。
- **AC-10 · CI 全绿**：`main` 上 `ci.yml`（Node 20/22/24 verify + quality）全 success。
- **AC-11 · Release 与 npm 包**：tag `v0.7.0` 触发 `release.yml` 全 success；`npm view shipgate-cli@0.7.0 version dist.shasum` 可查且 tarball 含必含文件。
- **AC-12 · 本机 0.7.0 与可选部署实测**：本机 `shipgate --version` = `0.7.0`；`shipgate kits install frontend` 成功克隆 MIT 白名单（或如实记录失败原因与重试结果），`kits status` 显示已安装且 `INDEX.md` 存在；`shipgate install --yes` 后受管 harness 全部 34/34 skills + 注入 v7、`doctor` 0 不一致、`engines status --strict` 退出 0、Antigravity 规则文件 < 24,000 无截断。
- **AC-13 · 收尾与最终状态**：`TRACEABILITY.md` 按实测回填（不预勾选）；证据文件齐全；终提交推送后最终 `ci.yml` 全绿；无测试产物/临时日志残留。
