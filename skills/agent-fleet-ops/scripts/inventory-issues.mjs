// 盘点的隐患检查：每种隐患一个函数，只报告、不修复。级别决定退出码（有 error 级即 1）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drifted, fmt, homePath, isDir, overLimit, subdirs } from './inventory-inspect.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RULE_REMEDY_WITHOUT_FIT =
  '精简这个文件，或把内容拆到该 agent 会读的另一个来源（路径见 references/agent-cards.md 里该 agent 的卡片）';
const ONBOARDING_HINT = 'references/evidence-and-verification.md §4';
const PART_LABEL = { rules: '规则', skills: 'skill' };

export const LEVEL_ORDER = ['error', 'warn', 'info'];

// 与 ShipGate 内置 harness 表对照：标了 shipgate id 的条目，路径与读取上限必须与内置表一致；返回不一致之处。
export function checkHarnessSync(table, harnesses) {
  const issues = [];
  const byId = new Map(harnesses.map((h) => [h.id, h]));
  for (const entry of table.agents) {
    if (!entry.shipgate) continue;
    const harness = byId.get(entry.shipgate);
    if (!harness) {
      issues.push(`${entry.id}: 内置表里没有 harness ${entry.shipgate}`);
      continue;
    }
    if (!entry.detect.includes(harness.detect)) issues.push(`${entry.id}.detect 缺 ${harness.detect}`);
    if ((entry.rules?.file ?? null) !== (harness.inject ?? null)) {
      issues.push(`${entry.id}.rules.file 是 ${entry.rules?.file}，内置表是 ${harness.inject}`);
    }
    if (harness.skills && !entry.skills.includes(harness.skills)) issues.push(`${entry.id}.skills 缺 ${harness.skills}`);
    // 上限写两处（这里一份、ShipGate 的 ship 闸一份）：一边改了另一边没跟，盘点和 shipgate status 就会对同一个文件给出相反的结论。
    const tableLimit = entry.rules?.limitBytes ?? null;
    const harnessLimit = harness.ruleLimitBytes ?? null;
    if (tableLimit !== harnessLimit) {
      issues.push(`${entry.id}.rules.limitBytes 是 ${tableLimit ?? '没写'}，内置表是 ${harnessLimit ?? '没写'}`);
    }
  }
  for (const harness of harnesses) {
    if (!table.agents.some((a) => a.shipgate === harness.id)) issues.push(`agent 表里没有接入 harness ${harness.id} 的条目`);
  }
  return issues;
}

const ruleRemedy = (entry, agent, file) =>
  entry.fit && file === entry.rules.file
    ? `node ${path.join(HERE, 'fit-rule-file.mjs')} --agent ${agent.id}   （先看计划，确认后再加 --apply）`
    : RULE_REMEDY_WITHOUT_FIT;

function ruleIssues(agent, entry) {
  const rule = agent.rules;
  if (!rule) return [];
  return rule.files.flatMap((file) => {
    const over = overLimit(file, rule);
    if (!over) return [];
    const issues = [{
      code: 'RULE_OVER_LIMIT',
      level: 'error',
      agent: agent.id,
      message: `${file.file} 有 ${fmt(over.actual)} ${over.unit}，超过 ${agent.label} 单个规则文件的读取上限 ${fmt(over.limit)} ${over.unit}，多出来的 ${fmt(over.actual - over.limit)} ${over.unit} 读不到`,
      remedy: ruleRemedy(entry, agent, file.file),
    }];
    // 按字符计的上限无法与字节位置比较；那种 agent 超限时整份不加载，上面那条已经说清。
    const { block } = file;
    const limit = rule.limitBytes;
    if (block && limit && block.start >= limit) {
      issues.push({
        code: 'RULE_BLOCK_TRUNCATED',
        level: 'error',
        agent: agent.id,
        message: `${file.file} 里的 ShipGate 托管区块从第 ${fmt(block.start)} 字节开始，落在 ${fmt(limit)} 字节的读取上限之外，${agent.label} 完全读不到它`,
        remedy: ruleRemedy(entry, agent, file.file),
      });
    } else if (block?.end && limit && block.end > limit) {
      issues.push({
        code: 'RULE_BLOCK_TRUNCATED',
        level: 'error',
        agent: agent.id,
        message: `${file.file} 里的 ShipGate 托管区块从第 ${fmt(block.start)} 到第 ${fmt(block.end)} 字节，横跨 ${fmt(limit)} 字节的读取上限，${agent.label} 只能读到它的前半段`,
        remedy: ruleRemedy(entry, agent, file.file),
      });
    }
    return issues;
  });
}

function legacyIssues(home, entry) {
  return (entry.legacy ?? []).flatMap((relPath) => {
    const abs = homePath(home, relPath);
    if (!isDir(abs) || fs.readdirSync(abs).length === 0) return [];
    const count = fs.readdirSync(abs).length;
    return [{
      code: 'LEGACY_DIR',
      level: 'warn',
      agent: entry.id,
      message: `${relPath} 是 ${entry.label} 不再读取的旧落点，里面还有 ${count} 项`,
      remedy: entry.shipgate
        ? `shipgate install --prune   （只停用 manifest 记过且内容没被动过的条目，其余会指名留下；先看 shipgate doctor 的「过时落点」小节）`
        : `确认 ${entry.label} 已从新落点读到分发物后，整目录删除：${relPath}`,
    }];
  });
}

const ID_LINE = (name) => new RegExp(`^\\s*(?:-\\s*)?id:\\s*["']?${name}["']?\\s*(?:#.*)?$`, 'm');

function unmountedExtensions(home) {
  const root = homePath(home, '~/.dsh/extensions');
  const profiles = homePath(home, '~/.dsh/profiles');
  const layers = [homePath(home, '~/.dsh/cordis.patch.yml'), ...subdirs(profiles).map((name) => path.join(profiles, name, 'cordis.patch.yml'))];
  const mounted = layers.filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  return subdirs(root)
    .filter((name) => !ID_LINE(name).test(mounted))
    .map((name) => ({
      code: 'EXT_UNMOUNTED',
      level: 'warn',
      agent: 'dsh',
      message: `~/.dsh/extensions/${name}/ 在盘上，但没有任何 cordis.patch.yml 挂载它，dsh 不会加载`,
      remedy: `在当前配置的 ~/.dsh/profiles/<配置名>/cordis.patch.yml 里加一条 id: ${name}（入口文件路径照该扩展的说明写）`,
    }));
}

function frontmatterName(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  return block ? /^name:[ \t]*(\S.*)$/m.exec(block[1])?.[1]?.trim() ?? null : null;
}

function agentsWithoutName(home) {
  const dir = homePath(home, '~/.claude/agents');
  if (!isDir(dir)) return [];
  return fs.readdirSync(dir).filter((name) => name.endsWith('.md') && !frontmatterName(path.join(dir, name))).map((name) => ({
    code: 'SUBAGENT_MISSING_NAME',
    level: 'warn',
    agent: 'claude',
    message: `~/.claude/agents/${name} 的 frontmatter 缺 name，Claude Code 只按 name 注册子代理，这个文件不会被加载`,
    remedy: `在 ~/.claude/agents/${name} 顶部的 frontmatter 里补一行 name: <kebab-case 名>`,
  }));
}

// 只对特定 agent 有意义的检查。
const CHECKS = { dsh: unmountedExtensions, claude: agentsWithoutName };

// `shipgate status` 只看受管的 harness；没接入的 agent 装了 ShipGate 也无人提醒。这里按实测补上。
function notVisibleIssue(agent) {
  const missing = Object.keys(PART_LABEL).filter((part) => agent.visibility[part].state === 'no');
  if (missing.length === 0) return [];
  return [{
    code: 'SHIPGATE_NOT_VISIBLE',
    level: 'warn',
    agent: agent.id,
    message: `${agent.label} 已安装，但它的读取路径里看不到 ShipGate 的${missing.map((part) => PART_LABEL[part]).join('和')}`,
    remedy: `要给它接入 ShipGate，先按 ${ONBOARDING_HINT} 取证（没有程序级证据不写适配器）；不需要就忽略`,
  }];
}

// 多个 agent 常常经不同路径读到同一份技能目录：按真实落点归并，再决定报什么。
function skillRootGroups(agents) {
  const groups = new Map();
  for (const agent of agents.filter((a) => a.installed)) {
    for (const s of agent.skills) {
      if (!s.exists) continue;
      const key = s.link ? s.target : s.path;
      const group = groups.get(key) ?? { real: key, paths: new Set(), broken: new Set(), agents: new Set(), skills: s.skills, linked: s.linked };
      group.agents.add(agent.id);
      (s.broken ? group.broken : group.paths).add(s.path);
      groups.set(key, group);
    }
  }
  return [...groups.values()];
}

const shared = (g) => g.paths.size > 1 || [...g.paths].some((p) => p !== g.real);

function linkIssues(agents) {
  return skillRootGroups(agents).flatMap((g) => {
    const who = [...g.agents].join('、');
    const issues = [...g.broken].map((p) => ({
      code: 'BROKEN_SKILLS_ROOT',
      level: 'error',
      agent: who,
      message: `${p} 是断开的链接，本该指向 ${g.real}：经由它读技能的 agent 一个 skill 都看不到`,
      remedy: `重建链接，或把 ${g.real} 的内容复制到 ${p}`,
    }));
    if (shared(g)) {
      issues.push({
        code: 'SHARED_SKILLS_ROOT',
        level: 'info',
        agent: who,
        message: `${[...g.paths].join('、')} 指向同一份 ${g.real}：装进任一端即多端可见，删除也是多端同时消失`,
        remedy: null,
      });
    }
    if (g.linked > 0) {
      issues.push({
        code: 'SKILL_LINKS',
        level: 'info',
        agent: who,
        message: `${g.real} 的 ${fmt(g.skills)} 个 skill 里有 ${fmt(g.linked)} 个是指向别处的链接，被指向的那份变了或没了，这里跟着变`,
        remedy: null,
      });
    }
    return issues;
  });
}

// 档案与实测对不上不是故障：换一台机器必然对不上。所以是 info 级，只负责提醒「这一页还能不能照着用」。
function profileIssue(profile) {
  if (!profile || !drifted(profile)) return [];
  const drift = [
    profile.extra.length ? `本机实测多出：${profile.extra.join('、')}` : '',
    profile.missing.length ? `档案有而本机未探到：${profile.missing.join('、')}` : '',
    profile.unknown.length ? `档案里有 agent 表里没有的 id（盘点不会去看它）：${profile.unknown.join('、')}` : '',
  ].filter(Boolean);
  return [{
    code: 'PROFILE_DRIFT',
    level: 'info',
    agent: 'profile',
    message: `本机档案（取证 ${profile.date ?? '未写日期'}）与实测不一致——${drift.join('；')}`,
    remedy: '这台机器就是档案说的那一台：装/卸过 agent，更新档案的总表和后面几节；是另一台机器：档案不描述它，以本次盘点为准，别照搬档案',
  }];
}

export function collectIssues(home, table, agents, profile = null) {
  const byId = new Map(agents.map((a) => [a.id, a]));
  const perAgent = table.agents.flatMap((entry) => {
    const agent = byId.get(entry.id);
    if (!agent.installed) return [];
    const extra = CHECKS[entry.id] ?? (() => []);
    return [...ruleIssues(agent, entry), ...legacyIssues(home, entry), ...extra(home), ...notVisibleIssue(agent)];
  });
  return [...perAgent, ...linkIssues(agents), ...profileIssue(profile)].sort(
    (a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level),
  );
}
