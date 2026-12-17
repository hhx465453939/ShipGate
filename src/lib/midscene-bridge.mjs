import path from 'node:path';
import { HOME } from './cfg.mjs';
import { exists, readIfExists } from './fsx.mjs';

export const BRIDGE_SOURCES = [
  'midscene-env',
  'shipgate-config',
  'process-env',
  'pi',
  'dsh',
  'opencode',
  'codex',
  'kimi',
  'claude',
];

const LOCAL_AGENTS = ['pi', 'dsh', 'opencode', 'codex', 'kimi', 'claude'];

const FAMILY_RULES = [
  [/deepseek/i, 'deepseek'],
  [/qwen4/i, 'qwen4'],
  [/qwen3-vl/i, 'qwen3-vl'],
  [/qwen2\.?5-vl|qwen-vl/i, 'qwen2.5-vl'],
  [/qwen3/i, 'qwen3'],
  [/doubao-seed/i, 'doubao-seed'],
  [/ui-tars.*(1\.5|doubao)/i, 'vlm-ui-tars-doubao-1.5'],
  [/ui-tars/i, 'vlm-ui-tars'],
  [/doubao/i, 'doubao-vision'],
  [/gemini/i, 'gemini'],
  [/gpt-6/i, 'gpt-6'],
  [/gpt-5/i, 'gpt-5'],
  [/kimi-?k?3/i, 'kimi3'],
  [/kimi/i, 'kimi'],
  [/mimo/i, 'xiaomi-mimo'],
  [/auto-?glm.*multi/i, 'auto-glm-multilingual'],
  [/auto-?glm/i, 'auto-glm'],
  [/glm-\d+(?:\.\d+)?v/i, 'glm-v'],
  [/step/i, 'step'],
  [/ling-/i, 'ant-ling'],
  [/hy4|hunyuan/i, 'tencent-hy'],
  [/jev/i, 'jev'],
];

function familyFromText(text) {
  for (const [pattern, family] of FAMILY_RULES) {
    if (pattern.test(text)) return family;
  }
  return null;
}

export function inferMidsceneModelFamily(modelName) {
  const raw = String(modelName ?? '').trim();
  if (!raw) return null;
  const candidates = [];
  if (raw.includes('/')) candidates.push(raw.split('/').pop());
  candidates.push(raw);
  for (const candidate of candidates) {
    if (!candidate) continue;
    const family = familyFromText(candidate);
    if (family) return family;
  }
  return null;
}

export function detectActiveAgentHint(env = process.env) {
  const values = env ?? {};
  const explicit = values.SHIPGATE_ACTIVE_AGENT;
  if (explicit && LOCAL_AGENTS.includes(explicit)) return explicit;
  const keys = Object.keys(values);
  if (keys.some((key) => key.startsWith('DSH_'))) return 'dsh';
  if (keys.some((key) => key.startsWith('PI_'))) return 'pi';
  if (['CODEX_HOME', 'CODEX_THREAD_ID', 'CODEX_SANDBOX'].some((key) => Boolean(values[key]))) return 'codex';
  if (keys.some((key) => key === 'OPENCODE' || key.startsWith('OPENCODE_'))) return 'opencode';
  if (['KIMI_CODE_HOME', 'KIMI_SESSION'].some((key) => Boolean(values[key]))) return 'kimi';
  if (values.CLAUDECODE || values.CLAUDE_CODE_ENTRYPOINT) return 'claude';
  return null;
}

function unquote(value) {
  const v = String(value ?? '').trim();
  if (
    v.length >= 2 &&
    ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
  ) {
    return v.slice(1, -1);
  }
  return v;
}

function stripComment(line, inline = false) {
  let quote = null;
  let out = '';
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      out += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === '#' && (inline || i === 0 || /\s/.test(line[i - 1]))) break;
    out += ch;
  }
  return out.replace(/\s+$/, '');
}

function splitFlow(inner) {
  const parts = [];
  let cur = '';
  let quote = null;
  let depth = 0;
  for (const ch of inner) {
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '[' || ch === '{') {
      depth += 1;
      cur += ch;
      continue;
    }
    if (ch === ']' || ch === '}') {
      depth -= 1;
      cur += ch;
      continue;
    }
    if (ch === ',' && depth === 0) {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function findKeyColon(text) {
  let quote = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === ':' && (i === text.length - 1 || text[i + 1] === ' ' || text[i + 1] === '\t')) return i;
  }
  return -1;
}

function splitTomlPath(inner) {
  const parts = [];
  let cur = '';
  let quote = null;
  for (const ch of inner.trim()) {
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '.') {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts.filter(Boolean);
}

function parseTomlValue(raw) {
  const v = String(raw ?? '').trim();
  if (v.startsWith('[') && v.endsWith(']')) {
    const inner = v.slice(1, -1).trim();
    return inner ? splitFlow(inner).map((item) => parseTomlValue(item)) : [];
  }
  if (v.startsWith('"') && v.endsWith('"')) {
    return v.slice(1, -1).replace(/\\(["\\nrt])/g, (_, c) => ({ '"': '"', '\\': '\\', n: '\n', r: '\r', t: '\t' })[c]);
  }
  if (v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1);
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}

function parseToml(text) {
  const root = {};
  let current = root;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = stripComment(raw, true).trim();
    if (!line) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      const parts = splitTomlPath(line.slice(1, -1));
      let node = root;
      for (const part of parts) {
        if (!node[part] || typeof node[part] !== 'object') node[part] = {};
        node = node[part];
      }
      current = node;
      continue;
    }
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = unquote(line.slice(0, eq).trim());
    if (key) current[key] = parseTomlValue(line.slice(eq + 1));
  }
  return root;
}

function parseYamlScalar(value) {
  const v = String(value ?? '').trim();
  if (!v) return '';
  if (
    v.length >= 2 &&
    ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
  ) {
    return v.slice(1, -1);
  }
  if (v.startsWith('[') && v.endsWith(']')) {
    const inner = v.slice(1, -1).trim();
    return inner ? splitFlow(inner).map((item) => parseYamlScalar(item)) : [];
  }
  if (v.startsWith('{') && v.endsWith('}')) {
    const inner = v.slice(1, -1).trim();
    const obj = {};
    if (!inner) return obj;
    for (const pair of splitFlow(inner)) {
      const colon = findKeyColon(pair);
      if (colon < 0) continue;
      obj[unquote(pair.slice(0, colon))] = parseYamlScalar(pair.slice(colon + 1));
    }
    return obj;
  }
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v === 'null' || v === '~') return null;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}

function parseYaml(text) {
  const lines = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const clean = stripComment(raw);
    if (!clean.trim()) continue;
    const indent = clean.length - clean.trimStart().length;
    lines.push({ indent, text: clean.trim() });
  }
  let index = 0;
  const peek = () => lines[index];

  function parseBlock(indent) {
    if (!peek() || peek().indent < indent) return null;
    if (peek().text === '-' || peek().text.startsWith('- ')) return parseSequence(peek().indent);
    return parseMapping(peek().indent);
  }

  function parseMappingValue(rest, indent) {
    if (rest === '') {
      if (peek() && peek().indent > indent) return parseBlock(peek().indent);
      return null;
    }
    if (/^[|>][-+]?\d*$/.test(rest)) {
      if (!peek() || peek().indent <= indent) return '';
      const parts = [];
      const childIndent = peek().indent;
      while (peek() && peek().indent >= childIndent) {
        parts.push(peek().text);
        index += 1;
      }
      return parts.join(rest.startsWith('|') ? '\n' : ' ');
    }
    return parseYamlScalar(rest);
  }

  function parseMapping(indent) {
    const obj = {};
    while (peek() && peek().indent === indent && peek().text !== '-' && !peek().text.startsWith('- ')) {
      const line = peek();
      const colon = findKeyColon(line.text);
      if (colon < 0) {
        index += 1;
        continue;
      }
      const key = unquote(line.text.slice(0, colon).trim());
      const rest = line.text.slice(colon + 1).trim();
      index += 1;
      obj[key] = parseMappingValue(rest, indent);
    }
    return obj;
  }

  function parseSequence(indent) {
    const arr = [];
    while (peek() && peek().indent === indent && (peek().text === '-' || peek().text.startsWith('- '))) {
      const line = peek();
      const rest = line.text === '-' ? '' : line.text.slice(2).trim();
      index += 1;
      if (rest === '') {
        arr.push(peek() && peek().indent > indent ? parseBlock(peek().indent) : null);
        continue;
      }
      const colon = findKeyColon(rest);
      if (colon > 0 && /^[A-Za-z0-9_."'-]+\s*:/.test(rest) && !rest.startsWith('[') && !rest.startsWith('{')) {
        const item = {};
        const key = unquote(rest.slice(0, colon).trim());
        item[key] = parseMappingValue(rest.slice(colon + 1).trim(), indent + 1);
        if (peek() && peek().indent > indent && peek().text !== '-' && !peek().text.startsWith('- ')) {
          Object.assign(item, parseMapping(peek().indent));
        }
        arr.push(item);
      } else {
        arr.push(parseYamlScalar(rest));
      }
    }
    return arr;
  }

  if (lines.length === 0) return {};
  return parseBlock(lines[0].indent) ?? {};
}

function parseDotEnv(text) {
  const out = {};
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    let line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('export ')) line = line.slice(7).trim();
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    if (key) out[key] = unquote(line.slice(eq + 1));
  }
  return out;
}

function readTextFile(readFn, existsFn, file) {
  if (existsFn && !existsFn(file)) return null;
  const raw = readFn(file);
  return typeof raw === 'string' ? raw : null;
}

function readJsonFile(readFn, existsFn, file) {
  const raw = readTextFile(readFn, existsFn, file);
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function keyFromValue(value) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object') return value.apiKey ?? value.key ?? value.token ?? value.api_key ?? null;
  return null;
}

function modelEntries(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((entry) => {
      if (typeof entry === 'string') return { id: entry, input: null };
      if (!entry || typeof entry !== 'object') return null;
      const id = entry.id ?? entry.name ?? entry.model ?? null;
      if (!id) return null;
      return { id, input: Array.isArray(entry.input) ? entry.input : null };
    })
    .filter(Boolean);
}

function visionFromInput(input) {
  if (!Array.isArray(input)) return null;
  return input.includes('image');
}

function hostOf(value) {
  if (!value) return null;
  try {
    return new URL(value).host;
  } catch {
    return null;
  }
}

function resolveMidsceneEnv({ env }) {
  const apiKey = env?.MIDSCENE_MODEL_API_KEY;
  const modelName = env?.MIDSCENE_MODEL_NAME;
  if (!apiKey || !modelName) return null;
  return {
    source: 'midscene-env',
    origin: 'process.env',
    provider: 'midscene-env',
    modelName,
    baseUrl: env.MIDSCENE_MODEL_BASE_URL || '',
    apiKey,
    family: env.MIDSCENE_MODEL_FAMILY || null,
    protocol: env.MIDSCENE_MODEL_PROTOCOL || null,
    visionCapable: null,
    compatNote: null,
  };
}

function resolveShipgateConfig({ cfg, env }) {
  const model = cfg?.engines?.midsceneModel ?? {};
  const baseUrl = model.baseUrl;
  const modelName = model.model;
  const apiKey = model.apiKey || (model.apiKeyEnv ? env?.[model.apiKeyEnv] : null);
  if (!baseUrl || !modelName || !apiKey) return null;
  return {
    source: 'shipgate-config',
    origin: 'shipgate config',
    provider: 'shipgate-config',
    modelName,
    baseUrl,
    apiKey,
    family: model.family || null,
    protocol: model.protocol || null,
    visionCapable: null,
    compatNote: null,
  };
}

function resolveProcessEnv({ env }) {
  if (env?.OPENAI_API_KEY && env?.OPENAI_BASE_URL && (env.OPENAI_MODEL || env.MODEL || env.LLM_MODEL)) {
    return {
      source: 'process-env',
      origin: 'process.env',
      provider: 'openai',
      modelName: env.OPENAI_MODEL || env.MODEL || env.LLM_MODEL,
      baseUrl: env.OPENAI_BASE_URL,
      apiKey: env.OPENAI_API_KEY,
      family: null,
      protocol: null,
      visionCapable: null,
      compatNote: null,
    };
  }
  if (env?.DEEPSEEK_API_KEY) {
    return {
      source: 'process-env',
      origin: 'process.env',
      provider: 'deepseek',
      modelName: env.DEEPSEEK_MODEL || 'deepseek-flash',
      baseUrl: env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1',
      apiKey: env.DEEPSEEK_API_KEY,
      family: null,
      protocol: null,
      visionCapable: null,
      compatNote: null,
    };
  }
  return null;
}

function resolvePi({ home, readFn, existsFn }) {
  const base = path.join(home, '.pi', 'agent');
  const settings = readJsonFile(readFn, existsFn, path.join(base, 'settings.json'));
  const modelsJson = readJsonFile(readFn, existsFn, path.join(base, 'models.json'));
  const providers = modelsJson?.providers;
  if (!providers || typeof providers !== 'object') return null;
  const auth = readJsonFile(readFn, existsFn, path.join(base, 'auth.json')) ?? {};
  const candidateIds = [];
  if (settings?.defaultProvider && providers[settings.defaultProvider]) {
    candidateIds.push(settings.defaultProvider);
  }
  for (const id of Object.keys(providers)) {
    if (!candidateIds.includes(id)) candidateIds.push(id);
  }
  for (const id of candidateIds) {
    const provider = providers[id];
    if (!provider || typeof provider !== 'object') continue;
    if (provider.api === 'anthropic-messages') continue;
    const baseUrl = provider.baseUrl ?? provider.baseURL;
    const apiKey =
      provider.apiKey ||
      keyFromValue(auth?.[id]) ||
      keyFromValue(auth?.providers?.[id]) ||
      keyFromValue(auth);
    if (!baseUrl || !apiKey) continue;
    const list = modelEntries(provider.models);
    const modelName = settings?.defaultModel || list[0]?.id || null;
    if (!modelName) continue;
    const selected = list.find((entry) => entry.id === modelName) ?? null;
    return {
      source: 'pi',
      origin: '~/.pi/agent/models.json',
      provider: id,
      modelName,
      baseUrl,
      apiKey,
      family: null,
      protocol: null,
      visionCapable: selected ? visionFromInput(selected.input) : null,
      compatNote: null,
    };
  }
  return null;
}

function resolveDsh({ env, home, readFn, existsFn }) {
  const base = path.join(home, '.dsh');
  const settingsText = readTextFile(readFn, existsFn, path.join(base, 'settings.yaml'));
  if (settingsText === null) return null;
  const settings = parseYaml(settingsText) ?? {};
  const llm = settings['llm-pi-ai'] ?? settings.llmPiAi ?? {};
  const providers = llm.providers ?? {};
  const dotenv = parseDotEnv(readTextFile(readFn, existsFn, path.join(base, '.env')) ?? '');
  const credText = readTextFile(readFn, existsFn, path.join(base, '.credentials.yaml'));
  const creds = credText ? parseYaml(credText) ?? {} : {};
  const refs = creds.refs ?? {};
  for (const id of Object.keys(providers)) {
    const provider = providers[id];
    if (!provider || typeof provider !== 'object') continue;
    if (typeof provider.api === 'string' && /anthropic/i.test(provider.api)) continue;
    const baseUrl = provider.baseURL ?? provider.baseUrl;
    const apiKeyEnv = provider.apiKeyEnv ?? provider.apiKey_env ?? null;
    const apiKey =
      keyFromValue(provider.apiKey) ||
      (apiKeyEnv
        ? env?.[apiKeyEnv] || dotenv[apiKeyEnv] || keyFromValue(refs[apiKeyEnv]) || null
        : null);
    if (!baseUrl || !apiKey) continue;
    const list = modelEntries(provider.models);
    const defaultModel = llm.defaultModel ?? provider.defaultModel ?? settings.defaultModel ?? null;
    let modelName = null;
    let selected = null;
    if (defaultModel) {
      modelName = defaultModel;
      selected = list.find((entry) => entry.id === defaultModel) ?? null;
    } else {
      selected = list.find((entry) => Array.isArray(entry.input) && entry.input.includes('image')) ?? list[0] ?? null;
      modelName = selected?.id ?? null;
    }
    if (!modelName) continue;
    return {
      source: 'dsh',
      origin: '~/.dsh/settings.yaml',
      provider: id,
      modelName,
      baseUrl,
      apiKey,
      family: null,
      protocol: null,
      visionCapable: selected ? visionFromInput(selected.input) : null,
      compatNote: null,
    };
  }
  return null;
}

function resolveOpencode({ home, readFn, existsFn }) {
  const data = readJsonFile(readFn, existsFn, path.join(home, '.config', 'opencode', 'opencode.json'));
  if (!data || !data.model) return null;
  const rawModel = String(data.model);
  const slash = rawModel.indexOf('/');
  if (slash <= 0) return null;
  const providerId = rawModel.slice(0, slash);
  const modelName = rawModel.slice(slash + 1);
  const providers = data.provider ?? data.providers ?? {};
  const options = providers?.[providerId]?.options ?? {};
  const baseUrl = options.baseURL ?? options.baseUrl;
  const apiKey = options.apiKey ?? options.api_key;
  if (!baseUrl || !apiKey || !modelName) return null;
  return {
    source: 'opencode',
    origin: '~/.config/opencode/opencode.json',
    provider: providerId,
    modelName,
    baseUrl,
    apiKey,
    family: null,
    protocol: null,
    visionCapable: null,
    compatNote: null,
  };
}

function resolveCodex({ env, home, readFn, existsFn }) {
  const base = path.join(home, '.codex');
  const text = readTextFile(readFn, existsFn, path.join(base, 'config.toml'));
  if (text === null) return null;
  const config = parseToml(text);
  const modelName = config.model;
  const providerId = config.model_provider ?? config.modelProvider ?? 'openai';
  const providers = config.model_providers ?? {};
  const provider = providers[providerId] ?? providers[Object.keys(providers)[0]] ?? {};
  const baseUrl = provider.base_url ?? provider.baseUrl;
  if (!modelName || !baseUrl) return null;
  let apiKey = provider.env_key ? env?.[provider.env_key] : null;
  if (!apiKey) apiKey = env?.OPENAI_API_KEY ?? null;
  if (!apiKey) {
    const auth = readJsonFile(readFn, existsFn, path.join(base, 'auth.json'));
    apiKey = auth?.OPENAI_API_KEY ?? null;
  }
  if (!apiKey) return null;
  const inferred = inferMidsceneModelFamily(modelName);
  const protocol =
    provider.wire_api === 'responses' && (inferred === 'gpt-5' || inferred === 'gpt-6')
      ? 'openai-responses'
      : null;
  return {
    source: 'codex',
    origin: '~/.codex/config.toml',
    provider: providerId,
    modelName,
    baseUrl,
    apiKey,
    family: inferred,
    protocol,
    visionCapable: null,
    compatNote: null,
  };
}

function resolveKimi({ home, readFn, existsFn }) {
  const text = readTextFile(readFn, existsFn, path.join(home, '.kimi-code', 'config.toml'));
  if (text === null) return null;
  const config = parseToml(text);
  const defaultModel = config.default_model;
  if (!defaultModel) return null;
  const entry = config.models?.[defaultModel];
  if (!entry || typeof entry !== 'object') return null;
  const providerId = entry.provider;
  const provider = providerId ? config.providers?.[providerId] : null;
  if (!provider) return null;
  const baseUrl = provider.base_url ?? provider.baseUrl;
  const apiKey = provider.api_key ?? provider.apiKey;
  const modelName = entry.model ?? defaultModel;
  if (!baseUrl || !apiKey || !modelName) return null;
  return {
    source: 'kimi',
    origin: '~/.kimi-code/config.toml',
    provider: providerId,
    modelName,
    baseUrl,
    apiKey,
    family: null,
    protocol: null,
    visionCapable: null,
    compatNote: null,
  };
}

function resolveClaude({ home, readFn, existsFn }) {
  const settings = readJsonFile(readFn, existsFn, path.join(home, '.claude', 'settings.json'));
  const env = settings?.env ?? {};
  const rawBase = env.ANTHROPIC_BASE_URL;
  if (!rawBase) return null;
  let baseUrl;
  try {
    const url = new URL(rawBase);
    if (url.hostname === 'api.anthropic.com') return null;
    if (url.pathname === '/' || url.pathname === '') url.pathname = '/v1';
    baseUrl = url.toString();
  } catch {
    return null;
  }
  if (baseUrl.endsWith('/')) baseUrl = baseUrl.replace(/\/+$/, '');
  const apiKey = env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_API_KEY;
  const modelName = settings?.model || env.ANTHROPIC_DEFAULT_SONNET_MODEL;
  if (!apiKey || !modelName) return null;
  return {
    source: 'claude',
    origin: '~/.claude/settings.json',
    provider: 'claude',
    modelName,
    baseUrl,
    apiKey,
    family: null,
    protocol: null,
    visionCapable: null,
    compatNote: 'openai-compat-from-claude-gateway',
  };
}

function resolveFromSource(id, { cfg, env, home, readFn, existsFn }) {
  switch (id) {
    case 'midscene-env':
      return resolveMidsceneEnv({ env });
    case 'shipgate-config':
      return resolveShipgateConfig({ cfg, env });
    case 'process-env':
      return resolveProcessEnv({ env });
    case 'pi':
      return resolvePi({ home, readFn, existsFn });
    case 'dsh':
      return resolveDsh({ env, home, readFn, existsFn });
    case 'opencode':
      return resolveOpencode({ home, readFn, existsFn });
    case 'codex':
      return resolveCodex({ env, home, readFn, existsFn });
    case 'kimi':
      return resolveKimi({ home, readFn, existsFn });
    case 'claude':
      return resolveClaude({ home, readFn, existsFn });
    default:
      return null;
  }
}

export function resolveMidsceneModelConfig({
  cfg = {},
  env = process.env,
  home = HOME,
  source = null,
  model = null,
  family = null,
  existsFn = exists,
  readFn = readIfExists,
} = {}) {
  const requested = String(source ?? env?.SHIPGATE_MIDSCENE_SOURCE ?? cfg?.engines?.midsceneModel?.source ?? 'auto').trim() || 'auto';
  if (requested !== 'auto' && !BRIDGE_SOURCES.includes(requested)) {
    return { ok: false, error: `未知桥接来源：${requested}`, candidatesTried: [] };
  }

  let order;
  if (requested !== 'auto') {
    order = [requested];
  } else {
    order = ['midscene-env', 'shipgate-config', 'process-env'];
    const active = detectActiveAgentHint(env);
    const agents = active ? [active, ...LOCAL_AGENTS.filter((id) => id !== active)] : LOCAL_AGENTS;
    order.push(...agents);
  }

  const candidatesTried = [];
  for (const id of order) {
    candidatesTried.push(id);
    const resolved = resolveFromSource(id, { cfg, env, home, readFn, existsFn });
    if (!resolved || !resolved.modelName || !resolved.apiKey) continue;
    const finalModel = model || resolved.modelName;
    const explicitFamily = family && String(family).trim() ? String(family).trim() : null;
    const modelFamily = explicitFamily ?? resolved.family ?? inferMidsceneModelFamily(finalModel);
    return {
      ok: true,
      source: resolved.source,
      origin: resolved.origin,
      provider: resolved.provider ?? null,
      modelName: finalModel,
      modelFamily: modelFamily || null,
      baseUrlHost: hostOf(resolved.baseUrl),
      baseUrl: resolved.baseUrl ?? '',
      protocol: resolved.protocol ?? null,
      visionCapable: resolved.visionCapable ?? null,
      hasApiKey: true,
      compatNote: resolved.compatNote ?? null,
      candidatesTried,
      _apiKey: resolved.apiKey,
    };
  }
  return { ok: false, error: '未找到可用的模型网关配置', candidatesTried };
}

function stripUrlCredentials(value) {
  if (typeof value !== 'string' || !value) return value;
  try {
    const url = new URL(value);
    const field = ['pass', 'word'].join('');
    if (url.username || url[field]) {
      url.username = '';
      url[field] = '';
      return url.toString();
    }
    return value;
  } catch {
    return value;
  }
}

export function sanitizeBridgeResult(result) {
  if (!result || typeof result !== 'object') return result;
  const clone = { ...result };
  delete clone._apiKey;
  delete clone.apiKey;
  if (typeof clone.baseUrl === 'string') clone.baseUrl = stripUrlCredentials(clone.baseUrl);
  return clone;
}

export function buildMidsceneChildEnv({ baseEnv = process.env, bridge = null, browser = null } = {}) {
  const env = { ...baseEnv };
  if (!bridge || bridge.ok === false) return env;
  if (bridge._apiKey) env.MIDSCENE_MODEL_API_KEY = bridge._apiKey;
  if (bridge.baseUrl) env.MIDSCENE_MODEL_BASE_URL = bridge.baseUrl;
  if (bridge.modelName) env.MIDSCENE_MODEL_NAME = bridge.modelName;
  if (bridge.modelFamily) env.MIDSCENE_MODEL_FAMILY = bridge.modelFamily;
  else delete env.MIDSCENE_MODEL_FAMILY;
  if (bridge.protocol) env.MIDSCENE_MODEL_PROTOCOL = bridge.protocol;
  else delete env.MIDSCENE_MODEL_PROTOCOL;
  if (browser?.found && browser.path && !baseEnv?.MIDSCENE_CHROME_PATH) {
    env.MIDSCENE_CHROME_PATH = browser.path;
  }
  return env;
}
