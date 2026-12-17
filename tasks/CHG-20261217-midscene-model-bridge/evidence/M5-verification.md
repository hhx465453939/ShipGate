# M5 验证证据 — 本机部署 `shipgate-cli@0.6.1` 正式版 + 真实桥接端到端验收

- 日期：2026-12-17
- 机器环境（脱敏）：Windows，Node v24.22.1，npm 11.18.0；`~` 代表用户主目录
- 交付包：`shipgate-cli@0.6.1`（npm 正式包，shasum 见 `evidence/M4-verification.md`）

## 1. 全局安装与版本

- `npm i -g shipgate-cli@0.6.1 --registry https://registry.npmjs.org` → `EXIT=0`（changed 1 package）
- `shipgate --version` → 精确输出 `0.6.1`，`EXIT=0`（帮助文本不再出现；`-v` 同样输出 `0.6.1`）
- `shipgate -v` → `0.6.1`，`EXIT=0`

## 2. 全量 harness 刷新（`shipgate install --yes`）

- `shipgate install --yes` → `EXIT=0`：
  - 15 个已探测受管 harness 全部刷新：注入区块 `v6`、33/33 skills（qwen 仅注入区块，workbuddy 仅 skills）、commands/agents 同步；`policy` 同步到 pi / dsh（`bypass`，0 条受保护）。
  - 引擎节：`aislop 0.23.0`、`midscene 1.20.1`、`cbh` 已就绪；Midscene 已就绪快速跳过（`6 个官方技能，midscene-web / midscene CLI 均在 PATH`），不重复克隆/安装。

## 3. 体检、门禁与策略

| 命令 | 退出码 | 关键结果（脱敏） |
|---|---|---|
| `shipgate doctor` | `0` | ShipGate 0.6.1 · Node v24.22.1 · 33 个可分发 skill；15 个受管 harness 产物与 manifest 一致（`v6` 区块、33/33 skills）；`aislop 0.23.0`、`midscene 1.20.1`、`cbh`；`midscene-skills` 6 个技能；**`✔ Midscene 模型配置：自动桥接自 dsh（family=deepseek）→ 用 shipgate midscene <cmd> 免配置直调`**（不再报环境变量缺失告警）；Node 兼容；本机 Chrome 已探测；Midscene 技能库上游已是最新 |
| `shipgate status --strict` | `0` | 15 个 harness 的产物与 manifest 一致 |
| `shipgate engines status --strict` | `0` | `aislop [必选] 0.23.0`、`midscene [必选] 1.20.1`；本地技能库 6 个技能；`✔ 模型配置：自动桥接自 dsh（family=deepseek）→ 用 shipgate midscene <cmd> 免配置直调`；`必选引擎严格门禁通过` |
| `shipgate policy` | `0` | 策略真源 `bypass`（不过期）· 受保护工作区 0 条；`pi` 与 `dsh` 的 `enforce-rules` 均 `installed / bypass / 0`（既有策略未受破坏） |
| `(Get-Item "$HOME\.gemini\GEMINI.md").Length` | — | `22,995` 字节（< 24,000），含 `v6` 托管区块，无 `RULE_BLOCK_TRUNCATED` |

## 4. `shipgate midscene` 端到端实测

| 检查 | 结果 |
|---|---|
| `shipgate midscene bridge` | `EXIT=0`；显示来源 `dsh`、`family=deepseek`、协议默认 `openai-chat`、图像输入支持视觉、`密钥：已在内存中解析（绝不落盘、绝不打印）` |
| `shipgate midscene bridge --json` | `EXIT=0`；JSON 字段 `ok: true`、`source: 'dsh'`、`modelFamily: 'deepseek'`、`hasApiKey: true`；顶层字段不含 `_apiKey` 与 `apiKey`，stdout/stderr 无密钥明文；`candidatesTried = midscene-env, shipgate-config, process-env, dsh` |
| `shipgate midscene web --help` | `EXIT=0`；透传输出 `midscene-web v1.20.1` 的 Usage / Commands（未被 ShipGate 帮助劫持） |
| `shipgate midscene cli --version` | `EXIT=0`；输出 `1.20.1` |
| `shipgate midscene verify` | `EXIT=0`；实际执行 4 项真实检查（调用本机已桥接网关，端点与密钥不出现在本证据）：`planning` Text response **PASS**（1 次请求，1164ms）、`insight` Image understanding **PASS**（1 次请求，5507ms）、`locate` AI locate **PASS**（1 次请求，2565ms）、`default` Text response **PASS**（1 次请求，1315ms）；`Requests sent: 4. Checks: 4 passed, 0 failed.` → `✅ Model verify passed.` |

> 脱敏说明：本证据与 `TRACEABILITY.md` 未记录任何网关提供商名、本地端点/端口、模型私有名、盘符路径或密钥明文；`bridge --json` 原始输出未被复制入库。
