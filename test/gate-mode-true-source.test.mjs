import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { formatDurationMs, parseDurationMs } from '../src/lib/duration.mjs';
import { loadPolicy, policyModeView, setMode } from '../src/lib/gate.mjs';
import { newSessionState, shouldBlock } from '../assets/gates/policy.js';
import { parseGateDurationMs } from '../assets/gates/pi/index.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BIN = path.join(ROOT, 'bin', 'shipgate.mjs');
const MIN = 60 * 1000;

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'shipgate-mode-'));
const withDir = (fn) => {
  const dir = tmpDir();
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

test('setMode(bypass, duration) 写真源的 mode 与绝对到期时间', () => {
  withDir((dir) => {
    const now = 1_700_000_000_000;
    setMode('bypass', { durationMs: 30 * MIN, now, dir });
    const policy = loadPolicy(dir);
    assert.equal(policy.config.destructive_mode, 'bypass');
    assert.equal(policy.config.destructive_mode_until, now + 30 * MIN);
  });
});

test('setMode(enforce) 清零旧时长，不把过期 deadline 留给下一次 bypass', () => {
  withDir((dir) => {
    setMode('bypass', { durationMs: 8 * 60 * MIN, dir });
    setMode('enforce', { dir });
    const policy = loadPolicy(dir);
    assert.equal(policy.config.destructive_mode, 'enforce');
    assert.equal(policy.config.destructive_mode_until, 0);
  });
});

test('setMode(enforce, {durationMs}) 直接拒绝：有界 enforce 是矛盾指令', () => {
  withDir((dir) => {
    assert.throws(() => setMode('enforce', { durationMs: MIN, dir }), /enforce 不接受时长/);
  });
});

test('policyModeView：过期的 bypass 展示为 enforce，未过期展示为 bypass', () => {
  const now = 1_700_000_000_000;
  const expired = policyModeView(
    { config: { destructive_mode: 'bypass', destructive_mode_until: now - 1 } },
    now,
  );
  assert.equal(expired.mode, 'enforce');
  assert.equal(expired.stored, 'bypass');
  assert.equal(expired.expired, true);
  assert.equal(expired.remainingMs, 0);

  const live = policyModeView(
    { config: { destructive_mode: 'bypass', destructive_mode_until: now + 10 * MIN } },
    now,
  );
  assert.equal(live.mode, 'bypass');
  assert.equal(live.expired, false);
  assert.equal(live.remainingMs, 10 * MIN);

  const forever = policyModeView({ config: { destructive_mode: 'bypass', destructive_mode_until: 0 } }, now);
  assert.equal(forever.mode, 'bypass');
  assert.equal(forever.remainingMs, null);
});

test('时长解析：CLI 与 pi 适配器同规则（表驱动对拍）', () => {
  const cases = [
    ['90s', 90 * 1000],
    ['30m', 30 * MIN],
    ['8h', 8 * 60 * MIN],
    ['2d', 2 * 24 * 60 * MIN],
    ['2', 2 * 60 * MIN],
    ['1.5h', Math.round(1.5 * 60 * MIN)],
    ['', null],
    ['0', null],
    ['abc', null],
    ['1.5x', null],
    ['-5m', null],
  ];
  for (const [input, expected] of cases) {
    assert.equal(parseDurationMs(input), expected, `CLI 侧解析 ${JSON.stringify(input)}`);
    assert.equal(parseGateDurationMs(input), expected, `pi 侧解析 ${JSON.stringify(input)}`);
  }
  assert.equal(formatDurationMs(30 * MIN), '30m');
  assert.equal(formatDurationMs(8 * 60 * MIN), '8h');
  assert.equal(formatDurationMs(2 * 24 * 60 * MIN), '2d');
});

test('no-self-grant：agent 不能写真源 gate-policy.json', () => {
  const policy = {
    name: 'test',
    version: 1,
    description: '',
    checks: ['no-self-grant'],
    config: {
      max_blocks_per_session: 0,
      destructive_mode: 'enforce',
      destructive_grants: {},
      protected_worktrees: [],
    },
  };
  const probes = { exists: () => false, isFile: () => false, gateDirs: [] };
  const run = (input) =>
    shouldBlock({ policy, input, state: newSessionState(), exists: probes.exists, fs: probes });

  const truth = run({
    action: 'write',
    path: '/home/user/.config/shipgate/gate-policy.json',
    content: '{"config":{"destructive_mode":"bypass"}}',
  });
  assert.equal(truth.block, true);
  assert.equal(truth.code, 'GATE_SELF_GRANT');

  const override = run({
    action: 'write',
    path: '/home/user/.config/shipgate/machine-override.json',
    content: '{"config":{"destructive_grants":{"db-ddl":"allow"}}}',
  });
  assert.equal(override.block, true);
  assert.equal(override.code, 'GATE_SELF_GRANT');

  const ordinary = run({ action: 'write', path: '/repo/src/app.mjs', content: 'export const x = 1;\n' });
  assert.equal(ordinary.block, false);
});

test('CLI：policy --mode bypass --until 30m 写真源（dry-run 不同步 harness）', () => {
  withDir((dir) => {
    const before = Date.now();
    const result = spawnSync(
      process.execPath,
      [BIN, 'policy', '--mode', 'bypass', '--until', '30m', '--dry-run'],
      { encoding: 'utf8', env: { ...process.env, SHIPGATE_STATE_DIR: dir } },
    );
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const policy = JSON.parse(fs.readFileSync(path.join(dir, 'gate-policy.json'), 'utf8'));
    assert.equal(policy.config.destructive_mode, 'bypass');
    const delta = policy.config.destructive_mode_until - before;
    assert.ok(delta >= 29 * MIN && delta <= 31 * MIN, `until 偏差过大：${delta}`);
  });
});

test('CLI：enforce 带 --until 退出码 2，非法时长退出码 2', () => {
  withDir((dir) => {
    const env = { ...process.env, SHIPGATE_STATE_DIR: dir };
    const contradiction = spawnSync(
      process.execPath,
      [BIN, 'policy', '--mode', 'enforce', '--until', '1h'],
      { encoding: 'utf8', env },
    );
    assert.equal(contradiction.status, 2);

    const typo = spawnSync(
      process.execPath,
      [BIN, 'policy', '--mode', 'bypass', '--until', 'soon'],
      { encoding: 'utf8', env },
    );
    assert.equal(typo.status, 2);
    assert.equal(fs.existsSync(path.join(dir, 'gate-policy.json')), false);
  });
});

test('CLI：默认展示用有效模式，过期 bypass 不再报 BYPASS', () => {
  withDir((dir) => {
    fs.writeFileSync(
      path.join(dir, 'gate-policy.json'),
      JSON.stringify(
        { config: { destructive_mode: 'bypass', destructive_mode_until: Date.now() - 1000, protected_worktrees: [] } },
        null,
        2,
      ),
    );
    const result = spawnSync(process.execPath, [BIN, 'policy'], {
      encoding: 'utf8',
      env: { ...process.env, SHIPGATE_STATE_DIR: dir },
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.match(result.stdout, /策略真源：enforce（bypass 已于/);
  });
});

/**
 * `/gate mode` 的端到端契约：它必须把用户敲的词变成 CLI 的 args，并在成功
 * 后重读本 harness 的 policy.json。用一个假 CLI 代替真 shipgate，避免测试
 * 切换真机的门控（真机只能由主人亲手改）。
 */
const withTmp = async (fn) => {
  const dir = tmpDir();
  try {
    return await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

const withEnv = async (env, fn) => {
  const saved = {};
  for (const [key, value] of Object.entries(env)) {
    saved[key] = process.env[key];
    process.env[key] = value;
  }
  try {
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
};

test('pi 适配器 /gate mode：调 shipgate policy --mode 并重读 policy', { skip: process.platform === 'win32' }, async () => {
  const { default: enforceRules } = await import('../assets/gates/pi/index.js');
  await withTmp(async (dir) => {
    const policyPath = path.join(dir, 'policy.json');
    fs.copyFileSync(path.join(ROOT, 'assets', 'gates', 'pi', 'policy.json'), policyPath);

    const argsFile = path.join(dir, 'args.txt');
    const bin = path.join(dir, 'fake-shipgate.mjs');
    fs.writeFileSync(
      bin,
      [
        '#!/usr/bin/env node',
        "import fs from 'node:fs';",
        'const args = process.argv.slice(2);',
        'fs.writeFileSync(process.env.FAKE_ARGS_FILE, args.join(" "));',
        'const mode = args[args.indexOf("--mode") + 1];',
        'const target = process.env.FAKE_POLICY_JSON;',
        'const doc = JSON.parse(fs.readFileSync(target, "utf8"));',
        'doc.config.destructive_mode = mode;',
        'doc.config.destructive_mode_until = 0;',
        'fs.writeFileSync(target, JSON.stringify(doc, null, 2));',
        'console.log(`destructive_mode = ${mode}`);',
      ].join('\n'),
    );
    fs.chmodSync(bin, 0o755);

    await withEnv({ SHIPGATE_BIN: bin, FAKE_ARGS_FILE: argsFile, FAKE_POLICY_JSON: policyPath }, async () => {
      const commands = {};
      const messages = [];
      const fakePi = { on() {}, registerCommand: (name, def) => { commands[name] = def; } };
      enforceRules(fakePi, { policyPath });
      await commands.gate.handler('mode bypass 30m', { hasUI: true, ui: { notify: (text) => messages.push(text) } });
      assert.equal(fs.readFileSync(argsFile, 'utf8'), 'policy --mode bypass --until 30m');
      assert.equal(JSON.parse(fs.readFileSync(policyPath, 'utf8')).config.destructive_mode, 'bypass');
      assert.match(messages.join('\n'), /已切到 BYPASS/);
      assert.match(messages.join('\n'), /gate-policy\.json/);
    });
  });
});

test('pi 适配器 /gate mode：CLI 缺失时报错并给手工命令，不假装成功', { skip: process.platform === 'win32' }, async () => {
  const { default: enforceRules } = await import('../assets/gates/pi/index.js');
  await withTmp(async (dir) => {
    const policyPath = path.join(dir, 'policy.json');
    fs.copyFileSync(path.join(ROOT, 'assets', 'gates', 'pi', 'policy.json'), policyPath);
    await withEnv({ SHIPGATE_BIN: path.join(dir, 'no-such-shipgate') }, async () => {
      const commands = {};
      const messages = [];
      const fakePi = { on() {}, registerCommand: (name, def) => { commands[name] = def; } };
      enforceRules(fakePi, { policyPath });
      await commands.gate.handler('mode bypass', { hasUI: true, ui: { notify: (text) => messages.push(text) } });
      assert.match(messages.join('\n'), /找不到/);
      assert.match(messages.join('\n'), /模式没有被改变/);
      assert.equal(JSON.parse(fs.readFileSync(policyPath, 'utf8')).config.destructive_mode, 'enforce');
    });
  });
});
