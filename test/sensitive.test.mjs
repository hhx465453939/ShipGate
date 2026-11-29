import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { scan, scanText } from '../src/lib/sensitive.mjs';

// 样本全部用片段拼接：本测试文件自身不能触发扫描规则。
const S = {
  winHome: `C:${'\\'}Users${'\\'}sample-user${'\\'}x`,
  posixHome: `/ho${'me'}/sample-user/x`,
  devDrive: `E:${'/'}Development${'/'}proj`,
  privateMount: `/mn${'t'}/data/Development/proj/`,
  approval: `sh${'pc'}_abc12345`,
  handle: `damn${'cheater'}`,
  email: `sam${'ple'}@${'corp'}.${'io'}`,
  token: `gh${'p'}_${'a'.repeat(24)}`,
};

const CLEAN = [
  `C:${'\\'}Users${'\\'}<user>${'\\'}x`,
  `/ho${'me'}/user/x`,
  '/srv/a',
  '/mn' + 't/dev/xxx',
  'maintainer',
  `noreply@${'users.noreply.github.com'}`,
  '<user>@<host>',
  'ssh <host>',
];

test('每类敏感样本都能命中对应规则', () => {
  const cases = [
    ['windows-user-path', S.winHome],
    ['posix-home-path', S.posixHome],
    ['local-dev-path', S.devDrive],
    ['local-dev-path', S.privateMount],
    ['approval-id', S.approval],
    ['known-handle', S.handle],
    ['secret-token', S.token],
    ['personal-email', S.email],
  ];
  for (const [rule, line] of cases) {
    const hits = scanText('sample.txt', line);
    assert.ok(hits.some((hit) => hit.rule === rule), `${rule} 未命中：${hits.map((h) => h.rule).join(',') || '无'}`);
  }
});

test('允许形态不误报', () => {
  for (const line of CLEAN) {
    assert.deepEqual(scanText('sample.txt', line), [], `误报：${line}`);
  }
});

test('扫描器自身源码不触发自身规则', () => {
  for (const file of [
    'src/lib/sensitive.mjs',
    'scripts/check-sensitive.mjs',
    'test/sensitive.test.mjs',
  ]) {
    const hits = scanText(file, fs.readFileSync(file, 'utf8'));
    assert.deepEqual(hits, [], `${file} 自触发：${JSON.stringify(hits)}`);
  }
});

test('scanWorktree / scanHistory 在临时 git 仓库里都能命中', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipgate-sensitive-'));
  try {
    const git = (args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
    git(['init', '-q']);
    git(['config', 'user.name', 'Test']);
    git(['config', 'user.email', `noreply@${'users.noreply.github.com'}`]);
    fs.writeFileSync(path.join(dir, 'leak.txt'), `${S.approval}\n`);
    git(['add', 'leak.txt']);
    git(['commit', '-q', '-m', 'add sample']);

    const worktree = scan({ cwd: dir });
    assert.equal(worktree.ok, false);
    assert.ok(worktree.hits.some((hit) => hit.rule === 'approval-id'));

    const history = scan({ mode: 'history', cwd: dir });
    assert.equal(history.ok, false);
    assert.ok(history.hits.some((hit) => hit.rule === 'approval-id'));
    assert.ok(history.hits.every((hit) => hit.commit && hit.file));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('仓库当前工作树干净（CLI --json 可解析）', () => {
  const out = execFileSync(process.execPath, ['scripts/check-sensitive.mjs', '--json'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    encoding: 'utf8',
  });
  const result = JSON.parse(out);
  assert.equal(result.ok, true);
  assert.equal(result.hits.length, 0);
});
