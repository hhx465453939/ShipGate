# AGENTS.md — ShipGate 项目约定

本文件是给在本仓库工作的编码 agent 看的。人读 README.md 就够。

## 这个项目是什么

ShipGate = 代码出厂前的闸链。四道闸：`spec`（契约）、`quality`（AI slop）、`security`（授权范围内的安全审计）、`ship`（把 skills/注入/硬门控装到各个 harness）。

目录地图：`bin/` CLI 入口 · `src/gates/` 闸判据 · `src/loop/` 进程外续航与记忆层 · `src/harness/` 适配 · `src/inject/` 托管区块 · `src/lib/` 零依赖工具 · `skills/` 随包分发的 35 个 skill · `commands/` 24 个 slash command · `agents/` 2 个 subagent · `assets/gates/` vendored 硬门控 · `scripts/migrate-skillpack.mjs` 技能包迁移 · `docs/` · `test/`。

多 agent 装了什么、配置在哪、怎么验证「真读到了」：见 `skills/agent-fleet-ops`（本机档案在它的 `references/host-profile.md`）。

## 改代码前必须做

1. 读 `tasks/CHG-<id>/` 下最近一份成立的契约（PRD + SPEC + TRACEABILITY 三件齐全，SPEC status 非 draft）。
2. 没有契约 → 先立契约，再动手。**没有契约的改动不算完成。**
3. 改完跑：
   ```bash
   node --test test/*.test.mjs
   node scripts/migrate-skillpack.mjs --check
   node scripts/check-release-consistency.mjs
   node scripts/check-sensitive.mjs
   node bin/shipgate.mjs spec check
   ```
4. 把 TRACEABILITY 的"验收执行记录"逐条填成实测结果，不许预先勾选。

## 文档同步约定

- 每次合入、链接或接入新的开发相关能力（引擎、外部项目、随包 skill、参考库）时，同步更新 `README.md` 与 `README.zh-CN.md`：在能力总览和对应小节写清「能做什么、怎么调用、上游或托管链接」，并保持双语一致；只把名字加进技能清单或计数不算完成。
- 同步受影响的一致性锚点（技能数、托管区块版本、`docs/`、对应 skill、发布校验清单），并跑完 `改代码前必须做` 的全部校验。

## 硬约束

| 约束 | 原因 |
|---|---|
| 运行时零依赖（只用 Node 内置模块） | 目标机器 8 GiB 内存常年吃紧，依赖会让 install 变成不确定事件 |
| 注入只写托管区块，不整体覆写 | 用户的 CLAUDE.md / AGENTS.md 是长期手写资产 |
| 安装器不搬用户的规则正文 | 规则文件超出 agent 的读取上限时只报数字、给拆分命令（`agent-fleet-ops` 的 `fit-rule-file.mjs`）；挪哪一段是主人的决定 |
| harness 表里的读取上限（`ruleLimitBytes`）只写有程序级证据的 | 写小了 ship 闸误报，写大了漏报；同一个数在 `skills/agent-fleet-ops/scripts/agents.json` 里还有一份，测试钉死两处相等 |
| security 闸不得注册为自动钩子 | 主动探测在错误范围上违法 |
| 不 fork aislop / cbh | 上游迭代快，fork = 永久 merge 负债 |
| 删除类动作只作用于 manifest 记录且 hash 匹配的路径 | `--prune` 不能变成误删工具 |
| skill 的 `SKILL.md` 必须带 `name:` 与 `description:` | 缺了会被加载但永不触发（静默失败） |
| agent 的 `.md` 必须带 `name:` 与 `description:` | Claude Code 只按 frontmatter 的 `name` 注册 subagent，文件名不是回退；缺了整个文件不加载，而安装器照报「agents N 个」（静默失败） |
| command 不得写死 `.claude/skills/x.md` 路径 | 迁移后是目录，且各 harness 路径不同；按 skill 名引用 |
| `--ask` 在非 TTY 必须退化 | 否则 agent 调用会永久挂起 |
| 不在实例目录做 git 清场 | 工作区脏 = 正在运行的状态 |
| Loop 运行态只写 repo 内 `shipgate/`（`/shipgate/` 已 gitignore） | 全局目录堆 session 文件夹不可复现、不可删 |
| 每轮注入 ≤4KB（STATE ≤2KB + FACTS 切片 + 指令） | 超了就是设计错，回去砍，不许调大上限 |
| `shipgate loop` 与 pi 的 `/goal`、`/auto` 二选一 | 两套续跑同开会叠加，行为不可预测 |
| 测试的临时目录一律经 `test/tmpdir.mjs` 的 `scratch()` 创建 | 直接在系统临时目录里建目录没人清理：每跑一次全量测试留下 64 个，新旧残留混在一起分不清哪次的。`test/tmpdir.test.mjs` 会拦住绕过助手的写法 |

## 代码风格

- ESM，`.mjs`，Node ≥ 20，无构建步骤。
- 函数短，单一职责；`Verdict` 是闸层唯一输出形态。
- 错误要么抛出（配置损坏、用法错误），要么转成 Verdict（闸不通过）。**不吞异常**。
- 不写解释"代码在做什么"的注释；只写"为什么这样做"。
- 新增闸/适配器时同步更新 `docs/` 与对应 skill。

## 提交规范

```
<type>(<scope>): <summary> [CHG-<id>]

type: feat | fix | docs | refactor | test | chore
```

一次提交只做一件事；提交信息里带 CHG id。

## 不要做的事

- 不要把 `scoreable=false` 判成通过。
- 不要为了过闸调低阈值、删测试、加批量豁免。
- 不要把第三方的 85 个 hunt-* skill 复制进本仓库（体积与迭代频率都不合）。
- 不要把 Midscene 或 midscene-skills 的源码复制进本仓库（只内嵌链接、网络探测与托管克隆逻辑）。
- 不要在没读契约的情况下改 `src/gates/` 的判定逻辑。
