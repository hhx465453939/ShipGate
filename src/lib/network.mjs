export const DEFAULT_GITHUB_MIRRORS = ['https://ghfast.top/', 'https://gh-proxy.com/', 'https://mirror.ghproxy.com/'];
export const DEFAULT_NPM_DIRECT = 'https://registry.npmjs.org';
export const DEFAULT_NPM_MIRRORS = ['https://registry.npmmirror.com'];
export const DEFAULT_PYPI_MIRRORS = [
  'https://pypi.org/simple',
  'https://pypi.tuna.tsinghua.edu.cn/simple',
  'https://mirrors.aliyun.com/pypi/simple/',
];
export const DEFAULT_CHROME_DOWNLOAD_MIRROR = 'https://npmmirror.com/mirrors/chrome-for-testing';
export const DIRECT_FAST_MS = 1500;

const PROXY_VARS = ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy'];
const GITHUB_DIRECT = 'https://github.com';

function unique(list) {
  return [...new Set(list.filter(Boolean))];
}

function stripSlash(value) {
  return String(value ?? '').trim().replace(/\/+$/, '');
}

function isHttpUrl(value) {
  return /^https?:\/\//i.test(String(value ?? ''));
}

// Only variable names leave this function: proxy URLs may embed credentials.
export function detectProxyEnv(env = process.env) {
  const vars = PROXY_VARS.filter((name) => typeof env?.[name] === 'string' && env[name].trim() !== '');
  return { hasProxy: vars.length > 0, vars };
}

export function applyGithubMirror(prefix, repoGit) {
  if (!repoGit) return null;
  const clean = String(prefix ?? '').trim();
  if (!clean) return null;
  if (clean.includes('{url}')) return clean.replaceAll('{url}', repoGit);
  if (clean.endsWith('.git')) return clean;
  if (/^https?:\/\/(?:www\.)?github\.com\/[^/]+\/[^/]+\/?$/i.test(clean)) return clean;
  if (!isHttpUrl(clean)) return null;
  return `${stripSlash(clean)}/${repoGit}`;
}

function mirrorRootUrl(prefix) {
  const clean = String(prefix ?? '').trim();
  if (!clean) return null;
  if (clean.includes('{url}')) {
    const before = clean.slice(0, clean.indexOf('{url}'));
    return isHttpUrl(before) ? before : null;
  }
  return isHttpUrl(clean) ? clean : null;
}

function pingUrl(registry) {
  const base = stripSlash(registry);
  if (!base) return null;
  return base.endsWith('/-/ping') ? base : `${base}/-/ping`;
}

function stripPingSuffix(url) {
  return stripSlash(String(url ?? '').replace(/\/-\/ping$/, ''));
}

export async function probeEndpoint(url, { timeoutMs = 3000, fetchFn = fetch, nowFn = Date.now, method = 'HEAD' } = {}) {
  const started = nowFn();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { method, signal: controller.signal });
    const status = Number(res?.status ?? 0);
    const ok = status >= 200 && status < 500;
    return {
      url,
      ok,
      status,
      latencyMs: Math.max(0, nowFn() - started),
      error: ok ? null : `HTTP ${status}`,
    };
  } catch (error) {
    const timedOut = error?.name === 'AbortError';
    return {
      url,
      ok: false,
      status: 0,
      latencyMs: Math.max(0, nowFn() - started),
      error: timedOut ? `timeout ${timeoutMs}ms` : String(error?.message ?? error),
    };
  } finally {
    clearTimeout(timer);
  }
}

function resolveMode(cfg, env) {
  const raw = env?.SHIPGATE_NETWORK_MODE ?? cfg?.network?.mode ?? 'auto';
  return ['auto', 'direct', 'mirror'].includes(raw) ? raw : 'auto';
}

function githubTargets(cfg, env) {
  const envMirror = env?.SHIPGATE_GITHUB_MIRROR ?? '';
  const cfgMirrors = [
    ...(Array.isArray(cfg?.network?.githubMirrors) ? cfg.network.githubMirrors : []),
    ...(Array.isArray(cfg?.engines?.githubMirrors) ? cfg.engines.githubMirrors : []),
  ];
  const mirrors = unique([
    ...(envMirror ? String(envMirror).split(',') : []),
    ...cfgMirrors,
    ...DEFAULT_GITHUB_MIRRORS,
  ].map((m) => mirrorRootUrl(m)));
  return [{ url: GITHUB_DIRECT, direct: true }, ...mirrors.map((url) => ({ url, direct: false }))];
}

function npmTargets(cfg, env) {
  const envRegistry = env?.SHIPGATE_NPM_REGISTRY ?? '';
  const cfgRegistries = [
    ...(Array.isArray(cfg?.network?.npmRegistries) ? cfg.network.npmRegistries : []),
    ...(Array.isArray(cfg?.engines?.npmRegistries) ? cfg.engines.npmRegistries : []),
  ];
  const registries = unique([
    ...(envRegistry ? [envRegistry] : []),
    ...cfgRegistries,
    ...DEFAULT_NPM_MIRRORS,
  ].map((r) => stripSlash(r)));
  return [
    { url: pingUrl(DEFAULT_NPM_DIRECT), direct: true },
    ...registries.map((r) => ({ url: pingUrl(r), direct: false })),
  ];
}

function pypiTargets(cfg, env) {
  const envIndex = env?.SHIPGATE_PYPI_INDEX ?? '';
  const cfgMirrors = [
    ...(Array.isArray(cfg?.network?.pypiMirrors) ? cfg.network.pypiMirrors : []),
    ...(Array.isArray(cfg?.engines?.pypiMirrors) ? cfg.engines.pypiMirrors : []),
  ];
  const defaults = DEFAULT_PYPI_MIRRORS.map((u) => stripSlash(u));
  const official = defaults.find((u) => u.includes('pypi.org')) ?? 'https://pypi.org/simple';
  const mirrors = unique([
    ...(envIndex ? [envIndex] : []),
    ...cfgMirrors,
    ...defaults.filter((u) => u !== official),
  ].map((u) => stripSlash(u)));
  return [
    { url: official, direct: true },
    ...mirrors.map((u) => ({ url: u, direct: false })),
  ];
}

function targetsFor(scope, cfg, env) {
  if (scope === 'github') return githubTargets(cfg, env);
  if (scope === 'npm') return npmTargets(cfg, env);
  if (scope === 'pypi') return pypiTargets(cfg, env);
  return [];
}

function pickStrategy(direct, bestMirror) {
  if (direct?.ok && (direct.latencyMs <= DIRECT_FAST_MS || !bestMirror || direct.latencyMs <= bestMirror.latencyMs * 1.5)) {
    return 'direct';
  }
  if (bestMirror) return 'mirror';
  if (direct?.ok) return 'direct';
  return 'offline';
}

async function probeScope(scope, { cfg, env, timeoutMs, fetchFn, nowFn }) {
  const targets = targetsFor(scope, cfg, env);
  if (targets.length === 0) {
    return { strategy: 'offline', direct: null, bestMirror: null, probes: [] };
  }
  const probes = await Promise.all(
    targets.map(async (target) => ({
      ...(await probeEndpoint(target.url, { timeoutMs, fetchFn, nowFn })),
      direct: target.direct,
    })),
  );
  const direct = probes.find((p) => p.direct) ?? null;
  const bestMirror = probes
    .filter((p) => !p.direct && p.ok)
    .sort((a, b) => a.latencyMs - b.latencyMs)[0] ?? null;
  return { strategy: pickStrategy(direct, bestMirror), direct, bestMirror, probes };
}

export async function probeNetworkEnv({
  cfg = {},
  env = process.env,
  timeoutMs,
  fetchFn = fetch,
  nowFn = Date.now,
  scopes = ['github', 'npm', 'pypi'],
} = {}) {
  const mode = resolveMode(cfg, env);
  const limit = Number(timeoutMs ?? cfg?.network?.probeTimeoutMs ?? 3000);
  const report = {
    mode,
    timeoutMs: limit,
    proxy: detectProxyEnv(env),
  };
  for (const scope of scopes) {
    if (mode !== 'auto') {
      report[scope] = { strategy: mode, direct: null, bestMirror: null, probes: [] };
    }
  }
  if (mode !== 'auto') return report;

  const results = await Promise.all(
    scopes.map(async (scope) => ({
      scope,
      ...(await probeScope(scope, { cfg, env, timeoutMs: limit, fetchFn, nowFn })),
    })),
  );
  for (const { scope, ...data } of results) {
    report[scope] = data;
  }
  return report;
}

function healthyMirrorProbes(scopeReport) {
  if (!scopeReport) return [];
  return (scopeReport.probes ?? [])
    .filter((p) => p.ok && !p.direct && p.url !== scopeReport.direct?.url)
    .sort((a, b) => a.latencyMs - b.latencyMs);
}

export function orderGithubCandidates({
  repoGit,
  network = null,
  envMirror = process.env.SHIPGATE_GITHUB_MIRROR,
  cfgMirrors = [],
  defaultMirrors = DEFAULT_GITHUB_MIRRORS,
} = {}) {
  const explicit = [
    ...(envMirror ? String(envMirror).split(',') : []),
    ...(Array.isArray(cfgMirrors) ? cfgMirrors : []),
  ].map((m) => applyGithubMirror(m, repoGit)).filter(Boolean);
  const fallbacks = defaultMirrors.map((m) => applyGithubMirror(m, repoGit)).filter(Boolean);
  if (network?.github?.strategy === 'mirror') {
    const healthy = healthyMirrorProbes(network.github)
      .map((p) => applyGithubMirror(p.url, repoGit))
      .filter(Boolean);
    return unique([...explicit, ...healthy, repoGit, ...fallbacks]);
  }
  return unique([...explicit, repoGit, ...fallbacks]);
}

export function orderNpmRegistries({
  network = null,
  envRegistry = process.env.SHIPGATE_NPM_REGISTRY,
  cfgRegistries = [],
} = {}) {
  const explicit = [envRegistry, ...(Array.isArray(cfgRegistries) ? cfgRegistries : [])]
    .map((r) => stripSlash(r))
    .filter(Boolean);
  const mirrors = unique([
    ...DEFAULT_NPM_MIRRORS.map((r) => stripSlash(r)),
    ...(Array.isArray(cfgRegistries) ? cfgRegistries : []).map((r) => stripSlash(r)),
  ]);
  if (network?.npm?.strategy === 'mirror') {
    const healthy = healthyMirrorProbes(network.npm)
      .map((p) => stripPingSuffix(p.url))
      .filter(Boolean);
    return unique([...explicit, ...healthy, ...mirrors, DEFAULT_NPM_DIRECT]);
  }
  return unique([...explicit, DEFAULT_NPM_DIRECT, ...mirrors]);
}

export function orderPypiCandidates({
  network = null,
  envIndex = process.env.SHIPGATE_PYPI_INDEX,
  cfgMirrors = [],
  defaultMirrors = DEFAULT_PYPI_MIRRORS,
} = {}) {
  const explicit = [envIndex, ...(Array.isArray(cfgMirrors) ? cfgMirrors : [])]
    .map((m) => stripSlash(m))
    .filter(Boolean);
  const defaults = unique((Array.isArray(defaultMirrors) ? defaultMirrors : []).map((m) => stripSlash(m)));
  const official = defaults.find((u) => u.includes('pypi.org')) ?? 'https://pypi.org/simple';
  const domestic = defaults.filter((u) => u !== official);
  if (network?.pypi?.strategy === 'mirror') {
    const healthy = healthyMirrorProbes(network.pypi)
      .map((p) => stripSlash(p.url))
      .filter((u) => u && u !== official);
    return unique([...explicit, ...healthy, ...domestic, official]);
  }
  return unique([...explicit, official, ...domestic]);
}
