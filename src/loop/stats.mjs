/** 分位数：小样本也要给出 p50/p95，不能只报平均值掩盖长尾。 */
export function percentiles(values = []) {
  const nums = values.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (nums.length === 0) return { count: 0, min: 0, p50: 0, p95: 0, max: 0, avg: 0 };
  const at = (q) => nums[Math.min(nums.length - 1, Math.max(0, Math.ceil(q * nums.length) - 1))];
  return {
    count: nums.length,
    min: nums[0],
    p50: at(0.5),
    p95: at(0.95),
    max: nums[nums.length - 1],
    avg: Math.round(nums.reduce((a, b) => a + b, 0) / nums.length),
  };
}

export function summarize(entries = [], { injectionLimit = 4096 } = {}) {
  const byEvent = {};
  const injection = [];
  const tokens = { in: 0, out: 0, total: 0, estimated: 0 };
  const gates = { pass: 0, fail: 0, skipped: 0 };
  let harnessMs = 0;
  let harnessRuns = 0;
  let rounds = 0;
  let stuck = 0;
  let intervene = 0;
  let compacts = 0;

  for (const entry of entries) {
    const event = entry.event ?? 'unknown';
    byEvent[event] = (byEvent[event] ?? 0) + 1;
    switch (event) {
      case 'round_start':
        rounds += 1;
        if (Number.isFinite(entry.injection_bytes)) injection.push(entry.injection_bytes);
        break;
      case 'harness_exit':
        harnessRuns += 1;
        if (Number.isFinite(entry.duration_ms)) harnessMs += entry.duration_ms;
        tokens.in += entry.tokens_in ?? 0;
        tokens.out += entry.tokens_out ?? 0;
        tokens.total += entry.tokens_total ?? ((entry.tokens_in ?? 0) + (entry.tokens_out ?? 0));
        if (entry.tokens_estimated) tokens.estimated += 1;
        break;
      case 'gate':
        if (entry.status === 'pass') gates.pass += 1;
        else if (entry.status === 'skipped') gates.skipped += 1;
        else gates.fail += 1;
        break;
      case 'stuck':
        stuck += 1;
        break;
      case 'intervene':
        intervene += 1;
        break;
      case 'compact':
        compacts += 1;
        break;
      default:
        break;
    }
  }

  const times = entries.map((e) => e.ts).filter(Boolean).sort();
  return {
    rounds,
    byEvent,
    tokens,
    harness: { runs: harnessRuns, ms: harnessMs, avgMs: harnessRuns ? Math.round(harnessMs / harnessRuns) : 0 },
    gates,
    stuck,
    intervene,
    compacts,
    injection: {
      ...percentiles(injection),
      limit: injectionLimit,
      overLimit: injection.filter((n) => n > injectionLimit).length,
    },
    window: { first: times[0] ?? null, last: times.at(-1) ?? null },
  };
}
