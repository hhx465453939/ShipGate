---
change_id: CHG-20261217-midscene-model-bridge
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
extends: CHG-20261216-midscene-engine-network-probe
approved_by: user
approved_at: 2026-12-17
---

# SPEC — Midscene 模型网关自动桥接层与 0.6.1 自愈修复

> 本契约面向下层执行智能体（DeepSeek 4.1 Flash on `dsh`/`zcode`），须严格按 §〇 纪律与 §三 原子施工卡（M1 → M6）落地，不得擅改接口或跳过红测。

---

## §〇 · 执行纪律与红线

1. **密钥永不落盘、永不打印**：桥接解析出的 `apiKey` **只能留在内存中**并注入 `midscene-web`/`midscene` 子进程 `env`；任何函数返回的诊断对象、stdout/stderr 日志、`--json` 输出、错误提示中严禁出现 `apiKey` 明文。
2. **零私有名词、零敏感路径**：代码、测试、文档、`TRACEABILITY.md`、`evidence/*.md` 严禁出现私人网关名、本机盘符路径、用户名、邮箱或真实密钥（测试统一使用 `demo-gateway`、`https://gateway.example/v1`、`demo-key-value`，注意不要用 `sk-...` 20+ 字符触发 `check-sensitive.mjs`）。
3. **零运行时依赖**：`package.json` 不添加 `dependencies`；TOML / YAML 解析均用纯 Node 内置语法实现。
4. **显式白名单提交**：严禁 `git add .` / `git add -A`，严禁触碰或删除工作区既有未追踪目录 `.aislop/` 与 `cache/`。
5. **测试临时目录铁律**：所有测试临时目录必须经 `test/tmpdir.mjs` 的 `scratch()` 创建。
6. **托管区块字节红线**：`templates/agents-snippet.md` 升级 `v6` 后，`Buffer.byteLength(renderBlock({ version: '0.0.0', min: 80 }))` **必须 ≤ 7,044 字节**（`DEFAULT_BLOCK_ROOM = 7300` 减 256B 余量）。
7. **Windows PowerShell 5.1 规范**：不使用 `&&`/`||`，用 `;` 并检查 `$LASTEXITCODE`；单测通配用 `"test/*.test.mjs"`。

---

## §一 · 架构设计与核心接口契约

### 1.1 模型网关桥接模块（`src/lib/midscene-bridge.mjs`）

#### 导出的常量与纯函数

- `BRIDGE_SOURCES = ['midscene-env', 'shipgate-config', 'process-env', 'pi', 'dsh', 'opencode', 'codex', 'kimi', 'claude']`
- `inferMidsceneModelFamily(modelName)`:
  - 先规范化：去掉首尾空白与网关路由前缀（若含 `/`，取最后一段 `modelName.split('/').pop()` 用于匹配，同时对全串兜底）。
  - 匹配 Midscene `v1.20.1` 官方 `TModelFamily` 集合：
    - `/deepseek/i` → `'deepseek'`
    - `/qwen4/i` → `'qwen4'`
    - `/qwen3-vl/i` → `'qwen3-vl'`
    - `/qwen2\.?5-vl|qwen-vl/i` → `'qwen2.5-vl'`
    - `/qwen3/i` → `'qwen3'`
    - `/doubao-seed/i` → `'doubao-seed'`
    - `/ui-tars.*(1\.5|doubao)/i` → `'vlm-ui-tars-doubao-1.5'`
    - `/ui-tars/i` → `'vlm-ui-tars'`
    - `/doubao/i` → `'doubao-vision'`
    - `/gemini/i` → `'gemini'`
    - `/gpt-6/i` → `'gpt-6'`
    - `/gpt-5/i` → `'gpt-5'`
    - `/kimi-?k?3/i` → `'kimi3'`
    - `/kimi/i` → `'kimi'`
    - `/mimo/i` → `'xiaomi-mimo'`
    - `/auto-?glm.*multi/i` → `'auto-glm-multilingual'`
    - `/auto-?glm/i` → `'auto-glm'`
    - `/glm-\d+(?:\.\d+)?v/i` → `'glm-v'`
    - `/step/i` → `'step'`
    - `/ling-/i` → `'ant-ling'`
    - `/hy4|hunyuan/i` → `'tencent-hy'`
    - `/jev/i` → `'jev'`
    - 未命中任何已知家族 → 返回 `null`（**省略 `MIDSCENE_MODEL_FAMILY`**，交由 Midscene `defaultOpenAICompatibleAdapterConfig` 处理，绝不编造非法 family）。
- `detectActiveAgentHint(env = process.env)`:
  - 按进程环境变量前缀推断当前正在运行的编码智能体，返回 `'dsh' | 'pi' | 'codex' | 'opencode' | 'kimi' | 'claude' | null`：
    - 存在 `SHIPGATE_ACTIVE_AGENT` → 校验在合法列表内后直接返回；
    - 存在以 `DSH_` 开头的环境变量 → `'dsh'`；
    - 存在以 `PI_` 开头的环境变量（如 `PI_CODING_AGENT_DIR` / `PI_SESSION`）→ `'pi'`；
    - 存在 `CODEX_HOME` / `CODEX_THREAD_ID` / `CODEX_SANDBOX` → `'codex'`；
    - 存在 `OPENCODE` / `OPENCODE_CONFIG` → `'opencode'`；
    - 存在 `KIMI_CODE_HOME` / `KIMI_SESSION` → `'kimi'`；
    - 存在 `CLAUDECODE` / `CLAUDE_CODE_ENTRYPOINT` → `'claude'`；
    - 否则 `null`。
- `resolveMidsceneModelConfig({ cfg = {}, env = process.env, home = HOME, source = null, model = null, family = null, existsFn = exists, readFn = readIfExists } = {})`:
  - 来源覆盖优先级：`source` 参数 > `env.SHIPGATE_MIDSCENE_SOURCE` > `cfg?.engines?.midsceneModel?.source` > `'auto'`。
  - 若指定了具体来源（非 `'auto'` 且在 `BRIDGE_SOURCES` 中），只探测该来源；若非法来源，返回 `{ ok: false, error: '未知桥接来源：...', candidatesTried: [] }`。
  - 若为 `'auto'`，按以下顺序探测，命中首个有效配置（必须同时具备非空 `modelName`、`baseUrl`、`apiKey`；`midscene-env` 若设了 `MIDSCENE_MODEL_API_KEY` + `MIDSCENE_MODEL_NAME` 也算命中）即返回：
    1. `midscene-env`：进程已有 `MIDSCENE_MODEL_API_KEY` + `MIDSCENE_MODEL_NAME`（及可选 `MIDSCENE_MODEL_BASE_URL` / `MIDSCENE_MODEL_FAMILY` / `MIDSCENE_MODEL_PROTOCOL`）；
    2. `shipgate-config`：`cfg.engines.midsceneModel` 显式配置了 `baseUrl` + `model` + (`apiKey` 或 `env[apiKeyEnv]`)；
    3. `process-env`：
       - `OPENAI_API_KEY` + `OPENAI_BASE_URL` + (`OPENAI_MODEL` || `MODEL` || `LLM_MODEL`)；
       - 或 `DEEPSEEK_API_KEY`（`baseUrl` 默认 `DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1'`，`model` 默认 `DEEPSEEK_MODEL || 'deepseek-flash'`）；
    4. 本地已安装编码智能体配置（若 `detectActiveAgentHint(env)` 命中某智能体，把该智能体**前置到第 1 位**，其余按默认序 `['pi', 'dsh', 'opencode', 'codex', 'kimi', 'claude']` 兜底）：
       - **`pi`**：读 `path.join(home, '.pi', 'agent', 'settings.json')`（`defaultProvider`, `defaultModel`）与 `path.join(home, '.pi', 'agent', 'models.json')`（`providers[provider].{ api, baseUrl, apiKey, models }`；若无 `apiKey` 回退 `auth.json`）。检查 `models` 中匹配项的 `input` 数组（含 `'image'` → `visionCapable: true`，明确不含 `'image'` → `visionCapable: false`，无声明 → `visionCapable: null`）。仅接受 OpenAI 兼容协议或未标协议的 provider（跳过 `api === 'anthropic-messages'`）。
       - **`dsh`**：读 `path.join(home, '.dsh', 'settings.yaml')` 中的 `llm-pi-ai.providers.<name>`（`baseURL`/`baseUrl`, `apiKeyEnv`, `api`, `models` 列表），从 `env[apiKeyEnv]` → `path.join(home, '.dsh', '.env')` → `path.join(home, '.dsh', '.credentials.yaml')` 的 `refs:` 中解析密钥；模型优先选显式 `defaultModel`，否则优先 `models` 中声明含 `image` 输入的首个模型，再回退首个模型。
       - **`opencode`**：读 `path.join(home, '.config', 'opencode', 'opencode.json')`（`model` 形如 `"<providerId>/<modelId>"` → 首个 `/` 前为 `providerId`，剩余为 `modelId`；取 `provider[providerId].options.{ baseURL, apiKey }`）。
       - **`codex`**：读 `path.join(home, '.codex', 'config.toml')`（顶层 `model`, `model_provider` + `[model_providers.<provider>]` 下的 `base_url`, `wire_api`, `env_key`）；密钥优先 `env[env_key]` → `env.OPENAI_API_KEY` → `path.join(home, '.codex', 'auth.json')` 中的 `OPENAI_API_KEY`。**协议保护**：仅当 `wire_api === 'responses'` 且推导出的 `modelFamily` 为 `'gpt-5'` 或 `'gpt-6'` 时设置 `protocol: 'openai-responses'`，其余省略（默认 `openai-chat`）。
       - **`kimi`**：读 `path.join(home, '.kimi-code', 'config.toml')`（顶层 `default_model` → `[models."<default_model>"]` 取 `provider`, `model` → `[providers.<provider>]` 取 `base_url`, `api_key`）。
       - **`claude`**：读 `path.join(home, '.claude', 'settings.json')`（`env.ANTHROPIC_BASE_URL`, `env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_API_KEY`, `model || env.ANTHROPIC_DEFAULT_SONNET_MODEL`）。若 `baseUrl` 主机名为 `api.anthropic.com` 则**跳过**（官方 Anthropic 接口不兼容 OpenAI Chat Completions）；若为自定义统一网关，规范化补齐 `/v1`（当路径为 `/` 或空时）并标记 `compatNote: 'openai-compat-from-claude-gateway'`。
  - 若调用方传入覆盖参数 `model` / `family`，覆盖解析结果，并在无显式 `family` 时自动调用 `inferMidsceneModelFamily(finalModel)`。
  - 返回值结构（内部含 `_apiKey` 仅供 `buildMidsceneChildEnv` 使用，另提供 `sanitizeBridgeResult(res)` 彻底剥离密钥！）：
    ```js
    {
      ok: true,
      source: 'pi',                // 命中的来源 ID
      origin: '~/.pi/agent/models.json', // 脱敏来源描述（不含真实绝对路径前缀）
      provider: 'demo-gateway',
      modelName: 'auto/deepseek-v4.1-flash',
      modelFamily: 'deepseek',     // 或 null（走默认 OpenAI 兼容适配器）
      baseUrlHost: 'gateway.example', // 仅 host[:port] 供诊断展示，不暴露路径/查询串凭据
      baseUrl: 'https://gateway.example/v1',
      protocol: null,              // 'openai-responses' 或 null
      visionCapable: true,         // true | false | null
      hasApiKey: true,
      compatNote: null,
      candidatesTried: ['midscene-env', 'shipgate-config', 'process-env', 'pi'],
      // 仅内存内部使用：
      _apiKey: '...',
    }
    ```
- `sanitizeBridgeResult(result)` → 克隆并**删除 `_apiKey`**，且若 `baseUrl` 含 `user:pass@` 凭据则脱敏，确保 JSON 与日志绝对安全。
- `buildMidsceneChildEnv({ baseEnv = process.env, bridge, browser = null })`:
  - 返回合并后的子进程 `env` 对象：
    - 写入 `MIDSCENE_MODEL_API_KEY`、`MIDSCENE_MODEL_BASE_URL`、`MIDSCENE_MODEL_NAME`；
    - 仅当 `bridge.modelFamily` 非空时写入 `MIDSCENE_MODEL_FAMILY`（若为 `null` 则确保不塞空串）；
    - 仅当 `bridge.protocol` 非空时写入 `MIDSCENE_MODEL_PROTOCOL`；
    - 若 `browser?.found && browser.path && !baseEnv.MIDSCENE_CHROME_PATH` 则自动注入 `MIDSCENE_CHROME_PATH`。

### 1.2 配置 Schema 增量（`src/lib/cfg.mjs`）

在 `DEFAULTS.engines` 中增加：
```js
    midsceneModel: {
      source: 'auto',   // 'auto' | 'midscene-env' | 'shipgate-config' | 'process-env' | 'pi' | 'dsh' | 'opencode' | 'codex' | 'kimi' | 'claude'
      baseUrl: null,
      apiKeyEnv: null,
      apiKey: null,
      model: null,
      family: null,
      protocol: null,
    },
```

### 1.3 `shipgate midscene` 桥接执行命令（`src/commands/midscene.mjs` & `src/cli.mjs`）

- **`src/cli.mjs` 两处改动**：
  1. 修复 `--version`：在 `if (!name || flags.help || name === 'help')` **之前**加入：
     ```js
     if (!name && (flags.version || flags.v)) { log.plain(VERSION); return 0; }
     if (name === '--version' || name === '-v') { log.plain(VERSION); return 0; }
     ```
     （确保 `shipgate --version`、`shipgate -v` 均输出裸版本号 `VERSION` 并退出码 `0`。）
  2. 注册 `midscene: midsceneCommand` 并做**原始参数直通**：在 `main(argv)` 开头，若 `argv[0] === 'midscene'`，不走全局 `flags.help` 劫持，直接构造 `{ cwd, cfg, flags: {}, args: [], rawArgs: argv.slice(1) }` 交给 `midsceneCommand(ctx)`！
- **`src/commands/midscene.mjs` 路由规则**：
  - `parseMidsceneArgs(rawArgs)`：在遇到第一个子命令或 `--` 之前，只消费桥接专属选项 `--from <source>`、`--model <name>`、`--family <family>`、`--json`；遇到 `--` 或子命令后，后续全部参数原样保留进 `passthrough`。
  - 支持形态：
    - `shipgate midscene` / `shipgate midscene --help` / `shipgate midscene help` → 打印 Midscene 桥接命令帮助，退出码 `0`。
    - `shipgate midscene bridge [--from <src>] [--model <m>] [--family <f>] [--json]` → 调用 `resolveMidsceneModelConfig` + `sanitizeBridgeResult`，打印桥接来源、模型、推导 family、视觉能力提示、浏览器路径（**绝不打印 API Key**）；解析成功退出码 `0`，未找到任何模型配置退出码 `3`。
    - `shipgate midscene verify [--from <src>] [--model <m>] [--family <f>]` → 桥接解析 + 检查 `which('midscene')`（缺则返回退出码 `3`）→ 用 `buildMidsceneChildEnv` 同步执行 `midscene model verify`（`stdio: 'inherit'`），返回子进程退出码。
    - `shipgate midscene cli [--from ...] <args...>` → 桥接解析（若仅 `--help`/`--version` 允许未配模型直通！）→ 同步执行 `midscene <args...>`，透传退出码。
    - `shipgate midscene web [--from ...] <args...>` 或快捷形式 `shipgate midscene <connect|act|assert|query|tabs|switch-tab|take_screenshot|close|disconnect|...> <args...>` → 桥接解析（若参数仅含 `--help`/`-h`/`--version` 允许未配模型直通！）→ 同步执行 `midscene-web <subcmd> <args...>`，透传退出码。
    - 子进程调用必须使用 `exec.mjs` 兼容的 Windows `.CMD` 执行方式（新增 `runInherited(cmd, args, opts)` 辅助函数于 `src/lib/exec.mjs`，复用 `cmdShimInvocation` + `stdio: 'inherit'`，保证 Windows 上运行 `midscene-web.CMD` / `midscene.CMD` 交互输出实时可见且参数不丢失！）。

### 1.4 全局 `puppeteer` 嵌套冲突自动自愈（`src/lib/midscene.mjs`）

在 `installMidsceneCli` 中：
- `npm i -g @midscene/web @midscene/cli --registry <registry>` 成功后，若 `midsceneBin = whichFn('midscene')` 存在，执行一次轻量冒烟 `runFn(midsceneBin, ['--version'], { timeout: 20_000, env: installEnv })`；
- 若 `!smoke.ok && /Cannot find module ['"]puppeteer['"]/i.test(smoke.stderr + smoke.stdout)`：
  - 自动执行 `runFn(npmBin, ['i', '-g', 'puppeteer', '--registry', registry], { timeout, env: installEnv })`（沿用 `PUPPETEER_SKIP_DOWNLOAD=true` 或 Chrome 镜像变量）；
  - 复跑 `runFn(midsceneBin, ['--version'], { timeout: 20_000, env: installEnv })`；
  - 返回结果附带 `healedPuppeteer: true`（未触发时为 `false`）；若自愈后仍失败，记录告警并记入 `attempts` 继续尝试下一个源或明确返回失败原因。

---

## §二 · 原子里程碑施工卡（M1 → M6）

### Milestone M1 · 模型网关自动桥接核心 (`src/lib/midscene-bridge.mjs` + `src/lib/cfg.mjs`)

1. **目标与依赖**：`depends_on: []`。实现纯离线可测的 9 源模型网关解析、活跃智能体优先、family 自动推导与严格脱敏。
2. **先写红测（TDD）**：新建 `test/midscene-bridge.test.mjs`（全用 `scratch()` from `./tmpdir.mjs`，零真实 HOME/外网依赖），覆盖 12 条用例：
   1. `inferMidsceneModelFamily`：校验 `auto/deepseek-v4.1-flash` → `'deepseek'`、`qwen3.7-plus` → `'qwen3'`、`qwen4-max` → `'qwen4'`、`doubao-seed-2-1-turbo` → `'doubao-seed'`、`gemini-3.5-flash` → `'gemini'`、`gpt-6-sol` → `'gpt-6'`、`kimi-k3` → `'kimi3'`、`mimo-v2.6-flash` → `'xiaomi-mimo'`、`glm-5v-turbo` → `'glm-v'`、未知模型 `custom-multimodal-1` → `null`；
   2. `midscene-env` 优先级最高，覆盖所有本地 agent 配置；
   3. `shipgate-config` 生效（含 `apiKeyEnv` 间接读环境变量）；
   4. `process-env` 支持 `OPENAI_API_KEY` + `OPENAI_BASE_URL` + `OPENAI_MODEL` 与 `DEEPSEEK_API_KEY`；
   5. `pi` 解析 `~/.pi/agent/settings.json` + `models.json`（含 `input: ['text','image']` → `visionCapable: true`，并跳过 `api: 'anthropic-messages'`）；
   6. `dsh` 解析 `~/.dsh/settings.yaml` + `.credentials.yaml` `refs:`（优先选含 `image` 输入的模型）；
   7. `opencode` 解析 `~/.config/opencode/opencode.json`（`model: "gw/auto/deepseek-v4.1-flash"` → `provider: "gw"`, `modelName: "auto/deepseek-v4.1-flash"`）；
   8. `codex` 解析 `~/.codex/config.toml` + `auth.json`，验证 `wire_api = "responses"` 在 DeepSeek 模型上**不**注入 `openai-responses`，在 `gpt-6-sol` 上注入 `openai-responses`；
   9. `kimi` 解析 `~/.kimi-code/config.toml` 的 `default_model` → `[models."..."]` → `[providers.<p>]`；
   10. `claude` 解析 `~/.claude/settings.json`：官方 `https://api.anthropic.com` 被跳过；自定义网关 `https://gateway.example` 自动补 `/v1` 并桥接成功；
   11. 活跃智能体优先：同时存在 `pi` 与 `codex` 配置时，注入 `CODEX_HOME` 环境变量后 `auto` 优先命中 `codex`；
   12. **零泄密断言**：`JSON.stringify(sanitizeBridgeResult(res))` 绝不包含测试密钥字符串，且 `buildMidsceneChildEnv` 正确注入 `MIDSCENE_MODEL_*`（未知 family 时键不存在）与 `MIDSCENE_CHROME_PATH`。
3. **精确修改清单**：
   - `src/lib/midscene-bridge.mjs`（新建）：按 §1.1 实现全部导出。
   - `src/lib/cfg.mjs`：按 §1.2 在 `DEFAULTS.engines` 中增加 `midsceneModel`。
4. **旧测回归**：`node --test test/midscene-bridge.test.mjs test/core.test.mjs`。
5. **验证过闸**：`node scripts/check-sensitive.mjs` + `node bin/shipgate.mjs quality --changes`。
6. **提交白名单**：`git add src/lib/midscene-bridge.mjs src/lib/cfg.mjs test/midscene-bridge.test.mjs`
   提交信息：`feat(midscene): 新增本地智能体模型网关自动桥接核心 [CHG-20261217-midscene-model-bridge]`
7. **TRAP**：测试假密钥不要用 `sk-...` 20 位以上或 `ghp_...` 格式，防止误触 `check-sensitive.mjs`；TOML/YAML 注释行与引号内 `=`/`:` 须正确处理。

---

### Milestone M2 · `shipgate midscene` 桥接命令、`doctor`/`engines` 整合、`--version` 修复与 `puppeteer` 自愈

1. **目标与依赖**：`depends_on: [M1]`。打通 CLI 桥接直调、`doctor`/`engines status` 桥接感知、`shipgate --version` 修复与 `installMidsceneCli` 的 `puppeteer` 冲突自愈。
2. **先写红测（TDD）**：
   - 新建 `test/midscene-cli.test.mjs`（全用 `scratch()` + 隔离 `HOME`/`PATH`），覆盖 7 条用例：
     1. `node bin/shipgate.mjs --version` 输出精确版本（与 `package.json` 一致，不含帮助文本），退出码 `0`；
     2. `node bin/shipgate.mjs midscene --help` 输出桥接子命令帮助，退出码 `0`；
     3. `node bin/shipgate.mjs midscene bridge --json` 在构造的模拟 `pi` HOME 下返回退出码 `0`，JSON 含 `ok: true, source: 'pi', modelFamily: 'deepseek', hasApiKey: true` 且**绝对不包含密钥明文**；
     4. `node bin/shipgate.mjs midscene bridge` 在空白 HOME 无任何网关配置时返回退出码 `3`；
     5. `parseMidsceneArgs(['--from', 'pi', 'connect', '--url', 'http://localhost:3000', '--bridge'])` 正确提取 `from: 'pi'` 且完整保留 `['connect', '--url', 'http://localhost:3000', '--bridge']` 不丢参数；
     6. `node bin/shipgate.mjs midscene web --help`（使用临时 stub `midscene-web`）透传 `--help` 给 stub 而不被 ShipGate 劫持；
     7. `node bin/shipgate.mjs doctor --json` 在有本地 `pi` 配置但无 `MIDSCENE_MODEL_*` 环境变量的模拟 HOME 中，`midsceneEnv.model.bridged === true` 且 `configured === true`（且输出不含密钥明文）。
   - 在 `test/midscene.test.mjs` 追加 2 条用例：
     - `installMidsceneCli` 在首次 `midscene --version` 报 `Cannot find module 'puppeteer'` 时自动触发 `npm i -g puppeteer --registry ...`（带 `PUPPETEER_SKIP_DOWNLOAD=true`）并复测成功，返回 `healedPuppeteer: true`；
     - `installMidsceneCli` 在 `midscene --version` 直接通过时不重复装 `puppeteer`，返回 `healedPuppeteer: false`。
3. **精确修改清单**：
   - `src/lib/exec.mjs`：新增导出 `runInherited(cmd, args = [], { timeout, cwd, env } = {})`（与 `run()` 一致处理 Windows `.cmd`/`.bat` 垫片，使用 `stdio: 'inherit'` 并返回 `{ ok, code, error }`）。
   - `src/lib/midscene.mjs`：
     - 在 `installMidsceneCli` 中按 §1.4 增加安装后 `midscene --version` 冒烟与 `puppeteer` 嵌套冲突自动自愈；
     - 扩展 `checkMidsceneModelEnv(env = process.env, { cfg = {}, home = HOME, existsFn = exists, readFn = readIfExists } = {})`：
       - 保留原有 `present`/`missing` 字段向后兼容（**关键**：当显式 4 项齐备时 `mode: 'env', configured: true`；当未显式设齐时自动调用 `resolveMidsceneModelConfig`，若桥接命中则 `configured: true, bridged: true, mode: 'bridge', bridge: sanitizeBridgeResult(resolved)`，彻底避免泄露密钥！）。
       - **旧测兼容性检查**：`test/midscene.test.mjs` 已有 `checkMidsceneModelEnv({ MIDSCENE_MODEL_API_KEY: ..., ... })` 用例！为防止测试运行在本机真实 `HOME` 时无参调用 `checkMidsceneModelEnv({})` 意外读到真实 `~/.pi` 导致旧测以为未配置却变成 `configured: true`，**必须确认 `test/midscene.test.mjs` 里空 env 测试的断言**——如果旧测调用 `checkMidsceneModelEnv({})` 期望 `configured: false`，则给 `checkMidsceneModelEnv` 保持纯环境变量检测语义，并另增 `checkMidsceneModelState({ cfg, env, home })`（综合显式 env + 桥接状态）供 `doctor` 和 `engines status` 调用！
       - **（极高杠杆防呆！）** 采用独立函数 `checkMidsceneModelState({ cfg, env, home })`，**零风险破坏任何既有 `checkMidsceneModelEnv` 单测！**
   - `src/commands/midscene.mjs`（新建）：按 §1.3 实现 `parseMidsceneArgs` 与 `midsceneCommand`。
   - `src/cli.mjs`：修复 `--version` 顺序、注册 `midscene` 原始参数直通、更新 `help()` 增加 `shipgate midscene` 桥接用法。
   - `src/commands/engines.mjs` & `src/commands/deploy.mjs`：
     - `doctor` 与 `engines status` 改调 `checkMidsceneModelState({ cfg: ctx.cfg, env: process.env })`：
       - `env` 模式 → `✔ 模型配置：已通过 MIDSCENE_MODEL_* 显式配置`；
       - `bridge` 模式 → `✔ 模型配置：自动桥接自 <source>（model=<name>，family=<family|openai-compat>）→ 用 shipgate midscene <cmd> 免配置直调`（若 `visionCapable === false` 追加提醒更换支持图像的模型）；
       - `missing` 模式 → `▲ 未检测到 MIDSCENE_MODEL_* 或本地智能体模型网关（详见 shipgate-midscene skill）`。
     - `installOrUpdateMidscene` 在 `cli.healedPuppeteer` 为 `true` 时打印 `✔ 已自动修复全局 puppeteer 嵌套冲突`。
4. **验证过闸**：
   - `node --test test/midscene-cli.test.mjs test/midscene-bridge.test.mjs test/midscene.test.mjs test/engines-cli.test.mjs test/harness-coverage.test.mjs`
   - `node scripts/check-sensitive.mjs`
   - `node bin/shipgate.mjs quality --changes`
5. **提交白名单**：`git add src/lib/exec.mjs src/lib/midscene.mjs src/commands/midscene.mjs src/cli.mjs src/commands/engines.mjs src/commands/deploy.mjs test/midscene-cli.test.mjs test/midscene.test.mjs`
   提交信息：`feat(midscene): 新增 shipgate midscene 桥接命令、修复 --version 与 puppeteer 自愈 [CHG-20261217-midscene-model-bridge]`

---

### Milestone M3 · 技能、托管区块 `v6`（≤ 7,044B）、文档与发布一致性同步

1. **目标与依赖**：`depends_on: [M2]`。让所有 16 个 harness 都知道优先用 `shipgate midscene` 自动桥接本机模型网关，不再逼用户手配 4 个环境变量；升级 `check-release-consistency.mjs` 纳入新增文件。
2. **先写红测（TDD）**：
   - 迁移 `test/inject.test.mjs`：`v5` → `v6`，新增 `assert.match(block, /shipgate midscene/)`，保留全部既有断言与 `<= 7044` 字节红线断言；
   - 更新 `test/release-consistency.test.mjs`：确认 `check-release-consistency.mjs` 检查新文件 `src/lib/midscene-bridge.mjs` 与 `src/commands/midscene.mjs` 已被 `npm pack --dry-run` 包含。
3. **精确修改清单**：
   - `templates/agents-snippet.md`：
     - `<!-- shipgate:begin v5 -->` → `<!-- shipgate:begin v6 -->`；
     - 在引擎节与「什么时候调谁」表中加入 `shipgate midscene bridge|verify|connect|act|assert`（自动桥接本机 agent 模型网关，免手配 4 个变量）；
     - 精简少量冗余字词，实测 `Buffer.byteLength(renderBlock({ version: '0.0.0', min: 80 })) <= 7044`！
   - `skills/shipgate-midscene/SKILL.md`：
     - 将「零配置自动桥接（推荐默认）」置于最前：`shipgate midscene bridge` / `shipgate midscene verify` / `shipgate midscene connect --url http://localhost:<port>` / `act` / `assert` / `query` / `take_screenshot` / `close`；
     - 说明桥接自动复用当前开发智能体（`pi` / `dsh` / `opencode` / `codex` / `kimi` / `claude` 代理网关或 `OPENAI_*`），密钥仅内存透传绝不落盘；保留手工 `MIDSCENE_MODEL_*` 作为高级覆盖说明；
     - 确保 `name.length + description.length <= 1024`。
   - `skills/shipgate/SKILL.md` 与 `skills/shipgate-install/SKILL.md`：同步 `v6` 区块版本、`shipgate midscene bridge|verify` 与 `puppeteer` 自愈说明。
   - `README.md`、`README.zh-CN.md`、`docs/ARCHITECTURE.md`、`docs/GATES.md`：同步 `v6`、零配置 `shipgate midscene` 模型网关桥接与 `src/lib/midscene-bridge.mjs` / `src/commands/midscene.mjs`。
   - `scripts/check-release-consistency.mjs`：将 `src/lib/midscene-bridge.mjs` 与 `src/commands/midscene.mjs` 加入 `REQUIRED_PACK_FILES` 列表。
4. **验证过闸**：
   - `node --test "test/*.test.mjs"`
   - `node scripts/migrate-skillpack.mjs --check`
   - `node scripts/check-release-consistency.mjs`
   - `node scripts/check-sensitive.mjs`
   - `node bin/shipgate.mjs quality .`
   - `node bin/shipgate.mjs security .`
5. **提交白名单**：`git add templates/agents-snippet.md test/inject.test.mjs skills/shipgate-midscene/SKILL.md skills/shipgate/SKILL.md skills/shipgate-install/SKILL.md README.md README.zh-CN.md docs/ARCHITECTURE.md docs/GATES.md scripts/check-release-consistency.mjs test/release-consistency.test.mjs`
   提交信息：`feat(docs): 托管区块升级 v6 并同步 shipgate midscene 自动桥接指引与发布校验 [CHG-20261217-midscene-model-bridge]`

---

### Milestone M4 · 全量过闸、发版 `0.6.1`、推 `main` + `v0.6.1` 并核验 CI & npm 正式包

1. **目标与依赖**：`depends_on: [M3]`。
2. **本地全量门禁（全部必须退出码 `0`）**：
   - `node scripts/check-sensitive.mjs` & `node scripts/check-sensitive.mjs --history`
   - `node --test "test/*.test.mjs"` + 干净空 `HOME` 隔离回归（含 `test/midscene-bridge.test.mjs`、`test/midscene-cli.test.mjs`、`test/midscene.test.mjs`、`test/harness-coverage.test.mjs`）
   - `node scripts/migrate-skillpack.mjs --check`
   - `node scripts/check-release-consistency.mjs`
   - `node bin/shipgate.mjs spec check`
   - `node bin/shipgate.mjs quality .` & `node bin/shipgate.mjs security .`
   - `npm pack --dry-run`
3. **升版、推送与监控**：
   - 改 `package.json` `"version": "0.6.0"` → `"0.6.1"`（保持 LF）；
   - `git add package.json` → `git commit -m "chore(release): ShipGate 0.6.1 — Midscene 模型网关自动桥接、--version 修复与 puppeteer 自愈 [CHG-20261217-midscene-model-bridge]"`
   - `git push origin main` → `gh run watch <ci-run-id> --exit-status`（**ci 全绿前绝不打 tag**）；
   - `git tag v0.6.1` → `git push origin v0.6.1` → `gh run watch <release-run-id> --exit-status`；
   - `npm view shipgate-cli@0.6.1 version dist.shasum --registry https://registry.npmjs.org` + 临时目录 `npm pack shipgate-cli@0.6.1` 解压核验包体后删除临时目录。

---

### Milestone M5 · 本机部署 `shipgate-cli@0.6.1` 正式版 + 真实桥接端到端验收

1. **目标与依赖**：`depends_on: [M4]`。
2. **实测命令（逐条留证，严禁泄露真实密钥/私人网关 URL）**：
   - `npm i -g shipgate-cli@0.6.1 --registry https://registry.npmjs.org`
   - `shipgate --version`（**必须精确输出 `0.6.1`，退出码 `0`**！）
   - `shipgate install --yes`（升级 15 个 harness 至 `v6` + `33/33` 技能；确认 Midscene 已就绪快速跳过、不重复安装）
   - `shipgate doctor`（退出码 `0`；引擎节显示 Midscene 模型**自动桥接就绪 `✔`**，不再报缺失环境变量告警；确认无 `RULE_BLOCK_TRUNCATED`）
   - `shipgate status --strict`（退出码 `0`）、`shipgate engines status --strict`（退出码 `0`）、`shipgate policy`（确认 `pi`/`dsh` 维持 `bypass`）
   - `(Get-Item "$HOME\.gemini\GEMINI.md").Length`（确认 `< 24,000` 字节）
   - `shipgate midscene bridge` & `shipgate midscene bridge --json`（退出码 `0`，确认自动命中本地 agent 网关、`hasApiKey: true`、推导 `modelFamily` 正确、且输出中**绝无密钥明文**）
   - `shipgate midscene web --help`（退出码 `0`，确认参数透传到 `midscene-web`）
   - `shipgate midscene verify`（执行真实连通+视觉+定位校验；如本机本地网关当前正在运行应通过；如本机网关此刻离线/未启动，如实记录脱敏后的错误原因，绝不造假绿！）

---

### Milestone M6 · 脱敏回填 `TRACEABILITY.md` 与 `evidence/`、终提交推 `main` 并核验最终 CI

1. 将 M1–M5 与全部 `AC-1`..`AC-16` 的真实实测记录（严格脱敏，无绝对盘符路径、无私人网关名/URL、无密钥）填入 `TRACEABILITY.md` 与 `evidence/M*-verification.md`。
2. 跑 `node scripts/check-sensitive.mjs`（0 命中）与 `node bin/shipgate.mjs spec check`（退出码 0）。
3. 白名单提交：`git add tasks/CHG-20261217-midscene-model-bridge/` → `git commit -m "docs(chg): 补记 0.6.1 发布与 Midscene 模型桥接本机端到端实测 [CHG-20261217-midscene-model-bridge]"` → `git push origin main`。
4. 用 `gh run watch` 确认最终 `ci.yml` 全部 `success`。

---

## §三 · 验收判据（AC-1 ~ AC-16，全部可执行）

- **AC-1** `node --test test/midscene-bridge.test.mjs` 退出码 `0`（12 条用例覆盖 9 种来源、活跃智能体优先、family 推导、协议保护与零泄密）。
- **AC-2** `node --test test/midscene-cli.test.mjs` 退出码 `0`（覆盖 `--version`、`midscene bridge`、`parseMidsceneArgs`、`midscene web --help` 透传与 `doctor` 桥接感知）。
- **AC-3** `node --test test/midscene.test.mjs` 退出码 `0`（含既有全部用例 + `puppeteer` 嵌套冲突自愈新用例）。
- **AC-4** `node --test test/inject.test.mjs` 退出码 `0`（`v6`、含 `shipgate midscene`、渲染字节 `≤ 7044`）。
- **AC-5** `node --test test/harness-coverage.test.mjs` 退出码 `0`（含 33 个 skill 格式、`DEFAULT_BLOCK_ROOM` 守门与离线沙箱回归）。
- **AC-6** `node scripts/migrate-skillpack.mjs --check` 与 `node scripts/check-release-consistency.mjs` 与 `node --test test/release-consistency.test.mjs` 退出码均为 `0`。
- **AC-7** `node --test "test/*.test.mjs"` 退出码 `0`（0 fail），且干净空 `HOME` 隔离回归退出码 `0`。
- **AC-8** `node scripts/check-sensitive.mjs` 与 `node scripts/check-sensitive.mjs --history` 退出码 `0`（0 命中）。
- **AC-9** `node bin/shipgate.mjs spec check`、`quality .`（score ≥ 80，0 error）、`security .`（0 error）退出码均为 `0`。
- **AC-10** GitHub Actions `ci.yml`（`0.6.1` on `main`）Node 20/22/24 + `quality` 全 `success`。
- **AC-11** GitHub Actions `release.yml`（`v0.6.1`）全 `success`，`npm view shipgate-cli@0.6.1 version --registry https://registry.npmjs.org` 输出 `0.6.1`，tarball 含 `midscene-bridge.mjs` 与 `commands/midscene.mjs`。
- **AC-12** 本机安装 `shipgate-cli@0.6.1` 后 `shipgate --version` 精确输出 `0.6.1`（退出码 `0`）。
- **AC-13** 本机 `shipgate install --yes` 后，`shipgate doctor`、`shipgate status --strict`、`shipgate engines status --strict` 全为退出码 `0`，15 harness 全部 `v6` + `33/33`，`GEMINI.md` `< 24,000B`，`pi`/`dsh` 保持 `bypass`。
- **AC-14** 本机 `shipgate doctor` 与 `shipgate midscene bridge --json` 显示自动桥接就绪（`ok: true, hasApiKey: true`）且输出中 0 密钥明文。
- **AC-15** 本机 `shipgate midscene web --help` 退出码 `0`；执行 `shipgate midscene verify` 并如实记录实测输出。
- **AC-16** `TRACEABILITY.md` 全量实测回填、脱敏 0 命中、推送后最终 `ci.yml` 全绿。

---

## §四 · 回滚策略

- 代码层按 M1–M3 逆序 `git revert`；npm 层必要时将 `latest` 指回 `0.6.0` 或发 `0.6.2`；本机可随时 `npm i -g shipgate-cli@0.6.0` 并 `shipgate rollback <id>`。
