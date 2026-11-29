---
change_id: CHG-20261129-public-repo-desensitization
version: 1
status: approved
approved_by: maintainer
approved_at: 2026-11-29
---

# TRACEABILITY — 公开仓库脱敏

对应 CHG：`CHG-20261129-public-repo-desensitization` ｜ SPEC v1 ｜ 承接 `CHG-20261129-loop-engine-context-memory`

## 1. 需求 → 设计 → 文件 → 验收

| # | PRD 目标 | SPEC 落点 | 交付文件 | 验收 |
|---|---|---|---|---|
| G1 | 当前树零命中 | §3、§4 | `scripts/check-sensitive.mjs`、逐文件清理 | AC-1、AC-5 |
| G2 | 历史零命中 | §5.3、§5.4 | 临时克隆 orphan 历史 | AC-7 |
| G3 | 去硬编码路径 | §4 | `scripts/migrate-skillpack.mjs`、文档示例 | AC-5、AC-6 |
| G4 | 提交元数据脱敏 | §5.3 | 中性作者身份 | AC-7 |
| G5 | 远端清理与发布 | §5.5、§5.6 | 旧 tag 删除、`v0.3.0` | AC-8 |
| G6 | 防回归 | §3、§4 | `package.json` scripts、CI、AGENTS | AC-2、AC-4 |

## 2. 验收执行记录（实测填写）

| AC | 判据 | 实测命令 / 证据 | 结果 |
|---|---|---|---|
| AC-1 | 扫描器退出码与输出形态 | `node scripts/check-sensitive.mjs`；合成样本临时仓 | ⏳ 待实测 |
| AC-2 | 扫描器单测 | `node --test test/sensitive.test.mjs` | ⏳ 待实测 |
| AC-3 | 全量测试与技能包体检 | `node --test test/*.test.mjs`；`migrate --check` | ⏳ 待实测 |
| AC-4 | 契约闸 | `node bin/shipgate.mjs spec check` | ⏳ 待实测 |
| AC-5 | 当前树零命中 | `node scripts/check-sensitive.mjs --json` | ⏳ 待实测 |
| AC-6 | migrate 缺源显式报错 | `node scripts/migrate-skillpack.mjs --apply`（无 `--src`） | ⏳ 待实测 |
| AC-7 | 历史与作者脱敏 | 克隆内 `--all-history`；`git log --format='%ae'` | ⏳ 待实测 |
| AC-8 | 远端与 npm | `git ls-remote --tags`；`node bin/shipgate.mjs update --check`；`npm view` | ⏳ 待实测 |
| AC-9 | 质量闸 | `node bin/shipgate.mjs quality .` | ⏳ 待实测 |

## 3. 影响面

| 面 | 说明 |
|---|---|
| 功能 | 零变化：只改文档字面量、测试夹具、migrate 默认源与发布元数据 |
| 并行工作区 | `skills/dev-host-init/**` 的未提交改动属于并行 CHG，本 CHG 不提交、不清场；其中 1 处本机路径按 §4 顺手改字面量，若被并行改动覆盖由敏感扫描在提交前兜住 |
| 历史 | 远端 `main` 重写为单个脱敏根提交；旧 tag 删除；本地 `main` 会与远端分叉，恢复命令写入发布记录 |
| npm | 只发布 `0.3.0`；旧版本 deprecate 需登录凭据，本机未登录 → 记录为待主人执行项，不做 unpublish |
| 扫描器 | 规则用片段拼接，不把真实值写进源码；输出不回显命中内容 |

## 4. 真机/远端执行记录（待填）

| 项 | 值 |
|---|---|
| 备份 bundle | ⏳ |
| 远端强推 | ⏳ |
| 旧 tag 删除 | ⏳ |
| `v0.3.0` 发布 | ⏳ |
| npm 旧版本 deprecate | ⏳（需登录） |
| 本地工作区恢复命令 | ⏳ |
