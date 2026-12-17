# TRACEABILITY — 前端参考库作为 ShipGate 可选部署（v0.7.0）

对应 CHG：`CHG-20261217-frontend-kit` ｜ SPEC v1（draft，待用户批准）｜ 目标版本 `shipgate-cli@0.7.0`

> 本表为验收台账；**不得预先勾选**，每条在实测后回填真实命令/退出码/计数/时间。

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

## 二、里程碑台账（待实测回填）

| M | 主题 | Commit SHA | 证据路径 | 状态 |
|---|---|---|---|---|
| M0 | 用户批准契约基准提交（SPEC `approved` / `approved_by: user`） | 待填 | `SPEC.md` | pending |
| M1 | 核心库 `src/lib/frontend-kit.mjs` + `cfg` + 单测 | 待填 | `evidence/M1-verification.md` | pending |
| M2 | `shipgate kits` 命令 + `--with-frontend-kit` + doctor + 配置/CLI 测试 | 待填 | `evidence/M2-verification.md` | pending |
| M3 | 路由 skill `shipgate-frontend-kit` + 素材链接 + 托管区块 v7 + 计数/文档/发布校验 + CRLF 归一化 | 待填 | `evidence/M3-verification.md` | pending |
| M4 | 全量过闸 + 升版 0.7.0 + push + CI/release/npm 核验 | 待填 | `evidence/M4-verification.md` | pending |
| M5 | 本机 0.7.0 部署 + `shipgate kits install frontend` 可选部署 + `install --yes` 全局同步 | 待填 | `evidence/M5-verification.md` | pending |
| M6 | 回填 TRACEABILITY + 终提交 + 最终 CI 全绿 | 待填 | `evidence/M6-verification.md` | pending |

---

## 三、验收执行记录（待实测回填）

| AC | 验证命令 / 场景 | 实测结果（严格脱敏） | 时间 |
|---|---|---|---|
| AC-1 | `node --test test/frontend-kit.test.mjs`（白名单/许可/links 守卫） | 待实测 | - |
| AC-2 | `node --test test/frontend-kit.test.mjs`（镜像 fallback、原子克隆、INDEX、脏目录、update、无 git、未知目标、部分失败） | 待实测 | - |
| AC-3 | `node --test test/frontend-kit-cli.test.mjs`（`kits status --json`、非法目标、`--with-frontend-kit` dry-run/离线、strict 不变） | 待实测 | - |
| AC-4 | `shipgate doctor` 可选前端参考库状态行（空 HOME / 离线） | 待实测 | - |
| AC-5 | 技能格式与 `references/` 素材开发链接核对 + `migrate-skillpack --check` | 待实测 | - |
| AC-6 | `node --test test/inject.test.mjs test/harness-coverage.test.mjs`；区块 LF 字节 ≤ 7544 | 待实测 | - |
| AC-7 | Windows CRLF 工作区 `check-release-consistency` / `inject.test`；`npm pack --dry-run` | 待实测 | - |
| AC-8 | `node --test test/*.test.mjs` + 空 HOME 离线隔离回归 | 待实测 | - |
| AC-9 | `spec check` + `quality .` + `security .` + `check-sensitive.mjs`（含 `--history`） | 待实测 | - |
| AC-10 | GitHub Actions `ci.yml`（main HEAD） | 待实测 | - |
| AC-11 | GitHub Actions `release.yml`（tag `v0.7.0`）+ `npm view shipgate-cli@0.7.0` + tarball | 待实测 | - |
| AC-12 | 本机 `shipgate --version`、`shipgate kits install frontend`、`kits status`、`install --yes`、`doctor`、`engines status --strict`、Antigravity 字节数 | 待实测 | - |
| AC-13 | `TRACEABILITY.md` 回填 + 最终提交推送 + 最终 CI 全绿 + 产物清理 | 待实测 | - |

---

## 四、发布与本机验收摘要（待 M4 & M5 回填）

| 项 | 实测记录（脱敏） |
|---|---|
| 升版提交 & 标签 | 待填 |
| GitHub Actions `ci` run ID & 结果 | 待填 |
| GitHub Actions `release` run ID & 结果 | 待填 |
| npm `shipgate-cli@0.7.0` shasum | 待填 |
| 本机 `shipgate --version` | 待填 |
| 本机 `shipgate kits status` | 待填 |
| 本机 `shipgate doctor` 受管 harness 数与区块版本 | 待填 |
| 本机 Antigravity 规则文件字节数（< 24,000） | 待填 |
