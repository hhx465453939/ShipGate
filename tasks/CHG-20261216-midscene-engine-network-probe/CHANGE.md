# CHANGE — Midscene 必选视觉 E2E 引擎嵌入、本地网络探测与发布一致性闭环

- **变更编号**：`CHG-20261216-midscene-engine-network-probe`
- **目标版本**：`shipgate-cli` `0.5.2` → `0.6.0`
- **核心定位**：不搬运第三方源码；把 **Midscene**（`web-infra-dev/midscene` + `web-infra-dev/midscene-skills` + `@midscene/web`/`@midscene/cli`）作为 ShipGate **前后端联调与视觉 E2E 的必选路由目的地**，并在所有引擎部署前统一接入**本地网络环境探测**（自动择优直连 vs 国内镜像），同时把 CI/CD、发布检查一致性与本机端到端实测部署一次闭环。

---

## 一、核心决策总览（已给推荐默认值，用户确认派发即生效）

| 编号 | 决策点 | 推荐方案（已写入 SPEC） | 备选方案及弃用理由 |
|---|---|---|---|
| **D-01** | Midscene 嵌入形态 | 内嵌上游链接（`web-infra-dev/midscene` + `web-infra-dev/midscene-skills`）+ 托管克隆轻量 `midscene-skills` 到 `~/.config/shipgate/engines/midscene-skills` + 全局安装 `@midscene/web` & `@midscene/cli` + 随包路由技能 `skills/shipgate-midscene/SKILL.md` | 克隆完整 monorepo（体积大、需构建）或接 MCP（官方 ≥1.10 已下线 MCP） |
| **D-02** | 本地网络探测策略 | 新增零依赖 `src/lib/network.mjs`，部署前 3s 并发测速 GitHub / npm / PyPI 直连与国内镜像，自动排出最优主源 + 全量兜底链；支持 `SHIPGATE_NETWORK_MODE=auto\|direct\|mirror` 与环境变量/配置覆盖；统一赋能 `midscene`、`cbh`、`aislop` | 仅给 Midscene 单独写死探测（会造成 `cbh`/`aislop` 体验割裂） |
| **D-03** | 「必选项」落地语义 | `shipgate install` **默认自动部署** Midscene（已就绪则快速跳过，离线/受限环境醒目告警并给补装命令，可用 `--skip-midscene` 显式跳过）；`shipgate doctor` / `gates` / `engines status` 标为 `[必选]`；`shipgate engines status --strict` 缺必选引擎返回退出码 `3` | 让 `shipgate install` 在离线环境直接退出码 1（会破坏 CI 离线隔离单测及内网机器 harness 部署） |
| **D-04** | 托管注入区块版本与字节红线 | `templates/agents-snippet.md` 升级 `v4` → `v5`，纳入 Midscene 路由与网络探测命令，并精简冗余文字保证渲染体积 **≤ 7,044 字节**（守住 `DEFAULT_BLOCK_ROOM = 7300` 与 Antigravity `24,000` 字节上限） | 保持 `v4`（老机器 `doctor` 无法识别需要刷新区块）或不压字节直接膨胀（会踩爆 `harness-coverage.test.mjs` 与 `GEMINI.md` 24KB 红线） |

---

## 二、里程碑依赖图（M1 → M9）

```text
M1 (共享网络探测 src/lib/network.mjs + cfg.mjs)
  └─▶ M2 (Midscene 引擎 src/lib/midscene.mjs + cbh/engines/exec Windows 补强)
        └─▶ M3 (CLI 命令 probe/status/install/update + deploy 必选部署 + doctor/gates)
              ├─▶ M4 (新建 skills/shipgate-midscene + 关联技能路由 + migrate-skillpack 修复)
              └─▶ M5 (托管注入模板 v5 ≤7044B + test/inject.test.mjs 迁移)   [依赖 M3, M4]
                    └─▶ M6 (README 双语 + docs/* + AGENTS.md + package.json 描述同步)
                          └─▶ M7 (CI/CD 一致性脚本 + ci.yml / release.yml 对齐硬化)
                                └─▶ M8 (全量过闸 + 升版 0.6.0 + push main/tag + 验证 CI & npm 正式包)
                                      └─▶ M9 (本机全局部署 0.6.0 + 框架内 Midscene 端到端部署验收 + 补录 TRACEABILITY)
```

---

## 三、多端同步矩阵（齐头并进核对）

| 层面 | 本次改动 | 说明 |
|---|---|---|
| **核心库 (`src/lib/`)** | 新增 `network.mjs`、`midscene.mjs`；更新 `cbh.mjs`、`engines.mjs`、`cfg.mjs`、`exec.mjs` | 零运行时依赖，全 DI 可离线单测 |
| **CLI 与命令 (`src/commands/`, `src/cli.mjs`)** | 更新 `engines.mjs`、`deploy.mjs`、`gates.mjs`、`cli.mjs` | 新增 `engines probe`、`engines install/update midscene`、`engines status --strict`、`install` 默认部署 Midscene、`--skip-midscene` |
| **托管注入 (`templates/`)** | 更新 `templates/agents-snippet.md`（`v4` → `v5`，≤ 7,044B） | 全部 16 个内置 harness 的规则入口同步感知 Midscene 路由 |
| **随包技能 (`skills/`, `scripts/`)** | 新增 `skills/shipgate-midscene/SKILL.md`；更新 `shipgate` / `shipgate-install` / `debug-ui` / `code-debugger` / `ux-experience-audit` / `api-first-modular`；修复 `migrate-skillpack.mjs` | 32 → 33 个随包 skill，打通前后端联调全链路路由 |
| **文档与双语入口 (`docs/`, `README*`, `AGENTS.md`)** | 更新 `README.md`、`README.zh-CN.md`、`docs/ARCHITECTURE.md`、`docs/GATES.md`、`docs/HARNESS.md`、`AGENTS.md` | 同步技能数、区块版本、网络探测、Midscene 与发布流程 |
| **CI/CD 与发布 (`.github/workflows/`, `scripts/`)** | 新增 `scripts/check-release-consistency.mjs`；升级 `ci.yml` 与 `release.yml` 一致性 | 消除 `ci.yml` / `release.yml` 门禁差异 |
| **硬门控 (`assets/gates/`)** | **免动** | Midscene 不涉及破坏性 git 清场规则，免动降低风险 |
| **Loop 续航 (`src/loop/`)** | **免动** | Loop DoD 仍只允许跑离线确定性闸，不自动触发 UI 浏览器操作 |

---

## 四、铁律红线

1. **零源码搬运**：严禁把 Midscene 或 `midscene-skills` 源码复制进 ShipGate 仓库。
2. **零敏感泄露**：仓库内任何文件严禁出现本机绝对路径、用户名、邮箱或真实 API Key，每次提交前必过 `node scripts/check-sensitive.mjs`。
3. **显式白名单提交**：严禁 `git add .` / `git add -A`，严禁触碰工作区既有未追踪的 `.aislop/` 与 `cache/`。
4. **测试临时目录纪律**：所有测试临时目录必须通过 `test/tmpdir.mjs` 的 `scratch()` 创建。
5. **本机策略零破坏**：M9 本机实测部署后，必须保持 `pi`/`dsh` 既有策略状态不误改，且 Antigravity 规则文件不触发 `RULE_BLOCK_TRUNCATED`。
