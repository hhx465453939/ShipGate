import fs from 'node:fs';
import path from 'node:path';
import { VERSION, packageRoot } from '../version.mjs';
import { c, log, table } from '../lib/log.mjs';
import { backupOnce, copyTree, earliestBackup, exists, latestBackup, readIfExists, writeText } from '../lib/fsx.mjs';
import { ensureHarnessRecord, harnessRecord, loadManifest, managedHarnesses, saveManifest } from '../lib/state.mjs';
import { allHarnesses, capabilities, detected, getHarness, resolveHarness, selectHarnesses } from '../harness/index.mjs';
import { installAgents, installCommands, installSkills, listSkillNames, pruneSkills, retireLegacyArtifacts, skillsSource, auditSkillRoot, detectFlatSkillDuplicates, skillsBackupDir } from '../lib/skills.mjs';
import { blockVersion, cursorFrontmatter, renderBlock, upsertBlock } from '../inject/render.mjs';
import { gateStatus, installGateBundle, loadPolicy, syncPolicyToHarnesses, detectLegacyGates } from '../lib/gate.mjs';
import { checkEngines, missingEngineHints, reportEngines, resolveAislop } from '../lib/engines.mjs';
import { CBH_REPO_URL, checkCbhUpstream, installCbhCli, resolveCbhSource, syncCbhSource } from '../lib/cbh.mjs';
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
import { probeNetworkEnv } from '../lib/network.mjs';
import { FRONTEND_LINKS, resolveFrontendKitSource, syncFrontendKit } from '../lib/frontend-kit.mjs';
import { ruleFileFindings, runShipGate } from '../gates/ship.mjs';
import { run } from '../lib/exec.mjs';
import { checkLatest, checkedToday, markChecked, selfUpdate } from '../lib/update.mjs';
import { askSelection, printPlan } from './ask.mjs';

function targets(ctx, { includeUndetected = false } = {}) {
  return selectHarnesses({ requested: ctx.flags.harness, cfg: ctx.cfg, includeUndetected });
}

function reportMissing(missing) {
  for (const harness of missing) {
    log.warn(`${harness.label}（${harness.id}）未检测到：${harness.detectPath ?? '无探测路径'}`);
    log.info(`  ${c.dim('已按显式指定预装；不想预装就不要把它写进 --harness')}`);
  }
}

export function injectOne(harness, cfg, { dryRun = false } = {}) {
  if (!harness.injectPath) return { action: 'none' };
  const block = renderBlock({ version: VERSION, min: cfg.quality.min });
  const frontmatter =
    harness.injectPath.endsWith('.mdc') && readIfExists(harness.injectPath) === null ? cursorFrontmatter() : null;
  return upsertBlock(harness.injectPath, block, { dryRun, frontmatter });
}

export function installOne(ctx, harness, manifest) {
  const dryRun = Boolean(ctx.flags['dry-run']);
  const record = ensureHarnessRecord(manifest, harness.id);
  record.version = VERSION;
  record.managed = true;

  // Before installSkills() refreshes the record: the old-location copies only
  // match the recorded hashes while the record still describes them.
  const retired = ctx.flags.prune ? retireLegacyArtifacts(harness, record, { dryRun }) : null;
  const skills = installSkills(harness, record, { dryRun });
  const commands = installCommands(harness, record, { dryRun });
  const agents = installAgents(harness, record, { dryRun });
  const gate = installGateBundle(harness, { dryRun });
  const inject = injectOne(harness, ctx.cfg, { dryRun });
  const ruleFindings = dryRun ? [] : ruleFileFindings(harness);

  if (!dryRun && inject.action !== 'none') {
    record.inject = {
      file: harness.injectPath,
      version: blockVersion(renderBlock({ version: VERSION, min: ctx.cfg.quality.min })),
      updatedAt: new Date().toISOString(),
    };
  }

  const pruned = ctx.flags.prune ? pruneSkills(harness, record, { dryRun }) : [];

  log.step(`${harness.label} (${harness.id})${dryRun ? c.dim(' — dry-run') : ''}`);
  if (retired?.removed.length) {
    log.ok(`  旧落点已停用 ${retired.removed.length} 项${dryRun ? '（dry-run）' : ''}：${retired.removedDirs.join('、') || harness.legacyPaths.map((item) => item.dir).join('、')}`);
  }
  if (retired?.kept.length) {
    log.warn(`  旧落点里有 ${retired.kept.length} 项 manifest 没记、被改过或形状不对，没动：${retired.kept.map((item) => item.name).join('、')}`);
  }
  if (skills.installed.length) log.ok(`  skills ${skills.installed.length} 个（共 ${listSkillNames().length} 个可分发）`);
  else if (!harness.skillsPath) log.info(`  ${c.dim('skills 跳过：harness 无 skills 目录')}`);
  if (skills.skipped.length) log.info(`  ${c.dim(`skills 无变化 ${skills.skipped.length} 个（hash 一致）`)}`);
  if (commands.installed.length) log.ok(`  commands ${commands.installed.length} 个`);
  if (commands.overwritten?.length) {
    log.warn(`  commands 覆盖了你原有的 ${commands.overwritten.length} 个同名文件（已备份 *.shipgate-bak.*）：${commands.overwritten.slice(0, 5).join(', ')}${commands.overwritten.length > 5 ? ' …' : ''}`);
  }
  if (commands.skippedReason) log.info(`  ${c.dim(`commands 跳过：${commands.skippedReason}`)}`);
  if (agents.installed.length) log.ok(`  agents ${agents.installed.length} 个`);
  if (agents.overwritten?.length) {
    log.warn(`  agents 覆盖了你原有的 ${agents.overwritten.length} 个同名文件（已备份）：${agents.overwritten.join(', ')}`);
  }
  if (agents.skippedReason) log.info(`  ${c.dim(`agents 跳过：${agents.skippedReason}`)}`);
  if (harness.gateDest) log.ok(`  硬门控 → ${harness.gateDest}（${gate.kind} 适配，policy 已合并）`);
  if (inject.action !== 'none') log.ok(`  注入 → ${harness.injectPath} [${inject.action}]`);
  for (const finding of ruleFindings) {
    log.warn(`  ${finding.message}`);
    log.info(`  ${c.dim(`处理：${finding.remedy}`)}`);
  }
  for (const name of pruned) log.info(`  ${c.dim(`已清理旧 skill ${name}`)}`);
}

const PI_EXTENSIONS = {
  'goal-mode': 'goal-mode.ts',
  'auto-continue': 'auto-continue.ts',
};

/**
 * Opt-in continuation extensions for pi. Deliberately outside the default
 * install path: they change how long an agent keeps running, which is a runtime
 * policy the operator must ask for, not something a skill pack turns on.
 */
function installPiExtension(ctx, name, { dryRun }) {
  const pi = resolveHarness(getHarness('pi', ctx.cfg));
  if (!detected(pi)) {
    log.warn(`--with-${name}：未探测到 pi（${pi.detectPath ?? '无探测路径'}），跳过`);
    return { action: 'skipped' };
  }
  const src = path.join(packageRoot(), 'assets', 'pi-extensions', PI_EXTENSIONS[name]);
  if (!exists(src)) {
    log.err(`续跑扩展源码缺失：${src}`);
    return { action: 'missing-source' };
  }
  const destDir = path.join(pi.detectPath, 'agent', 'extensions');
  const dest = path.join(destDir, PI_EXTENSIONS[name]);
  if (exists(dest)) {
    if (!dryRun) backupOnce(dest);
    log.warn(`${dest} 已存在，已备份为 *.shipgate-bak.* 后覆盖`);
  }
  if (!dryRun) {
    fs.mkdirSync(destDir, { recursive: true });
    fs.copyFileSync(src, dest);
  }
  log.ok(`续跑扩展 → ${dest}${dryRun ? '（dry-run，不写盘）' : ''}`);
  return { action: dryRun ? 'would-install' : 'installed', dest };
}

/**
 * Report-only: gate artefacts left by agent-config-bridge would load alongside
 * ShipGate's bundle. Never deleted automatically — the operator gets the exact
 * command and decides.
 */
function moveIntoDirCommand(from, dir) {
  return process.platform === 'win32'
    ? `New-Item -ItemType Directory -Force "${dir}" | Out-Null; Move-Item "${from}" "${dir}"`
    : `mkdir -p "${dir}" && mv "${from}" "${dir}"`;
}

/**
 * Report-only: gate artefacts left by agent-config-bridge would load alongside
 * ShipGate's bundle. Never deleted automatically — the operator gets the exact
 * command and decides.
 */
export function reportLegacyGates(home) {
  const legacy = detectLegacyGates(home ? { home } : {});
  const findings = [];
  if (legacy.bridgePiGate && legacy.shipGatePi) {
    // pi auto-discovers every subdirectory with index.js under extensions/.
    // Renaming to "*.disabled" *inside* that folder still loads it, so the only
    // correct instruction moves it to a sibling directory pi never scans.
    const quarantineDir = path.join(path.dirname(path.dirname(legacy.bridgePiGate)), 'extensions-disabled');
    findings.push({
      code: 'LEGACY_GATE_DUPLICATE',
      level: 'warn',
      message: `pi 同时存在两份门控：${legacy.bridgePiGate}（bridge）与 ${legacy.shipGatePi}（ShipGate）`,
      command: moveIntoDirCommand(legacy.bridgePiGate, quarantineDir),
    });
  }
  if (legacy.legacyOverride) {
    // Not a "second truth": the live gate reads ShipGate's override file and
    // drops `destructive_mode` from ANY override, so the mode written here
    // cannot decide behaviour whichever order things load in. Clutter to
    // delete, therefore info — and the old advice (rename to `.disabled`) was
    // useless precisely because the file kept being read.
    findings.push({
      code: 'LEGACY_OVERRIDE_FILE',
      level: 'info',
      message: `旧 override 文件已停读：${legacy.legacyOverride}（其中的 destructive_mode=${legacy.legacyOverrideMode} 已不生效；grants 与受保护目录由 ~/.config/shipgate/machine-override.json 承接）。可删除。`,
      command:
        process.platform === 'win32'
          ? `Remove-Item "${legacy.legacyOverride}"`
          : `rm -f "${legacy.legacyOverride}"`,
    });
  }
  if (legacy.dshMounted.length > 0 && !legacy.dshMounted.includes('enforce-rules')) {
    findings.push({
      code: 'DSH_GATE_MISMOUNT',
      level: 'warn',
      message: `dsh 挂载的是 ${legacy.dshMounted.join(', ')}，不是 ShipGate 的 enforce-rules`,
      command: null,
    });
  }
  return findings;
}

/** One cell of doctor's table: what the injected rule file currently holds. */
function injectCell(harness) {
  if (!harness.injectPath) return '-';
  if (!exists(harness.injectPath)) return 'missing';
  const version = blockVersion(readIfExists(harness.injectPath) ?? '') ?? 'no-block';
  return ruleFileFindings(harness).length > 0 ? `${version}(超限)` : version;
}

/**
 * Report-only: locations an earlier ShipGate wrote to that the agent no longer
 * reads. `install --prune` retires them; doctor only says what is there and
 * what would be left alone.
 */
function reportLegacyLocations(manifest, harnesses) {
  const findings = [];
  for (const harness of harnesses.filter((h) => h.legacyPaths?.length > 0 && detected(h))) {
    const dirs = harness.legacyPaths.map((item) => item.dir).filter(exists);
    if (dirs.length === 0) continue;
    const scan = retireLegacyArtifacts(harness, harnessRecord(manifest, harness.id) ?? {}, { dryRun: true });
    findings.push({
      message: `${harness.label}（${harness.id}）的过时落点还在（agent 不读这里）：${dirs.join('、')}；其中 ${scan.removed.length} 项可停用 → shipgate install --prune`,
      kept:
        scan.kept.length > 0
          ? `${scan.kept.length} 项不是 ShipGate 现在分发的那一份，没动：${scan.kept.map((item) => `${item.name}（${item.reason}）`).join('、')}`
          : null,
    });
  }
  return findings;
}

export const AISLOP_CLI_HOOK_HARNESSES = ['claude', 'codex', 'cursor', 'gemini', 'pi'];
export const AISLOP_PROJECT_ONLY_HOOKS = ['antigravity'];

/**
 * Install ShipGate's bundled dsh aislop-hook extension (dsh is isomorphic to pi
 * on `tools/result`, but upstream aislop does not ship a dsh extension).
 */
export function installDshAislopHook(dshHarness, { dryRun = false } = {}) {
  const src = path.join(packageRoot(), 'assets', 'dsh-extensions', 'aislop-hook');
  if (!exists(src)) return { ok: false, action: 'missing-source', src };
  const baseDir = dshHarness.detectPath ?? path.dirname(path.dirname(dshHarness.gateDest ?? ''));
  if (!baseDir) return { ok: false, action: 'no-dest' };
  const dest = path.join(baseDir, 'extensions', 'aislop-hook');
  if (!dryRun) copyTree(src, dest);
  return { ok: true, action: dryRun ? 'would-install' : 'installed', dest };
}

/**
 * Per-edit quality hook is opt-in: it runs aislop on every edit, which is a
 * real cost on a small machine. `--hooks` asks for it explicitly instead of
 * silently wiring a hook into the user's agent.
 */
export function installAislopHooks(ctx, harnesses, { dryRun = false, runFn = run } = {}) {
  const bin = resolveAislop(ctx.cwd);
  if (!bin) {
    log.warn('aislop 未安装，跳过 --hooks（先 npm i -g aislop）');
    return { installed: [], failed: [] };
  }
  const supportedCli = harnesses.map((h) => h.id).filter((id) => AISLOP_CLI_HOOK_HARNESSES.includes(id));
  const projectOnly = harnesses.map((h) => h.id).filter((id) => AISLOP_PROJECT_ONLY_HOOKS.includes(id));
  const dshHarness = harnesses.find((h) => h.id === 'dsh') ?? null;
  if (supportedCli.length === 0 && !dshHarness && projectOnly.length === 0) {
    log.warn('--hooks：所选 harness 不支持 per-edit 钩子');
    return { installed: [], failed: [] };
  }
  log.title('per-edit quality 钩子');
  const installed = [];
  const failed = [];
  for (const id of supportedCli) {
    if (dryRun) {
      log.ok(`${id} 钩子（dry-run：aislop hook install --${id}）`);
      installed.push(id);
      continue;
    }
    const result = runFn(bin, ['hook', 'install', `--${id}`], { timeout: 120_000 });
    if (result.ok) {
      log.ok(`${id} 钩子已安装`);
      installed.push(id);
    } else {
      log.warn(`${id} 钩子安装失败：${(result.stderr || result.stdout).split('\n')[0]}`);
      failed.push(id);
    }
  }
  for (const id of projectOnly) {
    log.info(c.dim(`${id}：aislop 仅支持项目级规则（写 .agents/rules/），为避免污染当前目录未自动写入；需要时在目标仓库跑 aislop hook install --${id}`));
  }
  if (dshHarness) {
    const res = installDshAislopHook(dshHarness, { dryRun });
    if (res.ok) {
      log.ok(`dsh aislop 钩子扩展 → ${res.dest}${dryRun ? '（dry-run）' : ''}`);
      log.info(c.dim('  在 ~/.dsh/profiles/<profile>/cordis.patch.yml 挂载：id: aislop-hook, name: "../../extensions/aislop-hook/index.js"'));
      installed.push('dsh');
    } else {
      log.warn(`dsh aislop 钩子安装失败（${res.action}）`);
      failed.push('dsh');
    }
  }
  return { installed, failed };
}

export async function printUpdateHint() {
  if (checkedToday()) return;
  const result = await checkLatest();
  markChecked();
  if (result.ok && result.outdated) {
    log.warn(`ShipGate 有新版本 ${result.latest}（当前 ${VERSION}）→ 运行 \`shipgate update\``);
  }
}

export async function doctor(ctx) {
  const manifest = loadManifest();
  const harnesses = allHarnesses(ctx.cfg).map(resolveHarness);
  const engines = checkEngines(ctx);
  const midsceneSource = resolveMidsceneSource(ctx.cfg);
  const midsceneEnv = {
    node: checkNodeCompatForMidscene(),
    browser: detectBrowserBinary(),
    model: checkMidsceneModelState({ cfg: ctx.cfg, env: process.env }),
  };
  const frontendKit = resolveFrontendKitSource(ctx.cfg);
  const rows = [];

  for (const harness of harnesses) {
    const record = harnessRecord(manifest, harness.id) ?? {};
    const caps = capabilities(harness);
    const status = caps.gate ? gateStatus(harness) : null;
    rows.push([
      harness.id,
      detected(harness) ? 'yes' : 'no',
      caps.skills ? `${Object.keys(record.skills ?? {}).length}/${listSkillNames().length}` : '-',
      `${Object.keys(record.commands ?? {}).length}${caps.commands ? '' : '(-)'}`,
      `${Object.keys(record.agents ?? {}).length}${caps.agents ? '' : '(-)'}`,
      injectCell(harness),
      status ? (status.installed ? `on(${status.mode})` : 'missing') : '-',
    ]);
  }

  if (ctx.flags.json) {
    log.plain(
      JSON.stringify(
        { version: VERSION, node: process.version, skillCount: listSkillNames().length, harnesses: rows, engines, midsceneSource, midsceneEnv, frontendKit },
        null,
        2,
      ),
    );
    return 0;
  }

  log.title(`ShipGate ${VERSION}  ·  node ${process.version}  ·  可分发 skill ${listSkillNames().length} 个`);
  log.plain(table(rows, ['harness', 'found', 'skills', 'cmds', 'agents', 'inject', 'gate']));

  log.title('引擎');
  reportEngines(engines);
  log.info(`Midscene 上游：${MIDSCENE_REPO_URL} · 官方技能库：${MIDSCENE_SKILLS_REPO_URL}`);
  if (midsceneSource.exists) {
    log.ok(`midscene-skills ${midsceneSource.skillCount} 个技能 ${c.dim(midsceneSource.skillsDir ?? midsceneSource.managedDir)}`);
  } else {
    log.warn(`midscene-skills 未预装 → shipgate engines install midscene ${c.dim(`(目标：${midsceneSource.managedDir})`)}`);
  }
  if (midsceneEnv.node.ok) {
    log.info(`Node ${midsceneEnv.node.version} 兼容 Midscene（${midsceneEnv.node.required}）`);
  } else {
    log.warn(`Node ${midsceneEnv.node.version} 不满足 Midscene 要求（${midsceneEnv.node.required}）`);
  }
  if (midsceneEnv.browser.found) {
    log.info(`本机浏览器：${midsceneEnv.browser.path}（${midsceneEnv.browser.kind}）`);
  } else {
    log.warn('未探测到本机 Chrome / Chromium / Edge（Midscene 安装时会回退下载 Chromium 或使用镜像）');
  }
  const modelState = midsceneEnv.model;
  if (modelState.mode === 'env') {
    log.ok('Midscene 模型配置：已通过 MIDSCENE_MODEL_* 显式配置');
  } else if (modelState.mode === 'bridge' && modelState.bridge) {
    const bridge = modelState.bridge;
    const family = bridge.modelFamily ?? 'openai-compat';
    log.ok(
      `Midscene 模型配置：自动桥接自 ${bridge.source}（model=${bridge.modelName}，family=${family}）→ 用 shipgate midscene <cmd> 免配置直调`,
    );
    if (bridge.visionCapable === false) {
      log.warn('当前桥接模型未声明图像输入，视觉断言可能不可用；请换用支持图像的模型或显式配置 MIDSCENE_MODEL_*');
    }
  } else {
    log.warn(
      `Midscene 模型配置：未检测到 MIDSCENE_MODEL_* 或本地智能体模型网关（缺失：${(modelState.missing ?? []).join(', ')}；详见 shipgate-midscene skill）`,
    );
  }
  const midsceneUpstream = await checkMidsceneUpstream({ cfg: ctx.cfg });
  if (midsceneUpstream?.ok && midsceneUpstream.outdated) {
    log.warn(
      `Midscene 技能库上游有新提交（${midsceneUpstream.localHead?.slice(0, 8) ?? 'none'} → ${midsceneUpstream.remoteHead?.slice(0, 8)}）→ shipgate engines update midscene`,
    );
  } else if (midsceneUpstream?.ok) {
    log.ok('Midscene 技能库上游：已是最新');
  }
  const cbhSource = resolveCbhSource(ctx.cfg);
  const cbhUpstream = await checkCbhUpstream({ cfg: ctx.cfg });
  if (cbhSource.exists) {
    log.ok(`Claude-BugHunter 源码 ${cbhSource.skillCount} 个 skill ${c.dim(cbhSource.sourceDir)}`);
  } else {
    log.warn(`Claude-BugHunter 源码未预装 → shipgate engines install cbh ${c.dim(`(${CBH_REPO_URL})`)}`);
  }
  if (cbhUpstream?.ok && cbhUpstream.outdated) {
    log.warn(
      `Claude-BugHunter 上游有更新（${cbhUpstream.localHead?.slice(0, 8)} → ${cbhUpstream.remoteHead?.slice(0, 8)}）→ shipgate engines update cbh`,
    );
  }
  const py = engines.pythonEngine;
  if (py?.broken) {
    log.warn('AISLOP_PYTHON_ENGINE_UNUSABLE：aislop 自带的 Python 引擎与本机 GLIBC 不兼容');
    log.info(`  ${c.dim(`路径 ${py.path}（需要 GLIBC ≥ 2.34，本机 ${py.glibc}）`)}`);
    log.info(`  ${c.dim('它会让 ruff 输出为空，quality 闸因此报“引擎错误”——那是环境问题，不是代码问题')}`);
    log.info(`  chmod a-x "${py.path}"   ${c.dim('# 去掉可执行位，aislop 回退到 PATH 上的 ruff')}`);
  }
  if (frontendKit.exists) {
    log.ok(`前端参考库（可选）${frontendKit.libCount}/${frontendKit.libs.length} 个源码库 ${c.dim(frontendKit.managedDir)}`);
  } else {
    log.info(`  ${c.dim('前端参考库（可选）未安装 → shipgate kits install frontend')}`);
  }

  const nodeMajor = Number.parseInt(process.version.slice(1), 10);
  if (nodeMajor < 20) log.err(`node ${process.version} 低于最低要求 20`);

  const policy = loadPolicy();
  log.title('硬门控策略');
  log.plain(`${policy.config.destructive_mode} · 受保护工作区 ${policy.config.protected_worktrees.length} 条`);
  // 只把真正装了的算“硬拦截”；声明了 gate 但本机未装的 harness 单独列出，
  // 否则未安装的 dsh 也会被误报成受硬门控保护。
  const gated = harnesses.filter((h) => h.gateDest && detected(h) && gateStatus(h).installed).map((h) => h.id);
  const gatedNotInstalled = harnesses.filter((h) => h.gateDest && (!detected(h) || !gateStatus(h).installed)).map((h) => h.id);
  const soft = harnesses.filter((h) => !h.gateDest && detected(h)).map((h) => h.id);
  if (gated.length) log.info(`  ${c.yellow('硬拦截')}：${gated.join(', ')}`);
  if (gatedNotInstalled.length) log.info(`  ${c.dim(`支持硬门控但未安装：${gatedNotInstalled.join(', ')}`)}`);
  if (soft.length) log.info(`  ${c.dim(`软约束：${soft.join(', ')}（skills + 注入，无进程级拦截）`)}`);

  // Skill roots are shared, not per-harness: pi and dsh both read
  // ~/.agents/skills, which is a link to ~/.claude/skills. Dedupe by real path
  // so the same defect is reported once, with every sharer named.
  const roots = new Map();
  for (const harness of harnesses) {
    if (!harness.skillsPath || !fs.existsSync(harness.skillsPath)) continue;
    const real = fs.realpathSync(harness.skillsPath);
    const entry = roots.get(real) ?? { dir: real, shared: [] };
    entry.shared.push(harness.id);
    roots.set(real, entry);
  }
  const hygiene = [];
  for (const { dir, shared } of roots.values()) {
    const audit = auditSkillRoot(dir);
    const flat = detectFlatSkillDuplicates(dir);
    if (!flat.length && !audit.strayDirs.length && !audit.collisions.length && !audit.invalidNames.length && !audit.longDescriptions.length) {
      continue;
    }
    hygiene.push({ dir, shared, audit, flat });
  }
  if (hygiene.length) {
    log.title('skill 根卫生（只报告，不自动移）');
    for (const { dir, shared, audit, flat } of hygiene) {
      log.info(`  ${dir}${shared.length > 1 ? `（被 ${shared.join(', ')} 共用，同一份）` : ''}`);
      // Flat `<name>.md` next to `<name>/SKILL.md` declares the same skill twice.
      if (flat.length) {
        log.warn(`    FLAT_SKILL_DUPLICATE：${flat.length} 个扁平 .md 与同名目录并存`);
        log.info(`      同名：${flat.slice(0, 8).join(', ')}${flat.length > 8 ? ' …' : ''}`);
        const backup = skillsBackupDir('skills-flat');
        const names = flat.map((n) => (process.platform === 'win32' ? `'${n}'` : n)).join(', ');
        if (process.platform === 'win32') {
          log.info(`      ${c.dim(`New-Item -ItemType Directory -Force "${backup}" | Out-Null`)}`);
          log.info(
            `      ${c.dim(`Get-ChildItem "${dir}" -Filter *.md | Where-Object { $_.BaseName -in @(${names}) } | Move-Item -Destination "${backup}"`)}`,
          );
        } else {
          log.info(`      ${c.dim(`mkdir -p "${backup}" && mv "${dir}"/{${names}}.md "${backup}"/`)}`);
        }
      }
      for (const stray of audit.strayDirs) {
        log.warn(`    SKILL_STRAY_DIR：${stray.dir} 有 ${stray.mdCount} 个 .md 但没有 SKILL.md`);
        log.info(`      ${c.dim('一旦这个目录被当成 skill path 传入，其中的 .md 就会变成以目录名命名的 skill')}`);
        log.info(`      ${c.dim(moveIntoDirCommand(stray.dir, skillsBackupDir('skills-stray')))}`);
      }
      for (const item of audit.collisions) {
        log.warn(`    SKILL_NAME_COLLISION："${item.name}" 被 ${item.losers.length + 1} 个文件声明`);
        log.info(`      生效：${item.winner}`);
        for (const loser of item.losers) log.info(`      ${c.dim(`被跳过：${loser}`)}`);
      }
      for (const item of audit.invalidNames) {
        log.warn(`    SKILL_INVALID_NAME：${item.name}（${item.file}）`);
        log.info(`      ${c.dim(item.messages.join('；'))}`);
      }
      for (const item of audit.longDescriptions) {
        log.warn(`    SKILL_DESCRIPTION_TOO_LONG：${item.file} 的 description 有 ${item.length} 字符`);
        log.info(`      ${c.dim(`上限 ${1024}；在源 skill 里压短，不要改已分发副本`)}`);
      }
    }
  }

  const legacy = reportLegacyGates();
  if (legacy.length > 0) {
    log.title('遗留门控（只报告，不自动删）');
    for (const item of legacy) {
      const line = `  ${item.code}：${item.message}`;
      if (item.level === 'info') log.info(line);
      else log.warn(line);
      if (item.command) log.info(`    ${c.dim(`停用命令：${item.command}`)}`);
    }
  }

  const staleLocations = reportLegacyLocations(manifest, harnesses);
  if (staleLocations.length > 0) {
    log.title('过时落点（agent 不读；带 --prune 才停用）');
    for (const item of staleLocations) {
      log.warn(`  ${item.message}`);
      if (item.kept) log.warn(`    ${c.dim(item.kept)}`);
    }
  }

  const ship = runShipGate({ harnesses: managedHarnesses(harnesses, manifest), manifest, skillsSource: skillsSource() });
  log.title('产物一致性');
  log.plain(`${ship.ok ? c.green('✔') : c.red('✖')} ${ship.summary}`);
  for (const finding of ship.findings.slice(0, 10)) {
    log.info(`  ${c.dim(`${finding.harness ?? ''} ${finding.message}`)}`);
    if (finding.remedy) log.info(`  ${c.dim(`处理：${finding.remedy}`)}`);
  }

  // A health check that prints ✖ and exits 0 is a decoration, not a gate.
  return ship.ok ? 0 : 1;
}

async function deployMidscene(ctx, getNetwork) {
  const engines = checkEngines(ctx);
  const source = resolveMidsceneSource(ctx.cfg);
  const midscene = engines.midscene;
  if (midscene?.webBin && midscene?.cliBin && source.exists) {
    log.ok(`Midscene 必选引擎已就绪：${source.skillCount} 个官方技能，midscene-web / midscene CLI 均在 PATH`);
    return true;
  }
  log.step('部署 Midscene 必选引擎（官方技能库 + @midscene/web & @midscene/cli）');
  const network = await getNetwork();
  let ok = true;
  if (!source.exists) {
    const synced = syncMidsceneSkills({ cfg: ctx.cfg, network });
    if (synced.ok) {
      log.ok(`midscene-skills 已就绪：${synced.dir}（源：${synced.usedUrl}）`);
    } else {
      ok = false;
      log.warn(`Midscene 技能库部署未完成：${synced.error}`);
      for (const item of synced.attempts) log.info(`  ${c.dim(`${item.url} → ${item.error}`)}`);
    }
  }
  if (!(midscene?.webBin && midscene?.cliBin)) {
    const cli = installMidsceneCli({ cfg: ctx.cfg, network });
    if (cli.ok) {
      log.ok(`Midscene CLI 已就绪（源：${cli.registry}）`);
      if (cli.healedPuppeteer) log.ok('已自动修复全局 puppeteer 嵌套冲突');
    } else {
      ok = false;
      log.warn(`Midscene CLI 部署未完成：${cli.error}`);
      for (const item of cli.attempts) log.info(`  ${c.dim(`${item.registry} → ${item.error}`)}`);
    }
  }
  if (!ok) {
    log.warn('Midscene 必选引擎尚未完整部署（不影响本次 harness 分发）；网络恢复后运行 `shipgate engines install midscene` 补齐');
  }
  return ok;
}

export async function install(ctx) {
  const dryRun = Boolean(ctx.flags['dry-run']);
  // goal-mode and auto-continue both drive the turn boundary; enabling both
  // would make the agent fight itself over when to continue.
  if (ctx.flags['with-goal-mode'] && ctx.flags['with-auto-continue']) {
    log.err('--with-goal-mode 与 --with-auto-continue 互斥：二选一');
    return 2;
  }
  const allDetected = allHarnesses(ctx.cfg).map(resolveHarness).filter(detected);
  let selected = [];
  let missing = [];

  if (ctx.flags.ask && !ctx.flags.harness && !ctx.flags.yes) {
    if (allDetected.length === 0) {
      log.err('没有探测到任何 harness（检查 ~/.claude / ~/.pi / ~/.codex 等目录）');
      return 3;
    }
    printPlan(allDetected, ctx.cfg);
    const answer = await askSelection(allDetected);
    if (answer.note) log.info(c.dim(answer.note));
    if (answer.selected.length === 0) {
      log.warn('未选择任何 harness，已取消');
      return 0;
    }
    selected = answer.selected;
  } else {
    const picked = targets(ctx, { includeUndetected: true });
    selected = picked.selected;
    missing = picked.missing;
    reportMissing(missing);
    if (ctx.flags.yes) log.info(c.dim(`--yes：不需要交互，按选定的 harness 执行（${selected.map((h) => h.id).join(', ')}）`));
    if (selected.length > 0) printPlan(selected, ctx.cfg);
  }

  if (selected.length === 0) {
    log.err('没有可安装的 harness（用 --harness 指定，或检查 ~/.claude ~/.pi 等目录）');
    return 3;
  }

  const manifest = loadManifest();
  log.title(`安装到 ${selected.length} 个 harness${dryRun ? '（dry-run，不写盘）' : ''}`);
  for (const harness of selected) installOne(ctx, harness, manifest);

  if (!dryRun) {
    saveManifest(manifest);
    const gated = selected.filter((h) => h.gateDest).map(resolveHarness);
    if (gated.length > 0) {
      const touched = syncPolicyToHarnesses(gated, { dryRun: false });
      for (const item of touched) log.ok(`policy 同步 → ${item.harness}（${item.mode} / ${item.protected} 条受保护）`);
    }
  }

  const engines = checkEngines(ctx);
  log.title('引擎');
  const missingEngines = missingEngineHints(engines);
  reportEngines(engines, { withPath: false });
  if (missingEngines.length === 0 && !dryRun) {
    log.info(c.dim('提示：per-edit quality 钩子需显式启用 → shipgate install --hooks（覆盖 claude/codex/cursor/gemini/pi/antigravity/dsh）'));
  }

  if (ctx.flags.hooks) installAislopHooks(ctx, selected, { dryRun });

  const skipMidscene = Boolean(ctx.flags['skip-midscene'] || process.env.SHIPGATE_SKIP_MIDSCENE === '1');
  let network = null;
  const getNetwork = async () => {
    if (!network) {
      network = await probeNetworkEnv({ cfg: ctx.cfg });
      log.step(
        `本地网络探测：GitHub=${network.github?.strategy ?? 'offline'} · npm=${network.npm?.strategy ?? 'offline'} · PyPI=${network.pypi?.strategy ?? 'offline'}`,
      );
    }
    return network;
  };

  if (skipMidscene) {
    log.info(c.dim('已跳过 Midscene 必选引擎部署（--skip-midscene / SHIPGATE_SKIP_MIDSCENE=1）'));
  } else if (dryRun) {
    log.step(
      'Midscene 必选引擎部署计划（dry-run）：先 `shipgate engines probe` 探测本地网络，再克隆官方技能库 web-infra-dev/midscene-skills 并全局安装 @midscene/web 与 @midscene/cli',
    );
  } else {
    await deployMidscene(ctx, getNetwork);
  }

  if (ctx.flags['with-frontend-kit']) {
    if (dryRun) {
      log.info(
        c.dim('--with-frontend-kit（dry-run）：将按 MIT 白名单把前端参考库浅克隆到 ~/.config/shipgate/kits/frontend 并生成 INDEX.md（素材/受限资源只做开发链接）'),
      );
    } else {
      log.step('部署可选前端参考库（MIT 白名单浅克隆 + INDEX.md）');
      const net = await getNetwork();
      const kit = syncFrontendKit({ cfg: ctx.cfg, network: net });
      if (kit.ok) {
        log.ok(`前端参考库已就绪：${kit.dir}（${kit.results.length} 个源码库 + ${FRONTEND_LINKS.length} 条开发链接）`);
      } else {
        log.warn(`前端参考库部署未完成：${(kit.errors ?? []).join('；')}`);
        log.info('  网络恢复后重试：shipgate kits install frontend');
      }
    }
  }

  if (ctx.flags['with-cbh']) {
    if (dryRun) {
      log.info(c.dim(`--with-cbh（dry-run）：将预装 Claude-BugHunter 源码与 cbh CLI（含国内 GitHub 镜像 fallback）`));
    } else {
      log.step('预装 Claude-BugHunter 源码与 cbh CLI');
      const net = await getNetwork();
      const synced = syncCbhSource({ cfg: ctx.cfg, network: net });
      if (!synced.ok) {
        log.warn(`Claude-BugHunter 源码预装失败：${synced.error}`);
      } else {
        log.ok(`源码已就绪：${synced.dir}（源：${synced.usedUrl}）`);
        const cli = installCbhCli(synced.dir, { cfg: ctx.cfg, network: net });
        if (cli.ok) log.ok(`cbh CLI 已就绪（${cli.method}）`);
        else log.warn(`cbh CLI 安装失败：${cli.error}`);
      }
    }
  }

  if (ctx.flags['with-goal-mode']) installPiExtension(ctx, 'goal-mode', { dryRun });
  if (ctx.flags['with-auto-continue']) installPiExtension(ctx, 'auto-continue', { dryRun });

  const legacyFindings = reportLegacyGates();
  if (legacyFindings.length > 0) {
    log.title('遗留门控提醒（不自动删）');
    for (const item of legacyFindings) {
      log.warn(`  ${item.code}：${item.message}`);
      if (item.command) log.info(`    ${c.dim(`停用命令：${item.command}`)}`);
    }
  }

  if (!dryRun) await maybeAutoUpdate(ctx);
  else log.info(c.dim('dry-run 结束；去掉 --dry-run 才会写盘'));
  return 0;
}

export async function maybeAutoUpdate(ctx) {
  if (!ctx.cfg.update?.autoUpdate) return;
  const result = await checkLatest();
  markChecked();
  if (!result.ok || !result.outdated) return;
  log.step(`检测到新版本 ${result.latest}，自动更新中`);
  const updated = selfUpdate();
  if (!updated.ok) {
    log.warn(`自动更新失败（不影响当前部署）：${updated.stderr.split('\n')[0]}`);
    return;
  }
  log.ok('已更新；重装 skills / commands / agents 与注入区块');
  const manifest = loadManifest();
  for (const harness of allHarnesses(ctx.cfg).map(resolveHarness).filter(detected)) installOne(ctx, harness, manifest);
  saveManifest(manifest);
}

export async function inject(ctx) {
  const { selected, missing } = targets(ctx, { includeUndetected: true });
  reportMissing(missing);
  log.title('重渲染注入区块');
  for (const harness of selected) {
    const result = injectOne(harness, ctx.cfg, { dryRun: Boolean(ctx.flags['dry-run']) });
    if (result.action === 'none') log.info(c.dim(`${harness.id}: 无注入文件，跳过`));
    else log.ok(`${harness.id} → ${harness.injectPath} [${result.action}]`);
  }
  return 0;
}

export function status(ctx) {
  const manifest = loadManifest();
  const harnesses = allHarnesses(ctx.cfg).map(resolveHarness);
  const managed = managedHarnesses(harnesses, manifest);
  // --strict turns the read-only view into the ship gate's verdict, so CI can
  // fail on drift. Without it the command stays a plain status table.
  const ship = ctx.flags.strict ? runShipGate({ harnesses: managed, manifest, skillsSource: skillsSource() }) : null;
  const rows = harnesses.map((harness) => {
    const record = harnessRecord(manifest, harness.id);
    const gate = harness.gateDest ? gateStatus(harness) : null;
    return [
      harness.id,
      record?.managed ? 'managed' : record ? 'installed' : '-',
      String(Object.keys(record?.skills ?? {}).length),
      String(Object.keys(record?.commands ?? {}).length),
      String(Object.keys(record?.agents ?? {}).length),
      record?.inject?.version ?? '-',
      record?.version ?? '-',
      gate ? (gate.installed ? gate.mode : 'missing') : '-',
    ];
  });

  if (ctx.flags.json) {
    const payload = ship ? { version: VERSION, manifest, rows, ship: { ok: ship.ok, findings: ship.findings } } : { version: VERSION, manifest, rows };
    log.plain(JSON.stringify(payload, null, 2));
    return ship && !ship.ok ? 1 : 0;
  }
  log.title('ShipGate 受管状态');
  log.plain(table(rows, ['harness', 'state', 'skills', 'cmds', 'agents', 'inject', 'version', 'gate']));
  if (!ship) return 0;
  log.title('产物一致性');
  log.plain(ship.ok ? `${c.green('✔')} ${ship.summary}` : `${c.red('✖')} ${ship.summary}`);
  // A pass with reminders must still show them: a rule file past an agent's read
  // limit is invisible in a green table.
  for (const finding of ship.findings) {
    log.warn(`  ${finding.harness ?? ''} ${finding.message}`.trim());
    if (finding.remedy) log.info(`  ${c.dim(`处理：${finding.remedy}`)}`);
  }
  return ship.ok ? 0 : 1;
}

function pickIds(ctx) {
  const raw = ctx.flags.harness ?? ctx.args[0] ?? '';
  return String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function adopt(ctx) {
  const ids = pickIds(ctx);
  if (ids.length === 0) {
    log.err('用法：shipgate adopt <harness>');
    return 2;
  }
  const manifest = loadManifest();
  for (const id of ids) {
    const harness = resolveHarness(getHarness(id, ctx.cfg));
    if (harness.injectPath) backupOnce(harness.injectPath);
    ensureHarnessRecord(manifest, id).managed = true;
    log.ok(`${id} 已纳入 ShipGate 受管`);
  }
  saveManifest(manifest);
  return 0;
}

export function revoke(ctx) {
  const ids = pickIds(ctx);
  if (ids.length === 0) {
    log.err('用法：shipgate revoke <harness>');
    return 2;
  }
  const manifest = loadManifest();
  for (const id of ids) {
    const harness = resolveHarness(getHarness(id, ctx.cfg));
    // revoke 要回到 ShipGate 动手之前那个版本：只有最早的备份是干净的，
    // 用最新备份会把上一版注入区块装回去，等于没撤。
    const backup = harness.injectPath ? earliestBackup(harness.injectPath) : null;
    if (backup) {
      writeText(harness.injectPath, readIfExists(backup) ?? '');
      log.ok(`${id} 注入文件已恢复为最初版本：${path.basename(backup)}`);
    } else {
      log.warn(`${id} 没有可用备份，未改动注入文件`);
    }
    delete manifest.harnesses[id];
  }
  saveManifest(manifest);
  return 0;
}

export function rollback(ctx) {
  const ids = pickIds(ctx);
  if (ids.length === 0) {
    log.err('用法：shipgate rollback <harness>');
    return 2;
  }
  for (const id of ids) {
    const harness = resolveHarness(getHarness(id, ctx.cfg));
    const backup = harness.injectPath ? latestBackup(harness.injectPath) : null;
    if (!backup) {
      log.warn(`${id} 没有可用备份`);
      continue;
    }
    writeText(harness.injectPath, readIfExists(backup) ?? '');
    log.ok(`${id} 已回滚到 ${path.basename(backup)}`);
  }
  return 0;
}

export async function update(ctx) {
  const result = await checkLatest();
  const cbhUpstream = await checkCbhUpstream({ cfg: ctx.cfg, force: Boolean(ctx.flags.check) });
  if (ctx.flags.check) {
    const midsceneUpstream = await checkMidsceneUpstream({ cfg: ctx.cfg, force: true });
    if (ctx.flags.json) {
      log.plain(JSON.stringify({ ...result, cbhUpstream, midsceneUpstream }, null, 2));
    } else {
      if (!result.ok) {
        log.warn(`无法检查更新（${result.error}）；当前 ${VERSION}`);
      } else if (result.outdated) {
        log.info(`有新版本 ${result.latest}（当前 ${VERSION}）→ shipgate update`);
      } else {
        log.ok(`已是最新 ${VERSION}`);
      }
      if (cbhUpstream?.ok && cbhUpstream.outdated) {
        log.warn(
          `Claude-BugHunter 上游有更新（${cbhUpstream.localHead?.slice(0, 8)} → ${cbhUpstream.remoteHead?.slice(0, 8)}）→ shipgate engines update cbh`,
        );
      }
      if (midsceneUpstream?.ok && midsceneUpstream.outdated) {
        log.warn(
          `Midscene 技能库上游有更新（${midsceneUpstream.localHead?.slice(0, 8) ?? 'none'} → ${midsceneUpstream.remoteHead?.slice(0, 8)}）→ shipgate engines update midscene`,
        );
      } else if (midsceneUpstream?.ok) {
        log.ok('Midscene 技能库已是最新');
      }
    }
    return 0;
  }

  if (!result.ok) log.warn(`无法检查更新（${result.error}），仍继续执行全局重装`);
  log.step('npm i -g shipgate-cli@latest');
  const applied = selfUpdate();
  if (!applied.ok) {
    log.err(`自更新失败：${applied.stderr.split('\n')[0] || applied.code}`);
    return 3;
  }
  log.ok('已更新；重装 skills / commands / agents 与注入区块');
  const manifest = loadManifest();
  for (const harness of allHarnesses(ctx.cfg).map(resolveHarness).filter(detected)) installOne(ctx, harness, manifest);
  saveManifest(manifest);
  return 0;
}
