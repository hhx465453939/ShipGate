import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, exists, readIfExists } from '../lib/fsx.mjs';
import { LIMITS, factsPath } from './state.mjs';

export const FACTS_MARK = '<!-- shipgate:facts -->';

export function formatFact(item) {
  if (typeof item === 'string') return item.startsWith('- ') ? item : `- ${item}`;
  const tag = item.tag ?? 'api';
  const source = item.source ? ` (${item.source})` : '';
  return `- [${tag}] ${item.text ?? ''}${source}`;
}

export function readFacts({ cwd = process.cwd() } = {}) {
  return readIfExists(factsPath(cwd)) ?? '';
}

function trimFacts(text) {
  if (Buffer.byteLength(text, 'utf8') <= LIMITS.facts) return { text, trimmed: 0 };
  const lines = text.split(/\r?\n/);
  let trimmed = 0;
  // 从最早的事实行开始丢，保留表头注释。
  while (Buffer.byteLength(lines.join('\n'), 'utf8') > LIMITS.facts - 40) {
    const idx = lines.findIndex((l, i) => i > 0 && /^- /.test(l));
    if (idx === -1) break;
    lines.splice(idx, 1);
    trimmed += 1;
  }
  const header = `<!-- facts:trimmed ${trimmed} -->`;
  const withNote = lines[0]?.startsWith('<!--') ? [lines[0], header, ...lines.slice(1)] : [header, ...lines];
  return { text: withNote.join('\n'), trimmed };
}

export function appendFacts(items, { cwd = process.cwd() } = {}) {
  const list = (Array.isArray(items) ? items : [items]).map(formatFact);
  const current = readFacts({ cwd });
  const seen = new Set(current.split(/\r?\n/).map((l) => l.trim()));
  const fresh = list.filter((line) => !seen.has(line.trim()));
  if (fresh.length === 0) return { added: 0, trimmed: 0, bytes: Buffer.byteLength(current, 'utf8') };

  const base = current.trim() ? current.replace(/\s*$/, '\n') : `${FACTS_MARK}\n`;
  const merged = `${base}${fresh.join('\n')}\n`;
  const { text, trimmed } = trimFacts(merged);
  const file = factsPath(cwd);
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, text);
  return { added: fresh.length, trimmed, bytes: Buffer.byteLength(text, 'utf8') };
}

/** 关键词 grep（不做向量）：命中行按命中数排序，超预算时从低分截断。 */
export function factsSlice(keywords = [], { cwd = process.cwd(), maxBytes = 1200 } = {}) {
  const lines = readFacts({ cwd }).split(/\r?\n/).filter((l) => /^- /.test(l));
  if (lines.length === 0) return { text: '', matched: 0 };
  const terms = keywords.map((k) => String(k).toLowerCase().trim()).filter((k) => k.length > 1);
  const scored = lines.map((line, index) => {
    const lower = line.toLowerCase();
    const score = terms.reduce((acc, term) => acc + (lower.includes(term) ? 1 : 0), 0);
    return { line, index, score };
  });
  const hits = terms.length > 0 ? scored.filter((s) => s.score > 0) : scored;
  if (hits.length === 0) return { text: '', matched: 0 };
  hits.sort((a, b) => b.score - a.score || a.index - b.index);
  const picked = [];
  let used = 0;
  for (const hit of hits) {
    const size = Buffer.byteLength(`${hit.line}\n`, 'utf8');
    if (used + size > maxBytes) break;
    picked.push(hit);
    used += size;
  }
  picked.sort((a, b) => a.index - b.index);
  return { text: picked.map((p) => p.line).join('\n'), matched: picked.length };
}

export const FACT_ROOTS = ['src', 'bin', 'scripts', 'lib', 'app', 'packages'];
const CODE_EXT = new Set(['.mjs', '.js', '.cjs', '.ts', '.tsx', '.jsx']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.cache', 'coverage', 'test', 'tests', '__pycache__']);
const MAX_FILES = 120;
const MAX_FILE_BYTES = 120 * 1024;
const MAX_DEPTH = 6;

function walk(dir, depth, out) {
  if (depth > MAX_DEPTH || out.length >= MAX_FILES) return;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (out.length >= MAX_FILES) return;
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
      walk(path.join(dir, entry.name), depth + 1, out);
    } else if (entry.isFile() && CODE_EXT.has(path.extname(entry.name))) {
      out.push(path.join(dir, entry.name));
    }
  }
}

function scanPackage(cwd, items) {
  const file = path.join(cwd, 'package.json');
  const raw = readIfExists(file);
  if (!raw) return;
  let pkg;
  try {
    pkg = JSON.parse(raw);
  } catch {
    items.push({ tag: 'pitfall', text: 'package.json 不是合法 JSON', source: 'package.json' });
    return;
  }
  for (const [name, target] of Object.entries(pkg.bin ?? {})) {
    items.push({ tag: 'entry', text: `bin.${name} = ${target}`, source: 'package.json' });
  }
  if (pkg.main) items.push({ tag: 'entry', text: `main = ${pkg.main}`, source: 'package.json' });
  if (pkg.type) items.push({ tag: 'config', text: `package.json type = ${pkg.type}`, source: 'package.json' });
  if (pkg.engines?.node) items.push({ tag: 'config', text: `engines.node = ${pkg.engines.node}`, source: 'package.json' });
  const scripts = Object.keys(pkg.scripts ?? {});
  if (scripts.length > 0) items.push({ tag: 'config', text: `scripts = ${scripts.join(', ')}`, source: 'package.json' });
  if (pkg.dependencies && Object.keys(pkg.dependencies).length === 0) {
    items.push({ tag: 'convention', text: '运行时零依赖（dependencies 为空）', source: 'package.json' });
  }
}

function scanReadme(cwd, items) {
  const text = readIfExists(path.join(cwd, 'README.md'));
  if (!text) return;
  const headings = [];
  for (const line of text.split(/\r?\n/)) {
    const hit = /^(#{1,3})\s+(.+)$/.exec(line.trim());
    if (hit) headings.push(hit[2].trim());
    if (headings.length >= 3) break;
  }
  if (headings.length > 0) items.push({ tag: 'convention', text: `README 结构：${headings.join(' / ')}`, source: 'README.md' });
  const para = text
    .replace(/^---\r?\n[\s\S]*?\r?\n---/, '')
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .find((p) => p && !p.startsWith('#') && !p.startsWith('|') && !p.startsWith('```') && p.length > 20);
  if (para) items.push({ tag: 'convention', text: `目标：${para.slice(0, 180)}`, source: 'README.md' });
}

function scanConventions(cwd, items) {
  for (const name of ['AGENTS.md', 'CLAUDE.md', 'CONTRIBUTING.md']) {
    if (exists(path.join(cwd, name))) {
      items.push({ tag: 'convention', text: `${name} 存在：改代码前先读约定`, source: name });
    }
  }
}

const EXPORTS = [
  [/^\s*export\s+(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(([^)]*)\)/gm, (m) => `${m[1]}(${m[2].replace(/\s+/g, ' ')})`],
  [/^\s*export\s+class\s+([A-Za-z0-9_$]+)/gm, (m) => `class ${m[1]}`],
  [/^\s*export\s+(?:const|let|var)\s+([A-Za-z0-9_$]+)/gm, (m) => m[1]],
  [/^\s*export\s*\{([^}]+)\}/gm, (m) => m[1].split(',').map((s) => s.trim().split(/\s+as\s+/).pop()).filter(Boolean).join(', ')],
];

function scanFile(cwd, file, items) {
  const rel = path.relative(cwd, file).split(path.sep).join('/');
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!stat || stat.size > MAX_FILE_BYTES) return;
  const text = readIfExists(file);
  if (!text) return;
  if (/(^|\/)(index|main|cli)\.(mjs|cjs|js|ts)$/.test(rel) || rel.startsWith('bin/')) {
    items.push({ tag: 'entry', text: rel, source: rel });
  }
  for (const [re, format] of EXPORTS) {
    re.lastIndex = 0;
    let hit;
    let count = 0;
    while ((hit = re.exec(text)) !== null && count < 12) {
      items.push({ tag: 'api', text: `export ${format(hit)}`, source: rel });
      count += 1;
    }
  }
}

export function scanFacts({ cwd = process.cwd(), root = '.' } = {}) {
  const base = path.resolve(cwd, root);
  const items = [];
  scanPackage(base, items);
  scanReadme(base, items);
  scanConventions(base, items);

  const files = [];
  for (const dir of FACT_ROOTS) {
    const full = path.join(base, dir);
    if (exists(full)) walk(full, 0, files);
  }
  for (const file of files) scanFile(base, file, items);

  const seen = new Set();
  const unique = [];
  for (const item of items) {
    const line = formatFact(item);
    if (seen.has(line)) continue;
    seen.add(line);
    unique.push(item);
  }
  return { items: unique, scanned: files.length, root: base };
}
