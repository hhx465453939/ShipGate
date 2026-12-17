# AGENT-RUNBOOK — `CHG-20261217-midscene-model-bridge` 执行手册（`0.6.1`）

---

## 一、Step 0（收到用户批准后首先执行）

1. 核对工作区：`git status -sb` 与 `git log --oneline -5`（基线 `841f20a`，保留既有未追踪目录 `.aislop/` 与 `cache/` 绝不触碰）。
2. 更新 `tasks/CHG-20261217-midscene-model-bridge/SPEC.md` frontmatter：
   - `status: approved`
   - `approved_by: user`
   - `approved_at: 2026-12-17`
3. 验证契约闸与敏感扫描均退出码 `0`：
   ```powershell
   node bin/shipgate.mjs spec check
   node scripts/check-sensitive.mjs
   ```
4. 白名单提交契约基准 commit：
   ```powershell
   git add tasks/CHG-20261217-midscene-model-bridge/DIAGNOSIS-REPORT.md tasks/CHG-20261217-midscene-model-bridge/CHANGE.md tasks/CHG-20261217-midscene-model-bridge/PRD.md tasks/CHG-20261217-midscene-model-bridge/SPEC.md tasks/CHG-20261217-midscene-model-bridge/TRACEABILITY.md tasks/CHG-20261217-midscene-model-bridge/AGENT-RUNBOOK.md tasks/CHG-20261217-midscene-model-bridge/evidence/.gitkeep
   git diff --cached --name-only
   git commit -m "docs(chg): 立项 Midscene 模型网关自动桥接与 0.6.1 自愈修复 [CHG-20261217-midscene-model-bridge]"
   ```

---

## 二、M1 → M3 机械闭环

对每个 Milestone：先红测并记录到 `evidence/<M>-verification.md` → 精准实现 → 跑目标单测 + `check-sensitive.mjs` + `quality --changes`（M3 额外检查 `renderBlock` 字节 ≤ 7044）→ 白名单 `git add` + `git diff --cached --name-only` 复核 → 提交。

---

## 三、M4 发版 `0.6.1` 流程

```powershell
# 1. 全量本地门禁（全须 EXIT=0）
node scripts/check-sensitive.mjs
node scripts/check-sensitive.mjs --history
node --test "test/*.test.mjs"
node scripts/migrate-skillpack.mjs --check
node scripts/check-release-consistency.mjs
node bin/shipgate.mjs spec check
node bin/shipgate.mjs quality .
node bin/shipgate.mjs security .
npm pack --dry-run

# 2. 改 package.json version: "0.6.0" -> "0.6.1"（保持 LF），白名单 commit 并推 main
git add package.json
git commit -m "chore(release): ShipGate 0.6.1 — Midscene 模型网关自动桥接、--version 修复与 puppeteer 自愈 [CHG-20261217-midscene-model-bridge]"
git push origin main

# 3. 监控 ci.yml 全绿后再打 v0.6.1 tag
gh run list --workflow ci.yml --limit 3
gh run watch <ci-run-id> --exit-status

git tag v0.6.1
git push origin v0.6.1
gh run list --workflow release.yml --limit 3
gh run watch <release-run-id> --exit-status

npm view shipgate-cli@0.6.1 version dist.shasum --registry https://registry.npmjs.org
```

---

## 四、M5 本机 `0.6.1` 端到端实测验收

```powershell
npm i -g shipgate-cli@0.6.1 --registry https://registry.npmjs.org
shipgate --version                   # 必须精确输出 0.6.1
shipgate install --yes               # 刷新 15 harness 至 v6 + 33/33，快跳已装 Midscene
shipgate doctor                      # 退出码 0，且显示自动桥接模型配置 ✔
shipgate status --strict             # 退出码 0
shipgate engines status --strict     # 退出码 0
shipgate policy                      # 确认 pi/dsh 策略仍为 bypass
(Get-Item "$HOME\.gemini\GEMINI.md").Length   # 必须 < 24000
shipgate midscene bridge             # 退出码 0，绝不打印密钥
shipgate midscene bridge --json      # 确认 hasApiKey=true 且不含密钥明文
shipgate midscene web --help         # 退出码 0，确认参数透传
shipgate midscene verify             # 实测网关连通 + 图像理解 + 视觉定位，如实记录输出
```

> **脱敏铁律**：将 M5 实测结果写回 `TRACEABILITY.md` 与 `evidence/M5-verification.md` 时，只记录通用字段（如 `source: pi`、`modelFamily: deepseek`、`hasApiKey: true`、checks 通过数），**严禁写入私人网关名、本地地址、盘符路径或密钥**！
