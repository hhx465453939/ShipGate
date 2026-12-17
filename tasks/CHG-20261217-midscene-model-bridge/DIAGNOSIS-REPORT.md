# 独立深度探查与纠偏报告 — Midscene 模型网关自动桥接层与 0.6.1 自愈修复

- **对应变更**：`CHG-20261217-midscene-model-bridge`
- **基线提交**：`841f20a`（`shipgate-cli@0.6.0`）
- **探查方式**：0.6.0 独立防假绿终审 + `Midscene v1.20.1` 模型适配层源码查证 + 本机多 Agent 配置 Schema 脱敏探查

---

## 一、0.6.0 独立终审实测核对

| 核查项 | 实测结果 |
|---|---|
| `node --test "test/*.test.mjs"` | `216 tests / 212 pass / 0 fail / 4 skipped` |
| `node scripts/check-release-consistency.mjs` | 通过（技能目录 33 个、区块余量达标、CI/Release 对齐） |
| `node scripts/check-sensitive.mjs` | `302 files，0 命中` |
| `shipgate doctor` / `shipgate engines status --strict` | 退出码均为 `0`；15 个受管 harness 全部 `33/33` + `v5`；`pi`/`dsh` 保持 `bypass`；Antigravity 规则文件 `22,936B < 24,000B` |

---

## 二、0.6.1 核心探查发现与纠偏表

| 类别 | 发现项 | 实测真相（一手源码与环境证据） | 对本 CHG 的工程约束 |
|---|---|---|---|
| **实锤成立** | Midscene 原生支持省略 `MIDSCENE_MODEL_FAMILY` | `Midscene` 源码 `packages/core/src/ai-model/models/default.ts` 明确注释：`Users may omit modelFamily when using an OpenAI-compatible endpoint`，未传 family 时自动落到 `defaultOpenAICompatibleAdapterConfig` | 桥接层先按 Midscene 官方 25 个 `TModelFamily` 规则自动推导（先剥离 `auto/`、`provider/` 等网关前缀）；未命中已知家族时**省略** `MIDSCENE_MODEL_FAMILY`，绝不乱填非法值 |
| **实锤成立** | `@midscene/cli` 已内置 `midscene model verify` | `midscene --help` 显示内置子命令 `midscene model verify`，一次测通 `planning`（文本）+ `insight`（图像理解）+ `locate`（视觉定位） | `shipgate midscene verify` 直接通过内存桥接环境变量调用 `midscene model verify`，零重复造轮子 |
| **隐藏更深根因 #1** | Midscene 仅支持 OpenAI 协议，且 `openai-responses` 仅限 `gpt-5`/`gpt-6` | `Midscene` 文档与 `packages/core/src/ai-model/service-caller/call-ai.ts` 规定：默认 `openai-chat`；非 GPT-5/6 设 `openai-responses` 会直接报错；且不支持原生 Anthropic `/v1/messages` | 1) 从 Codex 读到 `wire_api = "responses"` 时，仅当推导 family 为 `gpt-5`/`gpt-6` 才透传 `MIDSCENE_MODEL_PROTOCOL=openai-responses`，其余一律走默认 `openai-chat`；2) 从 `~/.claude/settings.json` 桥接时，遇到官方 `api.anthropic.com` 自动跳过，仅把自定义统一网关地址作为低优先级 OpenAI 兼容兜底 |
| **隐藏更深根因 #2** | `src/cli.mjs` 的 `parseArgs` 会劫持透传给 `midscene-web` 的 `--url` / `--help` 参数 | `main(argv)` 先调 `parseArgs(argv)` 并判定 `if (!name \|\| flags.help) return help()`；若直接透传 `shipgate midscene connect --url http://...` 或 `shipgate midscene web --help`，参数会被截走或打印 ShipGate 帮助 | 在 `src/cli.mjs` 中为 `midscene` 透传原始 `rawArgs = argv.slice(1)`，且仅当 `rawArgs.length === 0` 或首个参数为 `--help`/`-h`/`help` 时打印 `shipgate midscene` 帮助；子命令后所有参数原样交给 `midscene-web` / `midscene` |
| **隐藏更深根因 #3** | `shipgate --version` 打印帮助而非 `0.6.0` | `src/cli.mjs` 中 `parseArgs` 把 `--version` 收入 `flags.version = true` 导致 `args` 为空、`name = undefined`，先命中的 `if (!name)` 返回了 `help()` | 在 `if (!name ...)` 之前判定 `if (flags.version \|\| name === '--version' \|\| name === '-v')` 直接输出裸版本号 |
| **隐藏更深根因 #4** | 全局 npm `puppeteer` 嵌套冲突导致 `midscene --version` 失败 | 若目标机已装其他依赖旧版 `puppeteer` 的全局包，`npm i -g @midscene/web @midscene/cli` 会把 `puppeteer` 嵌套在 `@midscene/cli/node_modules`，`@midscene/web` 解析不到而报 `Cannot find module 'puppeteer'` | `installMidsceneCli` 安装完成后执行轻量冒烟 `midscene --version`；若输出匹配 `Cannot find module ['"]puppeteer['"]`，自动以已命中 `registry` + 浏览器下载保护执行 `npm i -g puppeteer` 自愈并复测 |
| **隐藏更深根因 #5** | 托管区块 `v5` 已占 `6,909B`，距离 `7,044B` 红线仅剩 `135B` | `DEFAULT_BLOCK_ROOM = 7300`，`harness-coverage.test.mjs` 要求 `blockBytes + 256 <= 7300` | 升级 `templates/agents-snippet.md` 至 `v6` 加入 `shipgate midscene` 自动桥接入口时，同步精简少量冗余文字，确保渲染体积 **≤ 7,044 字节**（目标 `≤ 6,960B`） |

---

## 三、主流本地编码智能体模型网关配置 Schema 汇总（完全通用、零私有名词）

| 优先级 | 来源 ID | 配置文件 / 环境变量 | 读取字段 |
|---|---|---|---|
| 1 | `midscene-env` | 进程环境变量 | `MIDSCENE_MODEL_API_KEY`、`MIDSCENE_MODEL_NAME`、`MIDSCENE_MODEL_BASE_URL`、`MIDSCENE_MODEL_FAMILY`、`MIDSCENE_MODEL_PROTOCOL` |
| 2 | `shipgate-config` | `~/.config/shipgate/config.json` / `.shipgate/config.json` | `engines.midsceneModel.{ baseUrl, apiKey, apiKeyEnv, model, family, protocol }` |
| 3 | `process-env` | 进程环境变量 | `OPENAI_API_KEY` + `OPENAI_BASE_URL` + (`OPENAI_MODEL` / `MODEL`)；或 `DEEPSEEK_API_KEY` (+ `DEEPSEEK_BASE_URL` / `DEEPSEEK_MODEL`) |
| 4 | `pi` | `~/.pi/agent/settings.json` + `~/.pi/agent/models.json` (+ `auth.json`) | `defaultProvider`、`defaultModel` → `providers[p].{ api, baseUrl, apiKey, models[].input }` |
| 5 | `dsh` | `~/.dsh/settings.yaml` + `~/.dsh/.env` + `~/.dsh/.credentials.yaml` | `llm-pi-ai.providers.<p>.{ baseURL, apiKeyEnv, api, models[] }` + `refs.<apiKeyEnv>` / `.env` / `process.env` |
| 6 | `opencode` | `~/.config/opencode/opencode.json` | `model`（`<provider>/<modelId>`）→ `provider[p].options.{ baseURL, apiKey }` |
| 7 | `codex` | `~/.codex/config.toml` + `~/.codex/auth.json` | `model`、`model_provider`、`[model_providers.<p>].{ base_url, wire_api, env_key }` + `auth.json.OPENAI_API_KEY` |
| 8 | `kimi` | `~/.kimi-code/config.toml` | `default_model` → `[models."<name>"].{ provider, model }` → `[providers.<p>].{ base_url, api_key }` |
| 9 | `claude` | `~/.claude/settings.json` | 仅当 `env.ANTHROPIC_BASE_URL` 非官方 `api.anthropic.com` 时作为统一网关兜底：`ANTHROPIC_BASE_URL` + `ANTHROPIC_AUTH_TOKEN`/`ANTHROPIC_API_KEY` + `model` |

**活跃智能体优先规则**：若当前进程环境带有已知智能体标记（如 `DSH_*`、`PI_*`、`CODEX_*`、`OPENCODE*`、`KIMI_*`、`CLAUDECODE`/`CLAUDE_*`），`auto` 模式优先尝试该智能体对应的配置源，再依次兜底其余本地源，从而实现「哪个智能体在干活，Midscene 就默认跟哪个智能体的模型网关保持一致」。
