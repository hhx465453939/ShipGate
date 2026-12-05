import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 每个测试进程一个根目录，进程退出时删除。在此之前每个测试都直接在系统临时目录里
// 建目录且从不清理：全量跑一次留下 64 个，在开发机上日积月累，新旧残留还分不清。
//
// 用 process.on('exit') 而不是逐个用例挂 after()：不需要每个文件登记，用例抛错时也执行得到。
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-test-'));

export function scratch(prefix = 'scratch-') {
  return fs.mkdtempSync(path.join(root, prefix));
}

export function scratchRoot() {
  return root;
}

// 递归删除；fs.rmSync 不跟随目录链接（Windows 的 junction、POSIX 的 symlink）。
// maxRetries：Windows 上文件可能被短暂占用（杀毒扫描、句柄延迟释放），先重试再判失败。
export function removeTree(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
}

process.on('exit', () => {
  try {
    removeTree(root);
  } catch (error) {
    // 根目录活过了一次运行，正是这个模块要消灭的泄漏：让这次运行变红，不静默放过。
    process.exitCode = 1;
    // writeSync 而不是 process.stderr.write：退出钩子里只来得及做同步写，流式写是异步的，会被丢。
    // stderr 本身不可写时没有别的输出通道，退出码已经带上了失败信号。
    try {
      fs.writeSync(2, `tmpdir: 测试临时目录未能清理：${root}（${error.message}）\n`);
    } catch {
      // 见上：写不出去也不改变判定。
    }
  }
});
