// Durable per-name inbox shared by every MCP instance using the same peer name.
// inbox.jsonl is append-only (written only by the pipe owner); `cursor` holds the last consumed seq.
import fs from 'node:fs';
import path from 'node:path';

export class Inbox {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'inbox.jsonl');
    this.cursorFile = path.join(dir, 'cursor');
    this.waitingDir = path.join(dir, 'waiting');
    fs.mkdirSync(this.waitingDir, { recursive: true });
    this.listeners = new Set();
    this.watcher = undefined;
  }

  readAll() {
    let text;
    try { text = fs.readFileSync(this.file, 'utf8'); } catch { return []; }
    const out = [];
    for (const line of text.split('\n')) {
      if (!line) continue;
      try { out.push(JSON.parse(line)); } catch { /* partial final line */ }
    }
    return out;
  }

  lastSeq() {
    const all = this.readAll();
    return all.length ? all[all.length - 1].seq : 0;
  }

  append(entry) {
    const seq = this.lastSeq() + 1;
    const record = { seq, received_at: new Date().toISOString(), ...entry };
    fs.appendFileSync(this.file, `${JSON.stringify(record)}\n`, { mode: 0o600 });
    this.notify();
    return record;
  }

  cursor() {
    try { return Number(fs.readFileSync(this.cursorFile, 'utf8')) || 0; } catch { return 0; }
  }

  /** Unconsumed entries; `consume` advances the shared cursor past what was returned. */
  pending({ consume = false, limit = 50 } = {}) {
    const cur = this.cursor();
    const entries = this.readAll().filter((e) => e.seq > cur).slice(0, limit);
    if (consume && entries.length) fs.writeFileSync(this.cursorFile, String(entries[entries.length - 1].seq));
    return entries;
  }

  recent(limit = 20) {
    return this.readAll().slice(-limit);
  }

  notify() {
    for (const fn of this.listeners) fn();
  }

  /** Resolve when unconsumed entries exist, or after `timeoutMs`. Watches the file so proxies wake too. */
  waitForPending(timeoutMs, signal) {
    if (this.pending().length) return Promise.resolve();
    return new Promise((resolve) => {
      const marker = path.join(this.waitingDir, String(process.pid));
      const done = () => {
        clearTimeout(timer);
        clearInterval(poll);
        this.listeners.delete(check);
        signal?.removeEventListener('abort', done);
        try { fs.unlinkSync(marker); } catch { /* ignore */ }
        resolve();
      };
      const check = () => { if (this.pending().length) done(); };
      const timer = setTimeout(done, timeoutMs);
      const poll = setInterval(() => {
        check();
        try { fs.writeFileSync(marker, String(Date.now())); } catch { /* ignore */ }
      }, 500);
      this.listeners.add(check);
      signal?.addEventListener('abort', done);
      try { fs.writeFileSync(marker, String(Date.now())); } catch { /* ignore */ }
    });
  }

  /** True when some live process is blocked in waitForPending (a heartbeat newer than 2s). */
  hasActiveWaiter() {
    let names;
    try { names = fs.readdirSync(this.waitingDir); } catch { return false; }
    const now = Date.now();
    return names.some((n) => {
      try { return now - Number(fs.readFileSync(path.join(this.waitingDir, n), 'utf8')) < 2000; } catch { return false; }
    });
  }
}
