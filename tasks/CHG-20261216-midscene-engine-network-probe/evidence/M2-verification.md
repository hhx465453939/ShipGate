# M2 验证证据 — Midscene 引擎管理器、Windows 裸命令垫片与 `cbh`/`engines` 升级

- 日期：2026-12-17
- 范围：`src/lib/midscene.mjs`（新增）、`src/lib/exec.mjs`、`src/lib/cbh.mjs`、`src/lib/engines.mjs`、`src/lib/network.mjs`（补齐完整 GitHub 仓库 URL 兼容，保持旧 `buildGithubCandidates` 行为不变）
- 模板区块字节：本 M 未改动 `templates/agents-snippet.md`

## 1. 红测留证（实现前）

命令：`node --test test/midscene.test.mjs`

结果：`EXIT=1`，`ERR_MODULE_NOT_FOUND: Cannot find module <repo-root>/src/lib/midscene.mjs imported from test/midscene.test.mjs`。

命令：`node --test test/engines.test.mjs test/core.test.mjs`

结果：`EXIT=1`，tests 23 / pass 18 / fail 3：

- `run() 能把 Windows 裸命令解析到 PATH 上的 .cmd 垫片` 失败（旧 `run` 只对显式 `.cmd` 路径走 cmd.exe 垫片）；
- `buildGithubCandidates：network mirror 报告时健康镜像优先、原生地址兜底` 失败（旧实现忽略 `network`）；
- `installCbhCli：network.pypi mirror 策略时国内 PyPI 源优先` 失败（旧实现不排序 PyPI 镜像）。

## 2. 绿测结果（实现后）

命令：`node --test test/network.test.mjs test/midscene.test.mjs test/engines.test.mjs test/core.test.mjs test/topology.test.mjs test/security.test.mjs`

结果：`EXIT=0`，tests 69 / pass 67 / fail 0 / skipped 2（Windows 上 skip 两条 POSIX stub 用例）。覆盖：

- `resolveMidsceneSource` 托管目录缺失与技能计数（`browser`、`vitest-midscene-e2e` 排序）；
- `syncMidsceneSkills` 镜像优先、失败回退原生 GitHub、原子落盘、`remote set-url origin` 复位、零 `.tmp-*` 残留、脏目录拒绝覆盖、无 git 立即 `no-git`；
- `installMidsceneCli` 镜像源优先并回退官方源；已有浏览器注入 `PUPPETEER_SKIP_DOWNLOAD=true`，无浏览器注入 `PUPPETEER_DOWNLOAD_BASE_URL=https://npmmirror.com/mirrors/chrome-for-testing`；
- `checkNodeCompatForMidscene`（`v20.17.0` false；`v20.19.0`/`v22.12.0`/`v24.22.1` true）；
- `checkMidsceneModelEnv` 仅返回变量名/缺失列表，序列化结果不含测试密钥值；
- `checkMidsceneUpstream` 离线不抛栈、新 SHA 报 `outdated: true` 且给出 `shipgate engines update midscene`；
- 既有 `buildGithubCandidates`/`buildPypiCandidates` 旧用例 100% 保持通过；
- Windows 裸命令 `my-shim` 自动解析到 `my-shim.cmd` 并成功执行。

## 3. 门禁结果

| 门禁 | 命令 | 结果 |
|---|---|---|
| 敏感扫描 | `node scripts/check-sensitive.mjs` | `EXIT=0`，290 files，0 命中 |
| 质量闸 | `node bin/shipgate.mjs quality --changes` | `EXIT=0`，score 98 ≥ 80，无 error |
