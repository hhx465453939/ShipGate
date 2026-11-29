---
description: 进程外续航——反复驱动 harness 直到 DoD 达成（可彻夜、可 kill 后 resume）
---

# /loop - 进程外续航

读取 skill `loop-runner` 并处理 `$ARGUMENTS`。

## 执行顺序

1. **确认契约**：属于哪个 `tasks/CHG-<id>/`？没有就先用 `ai-spec` 立契约，不要直接开跑。
2. **确认 TASK.md**：复选框就是 DoD；没有 TASK.md 就先写一个（标题 + `dod: spec,quality` + 复选框清单）。
3. **确认没有进程内续跑叠加**：pi 先 `/goal stop`、`/auto off`。两套续跑同开会不可预测。
4. **开跑**（默认 harness = pi）：
   ```bash
   shipgate loop --task <TASK.md> --budget <8h> [--overnight] [--fallback claude]
   ```
5. **拿不准先冒烟**：`shipgate loop --task <TASK.md> --dry-run`（不落盘、只报注入字节与下一步）。

## 你可以直接用的子命令

```bash
shipgate loop status        # 轮次 / 预算余量 / 卡死计数
shipgate loop plan-next     # 纯离线算下一步
shipgate loop drivers       # 各 harness 的 headless 命令与 resume 参数
shipgate stats              # tokens / 每轮注入 p50-p95 / 闸命中
shipgate context compact --deep   # 失忆或超限时写压缩指令
```

## 什么时候停

- 退出码 `0`：DoD 达成 → 读 `shipgate/COMPLETE.md`，**再自己跑一遍闸复核**。
- 退出码 `5`：预算用尽 → 读 `shipgate/GRACEFUL-STOP.md`，复制里面的 resume 命令。
- 退出码 `4`：卡死阻断 → 读 `shipgate/BLOCKED.md`，按人工决策点拆任务后 `--resume`。
- 退出码 `2`：用法/harness 缺失 → 按报错修配置，不要改闸阈值绕过。

## 不要做

- 不要在同一个工作区并行跑多个 loop（会互相覆盖）。
- 不要用 `--no-gates` 掩盖契约/质量缺口（非 ShipGate 仓库确需如此时，收尾必须补跑闸）。
- 不要因为「看起来跑完了」就跳过 `shipgate spec check` / `quality`。
