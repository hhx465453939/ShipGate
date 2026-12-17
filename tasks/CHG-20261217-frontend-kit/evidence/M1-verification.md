# M1 验证记录 — 核心库 `src/lib/frontend-kit.mjs` + `cfg` + 单测

- 提交：`1bc552c`（`feat(kits): 新增前端参考库托管核心与 MIT 许可白名单`）
- 改动文件：`src/lib/frontend-kit.mjs`、`src/lib/cfg.mjs`、`test/frontend-kit.test.mjs`

## 检查结果

| 检查 | 命令 | 结果 |
|---|---|---|
| 核心单测（含 M3 追加的 skill 断言） | `node --test test/frontend-kit.test.mjs` | `EXIT=0`，tests 9 / pass 9 / fail 0 |
| 既有核心单测回归 | `node --test test/core.test.mjs` | `EXIT=0`，tests 29 / pass 27 / fail 0 / skipped 2 |

## 覆盖要点

- 白名单许可守卫：`FRONTEND_SOURCE_REPOS` 7 个仓库全部 `license=MIT`；GSAP / Aceternity UI / three.js / Semi Design / 灵感素材仅存在于 `FRONTEND_LINKS`，`isClonableLicense` 拒绝非 MIT。
- 托管目录解析：默认 `~/.config/shipgate/kits/frontend`；`kits.frontendDir` 可覆盖；`resolveFrontendKitSource` 只读统计 `libCount / missing / head / dirty`。
- 同步核心：镜像优先克隆 + sparse-checkout（`shadcn-ui`/`magicui`/`motion`/`animejs`）、失败 fallback、临时目录原子落盘、脏目录拒绝覆盖、`update` 走 `fetch + reset --hard` 并复位 `origin`、无 git / 未知 target / 部分失败降级、`INDEX.md` 幂等生成（不含时间戳）。
- 测试临时目录全部经 `test/tmpdir.mjs` 的 `scratch()` 创建，无外部依赖。
