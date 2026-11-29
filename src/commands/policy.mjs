import { c, log, table } from '../lib/log.mjs';
import { formatDurationMs, parseDurationMs } from '../lib/duration.mjs';
import {
  addProtected,
  gateStatus,
  globalPolicyPath,
  loadPolicy,
  policyModeView,
  removeProtected,
  setMode,
  syncPolicyToHarnesses,
} from '../lib/gate.mjs';
import { allHarnesses, detected, resolveHarness } from '../harness/index.mjs';

function gatedHarnesses(cfg) {
  return allHarnesses(cfg)
    .map(resolveHarness)
    .filter((h) => h.gateDest);
}

export function policyCommand(ctx) {
  const { flags } = ctx;

  if (flags['add-protected']) {
    const policy = addProtected(String(flags['add-protected']));
    log.ok(`已加入受保护工作区：${String(flags['add-protected'])}`);
    log.info(c.dim(`当前共 ${policy.config.protected_worktrees.length} 条`));
    return syncAll(ctx);
  }

  if (flags['rm-protected']) {
    const policy = removeProtected(String(flags['rm-protected']));
    log.ok(`已移除：${String(flags['rm-protected'])}`);
    log.info(c.dim(`剩余 ${policy.config.protected_worktrees.length} 条`));
    return syncAll(ctx);
  }

  if (flags.mode) {
    const mode = String(flags.mode);
    if (!['enforce', 'bypass'].includes(mode)) {
      log.err(`--mode 只能是 enforce 或 bypass，收到：${mode}`);
      return 2;
    }
    if (flags.until !== undefined && mode !== 'bypass') {
      // A deadline on enforce is a contradiction: enforce is already the
      // immediate state, and the leftover timestamp would shorten the next
      // bypass the user asks for.
      log.err('--until 只用于 --mode bypass；enforce 不需要时长。');
      return 2;
    }
    const durationMs = flags.until === undefined ? 0 : parseDurationMs(flags.until);
    if (durationMs === null) {
      log.err(`看不懂时长「${flags.until}」。用 90s / 30m / 8h / 2d，或裸数字（= 小时）。`);
      return 2;
    }
    let policy;
    try {
      policy = setMode(mode, { durationMs });
    } catch (error) {
      log.err(error.message);
      return 2;
    }
    const view = policyModeView(policy);
    const expiry =
      view.mode === 'bypass'
        ? view.remainingMs === null
          ? '（不过期）'
          : `（剩 ${formatDurationMs(view.remainingMs)}，直到 ${new Date(view.until).toISOString()}）`
        : '';
    log.ok(`destructive_mode = ${view.mode}${expiry}  ←  ${globalPolicyPath()}`);
    return syncAll(ctx);
  }

  if (flags.sync) return syncAll(ctx);

  const policy = loadPolicy();
  const view = policyModeView(policy);
  // The raw field and the effective mode disagree exactly when a bounded
  // bypass has expired. Printing the field alone is how the switch looked
  // broken; say both halves when they differ.
  const source = view.expired
    ? `enforce（bypass 已于 ${new Date(view.until).toISOString()} 到期；文件仍记 bypass，要重开请 policy --mode bypass）`
    : view.mode === 'bypass'
      ? `bypass${view.remainingMs === null ? '（不过期）' : `（剩 ${formatDurationMs(view.remainingMs)}）`}`
      : 'enforce';
  const rows = gatedHarnesses(ctx.cfg).map((harness) => {
    const status = gateStatus(harness);
    return [harness.id, status.installed ? 'installed' : 'missing', status.mode ?? '-', String(status.protected ?? 0), harness.gateDest];
  });

  if (ctx.flags.json) {
    log.plain(JSON.stringify({ policy, mode_view: view, harnesses: rows }, null, 2));
    return 0;
  }

  log.title(`策略真源：${source}  ·  受保护工作区 ${policy.config.protected_worktrees.length} 条`);
  for (const p of policy.config.protected_worktrees) log.info(`  · ${p}`);
  log.title('硬门控落地');
  if (rows.length === 0) log.warn('没有任何 harness 配置了 gate（只有 pi/dsh 类需要）');
  else log.plain(table(rows, ['harness', 'gate', 'mode', 'protected', '路径']));
  log.info(c.dim('用法：shipgate policy --add-protected <dir> | --rm-protected <dir> | --mode enforce|bypass [--until 8h] | --sync'));
  return 0;
}

function syncAll(ctx) {
  const harnesses = gatedHarnesses(ctx.cfg).filter(detected);
  const touched = syncPolicyToHarnesses(harnesses, { dryRun: Boolean(ctx.flags['dry-run']) });
  if (touched.length === 0) {
    log.warn('没有已安装 gate 的 harness 需要同步（先 `shipgate install --harness pi`）');
    return 0;
  }
  for (const item of touched) {
    log.ok(`${item.harness} ← ${item.mode} / protected ${item.protected}  ${c.dim(item.target)}`);
  }
  return 0;
}
