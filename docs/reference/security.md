# Security

The trust boundaries as they stand. The rules every change must respect (invariants 1–5 in particular) are in
`AGENTS.md`; this file says where the boundaries are.

## Who can reach it

- **Same user, same machine.** Inbound messages arrive on a local named pipe, `\\.\pipe\LOCAL\cc-msg-<hash(name)>`.
  Remote Control and cloud sessions have no local path and are out of scope.
- **Only token holders.** An inbound connection must open with `{"type":"auth","token":…}` matching this peer's
  token; anything else is rejected before a frame is accepted.

## Secrets and private data

- **Peer tokens** live only in the key file beside the session record in `~/.claude/sessions`, the same place
  Claude Code keeps its own. To send, the server reads the target's key file.
- **Message content** is stored in the per-peer inbox under `~/.claude-message-mcp/peers/` (or
  `CLAUDE_MESSAGE_MCP_HOME`).

## Outbound

- Sends go only to local `\\.\pipe\…` paths whose key file belongs to a live owner.
- `from-mode` (the permission class) is sent only when the operator passes `--mode bypass`.

## Commands it runs

- The wake hook runs the operator's `--on-message` command (under `cmd.exe` on Windows) with message metadata in
  `CMM_*` environment variables and the pending messages as JSON on stdin. Message content reaches that command, so
  the command decides what an incoming message can cause.
