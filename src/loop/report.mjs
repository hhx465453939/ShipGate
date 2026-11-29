import fs from 'node:fs';
import path from 'node:path';
import { ensureDir } from '../lib/fsx.mjs';
import { loopDir } from './state.mjs';

function put(cwd, name, text) {
  const file = path.join(loopDir(cwd), name);
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, text.endsWith('\n') ? text : `${text}\n`);
  return file;
}

const list = (items, empty = '无') => (items?.length ? items.map((i) => `- ${i}`).join('\n') : `- ${empty}`);

export function resumeCommand(state, { harness = 'pi' } = {}) {
  const task = state?.task ? ` --task ${state.task}` : '';
  return `shipgate loop --resume${task} --harness ${harness}`;
}

export function writeComplete({ cwd = process.cwd(), state, rounds = 0, tokens = {} } = {}) {
  const text = [
    '# COMPLETE',
    '',
    `- 目标：${state.goal || '（未记录）'}`,
    `- 轮次：${rounds || state.round}`,
    `- tokens：in ${tokens.in ?? state.tokens.in} / out ${tokens.out ?? state.tokens.out} / total ${tokens.total ?? state.tokens.total}`,
    `- 任务文件：${state.task || '（未记录）'}`,
    '',
    '## 已完成',
    list(state.done, '（按 STATE 记录为空；以闸结果为准）'),
    '',
    '## 遗留',
    list(state.blockers, '无'),
  ].join('\n');
  return put(cwd, 'COMPLETE.md', text);
}

export function writeBlocked({ cwd = process.cwd(), state, reason = '', harness = '', rounds = 0 } = {}) {
  const text = [
    '# BLOCKED',
    '',
    `- 停机原因：${reason || '卡死检测连续升级到第 3 级'}`,
    `- 已跑轮次：${rounds || state.round}`,
    `- 当前 next：${(state.next ?? [])[0] ?? '（空）'}`,
    `- harness：${harness || '（未记录）'}`,
    '',
    '## 已试路径',
    list(state.done?.slice(-6), '（无可记录进展）'),
    '',
    '## 失败原因',
    list(state.blockers?.length ? state.blockers : [reason || '未知'], '未知'),
    '',
    '## 建议人工决策点',
    '- 拆小任务：把当前 next 拆成 ≤30 分钟可验证的一步，再 `shipgate loop --resume`。',
    '- 换 harness：`shipgate loop --resume --harness claude --fallback`。',
    '- 补事实：`shipgate facts scan` 后把关键签名写进 FACTS.md，重新 `--resume`。',
  ].join('\n');
  return put(cwd, 'BLOCKED.md', text);
}

export function writeGracefulStop({
  cwd = process.cwd(),
  state,
  reason = '',
  harness = 'pi',
  budget = '',
  rounds = 0,
} = {}) {
  const text = [
    '# GRACEFUL-STOP',
    '',
    `- 停机原因：预算用尽（${reason || 'unknown'}）`,
    `- 已跑轮次：${rounds || state.round}`,
    `- 预算剩余：${budget || state.budgetLeft || '0'}`,
    `- 已完成 ${state.done?.length ?? 0} 项`,
    '',
    '## 已完成',
    list(state.done?.slice(-10)),
    '',
    '## 未完成',
    list(state.next?.length ? state.next : state.blockers, '（以 TASK.md 未勾选项为准）'),
    '',
    '## 续跑（复制即用）',
    '```bash',
    resumeCommand(state, { harness }),
    '```',
  ].join('\n');
  return put(cwd, 'GRACEFUL-STOP.md', text);
}

const TIERS = {
  rolling: [
    '把 shipgate/STATE.md 重写为最新事实，只留四段：',
    '- done：已完成项，只写结论（每条 ≤80 字）',
    '- next：下一步，最多 6 条',
    '- blockers：真实阻塞（缺凭据/外部故障），没有就写「无」',
    '- decisions：影响到后续实现的决策（含被否决的方案，一句话）',
  ],
  facts: [
    '把稳定事实追加到 shipgate/FACTS.md，每行一条，带标签：',
    '- [api] 接口/函数签名（文件:符号）',
    '- [config] 配置键与默认值',
    '- [convention] 仓库约定（AGENTS.md / 代码风格）',
    '- [pitfall] 踩过的坑与规避方式',
    '只写以后还会用到的事实，不写本轮过程。',
  ],
  deep: [
    '深度冷凝：把当前上下文压缩成一段可独立续跑的摘要，只保留：',
    '1. 目标与验收判据（DoD）',
    '2. 已确认的决策与约束（含为什么）',
    '3. 未完成项与下一个具体动作',
    '4. 仍有效的文件/命令入口',
    '丢弃：过程细节、旧报错、已废弃方案、重复的探索记录。',
    '摘要写进 shipgate/STATE.md（≤2KB），原始对话就此抛弃。',
  ],
};

function clip(text, maxBytes) {
  let out = text;
  while (Buffer.byteLength(out, 'utf8') > maxBytes) out = out.slice(0, Math.floor(out.length * 0.9));
  return out;
}

export function compactText({ state = {}, deep = false, facts = false, maxBytes = 1500 } = {}) {
  const tiers = deep ? [TIERS.rolling, TIERS.deep] : facts ? [TIERS.rolling, TIERS.facts] : [TIERS.rolling];
  const text = [
    `# 压缩指令（${deep ? '深度冷凝' : facts ? 'FACTS 沉淀' : '滚动更新'}）`,
    '',
    ...tiers.flatMap((tier) => [...tier, '']),
    `当前轮次：${state.round ?? 0}；已完成 ${state.done?.length ?? 0} 项。`,
    '硬要求：只写结论与约束，不复述过程；写完不要再读旧日志。',
  ].join('\n');
  return clip(text, maxBytes);
}

export function writeCompactDirective({ cwd = process.cwd(), state = {}, deep = false, facts = false } = {}) {
  return put(cwd, 'COMPACT.md', compactText({ state, deep, facts }));
}
