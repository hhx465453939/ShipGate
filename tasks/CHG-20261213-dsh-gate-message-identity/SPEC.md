---
change_id: CHG-20261213-dsh-gate-message-identity
version: 1
status: approved
prd_ref: PRD.md
supersedes: null
extends: CHG-20261128-gate-parity-null-engine
approved_by: maintainer
approved_at: 2026-12-13
---

# SPEC — dsh 注入消息必须携带 v4 消息身份

## 1. 上下文与既有接口

沿用：

- `assets/gates/dsh/index.js` 的 `messageCandidates(text)` / `deliver(agent, method, text)`；
  后者在 `agent/turn-stopping` 里按候选顺序尝试 `agent.inject` / `agent.steer`，任何候选抛出即换下一个。
- `src/lib/gate.mjs` 的 `installGateBundle(harness)`：把 `assets/gates/` 整棵拷到
  `harness.gate.dest`（`src/harness/index.mjs:63` → `~/.dsh/extensions/enforce-rules`；
  `:45` → `~/.pi/agent/extensions/enforce-rules`）。

门控判定规则（`assets/gates/policy.js`、`classifier.js`）一行不动。

### 1.1 复现基线（2026-12-13，本机 Windows 11 / dsh 桌面端 / 18 份 session 日志）

用户可见症状：

```
历史加载失败：stored session "session-5e1e5673-…" is corrupt:
  stored session "…" failed validation:
  Error: session event at seq 42 lacks an identified message（gateway/internal）
```

对着磁盘全量扫描 18 份 `~/.dsh/sessions/**/session.v4.jsonl.zstd`，**9 份**触发同一判据
（序号 42 / 33 / 1365 之外还有 6 份；最严重一份 43 条坏事件）。坏事件形状固定：

```json
{"type":"user/message","seq":33,"data":{"role":"user",
 "messageId":"enforce-rules-mx9y83y8-1","content":[{"type":"text","text":"[system-reminder · …]"}],
 "source":{"kind":"enforce-rules"}}}
```

`data` 里是消息本体，但身份字段用的是 **v3 时代的 `messageId`**，没有 v4 的 `id`。

### 1.2 根因链（三段，缺一不成立）

1. **本仓缺陷**：`messageCandidates` 第一候选写的是 `{ role, messageId, … }`。
   文件自身注释承认"extra shapes exist only because the exact id requirement is not
   verifiable from the documents alone. First one that the harness accepts wins" ——
   这只是猜测，而 dsh 的 v4 身份字段是 `id`（`packages/llm/llm/src/message.ts`
   `MessageBase.id`，注释为 "Stable identity preserved across every representation
   boundary"）。
2. **dsh 写盘不校验身份**：`agent.inject()` / `agent.steer()` 只是把对象转交
   inbox（`packages/core/agent-loop/src/agent.ts`，3 行委托），不检查消息身份；
   `adoptSessionEvent` → `assertMessageEventShape` 只在**读**路径上（入向调用者仅
   `session-query` 的 `readSurface`/`readEvent` 与 `session-persistence` 的
   `validateStoredEvents`）。因此候选 1 从不抛错，"first accepted wins" 恒等于候选 1，
   坏形状被静默写进日志。
3. **失败延后到下次加载**：`assertMessageEventShape`
   （`packages/core/session/src/validation.ts`）在加载时抛错，整份日志作废 ——
   一条坏事件毁掉整个 session 的历史。

结论：**升级 dsh 不能治本**（0.3.0-rc.1 的写盘路径同样无身份校验，已核），
必须修注入方；存储侧的加固另记（§5）。

## 2. 设计

### 2.1 候选消息携带 v4 身份（唯一改动点）

`assets/gates/dsh/index.js`：

```js
const messageCandidates = (text) => {
  const id = newMessageId()
  const content = [{ type: 'text', text }]
  return [
    // `id` is the message identity in session format v4 (MessageBase.id).
    // `agent.inject/steer` accept ANY object without throwing, so a wrong shape is
    // never rejected here — it is persisted and only fails on the next load, taking
    // the whole session with it. Emit the v4 identity first, and keep the retired
    // `messageId` shape as the next candidate for a harness that truly requires it.
    { id, role: 'user', content, source: { kind: 'enforce-rules' } },
    { role: 'user', messageId: id, content, source: { kind: 'enforce-rules' } },
    { role: 'user', content, source: { kind: 'user' } },
  ]
}
```

要点：

- `id` 与旧候选共用同一个 `newMessageId()` 值，落盘后可追溯同一条提醒。
- 候选 2 保留 `messageId`（pre-v4 名），仅在候选 1 **抛出**时才会用到；
  当前 dsh 不会抛，所以生产路径恒为候选 1 —— 与改动前的"猜测"相反，现在第一条就是对的。
- 候选 3 不变（无身份的老兜底，只在极端情况下被尝试）。

### 2.2 既有坏日志的修复（独立工具，不在本包内）

`~/.dsh/tools/repair-session-identity.mjs`（随本 CHG 交付）：

- 用与 `session-persistence-jsonl/src/zstd.ts` `scanZstdFrames` 相同的算法切帧，
  **只重压含坏事件的那几帧**，其余帧逐字节照抄；
- 把消息对象里的 `messageId` 原位改名为 `id`（保持键序），事件条数、`seq` 连续、
  条目顺序一律不动；
- 自检 `assertZstdHeaderFrame`（首帧必须恰好是一条 header）、逐帧解压拼接后与预期
  文本全等、帧数不变、全部消息事件重跑 `assertMessageEventShape` 的移植判据；
- 跳过 120 秒内仍在写入的日志（写入方在跑的日志不能在其脚下改写）。

### 2.3 回归测试

`test/` 里已有对 `assets/gates` 的静态检查习惯；本 CHG 追加一条断言：
`assets/gates/dsh/index.js` 注入路径的候选对象必须带 `id`、且不得只有 `messageId`
（源码级断言，`grep` 判定）。

落地方式（实现时定稿）：`test/gate-message-identity.test.mjs` **执行**适配器里的
`messageCandidates` 本体（按声明文本经 `data:` ESM 载入，不用 `eval`，也不依赖
`HOME` 与本机 machine override），因此字段名一旦回退，断言会红。

## 3. 里程碑

| M | 内容 | 独占文件 | 验收 |
|---|---|---|---|
| M1 | 候选消息改带 v4 `id` | `assets/gates/dsh/index.js` | AC-1、AC-2 |
| M2 | 同步部署到两个 harness 落点 | 无（部署动作：`installGateBundle`） | AC-3 |
| M3 | 既有坏日志修复工具 | `~/.dsh/tools/repair-session-identity.mjs` | AC-4、AC-5 |
| M4 | 契约与质量闸 | `tasks/CHG-20261213-dsh-gate-message-identity/` | AC-6 |
| M5 | 回归测试钉死消息身份 | `test/gate-message-identity.test.mjs` | AC-7 |

## 4. 验收判据

- **AC-1** 修补后注入的消息对象通过 dsh v4 身份判据：`id` 为非空字符串、`role` 为
  `user`、`source.kind` 非空、`content` 为数组，且不含 `messageId`（实测脚本判定）。
- **AC-2** `assets/gates/dsh/index.js` 中不再出现把 `messageId` 当身份写在第一候选的写法；
  `grep -c "messageId"` 只允许出现在候选 2 与注释里。
- **AC-3** 部署落点 `~/.dsh/extensions/enforce-rules/dsh/index.js` 与
  `~/.pi/agent/extensions/enforce-rules/dsh/index.js` 与源文件 SHA256 相同。
- **AC-4** 修复工具对本机已修日志 `--dry-run` 结果为"无需修复"（幂等），
  且对备份文件仍能识别出坏事件（判据可红）。
- **AC-5** 已修 8 份日志的每条消息事件都满足身份判据；首帧仍为单行 header；帧数不变。
- **AC-6** `shipgate spec check` 对本 CHG 成立；`shipgate quality` 对本 CHG 改动文件无 error。
- **AC-7** `node --test test/gate-message-identity.test.mjs` 全绿；把首选候选的 `id`
  改回 `messageId` 后该测试必须变红（判据可红）。

## 5. 不做 / 另记

- **不改 dsh 本体**：写盘路径缺身份校验是真缺陷，但改它要动
  `packages/core/{session,agent-loop}` 并重新构建发布；本 CHG 只保证本仓不再喂坏形状。
  已在 §1.2 记录，供上游/后续 CHG 引用。
- **不代跑"下次启动"**：桌面端已加载旧模块，M1 生效需要重启 dsh；重启后的端到端观察属运维动作。
- **不删 `/tmp` 与 `_sessionfix` 之外的任何数据**；修复一律先留 `.bak-` 备份。

## 6. DoR / DoD

- DoR：维护者会话内直接报障（"把你本机 dsh 的 session 丢失问题解决一下"）并给出三条报错；
  三件套齐；根因三段已在本机实测确认；9 份坏日志已定位。
- DoD：AC-1…AC-6 逐条实测填入 TRACEABILITY；一个提交只含 M1 + 本 CHG 文档；
  修复工具与备份路径在报告里写明，供下次启动后复跑。
