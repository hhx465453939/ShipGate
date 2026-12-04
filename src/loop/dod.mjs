import { runSpecGate } from '../gates/spec.mjs';
import { runQualityGate } from '../gates/quality.mjs';
import { runSecurityGate } from '../gates/security.mjs';
import { unchecked } from './task.mjs';

function runShell(command, { cwd, spawn, timeout }) {
  const win = process.platform === 'win32';
  const shell = win ? process.env.ComSpec ?? 'cmd.exe' : '/bin/sh';
  const args = win ? ['/d', '/s', '/c', command] : ['-c', command];
  return spawn(shell, args, { cwd, timeout, env: { SHIPGATE_LOOP: '1' } });
}

/**
 * DoD = TASK.md 复选框全勾 + 指定闸通过。闸的 `code === 3`（引擎缺失）记 skipped：
 * 既不冒充通过、也不把环境问题算成任务失败。
 */
export function evaluateDod({ cwd, task, gates = [], dodCommands = [], spawn, cfg = {} }) {
  const pending = unchecked(task);
  const result = { passed: true, reason: '', gates: {}, custom: [] };
  if (pending.length > 0) {
    result.passed = false;
    result.reason = `${pending.length} 项验收未勾选（${pending[0].text.slice(0, 60)}）`;
  }
  if (gates.includes('spec')) {
    const verdict = runSpecGate({ cwd, dir: cfg.spec?.dir ?? 'tasks' });
    result.gates.spec = verdict;
    if (!verdict.ok) {
      result.passed = false;
      result.reason ||= `spec 闸不通过：${verdict.summary}`;
    }
  }
  if (gates.includes('quality')) {
    const verdict = runQualityGate({ cwd, target: '.', min: cfg.quality?.min ?? 80 });
    result.gates.quality = verdict;
    if (!verdict.ok && verdict.code !== 3) {
      result.passed = false;
      result.reason ||= `quality 闸不通过：${verdict.summary}`;
    }
  }
  if (gates.includes('security')) {
    // Loop DoD only ever runs the local static security audit — active probing never runs unattended.
    const verdict = runSecurityGate({ cwd, target: '.', mode: 'local', cfg });
    result.gates.security = verdict;
    if (!verdict.ok && verdict.code !== 3) {
      result.passed = false;
      result.reason ||= `security 闸不通过：${verdict.summary}`;
    }
  }
  for (const command of dodCommands) {
    const outcome = runShell(command, { cwd, spawn, timeout: 900_000 });
    result.custom.push({ command, ok: outcome.ok, code: outcome.code });
    if (!outcome.ok) {
      result.passed = false;
      result.reason ||= `自定义 DoD 失败（退出码 ${outcome.code}）：${command}`;
    }
  }
  return result;
}

export function gateLogs(dod) {
  const rows = [];
  for (const [name, verdict] of Object.entries(dod.gates)) {
    if (typeof verdict !== 'object') continue;
    rows.push({
      event: 'gate',
      gate: name,
      status: verdict.ok ? 'pass' : verdict.code === 3 ? 'skipped' : 'fail',
      code: verdict.code,
      summary: verdict.summary,
    });
  }
  for (const item of dod.custom) {
    rows.push({ event: 'gate', gate: 'custom', status: item.ok ? 'pass' : 'fail', code: item.code, note: item.command });
  }
  return rows;
}
