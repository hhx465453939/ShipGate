import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ensureDir, readIfExists } from '../lib/fsx.mjs';

/** 三个协议文件的硬预算（字节）。STATE 每轮必进上下文，所以它最小。 */
export const LIMITS = { state: 2048, facts: 8192, injection: 4096 };
export const DIR = 'shipgate';

export class StateTooLargeError extends Error {
  constructor(bytes, detail) {
    super(
      `STATE.md 超过 ${LIMITS.state} 字节上限（实际 ${bytes}）：${detail}。`
        + '精简 done/decisions，或把稳定事实移到 FACTS.md。',
    );
    this.name = 'StateTooLargeError';
    this.code = 'STATE_TOO_LARGE';
    this.bytes = bytes;
  }
}

export function loopDir(cwd = process.cwd()) {
  return path.join(cwd, DIR);
}
export const statePath = (cwd) => path.join(loopDir(cwd), 'STATE.md');
export const factsPath = (cwd) => path.join(loopDir(cwd), 'FACTS.md');
export const logPath = (cwd) => path.join(loopDir(cwd), 'LOG.jsonl');

export function emptyState({ goal = '', task = '', startedAt = new Date().toISOString() } = {}) {
  return {
    goal,
    task,
    status: 'running',
    round: 0,
    startedAt,
    updatedAt: startedAt,
    tokens: { in: 0, out: 0, total: 0 },
    budget: { raw: '', wallMs: 0, tokens: 0, money: 0 },
    budgetLeft: '',
    stuck: {
      level: 0,
      repeat: 0,
      nodiff: 0,
      error: 0,
      lastError: '',
      lastNextHash: '',
      lastDoneCount: 0,
      lastGitHash: '',
    },
    done: [],
    next: [],
    blockers: [],
    decisions: [],
  };
}

const FRONT = [
  ['goal', (s) => s.goal],
  ['task', (s) => s.task],
  ['status', (s) => s.status],
  ['round', (s) => s.round],
  ['started_at', (s) => s.startedAt],
  ['tokens_in', (s) => s.tokens.in],
  ['tokens_out', (s) => s.tokens.out],
  ['tokens_total', (s) => s.tokens.total],
  ['budget_raw', (s) => s.budget.raw],
  ['budget_wall_ms', (s) => s.budget.wallMs],
  ['budget_tokens', (s) => s.budget.tokens],
  ['budget_money', (s) => s.budget.money],
  ['budget_left', (s) => s.budgetLeft],
  ['stuck_level', (s) => s.stuck.level],
  ['stuck_repeat', (s) => s.stuck.repeat],
  ['stuck_nodiff', (s) => s.stuck.nodiff],
  ['stuck_error', (s) => s.stuck.error],
  ['last_next_hash', (s) => s.stuck.lastNextHash],
  ['last_done_count', (s) => s.stuck.lastDoneCount],
  ['last_git_hash', (s) => s.stuck.lastGitHash],
];

const SECTIONS = [
  ['done', 'done'],
  ['next', 'next'],
  ['blockers', 'blockers'],
  ['decisions', 'decisions'],
];

function yamlValue(value) {
  const text = String(value ?? '');
  // 冒号/引号/换行会破坏 frontmatter 的单行语义，一律用 JSON 字符串兜底。
  return /[:#\n"']/.test(text) || text === '' ? JSON.stringify(text) : text;
}

function unquote(text) {
  const trimmed = text.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

export function renderState(state) {
  const lines = ['---'];
  for (const [key, get] of FRONT) lines.push(`${key}: ${yamlValue(get(state))}`);
  lines.push(`updated_at: ${state.updatedAt ?? new Date().toISOString()}`, '---', '# STATE', '');
  for (const [heading, field] of SECTIONS) {
    lines.push(`## ${heading}`);
    const items = Array.isArray(state[field]) ? state[field] : [];
    if (items.length === 0) lines.push(`- ${field === 'blockers' ? '无' : '（空）'}`);
    else for (const item of items) lines.push(`- ${String(item).replace(/\s*\n\s*/g, ' ')}`);
    lines.push('');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

/** 宽容解析：手改缺字段、只有正文、section 用 `*` 或 `-` 都能读出来。 */
export function parseState(text) {
  if (!text) return null;
  const state = emptyState();
  const front = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  let body = text;
  if (front) {
    body = text.slice(front[0].length);
    for (const line of front[1].split(/\r?\n/)) {
      const hit = /^([A-Za-z_]+)\s*:\s*(.*)$/.exec(line);
      if (!hit) continue;
      const [, key, raw] = hit;
      const value = unquote(raw);
      const num = Number(value);
      switch (key) {
        case 'goal': state.goal = value; break;
        case 'task': state.task = value; break;
        case 'status': state.status = value; break;
        case 'round': state.round = Number.isFinite(num) ? num : 0; break;
        case 'started_at': state.startedAt = value; break;
        case 'updated_at': state.updatedAt = value; break;
        case 'tokens_in': state.tokens.in = Number.isFinite(num) ? num : 0; break;
        case 'tokens_out': state.tokens.out = Number.isFinite(num) ? num : 0; break;
        case 'tokens_total': state.tokens.total = Number.isFinite(num) ? num : 0; break;
        case 'budget_raw': state.budget.raw = value; break;
        case 'budget_wall_ms': state.budget.wallMs = Number.isFinite(num) ? num : 0; break;
        case 'budget_tokens': state.budget.tokens = Number.isFinite(num) ? num : 0; break;
        case 'budget_money': state.budget.money = Number.isFinite(num) ? num : 0; break;
        case 'budget_left': state.budgetLeft = value; break;
        case 'stuck_level': state.stuck.level = Number.isFinite(num) ? num : 0; break;
        case 'stuck_repeat': state.stuck.repeat = Number.isFinite(num) ? num : 0; break;
        case 'stuck_nodiff': state.stuck.nodiff = Number.isFinite(num) ? num : 0; break;
        case 'stuck_error': state.stuck.error = Number.isFinite(num) ? num : 0; break;
        case 'last_next_hash': state.stuck.lastNextHash = value; break;
        case 'last_done_count': state.stuck.lastDoneCount = Number.isFinite(num) ? num : 0; break;
        case 'last_git_hash': state.stuck.lastGitHash = value; break;
        default: break;
      }
    }
  }
  const wanted = new Set(SECTIONS.map(([heading]) => heading));
  let current = null;
  for (const line of body.split(/\r?\n/)) {
    const head = /^##+\s+([A-Za-z_]+)\s*$/.exec(line.trim());
    if (head) {
      current = wanted.has(head[1]) ? head[1] : null;
      continue;
    }
    if (!current) continue;
    const item = /^\s*[-*]\s+(.*)$/.exec(line);
    if (!item) continue;
    const value = item[1].trim();
    if (!value || value === '（空）' || value === '无') continue;
    state[current].push(value);
  }
  return state;
}

export function readState(cwd = process.cwd()) {
  const text = readIfExists(statePath(cwd));
  return text ? parseState(text) : null;
}

export function writeState(state, { cwd = process.cwd(), now = new Date().toISOString() } = {}) {
  state.updatedAt = now;
  const text = renderState(state);
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > LIMITS.state) {
    const heavy = SECTIONS.map(([heading]) => `${heading}=${state[heading].length}`).join(' ');
    throw new StateTooLargeError(bytes, heavy);
  }
  const file = statePath(cwd);
  ensureDir(path.dirname(file));
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
  return { bytes, file };
}

/** 超限时 runner 用的兜底：保留控制字段 + done 末 8 条，绝不丢 next/blockers。 */
export function slimState(state) {
  return {
    ...state,
    done: state.done.slice(-8),
    decisions: state.decisions.slice(-4),
    next: state.next.slice(0, 6),
    blockers: state.blockers.slice(0, 6),
    dropped: state.done.length + state.decisions.length,
  };
}

export function appendLog(entry, { cwd = process.cwd(), now = new Date().toISOString() } = {}) {
  const file = logPath(cwd);
  ensureDir(path.dirname(file));
  const record = JSON.stringify({ ts: now, ...entry });
  // 进程被 kill 时最后一行可能没有换行；补一个换行把半行隔离掉，
  // 否则下一条记录会拼到半行后面一起变成不可解析，真历史就丢了。
  let prefix = '';
  try {
    const stat = fs.statSync(file);
    if (stat.size > 0) {
      const fd = fs.openSync(file, 'r');
      const last = Buffer.alloc(1);
      fs.readSync(fd, last, 0, 1, stat.size - 1);
      fs.closeSync(fd);
      if (last[0] !== 10) prefix = '\n';
    }
  } catch {
    // 文件不存在就是第一次写，不需要补换行。
  }
  fs.appendFileSync(file, `${prefix}${record}\n`);
  return { ts: now, ...entry };
}

export function readLog({ cwd = process.cwd(), limit = 0 } = {}) {
  const text = readIfExists(logPath(cwd));
  if (!text) return [];
  const lines = text.split(/\r?\n/).filter(Boolean);
  const slice = limit > 0 ? lines.slice(-limit) : lines;
  const out = [];
  for (const line of slice) {
    try {
      out.push(JSON.parse(line));
    } catch {
      // 半行 JSON 是 append-only 日志的必然产物（进程被 kill），跳过而不是崩掉统计。
    }
  }
  return out;
}

export function nextHash(state) {
  const material = [...(state.next ?? []), '|', ...(state.blockers ?? [])].join('\n');
  return crypto.createHash('sha1').update(material).digest('hex').slice(0, 12);
}

export function doneCount(state) {
  return (state.done ?? []).length;
}
