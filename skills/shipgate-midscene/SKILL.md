---
name: shipgate-midscene
description: Midscene 视觉 E2E 与前后端联调路由入口。用户要验收页面交互、真实浏览器 UI 冒烟、复现前端缺陷或用视觉断言验证全栈闭环时使用；也覆盖 Midscene 必选引擎部署、本地网络探测与模型环境变量配置。优先按需读取本地 midscene-skills 的 browser 技能，通过 midscene-web / midscene 执行并回报实测证据。
---

# shipgate-midscene — Midscene 前后端联调与视觉 E2E

## 上游与路线（不用 MCP）

- 主项目：https://github.com/web-infra-dev/midscene
- 官方 Agent Skills：https://github.com/web-infra-dev/midscene-skills
- **Midscene ≥1.10 已下线 MCP**：不要再安装或调用 `@midscene/mcp` / `@midscene/web-bridge-mcp`，统一走官方 **Skills + CLI**（`midscene-web` / `midscene`）。

## 一键部署与本地网络探测

```bash
shipgate engines probe                 # 先测本地网络：GitHub / npm / PyPI 直连 vs 国内镜像
shipgate engines status --strict       # 必选引擎硬门禁（缺 aislop 或 midscene 返回 3）
shipgate engines install midscene      # 托管克隆 midscene-skills + 安装 @midscene/web 与 @midscene/cli
shipgate engines update midscene       # 更新官方技能库与 CLI
```

`shipgate install --yes` 默认自动部署 Midscene（已就绪则快速跳过；离线会告警但给出补装命令）。可用 `--skip-midscene` 或 `SHIPGATE_SKIP_MIDSCENE=1` 显式跳过。

## 本地托管官方技能（按需读取）

路径：`~/.config/shipgate/engines/midscene-skills/skills/`，含 6 个官方技能：

| 技能 | 用途 |
|---|---|
| `browser` | 桌面 Web 真浏览器操作与断言（**前后端联调优先按需读取 `browser/SKILL.md`**） |
| `vitest-midscene-e2e` | Vitest 中的视觉 E2E 测试 |
| `computer-automation` | 桌面端自动化 |
| `android-automation` | Android 自动化 |
| `ios-automation` | iOS 自动化 |
| `harmony-automation` | HarmonyOS 自动化 |

每次执行前先读对应技能的 `SKILL.md`，不要凭记忆猜命令参数。

## 模型环境变量（密钥绝不入仓）

在 shell 或本机环境里配置以下 4 个变量（真实密钥只放本机环境或未入仓的 `.env`，绝不提交仓库）：

| 变量 | 示例 / 说明 |
|---|---|
| `MIDSCENE_MODEL_API_KEY` | 你的模型密钥（不要写进仓库，不要在日志或回答中回显） |
| `MIDSCENE_MODEL_NAME` | `deepseek-flash` |
| `MIDSCENE_MODEL_BASE_URL` | 你的 DeepSeek 兼容网关地址 |
| `MIDSCENE_MODEL_FAMILY` | `deepseek` |

Windows PowerShell 使用 `$env:MIDSCENE_MODEL_API_KEY` 等环境变量语法。`.env` 必须写入 `.gitignore`。

## 前后端联调标准闭环

1. 启动前后端服务，确认页面 URL 可访问；
2. `midscene-web connect --url http://localhost:<port>`（或 `--cdp` / `--bridge` 接入已有浏览器）；
3. 依次执行 `act`（操作）、`assert`（视觉/文本断言）、`query`（提取信息）、`take_screenshot`（截图留证）；
4. `close` 释放连接，检查并清理 `midscene_run/` 产物（不要提交进仓库）；
5. 汇报实测证据：截图路径、断言结果、失败时的页面状态与复现步骤。

## 官方执行铁律

- 命令**同步逐条执行**，不要并发乱跑；
- **严禁后台运行 `midscene-web`**（连接与断言必须可见、可复现）；
- 每次操作完成后必须回报截图与断言实测证据，不得只写「编译通过」冒充 UI 验收。
