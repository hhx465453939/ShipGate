import path from 'node:path';
import { exists, readIfExists, readText } from '../lib/fsx.mjs';
import { skillsSource, sourceTreeDrift } from '../lib/skills.mjs';
import { blockVersion, expectedBlockVersion } from '../inject/render.mjs';

const BEGIN_MARK = /<!-- shipgate:begin v\d+ -->/;
const END_MARK = '<!-- shipgate:end -->';
const FIT_TABLE = path.join('agent-fleet-ops', 'scripts', 'agents.json');
const FIT_SCRIPT = path.join('agent-fleet-ops', 'scripts', 'fit-rule-file.mjs');

const fmt = (n) => n.toLocaleString('en-US');

// The split tool is a preset in the fleet-ops table, not something every agent
// has; without a preset the only honest advice is to move the text by hand.
function fitRemedy(harness, skillsRoot) {
  const table = readIfExists(path.join(skillsRoot, FIT_TABLE));
  const hasPreset = table ? Boolean(JSON.parse(table).agents?.find((agent) => agent.id === harness.id)?.fit) : false;
  if (!hasPreset) return `把上限之后的章节挪到 ${harness.label ?? harness.id} 支持的其他规则来源里`;
  return `拆分（先看计划，确认后加 --apply）：node "${path.join(skillsRoot, FIT_SCRIPT)}" --agent ${harness.id}`;
}

/**
 * Is the managed block something the agent can actually read?
 *
 * Several agents stop reading a rule file at a fixed byte count. A block that
 * sits past it is installed, hash-verified and green everywhere, and never
 * reaches the model. Only ShipGate's own block makes this an error: user rules
 * lost beyond the limit are a warning, because the installer must not move the
 * user's text — it names the command that can.
 */
export function ruleFileFindings(harness, { skillsRoot = skillsSource() } = {}) {
  const limit = harness.ruleLimitBytes;
  if (!limit || !harness.injectPath || !exists(harness.injectPath)) return [];
  const text = readText(harness.injectPath);
  const found = blockVersion(text);
  // A missing or stale block is already reported by the version check.
  if (!found || found !== expectedBlockVersion()) return [];

  const total = Buffer.byteLength(text, 'utf8');
  if (total <= limit) return [];
  const beginAt = text.search(BEGIN_MARK);
  const endAt = text.indexOf(END_MARK, beginAt);
  const blockStart = Buffer.byteLength(text.slice(0, beginAt), 'utf8');
  const blockEnd = endAt === -1 ? total : Buffer.byteLength(text.slice(0, endAt + END_MARK.length), 'utf8');
  const label = harness.label ?? harness.id;
  const remedy = fitRemedy(harness, skillsRoot);

  if (blockEnd > limit) {
    return [
      {
        code: 'RULE_BLOCK_TRUNCATED',
        level: 'error',
        harness: harness.id,
        message: `规则文件共 ${fmt(total)} 字节，托管区块排在第 ${fmt(blockStart)}–${fmt(blockEnd)} 字节，超出了 ${label} 的读取上限 ${fmt(limit)} 字节：agent 读不到 ShipGate 规则`,
        remedy,
      },
    ];
  }
  return [
    {
      code: 'RULE_FILE_OVER_LIMIT',
      level: 'warn',
      harness: harness.id,
      message: `规则文件共 ${fmt(total)} 字节，超过了 ${label} 的读取上限 ${fmt(limit)} 字节：上限之后的 ${fmt(total - limit)} 字节 agent 读不到（托管区块在上限之内，不受影响）`,
      remedy,
    },
  ];
}

/**
 * Verifies that each target harness actually holds what the manifest claims:
 * skill files present with matching hashes, inject block present and readable,
 * gate bundle present for free-form harnesses.
 */
export function runShipGate({ harnesses = [], manifest, skillsSource: source }) {
  const findings = [];

  for (const harness of harnesses) {
    const record = manifest.harnesses[harness.id] ?? { skills: {}, inject: null, gate: null };

    if (harness.skillsPath) {
      for (const name of Object.keys(record.skills ?? {})) {
        const installed = path.join(harness.skillsPath, name, 'SKILL.md');
        const sourceDir = path.join(source, name);
        const destDir = path.join(harness.skillsPath, name);
        const entry = path.join(sourceDir, 'SKILL.md');
        if (!exists(installed)) {
          findings.push({ level: 'error', harness: harness.id, message: `skill 缺失：${installed}` });
          continue;
        }
        // The destination must carry every source file with matching content.
        // Files the destination adds on its own (e.g. codex's agents/openai.yaml
        // inside a skill) are not drift — comparing whole-tree hashes here made
        // every install look inconsistent. Nor are line endings: this check can
        // run from another copy than the one that installed (npm tarball vs an
        // autocrlf checkout), and the two differ in every CRLF. installSkills()
        // stays byte-exact on purpose.
        if (exists(entry) && sourceTreeDrift(sourceDir, destDir, { ignoreEol: true })) {
          findings.push({ level: 'error', harness: harness.id, message: `skill 与源不一致，需要重装：${name}` });
        }
      }
    }

    if (harness.injectPath) {
      if (!exists(harness.injectPath)) {
        findings.push({ level: 'error', harness: harness.id, message: `注入文件缺失：${harness.injectPath}` });
      } else {
        const found = blockVersion(readText(harness.injectPath));
        const expected = expectedBlockVersion();
        if (!found) {
          findings.push({ level: 'error', harness: harness.id, message: `注入文件没有 shipgate 区块：${harness.injectPath}` });
        } else if (expected && found !== expected) {
          // A stale block (e.g. v2 left over from an older release) looks
          // installed but teaches the agent old rules — that is drift too.
          findings.push({
            level: 'error',
            harness: harness.id,
            message: `注入区块是 ${found}，当前版本是 ${expected} —— 重跑 shipgate install：${harness.injectPath}`,
          });
        }
      }
      findings.push(...ruleFileFindings(harness, { skillsRoot: source }));
    }

    if (harness.gateDest) {
      if (!exists(harness.gateDest)) {
        findings.push({ level: 'error', harness: harness.id, message: `硬门控产物缺失：${harness.gateDest}` });
      } else if (!exists(path.join(harness.gateDest, 'policy.js'))) {
        findings.push({ level: 'error', harness: harness.id, message: `硬门控产物不完整（缺 policy.js）：${harness.gateDest}` });
      }
    }
  }

  // Warnings describe a real problem that is not ShipGate's own artefact
  // (user rules past an agent's read limit); only errors mean "not as installed".
  const errors = findings.filter((finding) => finding.level === 'error');
  const ok = errors.length === 0;
  const summary = !ok
    ? `${errors.length} 处产物不一致`
    : findings.length > 0
      ? `${harnesses.length} 个 harness 的产物与 manifest 一致，另有 ${findings.length} 条提醒`
      : `${harnesses.length} 个 harness 的产物与 manifest 一致`;
  return {
    gate: 'ship',
    ok,
    code: ok ? 0 : 1,
    summary,
    findings,
    evidence: { harnesses: harnesses.map((h) => h.id) },
  };
}
