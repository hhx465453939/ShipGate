# CHANGE — 前端参考库作为 ShipGate 可选部署与 v0.7.0 发布

- **变更编号**：`CHG-20261217-frontend-kit`
- **目标版本**：`shipgate-cli` `0.6.1` → `0.7.0`
- **一句话目标**：把《前端动效与组件库选型评估报告》中的组件/动效参考库做成 ShipGate 的**可选部署**（`shipgate kits` + `shipgate install --with-frontend-kit`）：部署时按 MIT 白名单浅克隆源码到 `~/.config/shipgate/kits/frontend`，非 MIT/超大仓与灵感素材只做开发链接；新增路由 skill `shipgate-frontend-kit`（以视频项目前端为路由定位），发布 0.7.0 并在本机完成可选部署实测。

---

## 一、里程碑依赖图（M1 → M6）

```text
M0 (用户批准契约 + 基准提交：SPEC approved / approved_by: user)
  └─▶ M1 (核心库 src/lib/frontend-kit.mjs：白名单目录 + 托管克隆/更新 + INDEX + 单测)
        └─▶ M2 (CLI shipgate kits + install --with-frontend-kit + doctor 状态 + 配置 + 单测)
              └─▶ M3 (路由 skill shipgate-frontend-kit + 参考文档/素材链接 + 托管区块 v7 + 技能数 34 + 文档/发布校验 + Windows CRLF 基线修复)
                    └─▶ M4 (全量过闸 + 升版 0.7.0 + push main 与 tag v0.7.0 + 核验 CI / release / npm 正式包)
                          └─▶ M5 (本机部署 0.7.0 + shipgate kits install frontend 可选部署 + install --yes 全 harness 同步 + 实测留证)
                                └─▶ M6 (脱敏回填 TRACEABILITY + evidence + 终提交推 main + 最终 CI 全绿)
```

---

## 二、多端同步矩阵

| 层面 | 改动内容 |
|---|---|
| **核心库 (`src/lib/`)** | 新增 `frontend-kit.mjs`（目录白名单、许可证守卫、托管目录解析、克隆/更新、INDEX.md 生成）；更新 `cfg.mjs`（`kits.frontendDir` 与 `DEEP_KEYS`） |
| **CLI 与命令 (`src/commands/`, `src/cli.mjs`)** | 新增 `src/commands/kits.mjs`（`status\|install\|update`）；更新 `src/cli.mjs`（注册 `kits`、帮助文案、`install --with-frontend-kit`）；更新 `src/commands/deploy.mjs`（`--with-frontend-kit` 可选部署钩子与 `doctor` 可选状态展示） |
| **托管注入 (`templates/`)** | `templates/agents-snippet.md` 升级 `v6` → `v7`（登记 `shipgate-frontend-kit` 路由与 `shipgate kits install frontend` 可选部署；预算随 `DEFAULT_BLOCK_ROOM` 调整） |
| **随包技能 (`skills/`)** | 新增 `shipgate-frontend-kit/SKILL.md` 及 `references/`（选型矩阵、动效咒语、素材库开发链接）；同步 `scripts/migrate-skillpack.mjs` 的 `SKIP_SKILLS` |
| **文档与发布校验 (`docs/`, `README*`, `scripts/`, `test/`)** | 更新 `README.md`、`README.zh-CN.md`、`docs/ARCHITECTURE.md`、`docs/GATES.md`、`package.json`（技能数 33→34、描述）；更新 `scripts/check-release-consistency.mjs`（PACK_REQUIRED 新文件 + CRLF 归一化）与 `test/inject.test.mjs`、`skills/agent-fleet-ops/scripts/fit-rule-file.mjs`（`DEFAULT_BLOCK_ROOM`）；新增 `test/frontend-kit.test.mjs` |
| **硬门控 (`assets/gates/`) / Loop (`src/loop/`) / Midscene / cbh** | **免动**（本迭代仅新增可选参考库资产与路由，不改变既有闸、引擎与续航逻辑） |

---

## 三、安全与工程红线

1. **不搬运第三方源码进 ShipGate 仓库**：仓库只提交目录元数据、链接与路由文档；组件源码只在部署时克隆到用户态托管目录 `~/.config/shipgate/kits/frontend/`（路径经 `kits.frontendDir` 可覆盖）。
2. **许可证白名单**：只有明确 MIT 的组件/动效仓库允许被 `kits install` 克隆；GSAP（自定义免费许可）、Aceternity UI（无公开仓库且禁模板转售）、three.js（超大仓）、Semi Design（自定义许可）、灵感/素材站只登记为开发链接，绝不克隆或打包其源码。
3. **只读参考**：部署只做 `git clone/fetch/reset` 拉取文件，绝不执行上游仓库脚本、构建或 `npm install`；克隆目录里的文件是参考数据，不得被 ShipGate 运行期加载执行。
4. **可选、非阻断**：`--with-frontend-kit` 与 `kits install` 失败只告警并返回非零（独立命令）或保持 harness 安装退出码 0（install 钩子）；不参与 `engines status --strict` 必选门禁；不进入 `install --yes` 默认路径。
5. **零运行时依赖**：只使用 Node 内置模块；`package.json` 不新增 `dependencies`。
6. **显式白名单提交**：严禁 `git add .` / `git add -A`；不触碰工作区既有未追踪目录 `.aislop/`、`cache/`、`shipgate/`。
7. **测试临时目录铁律**：所有测试临时目录经 `test/tmpdir.mjs` 的 `scratch()` 创建，注入假 `runFn`/`HOME`，离线可跑。
8. **Windows CRLF 基线修复**：`renderBlock` 与发布一致性区块字节校验统一按 LF 归一化后计量，确保本机（CRLF 工作区）与 Linux CI 得到同一预算结论，不靠改 `core.autocrlf` 绕过。
9. **不绑定视频项目路径**：`shipgate-frontend-kit` 的“视频项目”只是路由定位/触发场景，不写死具体业务仓库路径；参考库是全局托管资产。
