import { VERSION } from './version.mjs';
import { c, log } from './lib/log.mjs';
import { loadConfig } from './lib/cfg.mjs';
import { doctor, install, inject, status, adopt, revoke, rollback, update, printUpdateHint } from './commands/deploy.mjs';
import { listGates, specGate, qualityGate, securityGate } from './commands/gates.mjs';
import { policyCommand } from './commands/policy.mjs';
import { loopCommand } from './commands/loop.mjs';
import { contextCommand } from './commands/context.mjs';
import { factsCommand } from './commands/facts.mjs';
import { statsCommand } from './commands/stats.mjs';
import { enginesCommand } from './commands/engines.mjs';
import { midsceneCommand } from './commands/midscene.mjs';
import { kitsCommand } from './commands/kits.mjs';

const COMMANDS = {
  doctor,
  install,
  inject,
  status,
  adopt,
  revoke,
  rollback,
  update,
  engines: enginesCommand,
  midscene: midsceneCommand,
  kits: kitsCommand,
  policy: policyCommand,
  loop: loopCommand,
  context: contextCommand,
  facts: factsCommand,
  stats: statsCommand,
  gates: listGates,
  spec: specGate,
  quality: qualityGate,
  security: securityGate,
};

const SUBCOMMAND_NOISE = new Set(['check', 'run']);

export function parseArgs(argv) {
  const flags = {};
  const args = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) {
      args.push(token);
      continue;
    }
    const key = token.slice(2);
    if (key.includes('=')) {
      const [k, v] = key.split('=');
      flags[k] = v;
      continue;
    }
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      flags[key] = next;
      i += 1;
    } else {
      flags[key] = true;
    }
  }
  return { flags, args };
}

function help() {
  log.plain(`${c.bold('shipgate')} ${VERSION} — 全周期代码开发的技能与闸门分发器

${c.bold('部署（最常用）')}
  shipgate install --ask              交互式：列出探测到的 agent，逐个确认
  shipgate install --yes              非交互：全部已探测 harness，并默认部署 Midscene 必选引擎
                                      （midscene-skills + @midscene/web & @midscene/cli，先做本地网络择优）
  shipgate install --harness claude,pi,antigravity,zcode
  shipgate install --hooks            为所选 harness 装 aislop per-edit 钩子（含 pi/dsh/antigravity）
  shipgate install --skip-midscene    跳过默认部署的 Midscene 必选引擎（离线/受限环境可用）
  shipgate install --with-cbh         部署时一并预装 Claude-BugHunter 源码与 cbh CLI（含国内镜像 fallback）
  shipgate install --with-frontend-kit  部署时一并部署可选前端参考库（MIT 白名单源码 + 素材开发链接）
  shipgate install --dry-run          只看将写什么
  shipgate install --with-goal-mode   额外装 pi 续跑扩展（与 --with-auto-continue 二选一）
  shipgate doctor                     体检：skills / commands / agents / 门控 / 遗留门控 / 引擎与上游更新
  shipgate status [--json]            每个 harness 装了什么

${c.bold('引擎管理（aislop / Midscene 必选 · Claude-BugHunter 可选）')}
  shipgate engines probe [--json]     本地网络探测（GitHub / npm / PyPI 直连 vs 国内镜像 + 代理）
  shipgate engines status [--strict]  查 aislop / midscene / cbh 状态；--strict 缺必选引擎返回 3
  shipgate engines install midscene   部署官方 midscene-skills 与 @midscene/web & @midscene/cli
  shipgate engines install cbh        预装 Claude-BugHunter 源码与 cbh CLI（自动走 GitHub + 国内镜像 fallback）
  shipgate engines update midscene|cbh|aislop|all

${c.bold('前端参考库（可选部署：MIT 白名单源码浅克隆 + 素材开发链接）')}
  shipgate kits status [--json]       查看前端参考库状态（纯本地、不联网）
  shipgate kits install [frontend|<id>...]  部署 MIT 白名单前端参考库并生成 INDEX.md
  shipgate kits update [frontend|<id>...]   更新已托管源码库（脏目录拒绝覆盖）

${c.bold('Midscene 零配置桥接（自动复用本机智能体模型网关，密钥仅内存注入）')}
  shipgate midscene                    查看桥接命令帮助
  shipgate midscene bridge [--from <source>] [--model <m>] [--family <f>] [--json]
  shipgate midscene verify             直调 midscene model verify（连通 + 图像理解 + 视觉定位）
  shipgate midscene web <args...>      同步透传到 midscene-web（--help 也透传）
  shipgate midscene cli <args...>      同步透传到 midscene
  shipgate midscene <connect|act|assert|query|take_screenshot|close> <args...>

${c.bold('四道闸')}
  shipgate spec check [dir]           契约闸（tasks/CHG-*/ 三件套）
  shipgate quality [dir] [--min 80] [--changes|--staged] [--base <ref>]
                                      质量闸（aislop，支持增量扫描）
  shipgate security [dir] [--changes|--staged]
                                      安全闸·日常模式：本地静态安全审计（凭据 + aislop security，不发外网包）
  shipgate security --scope <file>    安全闸·外打模式：校验授权范围 + 核查 cbh 与 85 技能源码（永不自动发包）
  shipgate gates                      闸清单 + 引擎状态

${c.bold('硬门控（pi / dsh 类）')}
  shipgate policy                     策略真源 + 各 harness 落地状态
  shipgate policy --add-protected <dir>
  shipgate policy --rm-protected <dir>
  shipgate policy --mode enforce|bypass [--until 8h]
                     写策略真源 → 同步到所有 harness；--until 只给 bypass
  shipgate policy --sync

${c.bold('续航与记忆（进程外，全 harness 通用）')}
  shipgate loop --task TASK.md        反复驱动 harness 直到 DoD（--budget/--overnight/--resume）
  shipgate loop status                轮次 / 预算余量 / 卡死计数
  shipgate loop plan-next             本地算下一步（纯离线）
  shipgate context compact [--deep]   写压缩指令（滚动更新 / FACTS / 深度冷凝）
  shipgate facts scan [path]          生成冷启动事实卡（grep 级符号扫描）
  shipgate stats                      读 LOG.jsonl：轮次 / tokens / 注入开销分布

${c.bold('受管与升级')}
  shipgate adopt <id>                 纳入受管      shipgate revoke <id>   撤回并恢复备份
  shipgate rollback <id>              最近备份回滚  shipgate update [--check]

${c.bold('harness')}  claude · pi · dsh · codex · gemini · cursor · kimi · antigravity · zcode · 自定义（~/.config/shipgate/config.json）
${c.bold('文档')}     https://github.com/hhx465453939/ShipGate`);
  return 0;
}

export async function main(argv) {
  if (argv[0] === 'midscene') {
    const ctx = {
      cwd: process.cwd(),
      cfg: loadConfig(process.cwd()),
      flags: {},
      args: [],
      rawArgs: argv.slice(1),
    };
    const code = await midsceneCommand(ctx);
    return typeof code === 'number' ? code : 0;
  }
  const { flags, args } = parseArgs(argv);
  const name = args.shift();

  if (!name && (flags.version || flags.v)) {
    log.plain(VERSION);
    return 0;
  }
  if (name === '--version' || name === '-v') {
    log.plain(VERSION);
    return 0;
  }
  if (!name || flags.help || name === 'help') return help();

  const command = COMMANDS[name];
  if (!command) {
    log.err(`未知命令：${name}`);
    help();
    return 2;
  }

  if ((name === 'spec' || name === 'quality' || name === 'security') && SUBCOMMAND_NOISE.has(args[0])) {
    args.shift();
  }

  const ctx = {
    cwd: process.cwd(),
    cfg: loadConfig(process.cwd()),
    flags,
    args,
  };

  if (!flags.json && name !== 'update') await printUpdateHint();
  const code = await command(ctx);
  return typeof code === 'number' ? code : 0;
}
