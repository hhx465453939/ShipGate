---
change_id: CHG-20261204-test-scratch-cleanup
version: 1
status: approved
approved_by: maintainer
approved_at: 2026-12-04
---

# TRACEABILITY — 测试临时目录随进程退出自动清理

对应 CHG：`CHG-20261204-test-scratch-cleanup` ｜ SPEC v1

## 1. 需求 → 设计 → 里程碑 → 验收

| # | PRD 目标 | SPEC 落点 | 里程碑 | 验收 |
|---|---|---|---|---|
| G1 | 统一入口，进程退出时自动删除 | §2.1、§2.2 | M2、M3 | AC-2、AC-3、AC-4 |
| G2 | 清理失败让运行变红 | §2.1 | M2、M4 | AC-3 |
| G3 | 回归测试守住 | §2.3 | M4 | AC-3、AC-10 |
| G4 | 约束入文 | §2.4 | M5 | AC-9 |
| — | 契约成立、无回归 | — | M1、M6 | AC-1、AC-5、AC-6、AC-7、AC-8 |

## 2. 验收执行记录（实测填写，不许预先勾选）

实测环境：Windows · Node v24.22.1 · aislop 0.22.3（CI 固定 0.23.0）。「先红」在隔离的临时目录里取证：`git archive f15d182` 导出基线树，不回滚工作树。基线取证于 2026-12-04，其余于 2026-12-05。

| AC | 命令 / 场景 | 实测结果 | 时间 |
|---|---|---|---|
| AC-1 | `node bin/shipgate.mjs spec check` | ✅ 退出码 0：`✔ [spec] 21 个变更契约成立（…）`，列表含 `CHG-20261204-test-scratch-cleanup` | 2026-12-05 |
| AC-2 | 先红：基线树全量跑一次；后绿：修复后的工作树全量跑两次 | ✅ 红：基线树上全量跑一次，系统临时目录里 `sg-*` / `shipgate-*` 的目录数 0 → 64（`sg-*` 22 + `shipgate-*` 42，2445 KB）。绿：修复后的工作树上全量跑两次，每次都是 0 → 0 | 2026-12-04（红）/ 2026-12-05（绿） |
| AC-3 | `node --test test/tmpdir.test.mjs` | ✅ `tests 7 / pass 7 / fail 0`，连续三次结果相同，跑完临时目录 0 → 0。过程记录两处：(1) 首版三个子进程用例报 `ENOENT … paths.json`——外层运行器给测试进程设的 `NODE_TEST_CONTEXT` 被原样传给内层 `node --test`，内层认定是递归调用而跳过用例，还打一行 `node:test run() is being called recursively within a test file. skipping running files.` 且退出码仍为 0；去掉该变量后恢复。(2) 首版「清理失败」用例经运行器断言 stderr，实测 `actual: ''`——在已经由一层运行器启动的测试进程里再套一层运行器，中间那层会丢掉孙进程在退出那一刻写的 stderr（`process.stderr.write` 与 `fs.writeSync` 两种写法都丢）；而直接跑 `node --test` 时这段信息能看到。于是拆成两条用例：直接跑脚本在源头断言 stderr，经运行器断言退出码 | 2026-12-05 |
| AC-4 | `node --test test/*.test.mjs` | ✅ `tests 145 / pass 141 / fail 0 / skipped 4`。改动前是 `138 / 133 / 0 / 4`：多出的 7 条正是新增的回归用例，4 条 skipped 前后相同 | 2026-12-05 |
| AC-5 | `node scripts/migrate-skillpack.mjs --check` | ✅ 退出码 0：`技能目录 31 个（26 full-dev + 5 shipgate）；命令 24；subagent 2`，`✔ 迁移体检通过` | 2026-12-05 |
| AC-6 | `node scripts/check-sensitive.mjs` | ✅ 退出码 0：`敏感扫描通过（242 files，0 命中）` | 2026-12-05 |
| AC-7 | `node bin/shipgate.mjs quality .` | ✅ 退出码 0：`score 90 ≥ 80，无 error 级发现`（本机 aislop 0.22.3） | 2026-12-05 |
| AC-8 | `node bin/shipgate.mjs security .` | ✅ 退出码 0：`本地静态安全审计通过（secrets + aislop-security，扫描 242 文件，0 error）` | 2026-12-05 |
| AC-9 | `AGENTS.md` 与 `docs/ARCHITECTURE.md` 的约定 | ✅ `AGENTS.md` 硬约束表新增一行「测试的临时目录一律经 `test/tmpdir.mjs` 的 `scratch()` 创建」（`grep -c '^| 测试的临时目录一律经' AGENTS.md` → `1`）；`docs/ARCHITECTURE.md` 新增「## 测试」一节（`grep -c '^## 测试'` → `1`） | 2026-12-05 |
| AC-10 | 推送后 GitHub Actions `ci`（main）；Node 20 / 22 / 24 上回归用例全过 | ✅ 提交 `f0d7a27` 推送后，`ci` 工作流 `completed / success`，四个任务各自 success：`verify (20)`、`verify (22)`、`verify (24)`、`quality`——https://github.com/hhx465453939/ShipGate/actions/runs/47468165842 。7 条回归用例在 Linux 的三个 Node 版本上全过；`quality` 用的是 CI 固定的 aislop 0.23.0，补上了本机 0.22.3 验证不到的那一环 | 2026-12-05 |

## 3. 影响面与回归关注

| 面 | 说明 |
|---|---|
| 分发内容 | 无。`test/` 不在 `package.json#files` 内；`docs/ARCHITECTURE.md` 在包内，但只是文档。已装机器的 skills / commands / 注入区块都不受影响，不需要重跑 `install` |
| 版本号 | 不升：没有运行时变化 |
| 测试语义 | 15 个测试文件只换了建目录的方式，前缀与断言不变；14 个文件删掉了不再使用的 `import os`（`skills.test.mjs` 还在用 `os.homedir()`，保留） |
| 路径层级 | Windows 上测试里的路径多一层 `<temp>/sg-test-XXXXXX/`。本机全量实测通过；CI 是 Linux，路径上限更宽 |
| 清理失败即红 | 以前清理根本不存在，所以不会让既有通过的用例变红；变红的只有真正删不掉根目录的运行 |
| 强杀 | 进程被 `kill -9` 或断电时根目录会留下：一个 `sg-test-*` 目录，不是 64 个 |
| 在别的测试里再套 `node --test` | 外层运行器设置的 `NODE_TEST_CONTEXT` 要从子进程环境里去掉，否则内层静默跳过所有用例且退出码为 0。这次踩到后已在 `tmpdir.test.mjs` 的 `runChild` 里处理并写明原因 |
| 不动 | `src/`、`scripts/`、CI 工作流、`package.json`、`skills/`、`commands/`、`agents/` |

## 4. 交付记录

| 项 | 值 |
|---|---|
| 改动文件 | `test/tmpdir.mjs`（新增：`scratch` / `scratchRoot` / `removeTree`，进程退出时删除根目录）· `test/tmpdir.test.mjs`（新增，7 用例）· 15 个 `test/*.test.mjs`（改用助手）· `AGENTS.md`（硬约束表加一行）· `docs/ARCHITECTURE.md`（新增「测试」一节） |
| 新增契约 | `tasks/CHG-20261204-test-scratch-cleanup/{PRD,SPEC,TRACEABILITY}.md` |
| 发布 | 不涉及（未升版本，随 0.4.2 发布） |
| 交付状态 | 代码、文档、本机验收（AC-1 ~ AC-9）与 CI（AC-10）均已完成；发布不涉及（未升版本，随 0.4.2 发布） |
