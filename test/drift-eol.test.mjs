import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { hashFile } from '../src/lib/fsx.mjs';
import { hashTree, installSkills, listSkillNames, skillsSource, sourceTreeDrift } from '../src/lib/skills.mjs';
import { runShipGate } from '../src/gates/ship.mjs';
import { scratch as tmp } from './tmpdir.mjs';

const LF = '\n';
const CRLF = '\r\n';
const SKILL = ['---', 'name: demo', 'description: used by a test', '---', '', 'body', ''].join(LF);
const SCRIPT = 'export const x = 1;\n';

const withEol = (text, eol) => text.split(LF).join(eol);

// A one-skill source tree (or its installed copy) written with the given line ending.
function tree(label, eol) {
  const dir = tmp(`sg-eol-${label}-`);
  fs.mkdirSync(path.join(dir, 'demo', 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'demo', 'SKILL.md'), withEol(SKILL, eol));
  fs.writeFileSync(path.join(dir, 'demo', 'scripts', 'run.mjs'), withEol(SCRIPT, eol));
  return dir;
}

function put(root, name, data) {
  fs.mkdirSync(path.join(root, 'demo'), { recursive: true });
  fs.writeFileSync(path.join(root, 'demo', name), data);
}

const AGENT = 'demo-agent';
const DRIFT = 'skill 与源不一致，需要重装：demo';

function check(source, dest) {
  return runShipGate({
    harnesses: [{ id: AGENT, skillsPath: dest, injectPath: null, gateDest: null }],
    manifest: { harnesses: { [AGENT]: { skills: { demo: { hash: hashTree(path.join(source, 'demo')) } } } } },
    skillsSource: source,
  });
}

test('ship 闸：已部署的 skill 与源只差换行符（CRLF / LF）时不算漂移', () => {
  for (const [from, to] of [
    [LF, CRLF],
    [CRLF, LF],
  ]) {
    const source = tree('source', from);
    const dest = tree('dest', to);
    assert.notEqual(
      hashFile(path.join(source, 'demo', 'SKILL.md')),
      hashFile(path.join(dest, 'demo', 'SKILL.md')),
      'precondition: the two files do differ byte for byte',
    );
    const verdict = check(source, dest);
    assert.equal(verdict.ok, true, `${JSON.stringify(from)} vs ${JSON.stringify(to)}`);
    assert.equal(verdict.code, 0);
    assert.deepEqual(verdict.findings, []);
    assert.equal(verdict.summary, '1 个 harness 的产物与 manifest 一致');
  }

  // Both endings inside one installed tree: each file is judged on its own.
  const source = tree('mixed-source', CRLF);
  const dest = tree('mixed-dest', LF);
  fs.writeFileSync(path.join(dest, 'demo', 'scripts', 'run.mjs'), withEol(SCRIPT, CRLF));
  assert.equal(check(source, dest).ok, true);
});

test('ship 闸：内容真的不同、文件缺失，照旧报 error', () => {
  const source = tree('real-source', LF);

  const edited = tree('real-edited', CRLF);
  fs.writeFileSync(path.join(edited, 'demo', 'SKILL.md'), withEol(SKILL.replace('body', 'edited'), CRLF));
  let verdict = check(source, edited);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, 1);
  assert.equal(verdict.summary, '1 处产物不一致');
  assert.equal(verdict.findings.length, 1);
  assert.equal(verdict.findings[0].level, 'error');
  assert.equal(verdict.findings[0].harness, AGENT);
  assert.equal(verdict.findings[0].message, DRIFT);

  // One byte more than a line ending: an extra blank line is still a change.
  const extraLine = tree('real-extra', LF);
  fs.appendFileSync(path.join(extraLine, 'demo', 'SKILL.md'), LF);
  verdict = check(source, extraLine);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.findings[0].message, DRIFT);

  const noScript = tree('real-noscript', CRLF);
  fs.rmSync(path.join(noScript, 'demo', 'scripts', 'run.mjs'));
  verdict = check(source, noScript);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.findings[0].message, DRIFT);

  const noEntry = tree('real-noentry', LF);
  fs.rmSync(path.join(noEntry, 'demo', 'SKILL.md'));
  verdict = check(source, noEntry);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.findings[0].message, `skill 缺失：${path.join(noEntry, 'demo', 'SKILL.md')}`);

  // A file the destination added on its own was never drift and stays that way.
  const own = tree('real-own', CRLF);
  fs.mkdirSync(path.join(own, 'demo', 'agents'), { recursive: true });
  fs.writeFileSync(path.join(own, 'demo', 'agents', 'openai.yaml'), 'interface: {}\n');
  assert.equal(check(source, own).ok, true);
});

test('ship 闸：二进制文件逐字节比，单独的 CR 不归一', () => {
  const source = tmp('sg-eol-binary-source-');
  const dest = tmp('sg-eol-binary-dest-');
  put(source, 'SKILL.md', 'name: demo\n');
  put(source, 'blob.bin', Buffer.from([0x00, 0x0d, 0x0a]));
  put(dest, 'SKILL.md', 'name: demo\r\n');
  put(dest, 'blob.bin', Buffer.from([0x00, 0x0a]));
  const verdict = check(source, dest);
  assert.equal(verdict.ok, false, 'a binary file that lost a CR byte is a real difference');
  assert.equal(verdict.findings.length, 1);
  assert.equal(verdict.findings[0].message, DRIFT);

  const crSource = tmp('sg-eol-cr-source-');
  const crDest = tmp('sg-eol-cr-dest-');
  put(crSource, 'SKILL.md', 'name: demo\r\n');
  put(crSource, 'notes.md', 'a\rb\n');
  put(crDest, 'SKILL.md', 'name: demo\n');
  put(crDest, 'notes.md', 'a\nb\n');
  assert.equal(check(crSource, crDest).ok, false, 'a lone CR is not a line ending git would convert');
  put(crDest, 'notes.md', 'a\rb\r\n');
  assert.equal(check(crSource, crDest).ok, true);
});

test('安装器照旧按字节：sourceTreeDrift 默认严格，installSkills 仍重装被改了换行符的文件', () => {
  const source = tree('installer-source', LF);
  const dest = tree('installer-dest', CRLF);
  assert.equal(sourceTreeDrift(path.join(source, 'demo'), path.join(dest, 'demo')), true, 'default is byte-exact');
  assert.equal(sourceTreeDrift(path.join(source, 'demo'), path.join(dest, 'demo'), { ignoreEol: true }), false);

  const harness = { id: AGENT, skillsPath: tmp('sg-eol-installed-'), injectPath: null, gateDest: null };
  const record = {};
  const first = installSkills(harness, record);
  assert.equal(first.installed.length, listSkillNames().length);
  assert.equal(first.skipped.length, 0);
  assert.equal(installSkills(harness, record).installed.length, 0, 'a second install has nothing to do');

  const name = 'shipgate-quality';
  const sourceFile = path.join(skillsSource(), name, 'SKILL.md');
  const deployed = path.join(harness.skillsPath, name, 'SKILL.md');
  const raw = fs.readFileSync(deployed, 'utf8');
  const flipped = raw.includes(CRLF) ? raw.split(CRLF).join(LF) : raw.split(LF).join(CRLF);
  assert.notEqual(flipped, raw, 'precondition: the line endings really changed');
  fs.writeFileSync(deployed, flipped);

  const verdict = runShipGate({ harnesses: [harness], manifest: { harnesses: { [AGENT]: record } }, skillsSource: skillsSource() });
  assert.equal(verdict.ok, true, 'the check does not call this drift');
  assert.deepEqual(verdict.findings, []);

  const third = installSkills(harness, record);
  assert.deepEqual(third.installed, [name], 'the installer still rewrites that one skill');
  assert.equal(hashFile(deployed), hashFile(sourceFile), 'and leaves it byte-equal to the source it ran from');
  assert.equal(installSkills(harness, record).installed.length, 0);
});
