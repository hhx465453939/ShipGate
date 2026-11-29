/**
 * The one duration grammar the destructive-mode switch accepts:
 * `90s` / `30m` / `8h` / `2d`, or a bare number (= hours).
 *
 * The pi adapter has its own pre-check (`parseGateDurationMs` in
 * `assets/gates/pi/index.js`) because `/gate mode` must refuse a typo before it
 * spawns anything. Both implementations are kept character-for-character equal
 * on purpose: the adapter validates, this module is what the CLI actually
 * writes. If they drifted, a user typing `8h` would get a different expiry than
 * the one they asked for - and an expiry nobody can predict is worse than no
 * expiry at all (CHG-20261129-gate-mode-true-source).
 *
 * Anything unparseable returns `null`; callers must refuse rather than guess.
 */
const UNITS = { s: 1000, m: 60000, h: 3600000, d: 86400000 };

export function parseDurationMs(text) {
  const m = /^(\d+(?:\.\d+)?)\s*(s|m|h|d)?$/i.exec(String(text ?? '').trim());
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  const unit = (m[2] ?? 'h').toLowerCase();
  return Math.round(n * UNITS[unit]);
}

/** Human form of a duration, for the policy banner and the `/gate mode` reply. */
export function formatDurationMs(ms) {
  const total = Math.max(0, Math.round(Number(ms) / 1000));
  if (total >= 86400) {
    const d = Math.floor(total / 86400);
    const h = Math.floor((total % 86400) / 3600);
    return h > 0 ? `${d}d${h}h` : `${d}d`;
  }
  if (total >= 3600) {
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    return m > 0 ? `${h}h${m}m` : `${h}h`;
  }
  if (total >= 60) return `${Math.floor(total / 60)}m`;
  return `${Math.max(1, total)}s`;
}
