# DESIGN — Canonical Specification & Decision Log

The single source of truth for **why this project is the way it is**. Pre-implementation decisions live
here; decisions made *during* the build are appended as ADRs in [DECISIONS.md](./DECISIONS.md).

---

## 1. Problem & goals
Claude Code sessions on one machine can discover and message each other (`ListAgents` / `SendMessage`), but
only other Claude Code sessions can take part. Agents like Codex CLI, Gemini/agy, or custom SDK agents can't.

**North star:** a non-Claude agent joins the network as a first-class peer, and **Claude Code needs no
changes**. Claude lists it, messages it by name, and gets replies like any other session. Only the external
agent runs this MCP server.

Secondary goal: let an *idle* external agent react to incoming messages. A plain MCP server can't start a turn
in its client, so the server offers the best bounded mechanisms available (§4.4).

## 2. Scope (in / out)
**In (v0.x):**
- Native Windows, same user, same machine (Claude Code named-pipe inboxes).
- Registering as a peer, authenticated inbound pipe, sending by name/ref/address, durable inbox.
- MCP tools: `whoami`, `list_agents`, `send_message`, `check_messages`, `wait_for_messages`, `message_history`.
- Owner/proxy name ownership, `daemon` mode, `--on-message` wake hook.

**Out (for now):**
- macOS/Linux Unix sockets (roadmapped).
- Remote Control / cloud sessions (they go through Anthropic servers; there's no local path).
- Changing any Claude Code settings or inbound policy on the user's behalf.
- Guaranteeing delivery or that the recipient reads a message. A written frame is only a transport fact.

## 3. Architecture overview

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

## 4. Key design decisions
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

## 5. Load-bearing invariants
1. **Key before record, withdraw on exit.** Publish the key file before the session record. Remove both when
   the peer stops, and never leave a record whose owner could be alive but unauthenticatable.
2. **Only vouched, local targets.** Send only to local `\\.\pipe\…` paths (never UNC/remote, no traversal)
   whose key file belongs to a live owner.
3. **Tokens stay secret.** Peer tokens never appear in logs, tool results, the inbox, or any file other than
   the key file.
4. **Authenticate before accepting.** An inbound connection delivers nothing unless its first line is a valid
   auth line (constant-time compare against our token).
5. **Never overstate permission class.** `from-mode` comes only from explicit operator configuration.
6. **Never lose an accepted message.** Append to the durable inbox before any wake or acknowledgment. Only
   explicit tool calls advance the read cursor.
7. **One registration per process.** Claude keys records by pid.
8. **Bounded wakes.** The wake hook stays debounced, single-flight, rate-capped, and skipped while a waiter
   is active. It never loops on its own output.
9. **Version-sensitive wire details live only in `src/protocol.js` and `src/registry.js`.**

## Appendix — decision log
- Transport and discovery were verified live on 2026-09-25 against Claude Code 2.1.282: native `ListAgents`
  listed a probe peer, `SendMessage` delivered to it, and a reply from it was delivered and answered by name.
- `notify_when_idle` is gated on `peerFeatures` containing `notify_idle`. We don't advertise it until control
  frames are implemented.
