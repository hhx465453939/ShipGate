---
change_id: CHG-20261205-eol-tolerant-check
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
extends: null
approved_by: maintainer
approved_at: 2026-12-05
---

# SPEC — 体检比内容时忽略换行符；安装器照旧按字节

## 1. 上下文与既有接口

沿用（**不改**）：`hashTree`（manifest 记的是整棵目录的原始摘要）、`installSkills` 的跳过条件与覆盖行为、`retireLegacyArtifacts`（删除类动作：记录哈希 = 落盘哈希才删）、`ruleFileFindings`、命令 / 子代理 / 注入区块的判定、`fleet-inventory.mjs`。

### 1.1 基线（2026-12-05，Windows · Node v24.22.1）

```
$ git -c core.autocrlf=false archive ecd0d88 skills | tar -x -C <临时目录>   # 提交里的原始字节（= npm 包里的字节）
$ node <只读探针> <仓库> <临时目录>      # runShipGate({ harnesses, manifest, skillsSource: <临时目录>/skills })
{"ok":false,"summary":"378 处产物不一致","harnesses":15,"errors":378,"skillMismatch":378,"otherErrors":[]}
$ node <只读探针> <仓库> <仓库>
{"ok":true,"summary":"15 个 harness 的产物与 manifest 一致","harnesses":15,"errors":0,"skillMismatch":0,"otherErrors":[]}
```

取证注意：`git archive` 不带 `-c core.autocrlf=false` 时会按本机设置把文本转成 CRLF，拿到的不是提交里的原始字节。

## 2. 设计

### 2.1 `src/lib/fsx.mjs`：新增 `sameText(a, b)`

- 两个路径的文件逐字节相同 → `true`。
- 任一方含 NUL 字节 → `false`。二进制按字节比；`git` 也从不转换这类文件的换行符，所以「只差换行符」在这里是真差异。
- 否则把两边的 `\r\n` 都看成 `\n` 再比较。只归一 CRLF，单独的 `\r` 不动——与 `core.autocrlf` 的行为一致。

### 2.2 `src/lib/skills.mjs`：`sourceTreeDrift(srcDir, destDir, { ignoreEol = false } = {})`

- 默认值保持现状（逐字节），`installSkills` 的调用不动。
- `ignoreEol: true` 时：哈希不同才再用 `sameText` 比一次，相同就不算漂移。哈希相同的文件不多读盘。

### 2.3 `src/gates/ship.mjs`：`runShipGate` 传 `{ ignoreEol: true }`

只改 skill 这一项。注释改写，说明这里为什么比安装器松：体检可能跑在另一份副本上（npm 包是 LF、`autocrlf` 检出是 CRLF），为这个让人重装是误报；安装器保持逐字节，重装后目的目录一定等于它运行的那份源。

### 2.4 测试 `test/drift-eol.test.mjs`（新增）

| 用例 | 守住什么 |
|---|---|
| 只差换行符不报：源 LF / 目的 CRLF；源 CRLF / 目的 LF；目的目录里两种换行混用 | G1 |
| 真漂移照旧报：目的文件改了一行；目的目录少了 `scripts/` 下的一个源文件；`SKILL.md` 缺失 | G2 |
| 二进制逐字节：含 NUL 的文件只差一个 CR，仍报漂移 | G3 |
| 单独的 `\r` 不归一：`a\rb` 对 `a\nb` 仍报 | G1 的边界 |
| 安装器不变：`sourceTreeDrift()` 默认值把只差换行符判成漂移；端到端——`installSkills` 装好后把一个已部署文件的换行符翻过来，体检不报，`installSkills` 仍重装这一个，装完与源逐字节相同 | G4 |
| 目的自加的文件不算漂移 | 原有行为不回归 |

### 2.5 文档与 skill 同步

- `docs/GATES.md` ship 闸细节第 1 条：写明「与源一致」指内容一致、换行符不计，安装器仍按字节。
- `docs/HARNESS.md` skills 分发判据一段：补一句体检的宽松判据与原因。
- `skills/shipgate-install/SKILL.md`：矩阵后的说明加一条；§五 排障表加一行「`doctor` 报 skill 与源不一致」。
- `skills/agent-fleet-ops/references/failure-casebook.md`：新增 FC-18。

### 2.6 版本

不升。改动进了 npm 包的运行时内容（`src/`、`docs/`、`skills/`），已装用户要拿到修复需要发新版；发不发、何时发由主人决定，本 CHG 只保证 `main` 上是对的。本机用的 `shipgate` 链接到仓库工作区，提交后即生效；分发到各 agent 的 skill 副本要重跑一次 `shipgate install`。

## 3. 里程碑 → 独占文件

| M | 文件 | 改动 |
|---|---|---|
| M1 | `tasks/CHG-20261205-eol-tolerant-check/{PRD,SPEC,TRACEABILITY}.md` | 立契约 |
| M2 | `test/drift-eol.test.mjs` | 先红 |
| M3 | `src/lib/fsx.mjs`、`src/lib/skills.mjs`、`src/gates/ship.mjs` | 实现 |
| M4 | `docs/GATES.md`、`docs/HARNESS.md`、`skills/shipgate-install/SKILL.md`、`skills/agent-fleet-ops/references/failure-casebook.md` | 同步 |
| M5 | 本机：`shipgate install --yes --hooks --prune` → `doctor`、`status --strict`、只读探针 | 部署验证 |
| M6 | 提交 → push → CI | |

## 4. 验收判据（AC）

- **AC-1** `node bin/shipgate.mjs spec check` 退出码 0，输出含 `CHG-20261205-eol-tolerant-check`。
- **AC-2** 先红：提交 `ecd0d88` 的导出树 + `test/drift-eol.test.mjs`，「只差换行符不报」一类的用例失败。后绿：工作树上该文件全过。
- **AC-3** `node --test test/drift-eol.test.mjs` 全过（§2.4 各行）。
- **AC-4** 本机只读探针：以 LF 源查本机 `ok=true`、`errors=0`（修复前 378）；以工作区为源仍 `ok=true`。
- **AC-5** 安装器不变：新用例「安装器仍重装被翻了换行符的文件」通过，全量测试里 `installSkills` 相关的原有用例照常通过。
- **AC-6** `node --test test/*.test.mjs` 失败 0。
- **AC-7** `node scripts/migrate-skillpack.mjs --check`、`node scripts/check-sensitive.mjs` 退出码 0。
- **AC-8** `shipgate quality .`、`shipgate security .` 退出码 0。
- **AC-9** §2.5 的四处都读到了新内容。
- **AC-10** 本机部署后 `shipgate doctor` 与 `shipgate status --strict` 退出码 0。
- **AC-11** 推送后 GitHub Actions `ci`（main）成功；CI 的 Node 20 / 22 / 24 三个版本上新用例全过。

## 5. 回滚

- `git revert` 本次提交：体检恢复逐字节比较（误报回来），没有数据需要迁移。
