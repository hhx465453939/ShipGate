# TASK — 公开仓库脱敏

CHG：`CHG-20261129-public-repo-desensitization` ｜ 契约：PRD.md / SPEC.md / TRACEABILITY.md

dod: spec

- [ ] M1 敏感扫描器 `scripts/check-sensitive.mjs` + 单测（自检不触发自身）
- [ ] M2 工作树逐文件清理（家目录 / 私有卷 / 开发盘 / 审批 ID / handle）
- [ ] M3 `migrate-skillpack` 去默认私有源；缺源显式报错
- [ ] M4 防回归接线（package.json scripts、CI、AGENTS）
- [ ] M5 版本 0.3.0 + 全量闸绿
- [ ] M6 备份 bundle + 临时克隆 orphan 历史 + 历史扫描 0 命中
- [ ] M7 强推 main、删旧 tag、发布 v0.3.0
- [ ] M8 TRACEABILITY 填实测证据与恢复命令
