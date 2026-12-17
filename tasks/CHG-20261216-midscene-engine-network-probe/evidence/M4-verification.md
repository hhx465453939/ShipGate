# M4 验证证据 — `shipgate-midscene` 路由技能、跨技能联动与 `migrate-skillpack.mjs` 修复

- 日期：2026-12-17
- 范围：新增 `skills/shipgate-midscene/SKILL.md`；更新 `shipgate` / `shipgate-install` / `debug-ui` / `code-debugger` / `ux-experience-audit` / `api-first-modular`；修复 `scripts/migrate-skillpack.mjs`；追加 `test/skillpack.test.mjs`
- 模板区块字节：本 M 未改动 `templates/agents-snippet.md`

## 1. 红测留证（实现前）

命令：`node --test test/skillpack.test.mjs`

结果：`EXIT=1`，tests 5 / pass 3 / fail 2：

- `--check：内置 shipgate-* skill 缺 description 也要报错（不再被 SKIP_SKILLS 漏检）` 失败（旧代码跳过 `SKIP_SKILLS`，内置 skill 的缺陷漏检）；
- `--check：技能总数按 skills/ 目录动态统计，不再硬编码 + 5` 失败（旧代码硬编码 `+ 5`）。

## 2. 绿测结果（实现后）

命令：`node scripts/migrate-skillpack.mjs --check`

结果：`EXIT=0`，输出：`技能目录 33 个（27 full-dev + 6 shipgate）；命令 24；subagent 2` → `✔ 迁移体检通过`（全部技能目录 frontmatter 全量校验，含 `shipgate-midscene`）。

命令：`node --test test/skillpack.test.mjs test/harness-coverage.test.mjs`

结果：`EXIT=0`，tests 13 / pass 13 / fail 0；Kiro/Roo Code 最严 frontmatter 校验（33 个 skill 全部满足 `name` 等于目录名、小写连字符、`name + description` ≤ 1,024 字符）保持通过。

## 3. 门禁结果

| 门禁 | 命令 | 结果 |
|---|---|---|
| 敏感扫描 | `node scripts/check-sensitive.mjs` | `EXIT=0`，294 files，0 命中 |
| 质量闸 | `node bin/shipgate.mjs quality --changes` | `EXIT=0`，score 100 ≥ 80，无 error |
