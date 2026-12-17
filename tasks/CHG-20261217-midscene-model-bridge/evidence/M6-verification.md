# M6 验证证据 — 回填 `TRACEABILITY.md`、终提交与最终 CI

- 日期：2026-12-17
- 范围：回填 `tasks/CHG-20261217-midscene-model-bridge/TRACEABILITY.md` 与 M4/M5/M6 证据；白名单提交并推送 `main`；确认最终 `ci.yml` 全绿。

## 1. 回填内容

- 里程碑台账：M0–M6 的 Commit SHA 与证据路径已按实测填入；M4 发版提交 `f83309a`，M5 为无代码提交的本机实测记录，M6 为本文件所在终提交。
- 验收执行记录：AC-1..AC-16 逐条填入脱敏实测结果；`verify` 仅记录 4 项检查 PASS 计数与耗时，不记录网关端点、提供商名、本地端口或密钥。
- 发布摘要：`ci` run `49962535146`、`release` run `49962649796`、npm `shipgate-cli@0.6.1` 版本与 shasum 均已记录。

## 2. 提交前门禁

| 门禁 | 命令 | 结果 |
|---|---|---|
| 敏感扫描 | `node scripts/check-sensitive.mjs` | `EXIT=0`，0 命中 |
| 契约闸 | `node bin/shipgate.mjs spec check` | `EXIT=0`，全部契约成立 |

## 3. 终提交后确认

- 白名单提交：`git add tasks/CHG-20261217-midscene-model-bridge/` → `git commit -m "docs(chg): 补记 0.6.1 发布与 Midscene 模型桥接本机端到端实测 [CHG-20261217-midscene-model-bridge]"` → `git push origin main`（白名单范围仅本 CHG 目录）。
- 最终 `ci.yml`：见验收回执（终提交触发的 run 全部 `success`）。
