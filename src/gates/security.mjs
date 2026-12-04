import fs from 'node:fs';
import path from 'node:path';
import { exists, readText } from '../lib/fsx.mjs';
import { run, which } from '../lib/exec.mjs';
import { resolveAislop } from '../lib/engines.mjs';
import { SKIP_PREFIXES, listWorktreeFiles } from '../lib/sensitive.mjs';
import { CBH_REPO_URL, probeReconTools, readCachedCbhUpstream, resolveCbhSource } from '../lib/cbh.mjs';

const SCOPE_HINT = /in[- ]scope|在范围内|scope|资产|targets?/i;
const P = (...parts) => parts.join('');
const MAX_SCAN_BYTES = 1024 * 1024;

// High-severity credential patterns that must block local commits/PRs.
// Built via concatenation so this file never triggers itself.
const SECRET_RULES = [
  {
    id: 'security/private-key',
    level: 'error',
    re: new RegExp(`${P('-----BEGIN ', '[A-Z0-9 ]*PRIVATE ', 'KEY-----')}`),
    message: '发现明文私钥（PRIVATE KEY）',
  },
  {
    id: 'security/secret-token',
    level: 'error',
    re: new RegExp(
      `\\b(${P('gh', '[pousr]_')}[A-Za-z0-9]{20,}|${P('github', '_pat_')}[A-Za-z0-9_]{20,}|${P('npm', '_')}[A-Za-z0-9]{30,}|${P('AK', 'IA')}[0-9A-Z]{16}|${P('sk', '-')}[A-Za-z0-9]{20,})\\b`,
    ),
    message: '发现疑似明文 API Token / 密钥',
  },
  {
    id: 'security/credential-in-url',
    level: 'error',
    re: /[a-z][a-z0-9+.-]*:\/\/(?!<|user:|username:)[^/\s:@]+:[^/\s@]{8,}@[A-Za-z0-9.-]+/i,
    message: '连接串中包含明文密码',
  },
];

const PLACEHOLDER_ALLOW = /example|placeholder|your[-_]|dummy|fake|test-only|<[^>]+>|\$\{?[A-Z0-9_]+/i;

function isBinaryFile(file) {
  try {
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size > MAX_SCAN_BYTES) return true;
    const fd = fs.openSync(file, 'r');
    const head = Buffer.alloc(Math.min(4096, stat.size));
    const n = fs.readSync(fd, head, 0, head.length, 0);
    fs.closeSync(fd);
    return head.subarray(0, n).includes(0);
  } catch {
    return true;
  }
}

function walkPlainFiles(rootDir) {
  const out = [];
  const visit = (dir, relBase) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (SKIP_PREFIXES.some((p) => rel.startsWith(p) || `${rel}/`.startsWith(p))) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(full, rel);
      else if (entry.isFile()) out.push({ file: rel, full });
    }
  };
  visit(rootDir, '');
  return out;
}

function collectLocalFiles(scanDir, { staged = false } = {}) {
  try {
    return listWorktreeFiles({ staged, cwd: scanDir }).map((item) => ({
      file: item.file,
      full: path.resolve(scanDir, item.file),
    }));
  } catch {
    // Not a git repository: walk plain files directly so local security still works.
    return walkPlainFiles(scanDir);
  }
}

function scanSecretsLocal(scanDir, { staged = false } = {}) {
  const files = collectLocalFiles(scanDir, { staged });
  const findings = [];
  for (const item of files) {
    if (!exists(item.full) || isBinaryFile(item.full)) continue;
    const text = fs.readFileSync(item.full, 'utf8');
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (PLACEHOLDER_ALLOW.test(line)) continue;
      for (const rule of SECRET_RULES) {
        if (rule.re.test(line)) {
          // Never echo the secret value itself into logs or JSON verdicts.
          findings.push({
            level: rule.level,
            rule: rule.id,
            file: `${item.file}:${i + 1}`,
            message: rule.message,
          });
        }
      }
    }
  }
  return { scanned: files.length, findings };
}

function parseJsonPayload(stdout) {
  const start = stdout.indexOf('{');
  const end = stdout.lastIndexOf('}');
  if (start === -1 || end === -1) return null;
  try {
    return JSON.parse(stdout.slice(start, end + 1));
  } catch {
    return null;
  }
}

function runAislopSecurityLayer(scanDir, { changes = false, staged = false, base = null, timeout = 300_000, runFn = run } = {}) {
  const bin = resolveAislop(scanDir);
  if (!bin) {
    return { status: 'missing', findings: [], install: 'npm i -g aislop' };
  }
  const excludes = ['assets/pi-gate', 'assets/gates', 'assets/pi-extensions', 'assets/dsh-extensions'];
  const args = ['scan', scanDir, '--json', ...excludes.flatMap((p) => ['--exclude', p])];
  if (staged) args.push('--staged');
  else if (changes) args.push('--changes');
  if (base) args.push('--base', String(base));

  const res = runFn(bin, args, { timeout });
  const data = parseJsonPayload(res.stdout);
  if (!data) return { status: 'error', findings: [], detail: `aislop 输出无法解析（exit=${res.code}）` };

  const secDiags = (data.diagnostics ?? []).filter((d) => String(d.rule ?? '').startsWith('security/'));
  const findings = secDiags.map((d) => ({
    level: d.severity === 'error' ? 'error' : d.severity === 'warning' ? 'warn' : 'info',
    rule: d.rule,
    file: d.filePath ? `${d.filePath}${d.line ? `:${d.line}` : ''}` : '',
    message: d.message,
  }));
  return {
    status: 'ok',
    engineVersion: data.cliVersion ?? null,
    totalSecurityDiagnostics: findings.length,
    findings,
  };
}

function detectEcosystem(scanDir, whichFn = which) {
  const manifests = [
    'package-lock.json',
    'pnpm-lock.yaml',
    'yarn.lock',
    'requirements.txt',
    'pyproject.toml',
    'Cargo.lock',
    'go.sum',
  ].filter((f) => exists(path.join(scanDir, f)));
  const optionalTools = {
    gitleaks: Boolean(whichFn('gitleaks')),
    semgrep: Boolean(whichFn('semgrep')),
    pipAudit: Boolean(whichFn('pip-audit')),
  };
  return { manifests, optionalTools };
}

/**
 * Local static code security audit: never sends network probes, safe for every
 * commit / PR / loop DoD check.
 */
export function runLocalSecurityAudit({
  cwd = process.cwd(),
  target = '.',
  changes = false,
  staged = false,
  base = null,
  skipAislop = false,
  runFn = run,
  whichFn = which,
} = {}) {
  const scanDir = path.resolve(cwd, target);
  const secrets = scanSecretsLocal(scanDir, { staged });
  const aislopLayer = skipAislop
    ? { status: 'skipped', findings: [] }
    : runAislopSecurityLayer(scanDir, { changes, staged, base, runFn });
  const ecosystem = detectEcosystem(scanDir, whichFn);

  const findings = [...secrets.findings, ...aislopLayer.findings];
  const errors = findings.filter((f) => f.level === 'error');
  const warnings = findings.filter((f) => f.level === 'warn');
  const ok = errors.length === 0;

  const layersRun = ['secrets'];
  if (aislopLayer.status === 'ok') layersRun.push('aislop-security');

  return {
    gate: 'security',
    ok,
    code: ok ? 0 : 1,
    summary: ok
      ? `本地静态安全审计通过（${layersRun.join(' + ')}，扫描 ${secrets.scanned} 文件，0 error${warnings.length ? `，${warnings.length} warn` : ''}）`
      : `本地静态安全审计拦截：${errors.length} 个高危发现（不发外网包，先修复再提交）`,
    findings: findings.slice(0, 30),
    evidence: {
      mode: 'local',
      scope: staged ? 'staged' : changes ? 'changes' : 'full',
      target: scanDir,
      scannedFiles: secrets.scanned,
      layers: {
        secrets: { status: 'ok', hits: secrets.findings.length },
        aislopSecurity: {
          status: aislopLayer.status,
          hits: aislopLayer.findings.length,
          ...(aislopLayer.install ? { install: aislopLayer.install } : {}),
        },
      },
      ecosystem,
      pentestHint: '外打渗透专项审计请显式传 --scope <scope.md>（永不自动执行）',
    },
  };
}

/**
 * External pentest / bug-hunting gate (Claude-BugHunter / cbh).
 * Red line: an active probing tool must never run automatically, and must never
 * pass without an explicit written scope document.
 */
export function runPentestGate({
  cwd = process.cwd(),
  scope = null,
  dryRun = false,
  cfg = {},
  whichFn = which,
  runFn = run,
} = {}) {
  if (!scope) {
    return {
      gate: 'security',
      ok: false,
      code: 2,
      summary: '外打渗透模式必须显式指定 --scope <scope.md>：主动探测不可自动执行',
      findings: [{ level: 'error', message: '缺少 scope 文件，ShipGate 拒绝进入外打模式' }],
      evidence: {
        mode: 'pentest',
        example: 'shipgate security --scope ./scope.md',
        localAuditExample: 'shipgate security    # 日常本地代码静态安全审计（无需 scope）',
        why: '没有书面授权范围就发起探测属于越界；范围必须由人确认',
      },
    };
  }

  const file = path.resolve(cwd, scope);
  if (!exists(file)) {
    return {
      gate: 'security',
      ok: false,
      code: 2,
      summary: `scope 文件不存在：${file}`,
      findings: [{ level: 'error', message: 'scope 文件不存在' }],
      evidence: { mode: 'pentest', scope: file },
    };
  }

  const text = readText(file);
  const findings = [];
  if (text.trim().length < 20) {
    findings.push({ level: 'error', message: 'scope 文件内容过短，无法确认授权范围' });
  }
  if (!SCOPE_HINT.test(text)) {
    findings.push({ level: 'warn', message: 'scope 文件里没找到 in-scope / 范围 段落，请人工确认' });
  }

  const errors = findings.filter((f) => f.level === 'error');
  if (errors.length > 0) {
    return {
      gate: 'security',
      ok: false,
      code: 2,
      summary: 'scope 校验不通过',
      findings,
      evidence: { mode: 'pentest', scope: file },
    };
  }

  const cbh = whichFn('cbh');
  const source = resolveCbhSource(cfg, { runFn });
  const reconTools = probeReconTools({ whichFn, runFn });
  const upstream = readCachedCbhUpstream();

  if (!cbh) {
    return {
      gate: 'security',
      ok: false,
      code: 3,
      summary: 'cbh 未安装（外打安全审计引擎缺失）',
      findings,
      evidence: {
        mode: 'pentest',
        scope: file,
        sourceRepo: CBH_REPO_URL,
        install: 'shipgate engines install cbh   # 自动走 GitHub + 国内镜像 fallback',
      },
    };
  }

  if (!source.exists) {
    findings.push({
      level: 'warn',
      message: `本机未找到 Claude-BugHunter 源码与 85 个 hunt-* 技能库 → 运行 shipgate engines install cbh 预装到 ${source.managedDir}`,
    });
  }
  if (upstream?.ok && upstream.outdated) {
    findings.push({
      level: 'warn',
      message: `Claude-BugHunter 上游有更新（${upstream.localHead?.slice(0, 8)} → ${upstream.remoteHead?.slice(0, 8)}）→ 运行 shipgate engines update cbh`,
    });
  }
  if (!reconTools.subfinder.ok) {
    findings.push({ level: 'info', message: `可选侦察工具 subfinder 未装（${reconTools.subfinder.install}）` });
  }
  if (!reconTools.httpx.ok) {
    const why = reconTools.httpx.kind === 'python-or-other' ? '当前是 Python httpx 而非 Go 版' : '未安装';
    findings.push({ level: 'info', message: `可选侦察工具 Go 版 httpx ${why}（${reconTools.httpx.install}）` });
  }

  const next = [
    'cbh recon <target>',
    'cbh surface <target>',
    'cbh classify <url>',
    source.skillsDir
      ? `按 classify 命中的技能名直接读取本机技能：${source.skillsDir}/<hunt-*>/SKILL.md`
      : '先运行 shipgate engines install cbh 预装 85 个 hunt-* 技能与披露模式库',
    'cbh triage <finding.md>',
  ];

  return {
    gate: 'security',
    ok: true,
    code: 0,
    summary: dryRun
      ? '外打 scope 校验通过（dry-run：未执行任何探测）'
      : `外打 scope 校验通过；已就绪 cbh${source.exists ? ` + ${source.skillCount} 个本地技能` : '（缺本地技能源码）'}`,
    findings,
    evidence: {
      mode: 'pentest',
      scope: file,
      cbh,
      dryRun,
      sourceRepo: CBH_REPO_URL,
      localSourceDir: source.sourceDir,
      managedSourceDir: source.managedDir,
      skillsDir: source.skillsDir,
      skillCount: source.skillCount,
      patternsDir: source.patternsDir,
      reconTools,
      upstream: upstream?.ok ? upstream : null,
      updateCommand: 'shipgate engines update cbh',
      next,
    },
  };
}

/**
 * Dual-mode security gate entry:
 * - Default (no --scope, no --pentest): local static code security audit.
 * - Explicit --scope or --pentest / mode='pentest': external pentest gate with
 *   mandatory written scope enforcement.
 */
export function runSecurityGate(options = {}) {
  const { scope = null, pentest = false, mode = null } = options;
  const resolvedMode = mode ?? (pentest || scope !== null ? 'pentest' : 'local');
  if (resolvedMode === 'pentest') return runPentestGate(options);
  return runLocalSecurityAudit(options);
}
