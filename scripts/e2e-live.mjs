// Live check against real Claude Code sessions: acts as a non-Claude MCP client of `claude-message-mcp serve`.
// usage: node scripts/e2e-live.mjs <peer name> <claude session name> [wait seconds]
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const [name = 'e2e-agent', target, waitSeconds = '240'] = process.argv.slice(2);
const cli = new URL('../src/cli.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const client = new Client({ name: 'e2e-live', version: '0.0.0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, 'serve', '--name', name, '--mode', 'bypass'], stderr: 'inherit' }));
const call = async (tool, args = {}) => {
  const r = await client.callTool({ name: tool, arguments: args }, undefined, { timeout: (Number(waitSeconds) + 30) * 1000 });
  console.log(`\n## ${tool}`, JSON.stringify(r.structuredContent ?? r.content, null, 2));
  return r;
};

console.log('tools:', (await client.listTools()).tools.map((t) => t.name).join(', '));
await call('whoami');
await call('list_agents');
if (target) {
  await call('send_message', { to: target, message: `E2E from ${name}: please reply to me with SendMessage containing the word ACK-E2E.` });
  await call('wait_for_messages', { timeout_seconds: Number(waitSeconds) });
}
await client.close();
