import path from 'node:path';
import { c, log } from '../lib/log.mjs';
import { probeNetworkEnv } from '../lib/network.mjs';
import {
  FRONTEND_KIT_ID,
  FRONTEND_KIT_NAME,
  FRONTEND_LINKS,
  FRONTEND_SOURCE_REPOS,
  resolveFrontendKitSource,
  syncFrontendKit,
} from '../lib/frontend-kit.mjs';

function catalogPayload() {
  return {
    sources: FRONTEND_SOURCE_REPOS.map(({ id, name, repoUrl, license, description }) => ({
      id,
      name,
      repoUrl,
      license,
      description,
    })),
    links: FRONTEND_LINKS,
  };
}

function printStatus(ctx) {
  const source = resolveFrontendKitSource(ctx.cfg);
  if (ctx.flags.json) {
    log.plain(JSON.stringify({ ok: true, kit: FRONTEND_KIT_ID, source, catalog: catalogPayload() }, null, 2));
    return 0;
  }
  log.title(`${FRONTEND_KIT_NAME}（可选）`);
  log.info(`  托管目录：${source.managedDir}`);
  for (const lib of source.libs) {
    if (lib.exists) {
      const head = lib.head ? ` ${c.dim(String(lib.head).slice(0, 10))}` : '';
      const dirty = lib.dirty ? ` ${c.yellow('（有未提交改动）')}` : '';
      log.ok(`${lib.name}（${lib.license}）${head} ${c.dim(lib.dir)}${dirty}`);
    } else {
      log.info(`  ${c.dim(`▲ ${lib.name} 未安装 → shipgate kits install ${lib.id}`)}`);
    }
  }
  log.info(`  开发链接：${source.links.length} 条（GSAP / Aceternity UI / three.js / 灵感与素材站只做链接，不克隆源码）`);
  if (!source.exists) log.info(`  ${c.dim('一键部署全部：shipgate kits install frontend')}`);
  return 0;
}

async function runSync(ctx, targets, { upgrade }) {
  const network = await probeNetworkEnv({ cfg: ctx.cfg });
  log.step(
    `本地网络探测：GitHub=${network.github?.strategy ?? 'offline'} · npm=${network.npm?.strategy ?? 'offline'} · PyPI=${network.pypi?.strategy ?? 'offline'}`,
  );
  const res = syncFrontendKit({ cfg: ctx.cfg, network, targets: targets.length ? targets : 'all' });
  if (res.action === 'unknown-target') {
    for (const error of res.errors) log.err(error);
    return 2;
  }
  if (res.action === 'no-git' || res.action === 'no-target') {
    for (const error of res.errors) log.err(error);
    return 1;
  }
  log.title(`${upgrade ? '更新' : '部署'}${FRONTEND_KIT_NAME}（${res.dir}）`);
  for (const item of res.results) {
    if (item.ok) {
      log.ok(
        `${item.id} ${item.action === 'updated' ? '已更新' : '已就绪'}${item.head ? ` ${c.dim(String(item.head).slice(0, 10))}` : ''}（源：${item.usedUrl}）`,
      );
      continue;
    }
    log.warn(`${item.id} ${item.action}：${item.error}`);
    for (const attempt of item.attempts ?? []) {
      log.info(`  ${c.dim(`${attempt.url} → ${attempt.error}`)}`);
    }
  }
  if (res.ok) {
    log.ok(`INDEX.md 已就绪：${path.join(res.dir, 'INDEX.md')}（${FRONTEND_SOURCE_REPOS.length} 个源码库 + ${FRONTEND_LINKS.length} 条开发链接）`);
  } else {
    log.info(`  网络恢复后重试：shipgate kits ${upgrade ? 'update' : 'install'} frontend`);
  }
  return res.ok ? 0 : 1;
}

export async function kitsCommand(ctx) {
  const action = ctx.args[0] ?? 'status';
  const targets = ctx.args.slice(1);
  if (action === 'status' || action === 'list') return printStatus(ctx);
  if (action === 'install') return runSync(ctx, targets, { upgrade: false });
  if (action === 'update') return runSync(ctx, targets, { upgrade: true });
  log.err(`未知子命令：shipgate kits ${action}（可用：status | install | update）`);
  return 2;
}
