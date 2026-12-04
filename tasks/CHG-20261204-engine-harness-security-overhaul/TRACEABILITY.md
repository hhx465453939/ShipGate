# TRACEABILITY — CHG-20261204-engine-harness-security-overhaul

对应 CHG：`CHG-20261204-engine-harness-security-overhaul` ｜ SPEC v1 ｜ PRD 已批准

## 1. 需求 → 设计 → 落点 → 验收

| # | 需求 | 落点 | 验收判据 |
|---|---|---|---|
| R1 | Antigravity 统一路径 + ZCode 软接入 + Codex 对齐 | `src/harness/index.mjs`、`src/commands/deploy.mjs`、`docs/HARNESS.md` | AC-1、AC-11 |
| R2 | `aislop` 增量扫描（`--changes`/`--staged`/`--base`） | `src/gates/quality.mjs`、`src/commands/gates.mjs` | AC-2 |
| R3 | `--hooks` 补齐 `pi`、`antigravity` 与 `dsh` 原生扩展 | `assets/dsh-extensions/aislop-hook/*`、`src/commands/deploy.mjs` | AC-3 |
| R4 | `security` 闸默认本地静态安全审计（凭据 + aislop security + 生态检测） | `src/gates/security.mjs`、`src/loop/dod.mjs` | AC-4 |
| R5 | `security` 外打渗透模式保留 `--scope` 红线 + 接通本机 `Claude-BugHunter` 源码与 85 skill | `src/gates/security.mjs`、`src/lib/cbh.mjs` | AC-5 |
| R6 | `cbh` 稳健预装/更新（国内 GitHub 镜像 + PyPI fallback + 上游更新提醒） | `src/lib/cbh.mjs`、`src/commands/engines.mjs`、`src/commands/deploy.mjs`、`src/cli.mjs` | AC-6、AC-7 |
| R7 | 注入区块 v4、skills、commands、docs 同步 | `templates/agents-snippet.md`、`skills/shipgate*`、`commands/debug.md`、`docs/*` | AC-8、AC-10 |
| R8 | 品牌化英文 `README.md` + 中文 `README.zh-CN.md` | `README.md`、`README.zh-CN.md` | AC-9 |

## 2. 验收执行记录（实现完成后逐条实测填写，禁止预先勾选）

| AC | 命令 / 场景 | 实测结果 | 时间 |
|---|---|---|---|
| AC-1 | `node --test test/topology.test.mjs` | ✅ 通过：`antigravity`（`~/.gemini/antigravity/global_skills` + `global_workflows` + `~/.gemini/GEMINI.md`）与 `zcode`（`~/.zcode/{skills,commands,AGENTS.md}`）断言全绿 | 2026-12-04 |
| AC-2 | `node --test test/dsh-hooks.test.mjs` + `node bin/shipgate.mjs quality --changes` | ✅ 通过：参数透传与 `evidence.scope` 正确；本仓实测 `score 97 ≥ 80`（exit 0） | 2026-12-04 |
| AC-3 | `node --test test/dsh-hooks.test.mjs` + `install --hooks` | ✅ 通过：`AISLOP_CLI_HOOK_HARNESSES` 含 `pi`/`antigravity`；`dsh` 扩展 ESM 可导入注册 `tools/result` 并实装到 `~/.dsh/extensions/aislop-hook` | 2026-12-04 |
| AC-4 | `node --test test/security.test.mjs` + `node bin/shipgate.mjs security` | ✅ 通过：明文私钥/Token 返回 exit 1 且不回显密钥；本仓本地静态审计 226 文件 0 error（exit 0） | 2026-12-04 |
| AC-5 | `node --test test/security.test.mjs` | ✅ 通过：`--pentest` 无 `--scope` 返回 exit 2；合法 scope 返回 `sourceRepo`、`localSourceDir`、`skillsDir`、`reconTools`、`updateCommand`、`next` | 2026-12-04 |
| AC-6 | `node --test test/engines.test.mjs` | ✅ 通过：GitHub 镜像与 PyPI fallback、临时目录原子切换、Python/Go `httpx` 区分、离线不抛栈与更新检测全绿 | 2026-12-04 |
| AC-7 | `node bin/shipgate.mjs engines status` | ✅ exit 0：输出 `aislop 0.23.0`、`cbh`、85 个本地 skill 路径、侦察工具区分及上游更新检测 | 2026-12-04 |
| AC-8 | `node --test test/inject.test.mjs` | ✅ 通过：`v4` 模板幂等、含双模式 security、`shipgate engines install/update cbh`、`SHIPGATE_GITHUB_MIRROR` 与上游链接 | 2026-12-04 |
| AC-9 | `README.md` / `README.zh-CN.md` + `node scripts/check-sensitive.mjs` | ✅ 通过：英文主页与中文页互链完备，敏感扫描 226 文件 0 命中 | 2026-12-04 |
| AC-10 | `node --test` + `skillpack:check` + `sensitive:check` + `spec check` | ✅ 全绿：132 tests（128 pass / 0 fail / 4 platform-skip）、31 skills / 24 commands / 2 agents、0 敏感命中、18 个 CHG 成立 | 2026-12-04 |
| AC-11 | 本机重部署 + `engines update cbh` + `doctor` + `policy` + `status --strict` | ✅ exit 0：8 个在用 harness 全同步至 `v4` / 31 skills + hooks；`pi`/`dsh` 维持 `bypass`；`cbh` 源码与 CLI 更新成功 | 2026-12-04 |
