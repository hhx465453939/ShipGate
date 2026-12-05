import path from 'node:path';
import { HOME } from './cfg.mjs';
import { readIfExists, writeText } from './fsx.mjs';

/**
 * ShipGate's own configuration root.
 *
 * `SHIPGATE_STATE_DIR` exists so a test or a drill can point the CLI at a
 * throwaway directory instead of the live policy. Without it, a test of
 * `policy --mode` would switch the real gate - the one thing a test must never
 * do. Unset means the normal per-user location.
 */
export function stateDir() {
  const override = process.env.SHIPGATE_STATE_DIR;
  return override ? path.resolve(override) : path.join(HOME, '.config', 'shipgate');
}

export function manifestPath() {
  return path.join(stateDir(), 'manifest.json');
}

export function cacheDir() {
  return path.join(HOME, '.cache', 'shipgate');
}

const EMPTY = { version: 1, harnesses: {} };

export function loadManifest() {
  const text = readIfExists(manifestPath());
  if (text === null) return structuredClone(EMPTY);
  try {
    const parsed = JSON.parse(text);
    return { ...structuredClone(EMPTY), ...parsed, harnesses: parsed.harnesses ?? {} };
  } catch (error) {
    throw new Error(`manifest 损坏，请检查 ${manifestPath()}：${error.message}`);
  }
}

export function saveManifest(manifest) {
  writeText(manifestPath(), JSON.stringify(manifest, null, 2) + '\n');
}

export function harnessRecord(manifest, id) {
  return manifest.harnesses[id];
}

/**
 * The harnesses whose installed artefacts the ship gate has to verify.
 *
 * "Managed" is what the manifest records as put on disk, not what the skills
 * record happens to hold: a harness that only receives the injected block
 * (qwen has no skills) must stay in doctor and status --strict, while an
 * adopt-only record - managed, nothing installed yet - has nothing to check.
 */
export function managedHarnesses(harnesses, manifest) {
  return harnesses.filter((harness) => {
    const record = harnessRecord(manifest, harness.id);
    if (!record) return false;
    const lists = [record.skills, record.commands, record.agents];
    return lists.some((list) => Object.keys(list ?? {}).length > 0) || Boolean(record.inject);
  });
}

export function ensureHarnessRecord(manifest, id) {
  manifest.harnesses[id] ??= { managed: false, skills: {}, inject: null, gate: null };
  return manifest.harnesses[id];
}
