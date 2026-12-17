#!/usr/bin/env node
/**
 * One-shot migration of the private full-dev skill package into ShipGate's
 * distributable layout: every skill becomes skills/<name>/SKILL.md, and the
 * slash commands / subagents / shared references come along.
 *
 * `--apply` is the complete, repeatable operation: copy → fix broken command
 * references → fill missing frontmatter → verify. Splitting those steps let a
 * re-run clobber post-migration fixes, so they live together by design.
 *
 * Usage:
 *   node scripts/migrate-skillpack.mjs --apply [--src <dir>]
 *   node scripts/migrate-skillpack.mjs --check
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 源技能包在私有仓里，路径不写死：--check 不需要源，--apply 必须显式给 --src 或 SKILLPACK_SRC。
const SRC = process.argv.includes('--src')
  ? process.argv[process.argv.indexOf('--src') + 1]
  : process.env.SKILLPACK_SRC ?? null;

const SKIP_SKILLS = new Set([
  '_archived',
  'shipgate',
  'shipgate-spec',
  'shipgate-quality',
  'shipgate-security',
  'shipgate-install',
  'shipgate-midscene',
  'shipgate-frontend-kit',
  'github-org-security-ops',
]);

// The source wraps the path in backticks (`` `.claude/skills/x.md` ``); the
// replacement must consume those too, otherwise the rewrite nests backticks and
// produces broken markdown.
const LEGACY_REF = /`\.claude\/skills\/([a-z0-9-]+)\.md`/g;

function frontmatterIssue(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return 'no-frontmatter';
  if (!/^name\s*:/m.test(match[1])) return 'missing-name';
  if (!/^description\s*:/m.test(match[1])) return 'missing-description';
  // Presence is not enough: an over-long description or an illegal name loads
  // with a warning in pi and is rejected by stricter harnesses, so the package
  // would ship a skill that cannot trigger. Check the values, not the keys.
  const fields = parseFrontmatter(match[1]);
  const name = fields.name ?? '';
  if (!/^[a-z0-9-]+$/.test(name)) return `name 非法（只能用 a-z、0-9、-）：${name}`;
  if (name.length > 64) return `name 超过 64 字符（${name.length}）`;
  if (/^-|-$/.test(name) || name.includes('--')) return `name 不能以 - 开头/结尾，也不能含 --：${name}`;
  const description = fields.description ?? '';
  if (description.length > 1024) return `description 超过 1024 字符（${description.length}）`;
  return null;
}

function parseFrontmatter(body) {
  const fields = {};
  const lines = body.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const hit = /^([A-Za-z0-9_-]+):[ \t]*(.*)$/.exec(lines[i]);
    if (!hit) continue;
    let value = hit[2].trim();
    if (/^[|>][-+]?\d*$/.test(value)) {
      const block = [];
      while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) block.push(lines[++i].trim());
      value = value.startsWith('|') ? block.join('\n') : block.join(' ');
    }
    fields[hit[1]] = value.replace(/^(['"])([\s\S]*)\1$/, '$2');
  }
  return fields;
}

function listMigratedSkills() {
  const dir = path.join(ROOT, 'skills');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !SKIP_SKILLS.has(e.name))
    .map((e) => e.name)
    .sort();
}

function listAllSkills() {
  const dir = path.join(ROOT, 'skills');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name !== '_archived')
    .map((e) => e.name)
    .sort();
}

function countOf(dir) {
  const p = path.join(ROOT, dir);
  return fs.existsSync(p) ? fs.readdirSync(p).length : 0;
}

function copyFromSource() {
  const srcSkills = path.join(SRC, 'skills');
  if (!fs.existsSync(srcSkills)) throw new Error(`源技能目录不存在：${srcSkills}`);

  const copied = [];
  for (const entry of fs.readdirSync(srcSkills, { withFileTypes: true })) {
    if (SKIP_SKILLS.has(entry.name)) continue;
    const from = path.join(srcSkills, entry.name);

    if (entry.isFile() && entry.name.endsWith('.md')) {
      const name = entry.name.replace(/\.md$/, '');
      const dest = path.join(ROOT, 'skills', name, 'SKILL.md');
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(from, dest);
      copied.push(`skill: ${name}`);
    } else if (entry.isDirectory()) {
      fs.cpSync(from, path.join(ROOT, 'skills', entry.name), { recursive: true });
      copied.push(`skill-dir: ${entry.name}`);
    }
  }

  for (const name of ['commands', 'agents', 'references']) {
    const from = path.join(SRC, name);
    if (!fs.existsSync(from)) continue;
    fs.cpSync(from, path.join(ROOT, name), { recursive: true });
    copied.push(`${name}: ${fs.readdirSync(from).length} files`);
  }

  for (const file of ['dev-profile.schema.json', 'prd.json.example', 'rule.json.example']) {
    const from = path.join(SRC, 'templates', file);
    if (!fs.existsSync(from)) continue;
    fs.mkdirSync(path.join(ROOT, 'templates'), { recursive: true });
    fs.copyFileSync(from, path.join(ROOT, 'templates', file));
    copied.push(`template: ${file}`);
  }

  return copied;
}

/**
 * Commands were authored against the old single-file layout
 * (`.claude/skills/ai-spec.md`). After migration every skill is a directory and
 * the installed path differs per harness, so a hardcoded path is guaranteed to
 * break somewhere. Rewrite the reference to resolve by skill name instead.
 */
function fixCommandRefs() {
  const dir = path.join(ROOT, 'commands');
  if (!fs.existsSync(dir)) return [];
  const fixed = [];

  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.md'))) {
    const full = path.join(dir, file);
    const before = fs.readFileSync(full, 'utf8');
    const after = before.replace(LEGACY_REF, (_, name) => `skill \`${name}\``);
    if (after !== before) {
      fs.writeFileSync(full, after);
      fixed.push(file);
    }
  }
  return fixed;
}

function firstSentence(text) {
  const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  const line = body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith('#') && !l.startsWith('>'));
  return (line ?? '').slice(0, 180).replace(/\s+/g, ' ');
}

function listMarkdown(dir) {
  if (!fs.existsSync(dir)) return [];
  // Sorted: directory order is filesystem-dependent, and these names end up in
  // the problem list and the migration log.
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort();
}

/**
 * Fill in a missing `name:` / `description:` and report whether the file was
 * rewritten. `name` is what a missing `name:` becomes: the skill directory for
 * a skill, the file name for a subagent.
 */
function completeFrontmatter(file, name) {
  const text = fs.readFileSync(file, 'utf8');
  const front = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);

  if (!front) {
    const description = firstSentence(text) || `Use when working on ${name}.`;
    fs.writeFileSync(file, `---\nname: ${name}\ndescription: ${description}\n---\n\n${text}`);
    return true;
  }

  let body = front[1];
  let changed = false;
  if (!/^name\s*:/m.test(body)) {
    body = `name: ${name}\n${body}`;
    changed = true;
  }
  if (!/^description\s*:/m.test(body)) {
    body = `${body}\ndescription: ${firstSentence(text) || `Use when working on ${name}.`}`;
    changed = true;
  }
  if (!changed) return false;

  fs.writeFileSync(file, text.replace(front[0], `---\n${body}\n---`));
  return true;
}

/**
 * The source package relied on the file name being the skill name. After
 * distribution the file is always SKILL.md, so a skill without `name:` loads
 * but never triggers — the silent failure this migration must prevent.
 * A subagent without `name:` is worse: Claude Code has no file-name fallback
 * for it, skips the whole file, and the installer still counts it as shipped.
 */
function fixFrontmatter() {
  const fixed = [];

  for (const name of listMigratedSkills()) {
    const file = path.join(ROOT, 'skills', name, 'SKILL.md');
    if (fs.existsSync(file) && completeFrontmatter(file, name)) fixed.push(name);
  }

  const agentsDir = path.join(ROOT, 'agents');
  for (const file of listMarkdown(agentsDir)) {
    if (completeFrontmatter(path.join(agentsDir, file), file.replace(/\.md$/, ''))) fixed.push(`agents/${file}`);
  }
  return fixed;
}

function apply() {
  const copied = copyFromSource();
  console.log(`从 ${SRC} 迁移 ${copied.length} 项`);

  const refs = fixCommandRefs();
  if (refs.length) console.log(`  修复命令内断裂引用 ${refs.length} 个：${refs.join(', ')}`);

  const fm = fixFrontmatter();
  if (fm.length) console.log(`  补齐 frontmatter ${fm.length} 个：${fm.join(', ')}`);

  return check();
}

function check() {
  const all = listAllSkills();
  const problems = [];

  for (const name of all) {
    const file = path.join(ROOT, 'skills', name, 'SKILL.md');
    if (!fs.existsSync(file)) {
      problems.push(`${name}: 缺少 SKILL.md`);
      continue;
    }
    const issue = frontmatterIssue(fs.readFileSync(file, 'utf8'));
    if (issue) problems.push(`${name}: ${issue}`);
  }

  // A subagent file that loads nowhere is still a perfectly copied file, so
  // only its frontmatter tells the two apart.
  const agentsDir = path.join(ROOT, 'agents');
  for (const file of listMarkdown(agentsDir)) {
    const issue = frontmatterIssue(fs.readFileSync(path.join(agentsDir, file), 'utf8'));
    if (issue) problems.push(`agents/${file}: ${issue}`);
  }

  for (const dir of ['commands', 'agents']) {
    if (countOf(dir) === 0) problems.push(`${dir}/ 为空`);
  }

  // A command pointing at the pre-migration single-file skill path is broken at
  // runtime: the skill is a directory now and lives elsewhere per harness.
  const cmdDir = path.join(ROOT, 'commands');
  if (fs.existsSync(cmdDir)) {
    for (const file of fs.readdirSync(cmdDir).filter((f) => f.endsWith('.md'))) {
      const hit = fs.readFileSync(path.join(cmdDir, file), 'utf8').match(/\.claude\/skills\/[a-z0-9-]+\.md/);
      if (hit) problems.push(`commands/${file}: 仍在引用旧路径 ${hit[0]}`);
    }
  }

  const shipgateCount = all.filter((name) => SKIP_SKILLS.has(name) && name !== '_archived').length;
  const fullDevCount = all.length - shipgateCount;
  console.log(
    `\n技能目录 ${all.length} 个（${fullDevCount} full-dev + ${shipgateCount} shipgate）；命令 ${countOf('commands')}；subagent ${countOf('agents')}`,
  );
  if (problems.length === 0) {
    console.log('✔ 迁移体检通过');
    return 0;
  }
  console.error(`✖ ${problems.length} 处问题：`);
  for (const p of problems) console.error(`  - ${p}`);
  return 1;
}

const mode = process.argv.includes('--apply') ? 'apply' : process.argv.includes('--check') ? 'check' : null;
if (!mode) {
  console.error('用法：node scripts/migrate-skillpack.mjs --apply --src <dir> | --check');
  process.exit(2);
}
if (mode === 'apply' && !SRC) {
  console.error('缺少源目录：--apply 需要 --src <dir>（技能包的 .claude 目录）或环境变量 SKILLPACK_SRC。');
  process.exit(2);
}
process.exit(mode === 'apply' ? apply() : check());
