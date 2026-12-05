import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { BUILTIN, allHarnesses, resolveHarness } from '../src/harness/index.mjs';
import { DEFAULTS } from '../src/lib/cfg.mjs';
import { hashFile } from '../src/lib/fsx.mjs';
import { hashTree, retireLegacyArtifacts, skillsSource } from '../src/lib/skills.mjs';
import { expectedBlockVersion } from '../src/inject/render.mjs';
import { ruleFileFindings, runShipGate } from '../src/gates/ship.mjs';
import { scratch as tmp } from './tmpdir.mjs';

const LIMIT = 24_000;
const BLOCK = `<!-- shipgate:begin ${expectedBlockVersion()} -->\n- 规则\n<!-- shipgate:end -->`;

function builtin(id) {
  return resolveHarness(allHarnesses(DEFAULTS).find((h) => h.id === id));
}

// 一份规则文件：n 字节的用户正文 + 托管区块 + 区块之后的行（本机的 CLAUDE.md 就在区块后跟了 @AISLOP.md）。
function ruleFile(bodyBytes, tailBytes = 0) {
  const file = path.join(tmp('sg-rule-limit-'), 'GEMINI.md');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${'x'.repeat(bodyBytes)}\n\n${BLOCK}\n${'y'.repeat(tailBytes)}\n`);
  return file;
}

const antigravityWith = (file) => ({ ...builtin('antigravity'), injectPath: file, skillsPath: null });
const manifest = { harnesses: {} };

test('ship 闸：托管区块落在读取上限之外 → RULE_BLOCK_TRUNCATED，闸变红', () => {
  const file = ruleFile(29_000);
  const result = runShipGate({ harnesses: [antigravityWith(file)], manifest, skillsSource: skillsSource() });
  assert.equal(result.ok, false);
  assert.equal(result.code, 1);
  assert.equal(result.summary, '1 处产物不一致');
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].code, 'RULE_BLOCK_TRUNCATED');
  assert.equal(result.findings[0].level, 'error');
  assert.equal(result.findings[0].harness, 'antigravity');
  assert.match(result.findings[0].message, /托管区块排在第 29,002–[\d,]+ 字节，超出了 Antigravity 的读取上限 24,000 字节/);
  assert.match(result.findings[0].remedy, /fit-rule-file\.mjs" --agent antigravity$/);
});

test('ship 闸：文件超限但托管区块完好 → 只有 warn 级的 RULE_FILE_OVER_LIMIT，不算不一致', () => {
  const file = ruleFile(23_000, 2_000);
  const result = runShipGate({ harnesses: [antigravityWith(file)], manifest, skillsSource: skillsSource() });
  assert.equal(result.ok, true);
  assert.equal(result.code, 0);
  assert.equal(result.summary, '1 个 harness 的产物与 manifest 一致，另有 1 条提醒');
  assert.equal(result.findings[0].code, 'RULE_FILE_OVER_LIMIT');
  assert.equal(result.findings[0].level, 'warn');
  assert.match(result.findings[0].message, /托管区块在上限之内，不受影响/);
});

test('ship 闸：文件不超限、或 harness 没有声明上限 → 不报', () => {
  assert.deepEqual(ruleFileFindings(antigravityWith(ruleFile(LIMIT - 200))), []);
  const claude = { ...builtin('claude'), injectPath: ruleFile(400_000), skillsPath: null };
  assert.equal(claude.ruleLimitBytes, null);
  assert.deepEqual(ruleFileFindings(claude), []);
});

test('ship 闸：没有拆分预设的 harness 只给通用建议；区块缺失或版本旧时不重复报', () => {
  const dsh = { ...builtin('dsh'), injectPath: ruleFile(70_000), skillsPath: null };
  const [finding] = ruleFileFindings(dsh);
  assert.equal(finding.code, 'RULE_BLOCK_TRUNCATED');
  assert.match(finding.message, /dsh 的读取上限 65,536 字节/);
  assert.doesNotMatch(finding.remedy, /fit-rule-file/);
  assert.match(finding.remedy, /挪到 dsh 支持的其他规则来源/);

  const stale = path.join(tmp('sg-rule-stale-'), 'AGENTS.md');
  fs.writeFileSync(stale, '<!-- shipgate:begin v2 -->\n旧规则\n<!-- shipgate:end -->\n');
  assert.deepEqual(ruleFileFindings(antigravityWith(stale)), [], '版本问题归版本检查报');
  assert.deepEqual(ruleFileFindings(antigravityWith(path.join(tmp('sg-rule-none-'), 'nope.md'))), []);
});

test('harness 表：三个有硬上限的 agent 写了 ruleLimitBytes；antigravity 的旧落点与保留的 workflows 都在表里', () => {
  assert.equal(builtin('antigravity').ruleLimitBytes, 24_000);
  assert.equal(builtin('dsh').ruleLimitBytes, 65_536);
  assert.equal(builtin('zcode').ruleLimitBytes, 102_400);
  assert.equal(builtin('claude').ruleLimitBytes, null);

  const ag = builtin('antigravity');
  assert.deepEqual(
    ag.legacyPaths.map((item) => [item.kind, path.basename(item.dir)]),
    [
      ['skills', 'global_skills'],
      ['commands', 'global_workflows'],
    ],
  );
  assert.ok(ag.legacyPaths.every((item) => item.dir.includes(path.join('.gemini', 'antigravity'))));
  assert.equal(ag.commands, '~/.gemini/config/global_workflows', 'workflows 仍被 44.9.1 读取，落点保留');
});

test('自定义 harness 的 ruleLimitBytes：合法值透传，非法值报错', () => {
  const withLimit = (ruleLimitBytes) =>
    resolveHarness(allHarnesses({ ...DEFAULTS, custom: { mine: { inject: '~/AGENTS.md', ruleLimitBytes } } }).find((h) => h.id === 'mine'));
  assert.equal(withLimit(24_000).ruleLimitBytes, 24_000);
  assert.equal(withLimit(undefined).ruleLimitBytes, null);
  for (const bad of [0, -1, '24000', 1.5]) {
    assert.throws(() => withLimit(bad), /自定义 harness mine 的 ruleLimitBytes 必须是正整数/);
  }
});

test('dev-host-init 整份重写的文件里，凡是 ShipGate 的注入文件，「文件 → harness」对照表都与内置表一致', () => {
  const dir = path.join(skillsSource(), 'dev-host-init', 'scripts');
  const mirrors = JSON.parse(fs.readFileSync(path.join(dir, 'shipgate-mirrors.json'), 'utf8'));
  // 渲染器整份重写的文件清单从源码里读（不再抄一份）：全局主文档列表 + 直接以 w(os.path.join(HOME, …)) 写出的文件。
  const py = fs.readFileSync(path.join(dir, 'render-now.py'), 'utf8');
  const rel = (m) => `~/${m[1].match(/"([^"]+)"/g).map((part) => part.slice(1, -1)).join('/')}`;
  const written = [
    ...[...(/masters = \[([\s\S]*?)\]/.exec(py)?.[1] ?? '').matchAll(/os\.path\.join\(HOME, ([^)]*)\)/g)].map(rel),
    ...[...py.matchAll(/\bw\(os\.path\.join\(HOME, ([^)]*)\)/g)].map(rel),
  ];
  assert.ok(
    written.includes('~/.pi/agent/APPEND_SYSTEM.md') && written.includes('~/AGENTS.md') && written.length >= 5,
    `应读到 4 份主文档 + pi 的 APPEND_SYSTEM.md，实际：${written}`,
  );

  for (const file of new Set(written)) {
    const expected = BUILTIN.filter((h) => h.inject === file).map((h) => h.id);
    assert.deepEqual([...(mirrors[file] ?? [])].sort(), expected.sort(), `${file} 对应的 harness 与内置表不一致`);
  }
  assert.deepEqual(Object.keys(mirrors).sort(), written.filter((file) => mirrors[file]).sort(), '对照表里有渲染器不重写的文件');
  assert.equal(mirrors['~/AGENTS.md'], undefined, '通用 AGENTS.md 没有内置 harness 注入，不该出现在对照表里');
});

function legacyHome() {
  const root = tmp('sg-legacy-');
  const skillsDir = path.join(root, 'antigravity', 'global_skills');
  const commandsDir = path.join(root, 'antigravity', 'global_workflows');
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  write(path.join(skillsDir, 'alpha', 'SKILL.md'), 'name: alpha\n');
  write(path.join(skillsDir, 'alpha', 'references', 'a.md'), 'a\n');
  write(path.join(skillsDir, 'beta', 'SKILL.md'), 'name: beta\n');
  write(path.join(skillsDir, 'gamma', 'SKILL.md'), 'name: gamma\n');
  write(path.join(skillsDir, 'delta', 'SKILL.md'), 'name: delta\n');
  write(path.join(commandsDir, 'one.md'), '---\ndescription: 1\n---\n');
  write(path.join(commandsDir, 'two.md'), '---\ndescription: 2\n---\n');
  write(path.join(commandsDir, 'notes.txt'), 'mine\n');
  const outside = path.join(root, 'elsewhere');
  write(path.join(outside, 'SKILL.md'), 'name: elsewhere\n');
  fs.symlinkSync(outside, path.join(skillsDir, 'link'), 'junction');

  const hash = (dir) => hashTree(path.join(skillsDir, dir));
  const record = {
    skills: {
      alpha: { hash: hash('alpha') },
      gamma: { hash: hash('gamma') },
      delta: { hash: hash('delta') },
      link: { hash: 'irrelevant' },
    },
    commands: { 'one.md': { hash: hashFile(path.join(commandsDir, 'one.md')) }, 'two.md': { hash: 'stale-on-purpose' } },
  };
  write(path.join(skillsDir, 'gamma', 'SKILL.md'), 'name: gamma\n改过了\n');
  return {
    harness: {
      id: 'antigravity',
      skillsPath: null,
      legacyPaths: [
        { kind: 'skills', dir: skillsDir },
        { kind: 'commands', dir: commandsDir },
      ],
    },
    record,
    skillsDir,
    commandsDir,
    outside,
  };
}

const names = (items) => items.map((item) => item.name).sort();
const reasons = (items) => items.map(({ name, reason }) => [name, reason]).sort(byName);

function byName(a, b) {
  return a[0].localeCompare(b[0]);
}

test('retireLegacyArtifacts：只停用「manifest 记过且哈希一致」的条目，其余指名留下', () => {
  const { harness, record, skillsDir, commandsDir, outside } = legacyHome();
  const result = retireLegacyArtifacts(harness, record);

  assert.deepEqual(names(result.removed), ['alpha', 'delta', 'one.md']);
  assert.deepEqual(reasons(result.kept), [
    ['beta', 'manifest 没记'],
    ['gamma', '哈希与 manifest 不一致'],
    ['link', '形状不对，不是 ShipGate 分发的'],
    ['notes.txt', 'manifest 没记'],
    ['two.md', '哈希与 manifest 不一致'],
  ]);
  assert.equal(fs.existsSync(path.join(skillsDir, 'alpha')), false);
  assert.equal(fs.existsSync(path.join(skillsDir, 'delta')), false);
  assert.equal(fs.existsSync(path.join(commandsDir, 'one.md')), false);
  for (const left of ['beta', 'gamma', 'link']) assert.ok(fs.existsSync(path.join(skillsDir, left)), `${left} 要留着`);
  assert.ok(fs.existsSync(path.join(commandsDir, 'two.md')));
  assert.ok(fs.existsSync(path.join(outside, 'SKILL.md')), '链接指向的真实目录不能被动');
  assert.deepEqual(result.removedDirs, [], '还有不能动的条目，目录不删');
  assert.equal(Object.keys(record.skills).length, 4, 'manifest 不改');
});

test('retireLegacyArtifacts：干跑只分类不写盘；目录空了才删目录', () => {
  const { harness, record, skillsDir, commandsDir } = legacyHome();
  const before = fs.readdirSync(skillsDir).sort();
  const dry = retireLegacyArtifacts(harness, record, { dryRun: true });
  assert.deepEqual(names(dry.removed), ['alpha', 'delta', 'one.md']);
  assert.deepEqual(fs.readdirSync(skillsDir).sort(), before);
  assert.ok(fs.existsSync(path.join(commandsDir, 'one.md')));

  const all = tmp('sg-legacy-all-');
  const dir = path.join(all, 'old_skills');
  fs.mkdirSync(path.join(dir, 'solo'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'solo', 'SKILL.md'), 'name: solo\n');
  const lone = { id: 'x', legacyPaths: [{ kind: 'skills', dir }] };
  const rec = { skills: { solo: { hash: hashTree(path.join(dir, 'solo')) } } };
  const planned = retireLegacyArtifacts(lone, rec, { dryRun: true });
  assert.deepEqual(planned.removedDirs, [dir]);
  assert.ok(fs.existsSync(dir), '干跑不删目录');
  const done = retireLegacyArtifacts(lone, rec);
  assert.deepEqual(done.removedDirs, [dir]);
  assert.equal(fs.existsSync(dir), false);
});

test('retireLegacyArtifacts：目录本身是链接就不跟随；目录不存在就跳过；没声明旧落点的 harness 什么都不做', () => {
  const target = tmp('sg-legacy-target-');
  fs.mkdirSync(path.join(target, 'solo'), { recursive: true });
  fs.writeFileSync(path.join(target, 'solo', 'SKILL.md'), 'name: solo\n');
  const link = path.join(tmp('sg-legacy-link-'), 'global_skills');
  fs.symlinkSync(target, link, 'junction');
  const record = { skills: { solo: { hash: hashTree(path.join(target, 'solo')) } } };
  const linked = retireLegacyArtifacts({ id: 'x', legacyPaths: [{ kind: 'skills', dir: link }] }, record);
  assert.deepEqual(linked.removed, []);
  assert.deepEqual(linked.kept, [{ kind: 'skills', name: link, reason: '目录是链接，不跟随' }]);
  assert.ok(fs.existsSync(path.join(target, 'solo', 'SKILL.md')), '链接目标里的文件不能被动');

  const gone = retireLegacyArtifacts({ id: 'x', legacyPaths: [{ kind: 'skills', dir: path.join(target, 'nope') }] }, record);
  assert.deepEqual(gone, { removed: [], kept: [], removedDirs: [] });
  assert.deepEqual(retireLegacyArtifacts({ id: 'y' }, record), { removed: [], kept: [], removedDirs: [] });
});
