# M7 验证证据 — CI/CD、发布检查与一致性管理硬化

- 日期：2026-12-17
- 范围：新增 `scripts/check-release-consistency.mjs` 与 `test/release-consistency.test.mjs`；对齐 `.github/workflows/ci.yml` / `.github/workflows/release.yml` 全部门禁；`package.json` 新增 `release:check` 脚本
- 模板区块字节：本 M 未改动 `templates/agents-snippet.md`

## 1. 红测留证（实现前）

命令：`node --test test/release-consistency.test.mjs`

结果：`EXIT=1`，`ERR_MODULE_NOT_FOUND: Cannot find module <repo-root>/scripts/check-release-consistency.mjs imported from test/release-consistency.test.mjs`。

## 2. 绿测结果（实现后）

- `node scripts/check-release-consistency.mjs` → `EXIT=0`，输出 `✔ 发布一致性检查通过（技能目录 33 个）`（校验 package.json 元数据与 files 白名单、四端技能数声明一致、区块字节余量、ci/release 九项门禁对齐、`npm pack --dry-run --json` 必含与禁含目录）。
- `node --test test/release-consistency.test.mjs` → `EXIT=0`，tests 4 / pass 4 / fail 0（含「模板技能数写成 32 时必须判红」的防恒真用例）。
- YAML 语法校验：`python -c "import yaml,sys; [yaml.safe_load(open(p, encoding='utf-8')) for p in sys.argv[1:]]" .github/workflows/ci.yml .github/workflows/release.yml` → `EXIT=0`，输出 `YAML_OK`。
- 全量单测：`node --test "test/*.test.mjs"` → `EXIT=0`，tests 216 / pass 212 / fail 0 / skipped 4（Windows 平台跳过项）。
- 敏感扫描：`node scripts/check-sensitive.mjs` → `EXIT=0`，299 files，0 命中。
- 契约闸：`node bin/shipgate.mjs spec check` → `EXIT=0`，27 个变更契约成立。
- 质量闸：`node bin/shipgate.mjs quality .` → `EXIT=0`，score 90 ≥ 80，无 error。
- 本地安全闸：`node bin/shipgate.mjs security .` → `EXIT=0`，扫描 299 文件，0 error（附注：`package.json Dependency audit did not complete (npm audit)` 为非阻断提示，不影响退出码）。

## 3. 工作流对齐内容

- `ci.yml` verify（Node 20/22/24）：敏感扫描 → 全量单测 → 干净 HOME 离线隔离回归（先 `mkdir -p "$RUNNER_TEMP/sg-empty-home"`）→ 技能包体检 → 发布一致性检查 → 契约闸 → `npm pack --dry-run`；quality 任务：`npm i -g aislop@0.23.0` → `quality .` → `security .`。
- `release.yml` verify：敏感扫描、全量单测、技能包体检、发布一致性检查、契约闸、固定版本 `aislop@0.23.0`、`quality .`、`security .`、`npm pack --dry-run`；`publish` 任务保留 OIDC Trusted Publishing、npm `^11.15.0`、tag 与 `package.json` 版本一致性校验、幂等 `npm view` 检测与 `npm publish --access public`。
