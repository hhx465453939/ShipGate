import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { scratch as tmp } from './tmpdir.mjs';

const CLI = path.resolve(import.meta.dirname, '..', 'bin', 'shipgate.mjs');

function writeOfflineStub(home) {
  const file = path.join(home, 'offline-fetch.cjs');
  fs.writeFileSync(file, 'globalThis.fetch = async () => new Response("{}", { status: 503 });\n');
  return file;
}

function runCli(args, { home, env = {}, nodeArgs = [], minimalPath = false } = {}) {
  const fullEnv = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    SHIPGATE_STATE_DIR: path.join(home, '.config', 'shipgate'),
    ...env,
  };
  if (minimalPath) {
    const emptyBin = path.join(home, 'empty-bin');
    fs.mkdirSync(emptyBin, { recursive: true });
    fullEnv.PATH = emptyBin;
  }
  return spawnSync(process.execPath, [...nodeArgs, CLI, ...args], { encoding: 'utf8', env: fullEnv });
}

test('engines probe --json：SHIPGATE_NETWORK_MODE=mirror 时输出强制镜像策略且退出码 0', () => {
  const home = tmp('sg-cli-probe-');
  const res = runCli(['engines', 'probe', '--json'], {
    home,
    env: { SHIPGATE_NETWORK_MODE: 'mirror' },
    minimalPath: true,
  });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  const report = JSON.parse(res.stdout);
  assert.equal(report.mode, 'mirror');
  assert.equal(report.github.strategy, 'mirror');
  assert.equal(report.npm.strategy, 'mirror');
});

test('engines status --json：空 HOME + 离线 stub 输出 midscene 源与环境状态', () => {
  const home = tmp('sg-cli-status-');
  const offline = writeOfflineStub(home);
  const res = runCli(['engines', 'status', '--json'], {
    home,
    nodeArgs: ['--require', offline],
    minimalPath: true,
  });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  const data = JSON.parse(res.stdout);
  assert.ok(data.engines.midscene, 'JSON 应包含 engines.midscene');
  assert.ok(data.midsceneSource, 'JSON 应包含 midsceneSource');
  assert.ok(data.midsceneEnv, 'JSON 应包含 midsceneEnv');
  assert.equal(data.midsceneSource.exists, false);
  assert.ok(Array.isArray(data.midsceneEnv.model.missing));
});

test('engines status --strict：缺失 aislop 与 midscene 必选引擎时退出码 3', () => {
  const home = tmp('sg-cli-strict-');
  const offline = writeOfflineStub(home);
  const res = runCli(['engines', 'status', '--strict'], {
    home,
    nodeArgs: ['--require', offline],
    minimalPath: true,
  });
  assert.equal(res.status, 3, res.stdout + res.stderr);
});

test('engines install nope：非法目标退出码 2 并列出可选目标', () => {
  const home = tmp('sg-cli-bad-');
  const offline = writeOfflineStub(home);
  const res = runCli(['engines', 'install', 'nope'], {
    home,
    nodeArgs: ['--require', offline],
    minimalPath: true,
  });
  assert.equal(res.status, 2, res.stdout + res.stderr);
  assert.match(res.stdout + res.stderr, /midscene \| cbh \| aislop \| all/);
});

test('install --dry-run --harness qwen：列出 Midscene 必选引擎部署计划与网络探测提示', () => {
  const home = tmp('sg-cli-dry-');
  fs.mkdirSync(path.join(home, '.qwen'), { recursive: true });
  const offline = writeOfflineStub(home);
  const res = runCli(['install', '--dry-run', '--harness', 'qwen'], {
    home,
    nodeArgs: ['--require', offline],
    minimalPath: true,
  });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /Midscene/);
  assert.match(res.stdout, /shipgate engines probe/);
});

test('install --yes --harness qwen --skip-midscene：显式跳过 Midscene 且退出码 0', () => {
  const home = tmp('sg-cli-skip-');
  fs.mkdirSync(path.join(home, '.qwen'), { recursive: true });
  const offline = writeOfflineStub(home);
  const res = runCli(['install', '--yes', '--harness', 'qwen', '--skip-midscene'], {
    home,
    nodeArgs: ['--require', offline],
    minimalPath: true,
  });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout + res.stderr, /跳过 Midscene/);
  assert.ok(fs.existsSync(path.join(home, '.qwen', 'QWEN.md')), 'harness 注入文件应落盘');
  assert.equal(fs.existsSync(path.join(home, '.config', 'shipgate', 'engines', 'midscene-skills')), false);
});
