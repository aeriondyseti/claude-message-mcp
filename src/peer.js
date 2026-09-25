// One external agent's presence on the Claude Code peer network.
//
// The peer *name* is the durable identity: its pipe path is derived from the name, so exactly one
// process (the owner) can listen and register at a time. Other instances with the same name run as
// proxies: they send under the owner's address and read the shared inbox, and take over if the owner exits.
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { assertSupportedPlatform, processStartTimes } from './platform.js';
import { Registration, resolvePeer, listPeers, readPeerToken } from './registry.js';
import { Inbox } from './inbox.js';
import {
  pipePathForName, addressForPipe, buildAuthLine, buildUserFrame, parseInboundFrame, tokensEqual,
  MAX_LINE_BYTES, MAX_MESSAGE_CHARS,
} from './protocol.js';

const FIRST_LINE_DEADLINE_MS = 30_000;
const TAKEOVER_INTERVAL_MS = 5_000;
const WAKE_DEBOUNCE_MS = 1_500;

export function stateRoot() {
  return process.env.CLAUDE_MESSAGE_MCP_HOME || path.join(os.homedir(), '.claude-message-mcp');
}

export class Peer {
  /**
   * @param {object} o
   * @param {string} o.name          name other sessions address this peer by
   * @param {string} [o.cwd]         working directory shown in listings
   * @param {string} [o.fromMode]    permission class asserted to receivers ("bypass" or undefined)
   * @param {string} [o.onMessage]   shell command run (owner only) when messages arrive and no one is waiting
   * @param {number} [o.maxWakesPerHour]
   * @param {(s: string) => void} [o.log]
   */
  constructor({ name, cwd = process.cwd(), fromMode, onMessage, maxWakesPerHour = 30, log = () => {} }) {
    assertSupportedPlatform();
    if (!name || /[\r\n"<>]/.test(name) || name.length > 80) throw new Error(`invalid peer name: ${JSON.stringify(name)}`);
    this.name = name;
    this.cwd = cwd;
    this.fromMode = fromMode;
    this.onMessage = onMessage;
    this.maxWakesPerHour = maxWakesPerHour;
    this.log = log;
    this.pipePath = pipePathForName(name);
    this.address = addressForPipe(this.pipePath);
    const slug = `${name.replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 40)}-${createHash('sha256').update(name.toLowerCase()).digest('hex').slice(0, 8)}`;
    this.dir = path.join(stateRoot(), 'peers', slug);
    fs.mkdirSync(this.dir, { recursive: true });
    this.inbox = new Inbox(this.dir);
    this.sessionId = this.#stableSessionId();
    this.role = 'starting';
    this.server = undefined;
    this.registration = undefined;
    this.takeoverTimer = undefined;
    this.wake = { timer: undefined, child: undefined, rerun: false, history: [] };
  }

  #stableSessionId() {
    const file = path.join(this.dir, 'identity.json');
    try { return JSON.parse(fs.readFileSync(file, 'utf8')).sessionId; } catch { /* first run */ }
    const sessionId = randomUUID();
    fs.writeFileSync(file, JSON.stringify({ name: this.name, sessionId }));
    return sessionId;
  }

  async start() {
    await this.#tryBecomeOwner();
    if (this.role !== 'owner') {
      this.log(`peer "${this.name}" is owned by another process; running as proxy`);
      this.takeoverTimer = setInterval(() => { this.#tryBecomeOwner().catch(() => {}); }, TAKEOVER_INTERVAL_MS);
      this.takeoverTimer.unref();
    }
    return this;
  }

  #tryBecomeOwner() {
    if (this.role === 'owner') return Promise.resolve();
    return new Promise((resolve) => {
      const server = net.createServer((sock) => this.#handleConnection(sock));
      server.once('error', (e) => {
        if (e.code !== 'EADDRINUSE') this.log(`pipe listen failed: ${e.message}`);
        this.role = 'proxy';
        resolve();
      });
      server.listen(this.pipePath, async () => {
        try {
          const starts = await processStartTimes([process.pid]);
          const procStartFt = starts.get(process.pid);
          if (!procStartFt) throw new Error('could not read this process start time');
          this.registration = new Registration({
            name: this.name, sessionId: this.sessionId, pipePath: this.pipePath, procStartFt, cwd: this.cwd,
          });
          this.registration.publish();
          this.server = server;
          this.role = 'owner';
          clearInterval(this.takeoverTimer);
          this.log(`peer "${this.name}" registered at ${this.address}`);
          if (this.inbox.pending().length) this.#scheduleWake();
        } catch (e) {
          this.log(`registration failed: ${e.message}`);
          server.close();
          this.role = 'proxy';
        }
        resolve();
      });
    });
  }

  #handleConnection(sock) {
    let buf = Buffer.alloc(0);
    let authed = false;
    const deadline = setTimeout(() => sock.destroy(), FIRST_LINE_DEADLINE_MS);
    sock.on('error', () => {});
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (buf.length > MAX_LINE_BYTES) { sock.destroy(); return; }
      let i;
      while ((i = buf.indexOf(0x0a)) >= 0) {
        const line = buf.subarray(0, i).toString('utf8');
        buf = buf.subarray(i + 1);
        let frame;
        try { frame = JSON.parse(line); } catch { sock.destroy(); return; }
        if (!authed) {
          clearTimeout(deadline);
          if (frame?.type !== 'auth' || !tokensEqual(frame.token, this.registration?.peerToken)) {
            this.log('rejected connection with a missing or invalid auth line');
            sock.destroy();
            return;
          }
          authed = true;
          continue;
        }
        this.#accept(frame);
      }
    });
    sock.on('end', () => { clearTimeout(deadline); sock.end(); });
  }

  #accept(frame) {
    const entry = parseInboundFrame(frame);
    if (this.inbox.readAll().some((e) => e.msg_id === entry.msg_id)) return; // duplicate delivery
    const saved = this.inbox.append(entry);
    this.log(`received ${saved.kind} #${saved.seq}${saved.from_name ? ` from ${saved.from_name}` : ''}`);
    if (saved.kind === 'message') this.#scheduleWake();
  }

  // ---- wake hook: the only way to start inference in an idle, non-Claude agent -----------------

  #scheduleWake() {
    if (!this.onMessage || this.role !== 'owner') return;
    clearTimeout(this.wake.timer);
    this.wake.timer = setTimeout(() => this.#runWake(), WAKE_DEBOUNCE_MS); // batch bursts into one wake
  }

  #runWake() {
    const pending = this.inbox.pending().filter((e) => e.kind === 'message');
    if (pending.length === 0) return;
    if (this.inbox.hasActiveWaiter()) return; // an agent is mid-turn in wait_for_messages; it will get them
    if (this.wake.child) { this.wake.rerun = true; return; }
    const now = Date.now();
    this.wake.history = this.wake.history.filter((t) => now - t < 3_600_000);
    if (this.wake.history.length >= this.maxWakesPerHour) {
      this.log(`wake suppressed: ${this.maxWakesPerHour} wakes in the last hour`);
      return;
    }
    this.wake.history.push(now);
    const senders = [...new Set(pending.map((e) => e.from_name ?? e.from))].join(', ');
    const prompt = `You have ${pending.length} new message(s) from other agents (${senders}) in your Claude Code peer inbox. `
      + 'Call the check_messages tool to read them, then reply with send_message if a reply is warranted.';
    const logFile = fs.openSync(path.join(this.dir, 'wake.log'), 'a');
    fs.writeSync(logFile, `\n--- ${new Date().toISOString()} wake for ${pending.length} message(s)\n`);
    const child = spawn(this.onMessage, {
      shell: true,
      cwd: this.cwd,
      windowsHide: true,
      stdio: ['pipe', logFile, logFile],
      env: {
        ...process.env,
        CMM_PEER_NAME: this.name,
        CMM_PROMPT: prompt,
        CMM_MESSAGE_COUNT: String(pending.length),
        CMM_FROM: pending[pending.length - 1].from ?? '',
        CMM_FROM_NAME: pending[pending.length - 1].from_name ?? '',
      },
    });
    child.stdin.end(JSON.stringify(pending));
    this.wake.child = child;
    this.registration?.setStatus('busy');
    child.on('exit', (code) => {
      fs.closeSync(logFile);
      this.log(`wake command exited with ${code}`);
      this.wake.child = undefined;
      this.registration?.setStatus('idle');
      if (this.wake.rerun || this.inbox.pending().some((e) => e.kind === 'message' && e.seq > pending[pending.length - 1].seq)) {
        this.wake.rerun = false;
        this.#scheduleWake();
      }
    });
    child.on('error', (e) => this.log(`wake command failed to start: ${e.message}`));
  }

  // ---- outbound -------------------------------------------------------------------------------

  async listAgents() {
    return listPeers({ excludePipe: this.pipePath });
  }

  async send(to, text) {
    if (typeof text !== 'string' || !text.trim()) throw new Error('message must be non-empty text');
    if (text.length > MAX_MESSAGE_CHARS) throw new Error(`message is ${text.length} chars; the limit is ${MAX_MESSAGE_CHARS}`);
    if (this.role !== 'owner' && !(await this.#ownerAlive())) {
      throw new Error(`peer "${this.name}" has no live inbox, so replies could not reach it; refusing to send.`);
    }
    const peer = await resolvePeer(to, { excludePipe: this.pipePath });
    const token = await readPeerToken(peer.pipe);
    const frame = buildUserFrame({ fromAddress: this.address, fromName: this.name, fromMode: this.fromMode, text });
    await new Promise((resolve, reject) => {
      const sock = net.connect(peer.pipe);
      let failed = false;
      sock.setTimeout(5000, () => { failed = true; sock.destroy(new Error(`timed out sending to ${peer.name ?? peer.address}`)); });
      sock.on('error', (e) => { failed = true; reject(e); });
      sock.on('connect', () => sock.end(`${buildAuthLine(token)}\n${JSON.stringify(frame)}\n`));
      sock.on('close', () => { if (!failed) resolve(); });
    });
    return { msg_id: frame.msg_id, to: { name: peer.name, ref: peer.ref, address: peer.address } };
  }

  async #ownerAlive() {
    const peers = await listPeers();
    return peers.some((p) => p.pipe.toLowerCase() === this.pipePath.toLowerCase());
  }

  status() {
    return {
      name: this.name,
      address: this.address,
      role: this.role,
      session_id: this.sessionId,
      from_mode: this.fromMode ?? null,
      wake_command: this.onMessage ? (this.role === 'owner' ? 'armed' : 'owned by another process') : 'none',
      unread: this.inbox.pending().filter((e) => e.kind === 'message').length,
      state_dir: this.dir,
    };
  }

  stop() {
    clearInterval(this.takeoverTimer);
    clearTimeout(this.wake.timer);
    this.registration?.unpublish();
    this.server?.close();
    this.role = 'stopped';
  }
}
