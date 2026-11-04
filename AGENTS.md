# claude-message-mcp

## What this is

An MCP server that lets a non-Claude agent (Codex CLI, agy, a custom SDK agent) join Claude Code's local
cross-session messaging as a native peer: it registers in Claude's `~/.claude/sessions` registry and speaks its
named-pipe protocol, so Claude Code lists the agent in `ListAgents` and messages it with `SendMessage`, with no
changes on the Claude side. Native Windows only so far. The full picture, including what is built and its state,
is in `docs/reference/design.md`.

## Docs

| Doc | Role | Path |
| --- | --- | --- |
| README | For people | `README.md` |
| Agents | This file: docs, folder tree, commands, rules, git | `AGENTS.md` |
| Changelog | Every release, Keep a Changelog, newest first | `CHANGELOG.md` |
| Ideas | New features not committed, one file per idea | `plan/ideas/` |
| Debt | Problems in what exists, one file per problem | `plan/debt/` |
| Chores | Kevin's own acts and live checks, one file each | `plan/chores/` |
| Roadmap | Committed milestones not started, no order | `plan/roadmap/` |
| Milestones | Started, not released: `milestone.md` plus one file per task | `plan/milestones/` |
| Decisions in force | The rules in force, plus "Awaiting Kevin" | `docs/decisions/index.md` |
| Decision history | Superseded, rejected and deprecated records | `docs/decisions/history.md` |
| Design | Purpose, scope, public API, architecture, what is built | `docs/reference/design.md` |
| Glossary | The domain terms, and the words not to use | `docs/reference/glossary.md` |
| Security | Trust boundaries: the pipe listener, tokens, the wake command | `docs/reference/security.md` |
| Docs check | Checks ids, statuses, cited paths, the decision index | `tools/docs-check.ts` |
| Release | Cuts a release from `[Unreleased]`, by the bump table | `tools/release.ts` |
| Owner | Accepts proposed records; docs-check names the index section after it | `Kevin` |

## Folder tree

```
src/             the server: protocol, registry, platform, inbox, peer, MCP tools, CLI
test/            node:test unit and multi-process integration tests
scripts/         live checks against real Claude Code sessions (e2e-live.mjs)
plan/            work that comes and goes; an item leaves when it finishes
docs/            what is in force or true now: decisions/ and reference/
tools/           docs-check.ts, release.ts, changelog-links.ts
```

## Commands

The full check (needs no keys, model calls, GPUs, outside services or live sessions):

```
npm ci
npm test
bun tools/docs-check.ts
```

There is no build or typecheck step (plain ESM JavaScript). Run the server with
`node src/cli.js serve --name <peer name>` (MCP over stdio) or
`node src/cli.js daemon --name <peer name> [--on-message <cmd>]`.

Live checks (opt-in; each run is recorded as an Evidence row in its task):

```
node scripts/e2e-live.mjs <peer name> "<Claude session name>" 240    registers a real peer in ~/.claude/sessions and messages a real Claude session
```

## Rules for working here

Load-bearing invariants (never violate):

1. **Key before record, withdraw on exit.** Publish the key file before the session record. Remove both when the
   peer stops, and never leave a record whose owner could be alive but unauthenticatable.
2. **Only vouched, local targets.** Send only to local `\\.\pipe\…` paths (never UNC/remote, no traversal) whose
   key file belongs to a live owner.
3. **Tokens stay secret.** Peer tokens never appear in logs, tool results, the inbox, or any file other than the
   key file.
4. **Authenticate before accepting.** An inbound connection delivers nothing unless its first line is a valid auth
   line (constant-time compare against our token).
5. **Never overstate permission class.** `from-mode` comes only from explicit operator configuration.
6. **Never lose an accepted message.** Append to the durable inbox before any wake or acknowledgment. Only explicit
   tool calls advance the read cursor.
7. **One registration per process.** Claude keys records by pid.
8. **Bounded wakes.** The wake hook stays debounced, single-flight, rate-capped, and skipped while a waiter is
   active. It never loops on its own output.
9. **Version-sensitive wire details live only in `src/protocol.js` and `src/registry.js`.**

Conventions:

- Node.js ≥ 20, plain ESM JavaScript (no build step), `@modelcontextprotocol/sdk` + `zod` only. Built-ins over
  dependencies (`node:net`, `node:test`, `node:crypto`).
- Native Windows first. OS-specific logic belongs in `src/platform.js`.
- **Wire-format changes are pinned.** The wire format is a private Claude Code protocol. Pin any change to it with
  a unit test built from a captured real frame, and note the Claude Code version it was captured on.
- **Controlled tests and live checks stay apart.** `npm test` never touches real sessions: tests that need peers in
  separate processes spawn `src/cli.js daemon` children, because records are keyed by pid, and isolate them with
  `CLAUDE_CONFIG_DIR` and `CLAUDE_MESSAGE_MCP_HOME` temp dirs. Anything that needs a real Claude Code session is a
  live check.
- **Live runs touch real sessions; clean up after.** `scripts/e2e-live.mjs` and any probe register a real peer in
  `~/.claude/sessions`. Only message sessions you started for the test, and confirm afterward that your records
  and keys are gone.

Process:

- Read at session start: this file and `ls plan/milestones/`. To start a task: its `milestone.md`, the task file
  down to Notes, and `docs/decisions/index.md`. Open everything else by id or path.
- One file per discrete thing; finished things leave the tree. No file holds a count or a status another file
  derives.
- Links point from temporary things to permanent ones: decision records and CHANGELOG never cite plan/.
- An agent's decision is a new record with `status: proposed`. Records are superseded, never amended.
- Versions: semver, tagged `v<X.Y.Z>`, held in `package.json` (`version`, which `src/cli.js` reports as the MCP
  server version); before 1.0.0 every merged task is a release, bumped from its changelog section by
  `tools/release.ts`, and every release passes `--version-file package.json`. Nothing is released or tagged yet
  (package.json says 0.1.0): the first release is `bun tools/release.ts --bump minor --version-file package.json`,
  which tags `v0.1.0`. The old `0.<milestone>.<feature>` scheme (ADR-0002) is retired by the shared process;
  ADR-0004, proposed, records that for this repo.
- Run `bun tools/docs-check.ts` before every commit that touches docs; `--write` regenerates the decision index.

## Git

- Trunk: `main`. A task's branch is its id and slug (`<NNN.NN_slug>`); the branch is the claim.
- Container layout: `X:\Development\<repo>\` holds the bare repository, the trunk's worktree `main\` and one
  worktree per task in progress, named like its branch. Never make a worktree inside a checkout
  (`.claude/worktrees/` is gitignored in case a harness does). This repo has not moved into a container yet.
- Integration: local `git merge --no-ff`; never squash. One merge into the trunk at a time; the full check runs on
  the trunk after the merge, before the tag.
- Commits: a Conventional Commits subject (`feat:`, `fix:`, `docs:`, `chore:` …) and these trailers; the merge
  subject carries the task id and version.

  ```
  Task: <NNN.NN>
  Agent: claude-code/<label>
  ```
- Never push, tag a release by hand or delete a branch without Kevin's word.
