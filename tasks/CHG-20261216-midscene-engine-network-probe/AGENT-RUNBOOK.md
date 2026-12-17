# AGENT-RUNBOOK — `CHG-20261216-midscene-engine-network-probe` 执行手册

> 本手册面向下层执行智能体（DeepSeek V4.1 Flash on `dsh` / `zcode` 等），提供零歧义的 6 步机械闭环、Windows 命令规范与端到端发版操作步骤。

---

## 一、开工前 0 号步骤（收到用户批准后执行）

1. 检查当前仓库状态：`git status -sb` 与 `git log --oneline -5`。确认位于 `main` 分支，基线为 `e52026d` 或最新干净提交；看到未追踪的 `.aislop/` 与 `cache/` 属于历史遗留，**绝对不要碰、不要删、不要 `git add`**。
2. 收到用户明确批准后，将 `tasks/CHG-20261216-midscene-engine-network-probe/SPEC.md` frontmatter 中的：
   - `status: draft` → `status: approved`
   - `approved_by: null` → `approved_by: user`
   - `approved_at: null` → `approved_at: 2026-12-16`
3. 立刻验证契约闸与敏感扫描：
   ```powershell
   node bin/shipgate.mjs spec check
   if ($LASTEXITCODE -ne 0) { throw "spec check failed" }
   node scripts/check-sensitive.mjs
   if ($LASTEXITCODE -ne 0) { throw "sensitive check failed" }
   ```
4. 先把已批准的契约文档独立提交成一个干净 base commit（严禁 `git add .`）：
   ```powershell
   git add tasks/CHG-20261216-midscene-engine-network-probe/DIAGNOSIS-REPORT.md tasks/CHG-20261216-midscene-engine-network-probe/CHANGE.md tasks/CHG-20261216-midscene-engine-network-probe/PRD.md tasks/CHG-20261216-midscene-engine-network-probe/SPEC.md tasks/CHG-20261216-midscene-engine-network-probe/TRACEABILITY.md tasks/CHG-20261216-midscene-engine-network-probe/AGENT-RUNBOOK.md tasks/CHG-20261216-midscene-engine-network-probe/evidence/.gitkeep
   git diff --cached --name-only
   git commit -m "docs(chg): 立项 Midscene 必选引擎接入与本地网络探测 [CHG-20261216-midscene-engine-network-probe]"
   ```

---

## 二、通用 6 步机械闭环（每个 Milestone M1 → M7 严格复用）

1. **读卡定位**：精读 `SPEC.md` 对应 Milestone 的 8 件套施工卡，用 `codebase-memory-mcp` 或精准读取核对锚点函数当前签名与行号。
2. **先红测留证**：先按施工卡写入/更新测试文件，运行精准 `node --test <file>` 确认测试因功能尚未实现而失败（红），把关键红测日志记入 `evidence/<M>-verification.md`。
3. **精准实现**：按 §二 契约与施工卡改动多端文件，同步迁移点名的旧测试；严禁改动其他 Milestone 文件。
4. **过闸验绿**：
   - 运行该 Milestone 精确单测命令（退出码 0）；
   - 运行 `node scripts/check-sensitive.mjs`（0 命中）；
   - 代码类 M 运行 `node bin/shipgate.mjs quality --changes`（score ≥ 80，0 error）；
   - M5 额外运行字节数核验：`node -e "import('./src/inject/render.mjs').then(m => console.log('BYTES:', Buffer.byteLength(m.renderBlock({ version: '0.0.0', min: 80 }))))"` 确认 `<= 7044`。
5. **落盘证据**：将红测、绿测、敏感扫描、质量闸结果（**脱敏，禁写盘符路径和用户名**）写入 `tasks/CHG-20261216-midscene-engine-network-probe/evidence/<M>-verification.md`。
6. **白名单提交**：按施工卡列出的精确文件路径 `git add ...` → `git diff --cached --name-only` 复核无多余文件 → 按规定 commit message 格式提交。

---

## 三、Windows PowerShell 5.1 命令纪律

- 不要用 `&&` 或 `||`，使用 `;` 并在关键步骤后检查 `$LASTEXITCODE`。
- 跑全量单测用引号防 PowerShell 参数解析异常：
  ```powershell
  node --test "test/*.test.mjs"
  ```
- 干净 `HOME` 隔离回归示例（PowerShell，跑完自动删除临时目录）：
  ```powershell
  $emptyHome = Join-Path $env:TEMP ("sg-empty-home-" + [guid]::NewGuid().ToString("N").Substring(0,8))
  New-Item -ItemType Directory -Force $emptyHome | Out-Null
  $oldHome = $env:HOME; $oldProfile = $env:USERPROFILE
  try {
    $env:HOME = $emptyHome; $env:USERPROFILE = $emptyHome
    node --test test/engines.test.mjs test/midscene.test.mjs test/network.test.mjs test/harness-coverage.test.mjs
    $code = $LASTEXITCODE
  } finally {
    $env:HOME = $oldHome; $env:USERPROFILE = $oldProfile
    Remove-Item -Recurse -Force $emptyHome -ErrorAction SilentlyContinue
  }
  Write-Output "CLEAN_HOME_EXIT=$code"
  ```
- CLI 调用位置参数一律放在 `--flag` 之前（如 `shipgate engines install midscene --force`、`shipgate engines status --strict`）。

---

## 四、M8 发版与 CI/CD 验真操作卡

```powershell
# 1. 全量本地门禁（全部必须 EXIT=0）
node scripts/check-sensitive.mjs
node scripts/check-sensitive.mjs --history
node --test "test/*.test.mjs"
node scripts/migrate-skillpack.mjs --check
node scripts/check-release-consistency.mjs
node bin/shipgate.mjs spec check
node bin/shipgate.mjs quality .
node bin/shipgate.mjs security .
npm pack --dry-run

# 2. 改 package.json version: "0.5.2" -> "0.6.0"（保留 LF），然后白名单提交并推 main
git add package.json
git commit -m "chore(release): ShipGate 0.6.0 — 嵌入 Midscene 必选引擎与本地网络探测 [CHG-20261216-midscene-engine-network-probe]"
git push origin main

# 3. 等待 GitHub Actions ci.yml 全绿（ci 不绿绝不打 tag！）
gh run list --workflow ci.yml --limit 3
# 取最新 run_id 后执行：
gh run watch <ci-run-id> --exit-status

# 4. 打 tag v0.6.0 并推送触发 release.yml（OIDC 发布 npm）
git tag v0.6.0
git push origin v0.6.0
gh run list --workflow release.yml --limit 3
gh run watch <release-run-id> --exit-status

# 5. 验证 npm 正式包（含 CDN 短暂延迟重试）与 tarball 完整性
npm view shipgate-cli@0.6.0 version dist.shasum --registry https://registry.npmjs.org
```

---

## 五、M9 本机 0.6.0 部署与 Midscene 端到端实测操作卡

```powershell
# 1. 从 npm 官方源安装刚发布的 0.6.0 正式包
npm i -g shipgate-cli@0.6.0 --registry https://registry.npmjs.org
shipgate --version   # 必须输出 0.6.0

# 2. 实测本地网络探测
shipgate engines probe
shipgate engines probe --json

# 3. 干跑与一键全量部署（默认自动部署必选引擎 Midscene）
shipgate install --dry-run
shipgate install --yes
# 若网络抖动导致 Midscene 部分未完成，补跑一次：
# shipgate engines install midscene

# 4. 全量体检与必选引擎硬门禁（全部必须 EXIT=0）
shipgate doctor
shipgate status --strict
shipgate engines status --strict
shipgate gates
shipgate policy   # 核对 pi/dsh 策略未被破坏

# 5. Midscene 二进制与官方技能库端到端冒烟（全部必须 EXIT=0）
midscene-web --help
midscene --version
midscene --help
Get-ChildItem "$HOME\.config\shipgate\engines\midscene-skills\skills" -Directory | Select-Object Name
Test-Path "$HOME\.config\shipgate\engines\midscene-skills\skills\browser\SKILL.md"
Test-Path "$HOME\.claude\skills\shipgate-midscene\SKILL.md"
Test-Path "$HOME\.gemini\config\skills\shipgate-midscene\SKILL.md"
Test-Path "$HOME\.zcode\skills\shipgate-midscene\SKILL.md"
Test-Path "$HOME\.agents\skills\shipgate-midscene\SKILL.md"
(Get-Item "$HOME\.gemini\GEMINI.md").Length   # 必须 < 24000
```

---

## 六、遇阻停报规则

出现以下任一情况**立即停手并汇报原始日志**，严禁猜改或强绕门禁：
- `ci.yml` 或 `release.yml` 红灯且 2 次定位修复后仍无法转绿；
- `v0.6.0` 已成功发布到 npm 但发现严重包体缺漏（不得强行删 tag 重推，须回报决定是否发 `0.6.1`）；
- 本机网络完全断开导致无法完成 Midscene 真实下载与 `git push`；
- Antigravity 规则文件超 `24,000` 字节触发 `RULE_BLOCK_TRUNCATED`（不得擅自删用户手写规则，应先查 `templates/agents-snippet.md` 是否超 `7,044` 字节）。
