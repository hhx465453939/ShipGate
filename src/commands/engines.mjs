import { c, log } from '../lib/log.mjs';
import { run, which } from '../lib/exec.mjs';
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
import {
  MIDSCENE_REPO_URL,
  MIDSCENE_SKILLS_REPO_URL,
  checkMidsceneModelState,
  checkMidsceneUpstream,
  checkNodeCompatForMidscene,
  detectBrowserBinary,
  installMidsceneCli,
  resolveMidsceneSource,
  syncMidsceneSkills,
} from '../lib/midscene.mjs';
import { orderNpmRegistries, probeNetworkEnv } from '../lib/network.mjs';

function strictReasons(engines, midsceneSource) {
  const reasons = [];
  if (!engines?.aislop?.bin) reasons.push('aislop [必选] 未安装');
  const midscene = engines?.midscene;
  if (!(midscene?.webBin && midscene?.cliBin && midsceneSource?.exists)) {
    reasons.push('midscene [必选] 未就绪（需要 midscene-web + midscene CLI + 本地技能库）');
  }
  return reasons;
}

function strictExit(engines, midsceneSource, strict) {
  if (!strict) return 0;
  return strictReasons(engines, midsceneSource).length > 0 ? 3 : 0;
}

function printEngineStatus(ctx, { engines, cbhSource, recon, upstream, midsceneSource, midsceneEnv }) {
  const strict = Boolean(ctx.flags.strict);
  if (ctx.flags.json) {
    log.plain(JSON.stringify({ engines, cbhSource, recon, upstream, midsceneSource, midsceneEnv }, null, 2));
    return strictExit(engines, midsceneSource, strict);
  }

  log.title('ShipGate 引擎状态');
  if (engines.aislop.bin) {
    log.ok(`aislop [必选] ${engines.aislop.version ?? '(版本未知)'} ${c.dim(engines.aislop.bin)}`);
  } else {
    log.warn(`aislop [必选] 未安装 → ${engines.aislop.install}`);
  }

  const midscene = engines.midscene;
  if (midscene?.webBin && midscene?.cliBin && midsceneSource.exists) {
    log.ok(`midscene [必选] ${midscene.version ?? '(版本未知)'} ${c.dim(midscene.cliBin)}`);
  } else {
    log.warn('midscene [必选] 未就绪 → shipgate engines install midscene');
  }

  log.title('Midscene 本地技能库与运行环境');
  log.info(`  上游仓库：${MIDSCENE_REPO_URL}`);
  log.info(`  官方技能库：${MIDSCENE_SKILLS_REPO_URL}`);
  log.info(`  CLI：midscene-web=${midscene?.webBin ?? '未安装'} · midscene=${midscene?.cliBin ?? '未安装'}`);
  if (midsceneSource.exists) {
    log.ok(`  本地技能库：${midsceneSource.skillCount} 个技能（${midsceneSource.skillsDir ?? midsceneSource.managedDir}）`);
    if (midsceneSource.head) log.info(`  当前提交：${c.dim(String(midsceneSource.head).slice(0, 10))}`);
  } else {
    log.warn(`  本地技能库未安装（目标：${midsceneSource.managedDir}）→ shipgate engines install midscene`);
  }
  if (midsceneEnv.node.ok) {
    log.info(`  Node ${midsceneEnv.node.version} 兼容 Midscene（${midsceneEnv.node.required}）`);
  } else {
    log.warn(`  Node ${midsceneEnv.node.version} 不兼容 Midscene（要求 ${midsceneEnv.node.required}）`);
  }
  if (midsceneEnv.browser.found) {
    log.info(`  本机浏览器：${midsceneEnv.browser.path}（${midsceneEnv.browser.kind}）`);
  } else {
    log.warn('  未探测到本机 Chrome / Chromium / Edge');
  }
  const modelState = midsceneEnv.model;
  if (modelState.mode === 'env') {
    log.ok('  模型配置：已通过 MIDSCENE_MODEL_* 显式配置');
  } else if (modelState.mode === 'bridge' && modelState.bridge) {
    const bridge = modelState.bridge;
    const family = bridge.modelFamily ?? 'openai-compat';
    log.ok(
      `  模型配置：自动桥接自 ${bridge.source}（model=${bridge.modelName}，family=${family}）→ 用 shipgate midscene <cmd> 免配置直调`,
    );
    if (bridge.visionCapable === false) {
      log.warn('  当前桥接模型未声明图像输入，视觉断言可能不可用；请换用支持图像的模型或显式配置 MIDSCENE_MODEL_*');
    }
  } else {
    log.warn(
      `  模型配置：未检测到 MIDSCENE_MODEL_* 或本地智能体模型网关（缺失：${(modelState.missing ?? []).join(', ')}；详见 shipgate-midscene skill）`,
    );
  }
  if (midsceneEnv.upstream?.ok && midsceneEnv.upstream.outdated) {
    log.warn('  Midscene 技能库上游有新提交 → shipgate engines update midscene');
  } else if (midsceneEnv.upstream?.ok && midsceneSource.head) {
    log.ok('  上游版本：已是最新');
  }

  if (engines.cbh.bin) {
    log.ok(`cbh [可选] ${c.dim(engines.cbh.bin)}`);
  } else {
    log.warn(`cbh [可选] 未安装 → ${engines.cbh.install}`);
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
    log.info('  一键预装（内置国内 GitHub 镜像 fallback）：shipgate engines install cbh');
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

  if (strict) {
    const reasons = strictReasons(engines, midsceneSource);
    if (reasons.length > 0) {
      for (const reason of reasons) log.err(`严格门禁未通过：${reason}`);
      return 3;
    }
    log.ok('必选引擎严格门禁通过');
  }
  return 0;
}

function printNetworkReport(report) {
  log.title('本地网络环境探测');
  const proxy = report.proxy?.hasProxy ? `检测到代理变量：${report.proxy.vars.join(', ')}` : '未检测到代理';
  log.info(`  模式：${report.mode} · ${proxy}`);
  for (const scope of ['github', 'npm', 'pypi']) {
    const data = report[scope];
    if (!data) continue;
    log.plain(`  ${scope}: ${data.strategy}`);
    if (data.direct) {
      const state = data.direct.ok ? `${data.direct.latencyMs}ms` : `不可用（${data.direct.error ?? `HTTP ${data.direct.status}`}）`;
      log.info(`    直连 ${state} ${c.dim(data.direct.url)}`);
    }
    if (data.bestMirror) {
      log.info(`    最快镜像 ${data.bestMirror.latencyMs}ms ${c.dim(data.bestMirror.url)}`);
    }
  }
}

function installOrUpdateAislop(ctx, { upgrade = false, network = null } = {}) {
  const pkg = upgrade ? 'aislop@latest' : 'aislop';
  const npmBin = which('npm');
  if (!npmBin) {
    log.err('未找到 npm，无法安装 aislop');
    return false;
  }
  const registries = orderNpmRegistries({
    network,
    cfgRegistries: [
      ...(Array.isArray(ctx.cfg?.engines?.npmRegistries) ? ctx.cfg.engines.npmRegistries : []),
      ...(Array.isArray(ctx.cfg?.network?.npmRegistries) ? ctx.cfg.network.npmRegistries : []),
    ],
  });
  log.step(`${upgrade ? '更新' : '安装'} aislop（npm i -g ${pkg}）`);
  const attempts = [];
  for (const registry of registries) {
    const res = run(npmBin, ['i', '-g', pkg, '--registry', registry], { timeout: 300_000 });
    if (res.ok) {
      log.ok(`aislop 已就绪（源：${registry}）`);
      return true;
    }
    attempts.push({ registry, error: (res.stderr || res.stdout).trim().split('\n')[0] });
  }
  log.err(`aislop ${upgrade ? '更新' : '安装'}失败（已尝试 ${attempts.length} 个 npm 源）`);
  for (const item of attempts) log.info(`  ${c.dim(`${item.registry} → ${item.error}`)}`);
  return false;
}

function installOrUpdateMidscene(ctx, { upgrade = false, network = null } = {}) {
  let ok = true;
  log.step(`${upgrade ? '更新' : '安装'} Midscene 官方技能库（${MIDSCENE_SKILLS_REPO_URL}）`);
  const synced = syncMidsceneSkills({ cfg: ctx.cfg, network });
  if (synced.ok) {
    log.ok(`技能库已${synced.action === 'updated' ? '更新' : '落盘'}：${synced.dir}（源：${synced.usedUrl}）`);
  } else {
    ok = false;
    log.err(synced.error);
    for (const item of synced.attempts) log.info(`  ${c.dim(`${item.url} → ${item.error}`)}`);
    log.info('提示：运行 `shipgate engines probe` 检查网络，或设置 SHIPGATE_GITHUB_MIRROR 后重试');
  }

  log.step(`${upgrade ? '升级' : '安装'} @midscene/web 与 @midscene/cli`);
  const cli = installMidsceneCli({ cfg: ctx.cfg, network, upgrade });
  if (cli.ok) {
    log.ok(`Midscene CLI 已就绪（源：${cli.registry}）`);
    if (cli.healedPuppeteer) log.ok('已自动修复全局 puppeteer 嵌套冲突');
  } else {
    ok = false;
    log.err(cli.error);
    for (const item of cli.attempts) log.info(`  ${c.dim(`${item.registry} → ${item.error}`)}`);
    log.info('提示：运行 `shipgate engines probe` 检查 npm 网络，或设置 SHIPGATE_NPM_REGISTRY 后重试');
  }
  return ok;
}

function installOrUpdateCbh(ctx, { upgrade = false, network = null } = {}) {
  log.step(`${upgrade ? '更新' : '预装'} Claude-BugHunter 源码（${CBH_REPO_URL}）`);
  const candidates = buildGithubCandidates({ cfgMirrors: ctx.cfg?.engines?.githubMirrors, network });
  log.info(c.dim(`候选源（自动 fallback）：${candidates.join(' → ')}`));

  const synced = syncCbhSource({ cfg: ctx.cfg, network });
  if (!synced.ok) {
    log.err(synced.error);
    for (const item of synced.attempts) log.info(`  ${c.dim(`${item.url} → ${item.error}`)}`);
    log.info('提示：可设置环境变量 SHIPGATE_GITHUB_MIRROR=<镜像前缀> 后重试');
    return false;
  }
  log.ok(`源码已${synced.action === 'updated' ? '更新' : '落盘'}：${synced.dir}（源：${synced.usedUrl}）`);

  log.step(`${upgrade ? '升级' : '安装'} cbh CLI`);
  const cli = installCbhCli(synced.dir, { cfg: ctx.cfg, upgrade, network });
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

  if (action === 'probe') {
    const report = await probeNetworkEnv({ cfg: ctx.cfg });
    if (ctx.flags.json) {
      log.plain(JSON.stringify(report, null, 2));
      return 0;
    }
    printNetworkReport(report);
    return 0;
  }

  if (action === 'status' || action === 'check') {
    const engines = checkEngines(ctx);
    const cbhSource = resolveCbhSource(ctx.cfg);
    const recon = probeReconTools();
    const upstream = await checkCbhUpstream({ cfg: ctx.cfg, force: Boolean(ctx.flags.force) });
    const midsceneSource = resolveMidsceneSource(ctx.cfg);
    const midsceneEnv = {
      node: checkNodeCompatForMidscene(),
      browser: detectBrowserBinary(),
      model: checkMidsceneModelState({ cfg: ctx.cfg, env: process.env }),
      upstream: await checkMidsceneUpstream({ cfg: ctx.cfg, force: Boolean(ctx.flags.force) }),
    };
    return printEngineStatus(ctx, { engines, cbhSource, recon, upstream, midsceneSource, midsceneEnv });
  }

  if (action === 'install' || action === 'update') {
    const upgrade = action === 'update';
    const valid = new Set(['midscene', 'cbh', 'aislop', 'all']);
    if (!valid.has(target)) {
      log.err(`未知引擎目标：${target}（可选：midscene | cbh | aislop | all）`);
      return 2;
    }
    const network = await probeNetworkEnv({ cfg: ctx.cfg });
    log.step(
      `本地网络探测：GitHub=${network.github?.strategy ?? 'offline'} · npm=${network.npm?.strategy ?? 'offline'} · PyPI=${network.pypi?.strategy ?? 'offline'}`,
    );
    let ok = true;
    if (target === 'aislop' || target === 'all') ok = installOrUpdateAislop(ctx, { upgrade, network }) && ok;
    if (target === 'midscene' || target === 'all') ok = installOrUpdateMidscene(ctx, { upgrade, network }) && ok;
    if (target === 'cbh' || target === 'all') ok = installOrUpdateCbh(ctx, { upgrade, network }) && ok;
    return ok ? 0 : 1;
  }

  log.err(`未知子命令：shipgate engines ${action}（可用：probe | status | install | update）`);
  return 2;
}
