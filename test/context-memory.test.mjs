import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  LIMITS,
  loopDir,
} from '../src/loop/state.mjs';
import { appendFacts, factsSlice, readFacts, scanFacts } from '../src/loop/facts.mjs';
import { compactText, writeCompactDirective } from '../src/loop/report.mjs';
import { summarize, percentiles } from '../src/loop/stats.mjs';

function tmpRepo() {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'shipgate-facts-'));
  fs.writeFileSync(
    path.join(cwd, 'package.json'),
    JSON.stringify({
      name: 'demo',
      type: 'module',
      bin: { demo: 'bin/demo.mjs' },
      engines: { node: '>=20' },
      scripts: { test: 'node --test' },
      dependencies: {},
    }, null, 2),
  );
  fs.writeFileSync(path.join(cwd, 'README.md'), '# Demo\n\n一句话说明这个仓库要解决的真实问题，长度足够进入事实卡。\n\n## 用法\n');
  fs.writeFileSync(path.join(cwd, 'AGENTS.md'), '# 约定\n');
  fs.mkdirSync(path.join(cwd, 'bin'));
  fs.mkdirSync(path.join(cwd, 'src'));
  fs.writeFileSync(path.join(cwd, 'bin', 'demo.mjs'), '#!/usr/bin/env node\n');
  fs.writeFileSync(
    path.join(cwd, 'src', 'a.mjs'),
    'export function hello(name, times) {\n  return name;\n}\nexport const VERSION = "1";\nexport class Box {}\n',
  );
  return cwd;
}

test('facts scan：提取 entry/api/config/convention，重复扫描幂等', () => {
  const cwd = tmpRepo();
  const first = scanFacts({ cwd });
  const lines = first.items.map((i) => `- [${i.tag}] ${i.text} (${i.source})`);
  assert.ok(lines.some((l) => l.includes('[entry]') && l.includes('bin.demo')), lines.join('\n'));
  assert.ok(lines.some((l) => l.includes('[api]') && l.includes('hello(name, times)')), lines.join('\n'));
  assert.ok(lines.some((l) => l.includes('[config]') && l.includes('type = module')));
  assert.ok(lines.some((l) => l.includes('[convention]') && l.includes('AGENTS.md')));
  assert.ok(lines.some((l) => l.includes('运行时零依赖')));

  const added = appendFacts(first.items, { cwd });
  assert.ok(added.added > 0);
  const second = appendFacts(first.items, { cwd });
  assert.equal(second.added, 0, '同一批事实重复追加必须为 0');
  assert.ok(added.bytes <= LIMITS.facts);
});

test('FACTS 超上限从最早条目开始丢并留 trimmed 标记', () => {
  const cwd = tmpRepo();
  const many = Array.from({ length: 400 }, (_, i) => ({
    tag: 'api',
    text: `函数 ${i} 的签名 ${'x'.repeat(60)}`,
    source: 'src/big.mjs',
  }));
  const result = appendFacts(many, { cwd });
  assert.ok(result.bytes <= LIMITS.facts, `bytes=${result.bytes}`);
  assert.ok(result.trimmed > 0);
  assert.match(readFacts({ cwd }), /facts:trimmed \d+/);
});

test('factsSlice 关键词命中且不超预算', () => {
  const cwd = tmpRepo();
  appendFacts([
    { tag: 'api', text: 'writeState(state, opts) 原子写 STATE', source: 'src/loop/state.mjs' },
    { tag: 'api', text: 'parseBudget(text) 解析预算', source: 'src/loop/budget.mjs' },
    { tag: 'convention', text: '文件命名 kebab-case', source: 'AGENTS.md' },
  ], { cwd });
  const hit = factsSlice(['state', '预算'], { cwd, maxBytes: 200 });
  assert.match(hit.text, /writeState/);
  assert.match(hit.text, /parseBudget/);
  assert.ok(Buffer.byteLength(hit.text) <= 200);
  assert.equal(factsSlice(['不存在的词'], { cwd }).matched, 0);
});

test('compact 三档模板：deep 含保留/丢弃，且 ≤1.5KB', () => {
  const deep = compactText({ state: { round: 9, done: ['a'] }, deep: true });
  assert.match(deep, /保留/);
  assert.match(deep, /丢弃/);
  assert.ok(Buffer.byteLength(deep) <= 1500);
  const facts = compactText({ facts: true });
  assert.match(facts, /FACTS\.md/);
  assert.match(facts, /\[api\]/);

  const cwd = tmpRepo();
  const file = writeCompactDirective({ cwd, state: { round: 3, done: [] }, deep: true });
  assert.ok(file.endsWith(path.join('shipgate', 'COMPACT.md')));
  assert.match(fs.readFileSync(file, 'utf8'), /深度冷凝/);
  assert.equal(path.dirname(path.dirname(file)), cwd);
  assert.equal(path.basename(loopDir(cwd)), 'shipgate');
});

test('stats：轮次/tokens/闸/注入 p95 与超限计数', () => {
  const entries = [
    { ts: '2026-01-01T00:00:00Z', event: 'loop_start' },
    { ts: '2026-01-01T00:01:00Z', event: 'round_start', round: 1, injection_bytes: 1200 },
    { ts: '2026-01-01T00:02:00Z', event: 'harness_exit', duration_ms: 60_000, tokens_in: 100, tokens_out: 20, tokens_total: 120 },
    { ts: '2026-01-01T00:03:00Z', event: 'gate', gate: 'spec', status: 'pass' },
    { ts: '2026-01-01T00:04:00Z', event: 'gate', gate: 'quality', status: 'skipped' },
    { ts: '2026-01-01T00:05:00Z', event: 'round_start', round: 2, injection_bytes: 2048 },
    { ts: '2026-01-01T00:06:00Z', event: 'harness_exit', duration_ms: 30_000, tokens_in: 50, tokens_out: 10, tokens_estimated: true },
    { ts: '2026-01-01T00:07:00Z', event: 'stuck' },
    { ts: '2026-01-01T00:08:00Z', event: 'intervene' },
    { ts: '2026-01-01T00:09:00Z', event: 'compact' },
    { ts: '2026-01-01T00:10:00Z', event: 'round_start', round: 3, injection_bytes: 4097 },
  ];
  const stats = summarize(entries);
  assert.equal(stats.rounds, 3);
  assert.equal(stats.tokens.in, 150);
  assert.equal(stats.tokens.out, 30);
  assert.equal(stats.tokens.estimated, 1);
  assert.equal(stats.gates.pass, 1);
  assert.equal(stats.gates.skipped, 1);
  assert.equal(stats.stuck, 1);
  assert.equal(stats.intervene, 1);
  assert.equal(stats.compacts, 1);
  assert.equal(stats.injection.max, 4097);
  assert.equal(stats.injection.overLimit, 1);
  assert.equal(stats.injection.count, 3);
  assert.equal(stats.window.first, '2026-01-01T00:00:00Z');
  assert.equal(percentiles([]).count, 0);
});
