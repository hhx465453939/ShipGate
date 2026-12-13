import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

/**
 * The dsh adapter injects its per-turn reminder through `agent.inject`/`agent.steer`.
 * dsh accepts ANY object there without throwing and validates identity only when
 * the session log is read back, so a message without a session-format-v4 `id` is
 * persisted happily and then fails the whole session at load time
 * ("session event at seq N lacks an identified message").
 *
 * These tests execute the shipped factory itself instead of restating its shape,
 * so the assertion goes red if the field name drifts back.
 * CHG-20261213-dsh-gate-message-identity.
 */

const ADAPTER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'gates', 'dsh', 'index.js');

async function loadMessageCandidates() {
  const source = fs.readFileSync(ADAPTER, 'utf8');
  const identity = source.match(/let messageSeq = 0;[\s\S]*?const newMessageId = [^\n]+\n/);
  const factory = source.match(/const messageCandidates = \(text\) => \{[\s\S]*?\n\};/);
  assert.ok(identity, 'adapter must declare messageSeq and newMessageId');
  assert.ok(factory, 'adapter must declare messageCandidates as a block-bodied factory');
  const module = `${identity[0]}\n${factory[0]}\nexport default messageCandidates;\n`;
  const url = `data:text/javascript;base64,${Buffer.from(module).toString('base64')}`;
  return (await import(url)).default;
}

test('dsh 注入消息的首选候选携带 session format v4 的 id', async () => {
  const messageCandidates = await loadMessageCandidates();
  const primary = messageCandidates('测试提醒')[0];

  assert.equal(typeof primary.id, 'string', 'id 必须是字符串（MessageBase.id）');
  assert.ok(primary.id.length > 0, 'id 不能为空');
  assert.equal(primary.role, 'user');
  assert.ok(Array.isArray(primary.content), 'content 必须是数组');
  assert.equal(typeof primary.source?.kind, 'string', 'source.kind 必须是字符串');
  assert.ok(primary.source.kind.length > 0, 'source.kind 不能为空');
  assert.equal(Object.hasOwn(primary, 'messageId'), false, '首选候选不得使用已退役的 messageId');
});

test('pre-v4 形状只作兼容候选，且与首选共享同一个 id', async () => {
  const messageCandidates = await loadMessageCandidates();
  const candidates = messageCandidates('测试提醒');
  const [primary, compatibility] = candidates;

  assert.equal(candidates.length, 3, '候选数量保持三条');
  assert.equal(compatibility.messageId, primary.id, '兼容候选应复用首选的 id 值');
  assert.equal(Object.hasOwn(compatibility, 'id'), false, '兼容候选保持 pre-v4 形状，不应同时带 id');
});
