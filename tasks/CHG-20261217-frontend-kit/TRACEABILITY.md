# TRACEABILITY — 前端参考库作为 ShipGate 可选部署（v0.7.0）

对应 CHG：`CHG-20261217-frontend-kit` ｜ SPEC v1（approved，`approved_by: user`）｜ 目标版本 `shipgate-cli@0.7.0`

---

## 一、需求 → 里程碑 → 验收映射

| Goal / US | 里程碑 | 对应 AC |
|---|---|---|
| G1 / US-1 可选前端参考库目录与部署 | M1, M2 | AC-1, AC-2, AC-3 |
| G2 / US-4 可选入口、不阻断、状态可见 | M2 | AC-3, AC-4, AC-7 |
| G3 / US-2 素材与受限资源做开发链接 | M1, M3 | AC-1, AC-5 |
| G4 / US-3 路由 skill（视频项目路由定位） | M3 | AC-5, AC-6 |
| G5 / US-5 0.7.0 发布、CI 绿与本机部署 | M3, M4, M5, M6 | AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-13 |

---

## 二、里程碑台账（实测回填）

| M | 主题 | Commit SHA | 证据路径 | 状态 |
|---|---|---|---|---|
| M0 | 用户批准契约基准提交（SPEC `approved` / `approved_by: user`） | `fe0421d` | `SPEC.md` | done |
| M1 | 核心库 `src/lib/frontend-kit.mjs` + `cfg` + 单测 | `1bc552c` | `evidence/M1-verification.md` | done |
| M2 | `shipgate kits` 命令 + `--with-frontend-kit` + doctor + 配置/CLI 测试 | `96f50c0` | `evidence/M2-verification.md` | done |
| M3 | 路由 skill `shipgate-frontend-kit` + 素材链接 + 托管区块 v7 + 计数/文档/发布校验 + CRLF 归一化 | `23849df` | `evidence/M3-verification.md` | done |
| M4 | 全量过闸 + 升版 0.7.0 + push + CI/release/npm 核验 | `19649f1`（升版发版） | `evidence/M4-verification.md` | done |
| M5 | 本机 0.7.0 部署 + `shipgate kits install frontend` 可选部署 + `install --yes` 全局同步 | 无单独代码提交（本机实测记录） | `evidence/M5-verification.md` | done |
| M6 | 回填 TRACEABILITY + 终提交 + 最终 CI 全绿 | 本文件所在终提交（见验收回执） | `evidence/M6-verification.md` | done |

---

## 三、验收执行记录（实测回填）

| AC | 验证命令 / 场景 | 实测结果（严格脱敏） | 时间 |
|---|---|---|---|
| AC-1 | `node --test test/frontend-kit.test.mjs`（白名单/许可/links 守卫） | `EXIT=0`，9/9 通过；7 个 source 仓库全部 `license=MIT`；GSAP/Aceternity/three.js/Semi Design/灵感素材仅存在于 `FRONTEND_LINKS`（12 条），`isClonableLicense('GPL-3.0')=false` | 2026-12-17 |
| AC-2 | `node --test test/frontend-kit.test.mjs`（镜像 fallback、原子克隆、INDEX、脏目录、update、无 git、未知目标、部分失败） | `EXIT=0`，9/9 通过：镜像优先→直连 fallback、sparse-checkout 参数含 `apps/v4/registry`、`INDEX.md` 二次生成字节一致、脏目录 `action=dirty` 拒绝覆盖、`update` 走 `fetch --depth 1` + `reset --hard FETCH_HEAD` + `remote set-url origin`、无 git 返回 `no-git`、未知目标列出可选值、缺 marker 不落盘且 tmp 清理、部分失败仍写 INDEX 且 `ok=false` | 2026-12-17 |
| AC-3 | `node --test test/frontend-kit-cli.test.mjs`（`kits status --json`、非法目标、`--with-frontend-kit` dry-run/离线、strict 不变） | `EXIT=0`，6/6 通过：空 HOME `kits status --json` `ok=true`（7 源库 + 12 链接，均 MIT）；`kits nope` 与 `kits install nope` 退出 2；`install --dry-run --with-frontend-kit` 打印计划；离线无 git `install --yes --with-frontend-kit --skip-midscene` 退出 0 且 `QWEN.md` 落盘、kits 目录未建；不带开关默认不部署；`doctor --json` 含 `frontendKit` 且退出 0 | 2026-12-17 |
| AC-4 | `shipgate doctor` 可选前端参考库状态行（空 HOME / 离线） | 空 HOME CLI 测试 `doctor --json` 返回 `frontendKit.exists=false`、`libs.length=7` 且 `EXIT=0`；本机部署后 `shipgate doctor` 输出 `✔ 前端参考库（可选）7/7 个源码库 ~/.config/shipgate/kits/frontend`，退出 0 | 2026-12-17 |
| AC-5 | 技能格式与 `references/` 素材开发链接核对 + `migrate-skillpack --check` | `node --test test/frontend-kit.test.mjs` 中 skill 断言通过：`name` 合法、name+description ≤ 1024、description 含 `视频项目`/`动效`/`组件`；`material-links.md` 含全部 12 条 `FRONTEND_LINKS` URL；`motion-recipes.md` 含 `cubic-bezier(0.16,1,0.3,1)` 与“大厂味”；`migrate-skillpack --check` `EXIT=0`，34 个（27 full-dev + 7 shipgate）；SKILL 声明视频项目仅路由定位不复制源码 | 2026-12-17 |
| AC-6 | `node --test test/inject.test.mjs test/harness-coverage.test.mjs`；区块 LF 字节 ≤ 7544 | `EXIT=0`：`inject.test` 断言区块版本 `v7`、含 `shipgate-frontend-kit` / `shipgate kits install frontend` / `34 个开发 skill`；LF 归一化后渲染字节 `7,372 ≤ 7,544`（`DEFAULT_BLOCK_ROOM=7800`）；`harness-coverage.test` 通过 | 2026-12-17 |
| AC-7 | Windows CRLF 工作区 `check-release-consistency` / `inject.test`；`npm pack --dry-run` | 本机 CRLF 工作区下 `node --test test/inject.test.mjs` `EXIT=0`、`node scripts/check-release-consistency.mjs` `EXIT=0`（基线 7,069 B > 7,044 B 误报已由 LF 归一化消除）；`PACK_REQUIRED` 已含 `src/lib/frontend-kit.mjs`、`src/commands/kits.mjs`、`skills/shipgate-frontend-kit/SKILL.md`；`npm pack --dry-run` 通过；正式 tarball 179 files 含新文件且无 `tasks/`/`.aislop/`/`cache/`/`shipgate/` | 2026-12-17 |
| AC-8 | `node --test test/*.test.mjs` + 空 HOME 离线隔离回归 | 全量 `EXIT=0`：tests 253 / pass 249 / fail 0 / skipped 4；本地干净 HOME 离线隔离回归（6 个测试文件）`EXIT=0`，tests 51 / pass 51 / fail 0；CI verify (20/22/24) 同样全绿 | 2026-12-17 |
| AC-9 | `spec check` + `quality .` + `security .` + `check-sensitive.mjs`（含 `--history`） | `spec check`：`EXIT=0`，29 个契约成立；`quality .`：`EXIT=0`，score 88 ≥ 80，无 error；`security .`：`EXIT=0`，327 文件 0 error（npm audit 未完成提示为非阻断）；`check-sensitive.mjs`：`EXIT=0`，327 files 0 命中；`--history`：`EXIT=0`，45 commits 0 命中 | 2026-12-17 |
| AC-10 | GitHub Actions `ci.yml`（main HEAD `19649f1`） | run `50012970591`：`completed / success`；`quality`、`verify (20)`、`verify (22)`、`verify (24)` 全部 `success` | 2026-12-17 |
| AC-11 | GitHub Actions `release.yml`（tag `v0.7.0`）+ `npm view shipgate-cli@0.7.0` + tarball | run `50012978095`：`completed / success`；`verify`、`publish` 全部 `success`；`npm view` → `0.7.0` / shasum `1978858b95a78c9bafa41c59c04f989c7c873020`；tarball 179 files 含 `src/lib/frontend-kit.mjs`、`src/commands/kits.mjs`、`skills/shipgate-frontend-kit/SKILL.md`、`references/material-links.md`，禁含目录 0 | 2026-12-17 |
| AC-12 | 本机 `shipgate --version`、`shipgate kits install frontend`、`kits status`、`install --yes`、`doctor`、`engines status --strict`、Antigravity 字节数 | `shipgate --version` = `0.7.0`；`shipgate kits install frontend` `EXIT=0`：7 个 MIT 库全部就绪（shadcn-ui `a934a52d24`、magicui `6874efdc42`、motion `95c12c662d`、lenis `88a1932a75`、animejs `271ec67879`、antv-infographic `5e456896e2`、inspira-ui `cc384ec9d2`），`INDEX.md` 生成（7 源码库 + 12 开发链接），磁盘占用 1.2M–33M 合计约 80M；`kits status --json` `ok=true, libCount=7, missing=[], links=12`；`install --yes` `EXIT=0` 全部受管 harness 34/34 + 注入 v7；`doctor` `EXIT=0`，14 个 harness 产物一致 + `前端参考库 7/7`；`engines status --strict` `EXIT=0`；`~/.gemini/GEMINI.md` 22,354 字节 < 24,000，含 v7 无 v6 | 2026-12-17 |
| AC-13 | `TRACEABILITY.md` 回填 + 最终提交推送 + 最终 CI 全绿 + 产物清理 | 本表与 evidence 已按实测回填（提交 `36fa64e`）；临时打包目录与日志已清理；最终提交推送后 `ci.yml` run `50014451477` `completed / success`（quality + verify 20/22/24 全 success） | 2026-12-17 |

---

## 四、发布与本机验收摘要（M4 & M5）

| 项 | 实测记录（脱敏） |
|---|---|
| 升版提交 & 标签 | `19649f1`（`chore(release): ShipGate 0.7.0 — 前端参考库可选部署与 shipgate kits`）· tag `v0.7.0` |
| GitHub Actions `ci` run ID & 结果 | `50012970591` · `completed / success`（quality + verify 20/22/24 全 success） |
| GitHub Actions `release` run ID & 结果 | `50012978095` · `completed / success`（verify、publish 全 success） |
| npm `shipgate-cli@0.7.0` shasum | `1978858b95a78c9bafa41c59c04f989c7c873020`（tarball 179 files） |
| 本机 `shipgate --version` | `0.7.0`（全局为指向仓库 `19649f1` 的本地链接 `shipgate-cli@0.7.0`） |
| 本机 `shipgate kits status` | 7/7 源码库已安装、缺失 0、12 条开发链接、全部 MIT；`INDEX.md` 已生成于 `~/.config/shipgate/kits/frontend/INDEX.md` |
| 本机 `shipgate doctor` 受管 harness 数与区块版本 | 14 个受管 harness 产物一致，全部 34/34 skills、注入区块 `v7`；`✔ 前端参考库（可选）7/7 个源码库` |
| 本机 Antigravity 规则文件字节数（< 24,000） | `~/.gemini/GEMINI.md` = 22,354 字节（含 `shipgate:begin v7`，无 v6，无截断告警） |
| 本机 `pi` / `dsh` 硬门控策略状态 | `bypass` / 受保护工作区 0 条；`engines status --strict` `EXIT=0` 必选引擎严格门禁通过 |

### 待关注

- 前端参考库为可选部署：未安装/离线不影响 `install --yes`、`doctor` 与 `engines status --strict`；网络恢复后 `shipgate kits install frontend` / `update frontend` 补齐或更新。
- 克隆目录仅作只读参考；后续更新依赖上游仓库，若本地目录有手工改动会被 `update` 拒绝覆盖（`dirty` 保护）。
- 本机全局 `shipgate-cli` 当前为指向本仓库的本地链接形态，发布到 npm 的正式包为 `0.7.0`（shasum 见上）；如需换回 npm 正式包可执行 `npm i -g shipgate-cli@0.7.0`。
