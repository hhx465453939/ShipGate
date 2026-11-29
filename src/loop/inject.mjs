import { renderState } from './state.mjs';

export const INJECT_LIMIT = 4096;
const STATE_CAP = 2048;
const FACTS_CAP = 1200;
const DIRECTIVE_CAP = 600;

const DISCIPLINE = [
  '执行纪律：先图谱后直读；不重复已完成项；每轮至少调用一次工具；',
  '只有 DoD 真的达成才停；卡住就换路并在 STATE 的 blockers 写清。',
].join('');

const TRUNC_SUFFIX = '\n…（已截断）';

function clipBytes(text, maxBytes) {
  const source = String(text ?? '');
  if (Buffer.byteLength(source, 'utf8') <= maxBytes) return source;
  // 后缀本身也要计入预算，否则“截断后反而超限”。
  const budget = Math.max(0, maxBytes - Buffer.byteLength(TRUNC_SUFFIX, 'utf8'));
  let out = '';
  let used = 0;
  for (const char of source) {
    const size = Buffer.byteLength(char, 'utf8');
    if (used + size > budget) break;
    out += char;
    used += size;
  }
  return `${out}${TRUNC_SUFFIX}`;
}

const bytes = (text) => Buffer.byteLength(text, 'utf8');

/**
 * 每轮注入 = STATE 全文 + FACTS 命中切片 + 本轮指令 + 固定纪律。
 * `limit` 是硬顶：宁截断也不越界，越界就是设计错了（A5）。
 */
export function buildInjection({
  state,
  factsText = '',
  directive = '',
  limit = INJECT_LIMIT,
  compactNote = '',
} = {}) {
  const overhead = 40; // 三段标题与空行的固定开销
  const discipline = clipBytes(DISCIPLINE, 240);
  let stateText = clipBytes(renderState(state), STATE_CAP);

  const directiveText = clipBytes(
    [compactNote, directive].filter(Boolean).join('\n'),
    DIRECTIVE_CAP,
  );

  let room = limit - overhead - bytes(discipline) - bytes(stateText) - bytes(directiveText);
  if (room < 0) {
    // STATE 是指令的前提，先保它；指令与纪律依次退让。
    stateText = clipBytes(stateText, Math.max(400, limit - overhead - bytes(discipline) - bytes(directiveText)));
    room = Math.max(0, limit - overhead - bytes(discipline) - bytes(stateText) - bytes(directiveText));
  }
  const factsBudget = Math.min(FACTS_CAP, room);
  const factsOut = factsBudget > 0 ? clipBytes(factsText, factsBudget) : '';

  const prompt = [
    '【STATE】',
    stateText.trimEnd(),
    '',
    '【FACTS】',
    factsOut.trim() || '（无命中）',
    '',
    '【NEXT】',
    directiveText.trim() || '推进当前 next 项。',
    '',
    discipline,
  ].join('\n');

  return {
    prompt,
    bytes: bytes(prompt),
    parts: { state: bytes(stateText), facts: bytes(factsOut), directive: bytes(directiveText) },
  };
}
