#!/usr/bin/env node
// 把超过 agent 读取上限的规则文件拆成「主文件 + 旁路文件」：整段章节原样搬走，一行不丢。
// 不带 --apply 只打印计划；写盘前先备份并自检，写完回读复核。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SIDE_MARK = '<!-- agent-fleet-ops:side-file v1 -->';
const BEGIN_RE = /<!-- shipgate:begin v\d+ -->/;
const END_MARK = '<!-- shipgate:end -->';
const SECTION_RE = /^## /;
const LEAD_IN = '以下章节从主规则文件原样搬来（主文件超过了 agent 的单文件读取上限，放不下的部分放在这里）。';
const NUMERIC = new Set(['limit', 'margin', 'blockRoom']);
const VALUED = new Set(['--home', '--agent', '--table', '--limit', '--margin', '--block-room']);
// 文件里还没有托管区块时按这个数给它留位。注入模板变长它就得跟着涨，否则拆完再装区块会重新超限；
// test/harness-coverage.test.mjs 钉住「区块实际字节数 + 256 ≤ 这个值」。
export const DEFAULT_BLOCK_ROOM = 7300;

const bytes = (lines) => Buffer.byteLength(lines.join(''), 'utf8');
const heading = (lines) => stripEol(lines[0] ?? '');
const fmt = (n) => n.toLocaleString('en-US');
const homePath = (home, relPath) => path.join(home, relPath.replace(/^~[\\/]?/, ''));
const tidy = (home, abs) => (abs.startsWith(home) ? `~${abs.slice(home.length).replace(/\\/g, '/')}` : abs);
const same = (a, b) => a.length === b.length && a.every((line, i) => stripEol(line) === stripEol(b[i]));

// 预料之中的拒绝：放不下、文件不是本脚本生成的。其余错误照常抛出，不在这里吞。
class Refuse extends Error {}

function stripEol(line) {
  return line.replace(/\r?\n$/, '');
}

export function splitLines(text) {
  const lines = text.split(/(?<=\n)/);
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

function splitSections(lines) {
  const starts = lines.map((line, i) => (SECTION_RE.test(line) ? i : -1)).filter((i) => i !== -1);
  return starts.map((start, i) => lines.slice(start, starts[i + 1] ?? lines.length));
}

function locateBlock(lines) {
  const begin = lines.findIndex((line) => BEGIN_RE.test(line));
  if (begin === -1) {
    return lines.some((line) => line.includes(END_MARK)) ? null : { head: lines, block: [], tail: [] };
  }
  const end = lines.findIndex((line, i) => i >= begin && line.includes(END_MARK));
  if (end === -1) return null;
  return { head: lines.slice(0, begin), block: lines.slice(begin, end + 1), tail: lines.slice(end + 1) };
}

// 纯计算：主文件该留什么、搬什么；不碰文件。preamble 之后按 `## ` 分节，从最后一节起整节往外搬，
// 直到「留下的内容 + 托管区块 + 区块之后的行」放得进「上限 − 余量」。
export function plan({ text, limit, margin, blockRoom }) {
  const refuse = (reason) => ({ ok: false, reason });
  const lines = splitLines(text);
  const parts = locateBlock(lines);
  if (!parts) return refuse('托管区块残缺：只有 begin 或只有 end 标记，先修好再拆');
  const { block, tail, head } = parts;
  const sections = splitSections(head);
  const preamble = head.slice(0, head.length - sections.flatMap((s) => s).length);
  const reserve = block.length > 0 ? 0 : blockRoom;
  const fixed = bytes(block) + bytes(tail) + reserve;
  const budget = limit - margin;
  const base = { limit, margin, reserve, before: bytes(lines), block, blockOffsetBefore: block.length > 0 ? bytes(head) : null, keep: 0, moved: [] };
  if (bytes(head) + fixed <= budget) return { ...base, ok: true, need: false, main: lines, blockOffsetAfter: base.blockOffsetBefore };
  if (bytes(preamble) + fixed > budget) {
    return refuse(`连开头部分都放不下：开头 ${fmt(bytes(preamble))} 字节 + 托管区块与结尾 ${fmt(fixed)} 字节 > 预算 ${fmt(budget)} 字节（上限 ${fmt(limit)} − 余量 ${fmt(margin)}）。调小 --margin，或把开头部分并进第一节`);
  }
  const kept = longestPrefix(sections, budget - fixed - bytes(preamble));
  const moved = sections.slice(kept);
  if (moved.length === 0) return refuse('找不到可搬的 ## 章节：主文件里只有开头部分');
  const keptLines = sections.slice(0, kept).flat();
  return { ...base, ok: true, need: true, main: [...preamble, ...keptLines, ...block, ...tail], keep: kept, moved, blockOffsetAfter: bytes([...preamble, ...keptLines]) };
}

function longestPrefix(sections, room) {
  let used = 0;
  let count = 0;
  while (count < sections.length && used + bytes(sections[count]) <= room) {
    used += bytes(sections[count]);
    count += 1;
  }
  return count;
}

export function sideHeader(frontmatter) {
  return `---\n${frontmatter}\n---\n${SIDE_MARK}\n${LEAD_IN}\n\n`;
}

// 旁路文件已存在时解析出「头部 + 已有章节」；不是本脚本生成的返回 null。
export function parseSide(text) {
  const lines = splitLines(text);
  const mark = lines.findIndex((line) => stripEol(line) === SIDE_MARK);
  if (mark === -1) return null;
  const rest = lines.slice(mark + 1);
  const bodyAt = rest.findIndex((line) => SECTION_RE.test(line));
  if (bodyAt === -1) return { header: lines, sections: [] };
  return { header: [...lines.slice(0, mark + 1), ...rest.slice(0, bodyAt)], sections: splitSections(rest.slice(bodyAt)) };
}

// 与已有旁路文件合并：逐字节相同的章节不重复搬；同名章节内容不同则拒绝。
export function mergeSide(existing, moved) {
  const added = [];
  const skipped = [];
  for (const section of moved) {
    if (existing.sections.some((s) => same(s, section))) skipped.push(heading(section));
    else if (existing.sections.some((s) => heading(s) === heading(section))) return { conflict: heading(section) };
    else added.push(section);
  }
  const body = [...existing.sections.flat(), ...added.flat()].map((line) => (/\n$/.test(line) ? line : `${line}\n`));
  return { added, skipped, text: `${existing.header.join('')}${body.join('')}` };
}

function lineCounts(lines) {
  const counts = new Map();
  for (const line of lines) {
    const key = stripEol(line);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

// 主文件里原有的每一行，拆分后必须还在主文件或旁路文件里；返回丢失的行。
export function lostLines(originalMain, nextMain, nextSide) {
  const left = lineCounts(splitLines(nextMain));
  for (const [line, count] of lineCounts(splitLines(nextSide))) left.set(line, (left.get(line) ?? 0) + count);
  const lost = [];
  for (const [line, count] of lineCounts(splitLines(originalMain))) {
    if ((left.get(line) ?? 0) < count) lost.push(line);
  }
  return lost;
}

export function parseArgs(argv) {
  const opts = { home: os.homedir(), agent: 'antigravity', table: path.join(HERE, 'agents.json'), limit: null, margin: 1024, blockRoom: DEFAULT_BLOCK_ROOM, apply: false };
  while (argv.length > 0) {
    const arg = argv.shift();
    if (arg === '--apply') opts.apply = true;
    else if (VALUED.has(arg)) {
      const value = argv.shift();
      if (!value || value.startsWith('--')) throw new Error(`${arg} 后面要跟一个值`);
      const key = arg.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      opts[key] = NUMERIC.has(key) ? Number(value) : value;
    } else throw new Error(`不认识的参数：${arg}`);
  }
  for (const key of NUMERIC) {
    const given = opts[key] !== null;
    if (given && (!Number.isInteger(opts[key]) || opts[key] <= 0)) throw new Error(`--${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)} 必须是正整数`);
  }
  return opts;
}

function today() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

function prepare(opts, table) {
  const entry = table.agents.find((a) => a.id === opts.agent);
  if (!entry?.fit) throw new Refuse(`agents.json 里没有带 fit 预设的 agent：${opts.agent}`);
  const limit = opts.limit ?? entry.rules?.limitBytes;
  if (!limit) throw new Refuse(`agents.json 里 ${entry.id} 没有记 limitBytes，也没有传 --limit`);
  const sideDir = homePath(opts.home, entry.fit.side.dir);
  const target = {
    entry,
    home: opts.home,
    limit,
    mainFile: homePath(opts.home, entry.rules.file),
    sideFile: path.join(sideDir, ...entry.fit.side.file.split('/')),
    pluginFile: path.join(sideDir, 'plugin.json'),
    pluginExisted: false,
    backup: '',
    original: '',
    plan: null,
    side: null,
  };
  if (!fs.existsSync(target.mainFile)) throw new Refuse(`规则文件不存在：${tidy(opts.home, target.mainFile)}`);
  target.pluginExisted = fs.existsSync(target.pluginFile);
  target.original = fs.readFileSync(target.mainFile, 'utf8');
  target.plan = plan({ text: target.original, limit, margin: opts.margin, blockRoom: opts.blockRoom });
  if (!target.plan.ok) throw new Refuse(`放不下，未写盘：${target.plan.reason}`);
  if (target.plan.need) target.side = composeSide(target, entry, target.plan.moved);
  target.backup = `${target.mainFile}.fleet-ops-bak.${today()}`;
  return target;
}

function composeSide(target, entry, moved) {
  if (!fs.existsSync(target.sideFile)) return { fresh: true, skipped: [], text: sideHeader(entry.fit.frontmatter) + moved.flat().join('') };
  const existing = parseSide(fs.readFileSync(target.sideFile, 'utf8'));
  if (!existing) throw new Refuse(`旁路文件 ${tidy(target.home, target.sideFile)} 已存在，但不是本脚本生成的（找不到生成标记），不覆盖。请先把它改名或移走。`);
  const merged = mergeSide(existing, moved);
  if (merged.conflict) throw new Refuse(`旁路文件里已有同名章节「${merged.conflict}」且内容不同，两份文件都没动。请先人工核对以哪一份为准。`);
  return { fresh: false, skipped: merged.skipped, text: merged.text };
}

// 写盘前的自检：旁路文件放得下，且主文件原有的每一行都有去处。
function checkPlan(target) {
  if (Buffer.byteLength(target.side.text, 'utf8') > target.limit) throw new Refuse(`搬过去之后旁路文件会超过 ${fmt(target.limit)} 字节的上限，未写盘。`);
  const lost = lostLines(target.original, target.plan.main.join(''), target.side.text);
  if (lost.length > 0) throw new Refuse(`自检未通过，未写盘：有 ${lost.length} 行在拆分后会丢失，例如「${lost[0].slice(0, 40)}」。`);
}

function describe(target, home, applied) {
  const at = (file) => tidy(home, file);
  const { plan: p } = target;
  const out = [applied ? '已写盘并通过复核：' : '拆分计划（干跑，未写盘）：'];
  out.push(`agent       ${target.entry.id}（${target.entry.label}）`);
  out.push(`主文件      ${at(target.mainFile)}  ${fmt(p.before)} 字节 → ${fmt(bytes(p.main))} 字节（上限 ${fmt(p.limit)}，留余量 ${fmt(p.margin)}）`);
  if (p.block.length > 0) out.push(`托管区块    ${fmt(bytes(p.block))} 字节，完整保留；位置从第 ${fmt(p.blockOffsetBefore)} 字节挪到第 ${fmt(p.blockOffsetAfter)} 字节`);
  else out.push(`托管区块    文件里暂时没有，已为它预留 ${fmt(p.reserve)} 字节（--block-room）`);
  out.push(`留在主文件  开头 + ${p.keep} 节`);
  out.push(`搬到旁路    ${p.moved.length} 节，${fmt(bytes(p.moved.flat()))} 字节：`);
  out.push(...p.moved.map((s) => `              ${heading(s)}`));
  if (target.side.skipped.length > 0) out.push(`旁路已有    ${target.side.skipped.length} 节逐字节相同，不重复搬：${target.side.skipped.join('；')}`);
  const added = p.moved.length - target.side.skipped.length;
  out.push(`旁路文件    ${at(target.sideFile)}  ${target.side.fresh ? '新建' : added > 0 ? '追加' : '已有，内容不变'}，共 ${fmt(Buffer.byteLength(target.side.text, 'utf8'))} 字节`);
  out.push(`插件清单    ${at(target.pluginFile)}  ${target.pluginExisted ? '已存在，不覆盖' : '新建'}`);
  out.push(`备份        ${at(target.backup)}`);
  if (!applied) out.push('确认无误后加 --apply 执行。');
  return out.join('\n');
}

function writeSplit(target) {
  if (!fs.existsSync(target.backup)) fs.copyFileSync(target.mainFile, target.backup);
  fs.mkdirSync(path.dirname(target.sideFile), { recursive: true });
  // 先写旁路再写主文件：中途失败时最坏只是旁路里多出副本，主文件完好。
  fs.writeFileSync(target.sideFile, target.side.text);
  fs.writeFileSync(target.mainFile, target.plan.main.join(''));
  if (!fs.existsSync(target.pluginFile)) {
    const manifest = { name: target.entry.fit.side.name, description: `${target.entry.label} 规则文件的延伸部分，由 agent-fleet-ops 的 fit-rule-file.mjs 生成` };
    fs.writeFileSync(target.pluginFile, `${JSON.stringify(manifest, null, 2)}\n`);
  }
}

// 写盘后回读复核；有问题就把主文件从备份还原。
function verifyWritten(target) {
  const main = fs.readFileSync(target.mainFile, 'utf8');
  const side = fs.readFileSync(target.sideFile, 'utf8');
  const problems = [];
  if (Buffer.byteLength(main, 'utf8') > target.plan.limit - target.plan.margin) problems.push(`主文件 ${fmt(Buffer.byteLength(main, 'utf8'))} 字节，超过上限减余量`);
  if (Buffer.byteLength(side, 'utf8') > target.plan.limit) problems.push(`旁路文件 ${fmt(Buffer.byteLength(side, 'utf8'))} 字节，超过上限`);
  const block = locateBlock(splitLines(main));
  if (!block || !same(block.block, target.plan.block)) problems.push('主文件里的托管区块不完整');
  const lost = lostLines(target.original, main, side);
  if (lost.length > 0) problems.push(`有 ${lost.length} 行丢失`);
  if (problems.length === 0) return;
  fs.copyFileSync(target.backup, target.mainFile);
  if (target.side.fresh) fs.rmSync(target.sideFile, { force: true });
  throw new Refuse(`写盘后复核未通过，已把主文件还原：${problems.join('；')}`);
}

function run(opts) {
  const table = JSON.parse(fs.readFileSync(opts.table, 'utf8'));
  const target = prepare(opts, table);
  if (!target.plan.need) {
    return { code: 0, text: `${tidy(opts.home, target.mainFile)} 有 ${fmt(target.plan.before)} 字节，没有超过 ${fmt(target.plan.limit - opts.margin)} 字节（上限 ${fmt(target.plan.limit)} − 余量 ${fmt(opts.margin)}），不需要拆分。` };
  }
  checkPlan(target);
  if (opts.apply) {
    writeSplit(target);
    verifyWritten(target);
  }
  return { code: 0, text: describe(target, opts.home, opts.apply) };
}

const USAGE = `用法：node fit-rule-file.mjs [--agent <id>] [--home <主目录>] [--limit <字节>] [--margin <字节>] [--block-room <字节>] [--apply]
  --agent       拆哪个 agent 的规则文件（默认 antigravity；取 agents.json 里的 fit 预设）
  --home        主目录（默认当前用户的主目录）
  --limit       覆盖读取上限（默认取 agents.json 的 limitBytes）
  --margin      安全余量，默认 1024 字节
  --block-room  文件里还没有 ShipGate 托管区块时为它预留的字节数，默认 ${fmt(DEFAULT_BLOCK_ROOM)}
  --apply       真的写盘（不带它只打印计划）
退出码：0 拆好或不需要拆；2 用法错误；3 放不下或拒绝覆盖。
撤销：把 <主文件>.fleet-ops-bak.<日期> 复制回去，删除旁路插件目录。`;

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`${err.message}\n${USAGE}\n`);
    return 2;
  }
  try {
    const { code, text } = run(opts);
    process.stdout.write(`${text}\n`);
    return code;
  } catch (err) {
    if (!(err instanceof Refuse)) throw err;
    process.stdout.write(`${err.message}\n`);
    return 3;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
