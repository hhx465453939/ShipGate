import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { scratch as tmp } from './tmpdir.mjs';
import {
  MIDSCENE_REPO_URL,
  MIDSCENE_SKILLS_REPO_GIT,
  MIDSCENE_SKILLS_REPO_URL,
  checkMidsceneModelEnv,
  checkMidsceneUpstream,
  checkNodeCompatForMidscene,
  installMidsceneCli,
  isValidMidsceneSkillsCheckout,
  resolveMidsceneSource,
  syncMidsceneSkills,
} from '../src/lib/midscene.mjs';
import { DEFAULT_CHROME_DOWNLOAD_MIRROR, DEFAULT_NPM_DIRECT } from '../src/lib/network.mjs';

function seedSkills(dir, names = ['browser', 'vitest-midscene-e2e']) {
  for (const name of names) {
    fs.mkdirSync(path.join(dir, 'skills', name), { recursive: true });
    fs.writeFileSync(path.join(dir, 'skills', name, 'SKILL.md'), `name: ${name}\n`);
  }
}

test('resolveMidsceneSource：托管目录不存在 → exists false；落盘技能后统计技能列表', () => {
  const home = tmp('sg-ms-src-');
  const empty = resolveMidsceneSource({}, { home });
  assert.equal(empty.exists, false);
  assert.equal(empty.skillCount, 0);

  const dir = path.join(home, '.config', 'shipgate', 'engines', 'midscene-skills');
  seedSkills(dir, ['vitest-midscene-e2e', 'browser']);
  const found = resolveMidsceneSource({}, { home });
  assert.equal(found.exists, true);
  assert.equal(found.skillCount, 2);
  assert.deepEqual(found.skills, ['browser', 'vitest-midscene-e2e']);
  assert.equal(found.repoUrl, MIDSCENE_REPO_URL);
  assert.equal(found.skillsRepoUrl, MIDSCENE_SKILLS_REPO_URL);
  assert.equal(isValidMidsceneSkillsCheckout(dir), true);
});

test('syncMidsceneSkills：镜像优先克隆，失败 fallback 原生 GitHub，原子落盘并复位 origin', () => {
  const home = tmp('sg-ms-clone-');
  const targetDir = path.join(home, 'engines', 'midscene-skills');
  const seen = [];
  const remoteCalls = [];
  const fakeRun = (cmd, args) => {
    if (cmd === 'git' && args[0] === 'clone') {
      const url = args[3];
      const dest = args[4];
      seen.push(url);
      if (seen.length === 1) {
        fs.mkdirSync(dest, { recursive: true });
        return { ok: false, code: 128, stdout: '', stderr: 'fatal: unable to access mirror' };
      }
      seedSkills(dest);
      return { ok: true, code: 0, stdout: '', stderr: '' };
    }
    if (cmd === 'git' && args.includes('remote')) {
      remoteCalls.push(args);
      return { ok: true, code: 0, stdout: '', stderr: '' };
    }
    if (cmd === 'git' && args.includes('rev-parse')) {
      return { ok: true, code: 0, stdout: 'abc123\n', stderr: '' };
    }
    return { ok: true, code: 0, stdout: '', stderr: '' };
  };
  const network = {
    github: {
      strategy: 'mirror',
      direct: { url: 'https://github.com', ok: false },
      probes: [
        { url: 'https://github.com', ok: false, latencyMs: 0, direct: true },
        { url: 'https://ghfast.top/', ok: true, latencyMs: 20 },
        { url: 'https://gh-proxy.com/', ok: false, latencyMs: 0 },
        { url: 'https://mirror.ghproxy.com/', ok: false, latencyMs: 0 },
      ],
    },
  };
  const res = syncMidsceneSkills({
    targetDir,
    home,
    network,
    runFn: fakeRun,
    whichFn: (b) => (b === 'git' ? '/usr/bin/git' : null),
  });
  assert.equal(res.ok, true);
  assert.equal(res.action, 'cloned');
  assert.equal(seen[0], `https://ghfast.top/${MIDSCENE_SKILLS_REPO_GIT}`);
  assert.equal(seen[1], MIDSCENE_SKILLS_REPO_GIT);
  assert.equal(res.usedUrl, MIDSCENE_SKILLS_REPO_GIT);
  assert.ok(remoteCalls.some((args) => args.includes(MIDSCENE_SKILLS_REPO_GIT)));
  assert.equal(fs.existsSync(path.join(targetDir, 'skills', 'browser', 'SKILL.md')), true);
  assert.deepEqual(fs.readdirSync(path.dirname(targetDir)).filter((n) => n.includes('.tmp-')), []);
});

test('syncMidsceneSkills：脏目录拒绝覆盖；无 git 立即返回 no-git', () => {
  const home = tmp('sg-ms-dirty-');
  const dir = path.join(home, 'midscene-skills');
  seedSkills(dir);
  fs.mkdirSync(path.join(dir, '.git'));
  const res = syncMidsceneSkills({
    targetDir: dir,
    home,
    whichFn: (b) => (b === 'git' ? '/usr/bin/git' : null),
    runFn: (cmd, args) => {
      if (args.includes('status')) return { ok: true, code: 0, stdout: ' M skills/browser/SKILL.md\n', stderr: '' };
      return { ok: true, code: 0, stdout: 'abc123\n', stderr: '' };
    },
  });
  assert.equal(res.ok, false);
  assert.equal(res.action, 'dirty');

  const noGit = syncMidsceneSkills({ targetDir: path.join(home, 'x'), home, whichFn: () => null });
  assert.equal(noGit.ok, false);
  assert.equal(noGit.action, 'no-git');
});

test('installMidsceneCli：镜像源优先，探测到浏览器时跳过 Chromium 下载并回退官方源', () => {
  const calls = [];
  const network = {
    npm: {
      strategy: 'mirror',
      direct: { url: `${DEFAULT_NPM_DIRECT}/-/ping`, ok: false },
      probes: [
        { url: `${DEFAULT_NPM_DIRECT}/-/ping`, ok: false, latencyMs: 0, direct: true },
        { url: 'https://registry.npmmirror.com/-/ping', ok: true, latencyMs: 20 },
      ],
    },
  };
  const res = installMidsceneCli({
    network,
    env: {},
    whichFn: (b) => (b === 'npm' ? '/usr/bin/npm' : b === 'chromium' ? '/usr/bin/chromium' : null),
    existsFn: () => false,
    runFn: (cmd, args, opts) => {
      calls.push({ cmd, args, env: opts.env });
      const registry = args[args.indexOf('--registry') + 1];
      if (registry === 'https://registry.npmmirror.com') {
        return { ok: false, code: 1, stdout: '', stderr: '429 rate limited' };
      }
      return { ok: true, code: 0, stdout: 'added 2 packages', stderr: '' };
    },
  });
  assert.equal(res.ok, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].args[calls[0].args.indexOf('--registry') + 1], 'https://registry.npmmirror.com');
  assert.equal(calls[0].env.PUPPETEER_SKIP_DOWNLOAD, 'true');
  assert.equal(res.skippedBrowserDownload, true);
  assert.equal(res.attempts.length, 1);
  assert.equal(res.registry, DEFAULT_NPM_DIRECT);
  assert.equal(res.browser.found, true);
  assert.ok(calls[1].args.includes('@midscene/web'));
  assert.ok(calls[1].args.includes('@midscene/cli'));
});

test('installMidsceneCli：镜像模式且无本机浏览器时注入 Chrome 下载镜像地址而非跳过下载', () => {
  const calls = [];
  const network = {
    npm: {
      strategy: 'mirror',
      direct: { url: `${DEFAULT_NPM_DIRECT}/-/ping`, ok: false },
      probes: [],
    },
  };
  const res = installMidsceneCli({
    network,
    env: {},
    whichFn: (b) => (b === 'npm' ? '/usr/bin/npm' : null),
    existsFn: () => false,
    runFn: (cmd, args, opts) => {
      calls.push({ args, env: opts.env });
      return { ok: true, code: 0, stdout: '', stderr: '' };
    },
  });
  assert.equal(res.ok, true);
  assert.equal(res.skippedBrowserDownload, false);
  assert.equal(calls[0].env.PUPPETEER_SKIP_DOWNLOAD, undefined);
  assert.equal(calls[0].env.PUPPETEER_DOWNLOAD_BASE_URL, DEFAULT_CHROME_DOWNLOAD_MIRROR);
  assert.equal(calls[0].args[calls[0].args.indexOf('--registry') + 1], 'https://registry.npmmirror.com');
});

test('checkNodeCompatForMidscene：按 Midscene 要求判定 Node 版本', () => {
  assert.equal(checkNodeCompatForMidscene('v20.17.0').ok, false);
  assert.equal(checkNodeCompatForMidscene('v20.19.0').ok, true);
  assert.equal(checkNodeCompatForMidscene('v22.12.0').ok, true);
  assert.equal(checkNodeCompatForMidscene('v24.22.1').ok, true);
});

test('checkMidsceneModelEnv：只返回变量名与配置状态，不泄露值', () => {
  const keyVar = 'MIDSCENE_MODEL_API_KEY';
  const demoKey = ['demo', 'midscene', 'key'].join('-');
  const env = {
    [keyVar]: demoKey,
    MIDSCENE_MODEL_NAME: 'deepseek-flash',
  };
  const result = checkMidsceneModelEnv(env);
  assert.equal(result.configured, false);
  assert.deepEqual(result.present, ['MIDSCENE_MODEL_API_KEY', 'MIDSCENE_MODEL_NAME']);
  assert.deepEqual(result.missing, ['MIDSCENE_MODEL_BASE_URL', 'MIDSCENE_MODEL_FAMILY']);
  assert.ok(!JSON.stringify(result).includes(demoKey));

  const complete = checkMidsceneModelEnv({
    ...env,
    MIDSCENE_MODEL_BASE_URL: 'https://example.invalid/v1',
    MIDSCENE_MODEL_FAMILY: 'deepseek',
  });
  assert.equal(complete.configured, true);
  assert.deepEqual(complete.missing, []);
});

test('checkMidsceneUpstream：离线不抛栈；检测到新提交报 outdated', async () => {
  const home = tmp('sg-ms-up-');
  const cache = tmp('sg-ms-cache-');
  const dir = path.join(home, '.config', 'shipgate', 'engines', 'midscene-skills');
  seedSkills(dir);
  fs.mkdirSync(path.join(dir, '.git'));
  const runFn = () => ({ ok: true, code: 0, stdout: 'aaa111\n', stderr: '' });
  const offline = await checkMidsceneUpstream({
    home,
    baseCacheDir: cache,
    force: true,
    runFn,
    fetchFn: async () => {
      throw new Error('network down');
    },
  });
  assert.equal(offline.ok, false);
  assert.match(offline.error, /network down/);

  const updated = await checkMidsceneUpstream({
    home,
    baseCacheDir: cache,
    force: true,
    runFn,
    fetchFn: async () => ({ ok: true, json: async () => ({ sha: 'bbb222' }) }),
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.outdated, true);
  assert.equal(updated.updateCommand, 'shipgate engines update midscene');
});

test('installMidsceneCli：midscene --version 报 puppeteer 缺失时自动安装并复测成功', () => {
  const calls = [];
  let versionCalls = 0;
  const res = installMidsceneCli({
    env: {},
    whichFn: (b) =>
      b === 'npm' ? '/usr/bin/npm' : b === 'midscene' ? '/usr/bin/midscene' : b === 'chromium' ? '/usr/bin/chromium' : null,
    existsFn: () => false,
    runFn: (cmd, args, opts) => {
      calls.push({ cmd, args, env: opts.env });
      if (cmd === '/usr/bin/midscene') {
        versionCalls += 1;
        if (versionCalls === 1) {
          return {
            ok: false,
            code: 1,
            stdout: '',
            stderr: "Error: Cannot find module 'puppeteer'\nRequire stack:\n- demo",
          };
        }
        return { ok: true, code: 0, stdout: '1.20.1\n', stderr: '' };
      }
      return { ok: true, code: 0, stdout: '', stderr: '' };
    },
  });
  assert.equal(res.ok, true);
  assert.equal(res.healedPuppeteer, true);
  assert.equal(versionCalls, 2);
  const heal = calls.find((call) => call.cmd === '/usr/bin/npm' && call.args.includes('puppeteer'));
  assert.ok(heal, '应触发 npm i -g puppeteer');
  assert.equal(heal.args[heal.args.indexOf('--registry') + 1], 'https://registry.npmjs.org');
  assert.equal(heal.env.PUPPETEER_SKIP_DOWNLOAD, 'true');
});

test('installMidsceneCli：midscene --version 直接通过时不安装 puppeteer', () => {
  const calls = [];
  const res = installMidsceneCli({
    env: {},
    whichFn: (b) =>
      b === 'npm' ? '/usr/bin/npm' : b === 'midscene' ? '/usr/bin/midscene' : b === 'chromium' ? '/usr/bin/chromium' : null,
    existsFn: () => false,
    runFn: (cmd, args, opts) => {
      calls.push({ cmd, args, env: opts.env });
      if (cmd === '/usr/bin/midscene') return { ok: true, code: 0, stdout: '1.20.1\n', stderr: '' };
      return { ok: true, code: 0, stdout: '', stderr: '' };
    },
  });
  assert.equal(res.ok, true);
  assert.equal(res.healedPuppeteer, false);
  assert.equal(calls.some((call) => call.args.includes('puppeteer')), false);
});
