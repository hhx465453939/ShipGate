import { c, log, table } from '../lib/log.mjs';
import { runSpecGate } from '../gates/spec.mjs';
import { runQualityGate } from '../gates/quality.mjs';
import { runSecurityGate } from '../gates/security.mjs';
import { checkEngines, missingEngineHints } from '../lib/engines.mjs';

const GATE_ROWS = [
  ['spec', '任何代码改动之前', 'shipgate spec check', '内置（CHG 三件套）'],
  ['quality', '每次编辑后 / 提交前', 'shipgate quality [--changes|--staged]', 'aislop（外部依赖）'],
  ['security', '提交前（本地） / 外打（--scope）', 'shipgate security | --scope <file>', '内置+aislop / cbh'],
  ['ship', '装 / 升级 / 换 harness 后', 'shipgate status', '内置（manifest 校验）'],
];

export function listGates(ctx) {
  const engines = checkEngines(ctx);
  // Only the engines that are really absent get a hint. The old code printed
  // "缺失引擎：…" unconditionally, so `shipgate gates` said `ok ok` and then
  // told the operator to install both.
  const missing = missingEngineHints(engines);
  const withOk = Object.fromEntries(
    Object.entries(engines)
      // pythonEngine is a sub-probe of aislop, not an engine; doctor reports it separately.
      .filter(([name]) => name !== 'pythonEngine')
      .map(([name, info]) => [name, { ...info, ok: Boolean(info?.bin) }]),
  );

  if (ctx.flags.json) {
    log.plain(
      JSON.stringify(
        { gates: GATE_ROWS.map(([gate, when, command, engine]) => ({ gate, when, command, engine })), engines: withOk },
        null,
        2,
      ),
    );
    return 0;
  }

  log.title('ShipGate 四道闸');
  log.plain(table(GATE_ROWS, ['gate', '什么时候过', '命令', '引擎']));
  log.title('引擎');
  log.plain(
    Object.entries(withOk)
      .map(([name, info]) => `${name} ${info.ok ? c.green('ok') : c.red('missing')}`)
      .join('   '),
  );
  if (missing.length > 0) {
    log.info('缺失引擎：');
    for (const item of missing) log.info(`  ${item.name} → ${item.install}`);
  }
  return 0;
}

function emitVerdict(ctx, verdict) {
  if (ctx.flags.json) {
    log.plain(JSON.stringify(verdict, null, 2));
  } else {
    const mark = verdict.ok ? c.green('✔') : c.red('✖');
    log.plain(`${mark} [${verdict.gate}] ${verdict.summary}`);
    for (const finding of verdict.findings?.slice(0, 20) ?? []) {
      const where = finding.file ?? finding.harness ?? '';
      log.info(`  ${c.dim(where)} ${finding.message}`);
    }
    if (!verdict.ok && verdict.evidence?.install) log.info(`  → ${verdict.evidence.install}`);
    if (!verdict.ok && verdict.evidence?.example) log.info(`  → 例：${verdict.evidence.example}`);
    if (verdict.ok && Array.isArray(verdict.evidence?.next)) {
      log.info('  下一步：');
      for (const step of verdict.evidence.next) log.info(`    ${c.dim(step)}`);
    }
  }
  return verdict.code;
}

export function specGate(ctx) {
  const dir = ctx.args[0] ?? ctx.cfg.spec.dir;
  return emitVerdict(ctx, runSpecGate({ cwd: ctx.cwd, dir }));
}

export function qualityGate(ctx) {
  const target = ctx.args[0] ?? '.';
  const min = Number.parseInt(ctx.flags.min ?? ctx.cfg.quality.min, 10);
  return emitVerdict(
    ctx,
    runQualityGate({
      cwd: ctx.cwd,
      target,
      min,
      changes: Boolean(ctx.flags.changes),
      staged: Boolean(ctx.flags.staged),
      base: typeof ctx.flags.base === 'string' ? ctx.flags.base : null,
    }),
  );
}

export function securityGate(ctx) {
  const target = ctx.args[0] ?? '.';
  const scope = typeof ctx.flags.scope === 'string' ? ctx.flags.scope : ctx.flags.pentest ? (ctx.cfg.security?.scope ?? null) : null;
  const mode = typeof ctx.flags.mode === 'string' ? ctx.flags.mode : null;
  return emitVerdict(
    ctx,
    runSecurityGate({
      cwd: ctx.cwd,
      target,
      scope,
      mode,
      pentest: Boolean(ctx.flags.pentest),
      changes: Boolean(ctx.flags.changes),
      staged: Boolean(ctx.flags.staged),
      base: typeof ctx.flags.base === 'string' ? ctx.flags.base : null,
      dryRun: Boolean(ctx.flags['dry-run']),
      cfg: ctx.cfg,
    }),
  );
}
