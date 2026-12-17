# M5 验证证据 — 托管注入模板升级 `v5`（≤ 7,044 字节）与旧测迁移

- 日期：2026-12-17
- 范围：`templates/agents-snippet.md`（`v4` → `v5`，纳入 Midscene 必选引擎与本地网络探测）、`test/inject.test.mjs`（迁移并追加断言）

## 1. 红测留证（实现前）

命令：`node --test test/inject.test.mjs`

结果：`EXIT=1`，tests 9 / pass 7 / fail 2：

- `渲染出的区块有 begin/end 标记且无时间戳`（仍为 `v4`，断言 `v5` 失败）；
- `区块纳入 Midscene 必选引擎、本地网络探测，且渲染字节 ≤ 7044`（缺少 Midscene/网络探测关键词断言失败）。

## 2. 绿测与字节核验（实现后）

命令：`node -e "import('./src/inject/render.mjs').then(m => console.log('BYTES:', Buffer.byteLength(m.renderBlock({ version: '0.0.0', min: 80 }))))"`

结果：`BYTES: 6909`（≤ 7,044 字节预算；`v5` 区块纳入 Midscene 主项目与官方技能库链接、`shipgate engines probe`、`shipgate engines install midscene`、`shipgate-midscene`、`midscene-skills`，同时保留全部既有 `aislop`/`cbh` 断言关键字）。

命令：`node --test test/inject.test.mjs test/harness-coverage.test.mjs test/rule-limit.test.mjs test/topology.test.mjs test/drift-eol.test.mjs test/fleet-ops.test.mjs test/fleet-ops-fit.test.mjs`

结果：`EXIT=0`，tests 68 / pass 68 / fail 0（`harness-coverage.test.mjs` 的 `renderBlock + 256 <= DEFAULT_BLOCK_ROOM` 字节守门、离线沙箱回归、规则上限与拓扑测试全部通过）。

## 3. 门禁结果

| 门禁 | 命令 | 结果 |
|---|---|---|
| 敏感扫描 | `node scripts/check-sensitive.mjs` | `EXIT=0`，295 files，0 命中 |
| 质量闸 | `node bin/shipgate.mjs quality --changes` | `EXIT=0`，score 100 ≥ 80，无 error |
