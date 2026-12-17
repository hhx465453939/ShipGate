# M6 验证证据 — 双语 README、架构/闸门/Harness 文档与 `package.json` 描述齐头并进

- 日期：2026-12-17
- 范围：`README.md`、`README.zh-CN.md`、`docs/ARCHITECTURE.md`、`docs/GATES.md`、`docs/HARNESS.md`、`AGENTS.md`、`package.json`（仅 `description`，`version` 保持 `0.5.2` 待 M8 单独升版）
- 本 M 为文档/元数据同步；一致性断言由 M7 的 `scripts/check-release-consistency.mjs` 与 `test/release-consistency.test.mjs` 自动钉死。

## 1. 同步要点

- 双语 README：`32` → `33` 个 skill（技能表新增 `shipgate-midscene`）、`v4` → `v5` 托管区块、Midscene 必选引擎（主项目与官方技能库链接、托管安装与零源码搬运说明）、`shipgate engines probe` 本地网络探测、CI/CD 与发版流程小节（`tag v*` 走 OIDC Trusted Publishing + `npm run release:check`）。
- `docs/ARCHITECTURE.md`：`32` → `33`（27 full-dev + 6 shipgate），补充 `src/lib/network.mjs` / `src/lib/midscene.mjs` 分层职责与数据落点（`~/.config/shipgate/engines/midscene-skills`、`~/.cache/shipgate/last-midscene-update-check.json`）。
- `docs/GATES.md`：补充 Midscene 必选引擎定位（不改变四道闸格局）、`shipgate engines probe` 与 `shipgate engines status --strict`（缺必选引擎 exit 3）。
- `docs/HARNESS.md`：`32` → `33`、引擎共享说明纳入 `midscene` 与本地网络探测。
- `AGENTS.md`：目录地图 `33 个 skill`；「改代码前必须做」补 `node scripts/check-release-consistency.mjs`；「不要做的事」补不搬运 Midscene / midscene-skills 源码。
- `package.json`：`description` 更新为 `33 dev skills` 并提及 Midscene visual E2E & local network detection；`version` 暂未改。

## 2. 验证结果

| 门禁 | 命令 | 结果 |
|---|---|---|
| 敏感扫描 | `node scripts/check-sensitive.mjs` | `EXIT=0`，296 files，0 命中 |
| 全量单测 | `node --test "test/*.test.mjs"` | `EXIT=0`，tests 212 / pass 208 / fail 0 / skipped 4（Windows 平台跳过项） |
| 技能包体检 | `node scripts/migrate-skillpack.mjs --check` | `EXIT=0`，`技能目录 33 个（27 full-dev + 6 shipgate）；命令 24；subagent 2`，`✔ 迁移体检通过` |
