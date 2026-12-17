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

test('kits status --json：空 HOME 返回目录清单与 MIT 白名单，不要求 git', () => {
  const home = tmp('sg-kits-status-');
  const offline = writeOfflineStub(home);
  const res = runCli(['kits', 'status', '--json'], { home, nodeArgs: ['--require', offline], minimalPath: true });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  const data = JSON.parse(res.stdout);
  assert.equal(data.ok, true);
  assert.equal(data.kit, 'frontend');
  assert.equal(data.source.exists, false);
  assert.equal(data.source.libs.length, 7);
  assert.equal(data.source.libs.every((lib) => lib.exists === false), true);
  assert.equal(data.catalog.sources.length, 7);
  assert.equal(data.catalog.sources.every((repo) => repo.license === 'MIT'), true);
  assert.ok(data.catalog.links.some((link) => link.id === 'gsap'));
  assert.ok(data.catalog.links.some((link) => link.id === 'threejs'));
  assert.ok(data.catalog.links.some((link) => link.id === 'awwwards'));
});

test('kits 非法子命令与非法目标：退出码 2 并列出可选值', () => {
  const home = tmp('sg-kits-bad-');
  const offline = writeOfflineStub(home);
  const badAction = runCli(['kits', 'nope'], { home, nodeArgs: ['--require', offline], minimalPath: true });
  assert.equal(badAction.status, 2, badAction.stdout + badAction.stderr);
  assert.match(badAction.stdout + badAction.stderr, /status \| install \| update/);

  const badTarget = runCli(['kits', 'install', 'nope'], {
    home,
    nodeArgs: ['--require', offline],
    minimalPath: true,
    env: { SHIPGATE_NETWORK_MODE: 'offline' },
  });
  assert.equal(badTarget.status, 2, badTarget.stdout + badTarget.stderr);
  assert.match(badTarget.stdout + badTarget.stderr, /未知目标：nope/);
  assert.match(badTarget.stdout + badTarget.stderr, /shadcn-ui/);
});

test('install --dry-run --with-frontend-kit：打印可选前端参考库部署计划', () => {
  const home = tmp('sg-kits-dry-');
  fs.mkdirSync(path.join(home, '.qwen'), { recursive: true });
  const offline = writeOfflineStub(home);
  const res = runCli(['install', '--dry-run', '--harness', 'qwen', '--with-frontend-kit'], {
    home,
    nodeArgs: ['--require', offline],
    minimalPath: true,
  });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /with-frontend-kit/);
  assert.match(res.stdout, /前端参考库/);
  assert.match(res.stdout, /INDEX\.md/);
});

test('install --yes --with-frontend-kit（无 git 离线）：不阻断 harness 注入且退出码 0', () => {
  const home = tmp('sg-kits-opt-');
  fs.mkdirSync(path.join(home, '.qwen'), { recursive: true });
  const offline = writeOfflineStub(home);
  const res = runCli(['install', '--yes', '--harness', 'qwen', '--skip-midscene', '--with-frontend-kit'], {
    home,
    nodeArgs: ['--require', offline],
    minimalPath: true,
    env: { SHIPGATE_NETWORK_MODE: 'offline' },
  });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout + res.stderr, /前端参考库部署未完成/);
  assert.equal(fs.existsSync(path.join(home, '.qwen', 'QWEN.md')), true, 'harness 注入文件应落盘');
  assert.equal(fs.existsSync(path.join(home, '.config', 'shipgate', 'kits', 'frontend')), false);
});

test('install --yes（不带开关）：不默认部署前端参考库', () => {
  const home = tmp('sg-kits-default-');
  fs.mkdirSync(path.join(home, '.qwen'), { recursive: true });
  const offline = writeOfflineStub(home);
  const res = runCli(['install', '--yes', '--harness', 'qwen', '--skip-midscene'], {
    home,
    nodeArgs: ['--require', offline],
    minimalPath: true,
    env: { SHIPGATE_NETWORK_MODE: 'offline' },
  });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.equal(fs.existsSync(path.join(home, '.config', 'shipgate', 'kits', 'frontend')), false);
  assert.doesNotMatch(res.stdout, /部署可选前端参考库/);
});

test('doctor --json：暴露可选前端参考库状态且不影响退出码', () => {
  const home = tmp('sg-kits-doctor-');
  const offline = writeOfflineStub(home);
  const res = runCli(['doctor', '--json'], {
    home,
    nodeArgs: ['--require', offline],
    minimalPath: true,
    env: { SHIPGATE_NETWORK_MODE: 'offline' },
  });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  const data = JSON.parse(res.stdout);
  assert.ok(data.frontendKit, 'doctor JSON 应包含 frontendKit');
  assert.equal(data.frontendKit.exists, false);
  assert.equal(data.frontendKit.libs.length, 7);
});
