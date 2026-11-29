import { c, log, table } from '../lib/log.mjs';
import { LIMITS, readLog } from '../loop/state.mjs';
import { summarize } from '../loop/stats.mjs';
import { formatRemaining } from '../loop/budget.mjs';

export function statsCommand(ctx) {
  const entries = readLog({ cwd: ctx.cwd });
  const stats = summarize(entries, { injectionLimit: LIMITS.injection });

  if (ctx.flags.json) {
    log.plain(JSON.stringify({ source: 'shipgate/LOG.jsonl', entries: entries.length, ...stats }, null, 2));
    return 0;
  }

  if (entries.length === 0) {
    log.warn('没有 LOG.jsonl 记录：先跑一次 `shipgate loop --task <TASK.md>`。');
    return 1;
  }

  log.title('Loop 统计（读 shipgate/LOG.jsonl，不进上下文）');
  log.plain(
    table(
      [
        ['轮次', String(stats.rounds)],
        ['harness', `${stats.harness.runs} 次 / 累计 ${formatRemaining(stats.harness.ms)} / 均 ${formatRemaining(stats.harness.avgMs)}`],
        ['tokens', `in ${stats.tokens.in} · out ${stats.tokens.out} · total ${stats.tokens.total}${stats.tokens.estimated ? `（${stats.tokens.estimated} 轮估算）` : ''}`],
        ['闸', `pass ${stats.gates.pass} · fail ${stats.gates.fail} · skipped ${stats.gates.skipped}`],
        ['卡死/干预', `${stats.stuck} 次信号 / ${stats.intervene} 次干预 · 压缩 ${stats.compacts} 次`],
        [
          '每轮注入',
          `min ${stats.injection.min}B · p50 ${stats.injection.p50}B · p95 ${stats.injection.p95}B · max ${stats.injection.max}B`
            + `（上限 ${stats.injection.limit}B，超限 ${stats.injection.overLimit} 次）`,
        ],
        ['窗口', `${stats.window.first ?? '-'} → ${stats.window.last ?? '-'}`],
      ],
      ['指标', '值'],
    ),
  );
  if (stats.injection.overLimit > 0) log.err('注入超限：设计错误，回去砍 FACTS/指令，不许调大上限。');
  log.info(c.dim('分布来自 round_start 的 injection_bytes；不是估算。'));
  return 0;
}
