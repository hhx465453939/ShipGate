# M1 验证证据 — 模型网关自动桥接核心

- 日期：2026-12-17
- 范围：新增 `src/lib/midscene-bridge.mjs`、扩展 `src/lib/cfg.mjs`（`engines.midsceneModel` 默认值）、新增 `test/midscene-bridge.test.mjs`

## 1. 红测留证（实现前）

命令：`node --test test/midscene-bridge.test.mjs`

结果：`EXIT=1`，`ERR_MODULE_NOT_FOUND: Cannot find module <repo-root>/src/lib/midscene-bridge.mjs imported from test/midscene-bridge.test.mjs`。

## 2. 绿测结果（实现后）

命令：`node --test test/midscene-bridge.test.mjs test/core.test.mjs`

结果：`EXIT=0`，tests 25 / pass 23 / fail 0 / skipped 2（Windows 上 skip 两条 POSIX stub 用例）。`midscene-bridge.test.mjs` 覆盖 12 条用例：

1. `inferMidsceneModelFamily`：`auto/deepseek-v4.1-flash`→`deepseek`、`qwen3.7-plus`→`qwen3`、`qwen4-max`→`qwen4`、`doubao-seed-2-1-turbo`→`doubao-seed`、`gemini-3.5-flash`→`gemini`、`gpt-6-sol`→`gpt-6`、`kimi-k3`→`kimi3`、`mimo-v2.6-flash`→`xiaomi-mimo`、`glm-5v-turbo`→`glm-v`、未知模型→`null`；
2. `midscene-env` 优先级最高；
3. `shipgate-config`（含 `apiKeyEnv` 间接读取）；
4. `process-env` 的 `OPENAI_*` 与 `DEEPSEEK_API_KEY` 默认值；
5. `pi` 解析（`visionCapable: true`、跳过 `anthropic-messages`）；
6. `dsh` 解析 `settings.yaml` + `.credentials.yaml` 的 `refs:`，优先 image 输入模型；
7. `opencode` 的 `providerId/modelId` 拆分；
8. `codex`：`wire_api="responses"` 对 DeepSeek 不注入协议、对 `gpt-6-sol` 注入 `openai-responses`；
9. `kimi` 的 `default_model` → `models` → `providers` 链路；
10. `claude` 跳过官方 `api.anthropic.com`，自定义网关自动补 `/v1` 并带 `compatNote`；
11. 活跃智能体优先：同时存在 `pi` 与 `codex` 配置，`CODEX_HOME` 使 `auto` 优先命中 `codex`；
12. 零泄密：`sanitizeBridgeResult` 剥离 `_apiKey`/`apiKey` 且序列化不含测试密钥；`buildMidsceneChildEnv` 正确注入 `MIDSCENE_MODEL_*` 与 `MIDSCENE_CHROME_PATH`，未知 family 时不写入 `MIDSCENE_MODEL_FAMILY`。

## 3. 门禁结果

| 门禁 | 命令 | 结果 |
|---|---|---|
| 敏感扫描 | `node scripts/check-sensitive.mjs` | `EXIT=0`，311 files，0 命中 |
| 质量闸 | `node bin/shipgate.mjs quality --changes` | `EXIT=0`，score 97 ≥ 80，无 error 级发现 |
