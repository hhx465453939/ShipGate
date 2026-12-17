# PRD — Midscene 模型网关自动桥接层与 0.6.1 自愈修复

- **变更编号**：`CHG-20261217-midscene-model-bridge`
- **版本**：`v1`
- **日期**：`2026-12-17`

---

## 一、问题陈述

`shipgate-cli@0.6.0` 已成功把 Midscene 作为必选前后端联调引擎嵌入 ShipGate 并完成了本机端到端部署，但实测暴露出三个高摩擦体验问题：

1. **模型配置重复折腾**：开发者机器上的编码智能体（`pi` / `dsh` / `codex` / `opencode` / `kimi` / `claude` 等）早已配好支持原生多模态的模型网关，但 Midscene 要求单独手工配置 `MIDSCENE_MODEL_API_KEY`、`MIDSCENE_MODEL_BASE_URL`、`MIDSCENE_MODEL_NAME`、`MIDSCENE_MODEL_FAMILY` 四个环境变量，`shipgate doctor` 因此持续报缺失告警，开箱体验未真正闭环。
2. **全局 npm `puppeteer` 嵌套冲突**：在已装其他全局 puppeteer MCP/CLI 包的机器上，`npm i -g @midscene/web @midscene/cli` 后运行 `midscene --version` 会报 `Cannot find module 'puppeteer'`，需要手工补装一次 `puppeteer`。
3. **`shipgate --version` 输出不符合直觉**：`shipgate -v` 输出 `0.6.0`，但 `shipgate --version` 打印了整页帮助文本。

---

## 二、目标（Goals）与非目标（Non-Goals）

### Goals

- **G1 · 本地智能体模型网关自动桥接**：ShipGate 提供零依赖桥接层，自动按「显式 `MIDSCENE_MODEL_*` → ShipGate 配置 → 当前 shell 环境变量 → 当前活跃智能体优先 + 本地多智能体配置自动发现（`pi`/`dsh`/`opencode`/`codex`/`kimi`/`claude` 非官方代理网关）」解析出 Midscene 所需的网关地址、密钥、模型名与自动推导的 `MIDSCENE_MODEL_FAMILY`（未知模型安全省略，走 Midscene 默认 OpenAI 兼容适配器）。
- **G2 · 零配置直调命令 `shipgate midscene`**：新增 `shipgate midscene bridge`（诊断不泄密）、`shipgate midscene verify`（直调 `midscene model verify` 验通文本+视觉+定位）、`shipgate midscene web/cli/<subcmd>`（内存注入桥接环境变量与本机 Chrome 路径并同步透传所有参数）。
- **G3 · `doctor` 与 `engines status` 感知桥接就绪**：当桥接成功解析出本地智能体网关时，不再报“模型环境变量缺失”告警，而是明确展示 `✔ 自动桥接自 <source>（model=...，family=...）`，且绝不回显密钥。
- **G4 · 修复两个 0.6.0 实测小问题**：修好 `shipgate --version` 直接输出裸版本号，并在 `installMidsceneCli` 增加 `puppeteer` 嵌套冲突自动自愈。
- **G5 · 0.6.1 完整发布与本机端到端验收**：全量过闸、CI/Release 绿灯发上 npm `0.6.1`，本机升级至 `0.6.1` 并完成 `shipgate --version`、`shipgate doctor`、`shipgate midscene bridge` 与 `shipgate midscene verify` 实测留证。

### Non-Goals

- 不把解析出的 API Key 写入任何 `.env`、配置文件或终端日志（仅内存注入子进程）。
- 不新增任何运行时 npm 依赖。
- 不硬编码任何私人网关厂商名称或私有地址。
- 不修改 `assets/gates/` 硬门控或 `src/loop/` 续航引擎。

---

## 三、用户故事（User Stories）

- **US-1（零配置复用开发模型）**：作为已配置好本地编码智能体模型网关的开发者，我希望运行 `shipgate midscene connect --url http://localhost:3000` 或 `shipgate midscene verify` 时，ShipGate 自动使用我当前开发智能体的模型与网关，无需重复配置 4 个 `MIDSCENE_MODEL_*` 变量。
- **US-2（可控覆盖与零泄密诊断）**：作为开发者，我希望能用 `shipgate midscene bridge [--from pi|codex|opencode|dsh|kimi|claude] [--model <name>] [--json]` 确认桥接来源与推导出的 `family`，且保证 API Key 永不打印泄露。
- **US-3（健康体检一键绿）**：作为部署完 ShipGate 的用户，我希望 `shipgate doctor` 和 `shipgate engines status` 在探测到可自动桥接的本地网关时显示 `✔`，而不是误报缺失告警。
- **US-4（安装自愈与精准版本查询）**：作为在已有全局 npm 包的机器上部署 ShipGate 的用户，我希望 `shipgate engines install midscene` 自动自愈 `puppeteer` 嵌套解析冲突，且 `shipgate --version` 直接输出 `0.6.1`。

---

## 四、DoR & DoD

- **DoR**：`DIAGNOSIS-REPORT.md` / `CHANGE.md` / `PRD.md` / `SPEC.md` / `TRACEABILITY.md` / `AGENT-RUNBOOK.md` 齐全，SPEC 经用户批准后 `node bin/shipgate.mjs spec check` 退出码 `0`。
- **DoD**：M1–M6 全部落地，新旧单测、敏感扫描、技能包体检、发布一致性检查、质量闸、安全闸与 GitHub Actions `ci`/`release` 全绿，`shipgate-cli@0.6.1` 发布到 npm 并在本机完成端到端实测与 `TRACEABILITY.md` 回填。
