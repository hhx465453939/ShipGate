import { allHarnesses } from '../harness/index.mjs';
import { parseUsage } from './budget.mjs';
import { which } from '../lib/exec.mjs';

/**
 * 每个 harness 的 headless 调用形态。进程层不挑 harness，差异只在
 * 「命令 + resume 参数 + 输出格式」这三件事，全部落在这张表里。
 */
export const DRIVERS = {
  pi: {
    id: 'pi',
    bin: 'pi',
    args: ['-p', '--mode', 'json', '{prompt}'],
    resume: ['--continue'],
  },
  dsh: {
    id: 'dsh',
    bin: 'dsh',
    args: ['run', '{prompt}'],
    resume: [],
  },
  claude: {
    id: 'claude',
    bin: 'claude',
    args: ['-p', '--output-format', 'json', '{prompt}'],
    resume: ['--continue'],
  },
  codex: {
    id: 'codex',
    bin: 'codex',
    args: ['exec', '{prompt}'],
    resume: [],
  },
  gemini: {
    id: 'gemini',
    bin: 'gemini',
    args: ['-p', '--output-format', 'json', '{prompt}'],
    resume: [],
  },
};

function withPrompt(args, prompt) {
  const list = Array.isArray(args) ? args.map(String) : [];
  if (list.some((a) => a.includes('{prompt}'))) return list.map((a) => a.replaceAll('{prompt}', prompt));
  return [...list, prompt];
}

/**
 * 自定义 harness 的 loop 配置：
 *   "custom": { "myagent": { "loop": { "cmd": "myagent", "args": ["run", "{prompt}"] } } }
 * 没配 loop 的自定义 harness 直接报错，不猜它的 headless 语法。
 */
export function customDriver(id, cfg, resume = false) {
  const profile = cfg?.custom?.[id];
  const loop = profile?.loop;
  if (!loop?.cmd) {
    throw new Error(
      `harness「${id}」没有 loop 驱动配置。在 ~/.config/shipgate/config.json 写：`
        + `{"custom":{"${id}":{"loop":{"cmd":"<二进制>","args":["{prompt}"]}}}}`,
    );
  }
  const base = resume && Array.isArray(loop.resumeArgs) ? loop.resumeArgs : null;
  return {
    id,
    bin: String(loop.cmd),
    // 保留 `{prompt}` 模板，由 buildArgs 统一替换（和内置驱动同一路径）。
    args: [...(base ?? loop.args ?? ['{prompt}'])],
    resume: [],
    custom: true,
  };
}

export function buildArgs(driver, prompt, { resume = false } = {}) {
  if (!driver?.args) throw new Error('driver 缺少 args');
  const templated = driver.args.some((a) => String(a).includes('{prompt}'));
  const args = templated
    ? driver.args.map((a) => String(a).replaceAll('{prompt}', prompt))
    : [...driver.args, prompt];
  return resume ? [...(driver.resume ?? []), ...args] : args;
}

export function driverFor(harnessId, cfg = {}, { resume = false } = {}) {
  const id = String(harnessId ?? '').trim();
  if (!id) throw new Error('缺少 harness id');
  const known = allHarnesses(cfg).find((h) => h.id === id);
  if (!known) {
    const names = allHarnesses(cfg).map((h) => h.id).join(', ');
    throw new Error(`未知 harness「${id}」。可用：${names}`);
  }
  const builtin = DRIVERS[id];
  if (builtin) return { ...builtin, resumeArgs: resume ? [...builtin.resume] : [] };
  const custom = customDriver(id, cfg, resume);
  return { ...custom, resumeArgs: custom.args };
}

export function driverBinAvailable(driver) {
  return Boolean(which(driver.bin));
}

export function usageOf(stdout, stderr) {
  const parsed = parseUsage(stdout, stderr);
  return parsed ?? null;
}

export function describeDrivers() {
  return Object.values(DRIVERS).map((d) => ({
    harness: d.id,
    command: [d.bin, ...d.args].join(' ').replace('{prompt}', '"<注入>"'),
    resume: d.resume.join(' ') || '-',
  }));
}
