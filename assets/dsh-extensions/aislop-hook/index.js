/**
 * DeepSeek Harness (dsh) per-edit aislop hook extension.
 *
 * aislop ships a native extension for pi (`tool_result`) but not for dsh.
 * dsh's `tools/result` event is isomorphic to pi's `tool_result`, so this
 * ShipGate-bundled plugin bridges edit/write tool results into `aislop hook pi`
 * without ever blocking or breaking a turn.
 *
 * Mount in `~/.dsh/profiles/<profile>/cordis.patch.yml`:
 *
 *   - insert:
 *       - id: aislop-hook
 *         name: '../../extensions/aislop-hook/index.js'
 */
import { spawn } from 'node:child_process';

export const name = 'aislop-hook';
export const inject = ['tools'];

const WRITE_TOOLS = new Set(['edit', 'write', 'apply_patch', 'str_replace_editor', 'create_file', 'multi_edit']);

const str = (obj, key) => (obj && typeof obj === 'object' && typeof obj[key] === 'string' ? obj[key] : null);

function runAislopHook(bin, payload, timeoutMs = 15_000) {
  return new Promise((resolve) => {
    const win = process.platform === 'win32';
    const child = spawn(bin, ['hook', 'pi'], {
      stdio: ['pipe', 'pipe', 'ignore'],
      shell: win && /\.(cmd|bat)$/i.test(bin),
    });
    const chunks = [];
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish(null);
    }, timeoutMs);
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.on('error', () => finish(null));
    child.on('close', (code) => {
      finish(code === 0 && chunks.length > 0 ? Buffer.concat(chunks).toString('utf8') : null);
    });
    child.stdin.end(payload);
  });
}

function deliverMessage(agent, text) {
  if (!agent || typeof agent.steer !== 'function' || !text) return false;
  const shapes = [
    { role: 'user', content: [{ type: 'text', text }], source: { kind: 'aislop-hook' } },
    { role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } },
  ];
  for (const msg of shapes) {
    try {
      agent.steer(msg);
      return true;
    } catch {
      // Try next documented UserMessage shape.
    }
  }
  return false;
}

export function apply(ctx, config = {}) {
  const bin = typeof config.bin === 'string' && config.bin ? config.bin : process.env.AISLOP_BIN || 'aislop';
  const timeoutMs = Number(config.timeoutMs) > 0 ? Number(config.timeoutMs) : 15_000;

  const cwdOf = (exec) => {
    if (typeof exec?.cwd === 'string' && exec.cwd) return exec.cwd;
    const session = exec?.agent?.session;
    const service = ctx.get?.('workingDirectory');
    if (session !== undefined && service && typeof service.get === 'function') {
      try {
        const dir = service.get(session);
        if (typeof dir === 'string' && dir) return dir;
      } catch {
        // Fall through to explicit fallback.
      }
    }
    return process.cwd();
  };

  ctx.on('tools/result', (exec, result) => {
    try {
      const toolName = String(exec?.name ?? '');
      if (!WRITE_TOOLS.has(toolName)) return;
      if (result?.isError === true) return;

      const filePath = str(exec?.arguments, 'file_path') ?? str(exec?.arguments, 'path');
      if (!filePath) return;

      const payload = JSON.stringify({
        cwd: cwdOf(exec),
        file_path: filePath,
        tool_name: toolName,
      });

      // Fire asynchronously so synchronous tool_result never stalls the turn.
      void runAislopHook(bin, payload, timeoutMs).then((stdout) => {
        if (!stdout) return;
        let parsed;
        try {
          parsed = JSON.parse(stdout);
        } catch {
          return;
        }
        if (!parsed?.message) return;
        if (!deliverMessage(exec?.agent, parsed.message)) {
          process.stderr.write(`[aislop-hook] ${parsed.message}\n`);
        }
      });
    } catch (error) {
      ctx.logger?.warn?.(`[aislop-hook] observer failed: ${error?.message ?? error}`);
    }
  });
}
