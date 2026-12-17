# M2 验证证据 — `shipgate midscene` 桥接命令、`doctor`/`engines` 整合、`--version` 修复与 `puppeteer` 自愈

- 日期：2026-12-17
- 范围：`src/lib/exec.mjs`（新增 `runInherited`）、`src/lib/midscene.mjs`（新增 `checkMidsceneModelState`、`installMidsceneCli` 的 `puppeteer` 自愈）、新增 `src/commands/midscene.mjs`、`src/cli.mjs`、`src/commands/engines.mjs`、`src/commands/deploy.mjs`、新增 `test/midscene-cli.test.mjs`、扩展 `test/midscene.test.mjs`

## 1. 红测留证（实现前）

- 命令：`node --test test/midscene-cli.test.mjs`
  - 结果：`ERR_MODULE_NOT_FOUND: Cannot find module <repo-root>/src/commands/midscene.mjs imported from test/midscene-cli.test.mjs`（红）。
- 命令：`node --test test/midscene.test.mjs`
  - 结果：tests 10 / pass 8 / fail 2：`installMidsceneCli：midscene --version 报 puppeteer 缺失时自动安装并复测成功` 与 `installMidsceneCli：midscene --version 直接通过时不安装 puppeteer` 失败（旧实现无冒烟与自愈）。

## 2. 绿测结果（实现后）

命令：`node --test test/midscene-cli.test.mjs test/midscene-bridge.test.mjs test/midscene.test.mjs test/engines-cli.test.mjs test/harness-coverage.test.mjs`

结果：`EXIT=0`，tests 43 / pass 43 / fail 0。覆盖：

- `shipgate --version` / `-v` 输出裸版本号（与 `package.json` 当前版本一致），不含帮助文本；
- `shipgate midscene --help` 输出桥接子命令帮助；
- `shipgate midscene bridge --json` 在模拟 `pi` HOME 下 `exit 0`，JSON 含 `ok: true`、`source: 'pi'`、`modelFamily: 'deepseek'`、`hasApiKey: true`，且 stdout/stderr 不含测试密钥明文；
- 空白 HOME 的 `shipgate midscene bridge` 返回退出码 `3`；
- `parseMidsceneArgs(['--from','pi','connect','--url','http://localhost:3000','--bridge'])` 提取 `from: 'pi'` 且 `passthrough` 完整保留 `['connect','--url','http://localhost:3000','--bridge']`；
- `shipgate midscene web --help` 透传给临时 `midscene-web` stub（Windows `.cmd` 垫片），输出 `STUB_WEB_ARGS ... --help`，不被 ShipGate 帮助劫持；
- `shipgate doctor --json` 在仅有本地 `pi` 配置的模拟 HOME 中 `midsceneEnv.model.configured === true`、`bridged === true`、`mode === 'bridge'`，输出不含密钥明文；
- 既有 `installMidsceneCli` 全部旧用例保持通过；新增 puppeteer 自愈两用例通过（首次 `midscene --version` 报 `Cannot find module 'puppeteer'` 时自动 `npm i -g puppeteer --registry <已命中源>`，带 `PUPPETEER_SKIP_DOWNLOAD=true`，复测成功后 `healedPuppeteer: true`；直接通过时不重装，`healedPuppeteer: false`）；
- `engines-cli.test.mjs`、`harness-coverage.test.mjs`（含离线沙箱 `install`/`doctor`）回归全绿。

## 3. 门禁结果

| 门禁 | 命令 | 结果 |
|---|---|---|
| 敏感扫描 | `node scripts/check-sensitive.mjs` | `EXIT=0`，314 files，0 命中 |
| 质量闸 | `node bin/shipgate.mjs quality --changes` | `EXIT=0`，score 97 ≥ 80，无 error 级发现 |
