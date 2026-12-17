import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { scratch } from './tmpdir.mjs';

// The script resolves its package root from its own location, so a copy of it
// plus a few files is a throwaway package root to migrate and check.
const SCRIPT = fileURLToPath(new URL('../scripts/migrate-skillpack.mjs', import.meta.url));

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function inPackageRoot(run) {
  const root = scratch('shipgate-skillpack-');
  try {
    write(path.join(root, 'scripts', 'migrate-skillpack.mjs'), fs.readFileSync(SCRIPT, 'utf8'));
    write(path.join(root, 'commands', 'prd.md'), '# /prd\n');
    return run(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function migrate(root, ...args) {
  return spawnSync(process.execPath, [path.join(root, 'scripts', 'migrate-skillpack.mjs'), ...args], { encoding: 'utf8' });
}

// --- CHG-20261204-subagent-frontmatter-name ---

test('--check：agent 缺 name 时报出来并以退出码 1 结束', () => {
  inPackageRoot((root) => {
    write(path.join(root, 'agents', 'helper.md'), '---\ndescription: 只有描述\n---\n\n# helper\n');
    write(path.join(root, 'agents', 'bare.md'), '# 裸文件\n');

    const result = migrate(root, '--check');
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /agents\/helper\.md: missing-name/);
    assert.match(result.stderr, /agents\/bare\.md: no-frontmatter/);
  });
});

test('--check：agent 的 name 与 description 齐全时通过', () => {
  inPackageRoot((root) => {
    write(path.join(root, 'agents', 'helper.md'), '---\nname: helper\ndescription: 帮手\n---\n\n# helper\n');

    const result = migrate(root, '--check');
    assert.equal(result.status, 0, result.stderr);
  });
});

test('--apply：给缺 name 的 agent 补文件名，无 frontmatter 的补 name 与正文首句', () => {
  const src = scratch('shipgate-skillpack-src-');
  try {
    write(path.join(src, 'skills', 'demo', 'SKILL.md'), '---\ndescription: 演示\n---\n\n# demo\n');
    write(path.join(src, 'agents', 'helper.md'), '---\ndescription: 帮手\n---\n\n# helper\n');
    write(path.join(src, 'agents', 'bare.md'), '# 裸文件\n\n你是裸代理，负责占位。\n');

    inPackageRoot((root) => {
      const result = migrate(root, '--apply', '--src', src);
      assert.equal(result.status, 0, result.stderr);
      const helper = fs.readFileSync(path.join(root, 'agents', 'helper.md'), 'utf8');
      assert.match(helper, /^---\nname: helper\ndescription: 帮手\n---/);
      const bare = fs.readFileSync(path.join(root, 'agents', 'bare.md'), 'utf8');
      assert.match(bare, /^---\nname: bare\ndescription: 你是裸代理，负责占位。\n---\n\n# 裸文件\n/);
      assert.match(result.stdout, /补齐 frontmatter 3 个：demo, agents\/bare\.md, agents\/helper\.md/);
    });
  } finally {
    fs.rmSync(src, { recursive: true, force: true });
  }
});

// --- CHG-20261216-midscene-engine-network-probe ---

test('--check：内置 shipgate-* skill 缺 description 也要报错（不再被 SKIP_SKILLS 漏检）', () => {
  inPackageRoot((root) => {
    write(path.join(root, 'agents', 'helper.md'), '---\nname: helper\ndescription: 帮手\n---\n\n# helper\n');
    write(path.join(root, 'skills', 'shipgate', 'SKILL.md'), '---\nname: shipgate\n---\n\n# shipgate\n');
    const result = migrate(root, '--check');
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /shipgate: missing-description/);
  });
});

test('--check：技能总数按 skills/ 目录动态统计，不再硬编码 + 5', () => {
  inPackageRoot((root) => {
    write(path.join(root, 'agents', 'helper.md'), '---\nname: helper\ndescription: 帮手\n---\n\n# helper\n');
    write(path.join(root, 'skills', 'shipgate', 'SKILL.md'), '---\nname: shipgate\ndescription: 入口\n---\n\n# shipgate\n');
    write(path.join(root, 'skills', 'demo', 'SKILL.md'), '---\nname: demo\ndescription: 演示\n---\n\n# demo\n');
    const result = migrate(root, '--check');
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /技能目录 2 个（1 full-dev \+ 1 shipgate）/);
  });
});
