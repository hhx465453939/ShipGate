import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  StateTooLargeError,
  appendLog,
  emptyState,
  parseState,
  readLog,
  readState,
  renderState,
  slimState,
  writeState,
} from '../src/loop/state.mjs';
import { budgetStatus, parseBudget, parseUsage, moneyToTokens } from '../src/loop/budget.mjs';
import { buildInjection } from '../src/loop/inject.mjs';
import { observe } from '../src/loop/guard.mjs';
import { buildArgs, driverFor } from '../src/loop/drivers.mjs';
import { planNext, readTask } from '../src/loop/task.mjs';
import { EXIT, runLoop } from '../src/loop/runner.mjs';

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'shipgate-loop-'));
}

function fakeDriver(behaviour) {
  return {
    factory: () => ({ bin: 'fake-harness', args: ['{prompt}'], resume: [] }),
    spawn: (bin, args, opts = {}) => behaviour({ bin, args, opts }),
  };
}

test('STATE 往返保留控制字段与四段', () => {
  const state = emptyState({ goal: '跑通 loop: 中文', task: 'TASK.md' });
  state.round = 3;
  state.tokens = { in: 10, out: 5, total: 15 };
  state.budget = { raw: '1h', wallMs: 3_600_000, tokens: 0, money: 0 };
  state.stuck.level = 1;
  state.done = ['M1 完成'];
  state.next = ['M2 下一步'];
  state.blockers = ['缺凭据'];
  state.decisions = ['预算停机用退出码 5'];

  const back = parseState(renderState(state));
  assert.equal(back.goal, '跑通 loop: 中文');
  assert.equal(back.round, 3);
  assert.equal(back.tokens.total, 15);
  assert.equal(back.budget.wallMs, 3_600_000);
  assert.equal(back.stuck.level, 1);
  assert.deepEqual(back.done, ['M1 完成']);
  assert.deepEqual(back.next, ['M2 下一步']);
  assert.deepEqual(back.blockers, ['缺凭据']);
  assert.deepEqual(back.decisions, ['预算停机用退出码 5']);
});

test('STATE 超 2KB 抛 STATE_TOO_LARGE；精简后可写', () => {
  const cwd = tmp();
  const state = emptyState({ goal: 'g' });
  state.done = Array.from({ length: 60 }, (_, i) => `第 ${i} 项：${'很长的结论'.repeat(8)}`);
  assert.throws(() => writeState(state, { cwd }), (error) => error instanceof StateTooLargeError && error.code === 'STATE_TOO_LARGE');
  const slim = slimState(state);
  const written = writeState(slim, { cwd });
  assert.ok(written.bytes <= 2048);
  assert.equal(readState(cwd).done.length, 8);
});

test('appendLog 半行 JSON 不拖垮读取', () => {
  const cwd = tmp();
  appendLog({ event: 'round_start', round: 1, injection_bytes: 900 }, { cwd });
  fs.appendFileSync(path.join(cwd, 'shipgate', 'LOG.jsonl'), '{"broken":');
  appendLog({ event: 'loop_end', reason: 'done' }, { cwd });
  const entries = readLog({ cwd });
  assert.equal(entries.length, 2);
  assert.equal(entries[0].injection_bytes, 900);
});

test('parseBudget 支持时长 / tokens / 金额组合，非法片段抛错', () => {
  assert.equal(parseBudget('8h').wallMs, 8 * 3_600_000);
  assert.equal(parseBudget('2M-tokens').tokens, 2_000_000);
  assert.equal(parseBudget('500k-tokens').tokens, 500_000);
  assert.equal(parseBudget('¥50').money, 50);
  const combo = parseBudget('8h,2M-tokens,¥50');
  assert.equal(combo.wallMs, 8 * 3_600_000);
  assert.equal(combo.tokens, 2_000_000);
  assert.equal(combo.money, 50);
  for (const bad of ['abc', '¥', '2M-tokenz', '8x']) {
    assert.throws(() => parseBudget(bad), /预算|看不懂/);
  }
});

test('budgetStatus 先墙钟再 tokens 再金额', () => {
  const base = emptyState({ startedAt: '2026-01-01T00:00:00.000Z' });
  base.budget = { raw: '1h', wallMs: 3_600_000, tokens: 0, money: 0 };
  const now = Date.parse('2026-01-01T02:00:00.000Z');
  assert.equal(budgetStatus(base, { now }).exhausted, 'wall');

  const tokenState = emptyState({ startedAt: new Date(now).toISOString() });
  tokenState.budget = { raw: '1M-tokens', wallMs: 0, tokens: 1_000_000, money: 0 };
  tokenState.tokens.total = 1_000_000;
  assert.equal(budgetStatus(tokenState, { now }).exhausted, 'tokens');

  const moneyState = emptyState({ startedAt: new Date(now).toISOString() });
  moneyState.budget = { raw: '¥10', wallMs: 0, tokens: 0, money: 10 };
  moneyState.tokens.total = 2_000_000;
  assert.equal(budgetStatus(moneyState, { now, pricePerMTok: 10 }).exhausted, 'money');
  assert.equal(moneyToTokens(10, 5), 2_000_000);
  assert.equal(moneyToTokens(10, 0), null);
});

test('parseUsage 从任意 JSON 形状里找用量', () => {
  const claude = JSON.stringify({ result: 'ok', usage: { input_tokens: 12, output_tokens: 3 } });
  assert.deepEqual(parseUsage(claude, ''), { in: 12, out: 3, total: 15 });
  const nested = JSON.stringify({ events: [{ message: { usage: { prompt_tokens: 7, completion_tokens: 2 } } }] });
  assert.deepEqual(parseUsage(nested, ''), { in: 7, out: 2, total: 9 });
  assert.equal(parseUsage('plain text', ''), null);
});

test('注入硬顶 4096B：胖 STATE + 胖 FACTS + 长指令都不越界', () => {
  const state = emptyState({ goal: '目标'.repeat(200) });
  state.done = Array.from({ length: 40 }, () => '结论'.repeat(30));
  const facts = Array.from({ length: 200 }, (_, i) => `- [api] fn${i}() (src/x.mjs)`).join('\n');
  const injection = buildInjection({ state, factsText: facts, directive: '下一步'.repeat(400) });
  assert.ok(injection.bytes <= 4096, `bytes=${injection.bytes}`);
  assert.match(injection.prompt, /【STATE】/);
  assert.match(injection.prompt, /【NEXT】/);
  assert.match(injection.prompt, /已截断/);
});

test('卡死升级：hint → fallback → blocked，有进展归零', () => {
  const state = emptyState({ goal: 'g' });
  // 第 1 次观察建立基线；第 2 次算“连续相同的一轮”；第 3 次触发第 1 级。
  let result = observe({ state, nextHash: 'a', doneCount: 0 });
  assert.equal(result.decision, 'continue');
  result = observe({ state, nextHash: 'a', doneCount: 0 });
  assert.equal(result.decision, 'continue');
  result = observe({ state, nextHash: 'a', doneCount: 0 });
  assert.equal(result.decision, 'hint');
  // 干预后同样动作再来一轮就升级，不需要重新等两轮。
  result = observe({ state, nextHash: 'a', doneCount: 0, allowFallback: true });
  assert.equal(result.decision, 'fallback');
  result = observe({ state, nextHash: 'a', doneCount: 0, allowFallback: true });
  assert.equal(result.decision, 'blocked');

  // 没开 --fallback 时第 2 级仍是 hint，不会自己换 harness。
  const noFallback = emptyState({ goal: 'g' });
  observe({ state: noFallback, nextHash: 'a', doneCount: 0 });
  observe({ state: noFallback, nextHash: 'a', doneCount: 0 });
  assert.equal(observe({ state: noFallback, nextHash: 'a', doneCount: 0 }).decision, 'hint');
  assert.equal(observe({ state: noFallback, nextHash: 'a', doneCount: 0 }).decision, 'hint');

  const fresh = emptyState({ goal: 'g' });
  observe({ state: fresh, nextHash: 'a', doneCount: 0 });
  const progressed = observe({ state: fresh, nextHash: 'b', doneCount: 3 });
  assert.equal(progressed.decision, 'continue');
  assert.equal(fresh.stuck.level, 0);
  assert.equal(fresh.stuck.repeat, 0);
});

test('驱动矩阵：pi/claude 带 resume，未知 harness 抛错，custom loop 生效', () => {
  const pi = driverFor('pi', {});
  const args = buildArgs(pi, 'PROMPT');
  assert.deepEqual(args, ['-p', '--mode', 'json', 'PROMPT']);
  assert.deepEqual(buildArgs(pi, 'PROMPT', { resume: true }).slice(0, 1), ['--continue']);
  assert.deepEqual(buildArgs(driverFor('codex', {}), 'P'), ['exec', 'P']);
  assert.throws(() => driverFor('nope', {}), /未知 harness/);

  const cfg = { custom: { fake: { loop: { cmd: 'fake-bin', args: ['run', '{prompt}'] } } } };
  const custom = driverFor('fake', cfg);
  assert.equal(custom.bin, 'fake-bin');
  assert.deepEqual(buildArgs(custom, 'X'), ['run', 'X']);
  assert.throws(() => driverFor('fake', { custom: { fake: {} } }), /没有 loop 驱动配置/);
});

test('planNext：未勾选项 > STATE next > 自检', () => {
  const cwd = tmp();
  fs.writeFileSync(path.join(cwd, 'TASK.md'), '# 任务\n\n- [x] 已完成\n- [ ] 未完成 A\n- [ ] 未完成 B\n');
  const task = readTask(cwd, 'TASK.md');
  assert.equal(planNext({ status: 'running' }, task).text.includes('未完成 A'), true);
  assert.equal(planNext({ status: 'running', blockers: ['缺密钥'] }, task).kind, 'blocked');
  assert.equal(planNext({ status: 'done' }, task).kind, 'done');
  const bare = { ...task, checkboxes: [] };
  assert.match(planNext({ status: 'running', next: ['M9'] }, bare).text, /M9/);
});

test('runner：maxRounds 停机 → resume 达成 DoD（kill-proof 等价验证）', async () => {
  const cwd = tmp();
  const taskFile = path.join(cwd, 'TASK.md');
  fs.writeFileSync(taskFile, '# 任务\n\n- [ ] 一\n- [ ] 二\n');
  let calls = 0;
  const { factory, spawn } = fakeDriver(() => {
    calls += 1;
    const text = fs.readFileSync(taskFile, 'utf8');
    // 每轮只勾掉第一个未完成项：这是对真实 agent“增量推进”的最小模拟。
    const next = text.replace(/^- \[ \] (.+)$/m, '- [x] $1');
    fs.writeFileSync(taskFile, next);
    return { ok: true, code: 0, stdout: '', stderr: '' };
  });
  const events = [];
  const first = await runLoop({
    cwd,
    task: 'TASK.md',
    noGates: true,
    maxRounds: 1,
    driverFactory: factory,
    spawn,
    gitProgress: () => ({ isRepo: false, fingerprint: '', changed: null }),
    onLog: (e) => events.push(e),
  });
  assert.equal(first.code, EXIT.graceful);
  assert.equal(first.reason, 'max-rounds');
  assert.equal(readState(cwd).round, 1);
  assert.ok(fs.existsSync(path.join(cwd, 'shipgate', 'GRACEFUL-STOP.md')));

  const second = await runLoop({
    cwd,
    noGates: true,
    resume: true,
    maxRounds: 3,
    driverFactory: factory,
    spawn,
    gitProgress: () => ({ isRepo: false, fingerprint: '', changed: null }),
    onLog: (e) => events.push(e),
  });
  assert.equal(second.code, EXIT.ok);
  assert.equal(readState(cwd).status, 'done');
  assert.ok(fs.existsSync(path.join(cwd, 'shipgate', 'COMPLETE.md')));
  assert.ok(events.some((e) => e.event === 'loop_resume'));
  assert.equal(calls, 2);
});

test('runner：预算耗尽退 5，报告含一行可复制续跑命令', async () => {
  const cwd = tmp();
  fs.writeFileSync(path.join(cwd, 'TASK.md'), '# 任务\n\n- [ ] 一\n');
  const state = emptyState({ goal: 'g', task: 'TASK.md', startedAt: '2026-01-01T00:00:00.000Z' });
  state.budget = { raw: '1h', wallMs: 1000, tokens: 0, money: 0 };
  writeState(state, { cwd });

  const { factory, spawn } = fakeDriver(() => ({ ok: true, code: 0, stdout: '', stderr: '' }));
  const result = await runLoop({
    cwd,
    resume: true,
    noGates: true,
    driverFactory: factory,
    spawn,
    now: () => Date.parse('2026-01-01T03:00:00.000Z'),
    gitProgress: () => ({ isRepo: false, fingerprint: '', changed: null }),
  });
  assert.equal(result.code, EXIT.graceful);
  assert.equal(result.reason, 'budget-wall');
  const report = fs.readFileSync(path.join(cwd, 'shipgate', 'GRACEFUL-STOP.md'), 'utf8');
  assert.match(report, /shipgate loop --resume --task TASK\.md --harness pi/);
});

test('runner：零进展卡死 → 退 4 且 BLOCKED 含已试/失败/决策点', async () => {
  const cwd = tmp();
  fs.writeFileSync(path.join(cwd, 'TASK.md'), '# 任务\n\n- [ ] 一\n');
  const { factory, spawn } = fakeDriver(() => ({ ok: true, code: 0, stdout: '', stderr: '' }));
  const result = await runLoop({
    cwd,
    task: 'TASK.md',
    noGates: true,
    maxRounds: 12,
    driverFactory: factory,
    spawn,
    gitProgress: () => ({ isRepo: false, fingerprint: '', changed: null }),
  });
  assert.equal(result.code, EXIT.blocked);
  const report = fs.readFileSync(path.join(cwd, 'shipgate', 'BLOCKED.md'), 'utf8');
  assert.match(report, /已试路径/);
  assert.match(report, /失败原因/);
  assert.match(report, /建议人工决策点/);
});

test('runner：金额预算缺单价时拒绝运行（不猜价格）', async () => {
  const cwd = tmp();
  fs.writeFileSync(path.join(cwd, 'TASK.md'), '# 任务\n\n- [ ] 一\n');
  const { factory, spawn } = fakeDriver(() => ({ ok: true, code: 0, stdout: '', stderr: '' }));
  await assert.rejects(
    () => runLoop({ cwd, task: 'TASK.md', budget: '¥50', noGates: true, driverFactory: factory, spawn }),
    (error) => error.code === 'MONEY_PRICE_REQUIRED',
  );
});

test('runner：dry-run 不落盘 STATE.md', async () => {
  const cwd = tmp();
  fs.writeFileSync(path.join(cwd, 'TASK.md'), '# 任务\n\n- [ ] 一\n');
  const { factory, spawn } = fakeDriver(() => ({ ok: true, code: 0, stdout: '', stderr: '' }));
  const result = await runLoop({ cwd, task: 'TASK.md', noGates: true, dryRun: true, driverFactory: factory, spawn });
  assert.equal(result.reason, 'dry-run');
  assert.equal(fs.existsSync(path.join(cwd, 'shipgate', 'STATE.md')), false);
  assert.ok(result.injection.bytes <= 4096);
});
