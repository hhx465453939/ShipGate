# PRD — 引擎整合闭环、高智能体适配升级与品牌化产品页

- change_id: `CHG-20261204-engine-harness-security-overhaul`
- 状态: APPROVED（用户于 2026-12-04 确认全部改造方向与 CLI/目录决策，授权立项并一次性落地）
- 作者: maintainer + coding agent

## 1. 问题与背景

对首版 PRD（`CHG-20261126-shipgate-bootstrap`）与当前 0.3.0 实现做实测审计后，发现四类真实缺口：

1. **高智能体适配不完整**：
   - **Antigravity** 路径已统一在 `~/.gemini/antigravity/`（`global_skills/`、`global_workflows/`）与 `~/.gemini/GEMINI.md`，但 ShipGate 仍写成 `~/.antigravity` + `~/.gemini/antigravity/skills` + `inject: null`，导致高频使用的 Antigravity 探测失败且无注入。
   - **ZCode** 已是主力高频编码智能体，原生支持 `~/.zcode/AGENTS.md`、`~/.zcode/skills/`、`~/.zcode/commands/`，但仍被硬编码排除在外。
   - **Codex / Antigravity / ZCode** 均属高智能体，策略明确为「skills + 注入文档（及 commands/workflows）的软接入」，不建进程级硬门控。
2. **`aislop` 整合还差最后 10%**：
   - `shipgate quality` 只做全仓扫描，缺少 `--changes`、`--staged`、`--base` 增量模式，大仓库提交前反馈慢。
   - `shipgate install --hooks` 只覆盖 `claude / codex / cursor / gemini`，漏掉了 `pi`、`antigravity`，且 `dsh`（与 `pi` 同构的硬门控 harness）缺少原生 `aislop` per-edit 钩子插件。
3. **安全闸与 `Claude-BugHunter` 整合未达实战水准**：
   - 日常开发提交前没有真正运行的本地代码安全审计（`shipgate security` 不带 `--scope` 只会直接退出码 2 拒绝，日常开发几乎零触发）。
   - 外打渗透专项模式下，`cbh` 只是次要 CLI，85 个 `hunt-*` skill 和 681 个披露模式库本机未与 ShipGate 打通，且缺少国内 GitHub 镜像 fallback、PyPI 镜像 fallback、上游更新提醒与 Agent-First 的稳健安装/更新通路。
4. **公开产品页与品牌定位滞后**：
   - 现有 `README.md` 仅有中文、偏工程笔记，缺少英文主产品页与中文对照页（`README.md` + `README.zh-CN.md`），尚未形成开源项目级品牌呈现。

## 2. 产品目标

1. **高智能体软接入齐备**：Antigravity（统一 `.gemini/antigravity` 路径）、ZCode、Codex 全纳入并保持零硬门控；`pi` / `dsh` 的 `bypass` 策略保持用户设定不动。
2. **`aislop` 能力闭环**：补齐 `quality` 增量扫描（`--changes` / `--staged` / `--base`）和全量 `--hooks`（含 `pi`、`antigravity`、以及自带 `dsh` 插件）。
3. **安全闸双模式落地**：
   - **默认本地静态安全审计**（`shipgate security [dir]`）：绝不发外网包，整合内置敏感/密钥扫描 + `aislop` `security/*` 规则 + 本地依赖/SAST 工具检测，可进入 `shipgate loop` DoD 闭环。
   - **外打渗透专项模式**（`--scope <file>` 或 `--pentest --scope <file>`）：守住「无书面 scope 拒绝（exit 2）、永不自动发包」红线；通过 `shipgate engines` 提供国内 GitHub 镜像 fallback + PyPI fallback 的稳健预装与更新，把 `Claude-BugHunter` 源码托管到本机 ShipGate 目录（兼容已有 `~/.local/src/Claude-BugHunter`），在注入区块与 skill 中指明上游仓库链接、本机 85 个 `hunt-*` skill 路径与上游更新提示。
4. **品牌化双语 README**：英文 `README.md` 作为默认主页，顶部链接中文 `README.zh-CN.md`，并准备后续 Logo/Banner 落点与文生图提示词。

## 3. 非目标

- ❌ 不把 85 个第三方 `hunt-*` skill 复制进 ShipGate 公开 git 仓库（继续坚持不 fork，按本机预装源码目录管理）。
- ❌ 不给 Antigravity / Codex / ZCode / Claude 等高智能体增加进程级硬门控。
- ❌ 不修改用户手动设置的 `pi` / `dsh` `bypass` 模式。
- ❌ 不把外打渗透模式挂到任何自动钩子上。

## 4. 成功判据

1. `antigravity` 探测 `~/.gemini/antigravity`，分发 `global_skills`、`global_workflows`、`~/.gemini/GEMINI.md`；`zcode` 作为内置软约束 harness 分发 `skills`、`commands`、`~/.zcode/AGENTS.md`。
2. `shipgate quality --changes` / `--staged` / `--base` 正常透传并返回范围信息；`shipgate install --hooks` 覆盖 `pi`、`antigravity` 与 `dsh`（自带 dsh `aislop-hook` 扩展）。
3. `shipgate security` 默认执行本地静态安全扫描，发现明文密钥或高危安全规则返回 exit 1；`shipgate security --pentest` 无 `--scope` 返回 exit 2；传合法 `--scope` 返回本机 `Claude-BugHunter` 源码与 85 个 `hunt-*` skill 路径、外打工具体检及上游更新状态。
4. `shipgate engines status|install|update` 支持 `cbh`（含国内 GitHub 镜像 fallback 与 PyPI fallback、失败不留坏目录）与上游更新检查（每日一次、离线不抛栈）。
5. 英文 `README.md` 与中文 `README.zh-CN.md` 齐备、互链清晰、零敏感信息泄露，`node --test` / `migrate-skillpack --check` / `check-sensitive` / `spec check` 全绿。
