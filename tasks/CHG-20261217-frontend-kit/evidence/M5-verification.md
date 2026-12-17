# M5 验证记录 — 本机 0.7.0 部署与可选前端参考库实测

## 版本与 CLI

| 项 | 实测 |
|---|---|
| 本机 `shipgate --version` | `0.7.0`（`EXIT=0`） |
| 全局安装形态 | `npm ls -g shipgate-cli` → `shipgate-cli@0.7.0 -> <repo>`（仓库 0.7.0 提交 `19649f1` 的本地链接） |

## 可选部署：`shipgate kits install frontend`

命令：`shipgate kits install frontend`（`EXIT=0`）

- 本地网络探测：`GitHub=direct · npm=direct · PyPI=direct`
- 托管目录：`~/.config/shipgate/kits/frontend`
- 托管的 MIT 源码库（7/7，全部浅克隆 + 大仓 sparse 检出）：

| 库 | 目录 | HEAD（短） | 磁盘占用 |
|---|---|---|---|
| shadcn/ui | `shadcn-ui/` | `a934a52d24` | 33M |
| Magic UI | `magicui/` | `6874efdc42` | 11M |
| Motion | `motion/` | `95c12c662d` | 13M |
| Lenis | `lenis/` | `88a1932a75` | 1.2M |
| anime.js | `animejs/` | `271ec67879` | 4.2M |
| AntV Infographic | `antv-infographic/` | `5e456896e2` | 6.2M |
| Inspira UI | `inspira-ui/` | `cc384ec9d2` | 12M |

- `INDEX.md` 已生成：`~/.config/shipgate/kits/frontend/INDEX.md`（列出 7 个源码库与 12 条开发链接：GSAP / Aceternity UI / three.js / Semi Design / magic-mcp / CSS-Inspiration / Codrops / CodePen / Awwwards / godly.website / LottieFiles / three.js Journey）。
- `shipgate kits status --json` 摘要：`{"ok":true,"kit":"frontend","exists":true,"libCount":7,"missing":[],"links":12,"sourceLicenses":["MIT"]}`。

## 全局 harness 同步：`shipgate install --yes`

命令：`shipgate install --yes`（`EXIT=0`）

- 受管 harness 全部更新至 `34/34` skills + 注入区块 `v7`（新增 skill `shipgate-frontend-kit` 已落到各 harness；本会话技能列表已出现两条 `shipgate-frontend-kit` 加载记录）。
- `shipgate doctor`：`EXIT=0`；`ShipGate 0.7.0 · node v24.22.1 · 可分发 skill 34 个`；14 个受管 harness 产物一致；`✔ 前端参考库（可选）7/7 个源码库 ~/.config/shipgate/kits/frontend`。
- `shipgate engines status --strict`：`EXIT=0`，`✔ 必选引擎严格门禁通过`（aislop 0.22.3、midscene 1.20.1、midscene-skills 6、cbh 已就绪）。
- Antigravity 规则文件 `~/.gemini/GEMINI.md`：`22,354` 字节（< 24,000 读取上限），含 `shipgate:begin v7`、不含 `v6`、含 `shipgate-frontend-kit`，无截断告警。
- 策略状态保持原样：`bypass`，受保护工作区 0 条；`pi`/`dsh` 硬门控在装。

## 清理

- 临时打包目录 `/tmp/sg-pack-check` 已删除；本轮验证日志在任务完成后清理；未触碰 `~/.config/shipgate/kits/frontend`（运行数据）。
