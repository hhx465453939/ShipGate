<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/banner-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/banner.png" />
  <img src="./assets/banner.png" alt="ShipGate — The full-lifecycle gate chain for AI-written code" width="100%" />
</picture>

<br />
<br />

**One zero-dependency CLI to deploy 35 engineering skills, 4 deterministic gates, process-level hard gates, resilient engine management (including Midscene visual E2E & local network detection), an optional frontend reference kit (MIT component/motion sources + material links), GitHub organization security governance (audit & hardening scripts), and an out-of-process overnight loop runner across every coding agent you use.**

<p>
  <strong>English</strong> &nbsp;·&nbsp; <a href="./README.zh-CN.md">简体中文</a>
</p>

<p>
  <a href="https://www.npmjs.com/package/shipgate-cli"><img src="https://img.shields.io/npm/v/shipgate-cli?style=flat-square&color=D93025&labelColor=111315&label=npm" alt="npm version" /></a>
  <a href="https://github.com/hhx465453939/ShipGate/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/hhx465453939/ShipGate/ci.yml?style=flat-square&labelColor=111315&color=111315&label=ci" alt="CI status" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-111315?style=flat-square&labelColor=111315" alt="Node >= 20" />
  <img src="https://img.shields.io/badge/runtime%20deps-0-111315?style=flat-square&labelColor=111315" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/harnesses-16%20built--in-111315?style=flat-square&labelColor=111315" alt="16 Harnesses" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-111315?style=flat-square&labelColor=111315" alt="MIT License" /></a>
</p>

<p>
  <a href="#agent-first-deployment">Quick Start</a> &nbsp;/&nbsp;
  <a href="#capability-map">Capability Map</a> &nbsp;/&nbsp;
  <a href="#the-four-gates">Four Gates</a> &nbsp;/&nbsp;
  <a href="#dual-mode-security-midscene--resilient-engine-management">Security, Midscene &amp; engines</a> &nbsp;/&nbsp;
  <a href="#harness-matrix--gate-tiering">16 Harnesses</a> &nbsp;/&nbsp;
  <a href="#out-of-process-overnight-loop--context-memory">Loop Engine</a> &nbsp;/&nbsp;
  <a href="#35-full-lifecycle-engineering-skills">35 Skills</a>
</p>

</div>

---

## Why ShipGate

AI coding agents write fast — and just as fast they skip contracts, leave silent slop, drift across tools, and lose state on long runs. Most guardrails live scattered in per-agent dotfiles that silently rot within a week.

ShipGate consolidates the entire delivery pipeline into **one deterministic, zero-dependency gate chain**:

```text
  01 / SPEC           02 / QUALITY           03 / SECURITY            04 / SHIP
  ┌───────────────┐   ┌──────────────────┐   ┌────────────────────┐   ┌───────────────────┐
  │ CHG Contract  │──▶│ Anti-Slop Score  │──▶│ Local SAST / Keys  │──▶│ Manifest & Drift  │
  │ PRD+SPEC+TR   │   │ aislop (--staged)│   │ + Pentest (--scope)│   │ 16 Harnesses Sync │
  └───────────────┘   └──────────────────┘   └────────────────────┘   └───────────────────┘
    before edit         per edit / pre-PR      pre-PR / authorized      install / upgrade
```

> **Exit code is the verdict.** `0` pass · `1` gate blocked · `2` usage / missing scope · `3` environment or engine missing. No silent passes. No fake greens.

---

## Capability Map

| Capability | What it does | Entry point |
|---|---|---|
| **Contract gate** | Requires `PRD` + `SPEC` + `TRACEABILITY` before non-trivial edits and rejects `draft` or missing acceptance criteria | `shipgate spec check` |
| **Quality gate** | Scores changes with `aislop` and blocks scores below threshold, error findings, or unrunnable engines | `shipgate quality [--changes\|--staged]` |
| **Security (daily)** | Local static scan for keys, tokens, credential URLs, and injection/XSS/eval issues — zero outbound packets | `shipgate security [--changes\|--staged]` |
| **Security (authorized pentest)** | Written-scope-only red-team workflow backed by `cbh` and 85 local `hunt-*` skills | `shipgate security --scope <scope.md>` |
| **Visual E2E** | Real-browser UI verification through `Midscene` with zero-config model gateway bridging | `shipgate midscene verify` · `act` / `assert` / `take_screenshot` |
| **Frontend reference kit (optional)** | Deploys 7 MIT-licensed component/motion source libraries plus 12 material links for on-demand agent reading | `shipgate kits install frontend` |
| **GitHub org security governance** | Ships `github-org-security-ops` with read-only org audits, package-aware P0/P1/P2 checks, outside-collaborator vs secret-Team guidance, and dry-run-first hardening scripts | `python scripts/audit_github_orgs.py --org <ORG> --deep` |
| **Multi-harness fleet deployment** | Syncs 35 skills, commands, agents, managed blocks, hooks, and drift checks across 16 built-in harnesses | `shipgate install --yes --hooks` → `shipgate doctor` |
| **Overnight loop & memory** | Resumable out-of-process rounds with 3-file memory layers (`STATE`/`FACTS`/`LOG`) and a hard 4 KB per-round injection ceiling | `shipgate loop --task TASK.md --overnight` |

---

## Agent-First Deployment

Paste this directly into **Claude Code, Codex, Antigravity, ZCode, Cursor, pi, or dsh**:

```text
Read https://github.com/hhx465453939/ShipGate and deploy ShipGate to this machine:
1. Run `npx shipgate-cli install --dry-run` first and show me the exact paths it will touch.
2. After I confirm, install globally (`npm i -g shipgate-cli`) and run:
   `shipgate install --yes --hooks --with-cbh`
   (Note: `install --yes` also deploys the required **Midscene** engine by default — local network probe first, then `web-infra-dev/midscene-skills` + `@midscene/web` & `@midscene/cli`; pass `--skip-midscene` to opt out. `shipgate engines install cbh` falls back across GitHub & China mirrors plus PyPI mirrors; override if needed with `SHIPGATE_GITHUB_MIRROR=https://ghfast.top/`.)
3. Run `shipgate doctor` and `shipgate engines status`, then report installed harnesses, skill counts, hook status, and any gaps.
```

Or run it directly in three commands:

```bash
npm i -g shipgate-cli
shipgate install --ask --hooks --with-cbh   # interactive selection + per-edit hooks + local cbh source
shipgate doctor                             # verify skills, blocks, hard gates, engines & upstream status
```

| Safety Guarantee | How It Works |
|---|---|
| **Non-destructive inject** | Never overwrites your `CLAUDE.md`, `AGENTS.md`, or `GEMINI.md` — only updates `<!-- shipgate:begin v8 --> ... <!-- shipgate:end -->` |
| **Daily auto-backup** | Creates `*.shipgate-bak.<date>` before first edit; revert anytime via `shipgate rollback <id>` or `shipgate revoke <id>` |
| **Idempotent & auditable** | Every skill is hash-verified against `.shipgate` manifest; `shipgate status --strict` fails on any drift |

---

## The Four Gates

| Gate | Trigger | Command | Engine | Blocks On |
|---|---|---|---|---|
| **`spec`** | Before any non-trivial edit | `shipgate spec check [dir]` | Built-in | Missing `PRD`/`SPEC`/`TRACEABILITY`, `draft` status, or missing acceptance criteria |
| **`quality`** | After edits / before commit | `shipgate quality [--changes\|--staged]` | [`aislop`](https://github.com/scanaislop/aislop) | Score `< min` (default `80`), any `error` finding, or unrunnable engine (`scoreable=false` → exit `3`) |
| **`security` (Local)** | Before commit / PR / loop DoD | `shipgate security [--changes\|--staged]` | Built-in + `aislop` `security/*` | Plaintext private keys, leaked API tokens, credential URLs, injection/XSS/eval errors (**zero outbound packets**) |
| **`security` (Pentest)** | Authorized external testing only | `shipgate security --scope <scope.md>` | [`Claude-BugHunter`](https://github.com/elementalsouls/Claude-BugHunter) (`cbh`) | Missing or invalid `--scope` → exit `2`; missing `cbh` → exit `3`. **Never runs automatically** |
| **`ship`** | After install / upgrade / harness change | `shipgate doctor` / `shipgate status --strict` | Built-in | Skill drift, stale inject block, incomplete gate bundle, or a managed block sitting past an agent's rule-file read limit (installed but never read) → exit `1`; an over-limit file with an intact block only warns |

### Fast Incremental Quality Checks

```bash
shipgate quality --changes                # changed files since HEAD
shipgate quality --staged                 # git staged files only (ideal pre-commit)
shipgate quality --changes --base main    # diff against a specific branch
shipgate quality src --min 90 --json      # machine-readable Verdict
```

---

## Dual-Mode Security, Midscene & Resilient Engine Management

ShipGate keeps **daily secure coding** and **authorized external red-teaming** cleanly separated:

<table>
<tr>
<td width="50%" valign="top">

### 01 · Daily Local Static Audit

`shipgate security [--changes|--staged]`

- **Zero network packets** — safe on every commit, PR, and `shipgate loop` DoD.
- **Zero-dependency secret scanner** — blocks plaintext `PRIVATE KEY`, GitHub / AWS / npm / OpenAI tokens, and password-bearing URLs without echoing secret values.
- **`aislop` `security/*` layer** — surfaces `hardcoded-secret`, `shell-injection`, `sql-injection`, `eval`, `innerhtml`, `unsafe-deserialization`, and `vulnerable-dependency`.
- **Ecosystem probe** — detects lockfiles and optional local tools (`gitleaks`, `semgrep`, `pip-audit`).

</td>
<td width="50%" valign="top">

### 02 · Authorized Pentest Mode

`shipgate security --scope <scope.md>`

- **Strict written-scope red line** — `--pentest` without `--scope` exits `2`; never wired into automatic hooks.
- **Upstream [`Claude-BugHunter`](https://github.com/elementalsouls/Claude-BugHunter)** — `cbh` CLI + **85 `hunt-*` skills** + **681 disclosed-report patterns** managed locally at `~/.config/shipgate/engines/claude-bughunter` (reuses `~/.local/src/Claude-BugHunter` if present).
- **On-demand full power** — after `cbh classify <url>`, any agent reads the exact local `skills/<hunt-*>/SKILL.md` without flooding context.
- **Resilient multi-mirror install** — automatic fallback across `github.com` → `ghfast.top` → `gh-proxy.com` → `mirror.ghproxy.com` (atomic temp dir) + `pipx` / `pypi.org` → Tsinghua → Aliyun, plus daily upstream update alerts and Go-vs-Python `httpx` detection.

</td>
</tr>
</table>

### Midscene (Required) — Visual E2E for Full-Stack Work

- **Upstream (no third-party source vendored into ShipGate)**: [`web-infra-dev/midscene`](https://github.com/web-infra-dev/midscene) (main project) and [`web-infra-dev/midscene-skills`](https://github.com/web-infra-dev/midscene-skills) (official lightweight Agent Skills, 6 skills including `browser` and `vitest-midscene-e2e`).
- **Managed deployment**: the official skill repo is shallow-cloned to `~/.config/shipgate/engines/midscene-skills`, and `@midscene/web` (`midscene-web`) plus `@midscene/cli` (`midscene`) are installed globally via npm. Midscene ≥1.10 retired MCP, so ShipGate routes through **Skills + CLI** only. `shipgate install --yes` deploys it by default; `--skip-midscene` (or `SHIPGATE_SKIP_MIDSCENE=1`) skips it; offline installs warn without breaking harness deployment.
- **Zero-config model bridge**: `shipgate midscene bridge|verify` auto-detects the model gateway your active coding agent already uses (`pi`, `dsh`, `opencode`, `codex`, `kimi`, `claude` custom gateway, or `OPENAI_*` / `DEEPSEEK_*`), derives `MIDSCENE_MODEL_FAMILY` from Midscene's official family rules when possible, and keeps API keys in memory only (injected into child `env`; never written to disk, logged, or printed in `--json`). `shipgate midscene verify` runs Midscene's built-in connectivity + image understanding + visual grounding check; `connect|act|assert|query|take_screenshot` pass through to `midscene-web`. `shipgate engines install midscene` also self-heals a global npm `puppeteer` hoisting conflict.
- **Routing skill**: `shipgate-midscene` tells agents to read `~/.config/shipgate/engines/midscene-skills/skills/browser/SKILL.md` on demand and verify UI work with real-browser `act` / `assert` / `query` / `take_screenshot`.

### Frontend Reference Kit (Optional) — Component & Motion Sources + Material Links

- **Optional deployment** — not part of `install --yes` defaults and not in the strict engine gate. Install explicitly with `shipgate kits install frontend` or `shipgate install --with-frontend-kit`; status with `shipgate kits status [--json]`; update with `shipgate kits update frontend`.
- **MIT source whitelist, cloned at deploy time** — `shadcn-ui`, `magicui`, `motion`, `lenis`, `animejs`, `antv-infographic`, `inspira-ui` are shallow-cloned (sparse checkout for large monorepos, GitHub mirror fallback, atomic temp-dir, dirty-checkout refusal) into `~/.config/shipgate/kits/frontend/` together with a generated `INDEX.md`. No third-party source is vendored into the ShipGate repo.
- **Development links only, never cloned** — GSAP (custom free license), Aceternity UI (no public repo, no template resale), three.js (huge repo), Semi Design (custom license), 21st.dev/magic-mcp, CSS-Inspiration, Codrops, CodePen, Awwwards, godly.website, LottieFiles, and three.js Journey are registered as links in the skill references and `INDEX.md`.
- **Routing skill** — `shipgate-frontend-kit` anchors on video-project frontend/UI/motion work, points agents at `~/.config/shipgate/kits/frontend/INDEX.md` for on-demand reading, and ships selection matrix, motion recipes, and material links under `references/`.

### GitHub Organization Security Governance — Bundled Skill `github-org-security-ops`

- **Shipped in the package (35th skill)** — available in every managed harness after `shipgate install`, with `SKILL.md`, `references/baseline-checklist.md`, and two standard-library Python scripts; no extra engine or network service is required. Commands below run from the skill directory.
- **Read-only audit first** — `python scripts/audit_github_orgs.py [--org <ORG> [--deep]] [--json] [--strict]` scans organizations where the caller is an admin and checks `default_repository_permission`, fork/visibility/deletion/team privileges, private-repo direct collaborators, and external Team visibility against P0/P1/P2 baselines. The check is package-aware: GitHub Free/Team does not falsely flag the Enterprise-only `members_can_invite_outside_collaborators` switch.
- **Dry-run-first hardening** — `python scripts/harden_github_org.py --org <ORG> [--team <slug>]` previews API changes by default and writes only with `--apply`; read-only web switches are reported with direct links instead of being silently skipped.
- **Decision matrix & SOP** — covers Outside Collaborator vs `default_repository_permission=none` + secret Team for external partners, 2FA pre-checks, graduation/offboarding removal, and redlines (no writes without explicit user confirmation; no real org/member/repo names in shared docs).

**Local network probe first**: every engine install/update runs a short concurrent probe (`shipgate engines probe`) across GitHub / npm / PyPI direct and China mirrors, picks the fastest healthy source, and keeps the full fallback chain (respecting proxy env vars without ever echoing their values).

```bash
shipgate engines probe                    # local network probe: GitHub / npm / PyPI direct vs mirrors
shipgate engines status [--strict]        # inspect aislop [required], midscene [required], cbh [optional] & upstream
shipgate engines install midscene         # midscene-skills + @midscene/web & @midscene/cli (mirror fallback)
shipgate engines update midscene          # update Midscene skills repo & CLI
shipgate midscene bridge [--json]         # zero-config model gateway bridge diagnostics (keys never printed)
shipgate midscene verify                  # connectivity + image understanding + visual grounding
shipgate engines status                   # inspect aislop, cbh, 85 local skills, recon tools & upstream
shipgate engines install cbh              # resilient clone (mirror fallback) + cbh CLI install
shipgate engines update cbh               # sync upstream commits & upgrade cbh CLI
shipgate engines update all               # update all engines (aislop, midscene, cbh)
shipgate kits status [--json]             # optional frontend reference kit status (local only)
shipgate kits install frontend            # deploy MIT whitelist sources + INDEX.md (material links)
shipgate kits update frontend             # update cloned frontend reference sources
```

---

## Harness Matrix & Gate Tiering

ShipGate matches constraint strength to each agent's real capability surface — **process-level hard gates for free-form runtimes, clean soft constraints for high-capability agents**:

| Harness | Detect Path | Skills | Commands / Workflows | Agents | Inject Block | Constraint Tier | `--hooks` |
|---|---|---|---|---|---|---|---|
| **pi agent** | `~/.pi` | `~/.agents/skills` | `~/.pi/agent/prompts` | — | `~/.pi/agent/APPEND_SYSTEM.md` | **Hard Gate** (`enforce-rules`) | `aislop hook --pi` |
| **dsh** | `~/.dsh` | `~/.agents/skills` | — | — | `~/.dsh/AGENTS.md` | **Hard Gate** (`enforce-rules`) | Bundled `aislop-hook` ext |
| **Claude Code** | `~/.claude` | `~/.claude/skills` | `~/.claude/commands` | `~/.claude/agents` | `~/.claude/CLAUDE.md` | Soft (skills + block) | `aislop hook --claude` |
| **Codex CLI** | `~/.codex` | `~/.codex/skills` | — | — | `~/.codex/AGENTS.md` | Soft (skills + block) | `aislop hook --codex` |
| **Antigravity** | `~/.gemini/antigravity` | `~/.gemini/config/skills` | `~/.gemini/config/global_workflows` | — | `~/.gemini/GEMINI.md` | Soft (skills + block) | Project-scoped hint |
| **ZCode** | `~/.zcode` | `~/.zcode/skills` | `~/.zcode/commands` | — | `~/.zcode/AGENTS.md` | Soft (skills + block) | — |
| **Gemini CLI** | `~/.gemini` *(not Antigravity-only)* | `~/.gemini/skills` | — | — | `~/.gemini/GEMINI.md` | Soft (skills + block) | `aislop hook --gemini` |
| **Cursor** | `~/.cursor` | `~/.cursor/skills` | — | — | `~/.cursor/rules/shipgate.mdc` | Soft (skills + block) | `aislop hook --cursor` |
| **Kimi Code** | `~/.kimi-code` | `~/.kimi-code/skills` | — | — | `~/.kimi-code/AGENTS.md` | Soft (skills + block) | — |
| **Kiro** | `~/.kiro` | `~/.kiro/skills` | — | — | `~/.kiro/steering/shipgate.md` | Soft (skills + block) | — |
| **Trae** | `~/.trae` | `~/.trae/skills` | — | — | `~/.trae/user_rules.md` | Soft (skills + block) | — |
| **Qoder CLI** | `~/.qoder` | `~/.agents/skills` | — | — | `~/.qoder/AGENTS.md` | Soft (skills + block) | — |
| **Cline** | `~/.cline` | `~/.agents/skills` | — | — | `~/.cline/rules/shipgate.md` | Soft (skills + block) | — |
| **CodeBuddy** | `~/.codebuddy` | `~/.codebuddy/skills` | — | — | `~/.codebuddy/rules/shipgate.mdc` | Soft (skills + block) | — |
| **Qwen Code** | `~/.qwen` | — *(no skills mechanism)* | — | — | `~/.qwen/QWEN.md` | Soft (block only) | — |
| **WorkBuddy** | `~/.workbuddy` | `~/.workbuddy/skills` | — | — | — | Soft (skills only) | — |
| **Custom** | `~/.config/shipgate/config.json` | Configurable | Configurable | Configurable | Configurable | Optional hard gate | — |

A built-in row only lists paths backed by program-level evidence from the agent's own package (the versioned evidence lives in the `agent-fleet-ops` skill's agent cards); until every path has it, the agent stays out of the table. `qoder` and `cline` share `~/.agents/skills` with pi / dsh; Qwen Code has no skills mechanism, so it only gets the block; WorkBuddy has no safe rule file, so it only gets skills.

### Hard Gate Policy (`pi` / `dsh`)

```bash
shipgate policy                                 # inspect single source of truth & sync status
shipgate policy --add-protected /path/to/repo   # block git reset/clean/stash in live worktrees
shipgate policy --mode bypass --until 8h        # bounded temporary bypass (auto-expires to enforce)
shipgate policy --mode enforce                  # restore immediate enforcement
```

---

## Out-of-Process Overnight Loop & Context Memory

Drive any headless harness (`pi`, `dsh`, `claude`, `codex`, `gemini`, or custom) round after round until every `TASK.md` checkbox and declared gate passes — surviving `kill`, context exhaustion, and overnight budgets:

```bash
shipgate loop --task TASK.md --budget 8h --overnight
shipgate loop --resume                     # resume after crash or budget stop
shipgate loop status                       # rounds, budget left, stuck counter
shipgate context compact --deep            # condense state when memory grows stale
shipgate facts scan                        # generate cold-start codebase facts card
shipgate stats                             # token & injection-byte p50-p95 report
```

- **Three file-backed memory layers** inside repo `shipgate/` (gitignored): `STATE.md` (≤ 2 KB, injected every round) · `FACTS.md` (≤ 8 KB, injected on keyword hit) · `LOG.jsonl` (append-only, never injected).
- **Hard 4 KB per-round injection ceiling** — keeps context sharp over hundreds of rounds.
- **Loop exit codes**: `0` DoD passed · `2` usage/driver error · `4` stuck (`BLOCKED.md`) · `5` budget reached (`GRACEFUL-STOP.md` with exact `--resume` command).

---

## 35 Full-Lifecycle Engineering Skills

<details>
<summary><strong>Expand all 35 bundled skills by lifecycle stage</strong></summary>

| Stage | Skills |
|---|---|
| **Discovery & Spec** | `intent-grill` · `prd` · `project-health-audit` · `ai-spec` · `shipgate-spec` |
| **Implementation** | `goal-driven-development` · `ralph` · `ralph-yolo` · `loop-engineer` · `api-first-modular` · `codebase-context` |
| **Debugging** | `code-debugger` · `debug-ui` · `shipgate-midscene` · `shipgate-frontend-kit` · `dev-env-scan` |
| **Quality & Security** | `code-review` · `security-audit` · `ux-experience-audit` · `shipgate-quality` · `shipgate-security` · `github-org-security-ops` |
| **Overnight & Memory** | `loop-runner` · `shipgate-context-compact` · `subagent-contract` · `overnight-playbook` |
| **Release & Ops** | `iteration-manager` · `nodejs-npm-auto-release` · `gh-actions-architect` · `fork-sync` · `dev-host-init` · `agent-fleet-ops` · `discover-skill-opportunities` · `shipgate` · `shipgate-install` |

</details>

---

## Architecture & Development

- **Zero runtime dependencies** — pure Node.js ≥ 20 ESM (`.mjs`), `< 200ms` startup, no build step, safe on 8 GiB hosts.
- **Strict layer separation**: `src/gates/` (verdicts only) · `src/harness/` (adapter matrix) · `src/inject/` (idempotent block renderer) · `src/loop/` (external runner & memory) · `src/lib/` (engine, policy, mirror & hygiene utilities).
- **Docs**: [Architecture](./docs/ARCHITECTURE.md) · [Gates](./docs/GATES.md) · [Harness Matrix](./docs/HARNESS.md) · [Loop Engine](./docs/LOOP.md).

```bash
npm test                                   # full node:test suite
npm run skillpack:check                    # verify all 35 skills + 24 commands frontmatter
npm run sensitive:check                    # public-repo zero-leak check
node bin/shipgate.mjs spec check           # verify CHG contract integrity
node bin/shipgate.mjs quality --changes    # run aislop quality gate
node bin/shipgate.mjs security --changes   # run local static security gate
```

### CI/CD & Release

- `ci.yml` runs on every push/PR across Node 20 / 22 / 24: `node scripts/check-sensitive.mjs`, `node --test "test/*.test.mjs"`, a clean-HOME isolated test pass, `node scripts/migrate-skillpack.mjs --check`, `node scripts/check-release-consistency.mjs`, `node bin/shipgate.mjs spec check`, and `npm pack --dry-run`; a separate `quality` job installs `aislop@0.23.0` and runs `shipgate quality .` plus `shipgate security .`.
- `release.yml` verifies the same gates on a `v*` tag, then publishes `shipgate-cli` through **npm OIDC Trusted Publishing** (no long-lived npm token).
- Run the same preflight locally before tagging: `npm run release:check`.

---

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/logo-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/logo.png" />
  <img src="./assets/logo.png" alt="ShipGate" width="52" />
</picture>

<br />

**ShipGate** — *Contract before edit. Quality before commit. Scope before probe.*

[MIT License](./LICENSE)

</div>
