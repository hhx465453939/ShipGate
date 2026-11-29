import { c, log } from '../lib/log.mjs';
import { readLog, readState, LIMITS } from '../loop/state.mjs';
import { describeBudget } from '../loop/budget.mjs';
import { planNext, readTask } from '../loop/task.mjs';
import { EXIT, runLoop } from '../loop/runner.mjs';
import { describeDrivers } from '../loop/drivers.mjs';
import { resumeCommand } from '../loop/report.mjs';

const num = (value, fallback = 0) => {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : fallback;
};

function help() {
  log.plain(`${c.bold('shipgate loop')} — 进程外续航：反复驱动 harness 直到 DoD 达成

  shipgate loop --task tasks/CHG-x/TASK.md [--budget 8h,2M-tokens,¥50]
                [--harness pi|dsh|claude|codex|gemini] [--overnight]
                [--resume] [--fallback [harness]] [--max-rounds N]
                [--compact-every N] [--price ¥/1M-tokens] [--dod "命令"]
                [--no-gates] [--dry-run]

  shipgate loop plan-next        本地 DoD → 下一步（纯离线）
  shipgate loop status [--json]  当前轮次 / 预算余量 / 卡死计数

退出码：0 达成 · 2 用法/配置 · 4 卡死阻断 · 5 预算停机
状态目录：<repo>/shipgate/{STATE.md,FACTS.md,LOG.jsonl}（≤${LIMITS.state}B / ≤${LIMITS.facts}B / 不进上下文）`);
  return 0;
}

function printStatus(ctx) {
  const state = readState(ctx.cwd);
  if (!state) {
    log.warn('没有运行记录：先 `shipgate loop --task <TASK.md>`。');
    return 1;
  }
  const budget = describeBudget(state);
  const events = readLog({ cwd: ctx.cwd, limit: 5 });
  if (ctx.flags.json) {
    log.plain(JSON.stringify({ state, budget, events }, null, 2));
    return 0;
  }
  log.title(`Loop 状态：${state.status}  ·  第 ${state.round} 轮`);
  log.info(`  目标：${state.goal || '（未记录）'}`);
  log.info(`  任务：${state.task || '（未记录）'}`);
  log.info(`  预算：${budget}`);
  log.info(`  tokens：in ${state.tokens.in} / out ${state.tokens.out} / total ${state.tokens.total}`);
  log.info(`  卡死：level ${state.stuck.level}（repeat ${state.stuck.repeat} / nodiff ${state.stuck.nodiff} / error ${state.stuck.error}）`);
  log.info(`  done ${state.done.length} 项；next ${state.next.length} 项；blockers ${state.blockers.length} 项`);
  if (events.length > 0) {
    log.title('最近事件');
    for (const e of events) log.info(`  ${c.dim(e.ts)} ${e.event} ${e.round ?? ''} ${e.note ?? ''}`);
  }
  log.info(c.dim(`续跑：${resumeCommand(state)}`));
  return 0;
}

function printPlan(ctx) {
  const state = readState(ctx.cwd) ?? { status: 'running', next: [], blockers: [] };
  const task = state.task ? readTask(ctx.cwd, state.task) : null;
  const plan = planNext(state, task);
  if (ctx.flags.json) {
    log.plain(JSON.stringify({ plan, task: task?.relPath ?? null, unchecked: task ? task.checkboxes.filter((c) => !c.checked).length : 0 }, null, 2));
    return 0;
  }
  log.plain(`${plan.kind}: ${plan.text}`);
  return 0;
}

function progressLogger(entry) {
  switch (entry.event) {
    case 'round_start':
      log.step(`第 ${entry.round} 轮 · ${entry.agent} · 注入 ${entry.injection_bytes}B`);
      break;
    case 'harness_exit':
      if (entry.code !== 0) log.warn(`harness 退出码 ${entry.code}${entry.note ? `：${entry.note}` : ''}`);
      break;
    case 'gate':
      if (entry.status !== 'pass') log.warn(`[${entry.gate}] ${entry.status}${entry.summary ? `：${entry.summary}` : ''}`);
      break;
    case 'stuck':
      log.warn(`卡死信号：${entry.note}`);
      break;
    case 'compact':
      log.info(c.dim(`压缩：${entry.note}`));
      break;
    case 'state_truncated':
      log.warn(`STATE 超限（${entry.bytes}B），已写精简态，丢弃 ${entry.dropped} 条旧记录`);
      break;
    default:
      break;
  }
}

export async function loopCommand(ctx) {
  const sub = ctx.args[0];
  if (sub === 'status') return printStatus(ctx);
  if (sub === 'plan-next') return printPlan(ctx);
  if (sub === 'drivers') {
    for (const row of describeDrivers()) log.info(`${row.harness.padEnd(8)} ${row.command}  ${c.dim(`resume: ${row.resume}`)}`);
    return 0;
  }
  if (!ctx.flags.task && !ctx.flags.resume) return help();

  const harness = String(ctx.flags.harness ?? ctx.cfg.loop?.harness ?? 'pi');
  let fallbackHarness = '';
  if (ctx.flags.fallback === true) fallbackHarness = String(ctx.cfg.loop?.fallbackHarness ?? 'claude');
  else if (typeof ctx.flags.fallback === 'string') fallbackHarness = ctx.flags.fallback;
  if (fallbackHarness === harness) fallbackHarness = '';

  try {
    const result = await runLoop({
      cwd: ctx.cwd,
      cfg: ctx.cfg,
      task: ctx.flags.task ? String(ctx.flags.task) : '',
      harness,
      fallbackHarness,
      budget: ctx.flags.budget ? String(ctx.flags.budget) : '',
      overnight: Boolean(ctx.flags.overnight),
      resume: Boolean(ctx.flags.resume),
      maxRounds: num(ctx.flags['max-rounds']),
      compactEvery: num(ctx.flags['compact-every'], ctx.cfg.loop?.compactEvery ?? 10),
      pricePerMTok: num(ctx.flags.price, 0) || ctx.cfg.loop?.pricePerMTok || null,
      dodCommands: ctx.flags.dod ? [String(ctx.flags.dod)] : [],
      noGates: Boolean(ctx.flags['no-gates']),
      dryRun: Boolean(ctx.flags['dry-run']),
      onLog: progressLogger,
      onRound: () => {},
    });

    if (result.reason === 'dry-run') {
      log.ok(`dry-run：注入 ${result.injection.bytes}B（上限 ${LIMITS.injection}），harness=${result.harness}`);
      log.info(c.dim(`下一轮指令：${planNext(result.state, result.task).text}`));
      return EXIT.ok;
    }
    if (result.code === EXIT.ok) log.ok(`DoD 达成 · ${result.rounds} 轮 · ${result.report ?? 'COMPLETE.md'}`);
    else if (result.code === EXIT.blocked) log.err(`卡死阻断 · ${result.reason} · 见 ${result.report}`);
    else if (result.code === EXIT.graceful) {
      log.warn(`优雅停机（${result.reason}）· 预算剩余 ${describeBudget(result.state)}`);
      log.info(`续跑：${resumeCommand(result.state, { harness: result.harness })}`);
    }
    return result.code;
  } catch (error) {
    log.err(error.message);
    return EXIT.usage;
  }
}
