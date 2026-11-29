/**
 * 敏感信息规则与扫描逻辑（零依赖，供 CLI 与单测共用）。
 *
 * 规则用片段拼接：扫描器自身源码不会触发自身规则（test/sensitive.test.mjs 锁定）。
 * 命中只返回 file/line/rule 或 commit/file/line/rule，**不返回行内容**——避免把泄露点
 * 二次写进日志或 CI 输出。
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const P = (...parts) => parts.join('');

export const SKIP_PREFIXES = [
  '.git/',
  'node_modules/',
  '.codebase-memory/',
  'shipgate/',
  '.shipgate/',
  'coverage/',
];
const MAX_BYTES = 2 * 1024 * 1024;

export const RULES = [
  { id: 'windows-user-path', re: /[A-Za-z]:[\\/]Users[\\/](?![<{%$])/ },
  { id: 'posix-home-path', re: /\/home\/(?![<$*{])(?!user\b)[A-Za-z0-9._-]+\// },
  { id: 'posix-users-path', re: /\/Users\/(?![<$*{])(?!user\b)[A-Za-z0-9._-]+\// },
  {
    id: 'local-dev-path',
    re: /([A-Za-z]:[\\/](Development|Projects|Dev)[\\/]|\/mnt\/(?!dev\/xxx\b)[A-Za-z0-9][^/\s]*\/)/,
  },
  { id: 'approval-id', re: new RegExp(`${P('sh', 'pc')}_[0-9a-z]{6,}`) },
  { id: 'known-handle', re: new RegExp(P('damn', 'cheater'), 'i') },
  {
    id: 'secret-token',
    re: /\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|npm_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,})\b/,
  },
  {
    id: 'personal-email',
    re: /\b[A-Za-z0-9._%+-]+@(?!users\.noreply\.github\.com|example\.(com|org)|localhost)[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/,
  },
];

const EMAIL_ALLOW = [P('users', '.noreply.github.com'), P('example', '.com'), P('example', '.org')];

function git(args, { allowFail = false, cwd } = {}) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, cwd }).trim();
  } catch (error) {
    // git grep / git diff 用退出码 1 表示「没有结果」，不是失败。
    if (allowFail && error.status === 1) return '';
    throw error;
  }
}

const lines = (text) => (text ? text.split(/\r?\n/).filter(Boolean) : []);

function isSkipped(file) {
  return SKIP_PREFIXES.some((prefix) => file.startsWith(prefix));
}

function isBinary(file) {
  try {
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size > MAX_BYTES) return true;
    const fd = fs.openSync(file, 'r');
    const head = Buffer.alloc(Math.min(8192, stat.size));
    const read = fs.readSync(fd, head, 0, head.length, 0);
    fs.closeSync(fd);
    return head.subarray(0, read).includes(0);
  } catch {
    return true;
  }
}

export function scanText(file, text) {
  const hits = [];
  for (const [index, line] of String(text).split(/\r?\n/).entries()) {
    const allowedEmailLine = EMAIL_ALLOW.some((allowed) => line.includes(allowed));
    for (const rule of RULES) {
      if (allowedEmailLine && rule.id === 'personal-email') continue;
      if (rule.re.test(line)) hits.push({ file, line: index + 1, rule: rule.id });
    }
  }
  return hits;
}

export function listWorktreeFiles({ staged = false, cwd } = {}) {
  const args = staged
    ? ['diff', '--cached', '--name-only', '--diff-filter=ACM']
    : ['ls-files', '--cached', '--others', '--exclude-standard'];
  const files = [...new Set(lines(git(args, { cwd })))].filter((file) => !isSkipped(file));
  // 相对路径按调用方 cwd 解析；git 已在同一 cwd 下执行，读取时保持一致。
  return files.map((file) => ({ file, full: cwd ? `${cwd}/${file}` : file }));
}

export function scanWorktree({ staged = false, cwd = process.cwd() } = {}) {
  const hits = [];
  const files = listWorktreeFiles({ staged, cwd });
  for (const item of files) {
    if (!fs.existsSync(item.full) || isBinary(item.full)) continue;
    hits.push(...scanText(item.file, fs.readFileSync(item.full, 'utf8')));
  }
  return { mode: 'worktree', scanned: files.length, hits };
}

/**
 * 历史扫描用更简单的字符类（POSIX ERE 无 lookahead）。允许形态靠字符集天然排除：
 * `<user>` / `$HOME` 里的 `<`、`$` 不在 [A-Za-z0-9._-] 里。
 */
export const HISTORY_RULES = [
  { id: 'windows-user-path', source: '[A-Za-z]:[\\\\/]Users[\\\\/][A-Za-z0-9._-]+' },
  { id: 'posix-home-path', source: '/home/[A-Za-z0-9._-]+/' },
  { id: 'posix-users-path', source: '/Users/[A-Za-z0-9._-]+/' },
  {
    id: 'local-dev-path',
    source: '([A-Za-z]:[\\\\/](Development|Projects|Dev)[\\\\/]|/mnt/[A-Za-z0-9][^/ ]*/)',
  },
  { id: 'approval-id', source: `${P('sh', 'pc')}_[0-9a-z]{6,}` },
  { id: 'known-handle', source: P('damn', 'cheater') },
  { id: 'personal-email', source: '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}' },
];

// 历史扫描用 ERE，无法表达“前面不是 <user>”这类负向断言；改为命中后按行内容放行。
const HISTORY_ALLOW = {
  'windows-user-path': [(c) => c.includes('Users') && c.includes('<user>')],
  'posix-home-path': [(c) => c.includes('/home/user/') || c.includes('/home/<')],
  'posix-users-path': [(c) => c.includes('/Users/user/') || c.includes('/Users/<')],
  'local-dev-path': [(c) => c.includes('/mnt/dev/xxx') || c.includes('<private-src>') || c.includes('<repo>')],
  'approval-id': [(c) => c.includes('shpc_<')],
};

function isAllowedHit(rule, content) {
  if (EMAIL_ALLOW.some((allowed) => content.includes(allowed))) return true;
  return (HISTORY_ALLOW[rule] ?? []).some((test) => test(content));
}

export function scanHistory({ cwd = process.cwd() } = {}) {
  const commits = lines(git(['rev-list', '--all'], { cwd }));
  if (commits.length === 0) return { mode: 'history', scanned: 0, hits: [] };
  const hits = [];
  for (const rule of HISTORY_RULES) {
    const out = git(['grep', '-I', '-n', '-E', rule.source, ...commits], { allowFail: true, cwd });
    for (const row of lines(out)) {
      const first = row.indexOf(':');
      const second = row.indexOf(':', first + 1);
      const third = row.indexOf(':', second + 1);
      if (first < 0 || second < 0 || third < 0) continue;
      const sha = row.slice(0, first);
      const file = row.slice(first + 1, second);
      const line = Number(row.slice(second + 1, third)) || 0;
      const content = row.slice(third + 1);
      if (isAllowedHit(rule.id, content)) continue;
      hits.push({ commit: sha.slice(0, 8), file, line, rule: rule.id });
    }
  }
  return { mode: 'history', scanned: commits.length, hits };
}

export function scan({ mode = 'worktree', staged = false, cwd = process.cwd() } = {}) {
  const result = mode === 'history' ? scanHistory({ cwd }) : scanWorktree({ staged, cwd });
  const byRule = result.hits.reduce((acc, hit) => {
    acc[hit.rule] = (acc[hit.rule] ?? 0) + 1;
    return acc;
  }, {});
  return { ...result, ok: result.hits.length === 0, byRule };
}
