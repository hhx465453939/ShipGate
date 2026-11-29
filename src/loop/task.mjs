import path from 'node:path';
import { readIfExists } from '../lib/fsx.mjs';
import { run as defaultRun } from '../lib/exec.mjs';

export class TaskError extends Error {
  constructor(message, code = 'TASK_INVALID') {
    super(message);
    this.name = 'TaskError';
    this.code = code;
  }
}

const CHECKBOX_RE = /^\s*[-*]\s+\[([ xX])\]\s+(.+?)\s*$/;
const KNOWN_GATES = new Set(['spec', 'quality']);

/**
 * TASK.md 是 DoD 的人类可读来源：复选框就是可勾选的验收项。
 * `dod:` 只接受已知闸名；写任意 shell 命令的地方必须走 CLI `--dod`，
 * 否则任务文件会变成任意代码执行入口。
 */
export function readTask(cwd = process.cwd(), taskPath = '') {
  if (!taskPath) throw new TaskError('缺少 --task <TASK.md>。', 'TASK_MISSING');
  const file = path.resolve(cwd, taskPath);
  const text = readIfExists(file);
  if (text === null) throw new TaskError(`任务文件不存在：${file}`, 'TASK_MISSING');

  const title = text.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? path.basename(file, '.md');
  const checkboxes = [];
  for (const line of text.split(/\r?\n/)) {
    const hit = CHECKBOX_RE.exec(line);
    if (!hit) continue;
    checkboxes.push({ checked: hit[1].toLowerCase() === 'x', text: hit[2].trim() });
  }
  return { path: file, relPath: path.relative(cwd, file), text, title, checkboxes, dod: readDod(text) };
}

export function readDod(text = '') {
  const tokens = [];
  for (const line of text.split(/\r?\n/)) {
    const front = /^dod\s*:\s*(.+)$/i.exec(line.trim());
    const comment = /<!--\s*dod\s*:\s*(.+?)\s*-->/i.exec(line);
    const raw = front?.[1] ?? comment?.[1];
    if (!raw) continue;
    for (const token of raw.split(/[,，\s]+/)) {
      const name = token.trim().toLowerCase();
      if (KNOWN_GATES.has(name)) tokens.push(name);
    }
  }
  return [...new Set(tokens)];
}

export function unchecked(task) {
  return (task?.checkboxes ?? []).filter((c) => !c.checked);
}

/** 纯本地 DoD→下一步计算：不读网络、不调模型、不重扫全仓。 */
export function planNext(state, task) {
  if (state?.status === 'done') {
    return { kind: 'done', text: 'DoD 已达成，无需继续。' };
  }
  const blockers = (state?.blockers ?? []).filter((b) => b && b !== '无');
  if (blockers.length > 0) {
    return {
      kind: 'blocked',
      text: `先解除阻塞（${blockers.length} 条）：${blockers.slice(0, 2).join('；')}`,
    };
  }
  const first = unchecked(task)[0];
  if (first) return { kind: 'work', text: `完成未勾选验收项：${first.text}` };
  if ((task?.checkboxes ?? []).length > 0) {
    return { kind: 'work', text: '验收项已全部勾选；跑一遍 DoD 闸并核对是否真的达成。' };
  }
  const next = (state?.next ?? [])[0];
  if (next) return { kind: 'work', text: `推进 STATE 的 next：${next}` };
  return { kind: 'work', text: '自检 DoD：确认目标已完成、闸通过；未完成就继续推进。' };
}

/**
 * git 进展指纹：porcelain + diffstat 都算。非 git 目录返回 `isRepo:false`，
 * 让卡死检测知道「无 git 可看」而不是误判为零进展。
 */
export function gitProgress(cwd = process.cwd(), { run = defaultRun } = {}) {
  const inside = run('git', ['rev-parse', '--is-inside-work-tree'], { cwd, timeout: 5000 });
  if (!inside.ok || inside.stdout.trim() !== 'true') {
    return { isRepo: false, fingerprint: '', changed: null };
  }
  const status = run('git', ['status', '--porcelain'], { cwd, timeout: 10_000 });
  const diff = run('git', ['diff', '--stat'], { cwd, timeout: 10_000 });
  const fingerprint = `${status.stdout}::${diff.stdout}`;
  return { isRepo: true, fingerprint, changed: Boolean(status.stdout.trim() || diff.stdout.trim()) };
}

export function parseDodCommand(flags = {}, cfg = {}) {
  const fromFlag = flags.dod ? [String(flags.dod)] : [];
  const fromCfg = Array.isArray(cfg.dod) ? cfg.dod.map(String) : [];
  return [...fromCfg, ...fromFlag].filter(Boolean);
}
