// 盘点的读盘部分：把主目录里的 agent、规则来源、技能根和 ShipGate manifest 读成结构化数据。只读，不写盘。
import fs from 'node:fs';
import path from 'node:path';

const BEGIN_MARK = '<!-- shipgate:begin';
const END_MARK = '<!-- shipgate:end -->';
// ShipGate 每个发行版都带这个 skill：哪个技能根里有它，读那个根的 agent 就看得到 ShipGate 的 skill。
const SHIPGATE_SKILL = 'shipgate';
// 本机档案「一页总表」每行第一格是 `id`；档案开头写明取证日期。
const PROFILE_ROW = /^\|\s*`([a-z0-9-]+)`\s*\|/gm;
const PROFILE_DATE = /取证日期[：:]\s*(\d{4}-\d{2}-\d{2})/;

export const homePath = (home, relPath) => path.join(home, relPath.replace(/^~[\\/]?/, ''));
export const isDir = (p) => fs.existsSync(p) && fs.statSync(p).isDirectory();
export const isFile = (p) => fs.existsSync(p) && fs.statSync(p).isFile();
export const subdirs = (p) => (isDir(p) ? fs.readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) : []);
export const fmt = (n) => n.toLocaleString('en-US');

// 绝对路径能落回主目录就写成 ~/…，报告里不出现用户名。
export function tidy(home, abs) {
  if (abs === home) return '~';
  const root = home.endsWith(path.sep) ? home : home + path.sep;
  return abs.startsWith(root) ? `~/${abs.slice(root.length).replace(/\\/g, '/')}` : abs;
}

function inspectPath(home, relPath) {
  const abs = homePath(home, relPath);
  let stat = null;
  try {
    stat = fs.lstatSync(abs);
  } catch (err) {
    if (err.code === 'ENOENT') return { path: relPath, exists: false };
    throw err;
  }
  if (!stat.isSymbolicLink()) return { path: relPath, exists: true, link: false };
  const resolved = path.resolve(path.dirname(abs), fs.readlinkSync(abs));
  const broken = !fs.existsSync(abs);
  return { path: relPath, exists: true, link: true, broken, target: tidy(home, broken ? resolved : fs.realpathSync(abs)) };
}

export function inspectSkills(home, relPath) {
  const info = inspectPath(home, relPath);
  if (!isDir(homePath(home, relPath)) || info.broken) return { ...info, skills: 0, linked: 0, shipgate: false };
  const dir = homePath(home, relPath);
  const names = fs.readdirSync(dir).filter((name) => fs.existsSync(path.join(dir, name, 'SKILL.md')));
  const linked = names.filter((name) => fs.lstatSync(path.join(dir, name)).isSymbolicLink()).length;
  return { ...info, skills: names.length, linked, shipgate: names.includes(SHIPGATE_SKILL) };
}

function listRuleFiles(dir) {
  if (!isDir(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return listRuleFiles(full);
    return /\.(md|mdc)$/.test(e.name) ? [full] : [];
  });
}

// 托管区块在文件里的字节位置；文件里没有区块时为 null。
function locateBlock(text) {
  const start = text.indexOf(BEGIN_MARK);
  if (start === -1) return null;
  const end = text.indexOf(END_MARK, start);
  return { start: Buffer.byteLength(text.slice(0, start)), end: end === -1 ? null : Buffer.byteLength(text.slice(0, end + END_MARK.length)) };
}

function inspectRuleFile(abs) {
  if (!isFile(abs)) return { exists: false, bytes: 0, chars: 0, block: null };
  const text = fs.readFileSync(abs, 'utf8');
  return { exists: true, bytes: fs.statSync(abs).size, chars: text.length, block: locateBlock(text) };
}

// 规则来源有三类：主文件（接入 ShipGate 时区块所在）、它同样会整份读的其他文件、它会递归读的目录。
// 读取上限只对前两类判断——目录里的每个文件各自独立，没有「整份读」的上限可言。
export function inspectRule(home, rule) {
  const declared = [rule?.file, ...(rule?.also ?? [])].filter(Boolean);
  const dirs = rule?.dirs ?? [];
  if (declared.length === 0 && dirs.length === 0) return null;
  const fromDirs = dirs.flatMap((dir) => listRuleFiles(homePath(home, dir)).map((abs) => tidy(home, abs)));
  const inspect = (rel) => ({ file: rel, ...inspectRuleFile(homePath(home, rel)) });
  const seenIn = [...declared, ...fromDirs].map(inspect).find((item) => item.block)?.file ?? null;
  return {
    files: declared.map(inspect),
    dirs: dirs.map((dir) => ({ dir, exists: isDir(homePath(home, dir)), files: fromDirs.filter((rel) => rel.startsWith(`${dir}/`)).length })),
    limitBytes: rule.limitBytes ?? null,
    limitChars: rule.limitChars ?? null,
    seenIn,
  };
}

function readManifest(home) {
  const file = homePath(home, '~/.config/shipgate/manifest.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
}

function managedState(manifest, id) {
  const record = id ? manifest?.harnesses?.[id] : null;
  if (!record) return null;
  return {
    managed: record.managed === true,
    version: record.version ?? null,
    block: record.inject?.version ?? null,
    skills: Object.keys(record.skills ?? {}).length,
  };
}

export function isInstalled(home, entry) {
  const some = (list) => (list ?? []).some((p) => fs.existsSync(homePath(home, p)));
  return some(entry.detect) && (!some(entry.unless) || some(entry.also));
}

// 「看得到 ShipGate」是实测出来的，不是查 manifest：规则看托管区块在不在它的读取路径里，
// skill 看技能根里有没有 ShipGate 必带的那个 skill。没有对应机制的 agent 记 n/a，不计入覆盖率。
function visibility(agent, entry) {
  const viaSkills = agent.skills.find((s) => s.exists && !s.broken && s.shipgate);
  const state = (applicable, seen) => (applicable ? (seen ? 'yes' : 'no') : 'n/a');
  return {
    rules: { state: state(agent.rules !== null, agent.rules?.seenIn), via: agent.rules?.seenIn ?? null },
    skills: { state: state(entry.skills.length > 0, viaSkills), via: viaSkills?.path ?? null },
  };
}

export function inspectAgents(home, table) {
  const manifest = readManifest(home);
  return table.agents.map((entry) => {
    const agent = {
      id: entry.id,
      label: entry.label,
      kind: entry.kind,
      installed: isInstalled(home, entry),
      shipgate: entry.shipgate ?? null,
      managed: managedState(manifest, entry.shipgate),
      rules: inspectRule(home, entry.rules),
      skills: entry.skills.map((p) => inspectSkills(home, p)),
      notes: { rules: entry.noRules ?? null, skills: entry.noSkills ?? null },
    };
    return { ...agent, visibility: visibility(agent, entry) };
  });
}

// 字节上限与字符上限是两回事：有哪个就比哪个；两个都有时先比字节。
export function overLimit(file, rule) {
  if (!file.exists) return null;
  if (rule.limitBytes && file.bytes > rule.limitBytes) return { unit: '字节', limit: rule.limitBytes, actual: file.bytes };
  if (rule.limitChars && file.chars > rule.limitChars) return { unit: '字符', limit: rule.limitChars, actual: file.chars };
  return null;
}

export function readProfile(file) {
  if (!file || !isFile(file)) return null;
  const text = fs.readFileSync(file, 'utf8');
  return { file, date: PROFILE_DATE.exec(text)?.[1] ?? null, ids: [...text.matchAll(PROFILE_ROW)].map((m) => m[1]) };
}

// 档案与实测对不上的三种情况：本机多出的、档案有而本机未探到的、档案里写错的 id
// （agent 表里没有它，盘点根本不会去看这个 agent）。
export function compareProfile(profile, agents, table) {
  if (!profile) return null;
  const installed = agents.filter((a) => a.installed).map((a) => a.id);
  const known = table.agents.map((a) => a.id);
  const listed = [...new Set(profile.ids)];
  return {
    date: profile.date,
    extra: installed.filter((id) => !listed.includes(id)),
    missing: listed.filter((id) => !installed.includes(id)),
    unknown: listed.filter((id) => !known.includes(id)),
  };
}

export const drifted = (profile) => profile.extra.length + profile.missing.length + profile.unknown.length > 0;
