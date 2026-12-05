import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { BUILTIN } from '../src/harness/index.mjs';
import { scratch as tmp } from './tmpdir.mjs';

const SKILL = path.resolve(import.meta.dirname, '..', 'skills', 'agent-fleet-ops');
const SCRIPTS = path.join(SKILL, 'scripts');
const INVENTORY = path.join(SCRIPTS, 'fleet-inventory.mjs');
const ISSUES = path.join(SCRIPTS, 'inventory-issues.mjs');
const PROFILE = path.join(SKILL, 'references', 'host-profile.md');

const mod = (file) => import(pathToFileURL(file).href);
const readText = (file) => fs.readFileSync(file, 'utf8');
const readJson = (file) => JSON.parse(readText(file));
const table = readJson(path.join(SCRIPTS, 'agents.json'));

const pathsOf = (entry) => [
  ...entry.detect,
  ...(entry.unless ?? []),
  ...(entry.also ?? []),
  entry.rules?.file,
  ...(entry.rules?.also ?? []),
  ...(entry.rules?.dirs ?? []),
  ...entry.skills,
  ...(entry.legacy ?? []),
  entry.fit?.side.dir,
].filter((p) => typeof p === 'string');

// 盘点脚本默认会拿真实的主目录档案来对比；测试里的主目录是假的，一律关掉对比，除非用例自己给档案。
function runInventory(home, args = []) {
  const full = args.includes('--profile') ? args : ['--profile', '-', ...args];
  return spawnSync(process.execPath, [INVENTORY, '--home', home, ...full], {
    encoding: 'utf8',
    env: { ...process.env, HOME: home, USERPROFILE: home },
  });
}

const reportOf = (home, args) => JSON.parse(runInventory(home, [...(args ?? []), '--json']).stdout);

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

// 顶部计数必须与逐个 agent 的「可见」行自洽：分子 = ✓ 的个数；每个 ✗ 都对应一条 SHIPGATE_NOT_VISIBLE。
function assertVisibilityConsistent(report, text) {
  const label = { rules: '规则', skills: 'skill' };
  const installed = report.agents.filter((a) => a.installed);
  for (const part of Object.keys(label)) {
    const applicable = installed.filter((a) => a.visibility[part].state !== 'n/a');
    const yes = applicable.filter((a) => a.visibility[part].state === 'yes').length;
    assert.match(text, new RegExp(`${label[part]} ${yes}/${applicable.length}`), '顶部计数的分子应是 ✓ 的个数、分母是有这个机制的 agent 数');
  }
  assert.equal([...text.matchAll(/^ {4}可见 {2}/gm)].length, installed.length, '每个已装 agent 一行「可见」');
  for (const agent of installed) {
    const missing = Object.keys(label).filter((part) => agent.visibility[part].state === 'no');
    const issue = report.issues.find((i) => i.code === 'SHIPGATE_NOT_VISIBLE' && i.agent === agent.id);
    assert.equal(Boolean(issue), missing.length > 0, `${agent.id} 的 ✗ 与 SHIPGATE_NOT_VISIBLE 要一一对应`);
    if (issue) {
      for (const part of missing) assert.ok(issue.message.includes(label[part]), `${agent.id} 的隐患要写明缺的是${label[part]}`);
    }
  }
}

test('agents.json 与内置 harness 表一致；改坏任一条路径或任一读取上限都能报出', async () => {
  const { checkHarnessSync } = await mod(ISSUES);
  assert.deepEqual(checkHarnessSync(table, BUILTIN), []);

  const broken = structuredClone(table);
  broken.agents.find((a) => a.id === 'antigravity').rules.file = '~/.gemini/AGENTS.md';
  broken.agents.find((a) => a.id === 'pi').shipgate = 'no-such-harness';
  broken.agents.find((a) => a.id === 'kimi').shipgate = null;
  const issues = checkHarnessSync(broken, BUILTIN).join('\n');
  assert.match(issues, /antigravity\.rules\.file 是 ~\/\.gemini\/AGENTS\.md/);
  assert.match(issues, /pi: 内置表里没有 harness no-such-harness/);
  assert.match(issues, /agent 表里没有接入 harness kimi 的条目/);

  // 读取上限两边各写一份，必须同在且相等——少写一边、写错一个数都要报。
  const wrongLimit = structuredClone(table);
  wrongLimit.agents.find((a) => a.id === 'antigravity').rules.limitBytes = 24001;
  delete wrongLimit.agents.find((a) => a.id === 'dsh').rules.limitBytes;
  const limitIssues = checkHarnessSync(wrongLimit, BUILTIN).join('\n');
  assert.match(limitIssues, /antigravity\.rules\.limitBytes 是 24001，内置表是 24000/);
  assert.match(limitIssues, /dsh\.rules\.limitBytes 是 没写，内置表是 65536/);
  assert.doesNotMatch(limitIssues, /zcode|kimi/, '没改坏的条目不该报');
  const harnessOnly = BUILTIN.map((h) => (h.id === 'kimi' ? { ...h, ruleLimitBytes: 9999 } : h));
  assert.match(checkHarnessSync(table, harnessOnly).join('\n'), /kimi\.rules\.limitBytes 是 没写，内置表是 9999/);
});

test('agents.json 不留空条目：id 唯一；每个 agent 写明规则来源（或为什么没有）与技能根（或为什么没有）', () => {
  assert.equal(new Set(table.agents.map((a) => a.id)).size, table.agents.length, 'id 重复');
  for (const entry of table.agents) {
    const hasRules = Boolean(entry.rules?.file) || (entry.rules?.dirs ?? []).length > 0;
    assert.ok(hasRules || entry.noRules, `${entry.id}：既没有规则来源，也没有 noRules`);
    assert.ok(entry.skills.length > 0 || entry.noSkills, `${entry.id}：既没有技能根，也没有 noSkills`);
  }
});

test('每个 agent 的配置卡原样写出了表里的每个路径', () => {
  const cards = readText(path.join(SKILL, 'references', 'agent-cards.md'));
  for (const entry of table.agents) {
    for (const rel of pathsOf(entry)) assert.ok(cards.includes(rel), `${entry.id} 的卡片缺路径 ${rel}`);
  }
});

test('本机档案：分节齐全；总表的每个 id、每条路径、每个接入状态都与 agents.json 对得上', () => {
  const profile = readText(PROFILE);
  assert.match(profile, /取证日期[：:]\s*\d{4}-\d{2}-\d{2}/, '档案开头要写取证日期');
  assert.deepEqual(
    [...profile.matchAll(/^## (.+)$/gm)].map((m) => m[1]),
    ['1. 一页总表', '2. 技能目录怎么连', '3. 规则文件：谁在写、多大', '4. 本机特有的坑', '5. 本机没有、或不适用的', '6. 在这台机器上的固定动作', '7. 维护规则'],
  );
  const byId = new Map(table.agents.map((a) => [a.id, a]));
  const rows = profile.split(/\r?\n/).filter((line) => /^\|\s*`[a-z0-9-]+`\s*\|/.test(line));
  assert.ok(rows.length > 0, '总表一行都没有');
  for (const row of rows) {
    const cells = row.split('|').slice(1, -1).map((c) => c.trim());
    const id = cells[0].replaceAll('`', '');
    const entry = byId.get(id);
    assert.ok(entry, `档案总表里的 ${id} 不在 agents.json 里`);
    for (const rel of [...row.matchAll(/`(~\/[^`]+)`/g)].map((m) => m[1].replace(/\/+$/, ''))) {
      const allowed = pathsOf(entry).some((p) => p === rel || p.startsWith(`${rel}/`));
      assert.ok(allowed, `档案总表 ${id} 行的 ${rel} 不是这个 agent 在 agents.json 里的路径（也不是它的上级目录）`);
    }
    assert.equal(cells.at(-1).startsWith('接入'), Boolean(entry.shipgate), `档案总表 ${id} 行的接入状态与 shipgate 字段不一致`);
  }
});

test('盘点：报出「超限 + 区块被截断 + 旧落点 + 扩展未挂载 + 子代理缺 name + 共享技能根」，顶部计数自洽，且全程不写盘', () => {
  const home = tmp('fleet-inv-');
  // 每行 21 字节，1,300 行 = 27,300 字节：托管区块排在上限之外。
  write(home, path.join('.gemini', 'GEMINI.md'), `${'- 多出来的规则\n'.repeat(1300)}<!-- shipgate:begin v4 -->\n<!-- shipgate:end -->\n`);
  write(home, path.join('.gemini', 'antigravity', 'global_skills', 'ai-spec', 'SKILL.md'), 'name: ai-spec\n');
  write(home, path.join('.gemini', 'antigravity', 'global_workflows', 'loop.md'), '---\ndescription: x\n---\n');
  write(home, path.join('.gemini', 'config', '.keep'), '');
  write(home, path.join('.claude', 'skills', 'demo', 'SKILL.md'), 'name: demo\n');
  fs.symlinkSync(path.join(home, '.claude', 'skills'), path.join(home, '.gemini', 'config', 'skills'), 'junction');
  write(home, path.join('.claude', 'agents', 'helper.md'), '---\ndescription: 没有名字\n---\n');
  write(home, path.join('.dsh', 'extensions', 'aislop-hook', 'index.js'), '// hook\n');
  write(home, path.join('.dsh', 'profiles', 'desktop', 'cordis.patch.yml'), "- insert:\n    - id: enforce-rules\n      name: '../../plugins/x/index.js'\n");
  write(
    home,
    path.join('.config', 'shipgate', 'manifest.json'),
    JSON.stringify({ version: 1, harnesses: { antigravity: { managed: true, version: '0.5.0', skills: { demo: {} }, inject: { version: 'v4' } } } }),
  );
  const before = snapshot(home);

  const text = runInventory(home);
  assert.equal(text.status, 1, '有 error 级隐患时退出码是 1');
  const report = reportOf(home);
  const codes = report.issues.map((i) => `${i.level}:${i.agent}:${i.code}`).sort();
  for (const expected of [
    'error:antigravity:RULE_OVER_LIMIT',
    'error:antigravity:RULE_BLOCK_TRUNCATED',
    'warn:antigravity:LEGACY_DIR',
    'warn:dsh:EXT_UNMOUNTED',
    'warn:claude:SUBAGENT_MISSING_NAME',
  ]) {
    assert.ok(codes.includes(expected), `缺 ${expected}；实际有：${codes.join(', ')}`);
  }
  assert.ok(codes.some((c) => c.endsWith(':SHARED_SKILLS_ROOT')), codes.join('\n'));
  assert.ok(codes.some((c) => c.endsWith(':SHIPGATE_NOT_VISIBLE')), codes.join('\n'));
  assertVisibilityConsistent(report, text.stdout);
  assert.deepEqual(snapshot(home), before, '盘点不得写盘');

  const antigravity = report.agents.find((a) => a.id === 'antigravity');
  assert.equal(antigravity.managed.version, '0.5.0');
  assert.equal(antigravity.skills[0].skills, 1, '技能根是链接时要数到链接指向的目录');
  assert.equal(report.agents.find((a) => a.id === 'gemini').installed, false, '只装了 Antigravity 时不得把 Gemini CLI 算成已装');
  assert.equal(report.profile, null, '关掉档案对比时没有 profile 字段的内容');
  assert.match(text.stdout, /fit-rule-file\.mjs --agent antigravity/);
});

test('盘点：干净的主目录退出码 0；只有 ~/.gemini/skills 时才算装了 Gemini CLI；断开的技能根是 error', () => {
  const clean = tmp('fleet-clean-');
  const ok = runInventory(clean);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /未发现已知隐患/);

  const home = tmp('fleet-gemini-');
  fs.mkdirSync(path.join(home, '.gemini', 'skills'), { recursive: true });
  fs.mkdirSync(path.join(home, '.pi'));
  fs.mkdirSync(path.join(home, '.agents'));
  fs.symlinkSync(path.join(home, 'gone'), path.join(home, '.agents', 'skills'), 'junction');
  const report = reportOf(home);
  assert.equal(report.agents.find((a) => a.id === 'gemini').installed, true);
  const broken = report.issues.find((i) => i.code === 'BROKEN_SKILLS_ROOT');
  assert.equal(broken?.level, 'error', JSON.stringify(report.issues));
  assert.equal(broken.agent, 'pi');
  assert.match(broken.message, /~\/\.agents\/skills 是断开的链接/);
});

test('盘点：「可见」只看盘上有没有——agent 的配置目录在、分发物不在就报 SHIPGATE_NOT_VISIBLE，放进区块与 shipgate skill 后隐患消失、计数跟着变', () => {
  const home = tmp('fleet-visible-');
  fs.mkdirSync(path.join(home, '.kiro'), { recursive: true });
  const blind = runInventory(home);
  assert.equal(blind.status, 0, blind.stderr);
  assert.match(blind.stdout, /规则 0\/1，skill 0\/1/);
  const notVisible = reportOf(home).issues.filter((i) => i.code === 'SHIPGATE_NOT_VISIBLE');
  assert.equal(notVisible.length, 1);
  assert.match(notVisible[0].message, /看不到 ShipGate 的规则和skill/);
  assertVisibilityConsistent(reportOf(home), blind.stdout);

  write(home, path.join('.kiro', 'steering', 'shipgate.md'), '# ShipGate\n<!-- shipgate:begin v4 -->\n<!-- shipgate:end -->\n');
  const half = runInventory(home);
  assert.match(half.stdout, /规则 1\/1，skill 0\/1/);
  assert.match(reportOf(home).issues.find((i) => i.code === 'SHIPGATE_NOT_VISIBLE')?.message, /看不到 ShipGate 的skill$/);
  assertVisibilityConsistent(reportOf(home), half.stdout);

  write(home, path.join('.kiro', 'skills', 'shipgate', 'SKILL.md'), '---\nname: shipgate\n---\n');
  const seen = runInventory(home);
  assert.match(seen.stdout, /规则 1\/1，skill 1\/1/);
  assert.match(seen.stdout, /可见 {2}规则 ✓ ~\/\.kiro\/steering\/shipgate\.md {3}skill ✓ ~\/\.kiro\/skills/);
  assert.equal(reportOf(home).issues.some((i) => i.code === 'SHIPGATE_NOT_VISIBLE'), false);
  assertVisibilityConsistent(reportOf(home), seen.stdout);
});

test('盘点：按字符计的上限看字符不看字节——中文再多，只要字符数不超就不报', () => {
  const home = tmp('fleet-chars-');
  // 20,001 个汉字是 60,003 字节：按字节早超 40,000，按字符没超。
  write(home, path.join('.codebuddy', 'CODEBUDDY.md'), `${'规'.repeat(20001)}\n`);
  const within = runInventory(home);
  assert.equal(within.status, 0, within.stdout);
  assert.match(within.stdout, /~\/\.codebuddy\/CODEBUDDY\.md {2}20,002 \/ 40,000 字符/);

  write(home, path.join('.codebuddy', 'CODEBUDDY.md'), `${'规'.repeat(40001)}\n`);
  const over = reportOf(home);
  const issue = over.issues.find((i) => i.code === 'RULE_OVER_LIMIT');
  assert.equal(issue?.level, 'error', JSON.stringify(over.issues));
  assert.match(issue.message, /有 40,002 字符，超过 CodeBuddy 单个规则文件的读取上限 40,000 字符，多出来的 2 字符 读不到/);
  assert.equal(over.issues.some((i) => i.code === 'RULE_BLOCK_TRUNCATED'), false, '按字符计的上限不能拿去和字节位置比');
});

test('盘点：本机档案与实测一致时不报；多一个、少一个、写错 id 都报 PROFILE_DRIFT 并说明是哪一边', () => {
  const home = tmp('fleet-profile-');
  fs.mkdirSync(path.join(home, '.kiro'));
  fs.mkdirSync(path.join(home, '.trae'));
  const profileOf = (ids) => {
    const file = path.join(home, 'profile.md');
    write(home, 'profile.md', `**取证日期：2026-01-02**\n\n| id | 名称 |\n|---|---|\n${ids.map((id) => `| \`${id}\` | x |`).join('\n')}\n`);
    return file;
  };
  const run = (ids) => runInventory(home, ['--profile', profileOf(ids)]);
  const drift = (ids) => reportOf(home, ['--profile', profileOf(ids)]).issues.find((i) => i.code === 'PROFILE_DRIFT');

  const same = run(['kiro', 'trae']);
  assert.match(same.stdout, /本机档案（取证 2026-01-02）：与实测一致/);
  assert.equal(drift(['kiro', 'trae']), undefined, '一致时不该有 PROFILE_DRIFT');

  const fewer = drift(['kiro']);
  assert.equal(fewer.level, 'info', '档案对不上是提醒，不是故障');
  assert.match(fewer.message, /本机实测多出：trae/);
  assert.doesNotMatch(fewer.message, /未探到|没有的 id/);

  const ghost = drift(['kiro', 'trae', 'qwen-code']);
  assert.match(ghost.message, /档案有而本机未探到：qwen-code/);

  const typo = drift(['kiro', 'trae', 'kiro-x']);
  assert.match(typo.message, /未探到：kiro-x；档案里有 agent 表里没有的 id（盘点不会去看它）：kiro-x/);
  assert.match(typo.remedy, /以本次盘点为准/);

  const mismatched = run(['kiro']);
  assert.match(mismatched.stdout, /本机档案（取证 2026-01-02）：与实测不一致，见 PROFILE_DRIFT/);
});

test('盘点：不认识的参数、指向不存在的档案 → 退出码 2', () => {
  const home = tmp('fleet-usage-');
  assert.equal(runInventory(home, ['--bogus']).status, 2);
  const missing = runInventory(home, ['--profile', path.join(home, 'nope.md')]);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /本机档案不存在/);
});
