const REPEAT_LIMIT = 2;
const NODIFF_LIMIT = 3;
const ERROR_LIMIT = 2;

export const HINTS = [
  '换路径：把当前步骤拆成一半，先做能立刻验证的最小改动。',
  '换证据：先用 search_graph / grep 定位真实调用点，别凭记忆改。',
  '换顺序：先写失败用例或复现命令，再回头改实现。',
  '换粒度：先修一个文件的一条路径，跑最小测试，再扩展。',
];

function normalizeError(text) {
  return String(text ?? '')
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

/**
 * 升级式干预状态机：hint（1 次）→ fallback（允许切 harness 时）→ blocked。
 * 任何实质进展（done 增长或 git 有变化）都把计数与 level 归零——
 * 卡死检测不能惩罚「慢慢在推进」的任务。
 */
export function observe({
  state,
  nextHash = '',
  doneCount = 0,
  gitChanged = null,
  errorText = '',
  allowFallback = false,
} = {}) {
  const stuck = state.stuck;
  const progressed = doneCount > (stuck.lastDoneCount ?? 0) || gitChanged === true;

  if (progressed) {
    Object.assign(stuck, {
      level: 0,
      repeat: 0,
      nodiff: 0,
      error: 0,
      lastError: normalizeError(errorText),
      lastNextHash: nextHash,
      lastDoneCount: doneCount,
    });
    return { state, decision: 'continue', reason: '', hint: '' };
  }

  const samePlan = nextHash === stuck.lastNextHash && doneCount === stuck.lastDoneCount;
  stuck.repeat = samePlan ? stuck.repeat + 1 : 0;

  if (gitChanged === false) stuck.nodiff += 1;
  else if (gitChanged === true) stuck.nodiff = 0;

  const normalized = normalizeError(errorText);
  if (!normalized) stuck.error = 0;
  else if (normalized === stuck.lastError) stuck.error += 1;
  else stuck.error = 1;
  stuck.lastError = normalized;
  stuck.lastNextHash = nextHash;
  stuck.lastDoneCount = doneCount;

  const hits = [];
  if (stuck.repeat >= REPEAT_LIMIT) hits.push(`连续 ${stuck.repeat} 轮 next 与 done 都没变`);
  if (stuck.nodiff >= NODIFF_LIMIT) hits.push(`连续 ${stuck.nodiff} 轮 git 无变化`);
  if (stuck.error >= ERROR_LIMIT) hits.push(`同一报错出现 ${stuck.error} 次`);
  if (hits.length === 0) return { state, decision: 'continue', reason: '', hint: '' };

  stuck.level += 1;
  // 干预后把计数停在「阈值-1」：同类动作再来一轮就升级，不重新等满两轮，
  // 但换了 next（真换了路）就会被后面的 samePlan=false 重置回 0。
  stuck.repeat = REPEAT_LIMIT - 1;
  stuck.nodiff = NODIFF_LIMIT - 1;
  stuck.error = ERROR_LIMIT - 1;

  const reason = hits.join('；');
  if (stuck.level >= 3) {
    return { state, decision: 'blocked', reason, hint: '' };
  }
  if (stuck.level === 2 && allowFallback) {
    return { state, decision: 'fallback', reason, hint: '' };
  }
  return {
    state,
    decision: 'hint',
    reason,
    hint: [`[卡死干预 · 第 ${stuck.level} 级] ${reason}。下一轮必须换路，禁止重复上一轮动作。`, ...HINTS.map((h, i) => `${i + 1}. ${h}`)].join('\n'),
  };
}

export function resetGuard(state) {
  Object.assign(state.stuck, {
    level: 0,
    repeat: 0,
    nodiff: 0,
    error: 0,
    lastError: '',
    lastNextHash: '',
    lastDoneCount: 0,
  });
  return state;
}
