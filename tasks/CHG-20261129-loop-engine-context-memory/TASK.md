# TASK — Loop Engine + Context Memory Layer

CHG：`CHG-20261129-loop-engine-context-memory` ｜ 契约：PRD.md / SPEC.md / TRACEABILITY.md

dod: spec

## 交付清单

- [ ] M1 STATE/FACTS/LOG 协议 + `src/loop/state.mjs`（≤2KB/≤8KB/append-only）
- [ ] M2 预算制 + 断点续跑 + 卡死检测 + GRACEFUL-STOP + `src/loop/{budget,task,guard,runner,report}.mjs`
- [ ] M3 压缩三档 + FACTS 生成器 + 四个技能 + `src/commands/{loop,context,facts,stats}.mjs`
- [ ] M4 驱动矩阵（pi/dsh/claude/codex/gemini）+ custom loop + `shipgate stats`
- [ ] M5 单测 + 技能包校验 + spec check 全绿
- [ ] M6 文档：docs/LOOP.md、README、AGENTS.md、.gitignore
