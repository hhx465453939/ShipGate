# M2 验证记录 — `shipgate kits` 命令 + `--with-frontend-kit` + doctor

- 提交：`96f50c0`（`feat(kits): 新增 shipgate kits 可选部署命令与 install --with-frontend-kit`）
- 改动文件：`src/commands/kits.mjs`、`src/cli.mjs`、`src/commands/deploy.mjs`、`test/frontend-kit-cli.test.mjs`

## 检查结果

| 检查 | 命令 | 结果 |
|---|---|---|
| CLI 子进程测试 | `node --test test/frontend-kit-cli.test.mjs` | `EXIT=0`，tests 6 / pass 6 / fail 0 |
| 既有 engines CLI 回归 | `node --test test/engines-cli.test.mjs` | 全绿（含在 253 全量套件中 fail 0） |

## 覆盖要点

- `kits status --json`：空 HOME 返回 `ok=true`、7 个 MIT 源码条目（`exists=false`）、12 条开发链接，不要求 git / 不联网。
- 非法子命令 `kits nope` 与非法目标 `kits install nope` 均退出码 `2` 并列出可选值（`status | install | update`、`all | frontend | <repo-id>`）。
- `install --dry-run --with-frontend-kit` 输出部署计划（MIT 白名单浅克隆 + `INDEX.md` + 素材链接）。
- `install --yes --with-frontend-kit --skip-midscene` 在无 git 离线环境仍退出 `0`：前端参考库告警但不阻断 harness 注入（`~/.qwen/QWEN.md` 落盘、kits 目录未创建）。
- `install --yes` 不带开关默认不部署前端参考库（不创建 kits 目录、不打印前端参考库部署段）。
- `doctor --json` 暴露 `frontendKit` 状态且退出码仍为 `0`。
