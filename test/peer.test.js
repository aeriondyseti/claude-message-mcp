// Peer-to-peer integration over real named pipes, against an isolated temp registry. Claude Code keys
// session records by pid, so each remote peer runs as its own `daemon` child process.
import { test, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cmm-test-'));
process.env.CLAUDE_CONFIG_DIR = path.join(tmp, 'claude');
process.env.CLAUDE_MESSAGE_MCP_HOME = path.join(tmp, 'state');
fs.mkdirSync(process.env.CLAUDE_CONFIG_DIR, { recursive: true });
const { Peer } = await import('../src/peer.js');
const { Inbox } = await import('../src/inbox.js');

const CLI = new URL('../src/cli.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const uniq = (s) => `${s}-${randomBytes(3).toString('hex')}`;
const cleanups = [];
const until = async (cond, ms = 15_000) => {
  const end = Date.now() + ms;
  while (!(await cond())) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 100));
  }
};

async function local(opts) {
  const p = await new Peer(opts).start();
  cleanups.push(() => p.stop());
  return p;
}

/** A peer in its own process. Returns its name and a reader for its (shared, on-disk) inbox. */
async function daemon(name, args = []) {
  const child = spawn(process.execPath, [CLI, 'daemon', '--name', name, ...args], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  const exited = new Promise((r) => child.once('exit', r));
  const stop = () => { child.kill(); return exited; };
  cleanups.push(stop);
  await until(() => /registered at|running as proxy/.test(stderr));
  const probe = new Peer({ name }); // not started: used only to locate the shared state directory
  return { name, stop, inbox: new Inbox(probe.dir), address: probe.address, stderr: () => stderr };
}

afterEach(async () => { while (cleanups.length) await cleanups.pop()(); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('peers discover and message each other; replies go to the from address', async () => {
  const b = await daemon(uniq('beta'), ['--mode', 'bypass']);
  const a = await local({ name: uniq('alpha') });
  assert.equal(a.role, 'owner');

  const listed = await a.listAgents();
  assert.deepEqual(listed.map((p) => p.name), [b.name]);
  assert.equal(listed[0].external, true);

  const sent = await a.send(b.name, 'hello beta');
  assert.equal(sent.to.name, b.name);
  await b.inbox.waitForPending(5000);
  const [msg] = b.inbox.pending({ consume: true });
  assert.equal(msg.text, 'hello beta');
  assert.equal(msg.from_name, a.name);
  assert.equal(msg.from, a.address);
});

test('connections without the published token are rejected', async () => {
  const c = await local({ name: uniq('gamma') });
  await new Promise((resolve) => {
    const sock = net.connect(c.pipePath, () => {
      sock.write(`${JSON.stringify({ type: 'auth', token: '0'.repeat(32) })}\n${JSON.stringify({ type: 'user', message: { role: 'user', content: 'x' } })}\n`);
    });
    sock.on('error', () => {});
    sock.on('close', resolve);
  });
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(c.inbox.readAll().length, 0);
});

test('a second instance with the same name proxies, then takes over when the owner stops', async () => {
  const name = uniq('delta');
  const owner = await daemon(name);
  const other = await daemon(uniq('epsilon'));
  const proxy = await local({ name });
  assert.equal(proxy.role, 'proxy');

  await proxy.send(other.name, 'sent via proxy');
  await other.inbox.waitForPending(5000);
  assert.equal(other.inbox.pending({ consume: true })[0].from, owner.address); // proxies use the owner's address

  await owner.stop();
  await until(() => proxy.role === 'owner');
  assert.ok((await proxy.listAgents()).some((p) => p.name === other.name));
});

test('messages to a proxied name land in the shared inbox', async () => {
  const name = uniq('kappa');
  await daemon(name);
  const proxy = await local({ name }); // proxies never register, so a second local peer can own a name
  const sender = await local({ name: uniq('lambda') });
  assert.equal(proxy.role, 'proxy');
  await sender.send(name, 'to the name');
  await proxy.inbox.waitForPending(5000);
  assert.equal(proxy.inbox.pending({ consume: true })[0].text, 'to the name');
});

test('wake command runs once per burst with the messages on stdin', async () => {
  const out = path.join(tmp, 'wake-out.jsonl');
  const script = path.join(tmp, 'wake.cjs');
  fs.writeFileSync(script, `let s='';process.stdin.on('data',d=>s+=d).on('end',()=>require('fs').appendFileSync(${JSON.stringify(out)},JSON.stringify({prompt:process.env.CMM_PROMPT,messages:JSON.parse(s).length})+'\\n'))`);
  const sleeper = await daemon(uniq('zeta'), ['--on-message', `node "${script}"`]);
  const sender = await local({ name: uniq('eta') });

  await sender.send(sleeper.name, 'one');
  await sender.send(sleeper.name, 'two');
  await until(() => fs.existsSync(out));
  await new Promise((r) => setTimeout(r, 2500)); // would expose a duplicate wake
  const runs = fs.readFileSync(out, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(runs.length, 1);
  assert.equal(runs[0].messages, 2);
  assert.match(runs[0].prompt, /check_messages/);
});

test('no wake while an agent is blocked in wait_for_messages', async () => {
  const out = path.join(tmp, 'wake-out-2.txt');
  const script = path.join(tmp, 'wake2.cjs');
  fs.writeFileSync(script, `require('fs').writeFileSync(${JSON.stringify(out)},'woke')`);
  const waiter = await daemon(uniq('theta'), ['--on-message', `node "${script}"`]);
  const sender = await local({ name: uniq('iota') });
  const waiting = waiter.inbox.waitForPending(10_000);
  await new Promise((r) => setTimeout(r, 700)); // let the waiting heartbeat land
  await sender.send(waiter.name, 'direct');
  await waiting;
  waiter.inbox.pending({ consume: true });
  await new Promise((r) => setTimeout(r, 2500));
  assert.equal(fs.existsSync(out), false);
});
