import { c, log } from '../lib/log.mjs';
import { which, runInherited } from '../lib/exec.mjs';
import {
  buildMidsceneChildEnv,
  resolveMidsceneModelConfig,
  sanitizeBridgeResult,
} from '../lib/midscene-bridge.mjs';
import { detectBrowserBinary } from '../lib/midscene.mjs';

const BRIDGE_VALUE_OPTIONS = new Map([
  ['--from', 'from'],
  ['--model', 'model'],
  ['--family', 'family'],
]);
const HELP_FLAGS = new Set(['--help', '-h', '--version', '-V']);

export function parseMidsceneArgs(rawArgs = []) {
  const parsed = { from: null, model: null, family: null, json: false, passthrough: [] };
  const args = Array.isArray(rawArgs) ? rawArgs : [];
  const consumeOption = (token, next) => {
    if (token === '--') {
      return null;
    }
    if (token === '--json') {
      parsed.json = true;
      return 0;
    }
    if (BRIDGE_VALUE_OPTIONS.has(token)) {
      if (next !== undefined) {
        parsed[BRIDGE_VALUE_OPTIONS.get(token)] = next;
        return 1;
      }
      return 0;
    }
    const inline = /^--(from|model|family)=(.*)$/.exec(token);
    if (inline) {
      parsed[inline[1]] = inline[2];
      return 0;
    }
    return -1;
  };
  let i = 0;
  while (i < args.length) {
    const token = args[i];
    if (token === '--') {
      parsed.passthrough = args.slice(i + 1);
      return parsed;
    }
    const used = consumeOption(token, args[i + 1]);
    if (used === -1) break;
    i += 1 + used;
  }
  if (i >= args.length) return parsed;
  const sub = args[i];
  if (sub === 'bridge' || sub === 'verify') {
    parsed.passthrough = [sub];
    i += 1;
    while (i < args.length) {
      const token = args[i];
      if (token === '--') {
        parsed.passthrough.push(...args.slice(i + 1));
        return parsed;
      }
      const used = consumeOption(token, args[i + 1]);
      if (used === -1) {
        parsed.passthrough.push(token);
        i += 1;
        continue;
      }
      i += 1 + used;
    }
    return parsed;
  }
  parsed.passthrough = args.slice(i);
  return parsed;
}

function printHelp() {
  log.plain(`${c.bold('shipgate midscene')} — Midscene 零配置桥接（自动复用本机智能体模型网关）

  shipgate midscene bridge [--from <source>] [--model <m>] [--family <f>] [--json]
      诊断桥接来源（midscene-env | shipgate-config | process-env | pi | dsh | opencode | codex | kimi | claude）
  shipgate midscene verify [--from ...] [--model ...] [--family ...]
      直调 midscene model verify（连通 + 图像理解 + 视觉定位）
  shipgate midscene web <args...>      同步透传到 midscene-web（--help 也透传）
  shipgate midscene cli <args...>      同步透传到 midscene
  shipgate midscene <connect|act|assert|query|tabs|switch-tab|take_screenshot|close|disconnect> <args...>
      快捷透传到 midscene-web

  密钥只在本进程内存中注入子进程 env，不落盘、不打印、不出现在 --json 中。`);
  return 0;
}

function printBridge(res) {
  log.title('Midscene 模型网关桥接');
  log.ok(`来源：${res.source}${res.origin ? `（${res.origin}）` : ''}`);
  if (res.provider) log.info(`  提供商：${res.provider}`);
  log.info(`  模型：${res.modelName}`);
  log.info(`  family：${res.modelFamily ?? '未命中已知家族，走 Midscene 默认 OpenAI 兼容适配器'}`);
  log.info(`  网关主机：${res.baseUrlHost ?? '未提供 base URL'}`);
  log.info(`  协议：${res.protocol ?? 'openai-chat（默认）'}`);
  if (res.hasApiKey) log.ok('  密钥：已在内存中解析（绝不落盘、绝不打印）');
  if (res.visionCapable === true) log.ok('  图像输入：支持视觉');
  else if (res.visionCapable === false) log.warn('  图像输入：当前模型未声明支持图像（视觉断言可能不可用）');
  else log.info('  图像输入：未知（以模型实际能力为准）');
  if (res.compatNote) log.info(`  备注：${res.compatNote}`);
}

function resolveBridge(ctx, parsed) {
  return resolveMidsceneModelConfig({
    cfg: ctx.cfg ?? {},
    env: process.env,
    source: parsed.from,
    model: parsed.model,
    family: parsed.family,
  });
}

function reportBridgeFailure(res) {
  log.err(`Midscene 模型网关未就绪：${res.error}`);
  if (res.candidatesTried?.length) log.info(c.dim(`已尝试来源：${res.candidatesTried.join(' → ')}`));
  log.info(c.dim('可运行 `shipgate midscene bridge --json` 诊断，或手动配置 MIDSCENE_MODEL_* / shipgate config'));
  return 3;
}

function wantsHelpOnly(args) {
  if (args.length === 0) return true;
  return args.some((arg) => HELP_FLAGS.has(arg));
}

function runPassthrough(ctx, parsed, binName, args, { allowHelpWithoutModel = true } = {}) {
  const bin = which(binName);
  if (!bin) {
    log.err(`未找到 ${binName}（先运行 shipgate engines install midscene）`);
    return 3;
  }
  let childEnv;
  if (allowHelpWithoutModel && wantsHelpOnly(args)) {
    childEnv = process.env;
  } else {
    const resolved = resolveBridge(ctx, parsed);
    if (!resolved.ok) return reportBridgeFailure(resolved);
    childEnv = buildMidsceneChildEnv({
      baseEnv: process.env,
      bridge: resolved,
      browser: detectBrowserBinary(),
    });
  }
  const child = runInherited(bin, args, { env: childEnv });
  return child.ok ? 0 : child.code || 1;
}

export async function midsceneCommand(ctx = {}) {
  const rawArgs = Array.isArray(ctx.rawArgs) ? ctx.rawArgs : [];
  if (rawArgs.length === 0 || ['--help', '-h', 'help'].includes(rawArgs[0])) return printHelp();
  const parsed = parseMidsceneArgs(rawArgs);
  const passthrough = parsed.passthrough;
  const sub = passthrough[0] ?? null;

  if (sub === 'bridge') {
    const res = resolveBridge(ctx, parsed);
    if (!res.ok) {
      if (parsed.json || ctx.flags?.json) {
        log.plain(JSON.stringify(sanitizeBridgeResult({ ok: false, error: res.error, candidatesTried: res.candidatesTried ?? [] }), null, 2));
        return 3;
      }
      return reportBridgeFailure(res);
    }
    const clean = sanitizeBridgeResult(res);
    if (parsed.json || ctx.flags?.json) log.plain(JSON.stringify(clean, null, 2));
    else printBridge(clean);
    return 0;
  }

  if (sub === 'verify') {
    const midsceneBin = which('midscene');
    if (!midsceneBin) {
      log.err('未找到 midscene（先运行 shipgate engines install midscene）');
      return 3;
    }
    const resolved = resolveBridge(ctx, parsed);
    if (!resolved.ok) return reportBridgeFailure(resolved);
    const childEnv = buildMidsceneChildEnv({
      baseEnv: process.env,
      bridge: resolved,
      browser: detectBrowserBinary(),
    });
    const child = runInherited(midsceneBin, ['model', 'verify'], { env: childEnv });
    return child.ok ? 0 : child.code || 1;
  }

  if (sub === 'cli') {
    return runPassthrough(ctx, parsed, 'midscene', passthrough.slice(1));
  }

  if (sub === 'web') {
    return runPassthrough(ctx, parsed, 'midscene-web', passthrough.slice(1));
  }

  return runPassthrough(ctx, parsed, 'midscene-web', passthrough);
}
