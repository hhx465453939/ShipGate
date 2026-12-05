import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { AISLOP_CLI_HOOK_HARNESSES } from '../src/commands/deploy.mjs';
import { renderBlock } from '../src/inject/render.mjs';
import { BUILTIN, allHarnesses, resolveHarness } from '../src/harness/index.mjs';
import { DEFAULTS } from '../src/lib/cfg.mjs';
import { skillsSource } from '../src/lib/skills.mjs';
import { managedHarnesses } from '../src/lib/state.mjs';
import { scratch as tmp } from './tmpdir.mjs';

const FIT = path.resolve(import.meta.dirname, '..', 'skills', 'agent-fleet-ops', 'scripts', 'fit-rule-file.mjs');
const CLI = path.resolve(import.meta.dirname, '..', 'bin', 'shipgate.mjs');
// 取证结果（证据等级与版本见 skills/agent-fleet-ops/references/agent-cards.md 各 agent 的卡片）。
const ONBOARDED = {
  qwen: { detect: '~/.qwen', skills: null, inject: '~/.qwen/QWEN.md' },
  kiro: { detect: '~/.kiro', skills: '~/.kiro/skills', inject: '~/.kiro/steering/shipgate.md' },
  trae: { detect: '~/.trae', skills: '~/.trae/skills', inject: '~/.trae/user_rules.md' },
  qoder: { detect: '~/.qoder', skills: '~/.agents/skills', inject: '~/.qoder/AGENTS.md' },
  cline: { detect: '~/.cline', skills: '~/.agents/skills', inject: '~/.cline/rules/shipgate.md' },
  codebuddy: { detect: '~/.codebuddy', skills: '~/.codebuddy/skills', inject: '~/.codebuddy/rules/shipgate.mdc' },
  workbuddy: { detect: '~/.workbuddy', skills: '~/.workbuddy/skills', inject: null },
};
const resolved = allHarnesses(DEFAULTS).map(resolveHarness);
const one = (id) => resolved.find((h) => h.id === id);

test('内置表：有程序级证据的 7 个 agent 各有一条，detect / skills / inject 与取证结果逐项相同', () => {
  for (const [id, expected] of Object.entries(ONBOARDED)) {
    const harness = one(id);
    assert.ok(harness, `内置表里没有 ${id}`);
    assert.equal(harness.detect, expected.detect, `${id}.detect`);
    assert.equal(harness.skills, expected.skills, `${id}.skills`);
    assert.equal(harness.inject, expected.inject, `${id}.inject`);
  }
});

test('新接入的 7 个都是软约束：没有命令、子代理、硬门控、读取上限、旧落点，也不在 aislop 钩子名单里', () => {
  for (const id of Object.keys(ONBOARDED)) {
    const harness = one(id);
    assert.ok(harness, `内置表里没有 ${id}`);
    assert.equal(harness.commands, null, `${id}.commands：格式是否兼容没有证据，不硬造目录`);
    assert.equal(harness.agents, null, `${id}.agents`);
    assert.equal(harness.gate, null, `${id}.gate`);
    assert.equal(harness.ruleLimitBytes, null, `${id}.ruleLimitBytes：没有 A 级的字节数就不写`);
    assert.deepEqual(harness.legacyPaths, [], `${id}.legacy`);
    assert.equal(AISLOP_CLI_HOOK_HARNESSES.includes(id), false, `${id} 没有核实过钩子面，--hooks 不得给它挂东西`);
  }
});

test('共享技能根：qoder、cline 与 pi、dsh 读同一个目录；workbuddy 不注入规则，其余 6 个都有注入文件', () => {
  for (const id of ['qoder', 'cline']) {
    assert.equal(one(id).skillsDeclaredPath, one('pi').skillsDeclaredPath, `${id} 应与 pi 共用技能根`);
  }
  assert.equal(one('workbuddy').injectPath, null, 'WorkBuddy 没有放托管区块的安全位置');
  for (const id of Object.keys(ONBOARDED).filter((id) => id !== 'workbuddy')) {
    assert.ok(one(id).injectPath, `${id} 应有注入文件`);
  }
});

test('内置表共 16 条；agent 表里接入的 harness 与内置表一一对应', () => {
  assert.equal(BUILTIN.length, 16);
  const table = JSON.parse(fs.readFileSync(path.resolve(FIT, '..', 'agents.json'), 'utf8'));
  const onboarded = table.agents.map((a) => a.shipgate).filter(Boolean);
  assert.deepEqual([...new Set(onboarded)].sort(), BUILTIN.map((h) => h.id).sort());
  // 明确不接的四个：前三个读 Claude Code 的目录已覆盖，Roo Code 的规则一项没有 A 级证据。
  for (const id of ['opencode', 'grok-cli', 'copilot', 'roo-code']) {
    assert.equal(table.agents.find((a) => a.id === id).shipgate, null, `${id} 不该被接入`);
  }
});

function frontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text.replace(/^﻿/, ''));
  assert.ok(match, 'SKILL.md 没有 frontmatter');
  return match[1];
}

test('随包分发的每个 skill 满足已知最严的 SKILL.md 格式（Kiro / Roo Code）：name 等于目录名、小写连字符、name + description ≤ 1,024 字符', () => {
  const root = skillsSource();
  const names = fs.readdirSync(root).filter((name) => fs.existsSync(path.join(root, name, 'SKILL.md')));
  assert.ok(names.length >= 32, `只找到 ${names.length} 个 skill`);
  for (const name of names) {
    const head = frontmatter(fs.readFileSync(path.join(root, name, 'SKILL.md'), 'utf8'));
    const declared = /^name:[ \t]*(\S.*)$/m.exec(head)?.[1]?.trim();
    const description = /^description:[ \t]*(.*)$/m.exec(head)?.[1]?.trim();
    assert.equal(declared, name, `${name}：name 必须与目录同名`);
    assert.match(declared, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `${name}：name 只能用小写字母、数字与连字符`);
    assert.ok(description, `${name}：缺 description`);
    const length = [...`${declared}${description}`].length;
    assert.ok(length <= 1024, `${name}：name + description 共 ${length} 字符，超过 1,024`);
  }
});

test('拆分脚本为托管区块预留的字节数不小于区块的实际大小（注入模板变长时这条会红）', async () => {
  const { DEFAULT_BLOCK_ROOM } = await import(pathToFileURL(FIT).href);
  const block = Buffer.byteLength(renderBlock({ version: '0.0.0', min: 80 }));
  assert.ok(
    block + 256 <= DEFAULT_BLOCK_ROOM,
    `托管区块 ${block} 字节 + 256 字节余量 > 默认预留值 ${DEFAULT_BLOCK_ROOM}：上调 --block-room 的默认值`,
  );
});

test('ship 闸的受管范围 = manifest 记了任一类产物：只注入规则的 harness 在内，只 adopt 没装的不在', () => {
  const ids = ['skills', 'inject-only', 'commands-only', 'agents-only', 'adopt-only', 'never-installed'];
  const record = (extra) => ({ managed: true, skills: {}, inject: null, gate: null, ...extra });
  const manifest = {
    version: 1,
    harnesses: {
      skills: record({ skills: { demo: {} }, inject: { file: 'x', version: 'v4' } }),
      'inject-only': record({ inject: { file: 'x', version: 'v4' } }),
      'commands-only': record({ commands: { demo: {} } }),
      'agents-only': record({ agents: { demo: {} } }),
      'adopt-only': record(),
    },
  };
  assert.deepEqual(managedHarnesses(ids.map((id) => ({ id })), manifest).map((h) => h.id), [
    'skills',
    'inject-only',
    'commands-only',
    'agents-only',
  ]);
});

test('doctor 与 status --strict 会检查只注入规则的 harness：它的规则文件丢了必须变红（qwen 没有 skill）', () => {
  const home = tmp('sg-inject-only-');
  fs.mkdirSync(path.join(home, '.qwen'), { recursive: true });
  // doctor 每次都向上游查一次更新，还会逐个启动 aislop、cbh 问版本（各要一秒上下）。
  // 两样都与本用例无关：子进程不联网，PATH 只留系统目录让引擎探针立刻落空。
  const offline = path.join(home, 'no-network.cjs');
  fs.writeFileSync(offline, 'globalThis.fetch = async () => new Response("{}", { status: 503 });\n');
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    SHIPGATE_STATE_DIR: path.join(home, '.config', 'shipgate'),
    PATH: process.platform === 'win32' ? `${process.env.SystemRoot}\\System32;${process.env.SystemRoot}` : '/usr/bin:/bin',
  };
  const shipgate = (args) => spawnSync(process.execPath, ['--require', offline, CLI, ...args], { encoding: 'utf8', env });

  const installed = shipgate(['install', '--yes', '--harness', 'qwen']);
  assert.equal(installed.status, 0, installed.stdout + installed.stderr);
  const file = path.join(home, '.qwen', 'QWEN.md');
  assert.match(fs.readFileSync(file, 'utf8'), /shipgate:begin/, 'qwen 没有技能根，唯一的分发物是注入的托管区块');
  const healthy = shipgate(['doctor']);
  assert.equal(healthy.status, 0, healthy.stdout);

  fs.rmSync(file);
  const doctor = shipgate(['doctor']);
  assert.equal(doctor.status, 1, `doctor 应当退出码 1：\n${doctor.stdout}`);
  assert.match(doctor.stdout, /注入文件缺失/, doctor.stdout);
  assert.equal(shipgate(['status', '--strict']).status, 1, 'status --strict 应当退出码 1');
});
