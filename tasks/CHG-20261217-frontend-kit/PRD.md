# PRD — 前端参考库作为 ShipGate 可选部署

- **变更编号**：`CHG-20261217-frontend-kit`
- **版本**：`v1`（APPROVED：用户 /ai-spec 指令批准开发、发布并在本机部署）
- **日期**：`2026-12-17`
- **参考文档**：`frontend-motion-libs-evaluation-20261217.md`（前端动效与组件库选型评估报告）

---

## 一、问题陈述

ShipGate 已通过 `Midscene`、`aislop`、`Claude-BugHunter` 等引擎管理机制把“可执行工具”纳入全局部署，但前端开发所需的**参考资产**仍然散落在外部文档与笔记里：

1. 团队要做出有“大厂感”的前端页面（尤其视频项目的官网、预览页、交互界面），需要 `shadcn/ui`、`Magic UI`、`Motion`、`Lenis` 等组件的真实源码与用法参考，当前只能临时去 GitHub 翻仓库。
2. 评估报告已给出选型矩阵、协议红线、动效咒语与灵感/素材库链接，但没有变成任何 agent 能路由到的本地可读资产。
3. 直接把这些仓库源码拷进 ShipGate 或业务仓库会违反多项硬约束：仓库体积失控、许可边界不清、上游迭代难同步、且业务仓库（视频项目）不应承载全局参考库。
4. 需要一个**可选部署**：不装不影响 ShipGate 原有安装，部署时按需拉取，遵守 MIT 白名单，其余素材只做开发链接。

---

## 二、目标（Goals）与非目标（Non-Goals）

### Goals

- **G1 · 可选前端参考库目录与部署**：ShipGate 内置一份受控前端参考库清单（按报告分层：组件底座、动效引擎、灵感/素材）。部署时对 **MIT 白名单**仓库做浅克隆到 `~/.config/shipgate/kits/frontend/<lib>/`，复用 `network.mjs` 的 GitHub 国内镜像 fallback、原子落盘、脏目录拒绝覆盖与更新能力；生成 `INDEX.md` 索引。
- **G2 · 可选部署入口与状态**：提供独立命令 `shipgate kits status|install|update` 与 `shipgate install --with-frontend-kit` 开关。**不进入 `install --yes` 默认路径**，不参与 `engines status --strict` 必选门禁；安装失败不阻断 harness 分发。`doctor` 展示可选库状态与安装命令。
- **G3 · 素材库做开发链接**：GSAP（自定义免费许可）、Aceternity UI（无公开仓库/禁模板转售）、three.js（超大仓）、Semi Design（自定义许可）、CSS-Inspiration、Codrops、CodePen、Awwwards、godly.website、lottiefiles、threejs-journey、magic-mcp 等只作为**开发链接**登记在路由 skill 的素材参考与托管目录 `INDEX.md` 中，绝不克隆源码。
- **G4 · 路由 skill（视频项目为路由定位）**：新增随包 skill `shipgate-frontend-kit`：内含选型矩阵、协议红线、万能动效咒语与素材库开发链接；触发词覆盖“视频项目前端 / 官网 / 产品页 / UI 动效选型 / 高级感页面 / 组件库参考”；只做路由与按需读取指引，不写死视频项目仓库路径。
- **G5 · 0.7.0 发布与本机部署**：技能数 33→34、托管区块 v7、同步文档与发布一致性校验；修复 Windows CRLF 下本机区块字节校验误报基线；全量过闸并发布 `shipgate-cli@0.7.0`（CI/release 全绿）；本机升级 0.7.0、执行可选前端参考库部署并跑 `install --yes` 全局同步，留实测证据。

### Non-Goals

- 不把任何第三方前端源码或素材文件提交进 ShipGate 仓库。
- 不提供前端项目的运行时依赖安装、构建或脚手架（只提供参考源码 + 路由）。
- 不修改 `install --yes` 默认行为、四道闸判据、硬门控、Midscene/cbh 引擎逻辑。
- 不修改视频项目业务仓库内容，不向其写入参考库源码。
- 不执行克隆下来的任何脚本、构建或依赖安装。
- 不改变 `commands/` 既有 24 个 slash command 与 `agents/` 既有 2 个 subagent 数量（新增路由 skill 即可）。

---

## 三、用户故事（User Stories）

- **US-1（一键可选部署前端参考库）**：作为开发者，我希望运行 `shipgate kits install frontend`（或 `shipgate install --with-frontend-kit`）时，ShipGate 在部署阶段自动把 MIT 白名单内的组件/动效仓浅克隆到本机托管目录，并在镜像源失败时自动 fallback，失败时给出明确原因和重试命令。
- **US-2（素材与受限资源用链接而非源码）**：作为开发者，我希望 GSAP、Aceternity、three.js、灵感站等资源以开发链接的形式列在路由 skill 和 INDEX 里，不拉源码、不踩许可红线。
- **US-3（agent 在视频项目前端开发时自动路由）**：作为在视频项目里做前端页面/UI 的 agent，我希望命中 `shipgate-frontend-kit` 时能按需读取本地托管源码与选型/咒语/素材链接，不需要把整库塞进上下文，也不把库放错到视频项目仓库里。
- **US-4（不装/离线不影响原有部署）**：作为已有 ShipGate 部署的用户，我希望可选前端参考库未安装、离线或克隆部分失败时，`shipgate install --yes`、`doctor`、`engines status --strict` 继续正常工作且退出码语义不变。
- **US-5（0.7.0 干净发布与本机验收）**：作为维护者，我希望本次变更升版为 0.7.0 并通过 CI/release 发布到 npm，本机完成 0.7.0 升级、可选部署与实际状态核验。

---

## 四、DoR & DoD

- **DoR**：`CHANGE.md` / `PRD.md` / `SPEC.md` / `TRACEABILITY.md` 齐全；用户明确批准 SPEC 后 `SPEC.md` frontmatter 记为 `status: approved`、`approved_by: user`、`approved_at: 2026-12-17`，`node bin/shipgate.mjs spec check` 退出码 0。
- **DoD**：M1–M6 全部落地；新增与既有单测、离线隔离回归、敏感扫描、技能包体检、发布一致性检查、`spec check`、`quality .`、`security .`、`npm pack --dry-run` 全绿；GitHub Actions `ci` 与 `release`（tag `v0.7.0`）全绿；npm `shipgate-cli@0.7.0` 可查；本机 `shipgate --version` = `0.7.0`、`shipgate kits status` 显示前端参考库已部署、`shipgate install --yes` 后 harness 34/34 skills 且区块 v7 无产物不一致；`TRACEABILITY.md` 按实测回填并推送终提交。

---

## 五、验收摘要（明细见 SPEC §9 与 TRACEABILITY）

- AC-1 ~ AC-4：白名单/协议守卫、克隆/更新/脏目录/降级单测、`kits` CLI 行为与 `--with-frontend-kit` 钩子、doctor 状态且不影响 strict。
- AC-5 ~ AC-7：路由 skill 格式与素材开发链接、技能数 34 与托管区块 v7 预算、CRLF 归一化修复本机发布一致性与注入测试基线。
- AC-8 ~ AC-13：全量测试与离线回归、四道闸与敏感扫描、CI/release 全绿与 npm 包核验、本机可选部署与全局同步实测、TRACEABILITY 回填与最终 CI。
