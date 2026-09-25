// Claude Code's on-disk peer registry: `<sessions>/<pid>.json` records plus `<pid>.<hash>.key` auth keys.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { sessionsDir, pidDomain, isPidAlive, processStartTimes } from './platform.js';
import { keyHashForPipe, isLocalPipePath, addressForPipe, pipeFromAddress } from './protocol.js';

// Claude Code gates features on the recorded version; advertise the version this adapter was qualified on.
export const QUALIFIED_CLAUDE_VERSION = '2.1.282';

function writeFileAtomic(file, data, mode = 0o600) {
  const tmp = `${file}.tmp.${randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmp, data, { mode });
  fs.renameSync(tmp, file);
}

export class Registration {
  constructor({ name, sessionId, pipePath, procStartFt, cwd }) {
    this.dir = sessionsDir();
    this.name = name;
    this.sessionId = sessionId;
    this.pipePath = pipePath;
    this.procStartFt = procStartFt;
    this.cwd = cwd;
    this.peerToken = randomBytes(16).toString('hex');
    this.recordFile = path.join(this.dir, `${process.pid}.json`);
    this.keyFile = path.join(this.dir, `${process.pid}.${keyHashForPipe(pipePath)}.key`);
    this.startedAt = Date.now();
    this.status = 'idle';
  }

  publish() {
    // Claude Code keys session records by pid, so a process can own only one peer registration.
    if (Registration.active && Registration.active !== this) {
      throw new Error(`this process already registered peer "${Registration.active.name}"; run one peer per process`);
    }
    Registration.active = this;
    fs.mkdirSync(this.dir, { recursive: true });
    // Key first: a record whose inbox has no key is an "unvouched pipe" and senders refuse it.
    writeFileAtomic(this.keyFile, JSON.stringify({ peerToken: this.peerToken, procStartFt: this.procStartFt, pidDomain: pidDomain() }));
    this.writeRecord();
  }

  writeRecord() {
    const now = Date.now();
    writeFileAtomic(this.recordFile, JSON.stringify({
      pid: process.pid,
      sessionId: this.sessionId,
      cwd: this.cwd,
      startedAt: this.startedAt,
      procStart: this.procStartFt,
      version: QUALIFIED_CLAUDE_VERSION,
      peerProtocol: 1,
      peerFeatures: [],
      kind: 'interactive',
      entrypoint: 'cli',
      pidDomain: pidDomain(),
      messagingSocketPath: this.pipePath,
      name: this.name,
      nameSource: 'user',
      nameSince: this.startedAt,
      status: this.status,
      updatedAt: now,
      statusUpdatedAt: now,
      externalPeer: 'claude-message-mcp',
    }));
  }

  setStatus(status) {
    if (status === this.status) return;
    this.status = status;
    try { this.writeRecord(); } catch { /* best effort; listing shows a stale status */ }
  }

  unpublish() {
    if (Registration.active === this) Registration.active = undefined;
    for (const f of [this.recordFile, this.keyFile]) {
      try { fs.unlinkSync(f); } catch { /* already gone */ }
    }
  }
}

/** Live peers, mirroring the checks Claude Code applies before listing or sending. */
export async function listPeers({ excludePipe } = {}) {
  const dir = sessionsDir();
  let files;
  try { files = await fsp.readdir(dir); } catch { return []; }
  const records = [];
  for (const f of files) {
    if (!/^\d+\.json$/.test(f)) continue;
    try {
      const r = JSON.parse(await fsp.readFile(path.join(dir, f), 'utf8'));
      if (r.pid !== Number(f.slice(0, -5))) continue;
      if (!r.messagingSocketPath || !isLocalPipePath(r.messagingSocketPath)) continue;
      if (r.pidDomain && r.pidDomain !== pidDomain()) continue;
      if (r.spare || r.parkedJobId) continue; // warm spares and terminals attached to a bg job are not addressable peers
      if (excludePipe && r.messagingSocketPath.toLowerCase() === excludePipe.toLowerCase()) continue;
      if (!isPidAlive(r.pid)) continue;
      records.push(r);
    } catch { /* torn or foreign record */ }
  }
  const starts = await processStartTimes(records.map((r) => r.pid));
  return records
    .filter((r) => {
      const expected = r.procStartFt ?? r.procStart;
      return expected === undefined || starts.get(r.pid) === String(expected); // drop recycled pids
    })
    .map((r) => ({
      name: r.name ?? null,
      ref: typeof r.sessionId === 'string' ? r.sessionId.replace(/-/g, '').slice(0, 6) : String(r.pid),
      address: addressForPipe(r.messagingSocketPath),
      pipe: r.messagingSocketPath,
      session_id: r.sessionId ?? null,
      kind: r.kind ?? null,
      status: r.status ?? null,
      cwd: r.cwd ?? null,
      started_at: r.startedAt ? new Date(r.startedAt).toISOString() : null,
      external: r.externalPeer === 'claude-message-mcp',
    }))
    .sort((a, b) => (b.started_at ?? '').localeCompare(a.started_at ?? ''));
}

/** Resolve `to` (name, `name [ref]`, ref, session id, or `uds:` address) to exactly one live peer. */
export async function resolvePeer(to, { excludePipe } = {}) {
  const peers = await listPeers({ excludePipe });
  const target = to.trim();
  const directPipe = pipeFromAddress(target);
  if (directPipe) {
    const hit = peers.find((p) => p.pipe.toLowerCase() === directPipe.toLowerCase());
    if (!hit) throw new Error(`No live session has registered an inbox at ${target}.`);
    return hit;
  }
  const withRef = /^(.*?)\s*\[([0-9a-f]{6})\]$/i.exec(target);
  const [name, ref] = withRef ? [withRef[1], withRef[2].toLowerCase()] : [target, null];
  let hits = peers.filter((p) => p.name && p.name.toLowerCase() === name.toLowerCase());
  if (ref) hits = hits.filter((p) => p.ref === ref);
  if (hits.length === 0 && !ref) hits = peers.filter((p) => p.ref === name.toLowerCase() || p.session_id === name);
  if (hits.length === 1) return hits[0];
  if (hits.length === 0) throw new Error(`No live peer named "${target}". Call list_agents to see who is reachable.`);
  throw new Error(`"${target}" is ambiguous; address one of: ${hits.map((p) => `${p.name} [${p.ref}]`).join(', ')}`);
}

/** The auth token a sender must present to `pipe`: the peerToken in its owner's key file. */
export async function readPeerToken(pipe) {
  const dir = sessionsDir();
  const suffix = `.${keyHashForPipe(pipe)}.key`;
  const files = (await fsp.readdir(dir)).filter((f) => f.endsWith(suffix) && isPidAlive(Number(f.split('.')[0])));
  for (const f of files) {
    try {
      const { peerToken } = JSON.parse(await fsp.readFile(path.join(dir, f), 'utf8'));
      if (/^[0-9a-f]{32}$/.test(peerToken)) return peerToken;
    } catch { /* try the next one */ }
  }
  throw new Error(`No auth key is published for ${pipe}; refusing to send to an unvouched pipe.`);
}
