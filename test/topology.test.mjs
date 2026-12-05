import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { allHarnesses, capabilities, detected, resolveHarness } from '../src/harness/index.mjs';
import { DEFAULTS } from '../src/lib/cfg.mjs';
import { detectLegacyGates } from '../src/lib/gate.mjs';
import { installSkills, detectFlatSkillDuplicates } from '../src/lib/skills.mjs';
import { checkEngines, missingEngineHints } from '../src/lib/engines.mjs';
import { runShipGate } from '../src/gates/ship.mjs';
import { runSpecGate } from '../src/gates/spec.mjs';
import { expectedBlockVersion } from '../src/inject/render.mjs';
import { install, reportLegacyGates } from '../src/commands/deploy.mjs';
import { scratch as tmp } from './tmpdir.mjs';

function builtin(id) {
  return resolveHarness(allHarnesses(DEFAULTS).find((h) => h.id === id));
}

test('kimi：skills 与注入落在 ~/.kimi-code，无 commands/agents/gate', () => {
  const h = builtin('kimi');
  const caps = capabilities(h);
  assert.equal(caps.skills, true);
  assert.equal(caps.inject, true);
  assert.equal(caps.commands, false, 'Kimi 不支持 Claude custom commands');
  assert.equal(caps.agents, false);
  assert.equal(caps.gate, false, 'Kimi 没有可挂扩展的钩子面');
  assert.ok(h.skillsPath.endsWith(path.join('.kimi-code', 'skills')));
  assert.ok(h.injectPath.endsWith(path.join('.kimi-code', 'AGENTS.md')));
});

test('antigravity：skills / workflows 落在 ~/.gemini/config（Antigravity 实际读取的全局配置根），规则注入 GEMINI.md，不建硬门控', () => {
  const h = builtin('antigravity');
  const caps = capabilities(h);
  assert.equal(caps.skills, true);
  assert.equal(caps.commands, true);
  assert.equal(caps.inject, true);
  assert.equal(caps.gate, false, '高智能体不建硬门控');
  assert.ok(h.detectPath.endsWith(path.join('.gemini', 'antigravity')), '数据目录仍作探测信号');
  // Antigravity 44.9.1 只从 ~/.gemini/config/ 读用户级 skills 与 workflows。
  // 写到 ~/.gemini/antigravity/global_* 的文件不会被加载，而 status / doctor 照样全绿。
  assert.equal(h.skills, '~/.gemini/config/skills');
  assert.equal(h.commands, '~/.gemini/config/global_workflows');
  // 声明路径才是落点：skillsPath 已跟随链接（本机 ~/.gemini/config/skills 指向
  // ~/.claude/skills），断言它等于把「链接目标长什么样」当成了发布契约。
  assert.ok(
    h.skillsDeclaredPath.endsWith(path.join('.gemini', 'config', 'skills')),
    `skillsDeclaredPath=${h.skillsDeclaredPath}`,
  );
  assert.ok(h.commandsPath.endsWith(path.join('.gemini', 'config', 'global_workflows')));
  assert.ok(h.injectPath.endsWith(path.join('.gemini', 'GEMINI.md')));
});

test('没有内置 harness 把分发物写进 ~/.gemini/antigravity/global_*（Antigravity 不读那里）', () => {
  for (const h of allHarnesses(DEFAULTS)) {
    for (const field of ['skills', 'commands', 'inject']) {
      assert.equal(
        String(h[field] ?? '').includes('antigravity/global_'),
        false,
        `${h.id}.${field} 不得指向 antigravity/global_*`,
      );
    }
  }
  // 旧落点只用来停用，绝不能同时是分发目标，否则 --prune 刚装完就删。
  for (const h of allHarnesses(DEFAULTS).map(resolveHarness)) {
    const targets = [h.skillsDeclaredPath, h.commandsPath, h.injectPath].filter(Boolean);
    for (const { dir } of h.legacyPaths) {
      assert.equal(targets.includes(dir), false, `${h.id} 的分发物不得落进它自己的旧落点 ${dir}`);
    }
    const dirs = h.legacyPaths.map((item) => item.dir);
    assert.equal(new Set(dirs).size, dirs.length, `${h.id} 的旧落点目录有重复`);
  }
});

test('dsh 的 skills 落点是与 pi 共享的 ~/.agents/skills（不是 ~/.dsh/skills）', () => {
  const dsh = builtin('dsh');
  const pi = builtin('pi');
  // 声明路径才是共享根；skillsPath 已跟随链接到 claude/skills。
  assert.ok(
    dsh.skillsDeclaredPath.endsWith(path.join('.agents', 'skills')),
    `dsh skillsDeclaredPath=${dsh.skillsDeclaredPath}`,
  );
  assert.equal(dsh.skillsDeclaredPath, pi.skillsDeclaredPath, 'dsh 与 pi 必须共用同一条技能根');
  assert.equal(dsh.skillsPath, pi.skillsPath, '跟随链接后的真实落点也必须一致');
});

test('gemini：仅存在 ~/.gemini/antigravity 且无 skills 与 gemini CLI 时不误探测为 Gemini CLI', () => {
  const home = tmp('sg-agy-only-');
  const gemDir = path.join(home, '.gemini');
  fs.mkdirSync(path.join(gemDir, 'antigravity'), { recursive: true });
  const gem = resolveHarness({
    id: 'gemini',
    label: 'Gemini CLI',
    detect: gemDir,
    skills: path.join(gemDir, 'skills'),
    commands: null,
    agents: null,
    inject: path.join(gemDir, 'GEMINI.md'),
    gate: null,
  });
  assert.equal(detected(gem, { whichFn: () => null }), false, '已迁至 Antigravity 的机器不得误判为 Gemini CLI');
  assert.equal(detected(gem, { whichFn: () => '/usr/bin/gemini' }), true, '存在 gemini 二进制时应正常探测');
  fs.mkdirSync(path.join(gemDir, 'skills'), { recursive: true });
  assert.equal(detected(gem, { whichFn: () => null }), true, '存在 ~/.gemini/skills 时应正常探测');
});

test('zcode 纳入内置软约束 harness（skills + commands + AGENTS.md，无硬门控）', () => {
  const h = builtin('zcode');
  assert.ok(h, 'zcode 应在内置列表内');
  const caps = capabilities(h);
  assert.equal(caps.skills, true);
  assert.equal(caps.commands, true);
  assert.equal(caps.inject, true);
  assert.equal(caps.gate, false, 'ZCode 走软约束，不装硬门控');
  assert.ok(h.detectPath.endsWith('.zcode'));
  assert.ok(h.skillsPath.endsWith(path.join('.zcode', 'skills')));
  assert.ok(h.commandsPath.endsWith(path.join('.zcode', 'commands')));
  assert.ok(h.injectPath.endsWith(path.join('.zcode', 'AGENTS.md')));
});

test('skills 路径是链接时跟随到真实目标，并标记 followed', () => {
  const root = tmp('sg-link-');
  const real = path.join(root, 'claude-skills');
  const link = path.join(root, 'agents-skills');
  fs.mkdirSync(real, { recursive: true });
  fs.symlinkSync(real, link, 'junction');

  const h = resolveHarness({ id: 'x', label: 'x', skills: link, commands: null, agents: null, inject: null, gate: null });
  assert.equal(h.skillsFollowed, true);
  assert.equal(h.skillsBroken, false);
  assert.equal(fs.realpathSync(h.skillsPath), fs.realpathSync(real));
});

test('skills 链接断开时 fail-closed，不静默替换链接', () => {
  const root = tmp('sg-broken-');
  const link = path.join(root, 'gone');
  fs.symlinkSync(path.join(root, 'nope'), link, 'junction');

  const h = resolveHarness({ id: 'x', label: 'x', skills: link, commands: null, agents: null, inject: null, gate: null });
  assert.equal(h.skillsFollowed, true);
  assert.equal(h.skillsBroken, true);
  assert.throws(() => installSkills(h, {}, { dryRun: true }), /链接已断开/);
});

test('detectLegacyGates：识别第二份硬门控、第二 policy 真源与 dsh 误挂', () => {
  const home = tmp('sg-legacy-');
  // 第二份门控必须是真门控产物（含 policy.js），不能凭目录名猜。
  fs.mkdirSync(path.join(home, '.pi', 'agent', 'extensions', 'legacy-gate'), { recursive: true });
  fs.writeFileSync(path.join(home, '.pi', 'agent', 'extensions', 'legacy-gate', 'policy.js'), '// engine\n');
  fs.mkdirSync(path.join(home, '.pi', 'agent', 'extensions', 'enforce-rules'), { recursive: true });
  fs.mkdirSync(path.join(home, '.dsh', 'plugins', 'agent-config-gates'), { recursive: true });
  fs.writeFileSync(path.join(home, '.dsh', 'plugins', 'agent-config-gates', 'policy.js'), '// engine\n');
  fs.mkdirSync(path.join(home, '.dsh', 'profiles', 'main'), { recursive: true });
  fs.mkdirSync(path.join(home, '.config', 'agent-config-bridge'), { recursive: true });
  fs.writeFileSync(
    path.join(home, '.config', 'agent-config-bridge', 'gate-policy.json'),
    JSON.stringify({ config: { destructive_mode: 'bypass' } }),
  );
  fs.writeFileSync(
    path.join(home, '.dsh', 'profiles', 'main', 'cordis.patch.yml'),
    "- insert:\n    - id: enforce-rules\n      name: '../../plugins/agent-config-gates/dsh/index.js'\n",
  );

  const found = detectLegacyGates({ home });
  assert.equal(found.bridgePiGate, path.join(home, '.pi', 'agent', 'extensions', 'legacy-gate'));
  assert.ok(found.shipGatePi);
  assert.ok(found.bridgeDshGate);
  assert.ok(found.bridgePolicy);
  assert.equal(found.bridgePolicyMode, 'bypass');
  assert.deepEqual(found.dshMounted, ['agent-config-gates']);
});

test('detectLegacyGates：provider 扩展（只有 index.ts）不得被当成门控', () => {
  // 回归：旧检测只看目录是否存在，把用户自己的 provider 网关扩展误报为
  // 「第二份门控」，并建议移走——移走会让模型接入直接失败。
  const home = tmp('sg-provider-');
  const ext = path.join(home, '.pi', 'agent', 'extensions');
  fs.mkdirSync(path.join(ext, 'enforce-rules'), { recursive: true });
  fs.writeFileSync(path.join(ext, 'enforce-rules', 'policy.js'), '// engine\n');
  fs.mkdirSync(path.join(ext, 'coding-gateways'), { recursive: true });
  fs.writeFileSync(path.join(ext, 'coding-gateways', 'index.ts'), '// provider gateway\n');
  fs.writeFileSync(path.join(ext, 'coding-gateways', 'README.md'), '# gateway\n');

  const found = detectLegacyGates({ home });
  assert.equal(found.bridgePiGate, null, 'provider 扩展不是门控');
  assert.deepEqual(found.rivalGates, []);
  assert.deepEqual(reportLegacyGates(home).filter((f) => f.code === 'LEGACY_GATE_DUPLICATE'), []);
});

test('detectLegacyGates：干净机器不误报', () => {
  const home = tmp('sg-clean-');
  const found = detectLegacyGates({ home });
  assert.equal(found.bridgePiGate, null);
  assert.equal(found.bridgePolicy, null);
  assert.deepEqual(found.dshMounted, []);
});

test('LEGACY_GATE_DUPLICATE 的停用命令把目录移出 extensions（留在目录内改名仍会被加载）', () => {
  const home = tmp('sg-quarantine-');
  const ext = path.join(home, '.pi', 'agent', 'extensions');
  fs.mkdirSync(path.join(ext, 'legacy-gate'), { recursive: true });
  fs.writeFileSync(path.join(ext, 'legacy-gate', 'policy.js'), '// engine\n');
  fs.mkdirSync(path.join(ext, 'enforce-rules'), { recursive: true });
  fs.writeFileSync(path.join(ext, 'enforce-rules', 'policy.js'), '// engine\n');

  const findings = reportLegacyGates(home);
  const dup = findings.find((f) => f.code === 'LEGACY_GATE_DUPLICATE');
  assert.ok(dup, '应报告 LEGACY_GATE_DUPLICATE');
  assert.ok(dup.command.includes('extensions-disabled'), '目标必须在 extensions 之外');
  assert.equal(dup.command.includes('legacy-gate.disabled'), false, '不能只在 extensions 内改名');
});

test('detectFlatSkillDuplicates：扁平 md 与同名目录并存时全部命中，不误报无关 md', () => {
  const dir = tmp('sg-flat-');
  fs.mkdirSync(path.join(dir, 'ai-spec'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'ai-spec', 'SKILL.md'), 'name: ai-spec\n');
  fs.writeFileSync(path.join(dir, 'ai-spec.md'), 'name: ai-spec\n');
  fs.mkdirSync(path.join(dir, 'only-dir'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'only-dir', 'SKILL.md'), 'name: only-dir\n');
  fs.writeFileSync(path.join(dir, 'loose.md'), 'notes\n');

  assert.deepEqual(detectFlatSkillDuplicates(dir), ['ai-spec']);
  assert.deepEqual(detectFlatSkillDuplicates(null), []);
});

test('LEGACY_OVERRIDE_FILE：旧 override 已停读，报 info 且给可删除命令', () => {
  const home = tmp('sg-override-legacy-');
  fs.mkdirSync(path.join(home, '.config', 'agent-config-bridge'), { recursive: true });
  const file = path.join(home, '.config', 'agent-config-bridge', 'gate-policy.json');
  // 正是本 CHG 的触发物：一份永久 bypass 的旧 override。
  fs.writeFileSync(file, JSON.stringify({ config: { destructive_mode: 'bypass', destructive_mode_until: 0 } }));

  const findings = reportLegacyGates(home);
  const finding = findings.find((f) => f.code === 'LEGACY_OVERRIDE_FILE');
  assert.ok(finding, '应报告 LEGACY_OVERRIDE_FILE');
  assert.equal(finding.level, 'info', '旧 override 不再影响行为，只是杂物而非冲突');
  assert.equal(
    findings.some((f) => f.code === 'LEGACY_POLICY_SOURCE'),
    false,
    '不得再报「第二份 policy 真源」',
  );
  if (process.platform === 'win32') {
    assert.ok(finding.command.startsWith('Remove-Item'), 'Windows 必须给 PowerShell 语法');
  } else {
    assert.ok(finding.command.startsWith('rm -f '), 'POSIX 必须给 rm -f');
  }
});

test('--with-goal-mode 与 --with-auto-continue 互斥，退出码 2', async () => {
  const code = await install({
    cwd: process.cwd(),
    cfg: DEFAULTS,
    flags: { 'with-goal-mode': true, 'with-auto-continue': true },
    args: [],
  });
  assert.equal(code, 2);
});

test('cursor：skills 分发到 ~/.cursor/skills（内置 skill 另在 skills-cursor）', () => {
  const h = builtin('cursor');
  assert.ok(h.skillsPath, 'cursor 不该再是 skills: null');
  assert.equal(h.skillsPath.endsWith(path.join('.cursor', 'skills')), true, h.skillsPath);
  assert.equal(capabilities(h).skills, true);
  assert.ok(h.injectPath.endsWith(path.join('.cursor', 'rules', 'shipgate.mdc')));
});

test('checkEngines：无 pipx 给两步式命令，有 pipx 才给 pipx', () => {
  const original = process.env.PATH;
  try {
    // 没有 pipx：提示必须能照拄执行（clone + 显式索引），不能只写 pipx
    process.env.PATH = tmp('shipgate-nopipx-');
    const bare = checkEngines({ cwd: process.cwd() });
    assert.match(bare.cbh.install, /git clone/);
    assert.match(bare.cbh.install, /pypi\.org\/simple/);
    assert.equal(bare.cbh.noVersionFlag, true);
    assert.equal(typeof bare.cbh.onPath, 'boolean');

    // 有 pipx：走隔离 venv 的一步式
    const stub = tmp('shipgate-pipx-');
    const exe = path.join(stub, process.platform === 'win32' ? 'pipx.EXE' : 'pipx');
    fs.writeFileSync(exe, '');
    if (process.platform !== 'win32') fs.chmodSync(exe, 0o755);
    process.env.PATH = [stub, original].join(path.delimiter);
    const withPipx = checkEngines({ cwd: process.cwd() });
    assert.match(withPipx.cbh.install, /^pipx install git\+/);
  } finally {
    process.env.PATH = original;
  }
});

test('missingEngineHints：pythonEngine 为 null 时不炸（install/gates 回归）', () => {
  // pythonEngine 是 aislop 的子探针，没有 bin/install 契约；原实现把它当引擎
  // 遍历，先是 null.bin，再是 null.install，让 install 崩在写盘之后。
  assert.deepEqual(missingEngineHints({ aislop: { bin: '/x/aislop' }, pythonEngine: null }), []);
  assert.deepEqual(missingEngineHints({ aislop: { bin: null, install: 'npm i -g aislop' }, pythonEngine: null }), [
    { name: 'aislop', install: 'npm i -g aislop' },
  ]);
});

test('ship 闸：目的自加文件不算漂移，内容改动才算', () => {
  const src = tmp('sg-ship-src-');
  const dst = tmp('sg-ship-dst-');
  fs.mkdirSync(path.join(src, 'demo'), { recursive: true });
  fs.writeFileSync(path.join(src, 'demo', 'SKILL.md'), 'name: demo\n');
  fs.mkdirSync(path.join(dst, 'demo', 'agents'), { recursive: true });
  fs.writeFileSync(path.join(dst, 'demo', 'SKILL.md'), 'name: demo\n');
  // codex 会在 skill 目录里自带 agents/openai.yaml —— 不是漂移
  fs.writeFileSync(path.join(dst, 'demo', 'agents', 'openai.yaml'), 'x: 1\n');

  const harness = { id: 'demo-harness', skillsPath: dst };
  const manifest = { harnesses: { 'demo-harness': { skills: { demo: { hash: 'whatever' } } } } };
  const clean = runShipGate({ harnesses: [harness], manifest, skillsSource: src });
  assert.deepEqual(clean.findings, []);

  fs.writeFileSync(path.join(dst, 'demo', 'SKILL.md'), 'name: demo changed\n');
  const drifted = runShipGate({ harnesses: [harness], manifest, skillsSource: src });
  assert.equal(drifted.findings.length, 1);
  assert.match(drifted.findings[0].message, /与源不一致/);
});

test('spec check：传仓库根与传 <根>/tasks 等价（#5 回归）', () => {
  const root = tmp('sg-spec-root-');
  const chg = path.join(root, 'tasks', 'CHG-20260101-probe');
  fs.mkdirSync(chg, { recursive: true });
  fs.writeFileSync(path.join(chg, 'PRD.md'), '# PRD\n');
  fs.writeFileSync(path.join(chg, 'SPEC.md'), '---\nstatus: approved\n---\n# SPEC\n\n## 4. 验收判据\n- AC-1 x\n');
  fs.writeFileSync(path.join(chg, 'TRACEABILITY.md'), '# TRACE\n');

  const viaRoot = runSpecGate({ cwd: root, dir: '.' });
  const viaTasks = runSpecGate({ cwd: root });
  assert.equal(viaRoot.ok, true, JSON.stringify(viaRoot.findings));
  assert.equal(viaTasks.ok, true, JSON.stringify(viaTasks.findings));
  assert.deepEqual(viaRoot.evidence.changes, ['CHG-20260101-probe']);

  // 空的仓库根仍然要失败，不能被下探掩盖
  assert.equal(runSpecGate({ cwd: tmp('sg-spec-empty-'), dir: '.' }).code, 1);
});

test('ship 闸：注入区块版本旧于模板时报错（#3 回归）', () => {
  const src = tmp('sg-inj-src-');
  const dst = tmp('sg-inj-dst-');
  for (const root of [src, dst]) {
    fs.mkdirSync(path.join(root, 'demo'), { recursive: true });
    fs.writeFileSync(path.join(root, 'demo', 'SKILL.md'), 'name: demo\n');
  }
  const injectFile = path.join(tmp('sg-inj-file-'), 'AGENTS.md');
  const manifest = { harnesses: { h: { skills: { demo: {} } } } };
  const harness = { id: 'h', skillsPath: dst, injectPath: injectFile };

  fs.writeFileSync(injectFile, '<!-- shipgate:begin v2 -->\nold rules\n<!-- shipgate:end -->\n');
  const stale = runShipGate({ harnesses: [harness], manifest, skillsSource: src });
  assert.ok(stale.findings.some((f) => /注入区块是 v2/.test(f.message)), '旧区块必须报');

  fs.writeFileSync(injectFile, `<!-- shipgate:begin ${expectedBlockVersion()} -->\ncurrent\n<!-- shipgate:end -->\n`);
  assert.deepEqual(runShipGate({ harnesses: [harness], manifest, skillsSource: src }).findings, []);
});

test('missingEngineHints：齐全时为空，缺哪个就只给哪个的命令', () => {
  const both = {
    aislop: { bin: '/x/aislop', install: 'npm i -g aislop' },
    cbh: { bin: '/y/cbh', install: 'pipx install git+https://example/cbh' },
  };
  assert.deepEqual(missingEngineHints(both), []);

  const onlyCbhMissing = { ...both, cbh: { bin: null, install: 'git clone … && pip install -i https://pypi.org/simple …' } };
  const hints = missingEngineHints(onlyCbhMissing);
  assert.equal(hints.length, 1);
  assert.equal(hints[0].name, 'cbh');
  assert.match(hints[0].install, /pypi\.org\/simple/);
});
