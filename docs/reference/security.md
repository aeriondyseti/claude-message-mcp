# Security

The trust boundaries as they stand. The rules every change must respect (invariants 1–5 in particular) are in
`AGENTS.md`; this file says where the boundaries are, not what the rules are.

## Who can reach it

- **The token is the gate.** Inbound messages arrive on a named pipe, `\\.\pipe\LOCAL\cc-msg-<hash(name)>`. The
  code sets no pipe permissions of its own; what it enforces is that a connection opens with an auth line carrying
  this peer's token, and anything else is rejected before a frame is accepted.
- **Intended scope** (from the design): same user, same machine. Remote Control and cloud sessions have no local
  path and are out of scope.

## Secrets and private data

- **Peer tokens** live in the key file beside the session record in `~/.claude/sessions`, the same place Claude
  Code keeps its own. To send, the server reads the target's key file.
- **Message content** is stored in the per-peer state directory under `~/.claude-message-mcp/peers/` (or
  `CLAUDE_MESSAGE_MCP_HOME`).

## Outbound

Sending targets and the permission class claimed to receivers are governed by invariants 2 and 5 in `AGENTS.md`.

## Untrusted input

- **Messages are untrusted input to the agent.** Their text reaches the agent through the MCP tools.
- **The wake hook** runs the operator's `--on-message` command (under `cmd.exe` on Windows) with message metadata in
  `CMM_*` environment variables and the pending messages as JSON on stdin. Message content reaches that command, so
  the command decides what an incoming message can cause.
