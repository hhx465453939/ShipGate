# CHANGE — Midscene 模型网关自动桥接层与 0.6.1 自愈修复

- **变更编号**：`CHG-20261217-midscene-model-bridge`
- **目标版本**：`shipgate-cli` `0.6.0` → `0.6.1`
- **一句话目标**：让 Midscene 彻底免去手工折腾 4 个环境变量——通过 ShipGate 新增的模型网关桥接层自动复用当前本地开发智能体的模型与网关配置（密钥仅内存注入子进程，永不落盘、永不回显），并顺手修复 `0.6.0` 实测发现的 `shipgate --version` 与全局 `puppeteer` 嵌套冲突自愈两个小问题。

---

## 一、里程碑依赖图（M1 → M6）

```text
M1 (模型网关桥接核心 src/lib/midscene-bridge.mjs + cfg.mjs + 单测)
  └─▶ M2 (shipgate midscene 桥接命令 + doctor/engines 整合 + --version 修复 + puppeteer 自愈)
        └─▶ M3 (shipgate-midscene 技能 + 托管区块 v6 ≤7044B + 文档 + 发布一致性脚本同步)
              └─▶ M4 (全量过闸 + 升版 0.6.1 + push main & v0.6.1 + 核验 CI & npm 正式包)
                    └─▶ M5 (本机部署 0.6.1 + 实测 bridge / verify / doctor / --version)
                          └─▶ M6 (脱敏回填 TRACEABILITY + evidence + 终提交推 main + 最终 CI 全绿)
```

---

## 二、多端同步矩阵

| 层面 | 改动内容 |
|---|---|
| **核心库 (`src/lib/`)** | 新增 `midscene-bridge.mjs`；更新 `cfg.mjs`、`midscene.mjs`（含 `puppeteer` 自愈） |
| **CLI 与命令 (`src/commands/`, `src/cli.mjs`)** | 新增 `src/commands/midscene.mjs`（`bridge` / `verify` / `web` / `cli` / 透传）；更新 `src/cli.mjs`（注册 `midscene`、修 `--version`、原始参数透传）、`src/commands/engines.mjs`、`src/commands/deploy.mjs` |
| **托管注入 (`templates/`)** | `templates/agents-snippet.md` 升级 `v5` → `v6`（≤ 7,044B），新增 `shipgate midscene` 自动桥接调用入口 |
| **随包技能 (`skills/`)** | 更新 `shipgate-midscene`（首选零配置桥接 `shipgate midscene`）、`shipgate`、`shipgate-install` |
| **文档与发布校验 (`docs/`, `README*`, `scripts/`)** | 更新 `README.md`、`README.zh-CN.md`、`docs/ARCHITECTURE.md`、`docs/GATES.md`、`scripts/check-release-consistency.mjs` |
| **硬门控 (`assets/gates/`) / Loop (`src/loop/`)** | **免动**（本迭代仅涉及 Midscene 桥接与 CLI 体验修复） |

---

## 三、安全与工程红线

1. **密钥永不落盘、永不打印**：桥接解析出的 `apiKey` 只能留在内存中传给 `midscene-web`/`midscene` 子进程 `env`；任何日志、`doctor`、`engines status`、`midscene bridge --json` 输出中严禁出现真实密钥。
2. **零私有名词硬编码**：代码、测试、文档中严禁出现任何私人网关品牌名、本机路径、用户名或真实 URL。
3. **零运行时依赖**：TOML / YAML 解析用轻量零依赖纯 JS 实现，不给 `package.json` 加 `dependencies`。
4. **守住字节上限**：`templates/agents-snippet.md` `v6` 渲染字节必须 ≤ `7,044B`。
5. **显式白名单提交**：严禁 `git add .` / `git add -A`，严禁碰工作区既有未追踪目录 `.aislop/` 与 `cache/`。
