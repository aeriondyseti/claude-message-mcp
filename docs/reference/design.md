# claude-message-mcp: design

What is true now, edited in place. Invariants are rules: they live in AGENTS.md, not here.

## Purpose

Claude Code sessions on one machine can discover and message each other (`ListAgents` / `SendMessage`), but only
other Claude Code sessions can take part. Agents like Codex CLI, Gemini/agy, or custom SDK agents can't.

**North star:** a non-Claude agent joins the network as a first-class peer, and **Claude Code needs no changes**.
Claude lists it, messages it by name, and gets replies like any other session. Only the external agent runs this
MCP server.

Secondary goal: let an *idle* external agent react to incoming messages. A plain MCP server can't start a turn in
its client, so the server offers the best bounded mechanisms available (see "Inference on receipt" below).

## Scope

**In (v0.x):**
- Native Windows, same user, same machine (Claude Code named-pipe inboxes).
- Registering as a peer, authenticated inbound pipe, sending by name/ref/address, durable inbox.
- MCP tools: `whoami`, `list_agents`, `send_message`, `check_messages`, `wait_for_messages`, `message_history`.
- Owner/proxy name ownership, `daemon` mode, `--on-message` wake hook.

**Out (for now):**
- macOS/Linux Unix sockets (planned).
- Remote Control / cloud sessions (they go through Anthropic servers; there's no local path).
- Changing any Claude Code settings or inbound policy on the user's behalf.
- Guaranteeing delivery or that the recipient reads a message. A written frame is only a transport fact.

## Public API

The surface versions are measured against; breaking any of it is a breaking change:

- **MCP tools:** the six tools above, their arguments and the shape of their results.
- **CLI:** `src/cli.js` commands (`serve`, `daemon`), their options and environment equivalents (`CMM_NAME`,
  `CMM_MODE`, `CMM_ON_MESSAGE`, `CMM_MAX_WAKES_PER_HOUR`, `CMM_CWD`).
- **Wake hook contract:** the environment a wake command gets (`CMM_PROMPT`, `CMM_FROM`, `CMM_FROM_NAME`,
  `CMM_MESSAGE_COUNT`, `CMM_PEER_NAME`) and the pending messages as JSON on stdin.
- **Stored data:** everything in a peer's state directory under `~/.claude-message-mcp/peers/` (or
  `CLAUDE_MESSAGE_MCP_HOME`): the inbox (`inbox.jsonl`), its read cursor, `identity.json` (the stable session id a
  restarted peer keeps), the `waiting/` waiter markers and `wake.log`.

Claude Code's session records, key files and wire frames are Claude's private protocol, not this project's API.
Following a change in them is a fix here unless it changes one of the surfaces above.

## Architecture

```
Claude Code ──SendMessage──▶ \\.\pipe\LOCAL\cc-msg-<hash(name)> ──▶ owner process ──▶ inbox.jsonl ──▶ agent (MCP tools)
     ▲                                                                                           │
     └──── {"type":"auth"} + {"type":"user",…} on the Claude session's pipe ◀── send_message ──────┘
```

| Module | Role |
|---|---|
| `src/protocol.js` | Wire format: pipe naming, key-file hash, frame build/parse, token compare. **All version-sensitive wire details.** |
| `src/registry.js` | Claude's `~/.claude/sessions` registry: publish/withdraw own record + key, list live peers, resolve names, read peer tokens. |
| `src/platform.js` | OS specifics: config dir, `pidDomain`, pid liveness, process start FILETIME. |
| `src/inbox.js` | Durable per-name inbox (append-only JSONL + shared cursor), waiter heartbeats. |
| `src/peer.js` | Lifecycle: owner/proxy election and takeover, pipe server + auth, send, wake hook. |
| `src/mcp.js` / `src/cli.js` | MCP tool surface; `serve` (stdio) and `daemon` entry points. |

**Discovery contract (observed on Claude Code 2.1.282):**
- `<pid>.json` record with `messagingSocketPath`, `name`, `procStart(Ft)` (process creation FILETIME),
  `pidDomain`, `peerProtocol: 1`.
- `<pid>.<sha256(lowercased pipe path)>.key` holding `{peerToken, procStartFt, pidDomain}`.
- Senders authenticate with `{"type":"auth","token":peerToken}`, then write
  `{msgV:1, msg_id, type:"user", message:{role:"user", content:"<cross-session-message from=… from-name=…>…"}, priority:"next", from:"uds:<pipe>"}`.

### Design choices

1. **Impersonate the registry, not the client.** The peer publishes the same files a Claude session does, so
   Claude's own discovery and security checks apply unchanged. The alternative, a Claude-side tool (the Sable
   `message_sable` approach), would force changes on every Claude session.
2. **Real process identity.** A record carries the owner's real pid and real creation FILETIME. Claude's
   liveness and recycled-pid checks then pass honestly, and a crashed owner disappears from listings on its own.
3. **The name is the identity; the pipe is derived from it.** One process owns a name at a time, since
   Windows refuses a second listener. Other instances are proxies: they send with the owner's reply address,
   read the shared inbox, and take over if the owner exits. A woken headless run can therefore reply as the
   same agent.
4. **Inference on receipt is bounded and explicit:**
   - `wait_for_messages` long-polls for an agent that is mid-turn.
   - `--on-message` runs an operator-configured command for an idle agent. Bursts are debounced, only one run
     happens at a time, runs are capped per hour, and the hook is skipped while any waiter is active.
   - MCP notifications and sampling don't reliably start client turns, so they aren't relied on.
5. **Honest permission class.** `from-mode` is sent only when the operator says the agent really bypasses
   permission prompts (`--mode bypass`). It's never used as a delivery trick.
6. **Private-protocol isolation.** The format is undocumented. Everything version-sensitive stays in
   `protocol.js`/`registry.js`, and tests pin frames captured from real traffic.

## What is built

- The Windows transport, registry, MCP tools, owner/proxy model and wake hook, with unit tests and multi-process
  pipe integration tests. Built before the review process existed and not yet reviewed (ADR-0002).
- Transport and discovery were verified live on 2026-09-25 against Claude Code 2.1.282: native `ListAgents`
  listed a probe peer, `SendMessage` delivered to it, and a reply from it was delivered and answered by name.
- `notify_when_idle` is gated on `peerFeatures` containing `notify_idle`. It isn't advertised until control
  frames are implemented, so Claude reports "version without idle notices" instead of subscribing.
- Delivery receipts and hold/refuse notices that Claude sends back are not interpreted: control frames are stored
  as raw `control` entries (shown as `notice` by the tools), and text notices arrive as ordinary messages.
