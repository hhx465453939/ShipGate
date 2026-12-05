---
change_id: CHG-20261205-rule-read-limit
version: 1
status: approved
approved_by: maintainer
approved_at: 2026-12-05
---

# TRACEABILITY — 规则文件读取上限：能测出来、能停用旧落点、重渲染不再复发

对应 CHG：`CHG-20261205-rule-read-limit` ｜ SPEC v1 ｜ 上限进 harness 表、ship 闸检查、`--prune` 停用旧落点、`dev-host-init` 渲染后收尾

## 1. 需求 → 设计 → 里程碑 → 验收

| # | PRD 目标 | SPEC 落点 | 里程碑 | 验收 |
|---|---|---|---|---|
| G1 | 测得出来：区块被截断是 error，仅上限之后丢是 warn；安装与体检给同一条结论和命令 | §2.2、§2.3 | M2、M3 | AC-3、AC-10 |
| G2 | 上限有唯一出处（harness 表 ↔ agent 表用测试钉住） | §2.1、§2.7 | M2、M3 | AC-4 |
| G3 | 旧落点安全停用（manifest 记过 + 哈希一致才删） | §2.3、§2.4 | M2、M3 | AC-5、AC-10 |
| G4 | 重渲染不再复发（自动拆分、区块写回） | §2.5 | M4 | AC-9 |
| G5 | 测试与文档跟上 | §2.6、§2.7 | M3、M5 | AC-6、AC-12 |
| — | 契约成立、无回归 | — | M1 | AC-1、AC-2、AC-7、AC-8 |

## 2. 验收执行记录（实测填写，不许预先勾选）

实测环境（2026-12-05）：Windows · Node v24.22.1 · aislop 0.23.0。「先红」在隔离的临时目录里取证（`git archive HEAD` 导出基线树，只换入新测试文件）。渲染器的端到端演练在假主目录里做（`USERPROFILE` 指向临时目录），真实文件只在 AC-10、AC-11 动一次。

| AC | 命令 / 场景 | 实测结果 | 时间 |
|---|---|---|---|
| AC-1 | `node bin/shipgate.mjs spec check` | 退出码 0；`✔ [spec] 23 个变更契约成立`，清单含 `CHG-20261205-rule-read-limit` | 2026-12-05 |
| AC-2 | 先红：基线树 + `test/rule-limit.test.mjs`；后绿：工作树 | **红**：退出码 1，`SyntaxError: The requested module '../src/lib/skills.mjs' does not provide an export named 'retireLegacyArtifacts'`（要测的函数在基线上不存在）。**绿**：工作树上该文件 10 条全过（全量日志里 10 条 `✔`） | 2026-12-05 |
| AC-3 | ship 闸分界（`test/rule-limit.test.mjs`） | 4 条全过：① 区块在上限之外 → `RULE_BLOCK_TRUNCATED`、error、`ok=false`，处理建议是 fit 脚本加 `--agent antigravity`；② 文件超限但区块完好 → 只有 warn 级 `RULE_FILE_OVER_LIMIT`，`ok=true`；③ 不超限 / harness 没声明上限 → 不报；④ 没有拆分预设的 harness（dsh）只给通用建议，区块缺失或版本旧时不重复报 | 2026-12-05 |
| AC-4 | 上限一致性用例 | `test/fleet-ops.test.mjs`「agents.json 与内置 harness 表一致；改坏任一条路径或任一读取上限都能报出」通过：真实的 `agents.json` 对 `BUILTIN` 差异为空；把 antigravity 的上限改成 24001 → 报 `antigravity.rules.limitBytes 是 24001，内置表是 24000`；删掉 dsh 的上限 → 报 `dsh.rules.limitBytes 是 没写，内置表是 65536`；没改坏的 zcode / kimi 不报。另一个方向也钉了：只改内置表里 kimi 的上限 → 报 `kimi.rules.limitBytes 是 没写，内置表是 9999` | 2026-12-05 |
| AC-5 | `retireLegacyArtifacts` 七种情形 | 3 条用例全过：只停用「manifest 记过且哈希一致」的条目、其余指名留下；干跑只分类不写盘、目录空了才删目录；目录本身是链接就不跟随、目录不存在就跳过、没声明旧落点的 harness 什么都不做 | 2026-12-05 |
| AC-6 | 本机 `node --test test/*.test.mjs` | 退出码 0：170 条，166 过、**0 失败**、4 条跳过（跳过的 4 条是原有用例自带的 `skip: process.platform === 'win32'`，与本 CHG 无关）。`test/topology.test.mjs` 由基线的 21/22 变为 22/22（原来那条 antigravity 红消失），并新增「没有内置 harness 把分发物写进它自己的旧落点」 | 2026-12-05 |
| AC-7 | 技能包体检、敏感扫描 | `migrate-skillpack.mjs --check` 退出码 0（32 个 skill = 27 full-dev + 5 shipgate，命令 24，subagent 2）；`check-sensitive.mjs` 退出码 0（269 个文件，0 命中） | 2026-12-05 |
| AC-8 | quality 闸、安全闸 | `shipgate quality .` 退出码 0（score 90 ≥ 80，无 error 级发现）；`shipgate security .` 退出码 0（269 个文件，0 error；日志另有一行「依赖漏洞审计未完成」——交付前核实了原因：仓库零依赖、没有 lockfile，`npm audit` 报 `ENOLOCK`，不是联网问题，也没有可审计的对象） | 2026-12-05 |
| AC-9 | 假主目录端到端跑 `render-now.py` | **通过**（`USERPROFILE` 指向临时目录，真实主目录各文件修改时间前后快照一致）。`GEMINI.md` 最终 21,615 字节，1 个 v4 区块、结束于第 21,614 字节（≤ 24,000）；旁路插件目录下 `plugin.json`（`user-rules-ext`）与 `rules/ext.md`（12,573 字节，`trigger: always_on`）都在；渲染前带区块的四份注入文件（`~/.claude/CLAUDE.md` 33,989、`~/.codex/AGENTS.md` 33,989、`~/.gemini/GEMINI.md`、`~/.pi/agent/APPEND_SYSTEM.md` 9,111 字节）各 1 个 v4 区块；不在对照表里的文件未动（kimi 一字节没变；通用 `~/AGENTS.md` 渲染后 0 个区块）；四份镜像内容相同；各留 1 份 `.hostinit-bak`。渲染日志：`[拆分]` 27,065 → 14,692 字节（上限 24,000，留余量 1,024；为托管区块预留 6,900），`[恢复] … shipgate inject --harness claude,codex,gemini,antigravity,pi`。**演练第一遍抓到一个真 bug**：收尾步骤里拆分脚本的相对路径少了一层目录，找不到脚本只打了 `[WARN]`，`GEMINI.md` 停在 33,989 字节——修正后第二遍才是上面的结果 | 2026-12-05 |
| AC-10 | 本机部署后（`GEMINI.md`、旧落点、manifest、doctor） | **通过**。`shipgate install --yes --hooks --prune` 退出码 0（先干跑、再把两个旧目录 tar 备份到 `~/.config/shipgate/backups/pre-0.5.0-20261205/`，54 + 24 个文件逐个对上）。安装时当场报出新检查的结果：`GEMINI.md` 共 36,377 字节、区块排在第 29,442–36,364 字节，并给出拆分命令。`fit-rule-file.mjs` 干跑 → `--apply` 后：`~/.gemini/GEMINI.md` **22,949 字节**，1 个 v4 区块、结束于第 22,936 字节，备份 `GEMINI.md.fleet-ops-bak.2026-12-05`（36,377 字节）在；再跑一次报「不需要拆分」。旧落点 `global_skills`、`global_workflows` 已停用（55 条全部命中 manifest），`~/.gemini/antigravity/` 本身还在。manifest：8 个 harness 全是 0.5.0，antigravity 32 个 skill + 24 个命令。`shipgate doctor` 退出码 0（8 个 harness 的产物与 manifest 一致），`shipgate status --strict` 退出码 0 | 2026-12-05 |
| AC-11 | 本机盘点复测 | **通过**。`fleet-inventory.mjs` 退出码 0：`隐患 error 0 / warn 9 / info 3`；antigravity 一块：`GEMINI.md 22,949 / 24,000 字节`，`可见 规则 ✓ ~/.gemini/GEMINI.md  skill ✓ ~/.gemini/config/skills`；`RULE_OVER_LIMIT`、`RULE_BLOCK_TRUNCATED`、`LEGACY_DIR` 对 antigravity 命中 0 条。剩下的 warn 是 `dsh EXT_UNMOUNTED`（aislop-hook 扩展落盘但没挂到 cordis）和 8 个未接入 agent 的 `SHIPGATE_NOT_VISIBLE`，都不在本 CHG 范围。PRD §5 的另一条：`~/AGENTS.md` 39,078 → 34,417 字节，ShipGate 区块 0 个，前 434 行与备份逐字相同 | 2026-12-05 |
| AC-12 | 文档与 skill 同步 | 逐个 grep 确认：`docs/GATES.md`（`RULE_FILE_OVER_LIMIT`、doctor 退出码说明）、`docs/HARNESS.md`（上限列、读取上限与过时落点两节、自定义 harness 的 `ruleLimitBytes`，共 4 处）、`docs/ARCHITECTURE.md`（ship 闸一句 + harness 字段说明）、`skills/shipgate-install/SKILL.md`（`RULE_BLOCK_TRUNCATED` 等 3 处）、`skills/dev-host-init/SKILL.md` 与 `commands/dev-host-init.md`（收尾两步）、`AGENTS.md`（硬约束两行）、两份 README（ship 闸判据）都读到了新增内容；旧的相反说法（「除 dsh 以外无上限」之类）0 命中（唯一一处「无上限」在 `docs/LOOP.md`，讲的是 `LOG.jsonl`，无关）。`skills/agent-fleet-ops` 三处同步：`agents.json`、`references/agent-cards.md`、`scripts/inventory-issues.mjs` | 2026-12-05 |

**交付前复测**（18:34–18:42，三个 2026-12-05 契约的改动合在一起之后）：

- 闸：`spec check` 24 个契约成立；全量 178 个用例 174 通过、0 失败、4 跳过（原有的平台条件用例），3.3 秒；技能包体检通过；敏感扫描 273 个文件 0 命中；quality 90 分、无 error；security 273 个文件 0 error。
- 本机最终状态：`~/.gemini/GEMINI.md` 23,024 / 24,000 字节（托管区块之后重渲染为 6,997 字节），区块占第 16,014–23,011 字节、完整落在上限内；`doctor` 与 `status --strict` 都报「15 个 harness 的产物与 manifest 一致」；盘点退出码 0，「规则 17/18，skill 18/18」，`RULE_OVER_LIMIT`、`RULE_BLOCK_TRUNCATED`、`LEGACY_DIR`、`EXT_UNMOUNTED` 命中 0 条，只剩 roo-code 一条 `SHIPGATE_NOT_VISIBLE`（不在本 CHG 范围）。

**推送后复测**（19:40–19:46，GitHub Actions，Linux）：

- 提交 `c1b9d84` 推送后，`ci` 运行 47515635294 四个作业全部成功（`verify` Node 20 / 22 / 24 + `quality` 90 分）。Linux 上 178 个用例 177 通过、0 失败、1 跳过：跳过的是只在 Windows 上跑的 `.cmd` 垫片用例；本机跳过的 4 条（`test/core.test.mjs` 的两条 quality 用例、`test/gate-mode-true-source.test.mjs` 的两条 pi 适配器用例，都是原有用例）在 CI 上全部真跑并通过。也就是说 178 条用例每一条都至少在一个平台上实际执行过。
- 发布：标签 `v0.5.0` → `release` 运行 47515834158（`verify` → `publish`）成功，npm `latest` = 0.5.0；已发布的包内 167 个文件与提交逐字节相同。

## 3. 影响面与回归关注

| 面 | 说明 |
|---|---|
| ship 闸 | `ok` 的含义变成「没有 error」。只有本 CHG 新增的 `RULE_FILE_OVER_LIMIT` 是 warn，且只在托管区块完好时出现 |
| 删除类动作 | `retireLegacyArtifacts` 逐条过「manifest 记过 + 哈希一致」，不跟随链接，目录空了才删；本机执行前另做手工备份 |
| 安装器边界 | 安装器只检测并给出拆分命令，不搬用户的规则正文；搬正文的只有写出它的 `dev-host-init` |
| 渲染器 | 新增两步收尾都是尽力而为；失败时渲染结果仍在，并给出命令 |
| 用户侧确认 | Antigravity 是否真的加载了旁路插件文件、新会话里是否读到完整托管区块——只有 Antigravity 自己能确认，记「待用户确认」 |

## 4. 交付记录

| 项 | 值 |
|---|---|
| 改动文件 | `src/harness/index.mjs`（`ruleLimitBytes`、`legacy`、`commands`）· `src/gates/ship.mjs`（`ruleFileFindings`，`ok` = 没有 error）· `src/lib/skills.mjs`（`retireLegacyArtifacts`）· `src/commands/deploy.mjs`（install 停用旧落点、doctor「过时落点」小节、status 列出提醒）· `skills/dev-host-init/scripts/render-now.py`（收尾两步）· `skills/dev-host-init/scripts/shipgate-mirrors.json`（新增）· `skills/agent-fleet-ops/{scripts/agents.json,scripts/inventory-issues.mjs,references/agent-cards.md}` · `test/rule-limit.test.mjs`（新增，10 条）· `test/topology.test.mjs` · `test/fleet-ops.test.mjs` · 文档：`docs/{GATES,HARNESS,ARCHITECTURE}.md`、`README.md`、`README.zh-CN.md`、`AGENTS.md`、`skills/shipgate-install/SKILL.md`、`skills/dev-host-init/SKILL.md`、`commands/dev-host-init.md` |
| 新增契约 | `tasks/CHG-20261205-rule-read-limit/{PRD,SPEC,TRACEABILITY}.md` |
| 本机部署 | 已执行：首次在 2026-12-05 17:51（`shipgate install --yes --hooks --prune`，旧落点停用、`GEMINI.md` 拆分），最后一次在 18:39（并入后续两个契约的改动后重跑，幂等）；`doctor` 退出码 0 |
| 发布 | 已随 0.5.0 发布（标签 `v0.5.0`，`release` 运行 47515834158 成功，npm `latest` = 0.5.0；详见上文「推送后复测」） |
| 交付状态 | 已实现、已验收（AC-1 ～ AC-12 全部实测通过）、已部署到本机、已提交并推送（`c1b9d84`）、已随 0.5.0 发布。待用户确认：Antigravity 新会话里读到了旁路插件文件和完整的托管区块 |
