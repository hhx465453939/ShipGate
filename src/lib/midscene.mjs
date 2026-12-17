import fs from 'node:fs';
import path from 'node:path';
import { HOME, expand } from './cfg.mjs';
import { stateDir } from './state.mjs';
import { cacheDir } from './state.mjs';
import { exists, readIfExists, today, writeText } from './fsx.mjs';
import { run, which } from './exec.mjs';
import { resolveMidsceneModelConfig, sanitizeBridgeResult } from './midscene-bridge.mjs';
import {
  DEFAULT_CHROME_DOWNLOAD_MIRROR,
  orderGithubCandidates,
  orderNpmRegistries,
} from './network.mjs';

export const MIDSCENE_REPO_URL = 'https://github.com/web-infra-dev/midscene';
export const MIDSCENE_SKILLS_REPO_URL = 'https://github.com/web-infra-dev/midscene-skills';
export const MIDSCENE_SKILLS_REPO_GIT = `${MIDSCENE_SKILLS_REPO_URL}.git`;
export const MIDSCENE_SKILLS_API_COMMIT = 'https://api.github.com/repos/web-infra-dev/midscene-skills/commits/main';
export const MIDSCENE_PACKAGES = ['@midscene/web', '@midscene/cli'];

const MIDSCENE_MODEL_VARS = [
  'MIDSCENE_MODEL_API_KEY',
  'MIDSCENE_MODEL_NAME',
  'MIDSCENE_MODEL_BASE_URL',
  'MIDSCENE_MODEL_FAMILY',
];
const NODE_REQUIRED = '^20.19.0 || ^22.12.0 || >=24.0.0';

function firstLine(text) {
  return String(text ?? '').trim().split('\n')[0];
}

export function managedMidsceneDir(cfg = {}, { home = HOME, baseStateDir = null } = {}) {
  if (cfg?.engines?.midsceneSkillsDir) return expand(cfg.engines.midsceneSkillsDir);
  const root = baseStateDir ?? (home === HOME ? stateDir() : path.join(home, '.config', 'shipgate'));
  return path.join(root, 'engines', 'midscene-skills');
}

export function listMidsceneSkills(skillsDir) {
  if (!skillsDir || !exists(skillsDir)) return [];
  try {
    return fs.readdirSync(skillsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && exists(path.join(skillsDir, entry.name, 'SKILL.md')))
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

export function isValidMidsceneSkillsCheckout(dir) {
  if (!dir || !exists(dir)) return false;
  return listMidsceneSkills(path.join(dir, 'skills')).length > 0;
}

function gitHead(dir, runFn = run) {
  if (!exists(path.join(dir, '.git'))) return null;
  const res = runFn('git', ['-C', dir, 'rev-parse', 'HEAD'], { timeout: 10_000 });
  return res.ok ? String(res.stdout ?? '').trim() : null;
}

export function resolveMidsceneSource(cfg = {}, { home = HOME, baseStateDir = null, runFn = run } = {}) {
  const managedDir = managedMidsceneDir(cfg, { home, baseStateDir });
  const sourceDir = isValidMidsceneSkillsCheckout(managedDir) ? managedDir : null;
  const skillsDir = sourceDir ? path.join(sourceDir, 'skills') : null;
  const skills = skillsDir ? listMidsceneSkills(skillsDir) : [];
  return {
    repoUrl: MIDSCENE_REPO_URL,
    skillsRepoUrl: MIDSCENE_SKILLS_REPO_URL,
    managedDir,
    sourceDir,
    exists: Boolean(sourceDir),
    isGit: Boolean(sourceDir && exists(path.join(sourceDir, '.git'))),
    head: sourceDir && exists(path.join(sourceDir, '.git')) ? gitHead(sourceDir, runFn) : null,
    skillsDir,
    skills,
    skillCount: skills.length,
  };
}

function browserKind(name) {
  const lower = String(name).toLowerCase();
  if (lower.includes('edge')) return 'edge';
  if (lower.includes('chromium')) return 'chromium';
  return 'chrome';
}

export function detectBrowserBinary({
  platform = process.platform,
  env = process.env,
  whichFn = which,
  existsFn = exists,
} = {}) {
  for (const candidate of [env?.MIDSCENE_CHROME_PATH, env?.MIDSCENE_MCP_CHROME_PATH].filter(Boolean)) {
    if (existsFn(candidate)) return { found: true, path: candidate, kind: 'custom' };
  }

  const candidates = [];
  if (platform === 'win32') {
    const roots = [env?.PROGRAMFILES, env?.['PROGRAMFILES(X86)'], env?.LOCALAPPDATA].filter(Boolean);
    for (const root of roots) {
      candidates.push({ file: path.win32.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'), kind: 'chrome' });
      candidates.push({ file: path.win32.join(root, 'Chromium', 'Application', 'chrome.exe'), kind: 'chromium' });
      candidates.push({ file: path.win32.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), kind: 'edge' });
    }
  } else if (platform === 'darwin') {
    candidates.push({ file: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', kind: 'chrome' });
    candidates.push({ file: '/Applications/Chromium.app/Contents/MacOS/Chromium', kind: 'chromium' });
    candidates.push({ file: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', kind: 'edge' });
  } else {
    candidates.push({ file: '/usr/bin/google-chrome', kind: 'chrome' });
    candidates.push({ file: '/usr/bin/google-chrome-stable', kind: 'chrome' });
    candidates.push({ file: '/usr/bin/chromium', kind: 'chromium' });
    candidates.push({ file: '/usr/bin/chromium-browser', kind: 'chromium' });
    candidates.push({ file: '/usr/bin/microsoft-edge', kind: 'edge' });
    candidates.push({ file: '/snap/bin/chromium', kind: 'chromium' });
  }
  for (const candidate of candidates) {
    if (existsFn(candidate.file)) return { found: true, path: candidate.file, kind: candidate.kind };
  }

  const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome', 'msedge', 'microsoft-edge'];
  for (const name of names) {
    const found = whichFn(name);
    if (found) return { found: true, path: found, kind: browserKind(name) };
  }
  return { found: false, path: null, kind: null };
}

export function checkNodeCompatForMidscene(nodeVersion = process.version) {
  const parsed = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(nodeVersion ?? ''));
  const version = String(nodeVersion ?? '');
  if (!parsed) return { ok: false, version, required: NODE_REQUIRED };
  const major = Number(parsed[1]);
  const minor = Number(parsed[2]);
  const ok = (major === 20 && minor >= 19) || (major === 22 && minor >= 12) || major >= 24;
  return { ok, version, required: NODE_REQUIRED };
}

export function checkMidsceneModelEnv(env = process.env) {
  const present = MIDSCENE_MODEL_VARS.filter(
    (name) => typeof env?.[name] === 'string' && env[name].trim() !== '',
  );
  const missing = MIDSCENE_MODEL_VARS.filter((name) => !present.includes(name));
  return { configured: missing.length === 0, present, missing };
}

export function checkMidsceneModelState({
  cfg = {},
  env = process.env,
  home = HOME,
  existsFn = exists,
  readFn = readIfExists,
} = {}) {
  const envState = checkMidsceneModelEnv(env);
  if (envState.configured) return { ...envState, mode: 'env', bridged: false };
  const resolved = resolveMidsceneModelConfig({ cfg, env, home, existsFn, readFn });
  if (resolved.ok) {
    return {
      ...envState,
      configured: true,
      bridged: true,
      mode: 'bridge',
      bridge: sanitizeBridgeResult(resolved),
    };
  }
  return { ...envState, configured: false, bridged: false, mode: 'missing' };
}

export function syncMidsceneSkills({
  cfg = {},
  network = null,
  targetDir = null,
  home = HOME,
  baseStateDir = null,
  runFn = run,
  whichFn = which,
  timeout = 90_000,
} = {}) {
  const dest = targetDir ?? managedMidsceneDir(cfg, { home, baseStateDir });
  const attempts = [];
  if (!whichFn('git')) {
    return { ok: false, action: 'no-git', dir: dest, attempts, error: '未找到 git，无法克隆 midscene-skills' };
  }
  const candidates = orderGithubCandidates({
    repoGit: MIDSCENE_SKILLS_REPO_GIT,
    network,
    cfgMirrors: cfg?.engines?.githubMirrors,
  });
  const env = { GIT_TERMINAL_PROMPT: '0' };

  if (exists(dest) && exists(path.join(dest, '.git'))) {
    const dirty = runFn('git', ['-C', dest, 'status', '--porcelain'], { timeout: 10_000, env });
    if (dirty.ok && String(dirty.stdout ?? '').trim().length > 0) {
      return {
        ok: false,
        action: 'dirty',
        dir: dest,
        attempts,
        error: `本机 midscene-skills 目录有未提交改动，拒绝覆盖：${dest}`,
      };
    }
    for (const url of candidates) {
      const fetchRes = runFn('git', ['-C', dest, 'fetch', '--depth', '1', url, 'HEAD'], { timeout, env });
      if (fetchRes.ok) {
        const resetRes = runFn('git', ['-C', dest, 'reset', '--hard', 'FETCH_HEAD'], { timeout: 15_000, env });
        if (resetRes.ok) {
          runFn('git', ['-C', dest, 'remote', 'set-url', 'origin', MIDSCENE_SKILLS_REPO_GIT], { timeout: 10_000, env });
          return { ok: true, action: 'updated', dir: dest, usedUrl: url, head: gitHead(dest, runFn), attempts };
        }
        attempts.push({ url, error: firstLine(resetRes.stderr || resetRes.stdout || 'git reset failed') });
        continue;
      }
      attempts.push({ url, error: firstLine(fetchRes.stderr || fetchRes.stdout || `exit ${fetchRes.code}`) });
    }
    return {
      ok: false,
      action: 'update-failed',
      dir: dest,
      attempts,
      error: `所有源均更新失败（已试 ${attempts.length} 个地址）`,
    };
  }

  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmpDir = `${dest}.tmp-${process.pid}-${Date.now()}`;
  for (const url of candidates) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    const res = runFn('git', ['clone', '--depth', '1', url, tmpDir], { timeout, env });
    if (res.ok && isValidMidsceneSkillsCheckout(tmpDir)) {
      runFn('git', ['-C', tmpDir, 'remote', 'set-url', 'origin', MIDSCENE_SKILLS_REPO_GIT], { timeout: 10_000, env });
      if (exists(dest)) fs.rmSync(dest, { recursive: true, force: true });
      fs.renameSync(tmpDir, dest);
      return { ok: true, action: 'cloned', dir: dest, usedUrl: url, head: gitHead(dest, runFn), attempts };
    }
    const reason = res.ok ? '克隆产物缺少 skills/*/SKILL.md' : firstLine(res.stderr || res.stdout || `exit ${res.code}`);
    attempts.push({ url, error: reason });
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  return {
    ok: false,
    action: 'clone-failed',
    dir: dest,
    attempts,
    error: `所有 GitHub / 镜像源均克隆失败（已试 ${attempts.length} 个地址）`,
  };
}

export function installMidsceneCli({
  cfg = {},
  network = null,
  upgrade = false,
  runFn = run,
  whichFn = which,
  existsFn = exists,
  env = process.env,
  timeout = 300_000,
} = {}) {
  const npmBin = whichFn('npm');
  if (!npmBin) {
    return {
      ok: false,
      packages: [...MIDSCENE_PACKAGES],
      registry: null,
      skippedBrowserDownload: false,
      browser: { found: false, path: null, kind: null },
      attempts: [],
      healedPuppeteer: false,
      error: '未找到 npm，无法安装 Midscene CLI',
    };
  }
  const packages = upgrade ? ['@midscene/web@latest', '@midscene/cli@latest'] : [...MIDSCENE_PACKAGES];
  const registries = orderNpmRegistries({
    network,
    envRegistry: env?.SHIPGATE_NPM_REGISTRY ?? '',
    cfgRegistries: [
      ...(Array.isArray(cfg?.engines?.npmRegistries) ? cfg.engines.npmRegistries : []),
      ...(Array.isArray(cfg?.network?.npmRegistries) ? cfg.network.npmRegistries : []),
    ],
  });
  const browser = detectBrowserBinary({ env, whichFn, existsFn });
  const baseEnv = { ...env };
  let skippedBrowserDownload = false;
  if (browser.found && env?.PUPPETEER_SKIP_DOWNLOAD !== 'false') {
    baseEnv.PUPPETEER_SKIP_DOWNLOAD = 'true';
    skippedBrowserDownload = true;
  }
  const attempts = [];
  let lastRegistry = null;
  for (const registry of registries) {
    lastRegistry = registry;
    const installEnv = { ...baseEnv };
    if (!skippedBrowserDownload && (network?.npm?.strategy === 'mirror' || registry.includes('npmmirror'))) {
      installEnv.PUPPETEER_DOWNLOAD_BASE_URL = DEFAULT_CHROME_DOWNLOAD_MIRROR;
    }
    const res = runFn(npmBin, ['i', '-g', ...packages, '--registry', registry], { timeout, env: installEnv });
    if (res.ok) {
      const midsceneBin = whichFn('midscene');
      if (!midsceneBin) {
        return { ok: true, packages, registry, skippedBrowserDownload, browser, attempts, healedPuppeteer: false };
      }
      const smoke = runFn(midsceneBin, ['--version'], { timeout: 20_000, env: installEnv });
      if (smoke.ok) {
        return { ok: true, packages, registry, skippedBrowserDownload, browser, attempts, healedPuppeteer: false };
      }
      const smokeText = `${smoke.stderr ?? ''}${smoke.stdout ?? ''}`;
      if (/Cannot find module ['"]puppeteer['"]/i.test(smokeText)) {
        const heal = runFn(npmBin, ['i', '-g', 'puppeteer', '--registry', registry], { timeout, env: installEnv });
        if (heal.ok) {
          const retest = runFn(midsceneBin, ['--version'], { timeout: 20_000, env: installEnv });
          if (retest.ok) {
            return { ok: true, packages, registry, skippedBrowserDownload, browser, attempts, healedPuppeteer: true };
          }
          attempts.push({
            registry,
            error: `puppeteer 自愈后冒烟仍失败：${firstLine(retest.stderr || retest.stdout || `exit ${retest.code}`)}`,
          });
          continue;
        }
        attempts.push({
          registry,
          error: `puppeteer 自愈失败：${firstLine(heal.stderr || heal.stdout || `exit ${heal.code}`)}`,
        });
        continue;
      }
      attempts.push({ registry, error: `midscene --version 冒烟失败：${firstLine(smokeText || `exit ${smoke.code}`)}` });
      continue;
    }
    attempts.push({ registry, error: firstLine(res.stderr || res.stdout || `exit ${res.code}`) });
  }
  return {
    ok: false,
    packages,
    registry: lastRegistry,
    skippedBrowserDownload,
    browser,
    attempts,
    healedPuppeteer: false,
    error: `Midscene CLI 安装失败（已尝试 ${attempts.length} 个 npm 源）`,
  };
}

function midsceneStampPath(baseCacheDir = null) {
  return path.join(baseCacheDir ?? cacheDir(), 'last-midscene-update-check.json');
}

export function readCachedMidsceneUpstream(baseCacheDir = null) {
  const raw = readIfExists(midsceneStampPath(baseCacheDir));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function checkMidsceneUpstream({
  cfg = {},
  home = HOME,
  baseStateDir = null,
  baseCacheDir = null,
  force = false,
  timeoutMs = 5000,
  fetchFn = fetch,
  runFn = run,
} = {}) {
  const local = resolveMidsceneSource(cfg, { home, baseStateDir, runFn });
  const cached = readCachedMidsceneUpstream(baseCacheDir);
  if (!force && cached && cached.date === today() && cached.localHead === local.head) {
    return cached;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let result;
  try {
    const res = await fetchFn(MIDSCENE_SKILLS_API_COMMIT, {
      signal: controller.signal,
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'shipgate-cli' },
    });
    if (!res.ok) {
      result = {
        ok: false,
        date: today(),
        localHead: local.head,
        error: `HTTP ${res.status}`,
        repoUrl: MIDSCENE_REPO_URL,
        skillsRepoUrl: MIDSCENE_SKILLS_REPO_URL,
      };
    } else {
      const data = await res.json();
      const remoteHead = data?.sha ?? null;
      const outdated = Boolean(remoteHead && local.head && remoteHead !== local.head);
      result = {
        ok: true,
        date: today(),
        localHead: local.head,
        remoteHead,
        outdated,
        repoUrl: MIDSCENE_REPO_URL,
        skillsRepoUrl: MIDSCENE_SKILLS_REPO_URL,
        updateCommand: 'shipgate engines update midscene',
      };
    }
  } catch (error) {
    result = {
      ok: false,
      date: today(),
      localHead: local.head,
      error: error?.name === 'AbortError' ? `超时 ${timeoutMs}ms` : String(error?.message ?? error),
      repoUrl: MIDSCENE_REPO_URL,
      skillsRepoUrl: MIDSCENE_SKILLS_REPO_URL,
    };
  } finally {
    clearTimeout(timer);
  }

  try {
    writeText(midsceneStampPath(baseCacheDir), `${JSON.stringify(result, null, 2)}\n`);
  } catch {
    // Cache write failure must not break status/doctor.
  }
  return result;
}
