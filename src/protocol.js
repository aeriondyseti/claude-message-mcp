// Wire-level details of Claude Code's cross-session messaging, as observed on Claude Code 2.1.282
// (native Windows). Everything version-sensitive lives here.
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';

export const MESSAGE_TAG = 'cross-session-message';
export const MSG_VERSION = 1;
// Claude Code refuses same-machine messages past ~1M serialized chars; stay under it.
export const MAX_MESSAGE_CHARS = 900_000;
export const MAX_LINE_BYTES = 2 * 1024 * 1024;

/** Deterministic pipe path for a peer name, so only one process can own a name at a time. */
export function pipePathForName(name) {
  const digest = createHash('sha256').update(`claude-message-mcp:${name.toLowerCase()}`).digest('hex');
  return `\\\\.\\pipe\\LOCAL\\cc-msg-${digest.slice(0, 32)}`;
}

/** Key files are named `<pid>.<sha256(lowercased canonical pipe path)>.key`. */
export function keyHashForPipe(pipePath) {
  return createHash('sha256').update(pipePath.toLowerCase()).digest('hex');
}

export function addressForPipe(pipePath) {
  return `uds:${pipePath}`;
}

export function pipeFromAddress(address) {
  return address.startsWith('uds:') ? address.slice(4) : undefined;
}

/** Only local pipes: `\\.\pipe\<name>` with no remote host and no path traversal. */
export function isLocalPipePath(p) {
  return typeof p === 'string' && /^\\\\\.\\pipe\\(LOCAL\\)?[A-Za-z0-9._-]+$/i.test(p) && !/[. ]$/.test(p);
}

function attr(value) {
  return String(value).replace(/["<>]/g, '');
}

export function buildAuthLine(token) {
  return JSON.stringify({ type: 'auth', token });
}

/**
 * The frame Claude Code's SendMessage writes after the auth line. `fromMode` asserts the sender's
 * permission class; only "bypass" is meaningful, and receivers use it to decide delivery vs. hold.
 */
export function buildUserFrame({ fromAddress, fromName, fromMode, text }) {
  const attrs = [`from="${attr(fromAddress)}"`];
  if (fromName) attrs.push(`from-name="${attr(fromName)}"`);
  if (fromMode) attrs.push(`from-mode="${attr(fromMode)}"`);
  return {
    msgV: MSG_VERSION,
    msg_id: randomUUID(),
    type: 'user',
    message: { role: 'user', content: `<${MESSAGE_TAG} ${attrs.join(' ')}>\n${text}\n</${MESSAGE_TAG}>` },
    priority: 'next',
    from: fromAddress,
  };
}

const WRAPPED = new RegExp(`^<${MESSAGE_TAG}((?:\\s+[\\w-]+="[^"]*")*)\\s*>\\n?([\\s\\S]*?)\\n?</${MESSAGE_TAG}>\\s*$`);

/** Turn an inbound frame into an inbox entry. Unknown frame types are kept raw, never dropped. */
export function parseInboundFrame(frame) {
  if (frame?.type === 'user') {
    const content = typeof frame.message?.content === 'string'
      ? frame.message.content
      : Array.isArray(frame.message?.content)
        ? frame.message.content.filter((b) => b?.type === 'text').map((b) => b.text).join('\n')
        : '';
    const m = WRAPPED.exec(content);
    const attrs = {};
    if (m) for (const [, k, v] of m[1].matchAll(/([\w-]+)="([^"]*)"/g)) attrs[k] = v;
    return {
      kind: 'message',
      msg_id: typeof frame.msg_id === 'string' ? frame.msg_id : randomUUID(),
      from: attrs.from ?? (typeof frame.from === 'string' ? frame.from : null),
      from_name: attrs['from-name'] ?? null,
      from_session: attrs['from-session'] ?? null,
      from_mode: attrs['from-mode'] ?? null,
      text: m ? m[2] : content,
    };
  }
  return { kind: 'control', msg_id: typeof frame?.msg_id === 'string' ? frame.msg_id : randomUUID(), raw: frame };
}

export function tokensEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
