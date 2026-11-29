import crypto from 'node:crypto';
import { run as defaultRun } from '../lib/exec.mjs';
import { parseDurationMs } from '../lib/duration.mjs';
import {
  appendLog,
  doneCount,
  emptyState,
  nextHash,
  readState,
  slimState,
  writeState,
} from './state.mjs';
import { factsSlice } from './facts.mjs';
import { BudgetError, budgetStatus, describeBudget, estimateTokens, parseBudget, parseUsage } from './budget.mjs';
import { gitProgress as defaultGitProgress, planNext, readTask, unchecked } from './task.mjs';
import { observe, resetGuard } from './guard.mjs';
import { buildInjection } from './inject.mjs';
import { buildArgs, driverFor } from './drivers.mjs';
import { evaluateDod, gateLogs } from './dod.mjs';
import { writeBlocked, writeComplete, writeGracefulStop } from './report.mjs';

export const EXIT = { ok: 0, usage: 2, blocked: 4, graceful: 5 };

const SECTIONS = ['done', 'next', 'blockers', 'decisions'];
const shortHash = (text) => crypto.createHash('sha1').update(text ?? '').digest('hex').slice(0, 12);

/** agent 会直接编辑 STATE.md，所以每轮先以磁盘为准合并它写的四段。 */
function mergeReport(memory, disk) {
  if (!disk) return memory;
  for (const key of SECTIONS) {
    if (Array.isArray(disk[key])) memory[key] = disk[key];
  }
  if (disk.goal && !memory.goal) memory.goal = disk.goal;
  return memory;
}

function persist(state, { cwd, nowIso, log }) {
  try {
    return writeState(state, { cwd, now: nowIso() });
  } catch (error) {
    if (error.code !== 'STATE_TOO_LARGE') throw error;
    const slim = slimState(state);
    const result = writeState(slim, { cwd, now: nowIso() });
    for (const key of SECTIONS) state[key] = slim[key];
    log({ event: 'state_truncated', bytes: error.bytes, dropped: slim.dropped });
    return result;
  }
}

export async function runLoop(options = {}) {
  const {
    cwd = process.cwd(),
    harness = 'pi',
    fallbackHarness = '',
    overnight = false,
    resume = false,
    budget = '',
    maxRounds = 0,
    compactEvery = 10,
    pricePerMTok = null,
    dodCommands = [],
    noGates = false,
    roundTimeoutMs = 0,
    dryRun = false,
    cfg = {},
    driverFactory = (id) => driverFor(id, cfg),
    spawn = defaultRun,
    now = () => Date.now(),
    gitProgress = defaultGitProgress,
    onLog = () => {},
  } = options;

  let taskPath = options.task ?? '';
  let state = resume ? readState(cwd) : null;
  if (resume && !state) throw new BudgetError('没有找到 shipgate/STATE.md：--resume 需要有可恢复的运行记录。', 'NO_RESUME_STATE');
  if (!state) state = emptyState({ startedAt: new Date(now()).toISOString() });
  if (!taskPath) taskPath = state.task;
  if (!taskPath) throw new BudgetError('缺少 --task <TASK.md>（或先在 STATE.md 里记录 task）。', 'TASK_MISSING');

  const task0 = readTask(cwd, taskPath);
  state.task = task0.relPath;
  if (!state.goal) state.goal = task0.title;
  if (state.status === 'done') return { code: EXIT.ok, state, rounds: 0, reason: 'already-done', harness, task: task0 };
  if (resume) state.status = 'running';

  const budgetSpec = budget ? parseBudget(budget) : { ...state.budget };
  const price = Number(pricePerMTok ?? cfg.loop?.pricePerMTok ?? 0) || 0;
  if (budgetSpec.money > 0 && !(price > 0)) {
    throw new BudgetError(
      '金额预算需要单价：加 --price <¥/1M tokens>，或在 config.json 写 loop.pricePerMTok。拒绝猜价格。',
      'MONEY_PRICE_REQUIRED',
    );
  }
  state.budget = {
    raw: budgetSpec.raw ?? state.budget?.raw ?? '',
    wallMs: budgetSpec.wallMs ?? 0,
    tokens: budgetSpec.tokens ?? 0,
    money: budgetSpec.money ?? 0,
  };
  if (state.stuck?.level >= 3) resetGuard(state);

  const gateNames = noGates ? [] : task0.dod.length > 0 ? task0.dod : ['spec'];
  const limitRounds = maxRounds > 0 ? maxRounds : overnight ? 1000 : 50;
  const timeoutMs = roundTimeoutMs > 0 ? roundTimeoutMs : parseDurationMs(cfg.loop?.roundTimeout ?? '30m') ?? 1_800_000;

  let activeHarness = harness;
  let driver;
  try {
    driver = driverFactory(activeHarness);
  } catch (error) {
    throw new BudgetError(error.message, 'HARNESS_UNKNOWN');
  }
  if (!driver.bin) throw new BudgetError(`harness「${activeHarness}」没有可用命令。`, 'HARNESS_UNKNOWN');

  const nowIso = () => new Date(now()).toISOString();
  // LOG.jsonl 是唯一历史：先落盘，再交给调用方打印（打印失败不能丢账）。
  const emit = (entry) => {
    appendLog(entry, { cwd, now: nowIso() });
    onLog(entry);
  };

  if (dryRun) {
    return {
      code: EXIT.ok,
      state,
      rounds: 0,
      reason: 'dry-run',
      harness: activeHarness,
      task: task0,
      injection: buildInjection({ state, directive: planNext(state, task0).text }),
    };
  }

  emit({ event: resume ? 'loop_resume' : 'loop_start', agent: activeHarness, round: state.round, note: state.goal });
  persist(state, { cwd, nowIso, log: emit });

  let pendingHint = '';
  let roundsRun = 0;
  let useResume = Boolean(resume);
  let prevGitHash = state.stuck?.lastGitHash ?? '';
  let lastError = '';

  for (;;) {
    mergeReport(state, readState(cwd));
    const task = readTask(cwd, taskPath);
    const status = budgetStatus(state, { now: now(), pricePerMTok: price });
    state.budgetLeft = describeBudget(state, { now: now(), pricePerMTok: price });

    if (status.exhausted || roundsRun >= limitRounds) {
      const reason = status.exhausted ? `budget-${status.exhausted}` : 'max-rounds';
      const file = writeGracefulStop({ cwd, state, reason, harness: activeHarness, budget: state.budgetLeft, rounds: roundsRun });
      emit({ event: 'loop_end', reason, rounds: roundsRun, note: file });
      persist(state, { cwd, nowIso, log: emit });
      return { code: EXIT.graceful, state, rounds: roundsRun, reason, harness: activeHarness, task, report: file };
    }

    const plan = planNext(state, task);
    if (plan.kind === 'done') {
      state.status = 'done';
      persist(state, { cwd, nowIso, log: emit });
      const file = writeComplete({ cwd, state, rounds: roundsRun });
      emit({ event: 'loop_end', reason: 'done', rounds: roundsRun, note: file });
      return { code: EXIT.ok, state, rounds: roundsRun, reason: 'done', harness: activeHarness, task, report: file };
    }

    const roundNo = state.round + 1;
    const compactNote = compactEvery > 0 && roundNo % compactEvery === 0
      ? '【例行压缩】收尾前把 STATE.md 的 done/next/blockers/decisions 重写为结论，丢弃过程细节。'
      : '';
    if (compactNote) emit({ event: 'compact', agent: activeHarness, round: roundNo, note: 'rolling-state' });

    const facts = factsSlice([task.title, ...state.next, state.goal, activeHarness], { cwd, maxBytes: 1200 });
    const directive = [plan.text, pendingHint].filter(Boolean).join('\n');
    const injection = buildInjection({ state, factsText: facts.text, directive, compactNote });
    pendingHint = '';

    state.round = roundNo;
    persist(state, { cwd, nowIso, log: emit });
    emit({ event: 'round_start', agent: activeHarness, round: roundNo, injection_bytes: injection.bytes, note: plan.text.slice(0, 120) });
    options.onRound?.({ round: roundNo, plan, injection });

    const startedMs = now();
    const wall = status.remaining.wallMs;
    const timeout = Math.max(1000, Math.min(timeoutMs, wall && wall > 0 ? wall : timeoutMs));
    const result = spawn(driver.bin, buildArgs(driver, injection.prompt, { resume: useResume }), {
      cwd, timeout, env: { SHIPGATE_LOOP: '1' },
    });
    useResume = false;
    const durationMs = Math.max(0, now() - startedMs);

    if (result.error?.code === 'ENOENT') {
      emit({ event: 'harness_exit', agent: activeHarness, round: roundNo, code: -1, note: `ENOENT: ${driver.bin}` });
      throw new BudgetError(
        `找不到 harness 可执行文件「${driver.bin}」。先安装它，或用 --harness 指定已安装的 harness。`,
        'HARNESS_MISSING',
      );
    }

    const usage = parseUsage(result.stdout, result.stderr);
    const tokensIn = usage?.in ?? estimateTokens(injection.prompt);
    const tokensOut = usage?.out ?? estimateTokens(result.stdout, result.stderr);
    const tokensTotal = usage?.total ?? tokensIn + tokensOut;
    state.tokens.in += tokensIn;
    state.tokens.out += tokensOut;
    state.tokens.total += tokensTotal;

    lastError = result.ok ? '' : `${result.stderr || result.stdout || ''}`.trim().slice(-400);
    emit({
      event: 'harness_exit',
      agent: activeHarness,
      round: roundNo,
      code: result.code,
      duration_ms: durationMs,
      tokens_in: tokensIn,
      tokens_out: tokensOut,
      tokens_total: tokensTotal,
      tokens_estimated: !usage,
      note: lastError.slice(0, 160),
    });

    if (/context (limit|window)|too long|maximum context|超出.{0,6}上下文|token limit/i.test(`${result.stdout}\n${result.stderr}`)) {
      emit({ event: 'compact', agent: activeHarness, round: roundNo, note: 'context-limit-detected' });
      pendingHint = '【上下文已到限】先把 STATE.md 压成结论（done/next/blockers/decisions），再继续下一步。';
    }

    mergeReport(state, readState(cwd));
    const taskNow = readTask(cwd, taskPath);
    const dod = evaluateDod({ cwd, task: taskNow, gates: gateNames, dodCommands, spawn, cfg });
    for (const row of gateLogs(dod)) emit(row);

    const git = gitProgress(cwd, { run: (cmd, args, opts) => spawn(cmd, args, opts) });
    const gitHash = git.isRepo ? shortHash(git.fingerprint) : '';
    const gitChanged = git.isRepo ? (prevGitHash ? gitHash !== prevGitHash : null) : null;
    if (git.isRepo) {
      prevGitHash = gitHash;
      state.stuck.lastGitHash = gitHash;
    }

    if (dod.passed) {
      state.status = 'done';
      // COMPLETE.md 要能回答“做完了什么”：把已勾选的验收项写成 done。
      const checked = taskNow.checkboxes.filter((c) => c.checked).map((c) => c.text);
      if (checked.length > 0) state.done = checked;
      state.next = [];
      persist(state, { cwd, nowIso, log: emit });
      const file = writeComplete({ cwd, state, rounds: roundsRun + 1 });
      emit({ event: 'loop_end', reason: 'dod-passed', rounds: roundsRun + 1, note: file });
      return { code: EXIT.ok, state, rounds: roundsRun + 1, reason: 'dod-passed', harness: activeHarness, task: taskNow, report: file };
    }
    state.next = unchecked(taskNow).map((c) => c.text).slice(0, 6);

    const guard = observe({
      state,
      nextHash: nextHash(state),
      doneCount: doneCount(state),
      gitChanged,
      errorText: lastError,
      allowFallback: Boolean(fallbackHarness) && activeHarness !== fallbackHarness,
    });

    roundsRun += 1;
    if (guard.decision === 'hint') {
      pendingHint = guard.hint;
      emit({ event: 'stuck', agent: activeHarness, round: roundNo, note: guard.reason });
      emit({ event: 'intervene', agent: activeHarness, round: roundNo, note: 'hint' });
    } else if (guard.decision === 'fallback') {
      emit({ event: 'stuck', agent: activeHarness, round: roundNo, note: guard.reason });
      emit({ event: 'intervene', agent: activeHarness, round: roundNo, note: `fallback:${fallbackHarness}` });
      activeHarness = fallbackHarness;
      driver = driverFactory(activeHarness);
      pendingHint = `[已切换 harness 到 ${activeHarness}] ${guard.reason}。换一条路径推进。`;
    } else if (guard.decision === 'blocked') {
      state.status = 'blocked';
      state.blockers = [guard.reason];
      persist(state, { cwd, nowIso, log: emit });
      const file = writeBlocked({ cwd, state, reason: guard.reason, harness: activeHarness, rounds: roundsRun });
      emit({ event: 'loop_end', reason: 'blocked', rounds: roundsRun, note: file });
      return { code: EXIT.blocked, state, rounds: roundsRun, reason: `blocked:${guard.reason}`, harness: activeHarness, task: taskNow, report: file };
    }
    persist(state, { cwd, nowIso, log: emit });
  }
}
