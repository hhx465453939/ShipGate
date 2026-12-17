import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { scratch as tmp } from './tmpdir.mjs';
import {
  CBH_REPO_GIT,
  buildGithubCandidates,
  buildPypiCandidates,
  checkCbhUpstream,
  installCbhCli,
  probeReconTools,
  resolveCbhSource,
  syncCbhSource,
} from '../src/lib/cbh.mjs';

function seedCheckout(dir) {
  fs.mkdirSync(path.join(dir, '.git'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'skills', 'hunt-idor'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'skills', 'hunt-ssrf'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'docs', 'disclosed-reports'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'pyproject.toml'), '[project]\nname="claude-bughunter"\n');
}

test('buildGithubCandidates：默认原生 GitHub 在前、国内镜像依次 fallback', () => {
  const list = buildGithubCandidates({ envMirror: '', cfgMirrors: [] });
  assert.equal(list[0], CBH_REPO_GIT);
  assert.ok(list.length >= 4);
  assert.ok(list.slice(1).every((u) => u.endsWith(CBH_REPO_GIT)));
});

test('buildGithubCandidates：SHIPGATE_GITHUB_MIRROR 与 config 镜像置顶优先生效', () => {
  const list = buildGithubCandidates({
    envMirror: 'https://custom-mirror.example/',
    cfgMirrors: ['https://cfg-mirror.example'],
  });
  assert.equal(list[0], `https://custom-mirror.example/${CBH_REPO_GIT}`);
  assert.equal(list[1], `https://cfg-mirror.example/${CBH_REPO_GIT}`);
  assert.equal(list[2], CBH_REPO_GIT);
});

test('buildPypiCandidates：config 镜像置顶，默认含官方 + 清华 + 阿里', () => {
  const list = buildPypiCandidates({ cfgMirrors: ['https://internal-pypi.example/simple'] });
  assert.equal(list[0], 'https://internal-pypi.example/simple');
  assert.ok(list.some((u) => u.includes('pypi.org')));
  assert.ok(list.some((u) => u.includes('tsinghua')));
});

test('resolveCbhSource：优先托管目录，否则自动复用旧 ~/.local/src/Claude-BugHunter', () => {
  const home = tmp('sg-cbh-home-');
  const legacy = path.join(home, '.local', 'src', 'Claude-BugHunter');
  seedCheckout(legacy);
  const foundLegacy = resolveCbhSource({}, { home, runFn: () => ({ ok: true, stdout: 'abc12345\n', stderr: '' }) });
  assert.equal(foundLegacy.exists, true);
  assert.equal(foundLegacy.isLegacyLocation, true);
  assert.equal(foundLegacy.skillCount, 2);
  assert.ok(foundLegacy.patternsDir);

  const managed = path.join(home, '.config', 'shipgate', 'engines', 'claude-bughunter');
  seedCheckout(managed);
  const foundManaged = resolveCbhSource({}, { home, runFn: () => ({ ok: true, stdout: 'def67890\n', stderr: '' }) });
  assert.equal(foundManaged.sourceDir, managed);
  assert.equal(foundManaged.isLegacyLocation, false);
});

test('syncCbhSource：首源超时失败时自动切下一国内镜像，且原子落盘不留坏目录', () => {
  const home = tmp('sg-cbh-sync-');
  const targetDir = path.join(home, '.config', 'shipgate', 'engines', 'claude-bughunter');
  const seenUrls = [];
  const fakeRun = (cmd, args) => {
    if (cmd === 'git' && args[0] === 'clone') {
      const url = args[3];
      const dest = args[4];
      seenUrls.push(url);
      if (seenUrls.length === 1) {
        fs.mkdirSync(dest, { recursive: true });
        return { ok: false, code: 128, stdout: '', stderr: 'fatal: unable to access github.com' };
      }
      seedCheckout(dest);
      return { ok: true, code: 0, stdout: '', stderr: '' };
    }
    if (cmd === 'git' && args.includes('rev-parse')) {
      return { ok: true, code: 0, stdout: '1122334455\n', stderr: '' };
    }
    return { ok: true, code: 0, stdout: '', stderr: '' };
  };

  const res = syncCbhSource({ targetDir, home, runFn: fakeRun });
  assert.equal(res.ok, true);
  assert.equal(res.action, 'cloned');
  assert.equal(seenUrls.length, 2, '首源失败后应切到第二源');
  assert.equal(res.attempts.length, 1);
  assert.equal(fs.existsSync(path.join(targetDir, 'pyproject.toml')), true);
  const leftovers = fs.readdirSync(path.dirname(targetDir)).filter((n) => n.includes('.tmp-'));
  assert.deepEqual(leftovers, [], '不得残留临时目录');
});

test('installCbhCli：pipx 失败后回退 pip 并跨 PyPI 镜像重试', () => {
  const calls = [];
  const res = installCbhCli('/tmp/cbh-src', {
    whichFn: (bin) => (bin === 'pipx' ? '/bin/pipx' : bin === 'python' || bin === 'python3' ? '/bin/python' : null),
    runFn: (bin, args) => {
      calls.push({ bin, args });
      if (bin === '/bin/pipx') return { ok: false, code: 1, stdout: '', stderr: 'pipx failed' };
      const idx = args[args.indexOf('-i') + 1];
      if (idx.includes('pypi.org')) return { ok: false, code: 1, stdout: '', stderr: 'timeout' };
      return { ok: true, code: 0, stdout: 'Successfully installed', stderr: '' };
    },
  });
  assert.equal(res.ok, true);
  assert.equal(res.method, 'pip');
  assert.match(res.index, /tsinghua/);
  assert.equal(res.attempts.length, 2);
});

test('probeReconTools：区分 Python httpx 与 ProjectDiscovery Go 版 httpx', () => {
  const pyOnly = probeReconTools({
    whichFn: (b) => (b === 'httpx' ? '/usr/bin/httpx' : null),
    runFn: () => ({ ok: false, code: 2, stdout: '', stderr: 'Usage: httpx [OPTIONS] URL' }),
  });
  assert.equal(pyOnly.httpx.ok, false);
  assert.equal(pyOnly.httpx.kind, 'python-or-other');

  const pd = probeReconTools({
    whichFn: (b) => (b === 'httpx' ? '/go/bin/httpx' : null),
    runFn: () => ({ ok: true, code: 0, stdout: '[INF] Current Version: v1.6.10 (ProjectDiscovery)', stderr: '' }),
  });
  assert.equal(pd.httpx.ok, true);
  assert.equal(pd.httpx.kind, 'projectdiscovery');
});

test('checkCbhUpstream：离线不抛栈；检测到新提交报 outdated', async () => {
  const home = tmp('sg-cbh-up-');
  const cache = tmp('sg-cbh-cache-');
  seedCheckout(path.join(home, '.config', 'shipgate', 'engines', 'claude-bughunter'));

  const offline = await checkCbhUpstream({
    home,
    baseCacheDir: cache,
    force: true,
    runFn: () => ({ ok: true, stdout: 'aaa111\n', stderr: '' }),
    fetchFn: async () => {
      throw new Error('network down');
    },
  });
  assert.equal(offline.ok, false);
  assert.match(offline.error, /network down/);

  const updated = await checkCbhUpstream({
    home,
    baseCacheDir: cache,
    force: true,
    runFn: () => ({ ok: true, stdout: 'aaa111\n', stderr: '' }),
    fetchFn: async () => ({ ok: true, json: async () => ({ sha: 'bbb222' }) }),
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.outdated, true);
  assert.equal(updated.updateCommand, 'shipgate engines update cbh');
});

test('buildGithubCandidates：network mirror 报告时健康镜像优先、原生地址兜底', () => {
  const network = {
    github: {
      strategy: 'mirror',
      direct: { url: 'https://github.com', ok: false },
      probes: [
        { url: 'https://github.com', ok: false, latencyMs: 0, direct: true },
        { url: 'https://ghfast.top/', ok: true, latencyMs: 20 },
        { url: 'https://gh-proxy.com/', ok: true, latencyMs: 80 },
        { url: 'https://mirror.ghproxy.com/', ok: false, latencyMs: 0 },
      ],
    },
  };
  const list = buildGithubCandidates({ envMirror: '', cfgMirrors: [], network });
  assert.equal(list[0], `https://ghfast.top/${CBH_REPO_GIT}`);
  assert.equal(list[1], `https://gh-proxy.com/${CBH_REPO_GIT}`);
  assert.ok(list.includes(CBH_REPO_GIT));
});

test('installCbhCli：network.pypi mirror 策略时国内 PyPI 源优先', () => {
  const network = {
    pypi: {
      strategy: 'mirror',
      direct: { url: 'https://pypi.org/simple', ok: true, latencyMs: 2000 },
      probes: [
        { url: 'https://pypi.org/simple', ok: true, latencyMs: 2000, direct: true },
        { url: 'https://pypi.tuna.tsinghua.edu.cn/simple', ok: true, latencyMs: 40 },
        { url: 'https://mirrors.aliyun.com/pypi/simple', ok: false, latencyMs: 500 },
      ],
    },
  };
  const indices = [];
  const res = installCbhCli('/tmp/cbh-src', {
    network,
    whichFn: (bin) => (bin === 'python' || bin === 'python3' ? '/bin/python' : null),
    runFn: (bin, args) => {
      indices.push(args[args.indexOf('-i') + 1]);
      return { ok: true, code: 0, stdout: 'ok', stderr: '' };
    },
  });
  assert.equal(res.ok, true);
  assert.match(res.index, /tsinghua/);
  assert.equal(indices[0], 'https://pypi.tuna.tsinghua.edu.cn/simple');
});
