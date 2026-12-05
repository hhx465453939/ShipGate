import path from 'node:path';
import { expand } from '../lib/cfg.mjs';
import { exists, isSymlink, realpathOrNull } from '../lib/fsx.mjs';
import { which } from '../lib/exec.mjs';

/**
 * Built-in harness profiles: what each agent can actually consume.
 *
 * `gate` is only set for free-form harnesses (pi / dsh-like): they get a
 * process-level gate bundle. Claude Code / Codex / Gemini have no such hook
 * surface, so they are steered by skills + injected docs only — the docs say so
 * explicitly rather than pretending they are hard-gated.
 *
 * `ruleLimitBytes` is how much of a single rule file the agent reads at all.
 * Past it the content is gone (Antigravity cuts at the last newline, dsh skips
 * the whole file, ZCode keeps the head), so a managed block that sits beyond it
 * is installed but never read. A necessary condition only: dsh also caps the
 * whole instruction chain, which no single file can show.
 *
 * `legacy` lists locations an earlier ShipGate wrote to that the agent does not
 * read. `install --prune` retires them, one hash-verified entry at a time.
 */
export const BUILTIN = [
  {
    id: 'claude',
    label: 'Claude Code',
    detect: '~/.claude',
    skills: '~/.claude/skills',
    commands: '~/.claude/commands',
    agents: '~/.claude/agents',
    inject: '~/.claude/CLAUDE.md',
    gate: null,
  },
  {
    id: 'pi',
    label: 'pi agent',
    detect: '~/.pi',
    skills: '~/.agents/skills',
    // pi stores prompt/command templates here; the file shape (frontmatter
    // `description` + `# /name`) is identical to ShipGate's commands, so the 22
    // slash commands are reusable as-is.
    commands: '~/.pi/agent/prompts',
    agents: null,
    inject: '~/.pi/agent/APPEND_SYSTEM.md',
    gate: { dest: '~/.pi/agent/extensions/enforce-rules', kind: 'pi' },
  },
  {
    id: 'dsh',
    label: 'dsh',
    detect: '~/.dsh',
    // dsh's native user skill root is ~/.agents/skills (same one pi reads), not
    // ~/.dsh/skills. Verified against dsh 0.2.2-rc.3 in
    // agent-config-bridge/bridge/targets/dsh.json: "~/.agents/skills is a native
    // user skill root ... the same link pi uses is enough". Writing to
    // ~/.dsh/skills left the skills unread for a dsh-only user.
    skills: '~/.agents/skills',
    commands: null,
    agents: null,
    inject: '~/.dsh/AGENTS.md',
    // 65,536 bytes per instruction chain; a file over it is skipped whole, with
    // no error shown.
    ruleLimitBytes: 65536,
    gate: { dest: '~/.dsh/extensions/enforce-rules', kind: 'dsh' },
  },
  {
    id: 'codex',
    label: 'Codex CLI',
    detect: '~/.codex',
    skills: '~/.codex/skills',
    commands: null,
    agents: null,
    inject: '~/.codex/AGENTS.md',
    gate: null,
  },
  {
    id: 'gemini',
    label: 'Gemini CLI',
    detect: '~/.gemini',
    skills: '~/.gemini/skills',
    commands: null,
    agents: null,
    inject: '~/.gemini/GEMINI.md',
    gate: null,
  },
  {
    id: 'cursor',
    label: 'Cursor',
    detect: '~/.cursor',
    // Cursor reads user-level Agent Skills from ~/.cursor/skills (its 20 built-in
    // skills live in ~/.cursor/skills-cursor). Declaring null here left Cursor as
    // the only detected harness with zero gate skills.
    skills: '~/.cursor/skills',
    commands: null,
    agents: null,
    inject: '~/.cursor/rules/shipgate.mdc',
    gate: null,
  },
  {
    id: 'kimi',
    label: 'Kimi Code',
    detect: '~/.kimi-code',
    skills: '~/.kimi-code/skills',
    // Kimi's own Claude-importer docs state that Claude custom commands are
    // out of scope: there is no destination, so commands stay null instead of
    // inventing one.
    commands: null,
    agents: null,
    inject: '~/.kimi-code/AGENTS.md',
    gate: null,
  },
  {
    id: 'antigravity',
    label: 'Antigravity',
    // ~/.gemini/antigravity is the data directory; it only signals "installed".
    detect: '~/.gemini/antigravity',
    // User-scope skills and workflows are read from ~/.gemini/config/ (path tables
    // embedded in the 44.9.1 language server). Nothing reads
    // ~/.gemini/antigravity/global_*: writing there leaves status and doctor
    // green while Antigravity never loads a single file.
    skills: '~/.gemini/config/skills',
    // Workflows are deprecated (the built-in migrate-workflows skill says so),
    // but the 44.9.1 language server still scans ~/.gemini/config/global_workflows,
    // and 5 of the 24 commands have no same-name skill (api-first, debug,
    // gh-actions, loop, overnight). Dropping the target would lose those five.
    commands: '~/.gemini/config/global_workflows',
    agents: null,
    inject: '~/.gemini/GEMINI.md',
    // Each rule file is cut at the last newline before 24,000 bytes and shown
    // as `<truncated N bytes>`; the limit is not configurable.
    ruleLimitBytes: 24000,
    // Written by ShipGate ≤ 0.4.1. Files there are complete, status and doctor
    // stay green, and Antigravity never loads one of them.
    legacy: [
      { kind: 'skills', dir: '~/.gemini/antigravity/global_skills' },
      { kind: 'commands', dir: '~/.gemini/antigravity/global_workflows' },
    ],
    gate: null,
  },
  {
    id: 'zcode',
    label: 'ZCode',
    detect: '~/.zcode',
    // High-capability GUI/CLI agent: soft constraints only (skills + commands +
    // AGENTS.md managed block), no process-level hard gate extension.
    skills: '~/.zcode/skills',
    commands: '~/.zcode/commands',
    agents: null,
    inject: '~/.zcode/AGENTS.md',
    // 102,400 bytes per source file; the head is kept and `[File truncated:
    // AGENTS.md]` is appended.
    ruleLimitBytes: 102400,
    gate: null,
  },
  // The seven below are onboarded on program-level evidence only. Each path is
  // quoted from the agent's own package; grade and version live in
  // skills/agent-fleet-ops/references/agent-cards.md. None of them has a
  // verified hook surface or a command / subagent format compatible with
  // ShipGate's files, so those stay null instead of inventing a directory.
  {
    id: 'qwen',
    label: 'Qwen Code',
    detect: '~/.qwen',
    // No skills mechanism in 0.0.13: nothing in the package reads SKILL.md, so
    // pointing at a directory would install files no agent ever opens.
    skills: null,
    commands: null,
    agents: null,
    inject: '~/.qwen/QWEN.md',
    gate: null,
  },
  {
    id: 'kiro',
    label: 'Kiro',
    detect: '~/.kiro',
    skills: '~/.kiro/skills',
    // No user-level commands directory (0.12.200). ~/.kiro/agents exists but
    // takes Kiro's own tool tags, which ShipGate's subagent files do not carry.
    commands: null,
    agents: null,
    // Every *.md under ~/.kiro/steering is read (recursively, no fixed byte
    // limit; a dynamic guard only skips a file that would overflow the context
    // window). One dedicated file keeps the block out of the user's own steering.
    inject: '~/.kiro/steering/shipgate.md',
    gate: null,
  },
  {
    id: 'trae',
    label: 'Trae',
    detect: '~/.trae',
    skills: '~/.trae/skills',
    commands: null,
    agents: null,
    // The single user-rules file. Rules are cut at a limit the server sends
    // down (raw_rules_max_chars); the value is not known, so ruleLimitBytes
    // stays unset and the ship gate cannot check it — verify with a sentinel.
    inject: '~/.trae/user_rules.md',
    gate: null,
  },
  {
    id: 'qoder',
    label: 'Qoder CLI',
    detect: '~/.qoder',
    // Qoder 1.1.3 scans ~/.qoder/skills and then ~/.agents/skills (one level,
    // symlinks followed). The shared root is the one pi / dsh already read, so
    // one copy serves all of them.
    skills: '~/.agents/skills',
    // ~/.qoder/commands/*.md double as skills, but the file format is only
    // documented third-hand, so ShipGate's commands are not reused there.
    commands: null,
    agents: null,
    inject: '~/.qoder/AGENTS.md',
    gate: null,
  },
  {
    id: 'cline',
    label: 'Cline',
    detect: '~/.cline',
    // Cline 4.1.28 reads ~/.cline/skills and ~/.agents/skills.
    skills: '~/.agents/skills',
    commands: null,
    agents: null,
    // ~/.cline/rules is scanned one level deep; a dedicated file name keeps the
    // block apart from the user's rules. ~/.cline/AGENTS.md is not read.
    inject: '~/.cline/rules/shipgate.md',
    gate: null,
  },
  {
    id: 'codebuddy',
    label: 'CodeBuddy',
    detect: '~/.codebuddy',
    // The IDE scans several roots, but the CLI reads only the first one, so the
    // shared roots alone leave the CLI without any skill.
    skills: '~/.codebuddy/skills',
    commands: null,
    agents: null,
    // The IDE reads only .md / .mdc under ~/.codebuddy/rules; it does not read
    // ~/.codebuddy/CODEBUDDY.md. The CLI rejects a rule file over 40,000
    // *characters* (not bytes), which is not a byte limit, so ruleLimitBytes
    // stays unset; the fleet inventory checks it per character.
    inject: '~/.codebuddy/rules/shipgate.mdc',
    gate: null,
  },
  {
    id: 'workbuddy',
    label: 'WorkBuddy',
    detect: '~/.workbuddy',
    skills: '~/.workbuddy/skills',
    commands: null,
    agents: null,
    // Nowhere safe for a managed block (5.11.3): the persona files (SOUL.md,
    // IDENTITY.md, …) are rewritten by the app itself and truncated at 10,000
    // characters, and MEMORY.md is the user's own notes, cut at 4,000.
    inject: null,
    gate: null,
  },
];

/**
 * Resolve a declared skills path through a symlink/junction. `~/.agents/skills`
 * is a link to ~/.claude/skills on this machine, created and owned by
 * agent-config-bridge. ShipGate copies skills; writing through the link keeps
 * exactly one copy shared by claude / pi / dsh / qoder / cline. A broken link is
 * reported as broken instead of being silently replaced (creating the link is
 * bridge's job).
 */
function resolveSkillsPath(declaredPath) {
  if (!declaredPath) return { path: null, declared: null, followed: false, broken: false };
  const declared = expand(declaredPath);
  if (!isSymlink(declared)) return { path: declared, declared, followed: false, broken: false };
  const real = realpathOrNull(declared);
  if (!real) return { path: declared, declared, followed: true, broken: true };
  return { path: real, declared, followed: true, broken: false };
}

export function allHarnesses(cfg) {
  const custom = Object.entries(cfg.custom ?? {}).map(([id, value]) => {
    const ruleLimitBytes = value.ruleLimitBytes ?? null;
    if (ruleLimitBytes !== null && (!Number.isInteger(ruleLimitBytes) || ruleLimitBytes <= 0)) {
      throw new Error(`自定义 harness ${id} 的 ruleLimitBytes 必须是正整数`);
    }
    return {
      id,
      label: value.label ?? id,
      detect: value.detect ?? null,
      skills: value.skills ?? null,
      commands: value.commands ?? null,
      agents: value.agents ?? null,
      inject: value.inject ?? null,
      ruleLimitBytes,
      gate: value.gate ? { dest: value.gate.dest, kind: value.gate.kind ?? 'pi' } : null,
      custom: true,
    };
  });
  return [...BUILTIN, ...custom];
}

export function getHarness(id, cfg) {
  const found = allHarnesses(cfg).find((h) => h.id === id);
  if (!found) {
    throw new Error(`未知 harness: ${id}（可用：${allHarnesses(cfg).map((h) => h.id).join(', ')}）`);
  }
  return found;
}

export function resolveHarness(harness) {
  const skills = resolveSkillsPath(harness.skills);
  return {
    ...harness,
    detectPath: harness.detect ? expand(harness.detect) : null,
    skillsPath: skills.path,
    skillsDeclaredPath: skills.declared,
    skillsFollowed: skills.followed,
    skillsBroken: skills.broken,
    commandsPath: harness.commands ? expand(harness.commands) : null,
    agentsPath: harness.agents ? expand(harness.agents) : null,
    injectPath: harness.inject ? expand(harness.inject) : null,
    gateDest: harness.gate ? expand(harness.gate.dest) : null,
    ruleLimitBytes: harness.ruleLimitBytes ?? null,
    legacyPaths: (harness.legacy ?? []).map((item) => ({ kind: item.kind, dir: expand(item.dir) })),
  };
}

export function detected(harness, { whichFn = which } = {}) {
  // A harness without a detect path is user-declared (custom profile): it is
  // installable by intent, not skipped as "not on this machine".
  if (!harness.detectPath) return true;
  if (!exists(harness.detectPath)) return false;
  // Antigravity lives inside ~/.gemini/antigravity. A host that migrated fully
  // to Antigravity (no ~/.gemini/skills and no `gemini` CLI binary) must not be
  // misdetected as Gemini CLI and recreate an unused ~/.gemini/skills folder.
  if (harness.id === 'gemini' && exists(path.join(harness.detectPath, 'antigravity'))) {
    const hasGeminiSkills = Boolean(harness.skillsPath && exists(harness.skillsPath));
    const hasGeminiBin = Boolean(whichFn('gemini'));
    if (!hasGeminiSkills && !hasGeminiBin) return false;
  }
  return true;
}

export function capabilities(harness) {
  return {
    skills: Boolean(harness.skillsPath),
    commands: Boolean(harness.commandsPath),
    agents: Boolean(harness.agentsPath),
    inject: Boolean(harness.injectPath),
    gate: Boolean(harness.gateDest),
  };
}

/** Target harnesses for a run: explicit --harness wins, otherwise config list. */
export function selectHarnesses({ requested, cfg, includeUndetected = false }) {
  const all = allHarnesses(cfg).map(resolveHarness);
  const configured = cfg.harnesses === 'auto' || cfg.harnesses == null ? null : cfg.harnesses;

  const wanted =
    requested && requested !== 'all'
      ? requested.split(',').map((s) => s.trim()).filter(Boolean)
      : requested === 'all' || configured === null
        ? all.filter(detected).map((h) => h.id)
        : configured;

  const selected = wanted.map((id) => all.find((h) => h.id === id) ?? resolveHarness(getHarness(id, cfg)));
  const missing = selected.filter((h) => !detected(h));
  if (missing.length > 0 && !includeUndetected) {
    return { selected: selected.filter(detected), missing };
  }
  return { selected, missing };
}
