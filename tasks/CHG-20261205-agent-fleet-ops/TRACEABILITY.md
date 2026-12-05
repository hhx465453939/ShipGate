---
change_id: CHG-20261205-agent-fleet-ops
version: 2
status: approved
approved_by: maintainer
approved_at: 2026-12-05
---

# TRACEABILITY — 多 agent 运维 skill：`agent-fleet-ops`

对应 CHG：`CHG-20261205-agent-fleet-ops` ｜ SPEC v2 ｜ 新增随包分发的运维 skill（含本机档案）与两个脚本，不改安装器

## 1. 需求 → 设计 → 里程碑 → 验收

| # | PRD 目标 | SPEC 落点 | 里程碑 | 验收 |
|---|---|---|---|---|
| G1 | skill `agent-fleet-ops`（铁律、流程、配置卡、取证方法、故障案例） | §2.1、§2.2 | M2 | AC-7、AC-9、AC-12 |
| G2 | 只读盘点脚本 `fleet-inventory.mjs`（含「可见」实测、档案对比） | §2.3 | M2、M3 | AC-3、AC-4、AC-16、AC-17 |
| G3 | 规则拆分脚本 `fit-rule-file.mjs`（默认干跑） | §2.4 | M2、M3 | AC-5、AC-6、AC-13 |
| G4 | 分发面同步：skill 数 31 → 32，版本 0.4.2 → 0.5.0 | §2.6 | M4 | AC-8、AC-10 |
| G5 | 本机档案 `references/host-profile.md`（本机装了哪些 agent、目录怎么连、特有的坑） | §2.1、§2.7 | M2、M3 | AC-15、AC-17 |
| — | 部署落点：skill 装进 `~/.claude/skills` | §1 约束、M5 | M5 | AC-12、AC-18 |
| — | 契约成立、无回归 | — | M1 | AC-1、AC-2、AC-10、AC-11、AC-14 |

## 2. 验收执行记录（实测填写，不许预先勾选）

实测环境（2026-12-05）：Windows · Node v24.22.1 · npm 11.18.1 · aislop 0.23.0（与 CI 一致）。「先红」在隔离的临时目录里取证：`git archive HEAD` 导出基线树，只换入本 CHG 的测试文件，不回滚工作树。拆分脚本的所有演练都在假主目录里做，真实文件只在 AC-13 动一次。

| AC | 命令 / 场景 | 实测结果 | 时间 |
|---|---|---|---|
| AC-1 | `node bin/shipgate.mjs spec check` | 退出码 0：「22 个变更契约成立」，列表含本 CHG | 12-05 |
| AC-2 | 先红：基线树（`7b2f643`）+ 两个测试文件；后绿：工作树 | 先红退出码 1（6 个用例全失败：找不到 `skills/agent-fleet-ops/scripts/agents.json` 与 `fit-rule-file.mjs`）；后绿退出码 0（15 通过 / 0 失败） | 12-05 |
| AC-3 | 本机 `node skills/agent-fleet-ops/scripts/fleet-inventory.mjs`（部署前） | 退出码 1；「已装 19 / 表内 20；看得到 ShipGate 的：规则 11/18，skill 15/18」；隐患 error 2（antigravity `RULE_OVER_LIMIT` 36,286/24,000、`RULE_BLOCK_TRUNCATED` 区块起于第 29,442 字节）、warn 13、info 3。部署与拆分后的复测：退出码 0；「已装 19 / 表内 20；规则 17/18，skill 18/18」；error 0、warn 1（roo-code `SHIPGATE_NOT_VISIBLE`：它的规则文件一项没有 A 级证据，未接入）、info 3（共享技能根 14 个 agent、技能链接 14 个、zcode 技能链接）；本机档案「与实测一致」 | 12-05 18:41 |
| AC-4 | `test/fleet-ops.test.mjs`「盘点：报出……且全程不写盘」 | 通过：假主目录运行前后的文件清单（路径 + 大小 + mtime）逐项相同 | 12-05 |
| AC-5 | 真实 `~/.gemini/GEMINI.md` 的副本：干跑 → `--apply` → 再 `--apply` | 干跑退出码 0、不写盘（副本与原文件逐字节相同）；`--apply` 后主文件 36,286 → 22,858 字节（≤ 22,976），托管区块起止标记各 1 个，旁路文件 13,628 字节（≤ 24,000）带 `trigger: always_on` 与生成标记，`plugin.json` 已建；行守恒：原 476 行一行未丢，新增 7 行全是旁路文件的抬头；第二次 `--apply`：「有 22,858 字节……不需要拆分」，不写盘 | 12-05 |
| AC-6 | `test/fleet-ops-fit.test.mjs`（退出码 3 的用例） | 通过：旁路文件是外来文件、`--limit` 连前言都放不下 → 退出码 3，假主目录没有新文件 | 12-05 |
| AC-7 | `test/fleet-ops.test.mjs`「agents.json 与内置 harness 表一致；改坏任一条路径都能报出」 | 通过：原表 0 条问题；改坏 antigravity 规则文件、pi 的 harness 名、kimi 的接入状态 → 三条都能指名报出 | 12-05 |
| AC-8 | `node scripts/migrate-skillpack.mjs --check` | 退出码 0：「技能目录 32 个（27 full-dev + 5 shipgate）；命令 24；subagent 2」 | 12-05 |
| AC-9 | `node scripts/check-sensitive.mjs` | 退出码 0（261 个文件，0 命中；含公开分发的本机档案） | 12-05 |
| AC-10 | `node --test test/*.test.mjs` | 退出码 0：178 个用例，174 通过、0 失败、4 跳过，3.3 秒（跳过的 4 个是原有用例里写明「只在非 Windows 上跑」的，与本 CHG 无关） | 12-05 18:34 |
| AC-11 | `shipgate quality .` 与 `shipgate security .` | 均退出码 0：quality「score 90 ≥ 80，无 error 级发现」；security「本地静态安全审计通过（secrets + aislop-security，扫描 261 文件，0 error）」 | 12-05 |
| AC-12 | 本机部署后技能目录与仓库一致 | `~/.claude/skills/agent-fleet-ops/` 的 10 个文件与仓库 `skills/agent-fleet-ops/` 逐文件哈希相同（换行统一后）；`doctor` 显示 claude 32/32，其余 13 个有技能根的 harness 也各 32/32；两个链接根 `~/.agents/skills`、`~/.gemini/config/skills` 仍指向 `~/.claude/skills`（装一次多处可见）。目录里另有安装器留的 `SKILL.md.shipgate-bak.2026-12-05`（上一版 `SKILL.md` 的备份） | 12-05 18:42 |
| AC-13 | 本机真实 `~/.gemini/GEMINI.md` 拆分 | 已执行：干跑后 `--apply`（留备份），主文件 36,377 → 22,949 字节，托管区块从第 29,442 字节挪到第 16,014 字节、完整保留；10 个章节（13,428 字节）原样搬到旁路文件，主文件留 11 个章节。之后 `shipgate install` 重渲染托管区块（6,923 → 6,997 字节），现为 23,024 字节，≤ 24,000，余 976；区块占第 16,014–23,011 字节，完整落在上限内，起止标记各 1 个。旁路文件 `~/.gemini/config/plugins/user-rules-ext/rules/ext.md` 现 13,628 字节，带 `trigger: always_on` 与生成标记；`plugin.json` 已建。盘点不再报 `RULE_OVER_LIMIT`、`RULE_BLOCK_TRUNCATED`。待用户确认：Antigravity 新会话里是否读到了旁路文件（哨兵：让它复述「网络拓扑与公网访问规则」一节的最后一条铁律） | 12-05 17:35 拆分 · 18:42 复核 |
| AC-14 | 推送后 GitHub Actions `ci`（main） | **通过**。提交 `c1b9d84`（43 个文件）推送后，`ci` 运行 47515635294 的四个作业全部成功：`verify`（Node 20 / 22 / 24）与 `quality`。Node 24 的日志：178 个用例 177 通过、0 失败、1 跳过——跳过的是「`run()` 能启动 .cmd 垫片」，它只在 Windows 上跑；本机跳过的那 4 条在 Linux 上全部真跑并通过。quality 作业 score 90 ≥ 80、无 error 级发现；技能包体检、敏感扫描、`spec check`（24 个契约）都通过 | 12-05 19:40 |
| AC-15 | 本机档案：分节齐全、总表与实测一致、路径都在 agent 表里 | 档案存在，七个分节标题与 SPEC §2.7 逐字相同；一页总表 19 行 = 盘点「已装 19」；档案用例通过（每个 id 都在 `agents.json` 里，每条 `~/` 路径都是该 agent 在表里的路径或其上级，接入状态与表一致）；`check-sensitive` 0 命中 | 12-05 |
| AC-16 | 盘点顶部计数与「可见」行自洽（部署前） | 部署前：顶部「规则 11/18，skill 15/18」；19 行可见里规则 ✓ 11、✗ 7、— 1（qwen-code 没有 skill 机制），skill ✓ 15、✗ 3、— 1（workbuddy 没有合适的规则文件）；每个 ✗ 都有同一条 `SHIPGATE_NOT_VISIBLE` 点名（共 8 条：kiro、trae 各一条同时点了规则和 skill）。部署后（18:41）：顶部「规则 17/18，skill 18/18」；19 行可见里规则 ✓ 17、✗ 1（roo-code）、— 1（workbuddy），skill ✓ 18、— 1（qwen-code）；唯一的 ✗ 对应唯一的 `SHIPGATE_NOT_VISIBLE`（roo-code） | 12-05 |
| AC-17 | `PROFILE_DRIFT`：一致时不报，改掉一个 id 即报 | 用真档案：顶部「本机档案（取证 2026-12-05）：与实测一致，可以直接照它用」，无 `PROFILE_DRIFT`；把档案副本里的 `kimi` 改成 `kimi-x` 再跑：顶部变「与实测不一致」，`PROFILE_DRIFT` 写「本机实测多出：kimi；档案有而本机未探到：kimi-x；档案里有 agent 表里没有的 id……：kimi-x」。改的是临时副本，真档案没动 | 12-05 |
| AC-18 | Claude Code 新会话能列出 `agent-fleet-ops` | Claude Code 在本会话压缩后重建上下文时刷新的可用 skill 列表里有 `agent-fleet-ops`，描述以「多 agent 运维。本机装了哪些编码 agent……」开头，与仓库 `SKILL.md` 的 `description` 一致——说明它已从 `~/.claude/skills` 读到这个 skill。严格意义的全新窗口没有另开，留待用户新开窗口时顺手确认 | 12-05 18:44 |

## 3. 影响面与回归关注

| 面 | 说明 |
|---|---|
| 分发内容 | 新增一个 skill 目录（32 个）。已装机器重跑 `shipgate install` 后各 harness 的技能目录多出 `agent-fleet-ops/`；注入区块里的 skill 数与版本号变化，下次安装重渲染。本机落点是 `~/.claude/skills/agent-fleet-ops/`，由安装器安装并记入 manifest |
| 不改 | 安装器、四道闸的判定、harness 表、`commands/`、`agents/`——由 `CHG-20261205-rule-read-limit` 与 harness 覆盖扩展另立契约处理 |
| 拆分脚本 | 不进 `shipgate install`，不自动运行。只搬 `## ` 整段章节；写盘前备份；自检不过即报错。旁路文件走 Antigravity 的插件规则机制，目前只有内置文档证据，拆完需由 Antigravity 在新会话里确认 |
| 共享技能根 | 本机 `~/.gemini/config/skills`、`~/.agents/skills` 是指向 `~/.claude/skills` 的链接：装一次多处可见，删除也是多处同时消失 |
| 公开仓库 | skill 随 npm 包公开分发。本机**与 agent 运维有关的事实**（装了哪些 agent、技能目录怎么连、本机特有的坑）写进 `references/host-profile.md`，只写 `~/` 相对路径；用户名、主目录别名、内网地址、本地盘符绝对路径、凭据一律不写（`check-sensitive` 把关） |
| 本机档案的时效 | 档案是 2026-12-05 的事实。装/卸 agent、改链接、agent 升级后要回填；盘点脚本的 `PROFILE_DRIFT` 负责提醒 |

## 4. 交付记录

| 项 | 值 |
|---|---|
| 改动文件 | 新增 `skills/agent-fleet-ops/`：`SKILL.md`、`references/{agent-cards,evidence-and-verification,failure-casebook,host-profile}.md`、`scripts/{agents.json,fleet-inventory.mjs,inventory-inspect.mjs,inventory-issues.mjs,fit-rule-file.mjs}`；新增测试 `test/fleet-ops.test.mjs`、`test/fleet-ops-fit.test.mjs`；分发面（skill 数 31 → 32、版本 0.4.2 → 0.5.0）：`package.json`、`templates/agents-snippet.md`、`README.md`、`README.zh-CN.md`、`AGENTS.md`。`references/host-profile.md` 在部署后按本机最终状态重写过一遍（接入 15 个 harness、技能目录的副本数、五个写入者、14 条本机特有的坑） |
| 新增契约 | `tasks/CHG-20261205-agent-fleet-ops/{PRD,SPEC,TRACEABILITY}.md` |
| 本机部署 | 已执行：skill 装进 `~/.claude/skills/agent-fleet-ops/`（最后一次 `shipgate install --yes --hooks --prune` 在 2026-12-05 18:39，`doctor` 退出码 0）；真实 `~/.gemini/GEMINI.md` 已拆分（23,024 / 24,000 字节） |
| 发布 | 已随 0.5.0 发布（主人 2026-12-05 授权 commit / push / 发版）。`ci` 全绿后在 `c1b9d84` 上打轻量标签 `v0.5.0` 并推送，触发 `release` 运行 47515834158：`verify` → `publish` 都成功（19:42），npm 的 `latest` 指向 0.5.0。发布后从 npm 下载压缩包核对：完整性哈希（SHA-512）与 npm 登记的一致；包内 167 个文件与提交 `c1b9d84` 逐字节相同（按 git 对象哈希比对），含 `skills/agent-fleet-ops/` 的 10 个文件；按常规方式 `npm install shipgate-cli@0.5.0` 装到临时目录，命令入口能跑。npm 上一个版本是 0.4.1——0.4.2 只打了标签、没有触发发布流水线，它的改动随 0.5.0 一起上线 |
| 交付状态 | 已实现、已验收（AC-1 ～ AC-18 全部实测通过）、已部署到本机、已提交并推送（`c1b9d84`，2026-12-05 19:40）、已随 0.5.0 发布。待用户确认两项：Antigravity 新会话读到了旁路文件；新开的 Claude Code 窗口能列出 `agent-fleet-ops` |
