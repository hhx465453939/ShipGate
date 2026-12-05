import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function exists(p) {
  return fs.existsSync(p);
}

export function readText(p) {
  return fs.readFileSync(p, 'utf8');
}

export function readIfExists(p) {
  return exists(p) ? readText(p) : null;
}

export function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
  return p;
}

export function writeText(p, text) {
  ensureDir(path.dirname(p));
  fs.writeFileSync(p, text);
}

/**
 * Symlink and junction detection. On Windows a directory junction reports
 * isSymbolicLink() === true, which is what we want: `~/.agents/skills` is a
 * link either way and writing through it must be recognised, not treated as a
 * plain directory.
 */
export function isSymlink(p) {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

export function realpathOrNull(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
}

export function listDir(p) {
  if (!exists(p)) return [];
  return fs.readdirSync(p, { withFileTypes: true });
}

export function hashText(text) {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
}

export function hashFile(p) {
  return hashText(fs.readFileSync(p));
}

// latin1 keeps every byte, so the comparison below stays byte-oriented.
const asText = (buffer) => buffer.toString('latin1').split('\r\n').join('\n');

/**
 * Same content, line endings aside. A checkout made with `core.autocrlf=true`
 * and an npm tarball hold the same text as CRLF and LF; that is a property of
 * the copy, not something a reader can see. Files with a NUL byte are binary
 * and compared as bytes — git never converts their line endings either, so an
 * EOL-only difference there is a real one.
 */
export function sameText(a, b) {
  const left = fs.readFileSync(a);
  const right = fs.readFileSync(b);
  if (left.equals(right)) return true;
  if (left.includes(0) || right.includes(0)) return false;
  return asText(left) === asText(right);
}

export function copyTree(src, dest, { skip = [] } = {}) {
  const written = [];
  ensureDir(dest);
  for (const entry of listDir(src)) {
    if (skip.includes(entry.name)) continue;
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      written.push(...copyTree(from, to, { skip }));
    } else if (entry.isFile()) {
      fs.copyFileSync(from, to);
      written.push(to);
    }
  }
  return written;
}

export function removeDir(p) {
  fs.rmSync(p, { recursive: true, force: true });
}

export function today() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * One backup per file per day. Backups of user-authored entry docs are the only
 * safety net for inject/revoke, so the name is deterministic: <file>.shipgate-bak.<YYYYMMDD>
 */
export function backupOnce(file) {
  if (!exists(file)) return null;
  const target = `${file}.shipgate-bak.${today()}`;
  if (exists(target)) return target;
  fs.copyFileSync(file, target);
  return target;
}

export function backupList(file) {
  const dir = path.dirname(file);
  const base = path.basename(file) + '.shipgate-bak.';
  return listDir(dir)
    .filter((e) => e.isFile() && e.name.startsWith(base))
    .map((e) => path.join(dir, e.name))
    .sort();
}

export function latestBackup(file) {
  return backupList(file).at(-1) ?? null;
}

/**
 * The oldest backup is the only one taken before ShipGate ever wrote to the
 * file. `revoke` must use it: restoring the latest would put back an older
 * injected block instead of the user's original document.
 */
export function earliestBackup(file) {
  return backupList(file)[0] ?? null;
}
