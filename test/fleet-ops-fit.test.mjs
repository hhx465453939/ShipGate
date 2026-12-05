import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { scratch as tmp } from './tmpdir.mjs';

const FIT = path.resolve(import.meta.dirname, '..', 'skills', 'agent-fleet-ops', 'scripts', 'fit-rule-file.mjs');
const MAIN = path.join('.gemini', 'GEMINI.md');
const SIDE = path.join('.gemini', 'config', 'plugins', 'user-rules-ext', 'rules', 'ext.md');
const BLOCK_START = '<!-- shipgate:begin v4 -->\n';
const BLOCK_END = '<!-- shipgate:end -->\n';

function runFit(home, args = []) {
  return spawnSync(process.execPath, [FIT, '--home', home, ...args], { encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } });
}

function write(home, rel, text) {
  fs.mkdirSync(path.dirname(path.join(home, rel)), { recursive: true });
  fs.writeFileSync(path.join(home, rel), text);
}

function snapshot(dir) {
  const out = [];
  const walk = (at) => {
    for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
      const full = path.join(at, entry.name);
      if (entry.isSymbolicLink()) out.push(`${full}|link`);
      else if (entry.isDirectory()) walk(full);
      else out.push(`${full}|${fs.statSync(full).size}|${fs.statSync(full).mtimeMs}`);
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return out.sort();
}

function section(index, targetBytes, eol = '\n') {
  const heading = `## 第 ${index} 节${eol}${eol}`;
  const body = [];
  let size = Buffer.byteLength(heading);
  for (let k = 0; size < targetBytes; k += 1) {
    const line = `- 第 ${index}-${k} 条：先动脑子综合判断，查清根因再动手，不许偷懒。${eol}`;
    body.push(line);
    size += Buffer.byteLength(line);
  }
  return heading + body.join('');
}

function block(totalBytes, eol = '\n') {
  const body = [];
  let size = Buffer.byteLength(BLOCK_START) + Buffer.byteLength(BLOCK_END);
  for (let k = 0; size < totalBytes; k += 1) {
    const line = `- ShipGate 规则第 ${k} 条：四道闸按顺序过，不为了过闸调低阈值。${eol}`;
    body.push(line);
    size += Buffer.byteLength(line);
  }
  return `${BLOCK_START}${eol}${body.join('')}${eol}${BLOCK_END}`;
}

// 与真实样本同比例：36 KB 出头，6.8 KB 的托管区块排在最后。
function ruleFile({ withBlock = true, eol = '\n', sections = 20 } = {}) {
  const head = `始终说人话。${eol}${eol}${Array.from({ length: sections }, (_, i) => section(i + 1, 1480, eol)).join('')}`;
  return withBlock ? `${head}${block(6831, eol)}@AISLOP.md${eol}` : head;
}

const linesOf = (text) => {
  const lines = text.split(/(?<=\n)/);
  if (lines.at(-1) === '') lines.pop();
  return lines.map((line) => line.replace(/\r?\n$/, ''));
};

function counts(lines) {
  const map = new Map();
  for (const line of lines) map.set(line, (map.get(line) ?? 0) + 1);
  return map;
}

function assertNothingLost(original, main, side) {
  const left = counts([...linesOf(main), ...linesOf(side)]);
  for (const [line, count] of counts(linesOf(original))) {
    assert.ok((left.get(line) ?? 0) >= count, `这一行在拆分后丢了：${line.slice(0, 40)}`);
  }
}

test('拆分：干跑不写盘；--apply 后主文件进上限、区块完整、一行不丢；再跑报告无需拆分', () => {
  for (const eol of ['\n', '\r\n']) {
    const home = tmp(`fleet-fit-${eol === '\n' ? 'lf' : 'crlf'}-`);
    const original = ruleFile({ eol });
    write(home, MAIN, original);
    const before = snapshot(home);

    const dry = runFit(home);
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /干跑，未写盘/);
    assert.deepEqual(snapshot(home), before, '干跑不得写盘');

    const applied = runFit(home, ['--apply']);
    assert.equal(applied.status, 0, applied.stderr);
    assert.match(applied.stdout, /已写盘并通过复核/);
    assert.match(applied.stdout, /插件清单 .*新建/);

    const main = fs.readFileSync(path.join(home, MAIN), 'utf8');
    const side = fs.readFileSync(path.join(home, SIDE), 'utf8');
    assert.ok(Buffer.byteLength(main) <= 24000 - 1024, `主文件 ${Buffer.byteLength(main)} 字节`);
    assert.ok(Buffer.byteLength(side) <= 24000, `旁路文件 ${Buffer.byteLength(side)} 字节`);
    assert.ok(main.includes(block(6831, eol)), '托管区块必须原样留在主文件');
    assert.ok(main.trimEnd().endsWith('@AISLOP.md'), '区块之后的行留在主文件');
    assert.match(side, /^---\ntrigger: always_on\n---\n<!-- agent-fleet-ops:side-file v1 -->\n/);
    assertNothingLost(original, main, side);
    assert.equal(JSON.parse(fs.readFileSync(path.join(home, path.dirname(path.dirname(SIDE)), 'plugin.json'), 'utf8')).name, 'user-rules-ext');
    assert.ok(fs.readdirSync(path.join(home, '.gemini')).some((f) => /^GEMINI\.md\.fleet-ops-bak\.\d{4}-\d{2}-\d{2}$/.test(f)), '写盘前要留备份');

    const again = runFit(home, ['--apply']);
    assert.equal(again.status, 0, again.stderr);
    assert.match(again.stdout, /不需要拆分/);
    assert.equal(fs.readFileSync(path.join(home, MAIN), 'utf8'), main, '第二次运行不得再改主文件');
  }
});

test('拆分：旁路文件是外来文件、或上限小到放不下、或托管区块残缺 → 退出码 3 且不写盘', () => {
  const foreign = tmp('fleet-foreign-');
  write(foreign, MAIN, ruleFile());
  write(foreign, SIDE, '用户自己写的规则\n');
  const before = snapshot(foreign);
  const refused = runFit(foreign, ['--apply']);
  assert.equal(refused.status, 3);
  assert.match(refused.stdout, /不是本脚本生成/);
  assert.deepEqual(snapshot(foreign), before);

  const tight = tmp('fleet-tight-');
  write(tight, MAIN, ruleFile());
  const tooSmall = runFit(tight, ['--apply', '--limit', '5000']);
  assert.equal(tooSmall.status, 3);
  assert.match(tooSmall.stdout, /连开头部分都放不下/);
  assert.deepEqual(fs.readdirSync(path.join(tight, '.gemini')), ['GEMINI.md']);

  const broken = tmp('fleet-broken-');
  write(broken, MAIN, ruleFile().replace(BLOCK_END, ''));
  const partial = runFit(broken, ['--apply']);
  assert.equal(partial.status, 3);
  assert.match(partial.stdout, /托管区块残缺/);
  assert.deepEqual(fs.readdirSync(path.join(broken, '.gemini')), ['GEMINI.md']);
});

test('拆分：文件里还没有托管区块时按 --block-room 预留，之后补上区块仍在余量内', () => {
  const home = tmp('fleet-noblock-');
  write(home, MAIN, ruleFile({ withBlock: false }));
  const applied = runFit(home, ['--apply', '--block-room', '6900']);
  assert.equal(applied.status, 0, applied.stderr);
  assert.match(applied.stdout, /已为它预留 6,900 字节/);
  const main = fs.readFileSync(path.join(home, MAIN), 'utf8');
  assert.ok(Buffer.byteLength(main) <= 24000 - 1024 - 6900, `主文件 ${Buffer.byteLength(main)} 字节`);
  assert.equal(fs.readFileSync(path.join(home, SIDE), 'utf8').includes('## 第 20 节'), true, '最后一节先搬');

  write(home, MAIN, `${main}\n${block(6831)}`);
  assert.ok(Buffer.byteLength(fs.readFileSync(path.join(home, MAIN))) <= 24000 - 1024);
  const afterInstall = runFit(home, ['--apply']);
  assert.equal(afterInstall.status, 0, afterInstall.stderr);
  assert.match(afterInstall.stdout, /不需要拆分|逐字节相同，不重复搬/);
});

test('拆分：主文件被整份重渲染后再跑不产生副本；旁路文件里同名章节内容不同则拒绝', () => {
  const home = tmp('fleet-rerun-');
  const original = ruleFile();
  write(home, MAIN, original);
  assert.equal(runFit(home, ['--apply']).status, 0);
  const side = fs.readFileSync(path.join(home, SIDE), 'utf8');

  write(home, MAIN, original);
  const rerun = runFit(home, ['--apply']);
  assert.equal(rerun.status, 0, rerun.stderr);
  assert.match(rerun.stdout, /逐字节相同，不重复搬/);
  assert.equal(fs.readFileSync(path.join(home, SIDE), 'utf8'), side, '旁路文件不得出现副本');

  write(home, SIDE, side.replace('## 第 20 节\n', '## 第 20 节\n\n- 用户改过这一节\n'));
  const editedSide = fs.readFileSync(path.join(home, SIDE), 'utf8');
  write(home, MAIN, original);
  const conflict = runFit(home, ['--apply']);
  assert.equal(conflict.status, 3);
  assert.match(conflict.stdout, /同名章节「## 第 20 节」且内容不同/);
  assert.equal(fs.readFileSync(path.join(home, MAIN), 'utf8'), original, '拒绝时主文件不动');
  assert.equal(fs.readFileSync(path.join(home, SIDE), 'utf8'), editedSide, '拒绝时旁路文件不动');
});

test('拆分：不认识的参数、非正数的数值参数、缺值的参数 → 退出码 2', () => {
  const home = tmp('fleet-usage-');
  assert.equal(runFit(home, ['--bogus']).status, 2);
  assert.equal(runFit(home, ['--limit', 'abc']).status, 2);
  assert.equal(runFit(home, ['--margin', '0']).status, 2);
  assert.equal(runFit(home, ['--home']).status, 2);
});
