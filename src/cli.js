#!/usr/bin/env node
// claude-message-mcp [serve|daemon] --name <peer name> [--mode bypass] [--on-message <shell command>] [--cwd <dir>]
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Peer } from './peer.js';
import { createMcpServer } from './mcp.js';

const { version } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    name: { type: 'string', default: process.env.CMM_NAME },
    mode: { type: 'string', default: process.env.CMM_MODE },
    'on-message': { type: 'string', default: process.env.CMM_ON_MESSAGE },
    'max-wakes-per-hour': { type: 'string', default: process.env.CMM_MAX_WAKES_PER_HOUR },
    cwd: { type: 'string', default: process.env.CMM_CWD },
    help: { type: 'boolean', short: 'h' },
  },
});
const command = positionals[0] ?? 'serve';

if (values.help || !['serve', 'daemon'].includes(command) || !values.name) {
  process.stderr.write(`usage: claude-message-mcp [serve|daemon] --name <peer name> [options]

  serve    (default) MCP server over stdio for a non-Claude agent
  daemon   hold the peer's inbox without an MCP client, so it stays reachable and can wake an agent

  --name <name>             name Claude Code sessions use to message this agent   (env CMM_NAME)
  --mode bypass             tell receivers this agent bypasses permission prompts (env CMM_MODE)
  --on-message <command>    shell command to run when messages arrive and no agent is waiting;
                            it gets $CMM_PROMPT and the messages as JSON on stdin   (env CMM_ON_MESSAGE)
  --max-wakes-per-hour <n>  cap on wake-command runs (default 30)
  --cwd <dir>               working directory shown to other sessions and used for the wake command
`);
  process.exit(values.help ? 0 : 2);
}
if (values.mode !== undefined && values.mode !== 'bypass') {
  process.stderr.write('--mode only accepts "bypass" (omit it for an agent that prompts for permissions)\n');
  process.exit(2);
}

const log = (s) => process.stderr.write(`[claude-message-mcp] ${s}\n`);
const peer = await new Peer({
  name: values.name,
  cwd: values.cwd ?? process.cwd(),
  fromMode: values.mode,
  onMessage: values['on-message'],
  maxWakesPerHour: values['max-wakes-per-hour'] ? Number(values['max-wakes-per-hour']) : undefined,
  log,
}).start();

let stopped = false;
const shutdown = () => {
  if (stopped) return;
  stopped = true;
  peer.stop();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('exit', () => { if (!stopped) peer.stop(); });

if (command === 'serve') {
  const server = createMcpServer(peer, { version });
  await server.connect(new StdioServerTransport());
  process.stdin.on('close', shutdown); // client went away: withdraw from the peer list
} else {
  log(`daemon running as ${peer.role} for "${peer.name}"; Ctrl+C to stop`);
}
