# M3 验证证据 — 技能、托管区块 `v6`（≤ 7,044B）、文档与发布一致性同步

- 日期：2026-12-17
- 范围：`templates/agents-snippet.md`（`v5` → `v6`）、`test/inject.test.mjs`、`skills/shipgate-midscene/SKILL.md`、`skills/shipgate/SKILL.md`、`skills/shipgate-install/SKILL.md`、`README.md`、`README.zh-CN.md`、`docs/ARCHITECTURE.md`、`docs/GATES.md`、`scripts/check-release-consistency.mjs`、`test/release-consistency.test.mjs`

## 1. 红测留证（实现前）

命令：`node --test test/inject.test.mjs test/release-consistency.test.mjs`

结果：`EXIT=1`，tests 14 / pass 11 / fail 3：

- `渲染出的区块有 begin/end 标记且无时间戳`（仍为 `v5`，断言 `v6` 失败）；
- `区块纳入 Midscene 必选引擎、本地网络探测，且渲染字节 ≤ 7044`（缺少 `shipgate midscene` 断言失败）；
- `check-release-consistency：新桥接模块与 midscene 命令纳入 npm 包白名单`（脚本 PACK_REQUIRED 尚未包含 `src/lib/midscene-bridge.mjs` 与 `src/commands/midscene.mjs`）。

## 2. 绿测结果（实现后）

- 渲染字节：`node -e "import('./src/inject/render.mjs').then(m => console.log('BYTES:', Buffer.byteLength(m.renderBlock({ version: '0.0.0', min: 80 }))))"` → `BYTES: 6968`（≤ 7,044）；区块版本 `v6`，含 `shipgate midscene` 零配置桥接入口并保留全部既有 `aislop`/`cbh`/网络探测断言。
- 全量单测：`node --test "test/*.test.mjs"` → `EXIT=0`，tests 238 / pass 234 / fail 0 / skipped 4（Windows 平台跳过项）。
- 技能包体检：`node scripts/migrate-skillpack.mjs --check` → `EXIT=0`，`技能目录 33 个（27 full-dev + 6 shipgate）；命令 24；subagent 2`。
- 发布一致性：`node scripts/check-release-consistency.mjs` → `EXIT=0`，`✔ 发布一致性检查通过（技能目录 33 个）`；PACK_REQUIRED 已包含 `src/lib/midscene-bridge.mjs` 与 `src/commands/midscene.mjs`。
- 敏感扫描：`node scripts/check-sensitive.mjs` → `EXIT=0`，315 files，0 命中。
- 质量闸：`node bin/shipgate.mjs quality .` → `EXIT=0`，score 89 ≥ 80，无 error。
- 本地安全闸：`node bin/shipgate.mjs security .` → `EXIT=0`，扫描 315 文件，0 error（npm audit 未完成提示为非阻断）。

## 3. 文档与技能同步要点

- `shipgate-midscene` 技能：置顶「零配置自动桥接（推荐默认）」，覆盖 `shipgate midscene bridge|verify|connect|act|assert|query|take_screenshot|close`、9 源优先级、密钥仅内存注入、手工 `MIDSCENE_MODEL_*` 作为高级覆盖；`name + description ≤ 1,024`。
- `shipgate` / `shipgate-install`：同步 `v6`、零配置桥接命令与 `puppeteer` 自愈说明。
- 双语 README 与 `docs/ARCHITECTURE.md` / `docs/GATES.md`：同步 `v6`、零配置模型网关桥接、`src/lib/midscene-bridge.mjs` 与 `src/commands/midscene.mjs`。
