#!/usr/bin/env node
/**
 * 敏感信息扫描 CLI。逻辑在 src/lib/sensitive.mjs（可单测），这里只做参数与输出。
 *
 * 用法：node scripts/check-sensitive.mjs [--staged|--all-history] [--json] [--help]
 * 退出码：0 干净 / 1 命中 / 2 用法错误
 */
import { scan } from '../src/lib/sensitive.mjs';

const KNOWN = new Set(['--staged', '--all-history', '--history', '--json', '--help', '-h']);

function help() {
  console.log(`用法：node scripts/check-sensitive.mjs [--staged|--all-history|--history] [--json]

  （默认）       扫 tracked + 未跟踪文件
  --staged      只扫 staged 变更（pre-commit 用）
  --all-history 扫全部提交的历史 blob
  --history     同 --all-history（兼容简写）
  --json        机器可读输出

退出码：0 干净 / 1 命中 / 2 用法错误
规则：家目录 / 本机开发路径 / 私有卷 / 审批 ID / 已知 handle / token / 个人邮箱。`);
}

function main(argv) {
  const unknown = argv.filter((arg) => !KNOWN.has(arg));
  if (unknown.length > 0) {
    console.error(`未知参数：${unknown.join(' ')}`);
    help();
    return 2;
  }
  if (argv.includes('--help') || argv.includes('-h')) {
    help();
    return 0;
  }

  const result = scan({
    mode: argv.includes('--all-history') || argv.includes('--history') ? 'history' : 'worktree',
    staged: argv.includes('--staged'),
  });

  if (argv.includes('--json')) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.ok) {
    console.log(`✔ 敏感扫描通过（${result.scanned} ${result.mode === 'history' ? 'commits' : 'files'}，0 命中）`);
  } else {
    console.error(`✖ 敏感扫描命中 ${result.hits.length} 处：`);
    for (const hit of result.hits) {
      const where = hit.commit ? `${hit.commit}:${hit.file}:${hit.line}` : `${hit.file}:${hit.line}`;
      console.error(`  ${where}  [${hit.rule}]`);
    }
    console.error(`  规则分布：${JSON.stringify(result.byRule)}`);
    console.error('  处置：改成 <user> / $HOME / <repo> / maintainer 等占位；不要调低规则。');
  }
  return result.ok ? 0 : 1;
}

process.exitCode = main(process.argv.slice(2));
