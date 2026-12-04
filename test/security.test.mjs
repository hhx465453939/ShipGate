import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runLocalSecurityAudit, runPentestGate, runSecurityGate } from '../src/gates/security.mjs';

const P = (...parts) => parts.join('');

function tmpdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'shipgate-sec-'));
}

test('默认本地静态安全审计：干净目录通过且不发外网包', () => {
  const cwd = tmpdir();
  fs.writeFileSync(path.join(cwd, 'app.js'), 'export const add = (a, b) => a + b;\n');
  const verdict = runLocalSecurityAudit({ cwd, skipAislop: true });
  assert.equal(verdict.ok, true);
  assert.equal(verdict.code, 0);
  assert.equal(verdict.evidence.mode, 'local');
  assert.equal(verdict.evidence.scannedFiles, 1);
});

test('默认本地静态安全审计：命中明文私钥与 Token 返回退出码 1 且不回显密钥值', () => {
  const cwd = tmpdir();
  const fakeKey = P('-----BEGIN ', 'RSA PRIVATE ', 'KEY-----\nMIIEFAKE\n');
  const fakeTok = P('gh', 'p_', '1234567890abcdefghij123456');
  fs.writeFileSync(path.join(cwd, 'leak.txt'), `${fakeKey}token=${fakeTok}\n`);
  const verdict = runSecurityGate({ cwd, skipAislop: true });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, 1);
  assert.equal(verdict.evidence.mode, 'local');
  assert.ok(verdict.findings.some((f) => f.rule === 'security/private-key'));
  assert.ok(verdict.findings.some((f) => f.rule === 'security/secret-token'));
  assert.doesNotMatch(JSON.stringify(verdict), new RegExp(fakeTok), '日志/输出不得泄露明文密钥');
});

test('外打模式无 --scope 直接拒绝（退出码 2）', () => {
  const verdict = runSecurityGate({ cwd: tmpdir(), mode: 'pentest' });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, 2);
  assert.match(verdict.summary, /scope/);
});

test('外打模式 --pentest 标志无 --scope 也拒绝（退出码 2）', () => {
  const verdict = runSecurityGate({ cwd: tmpdir(), pentest: true });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, 2);
});

test('scope 文件不存在 → 2', () => {
  const verdict = runSecurityGate({ cwd: tmpdir(), scope: './nope.md' });
  assert.equal(verdict.code, 2);
});

test('scope 内容过短 → 2', () => {
  const cwd = tmpdir();
  fs.writeFileSync(path.join(cwd, 'scope.md'), 'x');
  const verdict = runSecurityGate({ cwd, scope: 'scope.md' });
  assert.equal(verdict.code, 2);
});

test('外打模式：cbh 缺失 → 3 且给出一键预装命令与上游仓库', () => {
  const cwd = tmpdir();
  fs.writeFileSync(
    path.join(cwd, 'scope.md'),
    '# Scope\n\n## In scope\n*.example.com\n\n## Out of scope\nthird-party\n',
  );
  const verdict = runPentestGate({ cwd, scope: 'scope.md', whichFn: () => null });
  assert.equal(verdict.code, 3);
  assert.match(verdict.evidence.install, /shipgate engines install cbh/);
  assert.match(verdict.evidence.sourceRepo, /Claude-BugHunter/);
});

test('外打模式：scope 合法且 cbh 就绪 → 0，附源码路径/侦察工具/下一步，绝不自动发包', () => {
  const cwd = tmpdir();
  fs.writeFileSync(path.join(cwd, 'scope.md'), '# Scope\n\nIn scope: *.example.com and api.example.com\n');
  const verdict = runPentestGate({
    cwd,
    scope: 'scope.md',
    dryRun: true,
    whichFn: (bin) => (bin === 'cbh' ? '/usr/local/bin/cbh' : null),
  });
  assert.equal(verdict.code, 0);
  assert.equal(verdict.evidence.dryRun, true);
  assert.equal(verdict.evidence.mode, 'pentest');
  assert.match(verdict.evidence.sourceRepo, /Claude-BugHunter/);
  assert.equal(verdict.evidence.updateCommand, 'shipgate engines update cbh');
  assert.ok(Array.isArray(verdict.evidence.next));
  assert.ok(verdict.evidence.reconTools && typeof verdict.evidence.reconTools.httpx === 'object');
});
