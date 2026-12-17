import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GITHUB_MIRRORS,
  DEFAULT_NPM_DIRECT,
  DEFAULT_NPM_MIRRORS,
  DEFAULT_PYPI_MIRRORS,
  DIRECT_FAST_MS,
  applyGithubMirror,
  detectProxyEnv,
  orderGithubCandidates,
  orderNpmRegistries,
  orderPypiCandidates,
  probeEndpoint,
  probeNetworkEnv,
} from '../src/lib/network.mjs';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function mockFetch({ latencies = {}, failures = [], failAll = false } = {}) {
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(String(url));
    if (failAll) throw new Error(`mock offline: ${url}`);
    const ms = latencies[url] ?? latencies.default ?? 5;
    if (ms > 0) await delay(ms);
    if (failures.includes(url)) throw new Error(`mock failure: ${url}`);
    return { status: 200 };
  };
  return { fetchFn, calls };
}

test('detectProxyEnv：识别大小写代理变量，只返回变量名不回显 URL', () => {
  const proxyUrl = 'http://demo-user:fake-pw' + '@proxy.invalid:8080';
  const env = {
    HTTPS_PROXY: proxyUrl,
    http_proxy: proxyUrl,
    PATH: '/usr/bin',
  };
  const found = detectProxyEnv(env);
  assert.equal(found.hasProxy, true);
  assert.deepEqual(found.vars, ['HTTPS_PROXY', 'http_proxy']);
  const serialized = JSON.stringify(found);
  assert.ok(!serialized.includes('fake-pw'), '不得回显代理密码');
  assert.ok(!serialized.includes('proxy.invalid'), '不得回显代理 URL');

  assert.deepEqual(detectProxyEnv({}), { hasProxy: false, vars: [] });
});

test('probeNetworkEnv(auto)：GitHub 直连明显更快时选 direct', async () => {
  const { fetchFn } = mockFetch({
    latencies: { 'https://github.com': 10, default: 80 },
  });
  const report = await probeNetworkEnv({ env: {}, fetchFn });
  assert.equal(report.mode, 'auto');
  assert.equal(report.github.strategy, 'direct');
  assert.equal(report.github.direct.ok, true);
  assert.ok(report.github.direct.latencyMs <= DIRECT_FAST_MS);

  const repoGit = 'https://github.com/demo/project.git';
  const ordered = orderGithubCandidates({ repoGit, network: report, envMirror: '' });
  assert.equal(ordered[0], repoGit);
});

test('probeNetworkEnv(auto)：直连失败时选最快健康镜像，原生地址保留兜底', async () => {
  const { fetchFn } = mockFetch({
    latencies: { 'https://ghfast.top/': 10, 'https://gh-proxy.com/': 60, 'https://mirror.ghproxy.com/': 200 },
    failures: ['https://github.com', 'https://mirror.ghproxy.com/'],
  });
  const report = await probeNetworkEnv({ env: { SHIPGATE_NETWORK_MODE: 'auto' }, fetchFn });
  assert.equal(report.github.strategy, 'mirror');
  assert.equal(report.github.bestMirror.url, 'https://ghfast.top/');

  const repoGit = 'https://github.com/demo/project.git';
  const ordered = orderGithubCandidates({ repoGit, network: report, envMirror: '' });
  assert.equal(ordered[0], applyGithubMirror(DEFAULT_GITHUB_MIRRORS[0], repoGit));
  assert.equal(ordered[1], applyGithubMirror(DEFAULT_GITHUB_MIRRORS[1], repoGit));
  assert.equal(ordered[2], repoGit);
  assert.equal(ordered[3], applyGithubMirror(DEFAULT_GITHUB_MIRRORS[2], repoGit));
});

test('probeNetworkEnv(auto)：npm 官方源失败时切国内镜像并排到首位', async () => {
  const { fetchFn } = mockFetch({
    latencies: { 'https://registry.npmmirror.com/-/ping': 10 },
    failures: [`${DEFAULT_NPM_DIRECT}/-/ping`],
  });
  const report = await probeNetworkEnv({ env: {}, fetchFn, scopes: ['npm'] });
  assert.equal(report.npm.strategy, 'mirror');
  assert.equal(report.npm.bestMirror.url, `${DEFAULT_NPM_MIRRORS[0]}/-/ping`);

  const ordered = orderNpmRegistries({ network: report, envRegistry: '', cfgRegistries: [] });
  assert.deepEqual(ordered, [DEFAULT_NPM_MIRRORS[0], DEFAULT_NPM_DIRECT]);
});

test('probeNetworkEnv：SHIPGATE_NETWORK_MODE 与 cfg 强制覆盖，不发起探测请求', async () => {
  let calls = 0;
  const fetchFn = async () => {
    calls += 1;
    return { status: 200 };
  };
  const forcedMirror = await probeNetworkEnv({ env: { SHIPGATE_NETWORK_MODE: 'mirror' }, fetchFn });
  assert.equal(forcedMirror.mode, 'mirror');
  assert.equal(forcedMirror.github.strategy, 'mirror');
  assert.equal(forcedMirror.npm.strategy, 'mirror');
  assert.equal(forcedMirror.pypi.strategy, 'mirror');

  const forcedDirect = await probeNetworkEnv({ env: { SHIPGATE_NETWORK_MODE: 'direct' }, fetchFn });
  assert.equal(forcedDirect.mode, 'direct');
  assert.equal(forcedDirect.github.strategy, 'direct');
  assert.equal(forcedDirect.npm.strategy, 'direct');
  assert.equal(forcedDirect.pypi.strategy, 'direct');
  assert.equal(calls, 0, '强制模式不得发探测请求');

  const fromCfg = await probeNetworkEnv({ cfg: { network: { mode: 'mirror' } }, env: {}, fetchFn });
  assert.equal(fromCfg.mode, 'mirror');
  const envWins = await probeNetworkEnv({
    cfg: { network: { mode: 'mirror' } },
    env: { SHIPGATE_NETWORK_MODE: 'direct' },
    fetchFn,
  });
  assert.equal(envWins.mode, 'direct');
  assert.equal(calls, 0, 'cfg 强制模式不得发探测请求');
  const invalid = await probeNetworkEnv({ env: { SHIPGATE_NETWORK_MODE: 'bogus' }, fetchFn });
  assert.equal(invalid.mode, 'auto');
  assert.ok(calls > 0, '非法模式退回 auto 后应实际探测');
});

test('候选排序：显式 env 与 config 始终置顶', () => {
  const repoGit = 'https://github.com/demo/project.git';
  const gh = orderGithubCandidates({
    repoGit,
    network: { github: { strategy: 'direct', probes: [] } },
    envMirror: 'https://env-mirror.example/',
    cfgMirrors: ['https://cfg-mirror.example'],
  });
  assert.equal(gh[0], `https://env-mirror.example/${repoGit}`);
  assert.equal(gh[1], `https://cfg-mirror.example/${repoGit}`);

  const npm = orderNpmRegistries({
    network: { npm: { strategy: 'direct', probes: [] } },
    envRegistry: 'https://env-npm.example',
    cfgRegistries: ['https://cfg-npm.example'],
  });
  assert.equal(npm[0], 'https://env-npm.example');
  assert.equal(npm[1], 'https://cfg-npm.example');
  assert.ok(npm.includes(DEFAULT_NPM_DIRECT));

  const pypi = orderPypiCandidates({
    network: { pypi: { strategy: 'direct', probes: [] } },
    envIndex: 'https://env-pypi.example/simple',
    cfgMirrors: ['https://cfg-pypi.example/simple'],
  });
  assert.equal(pypi[0], 'https://env-pypi.example/simple');
  assert.equal(pypi[1], 'https://cfg-pypi.example/simple');
  assert.ok(pypi.includes('https://pypi.org/simple'));
});

test('probeNetworkEnv：全部源失败时返回 offline 且保留完整兜底链', async () => {
  const { fetchFn } = mockFetch({ failAll: true });
  const report = await probeNetworkEnv({ env: {}, fetchFn });
  assert.equal(report.github.strategy, 'offline');
  assert.equal(report.npm.strategy, 'offline');
  assert.equal(report.pypi.strategy, 'offline');

  const repoGit = 'https://github.com/demo/project.git';
  const gh = orderGithubCandidates({ repoGit, network: report, envMirror: '' });
  assert.equal(gh[0], repoGit);
  assert.equal(gh.length, 1 + DEFAULT_GITHUB_MIRRORS.length);

  const npm = orderNpmRegistries({ network: report, envRegistry: '', cfgRegistries: [] });
  assert.deepEqual(npm, [DEFAULT_NPM_DIRECT, ...DEFAULT_NPM_MIRRORS]);

  const pypi = orderPypiCandidates({ network: report, envIndex: '', cfgMirrors: [] });
  assert.equal(pypi[0], 'https://pypi.org/simple');
  assert.equal(pypi.length, DEFAULT_PYPI_MIRRORS.length);
});

test('probeEndpoint：5xx 视为不可用，异常返回 ok=false 且不抛错', async () => {
  const serverError = await probeEndpoint('https://example.invalid/', {
    fetchFn: async () => ({ status: 503 }),
    timeoutMs: 50,
  });
  assert.equal(serverError.ok, false);
  assert.equal(serverError.status, 503);

  const thrown = await probeEndpoint('https://example.invalid/', {
    fetchFn: async () => {
      throw new Error('boom');
    },
    timeoutMs: 50,
  });
  assert.equal(thrown.ok, false);
  assert.match(thrown.error, /boom/);
});
