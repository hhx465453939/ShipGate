import { c, log } from '../lib/log.mjs';
import { run } from '../lib/exec.mjs';
import { checkEngines } from '../lib/engines.mjs';
import {
  CBH_REPO_URL,
  buildGithubCandidates,
  checkCbhUpstream,
  installCbhCli,
  probeReconTools,
  resolveCbhSource,
  syncCbhSource,
} from '../lib/cbh.mjs';

function printEngineStatus(ctx, { engines, cbhSource, recon, upstream }) {
  if (ctx.flags.json) {
    log.plain(JSON.stringify({ engines, cbhSource, recon, upstream }, null, 2));
    return 0;
  }

  log.title('ShipGate 引擎状态');
  if (engines.aislop.bin) {
    log.ok(`aislop ${engines.aislop.version ?? '(版本未知)'} ${c.dim(engines.aislop.bin)}`);
  } else {
    log.warn(`aislop 未安装 → ${engines.aislop.install}`);
  }

  if (engines.cbh.bin) {
    log.ok(`cbh ${c.dim(engines.cbh.bin)}`);
  } else {
    log.warn(`cbh 未安装 → shipgate engines install cbh`);
  }

  log.title('Claude-BugHunter 本地源码与技能库');
  log.info(`  上游仓库：${CBH_REPO_URL}`);
  if (cbhSource.exists) {
    log.ok(`  本地源码：${cbhSource.sourceDir}${cbhSource.isLegacyLocation ? c.dim('（复用旧路径）') : ''}`);
    log.ok(`  技能库：${cbhSource.skillCount} 个 skill（${cbhSource.skillsDir}）`);
    if (cbhSource.patternsDir) log.info(`  模式库：${c.dim(cbhSource.patternsDir)}`);
    if (cbhSource.head) log.info(`  当前提交：${c.dim(cbhSource.head.slice(0, 10))}`);
  } else {
    log.warn(`  本地源码未预装（目标：${cbhSource.managedDir}）`);
    log.info(`  一键预装（内置国内 GitHub 镜像 fallback）：shipgate engines install cbh`);
  }

  if (upstream?.ok && upstream.outdated) {
    log.warn(
      `  上游有新提交：${upstream.localHead?.slice(0, 8) ?? 'none'} → ${upstream.remoteHead?.slice(0, 8)} → 运行 shipgate engines update cbh`,
    );
  } else if (upstream?.ok && cbhSource.head) {
    log.ok('  上游版本：已是最新');
  }

  log.title('外打渗透配套工具（cbh recon 可选依赖）');
  for (const [name, item] of Object.entries(recon)) {
    if (item.ok) {
      log.ok(`  ${name} ${c.dim(item.bin)}`);
    } else if (name === 'httpx' && item.kind === 'python-or-other') {
      log.warn(`  httpx：当前 PATH 上是 Python 版（${item.bin}），非 ProjectDiscovery Go 版`);
      log.info(`    ${c.dim(`安装：${item.install}`)}`);
    } else {
      log.info(`  ${c.dim(`${name} 未安装 → ${item.install}`)}`);
    }
  }
  return 0;
}

function installOrUpdateAislop(upgrade) {
  const pkg = upgrade ? 'aislop@latest' : 'aislop';
  log.step(`${upgrade ? '更新' : '安装'} aislop（npm i -g ${pkg}）`);
  const res = run('npm', ['i', '-g', pkg], { timeout: 300_000 });
  if (res.ok) {
    log.ok('aislop 已就绪');
    return true;
  }
  log.err(`aislop ${upgrade ? '更新' : '安装'}失败：${(res.stderr || res.stdout).trim().split('\n')[0]}`);
  return false;
}

function installOrUpdateCbh(ctx, { upgrade = false } = {}) {
  log.step(`${upgrade ? '更新' : '预装'} Claude-BugHunter 源码（${CBH_REPO_URL}）`);
  const candidates = buildGithubCandidates({ cfgMirrors: ctx.cfg?.engines?.githubMirrors });
  log.info(c.dim(`候选源（自动 fallback）：${candidates.join(' → ')}`));

  const synced = syncCbhSource({ cfg: ctx.cfg });
  if (!synced.ok) {
    log.err(synced.error);
    for (const item of synced.attempts) log.info(`  ${c.dim(`${item.url} → ${item.error}`)}`);
    log.info(`提示：可设置环境变量 SHIPGATE_GITHUB_MIRROR=<镜像前缀> 后重试`);
    return false;
  }
  log.ok(`源码已${synced.action === 'updated' ? '更新' : '落盘'}：${synced.dir}（源：${synced.usedUrl}）`);

  log.step(`${upgrade ? '升级' : '安装'} cbh CLI`);
  const cli = installCbhCli(synced.dir, { cfg: ctx.cfg, upgrade });
  if (!cli.ok) {
    log.err(cli.error);
    for (const item of cli.attempts) {
      log.info(`  ${c.dim(`${item.method}${item.index ? ` (${item.index})` : ''} → ${item.error}`)}`);
    }
    return false;
  }
  log.ok(`cbh CLI 已就绪（${cli.method}${cli.index ? ` / ${cli.index}` : ''}）`);
  return true;
}

export async function enginesCommand(ctx) {
  const action = ctx.args[0] ?? 'status';
  const target = ctx.args[1] ?? 'all';

  if (action === 'status' || action === 'check') {
    const engines = checkEngines(ctx);
    const cbhSource = resolveCbhSource(ctx.cfg);
    const recon = probeReconTools();
    const upstream = await checkCbhUpstream({ cfg: ctx.cfg, force: Boolean(ctx.flags.force) });
    return printEngineStatus(ctx, { engines, cbhSource, recon, upstream });
  }

  if (action === 'install' || action === 'update') {
    const upgrade = action === 'update';
    const valid = new Set(['cbh', 'aislop', 'all']);
    if (!valid.has(target)) {
      log.err(`未知引擎目标：${target}（可选：cbh | aislop | all）`);
      return 2;
    }
    let ok = true;
    if (target === 'aislop' || target === 'all') ok = installOrUpdateAislop(upgrade) && ok;
    if (target === 'cbh' || target === 'all') ok = installOrUpdateCbh(ctx, { upgrade }) && ok;
    return ok ? 0 : 1;
  }

  log.err(`未知子命令：shipgate engines ${action}（可用：status | install | update）`);
  return 2;
}
