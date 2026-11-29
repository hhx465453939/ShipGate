import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  applyMachineOverride,
  effectiveDestructiveMode,
  legacyMachineOverridePath,
  machineGateConfigPath,
} from '../assets/gates/policy.js';
import { detectLegacyGates } from '../src/lib/gate.mjs';
import { reportLegacyGates } from '../src/commands/deploy.mjs';

const BASE = {
  config: {
    destructive_mode: 'enforce',
    destructive_mode_until: 0,
    destructive_grants: { delete: 'confirm', 'db-ddl': 'deny' },
    protected_worktrees: ['/srv/a', '/srv/b'],
  },
};

const tmpHome = () => fs.mkdtempSync(path.join(os.tmpdir(), 'shipgate-override-'));

const withHome = (fn) => {
  const home = tmpHome();
  try {
    return fn(home);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
};

const writeOverride = (file, doc) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(doc, null, 2));
};

// 策略层按平台规范化路径（Windows 上 `/srv/a` 会落成 `\srv\a`）。
// 断言比较的是“同一个路径”，不是某平台的字面量。
const samePath = (a, b) => {
  const norm = (p) => {
    const resolved = path.resolve(String(p));
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  };
  return norm(a) === norm(b);
};
const samePathSet = (actual, expected) =>
  actual.length === expected.length && expected.every((want) => actual.some((got) => samePath(got, want)));

test('override 落在 ShipGate 配置根，旧 bridge 路径只作回退', () => {
  withHome((home) => {
    assert.equal(machineGateConfigPath(home), path.join(home, '.config', 'shipgate', 'machine-override.json'));
    assert.equal(
      legacyMachineOverridePath(home),
      path.join(home, '.config', 'agent-config-bridge', 'gate-policy.json'),
    );
  });
});

test('旧文件的 bypass 被丢弃，真源 enforce 生效，grants 保留', () => {
  withHome((home) => {
    writeOverride(legacyMachineOverridePath(home), {
      config: {
        destructive_mode: 'bypass',
        destructive_mode_until: 0,
        destructive_grants: { 'db-ddl': 'allow' },
      },
    });
    const merged = applyMachineOverride(BASE, home);
    // mode 的唯一真源是真源自身：旧文件里那份永久 bypass 不再能盖住它。
    assert.equal(merged.config.destructive_mode, 'enforce');
    assert.equal(effectiveDestructiveMode(merged.config, {}), 'enforce');
    // 机器级事实仍然继承，升级不丢授权。
    assert.equal(merged.config.destructive_grants['db-ddl'], 'allow');
    assert.ok(samePathSet(merged.config.protected_worktrees, ['/srv/a', '/srv/b']));
  });
});

test('新 override 存在时优先，旧文件的 grants 不再参与', () => {
  withHome((home) => {
    writeOverride(legacyMachineOverridePath(home), { config: { destructive_grants: { 'db-ddl': 'allow' } } });
    writeOverride(machineGateConfigPath(home), { config: { destructive_grants: { 'git-force-push': 'deny' } } });
    const merged = applyMachineOverride(BASE, home);
    assert.equal(merged.config.destructive_grants['git-force-push'], 'deny');
    assert.equal(merged.config.destructive_grants['db-ddl'], 'deny', '旧文件的 grant 不应回灌');
  });
});

test('新 override 里手写的 destructive_mode 同样不生效', () => {
  withHome((home) => {
    writeOverride(machineGateConfigPath(home), {
      config: { destructive_mode: 'bypass', destructive_mode_until: 0 },
    });
    const merged = applyMachineOverride(BASE, home);
    assert.equal(merged.config.destructive_mode, 'enforce');
    assert.equal(effectiveDestructiveMode(merged.config, {}), 'enforce');
  });
});

test('override 里的受保护工作区仍被合并，红线不因路径迁移丢失', () => {
  withHome((home) => {
    writeOverride(machineGateConfigPath(home), { config: { protected_worktrees: ['/srv/c'] } });
    const merged = applyMachineOverride(BASE, home);
    assert.ok(merged.config.protected_worktrees.some((p) => samePath(p, '/srv/c')));
    assert.ok(merged.config.protected_worktrees.some((p) => samePath(p, '/srv/a')));
  });
});

test('doctor 把旧 override 报成可删除的遗留文件，不是第二真源', () => {
  withHome((home) => {
    writeOverride(legacyMachineOverridePath(home), { config: { destructive_mode: 'bypass' } });
    const legacy = detectLegacyGates({ home });
    assert.equal(legacy.legacyOverride, legacyMachineOverridePath(home));

    const findings = reportLegacyGates(home);
    const finding = findings.find((f) => f.code === 'LEGACY_OVERRIDE_FILE');
    assert.ok(finding, '应报 LEGACY_OVERRIDE_FILE');
    assert.equal(finding.level, 'info');
    assert.match(finding.command, /rm -f |Remove-Item /);
    assert.equal(findings.some((f) => f.code === 'LEGACY_POLICY_SOURCE'), false);
  });
});

test('没有旧 override 时不报 LEGACY_OVERRIDE_FILE', () => {
  withHome((home) => {
    const findings = reportLegacyGates(home);
    assert.equal(findings.some((f) => f.code === 'LEGACY_OVERRIDE_FILE'), false);
  });
});
