# M3 验证记录 — 路由 skill + 素材链接 + 托管区块 v7 + 计数/文档/发布校验 + CRLF 归一化

- 提交：`23849df`（`feat(kits): 新增 shipgate-frontend-kit 路由技能、素材开发链接与托管区块 v7`）
- 关键文件：`skills/shipgate-frontend-kit/**`、`templates/agents-snippet.md`、`scripts/migrate-skillpack.mjs`、`scripts/check-release-consistency.mjs`、`src/inject/render.mjs`、`skills/agent-fleet-ops/scripts/fit-rule-file.mjs`、`test/inject.test.mjs`、`README*.md`、`docs/ARCHITECTURE.md`、`docs/GATES.md`、`.github/workflows/ci.yml`

## 检查结果

| 检查 | 命令 | 结果 |
|---|---|---|
| 相关单测 | `node --test test/frontend-kit.test.mjs test/frontend-kit-cli.test.mjs test/inject.test.mjs test/harness-coverage.test.mjs test/skillpack.test.mjs` | `EXIT=0`，tests 37 / pass 37 / fail 0 |
| 技能包体检 | `node scripts/migrate-skillpack.mjs --check` | `EXIT=0`，输出 `技能目录 34 个（27 full-dev + 7 shipgate）；命令 24；subagent 2` |
| 发布一致性（Windows CRLF 工作区） | `node scripts/check-release-consistency.mjs` | `EXIT=0`，`发布一致性检查通过（技能目录 34 个）` |
| 托管区块字节（LF 归一化） | `renderBlock({ version: '0.0.0', min: 80 })` | `7,372 B ≤ 7,544 B`（`DEFAULT_BLOCK_ROOM=7800`，区块版本 `v7`） |
| 注入单测（本机 CRLF 修复基线） | `node --test test/inject.test.mjs` | `EXIT=0`（基线 7,069 B > 7,044 B 误报已消除） |

## 覆盖要点

- 路由 skill `shipgate-frontend-kit`：frontmatter name/description 合法（name+description ≤ 1024）；description 含视频项目/前端/动效/组件触发词；正文声明视频项目仅路由定位、不复制进视频项目仓库；references 含选型矩阵、万能动效咒语（`cubic-bezier(0.16,1,0.3,1)`）、素材库开发链接（12 条 URL 与 `FRONTEND_LINKS` 完全一致）。
- 文档同步：技能数 33→34（`package.json`、`README.md`、`README.zh-CN.md`、`docs/ARCHITECTURE.md`、`docs/GATES.md`、`templates/agents-snippet.md`）；`PACK_REQUIRED` 增加 `frontend-kit.mjs`、`kits.mjs`、`shipgate-frontend-kit/SKILL.md`；CI 离线隔离回归纳入两个新增测试文件。
- 行尾归一化：`renderBlock` 与 `checkBlockBudget` 均统一将 CRLF 归一化为 LF 后计量，不改变 Linux CI 结果，修复 Windows 本机基线误报。
