import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { scratch as tmp } from './tmpdir.mjs';
import {
  FRONTEND_LINKS,
  FRONTEND_SOURCE_REPOS,
  isClonableLicense,
  isValidSourceCheckout,
  managedFrontendKitDir,
  resolveFrontendKitSource,
  syncFrontendKit,
  writeFrontendKitIndex,
} from '../src/lib/frontend-kit.mjs';

function seedLib(dir, { marker = 'package.json', git = true } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  if (marker) fs.writeFileSync(path.join(dir, marker), '{"name":"demo"}\n');
  if (git) fs.mkdirSync(path.join(dir, '.git'), { recursive: true });
}

test('路由 skill：含视频项目/动效/组件触发词，references 含全部素材开发链接与动效咒语', () => {
  const skillDir = path.resolve(import.meta.dirname, '..', 'skills', 'shipgate-frontend-kit');
  const skill = fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8');
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(skill);
  assert.ok(front, 'SKILL.md 缺少 frontmatter');
  assert.match(front[1], /^name:\s*shipgate-frontend-kit$/m);
  const desc = /^description:\s*(.+)$/m.exec(front[1])?.[1] ?? '';
  assert.ok(desc.length > 0);
  assert.ok([...`shipgate-frontend-kit${desc}`].length <= 1024);
  assert.match(desc, /视频项目/);
  assert.match(desc, /动效|组件/);

  const materials = fs.readFileSync(path.join(skillDir, 'references', 'material-links.md'), 'utf8');
  for (const link of FRONTEND_LINKS) {
    assert.ok(materials.includes(link.url), `material-links.md 缺少开发链接：${link.url}`);
  }
  assert.match(skill, /视频项目/);
  assert.match(skill, /不.*复制进视频项目仓库|路由定位/);
  assert.match(skill, /shipgate kits install frontend/);

  const recipes = fs.readFileSync(path.join(skillDir, 'references', 'motion-recipes.md'), 'utf8');
  assert.match(recipes, /cubic-bezier\(0\.16,1,0\.3,1\)/);
  assert.match(recipes, /大厂味/);
  assert.match(recipes, /只动 transform \/ opacity|只动\s*`?transform`?/);

  const matrix = fs.readFileSync(path.join(skillDir, 'references', 'selection-matrix.md'), 'utf8');
  assert.match(matrix, /shadcn\/ui/);
  assert.match(matrix, /Motion/);
  assert.ok(fs.readdirSync(skillDir).every((name) => name === 'SKILL.md' || name === 'references'));
});

test('白名单守卫：source 全部 MIT 且可克隆；受限/大仓/灵感素材只在 links 中', () => {
  assert.ok(FRONTEND_SOURCE_REPOS.length >= 5);
  for (const repo of FRONTEND_SOURCE_REPOS) {
    assert.equal(repo.license, 'MIT', `${repo.id} 许可不是 MIT`);
    assert.equal(isClonableLicense(repo.license), true);
    assert.match(repo.repoUrl, /^https:\/\/github\.com\//);
    assert.equal(repo.repoGit, `${repo.repoUrl}.git`);
  }
  assert.equal(isClonableLicense('GPL-3.0'), false);
  assert.equal(isClonableLicense(''), false);

  const sourceIds = new Set(FRONTEND_SOURCE_REPOS.map((repo) => repo.id));
  for (const linkOnly of ['gsap', 'aceternity-ui', 'threejs', 'semi-design', 'css-inspiration', 'codrops', 'awwwards']) {
    assert.equal(sourceIds.has(linkOnly), false, `${linkOnly} 不应被克隆`);
    assert.ok(FRONTEND_LINKS.some((link) => link.id === linkOnly), `${linkOnly} 应出现在开发链接`);
  }
  assert.ok(FRONTEND_LINKS.length >= 10);
  for (const link of FRONTEND_LINKS) {
    assert.match(link.url, /^https:\/\//);
    assert.ok(link.licenseNote && link.usage, `${link.id} 缺少许可或用法说明`);
  }
});

test('managedFrontendKitDir：默认落在 stateDir 下 kits/frontend，配置可覆盖', () => {
  const home = tmp('sg-fk-dir-');
  assert.equal(managedFrontendKitDir({}, { home }), path.join(home, '.config', 'shipgate', 'kits', 'frontend'));
  const custom = path.join(home, 'custom-kit');
  assert.equal(managedFrontendKitDir({ kits: { frontendDir: custom } }, { home }), custom);
});

test('resolveFrontendKitSource：空目录未安装；种子库后统计 libCount / missing / head / dirty', () => {
  const home = tmp('sg-fk-src-');
  const empty = resolveFrontendKitSource({}, { home });
  assert.equal(empty.exists, false);
  assert.equal(empty.libCount, 0);
  assert.equal(empty.missing.length, FRONTEND_SOURCE_REPOS.length);

  const dir = managedFrontendKitDir({}, { home });
  for (const repo of FRONTEND_SOURCE_REPOS) seedLib(path.join(dir, repo.id));
  const seen = [];
  const runFn = (cmd, args) => {
    seen.push(args.join(' '));
    if (args.includes('rev-parse')) return { ok: true, code: 0, stdout: 'abcdef123456\n', stderr: '' };
    if (args.includes('status')) {
      return { ok: true, code: 0, stdout: args[1] === path.join(dir, 'lenis') ? ' M README.md\n' : '', stderr: '' };
    }
    return { ok: false, code: 1, stdout: '', stderr: '' };
  };
  const found = resolveFrontendKitSource({}, { home, runFn });
  assert.equal(found.exists, true);
  assert.equal(found.libCount, FRONTEND_SOURCE_REPOS.length);
  assert.deepEqual(found.missing, []);
  assert.equal(found.libs[0].head, 'abcdef123456');
  assert.equal(found.libs.find((lib) => lib.id === 'lenis').dirty, true);
  assert.equal(found.indexFile, path.join(dir, 'INDEX.md'));
  assert.ok(seen.some((line) => line.includes('status')));
});

test('isValidSourceCheckout：缺少 marker 或空目录判无效', () => {
  const home = tmp('sg-fk-valid-');
  assert.equal(isValidSourceCheckout(path.join(home, 'nope')), false);
  fs.mkdirSync(path.join(home, 'empty'));
  assert.equal(isValidSourceCheckout(path.join(home, 'empty')), false);
  fs.writeFileSync(path.join(home, 'empty', 'README.md'), 'x');
  assert.equal(isValidSourceCheckout(path.join(home, 'empty'), { marker: 'package.json' }), false);
  fs.writeFileSync(path.join(home, 'empty', 'package.json'), '{}');
  assert.equal(isValidSourceCheckout(path.join(home, 'empty'), { marker: 'package.json' }), true);
});

test('syncFrontendKit：镜像优先克隆、sparse-checkout、失败 fallback、原子落盘并生成 INDEX.md', () => {
  const home = tmp('sg-fk-clone-');
  const seenClones = [];
  const remoteCalls = [];
  const sparseCalls = [];
  const fakeRun = (cmd, args) => {
    if (cmd !== 'git') return { ok: false, code: 1, stdout: '', stderr: 'unexpected cmd' };
    if (args[0] === 'clone') {
      const url = args[args.length - 2];
      const dest = args[args.length - 1];
      seenClones.push({ args, url });
      if (url.includes('ghfast.top')) return { ok: false, code: 128, stdout: '', stderr: 'fatal: unable to access mirror' };
      fs.mkdirSync(dest, { recursive: true });
      fs.writeFileSync(path.join(dest, 'package.json'), '{"name":"demo"}\n');
      return { ok: true, code: 0, stdout: '', stderr: '' };
    }
    if (args.includes('sparse-checkout')) {
      sparseCalls.push(args);
      return { ok: true, code: 0, stdout: '', stderr: '' };
    }
    if (args.includes('remote')) {
      remoteCalls.push(args);
      return { ok: true, code: 0, stdout: '', stderr: '' };
    }
    if (args.includes('rev-parse')) return { ok: true, code: 0, stdout: 'deadbeef\n', stderr: '' };
    return { ok: false, code: 1, stdout: '', stderr: '' };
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
  const res = syncFrontendKit({
    network,
    targets: ['shadcn-ui'],
    home,
    runFn: fakeRun,
    whichFn: (bin) => (bin === 'git' ? '/usr/bin/git' : null),
  });
  assert.equal(res.ok, true, res.errors?.join('; '));
  assert.equal(res.action, 'cloned');
  assert.equal(res.results.length, 1);
  assert.ok(seenClones[0].url.startsWith('https://ghfast.top/'));
  assert.ok(seenClones.some((call) => call.url === 'https://github.com/shadcn-ui/ui.git'));
  const directSparse = seenClones.find((call) => call.url === 'https://github.com/shadcn-ui/ui.git' && call.args.includes('--sparse'));
  assert.ok(directSparse, '直连成功时应走 sparse 克隆');
  assert.ok(sparseCalls.some((args) => args.includes('apps/v4/registry')));
  assert.ok(remoteCalls.some((args) => args.includes('https://github.com/shadcn-ui/ui.git')));

  const dir = managedFrontendKitDir({}, { home });
  const indexFile = path.join(dir, 'INDEX.md');
  assert.equal(fs.existsSync(indexFile), true);
  const index = fs.readFileSync(indexFile, 'utf8');
  assert.match(index, /shadcn\/ui/);
  assert.match(index, /开发链接/);
  assert.match(index, /GSAP/);
  assert.equal(fs.readdirSync(path.dirname(path.join(dir, 'shadcn-ui'))).some((name) => name.includes('.tmp-')), false);

  const again = writeFrontendKitIndex(dir, { runFn: fakeRun });
  assert.equal(fs.readFileSync(again, 'utf8'), index, 'INDEX.md 应幂等无时间戳');
});

test('syncFrontendKit：脏目录拒绝覆盖；无 git 返回 no-git；未知目标列出可选值', () => {
  const home = tmp('sg-fk-dirty-');
  const dir = managedFrontendKitDir({}, { home });
  seedLib(path.join(dir, 'lenis'));
  const dirtyRes = syncFrontendKit({
    targets: ['lenis'],
    home,
    whichFn: (bin) => (bin === 'git' ? '/usr/bin/git' : null),
    runFn: (cmd, args) => {
      if (args.includes('status')) return { ok: true, code: 0, stdout: ' M skills/x.md\n', stderr: '' };
      return { ok: true, code: 0, stdout: '', stderr: '' };
    },
  });
  assert.equal(dirtyRes.ok, false);
  assert.equal(dirtyRes.action, 'partial');
  assert.equal(dirtyRes.results[0].action, 'dirty');
  assert.match(dirtyRes.results[0].error, /拒绝覆盖/);

  const noGit = syncFrontendKit({ targets: ['lenis'], home, whichFn: () => null });
  assert.equal(noGit.ok, false);
  assert.equal(noGit.action, 'no-git');

  const unknown = syncFrontendKit({ targets: ['nope'], home, whichFn: () => '/usr/bin/git', runFn: () => ({ ok: true, code: 0 }) });
  assert.equal(unknown.action, 'unknown-target');
  assert.match(unknown.errors[0], /未知目标：nope/);
  assert.match(unknown.errors[0], /lenis/);
});

test('syncFrontendKit：已安装库 update 走 fetch + reset 并更新 origin；部分失败仍写 INDEX', () => {
  const home = tmp('sg-fk-update-');
  const dir = managedFrontendKitDir({}, { home });
  seedLib(path.join(dir, 'lenis'));
  const calls = [];
  const runFn = (cmd, args) => {
    calls.push(args.join(' '));
    if (args.includes('status')) return { ok: true, code: 0, stdout: '', stderr: '' };
    if (args.includes('fetch')) return { ok: true, code: 0, stdout: '', stderr: '' };
    if (args.includes('reset')) return { ok: true, code: 0, stdout: '', stderr: '' };
    if (args.includes('rev-parse')) return { ok: true, code: 0, stdout: 'feedface\n', stderr: '' };
    return { ok: true, code: 0, stdout: '', stderr: '' };
  };
  const res = syncFrontendKit({
    targets: ['lenis'],
    home,
    runFn,
    whichFn: (bin) => (bin === 'git' ? '/usr/bin/git' : null),
  });
  assert.equal(res.ok, true);
  assert.equal(res.action, 'updated');
  assert.ok(calls.some((line) => line.includes('fetch --depth 1')));
  assert.ok(calls.some((line) => line.includes('reset --hard FETCH_HEAD')));
  assert.ok(calls.some((line) => line.includes('remote set-url origin https://github.com/darkroomengineering/lenis.git')));
  assert.equal(fs.existsSync(path.join(dir, 'INDEX.md')), true);
});

test('syncFrontendKit：克隆产物缺 marker 不落盘且清理 tmp；部分成功时 ok=false 但仍写索引', () => {
  const home = tmp('sg-fk-badclone-');
  const runFn = (cmd, args) => {
    if (args[0] === 'clone') {
      const dest = args[args.length - 1];
      fs.mkdirSync(dest, { recursive: true });
      fs.writeFileSync(path.join(dest, 'README.md'), 'no package.json here\n');
      return { ok: true, code: 0, stdout: '', stderr: '' };
    }
    if (args.includes('remote') || args.includes('rev-parse') || args.includes('status')) {
      return { ok: true, code: 0, stdout: '', stderr: '' };
    }
    return { ok: false, code: 1, stdout: '', stderr: 'boom' };
  };
  const bad = syncFrontendKit({
    targets: ['lenis'],
    home,
    runFn,
    whichFn: (bin) => (bin === 'git' ? '/usr/bin/git' : null),
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.results[0].action, 'clone-failed');
  assert.match(bad.results[0].attempts[0].error, /缺少 package\.json/);
  const dir = managedFrontendKitDir({}, { home });
  assert.equal(fs.existsSync(path.join(dir, 'lenis')), false);
  assert.equal(fs.existsSync(path.join(dir, 'INDEX.md')), false);

  const home2 = tmp('sg-fk-partial-');
  let call = 0;
  const mixedRun = (cmd, args) => {
    if (args[0] === 'clone') {
      call += 1;
      if (call === 1) {
        const dest = args[args.length - 1];
        fs.mkdirSync(dest, { recursive: true });
        fs.writeFileSync(path.join(dest, 'package.json'), '{}\n');
        return { ok: true, code: 0, stdout: '', stderr: '' };
      }
      return { ok: false, code: 128, stdout: '', stderr: 'network down' };
    }
    if (args.includes('rev-parse')) return { ok: true, code: 0, stdout: 'cafebabe\n', stderr: '' };
    return { ok: true, code: 0, stdout: '', stderr: '' };
  };
  const partial = syncFrontendKit({
    targets: ['lenis', 'animejs'],
    home: home2,
    runFn: mixedRun,
    whichFn: (bin) => (bin === 'git' ? '/usr/bin/git' : null),
  });
  assert.equal(partial.ok, false);
  assert.equal(partial.action, 'partial');
  assert.equal(partial.results[0].ok, true);
  assert.equal(partial.results[1].ok, false);
  assert.equal(fs.existsSync(path.join(managedFrontendKitDir({}, { home: home2 }), 'INDEX.md')), true);
});
