import fs from 'node:fs';
import path from 'node:path';
import { HOME, expand } from './cfg.mjs';
import { stateDir } from './state.mjs';
import { exists, writeText } from './fsx.mjs';
import { run, which } from './exec.mjs';
import { orderGithubCandidates } from './network.mjs';

export const FRONTEND_KIT_ID = 'frontend';
export const FRONTEND_KIT_NAME = '前端参考库';
export const SOURCE_LICENSES = ['MIT'];

/**
 * 只有 MIT 白名单内的仓库会在部署时浅克隆；非 MIT、超大仓与灵感素材只作为
 * 开发链接登记在 FRONTEND_LINKS，绝不把源码拉进本机参考库或 ShipGate 仓库。
 */
export const FRONTEND_SOURCE_REPOS = [
  {
    id: 'shadcn-ui',
    name: 'shadcn/ui',
    repoUrl: 'https://github.com/shadcn-ui/ui',
    license: 'MIT',
    description: '现代组件底座（copy-paste 模式）',
    marker: 'package.json',
    sparsePaths: ['apps/v4/registry', 'apps/v4/content', 'apps/v4/components', 'apps/v4/app', 'packages/registry'],
  },
  {
    id: 'magicui',
    name: 'Magic UI',
    repoUrl: 'https://github.com/magicuidesign/magicui',
    license: 'MIT',
    description: '炫酷展示型动效组件（文字揭示、光束、聚光灯、号码牌等）',
    marker: 'package.json',
    sparsePaths: ['apps/www/registry', 'apps/www/content', 'apps/www/components', 'apps/www/app'],
  },
  {
    id: 'motion',
    name: 'Motion',
    repoUrl: 'https://github.com/motiondivision/motion',
    license: 'MIT',
    description: 'React 动效引擎（原 Framer Motion）',
    marker: 'package.json',
    sparsePaths: ['packages/motion', 'packages/framer-motion', 'packages/motion-dom', 'packages/motion-utils', 'dev/react'],
  },
  {
    id: 'lenis',
    name: 'Lenis',
    repoUrl: 'https://github.com/darkroomengineering/lenis',
    license: 'MIT',
    description: '丝滑滚动库（平滑惯性滚动）',
    marker: 'package.json',
  },
  {
    id: 'animejs',
    name: 'anime.js',
    repoUrl: 'https://github.com/juliangarnier/anime',
    license: 'MIT',
    description: '轻量万能动效引擎（CSS/SVG/DOM/对象）',
    marker: 'package.json',
    sparsePaths: ['src', 'examples'],
  },
  {
    id: 'antv-infographic',
    name: 'AntV Infographic',
    repoUrl: 'https://github.com/antvis/Infographic',
    license: 'MIT',
    description: '信息图 / 长图生成与 AI 友好技能包',
    marker: 'package.json',
  },
  {
    id: 'inspira-ui',
    name: 'Inspira UI',
    repoUrl: 'https://github.com/unovue/inspira-ui',
    license: 'MIT',
    description: 'Vue / Nuxt 生态的动效组件平替',
    marker: 'package.json',
  },
].map((entry) => ({ ...entry, repoGit: `${entry.repoUrl}.git` }));

/** 只做开发链接、不克隆源码的资源（协议受限、体积过大或学习/素材站）。 */
export const FRONTEND_LINKS = [
  {
    id: 'gsap',
    name: 'GSAP + ScrollTrigger',
    url: 'https://github.com/greensock/GSAP',
    category: 'motion',
    licenseNote: '自定义免费许可（非 OSI 标准开源）；项目内 npm i gsap 依赖，不打包源码进仓库',
    usage: '时间线动画、滚动叙事、视差、字符分割揭示；商用可免费使用但不要把源码打包进开源仓库',
  },
  {
    id: 'aceternity-ui',
    name: 'Aceternity UI',
    url: 'https://ui.aceternity.com',
    category: 'component',
    licenseNote: '无官方公开 GitHub 仓库；组件免费复制，但禁止模板整体转售/再分发',
    usage: '3D 卡片、光束背景、星空 canvas；可借鉴自研，开源项目集成优先用 Magic UI 平替',
  },
  {
    id: 'threejs',
    name: 'three.js',
    url: 'https://github.com/mrdoob/three.js',
    category: 'motion',
    licenseNote: 'MIT，但仓库巨大；项目内 npm 安装使用，这里只留开发链接',
    usage: 'WebGL 3D 事实标准；产品 360° 展示、3D 场景、视觉实验',
  },
  {
    id: 'semi-design',
    name: 'Semi Design',
    url: 'https://github.com/DouyinFE/semi-design',
    category: 'component',
    licenseNote: '自定义许可文件；集成前人工核对 LICENSE',
    usage: '中文文档友好的企业后台组件体系',
  },
  {
    id: 'magic-mcp',
    name: '21st.dev / magic-mcp',
    url: 'https://github.com/21st-dev/magic-mcp',
    category: 'component',
    licenseNote: 'ISC；21st.dev 官方 MCP，让 Agent 对话中检索并写入组件',
    usage: 'Agent 工作流可选集成路径（不随参考库自动安装）',
  },
  {
    id: 'css-inspiration',
    name: 'CSS-Inspiration',
    url: 'https://github.com/chokcoco/CSS-Inspiration',
    category: 'inspiration',
    licenseNote: '仓库未标 SPDX，内容免费学习；引用代码段前先核对',
    usage: '纯 CSS 实现各类视觉效果的中文技巧库',
  },
  {
    id: 'codrops',
    name: 'Codrops',
    url: 'https://tympanus.net/codrops/',
    category: 'inspiration',
    licenseNote: '每个前沿效果带完整 demo+教程；部分 demo 许可为 CC BY-NC，借鉴思路安全',
    usage: '滚动叙事、WebGL 转场、文字变形教程与源码（https://github.com/codrops）',
  },
  {
    id: 'codepen',
    name: 'CodePen',
    url: 'https://codepen.io',
    category: 'inspiration',
    licenseNote: '单文件效果活字典；按点赞排序淘金，按作者许可使用',
    usage: '搜索 gsap / scroll / text reveal 等真实效果片段',
  },
  {
    id: 'awwwards',
    name: 'Awwwards',
    url: 'https://www.awwwards.com',
    category: 'inspiration',
    licenseNote: '获奖网站日榜（仅参考，不复制内容）',
    usage: '每天刷 10 分钟养眼，截图存档作为视觉基准',
  },
  {
    id: 'godly',
    name: 'godly.website',
    url: 'https://godly.website',
    category: 'inspiration',
    licenseNote: '精选高级感网站索引（仅参考）',
    usage: '寻找高级感网站与版式/动效参考',
  },
  {
    id: 'lottiefiles',
    name: 'LottieFiles',
    url: 'https://lottiefiles.com',
    category: 'asset',
    licenseNote: 'AE 动画导出 JSON 素材站；素材按其单条许可使用',
    usage: '插画级动效零代码成本（配 lottie-web）',
  },
  {
    id: 'threejs-journey',
    name: 'three.js Journey',
    url: 'https://threejs-journey.com',
    category: 'learning',
    licenseNote: '付费课程（学习资源链接，不随库分发）',
    usage: 'three.js 学习参考路径',
  },
];

function firstLine(text) {
  return String(text ?? '').trim().split('\n')[0];
}

function normalizedLicense(value) {
  return String(value ?? '').trim();
}

/** 测试与运行期共用的许可守卫：只有白名单许可允许作为 source 克隆。 */
export function isClonableLicense(license) {
  return SOURCE_LICENSES.includes(normalizedLicense(license));
}

export function managedFrontendKitDir(cfg = {}, { home = HOME, baseStateDir = null } = {}) {
  if (cfg?.kits?.frontendDir) return expand(cfg.kits.frontendDir);
  const root = baseStateDir ?? (home === HOME ? stateDir() : path.join(home, '.config', 'shipgate'));
  return path.join(root, 'kits', FRONTEND_KIT_ID);
}

export function isValidSourceCheckout(dir, entry = {}) {
  if (!dir || !exists(dir)) return false;
  try {
    if (fs.readdirSync(dir).length === 0) return false;
  } catch {
    return false;
  }
  const marker = entry?.marker ?? 'package.json';
  return exists(path.join(dir, marker));
}

export function frontendKitCatalog() {
  return { sources: FRONTEND_SOURCE_REPOS, links: FRONTEND_LINKS };
}

function gitHead(dir, runFn = run) {
  if (!exists(path.join(dir, '.git'))) return null;
  const res = runFn('git', ['-C', dir, 'rev-parse', 'HEAD'], { timeout: 10_000 });
  return res.ok ? String(res.stdout ?? '').trim() : null;
}

export function resolveFrontendKitSource(cfg = {}, { home = HOME, baseStateDir = null, runFn = run } = {}) {
  const managedDir = managedFrontendKitDir(cfg, { home, baseStateDir });
  const env = { GIT_TERMINAL_PROMPT: '0' };
  const libs = FRONTEND_SOURCE_REPOS.map((repo) => {
    const dir = path.join(managedDir, repo.id);
    const present = isValidSourceCheckout(dir, repo);
    let head = null;
    let dirty = false;
    if (present && exists(path.join(dir, '.git'))) {
      head = gitHead(dir, runFn);
      const status = runFn('git', ['-C', dir, 'status', '--porcelain'], { timeout: 10_000, env });
      dirty = status.ok && String(status.stdout ?? '').trim().length > 0;
    }
    return {
      id: repo.id,
      name: repo.name,
      repoUrl: repo.repoUrl,
      license: repo.license,
      description: repo.description,
      dir,
      exists: present,
      head,
      dirty,
    };
  });
  const presentLibs = libs.filter((lib) => lib.exists);
  return {
    managedDir,
    exists: presentLibs.length > 0,
    libs,
    libCount: presentLibs.length,
    missing: libs.filter((lib) => !lib.exists).map((lib) => lib.id),
    links: FRONTEND_LINKS,
    indexFile: path.join(managedDir, 'INDEX.md'),
  };
}

function selectTargets(targets) {
  if (targets === null || targets === undefined || targets === 'all' || targets === FRONTEND_KIT_ID) {
    return { repos: FRONTEND_SOURCE_REPOS, unknown: [] };
  }
  const list = Array.isArray(targets) ? targets : [targets];
  const byId = new Map(FRONTEND_SOURCE_REPOS.map((repo) => [repo.id, repo]));
  const picked = [];
  const seen = new Set();
  const unknown = [];
  for (const raw of list) {
    const id = String(raw);
    if (id === 'all' || id === FRONTEND_KIT_ID) {
      for (const repo of FRONTEND_SOURCE_REPOS) {
        if (!seen.has(repo.id)) {
          picked.push(repo);
          seen.add(repo.id);
        }
      }
      continue;
    }
    const repo = byId.get(id);
    if (!repo) {
      unknown.push(id);
      continue;
    }
    if (!seen.has(repo.id)) {
      picked.push(repo);
      seen.add(repo.id);
    }
  }
  return { repos: picked, unknown };
}

function syncOneRepo(repo, { dest, candidates, runFn, timeout, env }) {
  const attempts = [];
  if (!isClonableLicense(repo.license)) {
    return {
      ok: false,
      action: 'blocked-license',
      id: repo.id,
      dir: dest,
      attempts,
      error: `${repo.name} 许可 ${repo.license} 不在允许克隆的白名单（${SOURCE_LICENSES.join('/')}）`,
    };
  }

  if (exists(dest) && exists(path.join(dest, '.git'))) {
    const dirty = runFn('git', ['-C', dest, 'status', '--porcelain'], { timeout: 10_000, env });
    if (dirty.ok && String(dirty.stdout ?? '').trim().length > 0) {
      return {
        ok: false,
        action: 'dirty',
        id: repo.id,
        dir: dest,
        attempts,
        error: `本机参考库目录有未提交改动，拒绝覆盖：${dest}`,
      };
    }
    for (const url of candidates) {
      const fetchRes = runFn('git', ['-C', dest, 'fetch', '--depth', '1', url, 'HEAD'], { timeout, env });
      if (fetchRes.ok) {
        const resetRes = runFn('git', ['-C', dest, 'reset', '--hard', 'FETCH_HEAD'], { timeout: 15_000, env });
        if (resetRes.ok) {
          runFn('git', ['-C', dest, 'remote', 'set-url', 'origin', repo.repoGit], { timeout: 10_000, env });
          return { ok: true, action: 'updated', id: repo.id, dir: dest, usedUrl: url, head: gitHead(dest, runFn), attempts };
        }
        attempts.push({ url, error: firstLine(resetRes.stderr || resetRes.stdout || 'git reset failed') });
        continue;
      }
      attempts.push({ url, error: firstLine(fetchRes.stderr || fetchRes.stdout || `exit ${fetchRes.code}`) });
    }
    return {
      ok: false,
      action: 'update-failed',
      id: repo.id,
      dir: dest,
      attempts,
      error: `所有源均更新失败（已试 ${attempts.length} 个地址）`,
    };
  }

  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmpDir = `${dest}.tmp-${process.pid}-${Date.now()}-${repo.id}`;
  try {
    for (const url of candidates) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      let res;
      if (Array.isArray(repo.sparsePaths) && repo.sparsePaths.length > 0) {
        res = runFn('git', ['clone', '--depth', '1', '--filter=blob:none', '--sparse', url, tmpDir], { timeout, env });
        if (res.ok) {
          const sparse = runFn('git', ['-C', tmpDir, 'sparse-checkout', 'set', ...repo.sparsePaths], { timeout, env });
          if (!sparse.ok) {
            attempts.push({ url, error: firstLine(sparse.stderr || sparse.stdout || 'sparse-checkout failed') });
            res = { ok: false, code: sparse.code ?? -1, stdout: '', stderr: '' };
          }
        }
      }
      if (!res || !res.ok) {
        fs.rmSync(tmpDir, { recursive: true, force: true });
        res = runFn('git', ['clone', '--depth', '1', url, tmpDir], { timeout, env });
      }
      if (res.ok && isValidSourceCheckout(tmpDir, repo)) {
        runFn('git', ['-C', tmpDir, 'remote', 'set-url', 'origin', repo.repoGit], { timeout: 10_000, env });
        if (exists(dest)) fs.rmSync(dest, { recursive: true, force: true });
        fs.renameSync(tmpDir, dest);
        return { ok: true, action: 'cloned', id: repo.id, dir: dest, usedUrl: url, head: gitHead(dest, runFn), attempts };
      }
      const error = res.ok
        ? `克隆产物缺少 ${repo.marker ?? 'package.json'}`
        : firstLine(res.stderr || res.stdout || `exit ${res.code}`);
      attempts.push({ url, error });
    }
    return {
      ok: false,
      action: 'clone-failed',
      id: repo.id,
      dir: dest,
      attempts,
      error: `所有 GitHub / 镜像源均克隆失败（已试 ${attempts.length} 个地址）`,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function writeFrontendKitIndex(dir, { runFn = run } = {}) {
  const lines = ['# ShipGate 前端参考库索引', '', `- 托管根：${dir}`, '', '## 已托管源码（MIT 白名单，部署时浅克隆）', ''];
  for (const repo of FRONTEND_SOURCE_REPOS) {
    const localDir = path.join(dir, repo.id);
    if (!isValidSourceCheckout(localDir, repo)) {
      lines.push(`- **${repo.name}**（${repo.license}）— 未安装 — ${repo.repoUrl}`);
      continue;
    }
    const head = gitHead(localDir, runFn);
    const headLabel = head ? ` — 提交：\`${head.slice(0, 10)}\`` : '';
    lines.push(
      `- **${repo.name}**（${repo.license}）— 本地目录：\`${repo.id}/\`${headLabel} — ${repo.repoUrl} — ${repo.description}`,
    );
  }
  lines.push('', '## 开发链接（素材/受限资源，未克隆源码）', '');
  for (const link of FRONTEND_LINKS) {
    lines.push(
      `- **${link.name}**（${link.category}）— ${link.url} — ${link.licenseNote}${link.usage ? ` — ${link.usage}` : ''}`,
    );
  }
  const file = path.join(dir, 'INDEX.md');
  writeText(file, `${lines.join('\n')}\n`);
  return file;
}

export function syncFrontendKit({
  cfg = {},
  network = null,
  targets = null,
  home = HOME,
  baseStateDir = null,
  runFn = run,
  whichFn = which,
  timeout = 90_000,
} = {}) {
  const dir = managedFrontendKitDir(cfg, { home, baseStateDir });
  const selection = selectTargets(targets);
  if (selection.unknown.length > 0) {
    const valid = ['all', FRONTEND_KIT_ID, ...FRONTEND_SOURCE_REPOS.map((repo) => repo.id)].join(' | ');
    return {
      ok: false,
      action: 'unknown-target',
      dir,
      results: [],
      errors: selection.unknown.map((id) => `未知目标：${id}（可选：${valid}）`),
    };
  }
  if (!whichFn('git')) {
    return { ok: false, action: 'no-git', dir, results: [], errors: ['未找到 git，无法克隆前端参考库'] };
  }
  if (selection.repos.length === 0) {
    return { ok: false, action: 'no-target', dir, results: [], errors: ['没有选中任何前端参考库条目'] };
  }
  const env = { GIT_TERMINAL_PROMPT: '0' };
  const results = selection.repos.map((repo) => {
    const candidates = orderGithubCandidates({
      repoGit: repo.repoGit,
      network,
      cfgMirrors: cfg?.engines?.githubMirrors,
    });
    return syncOneRepo(repo, { dest: path.join(dir, repo.id), candidates, runFn, timeout, env });
  });
  if (results.some((item) => item.ok)) writeFrontendKitIndex(dir, { runFn });
  const failed = results.filter((item) => !item.ok);
  const ok = failed.length === 0;
  const actions = new Set(results.map((item) => item.action));
  const action = ok
    ? actions.has('cloned') && actions.has('updated')
      ? 'mixed'
      : actions.has('updated')
        ? 'updated'
        : 'cloned'
    : 'partial';
  return { ok, action, dir, results, errors: failed.map((item) => item.error ?? `${item.id} 失败`) };
}
