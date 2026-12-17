import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { scratch as tmp } from './tmpdir.mjs';
import { parseMidsceneArgs } from '../src/commands/midscene.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'bin', 'shipgate.mjs');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const KEY = 'demo-key-value';
const STRIP_ENV = /^(MIDSCENE_|OPENAI_|DEEPSEEK_|DSH_|PI_|CODEX_|OPENCODE|KIMI_|CLAUDECODE|CLAUDE_|SHIPGATE_MIDSCENE_SOURCE)/;

function cleanEnv(home, extra = {}) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (STRIP_ENV.test(key)) continue;
    env[key] = value;
  }
  env.HOME = home;
  env.USERPROFILE = home;
  env.SHIPGATE_STATE_DIR = path.join(home, '.config', 'shipgate');
  const emptyBin = path.join(home, 'bin');
  fs.mkdirSync(emptyBin, { recursive: true });
  env.PATH = emptyBin;
  return { ...env, ...extra };
}

function offlineStub(home) {
  const file = path.join(home, 'offline-fetch.cjs');
  fs.writeFileSync(file, 'globalThis.fetch = async () => new Response("{}", { status: 503 });\n');
  return file;
}

function runCli(args, { home, env = {}, nodeArgs = [] } = {}) {
  return spawnSync(process.execPath, [...nodeArgs, CLI, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: cleanEnv(home, env),
  });
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function seedPi(home) {
  write(
    path.join(home, '.pi', 'agent', 'settings.json'),
    JSON.stringify({ defaultProvider: 'demo', defaultModel: 'deepseek-v4.1-flash' }),
  );
  write(
    path.join(home, '.pi', 'agent', 'models.json'),
    JSON.stringify({
      providers: {
        demo: {
          api: 'openai-completions',
          baseUrl: 'https://gateway.example/v1',
          apiKey: KEY,
          models: [{ id: 'deepseek-v4.1-flash', input: ['text', 'image'] }],
        },
      },
    }),
  );
}

test('shipgate --version 输出裸版本号（与 package.json 一致）且不含帮助文本', () => {
  const home = tmp('sg-mscli-version-');
  const res = runCli(['--version'], { home });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.equal(res.stdout.trim(), PKG.version);
  assert.ok(!res.stdout.includes('部署（最常用）'));
  const short = runCli(['-v'], { home });
  assert.equal(short.status, 0, short.stdout + short.stderr);
  assert.equal(short.stdout.trim(), PKG.version);
});

test('shipgate midscene --help 输出桥接子命令帮助而非总帮助', () => {
  const home = tmp('sg-mscli-help-');
  const res = runCli(['midscene', '--help'], { home });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /shipgate midscene bridge/);
  assert.match(res.stdout, /shipgate midscene verify/);
  assert.ok(!res.stdout.includes('部署（最常用）'));
});

test('shipgate midscene bridge --json 自动命中 pi 网关且无密钥明文', () => {
  const home = tmp('sg-mscli-bridge-');
  seedPi(home);
  const res = runCli(['midscene', 'bridge', '--json'], { home });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  const data = JSON.parse(res.stdout);
  assert.equal(data.ok, true);
  assert.equal(data.source, 'pi');
  assert.equal(data.modelFamily, 'deepseek');
  assert.equal(data.hasApiKey, true);
  assert.ok(!(res.stdout + res.stderr).includes(KEY), '输出不得包含密钥明文');
});

test('shipgate midscene bridge 在空白 HOME 无任何网关配置时退出码 3', () => {
  const home = tmp('sg-mscli-empty-');
  const res = runCli(['midscene', 'bridge'], { home });
  assert.equal(res.status, 3, res.stdout + res.stderr);
});

test('parseMidsceneArgs 提取桥接专属选项并完整保留后续参数', () => {
  const parsed = parseMidsceneArgs(['--from', 'pi', 'connect', '--url', 'http://localhost:3000', '--bridge']);
  assert.equal(parsed.from, 'pi');
  assert.deepEqual(parsed.passthrough, ['connect', '--url', 'http://localhost:3000', '--bridge']);
});

test('shipgate midscene web --help 透传给 midscene-web stub（不被 ShipGate 劫持）', () => {
  const home = tmp('sg-mscli-web-');
  const binDir = path.join(home, 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  const isWin = process.platform === 'win32';
  const stub = path.join(binDir, isWin ? 'midscene-web.cmd' : 'midscene-web');
  fs.writeFileSync(
    stub,
    isWin ? '@echo off\r\necho STUB_WEB_ARGS %*\r\n' : '#!/bin/sh\necho "STUB_WEB_ARGS $*"\n',
  );
  if (!isWin) fs.chmodSync(stub, 0o755);
  const res = runCli(['midscene', 'web', '--help'], { home });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /STUB_WEB_ARGS/);
  assert.match(res.stdout, /--help/);
  assert.ok(!res.stdout.includes('部署（最常用）'));
});

test('shipgate doctor --json：本地 pi 网关自动桥接使 configured/bridged 为真且不泄露密钥', () => {
  const home = tmp('sg-mscli-doctor-');
  seedPi(home);
  const offline = offlineStub(home);
  const res = runCli(['doctor', '--json'], { home, nodeArgs: ['--require', offline] });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  const data = JSON.parse(res.stdout);
  assert.equal(data.midsceneEnv.model.configured, true);
  assert.equal(data.midsceneEnv.model.bridged, true);
  assert.equal(data.midsceneEnv.model.mode, 'bridge');
  assert.ok(!(res.stdout + res.stderr).includes(KEY), '输出不得包含密钥明文');
});
