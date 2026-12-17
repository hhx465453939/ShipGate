import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { scratch } from './tmpdir.mjs';

const skillDir = path.resolve(import.meta.dirname, '..', 'skills', 'github-org-security-ops');
const scriptsDir = path.join(skillDir, 'scripts');
const auditScript = path.join(scriptsDir, 'audit_github_orgs.py');
const hardenScript = path.join(scriptsDir, 'harden_github_org.py');
const inviteField = ['members_can_invite', 'outside_collaborators'].join('_');
const hardcodedRoot = ['~', '.claude', 'skills', 'github-org-security-ops'].join('/');

function findPython() {
  for (const name of ['python3', 'python']) {
    const result = spawnSync(name, ['--version'], { encoding: 'utf8' });
    if (result.status === 0) return name;
  }
  return null;
}

const python = findPython();

function pythonEnv() {
  return { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };
}

function orgData(overrides = {}) {
  return {
    plan: { name: 'free' },
    default_repository_permission: 'none',
    members_can_fork_private_repositories: false,
    members_can_change_repo_visibility: false,
    members_can_delete_repositories: false,
    members_can_create_repositories: false,
    [inviteField]: true,
    members_can_create_teams: false,
    two_factor_requirement_enabled: true,
    ...overrides,
  };
}

function evaluate(org) {
  const code = [
    'import importlib.util, json, sys',
    'sys.dont_write_bytecode = True',
    'spec = importlib.util.spec_from_file_location("audit_orgs", sys.argv[1])',
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    'p0, p1, p2, notes = mod.evaluate_org_flags(json.loads(sys.argv[2]))',
    'print(json.dumps({"p0": p0, "p1": p1, "p2": p2, "notes": notes}, ensure_ascii=False))',
  ].join('\n');
  const result = spawnSync(python, ['-c', code, auditScript, JSON.stringify(org)], {
    encoding: 'utf8',
    env: pythonEnv(),
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('技能文件齐全、frontmatter 合法且不含写死的单一 harness 技能根路径', () => {
  const required = [
    'SKILL.md',
    'references/baseline-checklist.md',
    'scripts/audit_github_orgs.py',
    'scripts/harden_github_org.py',
  ];
  for (const rel of required) {
    assert.ok(fs.existsSync(path.join(skillDir, rel)), `缺少技能文件：${rel}`);
  }

  const skill = fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8');
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(skill);
  assert.ok(front, 'SKILL.md 缺少 frontmatter');
  const name = /^name:\s*(.+)$/m.exec(front[1])?.[1]?.trim() ?? '';
  const description = /^description:\s*(.+)$/m.exec(front[1])?.[1]?.trim() ?? '';
  assert.equal(name, 'github-org-security-ops');
  assert.match(name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.ok(name.length <= 64);
  assert.ok(description.length > 0);
  assert.ok([...`${name}${description}`].length <= 1024, 'name + description 超过 1024 字符');
  assert.match(description, /GitHub Organization/);
  assert.match(description, /审计/);
  assert.match(description, /权限/);

  const checklist = fs.readFileSync(path.join(skillDir, 'references', 'baseline-checklist.md'), 'utf8');
  const harden = fs.readFileSync(hardenScript, 'utf8');
  for (const [label, text] of [
    ['SKILL.md', skill],
    ['references/baseline-checklist.md', checklist],
    ['scripts/harden_github_org.py', harden],
  ]) {
    assert.ok(!text.includes(hardcodedRoot), `${label} 仍残留写死的单一 harness 技能根路径`);
    assert.match(text, /python scripts\/audit_github_orgs\.py/);
  }
  assert.match(skill, /python scripts\/harden_github_org\.py/);
  assert.match(skill, /当前位于本 skill 目录|harness 的技能根路径/);
  assert.match(checklist, /harness 的技能根路径/);
});

test('Python 脚本仅用标准库、无 shell=True，且清理了已探明的 lint/slop 隐患', () => {
  const audit = fs.readFileSync(auditScript, 'utf8');
  const harden = fs.readFileSync(hardenScript, 'utf8');
  for (const [label, text, allowed] of [
    ['audit_github_orgs.py', audit, ['argparse', 'concurrent', 'json', 'subprocess', 'sys', 'typing']],
    ['harden_github_org.py', harden, ['argparse', 'json', 'subprocess', 'sys']],
  ]) {
    assert.ok(!/shell\s*=\s*True/.test(text), `${label} 不得使用 shell=True`);
    const imports = [...text.matchAll(/^(?:from|import)\s+([A-Za-z0-9_]+)/gm)].map((m) => m[1]);
    for (const root of imports) {
      assert.ok(allowed.includes(root), `${label} 引入了非标准库/未预期依赖：${root}`);
    }
  }
  assert.ok(!/\bOptional\b/.test(audit), 'audit_github_orgs.py 仍残留未使用的 Optional 导入');
  assert.ok(!audit.includes('non_owner_private_exposures'), 'audit_github_orgs.py 仍残留只写未读的死变量');
  assert.match(audit, /def audit_single_org\(org_name: str, deep: bool\)/);
  assert.ok(!/audit_single_org\([^)]*current_user/.test(audit), 'audit_single_org 仍传入未使用的 current_user');
});

test('Python 脚本语法校验与 --help 退出码 0', { skip: python ? false : '未找到 python3/python' }, () => {
  const dir = scratch('sg-ghorg-py-');
  const copies = [];
  for (const script of ['audit_github_orgs.py', 'harden_github_org.py']) {
    const copy = path.join(dir, script);
    fs.copyFileSync(path.join(scriptsDir, script), copy);
    copies.push(copy);
  }
  const compiled = spawnSync(python, ['-m', 'py_compile', ...copies], { encoding: 'utf8', env: pythonEnv() });
  assert.equal(compiled.status, 0, compiled.stderr);

  for (const script of [auditScript, hardenScript]) {
    const result = spawnSync(python, [script, '--help'], { encoding: 'utf8', env: pythonEnv() });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /usage:/i);
  }
});

test('套餐感知：Free 不误报 P1（归入 plan_notes），Enterprise business_plus 正确报 P1', { skip: python ? false : '未找到 python3/python' }, () => {
  const free = evaluate(orgData({ plan: { name: 'free' } }));
  assert.equal(free.p0.length, 0);
  assert.equal(free.p1.some((item) => item.field === inviteField), false, 'Free 套餐不应把仅 Enterprise 可关字段报为 P1');
  assert.ok(free.notes.some((note) => note.includes('free') && note.includes(inviteField)), 'Free 套餐应给出等效防线提示');

  for (const planName of ['business_plus', 'enterprise']) {
    const enterprise = evaluate(orgData({ plan: { name: planName } }));
    assert.equal(enterprise.p0.length, 0);
    assert.ok(
      enterprise.p1.some((item) => item.field === inviteField),
      `${planName} 套餐应把 ${inviteField} 报为 P1`,
    );
    assert.equal(enterprise.notes.length, 0);
  }
});

test('default_repository_permission 不等于 none 时必报 P0', { skip: python ? false : '未找到 python3/python' }, () => {
  for (const perm of ['read', 'write', 'admin']) {
    const result = evaluate(orgData({ default_repository_permission: perm }));
    assert.ok(
      result.p0.some((item) => item.field === 'default_repository_permission'),
      `default_repository_permission=${perm} 应报 P0`,
    );
  }
});
