# Glossary

The only home of the repo's words. A rename keeps its old word in "Not" until the next milestone release.

## Peers and identity

| Word | Meaning | Not |
| --- | --- | --- |
| peer | Any participant in Claude Code's local cross-session messaging: a Claude session, or an agent running this server | |
| peer name | The name Claude sessions address an agent by (`--name`). It is the identity; the pipe path is derived from it | |
| owner | The one process that holds a peer name: it is listed, receives messages and writes them to the inbox | |
| proxy | Any other instance started with the same name: it sends under the owner's reply address, reads the shared inbox, and takes over if the owner exits | |
| reply address | A `uds:<pipe>` address, as in a message's `from`; `send_message` accepts it as a target | |
| session record | `<pid>.json` in `~/.claude/sessions`, the file by which Claude Code discovers a peer | |
| key file | `<pid>.<sha256(lowercased pipe path)>.key` beside the session record, holding the peer token | |
| peer token | The secret a sender presents in its auth line before any frame is accepted | |
| permission class | Whether a peer runs with or without permission prompts; sent as `from-mode` only with `--mode bypass` | |

## Messages

| Word | Meaning | Not |
| --- | --- | --- |
| frame | One JSON line on a pipe: an auth line, a `user` message, or a control frame | |
| inbox | The durable, append-only per-name message store under `~/.claude-message-mcp/peers/`, shared by owner and proxies | |
| read cursor | The inbox position past which messages are unread; only explicit tool calls advance it | |
| notice | What Claude sends back about delivery (receipt, hold, refuse, expire, idle). A control frame is stored as a `control` entry and shown as `notice` by the tools; a text notice (`[Cross-session delivery notice]`) arrives as an ordinary message | |
| waiter | An agent blocked in `wait_for_messages`; while one is active, the wake hook is skipped | |
| wake hook | The owner's mechanism for an idle agent: when messages arrive and no waiter is active, it runs the `--on-message` command (the wake command), debounced, one at a time and capped per hour | |
| daemon | `src/cli.js daemon`: an instance kept running with no MCP client, so the peer stays reachable and wakeable; it is the owner, or a proxy that takes over when the owner exits | |
