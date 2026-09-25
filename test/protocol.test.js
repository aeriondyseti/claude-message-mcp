import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildUserFrame, parseInboundFrame, keyHashForPipe, pipePathForName, isLocalPipePath } from '../src/protocol.js';

test('key hash matches Claude Code (sha256 of the lowercased pipe path)', () => {
  // Observed on disk: 34500.1be86cb4….key for \\.\pipe\LOCAL\cc-msg-4e638189…
  assert.equal(
    keyHashForPipe('\\\\.\\pipe\\LOCAL\\cc-msg-4e6381898141de892cf77c77f76b23d1'),
    '1be86cb469a3db1f0dacd95f00e6d6f070460aa19ee4a14deb69f15d38d3397a',
  );
});

test('pipe path is deterministic per name, case-insensitive, and local', () => {
  assert.equal(pipePathForName('Codex'), pipePathForName('codex'));
  assert.notEqual(pipePathForName('codex'), pipePathForName('gemini'));
  assert.ok(isLocalPipePath(pipePathForName('codex')));
  assert.ok(!isLocalPipePath('\\\\server\\pipe\\x'));
  assert.ok(!isLocalPipePath('\\\\.\\pipe\\LOCAL\\..\\x'));
});

test('parses a frame captured from Claude Code SendMessage', () => {
  const frame = {
    msgV: 1, msg_id: '4c74ab33-a98d-4ae5-bc70-14015d78fdfc', type: 'user',
    message: { role: 'user', content: '<cross-session-message from="uds:\\\\.\\pipe\\LOCAL\\cc-msg-4e6381898141de892cf77c77f76b23d1" from-name="mcp server sendmessage integration" from-mode="bypass">\nProbe message.\nSecond line.\n</cross-session-message>' },
    priority: 'next', from: 'uds:\\\\.\\pipe\\LOCAL\\cc-msg-4e6381898141de892cf77c77f76b23d1',
  };
  assert.deepEqual(parseInboundFrame(frame), {
    kind: 'message',
    msg_id: '4c74ab33-a98d-4ae5-bc70-14015d78fdfc',
    from: 'uds:\\\\.\\pipe\\LOCAL\\cc-msg-4e6381898141de892cf77c77f76b23d1',
    from_name: 'mcp server sendmessage integration',
    from_session: null,
    from_mode: 'bypass',
    text: 'Probe message.\nSecond line.',
  });
});

test('built frames round-trip and strip attribute-breaking characters', () => {
  const frame = buildUserFrame({ fromAddress: 'uds:\\\\.\\pipe\\LOCAL\\cc-msg-x', fromName: 'co"dex<>', text: 'hi\nthere' });
  assert.equal(frame.type, 'user');
  assert.equal(frame.priority, 'next');
  const parsed = parseInboundFrame(JSON.parse(JSON.stringify(frame)));
  assert.equal(parsed.from_name, 'codex');
  assert.equal(parsed.text, 'hi\nthere');
  assert.equal(parsed.from_mode, null);
});

test('unknown frames are kept as control notices', () => {
  const parsed = parseInboundFrame({ type: 'control', action: 'receipt', msg_id: 'abc' });
  assert.equal(parsed.kind, 'control');
  assert.equal(parsed.raw.action, 'receipt');
});
