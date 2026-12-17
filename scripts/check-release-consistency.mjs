#!/usr/bin/env node
/**
 * Release consistency gate: version shape, skill count declarations, managed
 * block byte budget, aligned CI/release workflow gates, and the npm pack file
 * whitelist. Run in CI and locally before tagging.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_BLOCK_ROOM } from '../skills/agent-fleet-ops/scripts/fit-rule-file.mjs';
import { run, which } from '../src/lib/exec.mjs';

const REQUIRED_PACKAGE_FILES = ['bin', 'src', 'skills', 'commands', 'agents', 'templates', 'scripts', 'docs'];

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

const SKILL_COUNT_PATTERNS = {
  'templates/agents-snippet.md': [/(\d+)\s*个开发 skill/],
  'package.json': [/(\d+)\s+dev skills/],
  'README.md': [
    /deploy (\d+) engineering skills/i,
    /## (\d+) Full-Lifecycle Engineering Skills/,
    /Expand all (\d+) bundled skills/,
    /verify all (\d+) skills/,
  ],
  'README.zh-CN.md': [
    /把 (\d+) 个全周期开发 skill/,
    /## (\d+) 个全周期开发 Skill/,
    /展开查看 (\d+) 个随包分发的 Skill 清单/,
    /校验 (\d+) 个 skill/,
  ],
};

const PACK_REQUIRED = [
  'src/lib/network.mjs',
  'src/lib/midscene.mjs',
  'src/lib/midscene-bridge.mjs',
  'src/lib/frontend-kit.mjs',
  'src/commands/midscene.mjs',
  'src/commands/kits.mjs',
  'skills/shipgate-midscene/SKILL.md',
  'skills/shipgate-frontend-kit/SKILL.md',
  'skills/github-org-security-ops/SKILL.md',
  'skills/github-org-security-ops/scripts/audit_github_orgs.py',
  'skills/github-org-security-ops/scripts/harden_github_org.py',
  'templates/agents-snippet.md',
];
const PACK_FORBIDDEN_PREFIXES = ['tasks/', '.aislop/', 'cache/', 'shipgate/'];

function readText(root, rel) {
  const file = path.join(root, rel);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

export function countSkillDirs(root) {
  const dir = path.join(root, 'skills');
  if (!fs.existsSync(dir)) return 0;
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        !entry.name.startsWith('_') &&
        fs.existsSync(path.join(dir, entry.name, 'SKILL.md')),
    ).length;
}

function checkPackage(root, problems) {
  const raw = readText(root, 'package.json');
  if (raw === null) {
    problems.push('缺少 package.json');
    return null;
  }
  let pkg;
  try {
    pkg = JSON.parse(raw);
  } catch (error) {
    problems.push(`package.json 不是合法 JSON：${error.message}`);
    return null;
  }
  if (pkg.name !== 'shipgate-cli') problems.push(`package.json name 应为 shipgate-cli，实际 ${pkg.name}`);
  if (!/^\d+\.\d+\.\d+$/.test(String(pkg.version ?? ''))) {
    problems.push(`package.json version 不满足 x.y.z：${pkg.version}`);
  }
  for (const dir of REQUIRED_PACKAGE_FILES) {
    if (!Array.isArray(pkg.files) || !pkg.files.includes(dir)) {
      problems.push(`package.json files 缺少 ${dir}`);
    }
  }
  return pkg;
}

function checkDeclaredSkills(root, skillCount, problems) {
  for (const [file, patterns] of Object.entries(SKILL_COUNT_PATTERNS)) {
    const text = readText(root, file);
    if (text === null) {
      problems.push(`缺少 ${file}`);
      continue;
    }
    for (const pattern of patterns) {
      const match = pattern.exec(text);
      if (!match) {
        problems.push(`${file} 缺少技能数声明（未匹配 ${pattern}）`);
        continue;
      }
      const declared = Number(match[1]);
      if (declared !== skillCount) {
        problems.push(`${file} 技能数声明 ${declared} 与实际 ${skillCount} 个技能目录不一致`);
      }
    }
  }
}

function checkBlockBudget(root, version, problems) {
  const template = readText(root, 'templates/agents-snippet.md');
  if (template === null) {
    problems.push('缺少 templates/agents-snippet.md');
    return;
  }
  // 按 LF 计量，与 renderBlock 的渲染口径一致；否则 Windows CRLF 工作区会把每个换行多算 1B 造成本机误报。
  const rendered = template
    .replace(/\r\n/g, '\n')
    .replaceAll('{{VERSION}}', version ?? '0.0.0')
    .replaceAll('{{MIN}}', '80')
    .trim();
  const bytes = Buffer.byteLength(rendered);
  if (bytes + 256 > DEFAULT_BLOCK_ROOM) {
    problems.push(`托管区块 ${bytes} 字节 + 256 > DEFAULT_BLOCK_ROOM ${DEFAULT_BLOCK_ROOM}`);
  }
}

function checkWorkflows(root, problems) {
  for (const workflow of ['ci.yml', 'release.yml']) {
    const rel = `.github/workflows/${workflow}`;
    const text = readText(root, rel);
    if (text === null) {
      problems.push(`缺少 ${rel}`);
      continue;
    }
    for (const step of REQUIRED_WORKFLOW_STEPS) {
      if (!text.includes(step)) problems.push(`${rel} 缺少门禁步骤：${step}`);
    }
  }
}

function checkPack(root, problems) {
  const npmBin = which('npm');
  if (!npmBin) {
    problems.push('未找到 npm，无法校验 npm pack --dry-run');
    return;
  }
  const res = run(npmBin, ['pack', '--dry-run', '--json'], { cwd: root, timeout: 120_000 });
  if (!res.ok) {
    problems.push(`npm pack --dry-run 失败：${(res.stderr || res.stdout).trim().split('\n')[0]}`);
    return;
  }
  let files;
  try {
    const parsed = JSON.parse(res.stdout);
    const entry = Array.isArray(parsed) ? parsed[0] : parsed;
    files = (entry?.files ?? []).map((file) => file.path);
  } catch (error) {
    problems.push(`npm pack --dry-run --json 输出无法解析：${error.message}`);
    return;
  }
  for (const file of PACK_REQUIRED) {
    if (!files.includes(file)) problems.push(`npm 包缺少必需文件：${file}`);
  }
  for (const prefix of PACK_FORBIDDEN_PREFIXES) {
    if (files.some((file) => file.startsWith(prefix))) {
      problems.push(`npm 包夹带了不应发布的目录：${prefix}`);
    }
  }
}

export function runConsistencyChecks(root, { skipPack = false } = {}) {
  const problems = [];
  const pkg = checkPackage(root, problems);
  const skillCount = countSkillDirs(root);
  if (skillCount === 0) problems.push('skills/ 下没有找到有效技能目录');
  checkDeclaredSkills(root, skillCount, problems);
  checkBlockBudget(root, pkg?.version, problems);
  checkWorkflows(root, problems);
  if (!skipPack) checkPack(root, problems);
  return { ok: problems.length === 0, problems, skillCount };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const result = runConsistencyChecks(root);
  if (result.ok) {
    console.log(`✔ 发布一致性检查通过（技能目录 ${result.skillCount} 个）`);
    process.exit(0);
  }
  console.error(`✖ 发布一致性检查失败（${result.problems.length} 处）：`);
  for (const problem of result.problems) console.error(`  - ${problem}`);
  process.exit(1);
}
