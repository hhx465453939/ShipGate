import fs from 'node:fs';
import path from 'node:path';
import { HOME, expand } from './cfg.mjs';
import { cacheDir, stateDir } from './state.mjs';
import { exists, readIfExists, today, writeText } from './fsx.mjs';
import { run, which } from './exec.mjs';

export const CBH_REPO_URL = 'https://github.com/elementalsouls/Claude-BugHunter';
export const CBH_REPO_GIT = `${CBH_REPO_URL}.git`;
export const CBH_API_COMMIT = 'https://api.github.com/repos/elementalsouls/Claude-BugHunter/commits/main';

export const DEFAULT_GITHUB_MIRRORS = [
  'https://ghfast.top/',
  'https://gh-proxy.com/',
  'https://mirror.ghproxy.com/',
];

export const DEFAULT_PYPI_MIRRORS = [
  'https://pypi.org/simple',
  'https://pypi.tuna.tsinghua.edu.cn/simple',
  'https://mirrors.aliyun.com/pypi/simple/',
];

function applyMirror(prefix, repoGit) {
  const clean = String(prefix ?? '').trim();
  if (!clean) return null;
  if (clean.endsWith('.git') || clean.includes('Claude-BugHunter')) return clean;
  return `${clean.replace(/\/+$/, '')}/${repoGit}`;
}

/**
 * Build ordered git clone/fetch candidates.
 * If the operator explicitly configured a mirror (env SHIPGATE_GITHUB_MIRROR or
 * config.engines.githubMirrors), try it first, then upstream GitHub, then built-in
 * China-friendly mirrors. Otherwise try upstream GitHub first and fall back to mirrors.
 */
export function buildGithubCandidates({
  repoGit = CBH_REPO_GIT,
  envMirror = process.env.SHIPGATE_GITHUB_MIRROR,
  cfgMirrors = [],
  defaultMirrors = DEFAULT_GITHUB_MIRRORS,
} = {}) {
  const explicit = [
    ...(envMirror ? String(envMirror).split(',') : []),
    ...(Array.isArray(cfgMirrors) ? cfgMirrors : []),
  ]
    .map((m) => applyMirror(m, repoGit))
    .filter(Boolean);

  const fallbacks = defaultMirrors.map((m) => applyMirror(m, repoGit)).filter(Boolean);
  return [...new Set([...explicit, repoGit, ...fallbacks])];
}

export function buildPypiCandidates({ cfgMirrors = [], defaultMirrors = DEFAULT_PYPI_MIRRORS } = {}) {
  const explicit = (Array.isArray(cfgMirrors) ? cfgMirrors : []).map((m) => String(m).trim()).filter(Boolean);
  return [...new Set([...explicit, ...defaultMirrors])];
}

export function managedCbhDir(cfg = {}, { home = HOME, baseStateDir = null } = {}) {
  if (cfg?.engines?.cbhSourceDir) return expand(cfg.engines.cbhSourceDir);
  const root = baseStateDir ?? (home === HOME ? stateDir() : path.join(home, '.config', 'shipgate'));
  return path.join(root, 'engines', 'claude-bughunter');
}

function isValidCbhCheckout(dir) {
  if (!dir || !exists(dir)) return false;
  return exists(path.join(dir, 'skills')) && (exists(path.join(dir, 'pyproject.toml')) || exists(path.join(dir, 'cbh')));
}

function countHuntSkills(skillsDir) {
  if (!exists(skillsDir)) return 0;
  try {
    return fs.readdirSync(skillsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).length;
  } catch {
    return 0;
  }
}

function gitHead(dir, runFn = run) {
  if (!exists(path.join(dir, '.git'))) return null;
  const res = runFn('git', ['-C', dir, 'rev-parse', 'HEAD'], { timeout: 10_000 });
  return res.ok ? res.stdout.trim() : null;
}

/**
 * Locate the local Claude-BugHunter source checkout.
 * Checks ShipGate's managed engine dir first, then falls back to the legacy
 * `~/.local/src/Claude-BugHunter` clone so existing hosts do not clone twice.
 */
export function resolveCbhSource(cfg = {}, { home = HOME, baseStateDir = null, runFn = run } = {}) {
  const managedDir = managedCbhDir(cfg, { home, baseStateDir });
  const legacyDir = path.join(home, '.local', 'src', 'Claude-BugHunter');
  const candidates = [managedDir, legacyDir];
  const found = candidates.find((dir) => isValidCbhCheckout(dir)) ?? null;
  const skillsDir = found ? path.join(found, 'skills') : null;
  const patternsDir = found && exists(path.join(found, 'docs', 'disclosed-reports'))
    ? path.join(found, 'docs', 'disclosed-reports')
    : null;

  return {
    repoUrl: CBH_REPO_URL,
    managedDir,
    sourceDir: found,
    exists: Boolean(found),
    isLegacyLocation: Boolean(found && found === legacyDir && found !== managedDir),
    isGit: Boolean(found && exists(path.join(found, '.git'))),
    head: found ? gitHead(found, runFn) : null,
    skillsDir,
    skillCount: skillsDir ? countHuntSkills(skillsDir) : 0,
    patternsDir,
  };
}

/**
 * Clone or update Claude-BugHunter into `targetDir` with multi-mirror fallback.
 * Uses a temporary directory on fresh clones so a broken network attempt never
 * leaves a half-cloned checkout behind.
 */
export function syncCbhSource({
  cfg = {},
  targetDir = null,
  home = HOME,
  baseStateDir = null,
  runFn = run,
  timeout = 90_000,
} = {}) {
  const info = resolveCbhSource(cfg, { home, baseStateDir, runFn });
  const dest = targetDir ?? (info.exists ? info.sourceDir : info.managedDir);
  const candidates = buildGithubCandidates({ cfgMirrors: cfg?.engines?.githubMirrors });
  const attempts = [];
  const env = { GIT_TERMINAL_PROMPT: '0' };

  if (exists(dest) && exists(path.join(dest, '.git'))) {
    const dirty = runFn('git', ['-C', dest, 'status', '--porcelain'], { timeout: 10_000, env });
    if (dirty.ok && dirty.stdout.trim().length > 0) {
      return {
        ok: false,
        action: 'dirty',
        dir: dest,
        attempts,
        error: `本机 Claude-BugHunter 目录有未提交改动，拒绝覆盖：${dest}`,
      };
    }

    for (const url of candidates) {
      const fetchRes = runFn('git', ['-C', dest, 'fetch', '--depth', '1', url, 'HEAD'], { timeout, env });
      if (fetchRes.ok) {
        const resetRes = runFn('git', ['-C', dest, 'reset', '--hard', 'FETCH_HEAD'], { timeout: 15_000, env });
        if (resetRes.ok) {
          return {
            ok: true,
            action: 'updated',
            dir: dest,
            usedUrl: url,
            head: gitHead(dest, runFn),
            attempts,
          };
        }
        attempts.push({ url, error: (resetRes.stderr || resetRes.stdout || 'git reset failed').trim().split('\n')[0] });
        continue;
      }
      attempts.push({ url, error: (fetchRes.stderr || fetchRes.stdout || `exit ${fetchRes.code}`).trim().split('\n')[0] });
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
    if (res.ok && isValidCbhCheckout(tmpDir)) {
      // Keep canonical GitHub URL as origin metadata even when cloned via mirror.
      runFn('git', ['-C', tmpDir, 'remote', 'set-url', 'origin', CBH_REPO_GIT], { timeout: 10_000, env });
      if (exists(dest)) fs.rmSync(dest, { recursive: true, force: true });
      fs.renameSync(tmpDir, dest);
      return {
        ok: true,
        action: 'cloned',
        dir: dest,
        usedUrl: url,
        head: gitHead(dest, runFn),
        attempts,
      };
    }
    const reason = res.ok ? '克隆产物缺少 skills/ 或 pyproject.toml' : (res.stderr || res.stdout || `exit ${res.code}`).trim().split('\n')[0];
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

function resolvePython(whichFn = which) {
  if (process.platform === 'win32') return whichFn('python') ?? whichFn('python3');
  return whichFn('python3') ?? whichFn('python');
}

/**
 * Install or upgrade the `cbh` CLI from a local checkout, preferring pipx and
 * falling back across PyPI mirrors when using pip.
 */
export function installCbhCli(sourceDir, { cfg = {}, upgrade = false, runFn = run, whichFn = which, timeout = 180_000 } = {}) {
  const attempts = [];
  const pipx = whichFn('pipx');
  if (pipx) {
    const args = ['install', ...(upgrade ? ['--force'] : []), sourceDir];
    const res = runFn(pipx, args, { timeout });
    if (res.ok) return { ok: true, method: 'pipx', attempts };
    attempts.push({ method: 'pipx', error: (res.stderr || res.stdout || `exit ${res.code}`).trim().split('\n')[0] });
  }

  const py = resolvePython(whichFn);
  if (!py) {
    return { ok: false, method: 'none', attempts, error: '未找到 python / python3 或 pipx，无法安装 cbh CLI' };
  }

  const mirrors = buildPypiCandidates({ cfgMirrors: cfg?.engines?.pypiMirrors });
  for (const index of mirrors) {
    const args = ['-m', 'pip', 'install', '--user', ...(upgrade ? ['--upgrade'] : []), '-i', index, sourceDir];
    const res = runFn(py, args, { timeout });
    if (res.ok) return { ok: true, method: 'pip', index, attempts };
    attempts.push({ method: 'pip', index, error: (res.stderr || res.stdout || `exit ${res.code}`).trim().split('\n')[0] });
  }

  return {
    ok: false,
    method: 'pip',
    attempts,
    error: `cbh CLI 安装失败（已尝试 ${attempts.length} 种方式/PyPI 源）`,
  };
}

/**
 * Probe external recon tools used by `cbh recon`.
 * Explicitly distinguishes ProjectDiscovery's Go `httpx` from Python's `httpx`
 * HTTP client package, because Python's `httpx` ships an unrelated CLI shim.
 */
export function probeReconTools({ whichFn = which, runFn = run } = {}) {
  const subfinder = whichFn('subfinder');
  const httpxBin = whichFn('httpx');
  const nuclei = whichFn('nuclei');

  let httpxKind = 'missing';
  if (httpxBin) {
    const ver = runFn(httpxBin, ['-version'], { timeout: 5_000 });
    const text = `${ver.stdout}\n${ver.stderr}`;
    if (/projectdiscovery/i.test(text) || /Current Version:/i.test(text)) httpxKind = 'projectdiscovery';
    else httpxKind = 'python-or-other';
  }

  return {
    subfinder: { ok: Boolean(subfinder), bin: subfinder, install: 'go install github.com/projectdiscovery/subfinder/v2/cmd/subfinder@latest' },
    httpx: {
      ok: httpxKind === 'projectdiscovery',
      kind: httpxKind,
      bin: httpxBin,
      install: 'go install github.com/projectdiscovery/httpx/cmd/httpx@latest',
    },
    nuclei: { ok: Boolean(nuclei), bin: nuclei, install: 'go install github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest' },
  };
}

function cbhStampPath(baseCacheDir = null) {
  return path.join(baseCacheDir ?? cacheDir(), 'last-cbh-update-check.json');
}

export function readCachedCbhUpstream(baseCacheDir = null) {
  const raw = readIfExists(cbhStampPath(baseCacheDir));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Daily upstream check for Claude-BugHunter. Never throws on offline hosts or
 * API rate limits.
 */
export async function checkCbhUpstream({
  cfg = {},
  home = HOME,
  baseStateDir = null,
  baseCacheDir = null,
  force = false,
  timeoutMs = 5000,
  fetchFn = fetch,
  runFn = run,
} = {}) {
  const local = resolveCbhSource(cfg, { home, baseStateDir, runFn });
  const cached = readCachedCbhUpstream(baseCacheDir);
  if (!force && cached && cached.date === today() && cached.localHead === local.head) {
    return cached;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let result;
  try {
    const res = await fetchFn(CBH_API_COMMIT, {
      signal: controller.signal,
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'shipgate-cli' },
    });
    if (!res.ok) {
      result = { ok: false, date: today(), localHead: local.head, error: `HTTP ${res.status}`, repoUrl: CBH_REPO_URL };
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
        repoUrl: CBH_REPO_URL,
        updateCommand: 'shipgate engines update cbh',
      };
    }
  } catch (error) {
    result = {
      ok: false,
      date: today(),
      localHead: local.head,
      error: error?.name === 'AbortError' ? `超时 ${timeoutMs}ms` : String(error?.message ?? error),
      repoUrl: CBH_REPO_URL,
    };
  } finally {
    clearTimeout(timer);
  }

  try {
    writeText(cbhStampPath(baseCacheDir), JSON.stringify(result, null, 2) + '\n');
  } catch {
    // Cache write failure must not break status/doctor.
  }
  return result;
}
