import { c, log } from '../lib/log.mjs';
import { appendLog, readState, LIMITS } from '../loop/state.mjs';
import { compactText, writeCompactDirective } from '../loop/report.mjs';

function help() {
  log.plain(`${c.bold('shipgate context')} — 上下文记忆层（无向量库，只有文件 + 关键词）

  shipgate context compact            写 shipgate/COMPACT.md：滚动更新 STATE（第一档）
  shipgate context compact --facts    追加 FACTS 沉淀指令（第二档）
  shipgate context compact --deep     深度冷凝：只留目标/决策/约束/未完成项（第三档）
  shipgate context compact --print    只打印，不落盘

纪律：STATE ≤${LIMITS.state}B 每轮必进；FACTS ≤${LIMITS.facts}B 命中才进；LOG.jsonl 永不进上下文。`);
  return 0;
}

export function contextCommand(ctx) {
  const sub = ctx.args[0];
  if (!sub) return help();
  if (sub !== 'compact') {
    log.err(`未知子命令：${sub}（只有 compact）`);
    return 2;
  }

  const state = readState(ctx.cwd) ?? { round: 0, done: [] };
  const deep = Boolean(ctx.flags.deep);
  const facts = Boolean(ctx.flags.facts) || deep;
  const text = compactText({ state, deep, facts });

  if (ctx.flags.print) {
    log.plain(text);
    return 0;
  }
  const file = writeCompactDirective({ cwd: ctx.cwd, state, deep, facts });
  const mode = deep ? 'deep' : facts ? 'facts' : 'rolling';
  appendLog({ event: 'compact', agent: 'cli', round: state.round ?? 0, note: `${mode} → ${file}` }, { cwd: ctx.cwd });
  log.ok(`已写压缩指令（${mode}）：${file}`);
  log.info(c.dim('下一轮 driver 会把该指令注入；摘要是被驱动的 agent 写的，runner 只负责触发与放置。'));
  return 0;
}
