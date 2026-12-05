#!/usr/bin/env node
// 只读盘点：本机装了哪些编码 agent、规则文件与技能根在哪、ShipGate 它看不看得到、有哪些已知的「装了但不生效」隐患。
// 任何情况下不写盘；有 error 级隐患时退出码 1。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareProfile, drifted, fmt, inspectAgents, isFile, overLimit, readProfile, tidy } from './inventory-inspect.mjs';
import { collectIssues } from './inventory-issues.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PROFILE = path.join(HERE, '..', 'references', 'host-profile.md');
const MARK = { yes: '✓', no: '✗', 'n/a': '—' };
const PART_LABEL = { rules: '规则', skills: 'skill' };

export function loadTable(file = path.join(HERE, 'agents.json')) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// profile 为 null 表示不对照档案。
export function buildReport(home, table = loadTable(), profile = null) {
  const agents = inspectAgents(home, table);
  const compared = compareProfile(profile, agents, table);
  return { generatedAt: new Date().toISOString(), home, profile: compared, agents, issues: collectIssues(home, table, agents, compared) };
}

function describeRuleFile(file, rule) {
  if (!file.exists) return '不存在';
  const over = overLimit(file, rule);
  const size = rule.limitChars ? `${fmt(file.chars)} / ${fmt(rule.limitChars)} 字符` : `${fmt(file.bytes)}${rule.limitBytes ? ` / ${fmt(rule.limitBytes)}` : ''} 字节`;
  return `${size}${over ? `  超出 ${fmt(over.actual - over.limit)} ${over.unit}` : ''}`;
}

function describeAgent(agent) {
  if (!agent.installed) return `○ ${agent.id}  ${agent.label}  未装`;
  const ship = agent.shipgate ? `ShipGate：${agent.shipgate}${agent.managed ? `，受管 ${agent.managed.version ?? '?'}（${agent.managed.skills} 个 skill）` : '，未受管'}` : 'ShipGate：未接入';
  const lines = [`● ${agent.id}  ${agent.label}（${agent.kind}）  ${ship}`];
  if (agent.rules) {
    for (const file of agent.rules.files) lines.push(`    规则  ${file.file}  ${describeRuleFile(file, agent.rules)}`);
    for (const dir of agent.rules.dirs) lines.push(`    规则  ${dir.dir}/  ${dir.exists ? `${dir.files} 个规则文件` : '不存在'}`);
  } else if (agent.notes.rules) {
    lines.push(`    规则  没有合适的文件：${agent.notes.rules}`);
  }
  for (const s of agent.skills) {
    const place = s.link ? `链接 → ${s.target}` : '目录';
    const state = !s.exists ? '不存在' : s.broken ? `链接已断开（指向 ${s.target}）` : `${place}，${fmt(s.skills)} 个 skill${s.linked ? `（其中 ${fmt(s.linked)} 个是链接）` : ''}`;
    lines.push(`    技能  ${s.path}  ${state}`);
  }
  if (agent.skills.length === 0 && agent.notes.skills) lines.push(`    技能  不适用：${agent.notes.skills}`);
  const seen = Object.keys(PART_LABEL)
    .map((part) => `${PART_LABEL[part]} ${MARK[agent.visibility[part].state]}${agent.visibility[part].via ? ` ${agent.visibility[part].via}` : ''}`)
    .join('   ');
  return [...lines, `    可见  ${seen}`].join('\n');
}

function describeProfile(profile) {
  if (!profile) return '本机档案：未对照';
  const date = `取证 ${profile.date ?? '未写日期'}`;
  return drifted(profile) ? `本机档案（${date}）：与实测不一致，见 PROFILE_DRIFT` : `本机档案（${date}）：与实测一致，可以直接照它用`;
}

export function renderText(report) {
  const installed = report.agents.filter((a) => a.installed);
  // 「看不看得到」只对有对应机制的 agent 计数：没有 skills 机制的 agent 不该拉低覆盖率。
  const tally = (part) => {
    const applicable = installed.filter((a) => a.visibility[part].state !== 'n/a');
    return `${applicable.filter((a) => a.visibility[part].state === 'yes').length}/${applicable.length}`;
  };
  const out = [
    `本机 agent 盘点  ${tidy(report.home, report.home)}  ${report.generatedAt}`,
    `已装 ${installed.length} / 表内 ${report.agents.length}；其中看得到 ShipGate 的：规则 ${tally('rules')}，skill ${tally('skills')}（看不到的列在隐患 SHIPGATE_NOT_VISIBLE 里）`,
    describeProfile(report.profile),
    '',
  ];
  out.push(...report.agents.map(describeAgent));
  out.push('');
  if (report.issues.length === 0) return `${out.join('\n')}\n未发现已知隐患。\n`;
  const count = (level) => report.issues.filter((i) => i.level === level).length;
  out.push(`隐患  error ${count('error')} / warn ${count('warn')} / info ${count('info')}`);
  for (const issue of report.issues) {
    out.push(`  [${issue.level}] ${issue.agent}  ${issue.code}`);
    out.push(`      ${issue.message}`);
    if (issue.remedy) out.push(`      处理：${issue.remedy}`);
  }
  return `${out.join('\n')}\n`;
}

const USAGE = `用法：node fleet-inventory.mjs [--home <主目录>] [--table <agents.json>] [--profile <本机档案.md>|-] [--json]
  --home     盘点哪个主目录（默认当前用户的主目录）
  --table    用哪份 agent 表（默认同目录的 agents.json）
  --profile  对照哪份本机档案（默认 ../references/host-profile.md）；写 - 不对照
  --json     输出 JSON
退出码：0 没有 error 级隐患；1 有 error 级隐患；2 用法错误。脚本不写盘。`;

function parseArgs(argv) {
  const opts = { home: os.homedir(), table: path.join(HERE, 'agents.json'), profile: DEFAULT_PROFILE, json: false };
  const take = (name) => {
    const value = argv.shift();
    if (!value || value.startsWith('--')) throw new Error(`${name} 后面要跟一个值`);
    return value;
  };
  while (argv.length > 0) {
    const arg = argv.shift();
    if (arg === '--json') opts.json = true;
    else if (arg === '--home') opts.home = take(arg);
    else if (arg === '--table') opts.table = take(arg);
    else if (arg === '--profile') {
      const value = take(arg);
      if (value === '-') opts.profile = null;
      else {
        const file = path.resolve(value);
        if (!isFile(file)) throw new Error(`本机档案不存在：${value}`);
        opts.profile = file;
      }
    } else throw new Error(`不认识的参数：${arg}`);
  }
  return opts;
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`${err.message}\n${USAGE}\n`);
    return 2;
  }
  const report = buildReport(opts.home, loadTable(opts.table), readProfile(opts.profile));
  process.stdout.write(opts.json ? `${JSON.stringify(report, null, 2)}\n` : renderText(report));
  return report.issues.some((i) => i.level === 'error') ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
