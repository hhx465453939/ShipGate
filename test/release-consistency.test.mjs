import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { scratch } from './tmpdir.mjs';
import { runConsistencyChecks } from '../scripts/check-release-consistency.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts', 'check-release-consistency.mjs');

const REQUIRED_WORKFLOW_STEPS = [
  'node scripts/check-sensitive.mjs',
  'node --test test/*.test.mjs',
  'node scripts/migrate-skillpack.mjs --check',
  'node scripts/check-release-consistency.mjs',
  'node bin/shipgate.mjs spec check',
  'aislop@0.23.0',
  'node bin/shipgate.mjs quality .',
  'node bin/shipgate.mjs security .',
  'npm pack --dry-run',
];

test('check-release-consistency 脚本在当前仓库退出码 0', () => {
  const result = spawnSync(process.execPath, [SCRIPT], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test('ci.yml 与 release.yml 包含完全对齐的发布门禁步骤', () => {
  for (const workflow of ['ci.yml', 'release.yml']) {
    const text = fs.readFileSync(path.join(ROOT, '.github', 'workflows', workflow), 'utf8');
    for (const step of REQUIRED_WORKFLOW_STEPS) {
      assert.ok(text.includes(step), `${workflow} 缺少门禁步骤：${step}`);
    }
  }
});

test('package.json scripts 包含 release:check / test / skillpack:check / sensitive:check', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  for (const name of ['release:check', 'test', 'skillpack:check', 'sensitive:check']) {
    assert.ok(pkg.scripts?.[name], `package.json scripts 缺少 ${name}`);
  }
});

test('runConsistencyChecks：模板把技能数写成 32 时必须判红', () => {
  const root = scratch('sg-consistency-');
  fs.mkdirSync(path.join(root, 'skills'), { recursive: true });
  for (let i = 1; i <= 33; i += 1) {
    const name = `skill-${String(i).padStart(2, '0')}`;
    fs.mkdirSync(path.join(root, 'skills', name), { recursive: true });
    fs.writeFileSync(path.join(root, 'skills', name, 'SKILL.md'), `---\nname: ${name}\ndescription: demo\n---\n`);
  }
  fs.writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({
      name: 'shipgate-cli',
      version: '0.6.0',
      description: 'ShipGate — 33 dev skills.',
      files: ['bin', 'src', 'skills', 'commands', 'agents', 'templates', 'scripts', 'docs'],
    }),
  );
  fs.mkdirSync(path.join(root, 'templates'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'templates', 'agents-snippet.md'),
    '<!-- shipgate:begin v5 -->\n本机部署了 ShipGate {{VERSION}}：32 个开发 skill + 4 道闸。\n<!-- shipgate:end -->\n',
  );
  fs.writeFileSync(
    path.join(root, 'README.md'),
    [
      '# ShipGate',
      'deploy 33 engineering skills',
      '## 33 Full-Lifecycle Engineering Skills',
      'Expand all 33 bundled skills',
      'verify all 33 skills',
    ].join('\n'),
  );
  fs.writeFileSync(
    path.join(root, 'README.zh-CN.md'),
    [
      '# ShipGate',
      '把 33 个全周期开发 skill 部署',
      '## 33 个全周期开发 Skill',
      '展开查看 33 个随包分发的 Skill 清单',
      '校验 33 个 skill',
    ].join('\n'),
  );
  fs.mkdirSync(path.join(root, '.github', 'workflows'), { recursive: true });
  for (const name of ['ci.yml', 'release.yml']) {
    fs.copyFileSync(path.join(ROOT, '.github', 'workflows', name), path.join(root, '.github', 'workflows', name));
  }
  const result = runConsistencyChecks(root, { skipPack: true });
  assert.equal(result.ok, false);
  assert.ok(
    result.problems.some((p) => p.includes('templates/agents-snippet.md') && p.includes('技能数')),
    result.problems.join('\n'),
  );
});

test('check-release-consistency：新桥接模块与 midscene 命令纳入 npm 包白名单', () => {
  const script = fs.readFileSync(SCRIPT, 'utf8');
  assert.ok(script.includes('src/lib/midscene-bridge.mjs'), 'PACK_REQUIRED 应包含 src/lib/midscene-bridge.mjs');
  assert.ok(script.includes('src/commands/midscene.mjs'), 'PACK_REQUIRED 应包含 src/commands/midscene.mjs');
});
