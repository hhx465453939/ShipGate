import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { AISLOP_CLI_HOOK_HARNESSES, AISLOP_PROJECT_ONLY_HOOKS, installDshAislopHook } from '../src/commands/deploy.mjs';
import { runQualityGate } from '../src/gates/quality.mjs';

function tmp(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('AISLOP_CLI_HOOK_HARNESSES 包含 pi；antigravity 明确归入项目级不污染全局', () => {
  for (const id of ['claude', 'codex', 'cursor', 'gemini', 'pi']) {
    assert.ok(AISLOP_CLI_HOOK_HARNESSES.includes(id), `应支持全局 ${id}`);
  }
  assert.ok(AISLOP_PROJECT_ONLY_HOOKS.includes('antigravity'), 'antigravity 应标为项目级避免写脏当前仓库');
});

test('installDshAislopHook：安装可加载 ESM 插件并注册 tools/result 监听', async () => {
  const home = tmp('sg-dsh-hook-');
  const dshDir = path.join(home, '.dsh');
  const res = installDshAislopHook({ id: 'dsh', detectPath: dshDir }, { dryRun: false });
  assert.equal(res.ok, true);
  assert.equal(res.action, 'installed');

  const entry = path.join(res.dest, 'index.js');
  const pkg = path.join(res.dest, 'package.json');
  assert.equal(fs.existsSync(entry), true);
  assert.equal(JSON.parse(fs.readFileSync(pkg, 'utf8')).type, 'module');

  const mod = await import(pathToFileURL(entry).href);
  assert.equal(mod.name, 'aislop-hook');
  assert.equal(typeof mod.apply, 'function');

  const listeners = [];
  mod.apply({ on: (event, fn) => listeners.push({ event, fn }) });
  assert.equal(listeners.length, 1);
  assert.equal(listeners[0].event, 'tools/result');
});

test('quality 闸：透传 --changes / --staged / --base 并准确回显 scope', () => {
  const captured = [];
  const fakeRun = (_bin, args) => {
    captured.push(args);
    return {
      ok: true,
      code: 0,
      stdout: JSON.stringify({
        cliVersion: '0.23.0',
        score: 95,
        scoreable: true,
        label: 'Healthy',
        diagnostics: [],
        coverage: { failedEngines: [] },
      }),
      stderr: '',
    };
  };

  const v1 = runQualityGate({
    cwd: process.cwd(),
    target: '.',
    min: 80,
    changes: true,
    base: 'origin/main',
    runFn: fakeRun,
    resolveBin: () => 'aislop',
  });
  assert.equal(v1.ok, true);
  assert.equal(v1.evidence.scope, 'changes');
  assert.equal(v1.evidence.base, 'origin/main');
  assert.ok(captured[0].includes('--changes'));
  assert.ok(captured[0].includes('--base'));
  assert.ok(captured[0].includes('origin/main'));

  const v2 = runQualityGate({
    cwd: process.cwd(),
    target: '.',
    min: 80,
    staged: true,
    runFn: fakeRun,
    resolveBin: () => 'aislop',
  });
  assert.equal(v2.ok, true);
  assert.equal(v2.evidence.scope, 'staged');
  assert.ok(captured[1].includes('--staged'));
  assert.equal(captured[1].includes('--changes'), false);
});
