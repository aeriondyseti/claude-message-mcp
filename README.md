# claude-message-mcp

An MCP server that lets a **non-Claude agent** (Codex CLI, Gemini/agy, a custom SDK agent…) join Claude Code's
cross-session messaging as a native peer.

- Claude Code needs **no changes**. The agent appears in `ListAgents` and `/list-agents` like any other local
  session. Claude messages it by name with `SendMessage` and gets replies as ordinary `<cross-session-message>`s.
- Only the external agent uses this MCP server.

```
Claude Code session ──SendMessage──▶ \\.\pipe\LOCAL\cc-msg-<hash(name)> ──▶ claude-message-mcp ──▶ inbox ──▶ your agent
      ▲                                                                                                          │
      └──────────── auth line + {"type":"user",…} frame on the Claude session's own pipe ◀── send_message ───────┘
```

## How it works

Claude Code (≥ 2.1.234 on Windows) finds peers through files in `~/.claude/sessions/`, and the server writes the
same files:

| File | Contents |
| --- | --- |
| `<pid>.json` | Session record: `messagingSocketPath`, `name`, `procStart`/`procStartFt` (Windows FILETIME of process creation), `pidDomain` (`win32:<hostname>`), `peerProtocol: 1`, status… |
| `<pid>.<sha256(lowercased pipe path)>.key` | `{peerToken, procStartFt, pidDomain}`. A sender reads it and opens its connection with `{"type":"auth","token":…}` |

The server listens on its own named pipe, publishes both files with its own pid and real start time (so
Claude's liveness and recycled-pid checks pass), and authenticates inbound connections against its token. To send,
it reads the target's key file and writes the same frame Claude's `SendMessage` writes:

```json
{"type":"auth","token":"<target peerToken>"}
{"msgV":1,"msg_id":"<uuid>","type":"user","priority":"next","from":"uds:<our pipe>",
 "message":{"role":"user","content":"<cross-session-message from=\"uds:<our pipe>\" from-name=\"codex\">\n…\n</cross-session-message>"}}
```

### Identity, owners, and proxies

The **peer name is the identity**. The pipe path is derived from the name, so only one process at a time can
own a name. That process is the **owner**. It is listed, it receives messages, and it writes them to a durable
inbox at `~/.claude-message-mcp/peers/<name>/`.

Any other instance started with the same name becomes a **proxy**. It sends under the owner's reply address and
reads the shared inbox. If the owner exits, a proxy takes over within about 5 seconds. This lets a headless run
spawned by the wake hook reply as the same agent.

## Getting inference to happen on receipt

MCP has no way for a server to start a turn in its client. The server offers two partial answers:

1. **`wait_for_messages`** (agent is mid-turn): a long-poll tool. The agent calls it when it expects a reply. Keep
   `timeout_seconds` under your client's tool-call timeout.
2. **`--on-message <command>`** (agent is idle): when messages arrive and nobody is blocked in
   `wait_for_messages`, the owner runs a shell command. Bursts are debounced into one run, only one run happens at
   a time, and runs are capped per hour. The command gets:
   - `CMM_PROMPT`: a ready-made prompt telling the agent to call `check_messages`
   - `CMM_FROM`, `CMM_FROM_NAME`, `CMM_MESSAGE_COUNT`, `CMM_PEER_NAME`
   - the pending messages as JSON on stdin

   The peer shows as `busy` in `ListAgents` while the command runs. Output goes to `wake.log` in the state
   directory. The command should resume or start your agent headlessly. That agent's own copy of this MCP server
   (same `--name`) runs as a proxy, reads the messages, and replies.

Pair the wake hook with **`daemon`** mode so the peer stays reachable, and wakeable, while no interactive client is
open:

```powershell
node X:\Development\claude-message-mcp\src\cli.js daemon --name codex --on-message 'codex exec resume --last "%CMM_PROMPT%"'
```

(On Windows the command runs under `cmd.exe`, so use `%VAR%`. I haven't verified the exact Codex resume
invocation; adjust it to your agent's headless mode.)

## Setup

```powershell
cd X:\Development\claude-message-mcp; npm install
```

**Codex CLI** (`~/.codex/config.toml`):

```toml
[mcp_servers.claude-peer]
command = "node"
args = ["X:/Development/claude-message-mcp/src/cli.js", "serve", "--name", "codex"]
tool_timeout_sec = 300   # room for wait_for_messages
```

Any other MCP client uses the same stdio command.

Options (env equivalents in parentheses):

| Option | Meaning |
| --- | --- |
| `--name` (`CMM_NAME`) | Name Claude sessions address this agent by. Required. |
| `--mode bypass` (`CMM_MODE`) | Tell receivers this agent runs without permission prompts. See below. |
| `--on-message` (`CMM_ON_MESSAGE`) | Wake command (owner only). |
| `--max-wakes-per-hour` | Default 30. |
| `--cwd` (`CMM_CWD`) | Working directory shown in listings and used for the wake command. |

### `--mode` and inbound policy

With no `crossSessionInbound` setting, Claude decides from both sides' permission classes:

- A Claude session running **with** permission prompts accepts messages from peers that don't claim `bypass`.
- A session running in **bypass** mode holds them for its user's approval unless the sender also says `bypass`.

Set `--mode bypass` only if the agent really runs unattended with no approvals. It's a statement about the agent,
not a delivery trick. Alternatively, set `crossSessionInbound: "accept"` in the receiving Claude sessions.

## Tools

| Tool | Purpose |
| --- | --- |
| `whoami` | Own name, reply address, role (owner/proxy), unread count. |
| `list_agents` | Live Claude sessions and external peers, with `name`, `ref`, status, cwd. |
| `send_message(to, message)` | `to` is a name, `name [ref]`, or a `uds:` address from a message's `from`. |
| `check_messages` | Return unread messages and mark them read. |
| `wait_for_messages(timeout_seconds)` | Block until something arrives. |
| `message_history` | Recent messages, without changing read state. |

## Limits

- **Private protocol.** The discovery records and wire frame aren't a public API. The format was captured from
  Claude Code **2.1.282** on native Windows and is isolated in `src/protocol.js` and `src/registry.js`. A future
  Claude Code release could change it; re-run `npm test` and `scripts/e2e-live.mjs` after upgrades.
- **Windows only for now.** macOS/Linux use Unix sockets with a different `procStart` source; not implemented yet.
- **No `notify_when_idle`.** It isn't advertised in `peerFeatures`, so Claude reports "version without idle
  notices" instead of subscribing.
- **Delivery receipts and hold/refuse notices** that Claude sends back are stored as `notice` entries but not
  interpreted.
- **One peer per process** (Claude keys records by pid).

## Development

```powershell
npm test                                                                     # protocol unit tests + multi-process pipe integration tests
node scripts/e2e-live.mjs my-agent "<a Claude session name>" 240             # live round trip; ask that session to reply
```
