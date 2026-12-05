---
change_id: CHG-20261204-test-scratch-cleanup
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
extends: null
approved_by: maintainer
approved_at: 2026-12-04
---

# SPEC — 测试临时目录随进程退出自动清理

## 1. 上下文与既有接口

沿用（**不改**）：每个测试的断言、被测代码 `src/`、`scripts/`、CI 工作流（`node --test test/*.test.mjs` 的调用方式不变）。

### 1.1 基线（2026-12-04，Windows · Node v24.22.1）

```
$ git archive f15d182 | tar -x -C <临时目录> && cd <临时目录>
$ node --test test/*.test.mjs            # 全量
ℹ tests 138 / pass 133 / fail 1 / skipped 4
   （fail 1 是 sensitive.test.mjs 的「仓库当前工作树干净」：它对仓库自身跑 git ls-files，
     导出树里没有 .git，与本次改动无关；在仓库工作树上这条是通过的）
$ 系统临时目录里 sg-* / shipgate-* 的数量：跑之前 0 → 跑之后 64（sg-* 22 + shipgate-* 42，2445 KB）

$ node -e "process.on('exit', () => { process.exitCode = 7; })"  然后 echo $?
7                                           # 退出钩子里改退出码生效

$ fs.rmSync(inside, { recursive: true })，inside 里有一个指向 outside 的 junction
inside 已删除；outside/marker.txt 仍在       # 递归删除不跟随目录链接
```

## 2. 设计

### 2.1 `test/tmpdir.mjs`（新增，唯一的临时目录入口）

```js
scratch(prefix = 'scratch-')   // 在本进程的根目录下新建并返回一个临时目录
scratchRoot()                  // 本进程的根目录
removeTree(dir)                // 递归删除；不跟随目录链接
```

- 模块加载时用 `mkdtemp` 建根目录 `<系统临时目录>/sg-test-XXXXXX`，并注册 `process.on('exit')` 删除它。
- 用 `process.on('exit')` 而不是每个用例的 `after()`：不需要逐个文件、逐个用例登记，用例抛错时也执行得到。
- 清理失败：把 `process.exitCode` 置为 1，并用 `fs.writeSync(2, …)` 同步写出原因（退出钩子里只来得及做同步写，流式写是异步的，会被丢）。泄漏正是这个模块要消灭的东西，不能打印一行就放过。
- `fs.rmSync` 带 `maxRetries: 3, retryDelay: 50`：Windows 上文件被短暂占用（杀毒扫描、句柄延迟释放）时重试，而不是立刻判失败。
- 根目录前缀取短（`sg-test-`）：Windows 上路径多一层，少一个字符是一层保险。

### 2.2 15 个测试文件全部改用助手（纯机械替换）

| 原写法 | 改成 |
|---|---|
| `function tmp(prefix) { return fs.mkdtempSync(path.join(os.tmpdir(), prefix)); }`（topology、dsh-hooks、engines、gates-harness） | 删掉本地助手，`import { scratch as tmp } from './tmpdir.mjs'` |
| 固定前缀的包装函数与箭头函数（inject、spec、skills、security、loop-engine、machine-override、gate-mode-true-source） | 包装函数保留，函数体换成 `scratch('<原前缀>')` |
| 内联调用（core ×4、context-memory、sensitive、skillpack ×2） | 直接换成 `scratch('<原前缀>')` |

前缀一律不变（含 `core.test.mjs` 里带空格的 `'shipgate shim '`），测试语义不变。替换后不再用到 `os` 的文件删掉 `import os`（`skills.test.mjs` 还在用 `os.homedir()`，保留）。

### 2.3 回归测试 `test/tmpdir.test.mjs`（新增）

在子进程里跑临时生成的用例文件，实测助手的行为而不是读实现：

| 用例 | 守住什么 |
|---|---|
| `scratch()` 的目录位于本进程根目录之下，每次都是新目录 | 入口本身可用 |
| 子进程用例通过后退出：目录与根目录都没了，退出码 0 | 正常路径确实清理 |
| 子进程用例失败后退出：目录照样没了，退出码非 0 | 用例抛错不影响清理 |
| 子进程（直接跑脚本）的 `fs.rmSync` 被换成抛错：退出码非 0，stderr 写明未能清理，目录确实留下了 | 清理失败不会被静默放过 |
| 同样的失败经测试运行器传出：运行器的退出码非 0 | CI 里看的是运行器的退出码 |
| `removeTree` 删除含目录链接的目录：链接指向的根目录之外的目标完好 | 不跟随链接 |
| 扫描 `test/*.test.mjs`：没有任何文件直接调用 `mkdtempSync` | 以后新写的测试不许绕过助手 |

两条「清理失败」用例分工的依据（2026-12-05 实测）：用户直接跑 `node --test` 时，用例进程在退出那一刻写的 stderr 能看到；但在已经由一层运行器启动的测试进程里再套一层运行器去跑孙进程时，中间那层运行器会丢掉这段 stderr。所以 stderr 的断言在源头（直接跑脚本）做，退出码的断言经运行器做。助手因此用 `fs.writeSync(2, …)` 而不是 `process.stderr.write`：退出钩子里只来得及做同步写。

### 2.4 约束入文

- `AGENTS.md` 硬约束表加一行：测试的临时目录一律经 `test/tmpdir.mjs` 创建。
- `docs/ARCHITECTURE.md` 新增「测试」一节：写明入口、清理时机、失败即红、不跟随链接。

### 2.5 版本

不升。`package.json#files` 不含 `test/`，这次改动不改变 npm 包的运行时内容；`docs/ARCHITECTURE.md` 在包内，但只是文档。已发布过的 0.4.2 版本号不复用问题不存在：`0.4.2` 尚未打标签，这次改动随它一起发布。

## 3. 里程碑 → 独占文件

| M | 文件 | 改动 |
|---|---|---|
| M1 | `tasks/CHG-20261204-test-scratch-cleanup/{PRD,SPEC,TRACEABILITY}.md` | 立契约 |
| M2 | `test/tmpdir.mjs` | 新增助手 |
| M3 | 15 个 `test/*.test.mjs` | 改用助手 |
| M4 | `test/tmpdir.test.mjs` | 回归测试 |
| M5 | `AGENTS.md`、`docs/ARCHITECTURE.md` | 约束入文 |
| M6 | 提交 | 推 `main` → CI |

## 4. 验收判据（AC）

- **AC-1** `node bin/shipgate.mjs spec check` 退出码 0，输出含 `CHG-20261204-test-scratch-cleanup`。
- **AC-2** 先红：提交 `f15d182` 的导出树上全量跑一次，系统临时目录新增 64 个目录。后绿：修复后的工作树上全量跑两次，每次跑前跑后 `sg-*` / `shipgate-*` / `sg-test-*` 的数量都不变。
- **AC-3** `node --test test/tmpdir.test.mjs` 全过（§2.3 的七个用例）。
- **AC-4** `node --test test/*.test.mjs` 失败 0。
- **AC-5** `node scripts/migrate-skillpack.mjs --check` 退出码 0。
- **AC-6** `node scripts/check-sensitive.mjs` 退出码 0。
- **AC-7** `node bin/shipgate.mjs quality .` 退出码 0。
- **AC-8** `node bin/shipgate.mjs security .` 退出码 0。
- **AC-9** `AGENTS.md` 与 `docs/ARCHITECTURE.md` 都写明了 `test/tmpdir.mjs` 这条约定。
- **AC-10** 推送后 GitHub Actions `ci`（main）成功；CI 的 Node 20 / 22 / 24 三个版本上 §2.3 的用例全过。

## 5. 回滚

- `git revert` 本次提交：助手、回归测试与约束入文一并撤掉，15 个测试文件恢复原样。
- 被强杀的测试进程留下的 `sg-test-*` 根目录可随时手工删除，里面只有测试假数据。
