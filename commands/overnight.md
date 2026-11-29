---
description: 彻夜/无人值守任务的睡前布置与早上验收清单
---

# /overnight - 彻夜任务手册

读取 skill `overnight-playbook` 并处理 `$ARGUMENTS`。

## 睡前清单（逐条执行，不许跳）

1. 契约与任务：`tasks/CHG-<id>/` 三件套成立；`TASK.md` 有复选框 DoD。
2. 预算给死：`--budget 8h`（或 `,2M-tokens`）；金额预算必须先给 `--price`。
3. 工作区可恢复：`git status` 确认没有他人未提交改动在跑；不要在受保护工作区做清场。
4. 关掉进程内续跑：pi `/goal stop`、`/auto off`。
5. 冒烟：`shipgate loop --task <TASK.md> --max-rounds 1`（或 `--dry-run`）确认 harness 能起。
6. 正式开跑：
   ```bash
   shipgate loop --task <TASK.md> --harness pi --budget 8h --overnight --fallback claude
   ```

## 早上验收

```bash
ls shipgate/            # COMPLETE / GRACEFUL-STOP / BLOCKED
shipgate loop status
shipgate stats
git log --oneline -20
```

- `COMPLETE.md` → 复核闸，不要只信报告。
- `GRACEFUL-STOP.md` → 复制里面的一行 resume 命令继续。
- `BLOCKED.md` → 拆任务 / 换 harness / 补 FACTS 后 resume。
- 什么都没写但有 round → 被 kill 了，直接 `--resume`。

## 夜间红线

- 不并行写同一工作区；不在夜里跑 `security` 主动探测。
- 状态只写 repo 内 `shipgate/`；不要往 `~/` 或 C 盘根目录堆 session 文件夹。
- 报告不等于完成：runner 只证明「DoD 闸通过」，代码质量仍要早上人工 review。
