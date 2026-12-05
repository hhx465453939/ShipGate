import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { removeTree, scratch, scratchRoot } from './tmpdir.mjs';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const helperUrl = pathToFileURL(path.join(testDir, 'tmpdir.mjs')).href;

const PRELUDE = [
  "import fs from 'node:fs';",
  "import path from 'node:path';",
  `import { scratch, scratchRoot } from ${JSON.stringify(helperUrl)};`,
  "fs.writeFileSync(process.env.SG_TMPDIR_PROBE, JSON.stringify({ created: scratch('child-'), root: scratchRoot() }));",
];

// 在子进程里跑一段代码，让它把创建的目录路径写回探针文件；返回退出码、stderr 与路径。
// 外层运行器给本进程设了 NODE_TEST_CONTEXT。原样传下去，内层的 node --test 会认定是在
// 测试里递归调用而拒绝运行用例（只打一行警告，退出码还是 0）。
function runChild({ runner = false, body = '' }) {
  const file = path.join(scratch('fixture-'), runner ? 'fixture.test.mjs' : 'fixture.mjs');
  const probe = path.join(scratch('probe-'), 'paths.json');
  const lines = runner
    ? [...PRELUDE, "import assert from 'node:assert/strict';", "import test from 'node:test';", "test('fixture', () => {", body, '});']
    : [...PRELUDE, body];
  fs.writeFileSync(file, [...lines, ''].join('\n'));
  const env = { ...process.env, SG_TMPDIR_PROBE: probe };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, runner ? ['--test', file] : [file], { encoding: 'utf8', env });
  if (!fs.existsSync(probe)) {
    // 探针没写回来时，把子进程的输出一起报出来，否则只剩一个 ENOENT，看不出是谁的问题。
    throw new Error(`子进程没有写回探针文件（退出码 ${run.status}）\n${run.stdout}\n${run.stderr}`);
  }
  return { status: run.status, stderr: run.stderr, ...JSON.parse(fs.readFileSync(probe, 'utf8')) };
}

function leaked(...dirs) {
  return dirs.filter((dir) => fs.existsSync(dir));
}

test('scratch()：目录位于本进程的根目录之下，每次都是新目录', () => {
  const a = scratch('a-');
  const b = scratch('b-');
  assert.ok(a.startsWith(scratchRoot() + path.sep), `a=${a} root=${scratchRoot()}`);
  assert.ok(fs.statSync(a).isDirectory());
  assert.ok(fs.statSync(b).isDirectory());
  assert.notEqual(a, b);
});

test('测试进程退出后根目录被删除（用例通过）', () => {
  const r = runChild({ runner: true });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(leaked(r.created, r.root), [], '用例创建的目录与根目录都应随进程退出被删除');
});

test('用例失败时根目录同样被删除', () => {
  const r = runChild({ runner: true, body: "assert.fail('故意失败');" });
  assert.notEqual(r.status, 0, '这条用例本来就该失败');
  assert.deepEqual(leaked(r.created, r.root), [], '用例抛错不影响清理');
});

test('清理失败时运行以非 0 退出并写明原因，不静默泄漏', () => {
  // 直接跑脚本而不是经运行器：实测运行器转发时会丢掉用例进程在退出那一刻写的 stderr，
  // 而这条用例要断言的正是那行信息；退出码能否经运行器传出由下一条用例守。
  const r = runChild({ body: "fs.rmSync = () => { throw new Error('模拟清理失败'); };" });
  assert.notEqual(r.status, 0, '清理失败必须让这次运行变红');
  assert.match(r.stderr, /未能清理/, '必须写明是哪次运行、哪个目录没清掉');
  assert.deepEqual(leaked(r.created, r.root), [r.created, r.root], 'rmSync 被换掉后目录确实留下了，证明前两项不是空断言');
  removeTree(r.root);
});

test('清理失败经测试运行器传出：整次运行的退出码非 0', () => {
  const r = runChild({ runner: true, body: "fs.rmSync = () => { throw new Error('模拟清理失败'); };" });
  assert.notEqual(r.status, 0, 'CI 里看的是运行器的退出码，它必须跟着变红');
  assert.ok(fs.existsSync(r.root), 'rmSync 被换掉后根目录确实留下了');
  removeTree(r.root);
});

test('removeTree 不跟随目录链接：链接指向的根目录之外的目标完好', () => {
  const outside = scratch('outside-');
  const marker = path.join(outside, 'marker.txt');
  fs.writeFileSync(marker, 'keep');
  const inside = scratch('inside-');
  fs.symlinkSync(outside, path.join(inside, 'link'), 'junction');
  removeTree(inside);
  assert.equal(fs.existsSync(inside), false);
  assert.equal(fs.readFileSync(marker, 'utf8'), 'keep', '链接指向的目标不能被删');
});

test('测试文件不得绕过 tmpdir.mjs 直接在系统临时目录建目录', () => {
  const needle = ['mkdtemp', 'Sync('].join('');
  for (const name of fs.readdirSync(testDir).filter((f) => f.endsWith('.test.mjs'))) {
    const source = fs.readFileSync(path.join(testDir, name), 'utf8');
    assert.equal(source.includes(needle), false, `${name} 请改用 test/tmpdir.mjs 的 scratch()`);
  }
});
