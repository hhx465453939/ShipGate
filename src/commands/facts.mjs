import path from 'node:path';
import { c, log } from '../lib/log.mjs';
import { appendLog, factsPath, LIMITS } from '../loop/state.mjs';
import { appendFacts, scanFacts } from '../loop/facts.mjs';

function help() {
  log.plain(`${c.bold('shipgate facts')} — 冷启动事实卡（grep 级符号扫描，不做 tree-sitter）

  shipgate facts scan [path] [--dry-run] [--limit N]

扫描 package.json / README / AGENTS.md / src / bin / scripts / lib，
产出带标签条目（[api] [config] [convention] [entry]），写入 shipgate/FACTS.md（≤${LIMITS.facts}B）。
重复扫描幂等；超限从最早条目开始丢弃并记 facts:trimmed。`);
  return 0;
}

export function factsCommand(ctx) {
  const sub = ctx.args[0] ?? 'scan';
  if (sub !== 'scan') {
    if (sub === 'path') {
      log.plain(factsPath(ctx.cwd));
      return 0;
    }
    return help();
  }

  const root = ctx.args[1] ?? '.';
  const { items, scanned, root: base } = scanFacts({ cwd: ctx.cwd, root });
  const limit = Number.parseInt(ctx.flags.limit ?? '0', 10) || items.length;
  const picked = items.slice(0, limit);

  if (ctx.flags.json) {
    log.plain(JSON.stringify({ root: base, scanned, items: picked }, null, 2));
    return 0;
  }

  const byTag = picked.reduce((acc, item) => {
    acc[item.tag] = (acc[item.tag] ?? 0) + 1;
    return acc;
  }, {});
  const summary = Object.entries(byTag).map(([tag, n]) => `${tag} ${n}`).join(' · ');

  if (ctx.flags['dry-run']) {
    log.plain(picked.map((i) => `- [${i.tag}] ${i.text} (${i.source})`).join('\n') || '（无可提取事实）');
    log.info(c.dim(`dry-run：扫描 ${scanned} 个文件，提取 ${picked.length} 条；${summary}`));
    return 0;
  }

  const result = appendFacts(picked, { cwd: ctx.cwd });
  appendLog(
    { event: 'facts_scan', agent: 'cli', note: `scanned=${scanned} added=${result.added} trimmed=${result.trimmed}` },
    { cwd: ctx.cwd },
  );
  log.ok(`FACTS 已更新：新增 ${result.added} 条（扫描 ${scanned} 个文件；${summary || '无'}）`);
  log.info(c.dim(`${path.relative(ctx.cwd, factsPath(ctx.cwd)) || 'shipgate/FACTS.md'} · ${result.bytes}B / ${LIMITS.facts}B`));
  if (result.trimmed > 0) log.warn(`超出上限，已丢弃最早 ${result.trimmed} 条并标记 facts:trimmed`);
  return 0;
}
