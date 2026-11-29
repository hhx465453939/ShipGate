import { parseDurationMs } from '../lib/duration.mjs';

const TOKEN_RE = /(\d+(?:\.\d+)?)\s*([km])?-?tokens?\b/gi;
const MONEY_RE = /(?:[¥$]\s*(\d+(?:\.\d+)?))|(?:(\d+(?:\.\d+)?)\s*(?:元|rmb|cny))/gi;
const MULT = { k: 1_000, m: 1_000_000 };

export class BudgetError extends Error {
  constructor(message, code = 'BUDGET_INVALID') {
    super(message);
    this.name = 'BudgetError';
    this.code = code;
  }
}

/**
 * `8h, 2M-tokens, ¥50` → 三种预算可组合。任何看不懂的片段都抛错：
 * 猜一个预算比拒绝运行更危险（可能白跑一夜）。
 */
export function parseBudget(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return { raw: '', wallMs: 0, tokens: 0, money: 0, parts: [] };

  let rest = raw;
  let tokens = 0;
  let money = 0;
  const parts = [];

  rest = rest.replace(TOKEN_RE, (_all, num, unit) => {
    const value = Number(num) * (MULT[String(unit ?? '').toLowerCase()] ?? 1);
    tokens += value;
    parts.push(`${value} tokens`);
    return ' ';
  });

  rest = rest.replace(MONEY_RE, (_all, prefixed, suffixed) => {
    money += Number(prefixed ?? suffixed);
    parts.push(`¥${Number(prefixed ?? suffixed)}`);
    return ' ';
  });

  const leftovers = rest
    .split(/[,;，、\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  let wallMs = 0;
  for (const piece of leftovers) {
    const ms = parseDurationMs(piece);
    if (ms === null) {
      throw new BudgetError(
        `看不懂预算片段「${piece}」。支持 8h / 30m / 2M-tokens / 500k-tokens / ¥50，可逗号组合。`,
      );
    }
    wallMs += ms;
    parts.push(piece);
  }

  if (wallMs === 0 && tokens === 0 && money === 0) {
    throw new BudgetError(`预算「${raw}」没有解析出任何有效额度（时长 / tokens / 金额至少给一项）。`);
  }
  return { raw, wallMs, tokens, money, parts };
}

export function moneyToTokens(money, pricePerMTok) {
  if (!(money > 0)) return null;
  if (!(pricePerMTok > 0)) return null;
  return Math.floor((money / pricePerMTok) * 1_000_000);
}

export function formatRemaining(ms) {
  if (ms === null || ms === undefined) return '不限';
  if (ms <= 0) return '0s';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m${s > 0 ? `${String(s).padStart(2, '0')}s` : ''}`;
  return `${s}s`;
}

/**
 * 预算判定顺序：墙钟 → tokens → 金额。金额必须有单价才能算，缺单价由调用方
 * 在启动前拒绝（这里返回 `moneyReady:false` 让 status 如实显示）。
 */
export function budgetStatus(state, { now = Date.now(), pricePerMTok = null } = {}) {
  const budget = state.budget ?? { wallMs: 0, tokens: 0, money: 0 };
  const startedAt = Date.parse(state.startedAt ?? '') || now;
  const elapsedMs = Math.max(0, now - startedAt);
  const wallLeft = budget.wallMs > 0 ? budget.wallMs - elapsedMs : null;
  const tokensLeft = budget.tokens > 0 ? budget.tokens - (state.tokens?.total ?? 0) : null;

  const moneyReady = !(budget.money > 0) || pricePerMTok > 0;
  const spentMoney = pricePerMTok > 0 ? ((state.tokens?.total ?? 0) / 1_000_000) * pricePerMTok : null;
  const moneyLeft = budget.money > 0 ? (moneyReady ? budget.money - spentMoney : null) : null;

  let exhausted = null;
  if (wallLeft !== null && wallLeft <= 0) exhausted = 'wall';
  else if (tokensLeft !== null && tokensLeft <= 0) exhausted = 'tokens';
  else if (moneyLeft !== null && moneyLeft <= 0) exhausted = 'money';

  return {
    exhausted,
    limited: wallLeft !== null || tokensLeft !== null || moneyLeft !== null,
    remaining: { wallMs: wallLeft, tokens: tokensLeft, money: moneyLeft },
    moneyReady,
    elapsedMs,
  };
}

export function describeBudget(state, options = {}) {
  const status = budgetStatus(state, options);
  const bits = [];
  if (status.remaining.wallMs !== null) bits.push(`时间 ${formatRemaining(status.remaining.wallMs)}`);
  if (status.remaining.tokens !== null) bits.push(`tokens ${Math.max(0, status.remaining.tokens)}`);
  if (state.budget?.money > 0) {
    bits.push(
      status.moneyReady
        ? `金额 ¥${Math.max(0, status.remaining.money).toFixed(2)}`
        : '金额（缺单价，无法计量）',
    );
  }
  return bits.length > 0 ? bits.join(' · ') : '不限';
}

const USAGE_KEYS = [
  ['in', ['input_tokens', 'prompt_tokens', 'inputTokens', 'promptTokens', 'input', 'prompt']],
  ['out', ['output_tokens', 'completion_tokens', 'outputTokens', 'completionTokens', 'output', 'completion']],
  ['total', ['total_tokens', 'totalTokens', 'total']],
];

function pickUsage(node) {
  if (!node || typeof node !== 'object') return null;
  const found = {};
  for (const [slot, keys] of USAGE_KEYS) {
    for (const key of keys) {
      const value = node[key];
      if (typeof value === 'number' && Number.isFinite(value)) {
        found[slot] = value;
        break;
      }
    }
  }
  if (found.in === undefined && found.out === undefined && found.total === undefined) return null;
  const total = found.total ?? (found.in ?? 0) + (found.out ?? 0);
  return { in: found.in ?? 0, out: found.out ?? 0, total };
}

/** 深度搜索第一个像用量的对象；harness 的 JSON 形状各不相同，所以按 key 找而不是按路径找。 */
function deepFindUsage(node, depth = 0) {
  if (!node || depth > 6) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = deepFindUsage(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof node !== 'object') return null;
  const direct = pickUsage(node);
  if (direct) return direct;
  for (const value of Object.values(node)) {
    const hit = deepFindUsage(value, depth + 1);
    if (hit) return hit;
  }
  return null;
}

export function parseUsage(stdout = '', stderr = '') {
  const text = `${stdout}\n${stderr}`.trim();
  if (!text) return null;
  const candidates = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) continue;
    try {
      candidates.push(JSON.parse(trimmed));
    } catch {
      // 非 JSON 行就是普通日志，跳过。
    }
  }
  try {
    candidates.push(JSON.parse(text));
  } catch {
    // 整体不是 JSON 属正常（text 模式的 harness 输出）。
  }
  for (const candidate of candidates) {
    const hit = deepFindUsage(candidate);
    if (hit) return hit;
  }
  return null;
}

export function estimateTokens(...texts) {
  const bytes = texts.reduce((acc, t) => acc + Buffer.byteLength(String(t ?? ''), 'utf8'), 0);
  return Math.ceil(bytes / 4);
}
