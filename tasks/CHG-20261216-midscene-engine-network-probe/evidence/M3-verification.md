# M3 验证证据 — CLI 命令、`install` 默认必选部署与 `doctor`/`update`/`gates` 整合

- 日期：2026-12-17
- 范围：`src/commands/engines.mjs`、`src/commands/deploy.mjs`、`src/cli.mjs`、`src/lib/update.mjs`、`test/engines-cli.test.mjs`（新增）
- `src/commands/gates.mjs` 经核对无需改动：`checkEngines` 已含 `midscene` 条目，`listGates` 自动展示 `midscene ok|missing` 与缺失提示
- 模板区块字节：本 M 未改动 `templates/agents-snippet.md`

## 1. 红测留证（实现前）

命令：`node --test test/engines-cli.test.mjs`

结果：`EXIT=1`，tests 6 / pass 0 / fail 6（`engines probe` 未知子命令、status JSON 缺 midscene 字段、`--strict` 未返回 3、非法目标提示缺 midscene、dry-run 无 Midscene 计划、`--skip-midscene` 无跳过提示）。

## 2. 绿测结果（实现后）

命令：`node --test test/engines-cli.test.mjs test/harness-coverage.test.mjs test/topology.test.mjs test/engines.test.mjs test/midscene.test.mjs test/network.test.mjs`

结果：`EXIT=0`，tests 62 / pass 62 / fail 0。覆盖：

- `engines probe --json`（`SHIPGATE_NETWORK_MODE=mirror`）→ exit 0，`mode: mirror`，GitHub/npm 策略均为 `mirror`；
- `engines status --json`（空 HOME + 离线 fetch stub）→ exit 0，含 `engines.midscene`、`midsceneSource`、`midsceneEnv`；
- `engines status --strict`（极简 PATH 缺必选引擎）→ exit 3；
- `engines install nope` → exit 2，提示 `midscene | cbh | aislop | all`；
- `install --dry-run --harness qwen` → exit 0，输出含 Midscene 必选引擎部署计划与 `shipgate engines probe` 提示；
- `install --yes --harness qwen --skip-midscene` → exit 0，输出含跳过提示、注入文件落盘、无 Midscene 克隆目录；
- `harness-coverage.test.mjs` 离线沙箱 `install --yes --harness qwen` 与 `doctor` 均保持 exit 0，无超时。

## 3. 门禁结果

| 门禁 | 命令 | 结果 |
|---|---|---|
| 敏感扫描 | `node scripts/check-sensitive.mjs` | `EXIT=0`，292 files，0 命中 |
| 质量闸 | `node bin/shipgate.mjs quality --changes` | `EXIT=0`，score 98 ≥ 80，无 error |
