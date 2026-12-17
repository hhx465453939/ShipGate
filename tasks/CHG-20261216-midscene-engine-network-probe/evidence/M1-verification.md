# M1 验证证据 — 共享本地网络环境探测与配置基座

- 日期：2026-12-17
- 范围：`src/lib/network.mjs`（新增）、`src/lib/cfg.mjs`（`network` 配置与 `engines.midscene`/`midsceneSkillsDir`/`npmRegistries`）
- 模板区块字节：本 M 未改动 `templates/agents-snippet.md`

## 1. 红测留证（实现前）

命令：`node --test test/network.test.mjs`

结果：`EXIT=1`，`ERR_MODULE_NOT_FOUND: Cannot find module <repo-root>/src/lib/network.mjs imported from test/network.test.mjs`（1 test, 0 pass, 1 fail），符合「模块尚未实现」的红测预期。

## 2. 绿测结果（实现后）

命令：`node --test test/network.test.mjs test/core.test.mjs`

结果：`EXIT=0`，tests 20 / pass 18 / fail 0 / skipped 2（两条为 Windows skip 的 quality 夹具用例）。`network.test.mjs` 覆盖：

- `detectProxyEnv` 仅返回变量名，不回显含凭据代理 URL；
- GitHub 直连快 → `direct`，直连失败 → 最快健康镜像 `mirror` 且原生地址保留兜底；
- npm 官方源失败 → `registry.npmmirror.com` 置顶；
- `SHIPGATE_NETWORK_MODE=mirror|direct` 与 cfg 强制覆盖且 0 探测请求；非法值退回 `auto`；
- env/config 显式候选始终置顶；
- 全部源失败 → `strategy: 'offline'` 且保留完整兜底链；
- `probeEndpoint` 对 5xx 与异常返回 `ok: false` 不抛错。

## 3. 门禁结果

| 门禁 | 命令 | 结果 |
|---|---|---|
| 敏感扫描 | `node scripts/check-sensitive.mjs` | `EXIT=0`，287 files，0 命中 |
| 质量闸 | `node bin/shipgate.mjs quality --changes` | `EXIT=0`，score 99 ≥ 80，无 error |
| 契约闸 | `node bin/shipgate.mjs spec check` | `EXIT=0`（27 个契约成立，含本 CHG） |
