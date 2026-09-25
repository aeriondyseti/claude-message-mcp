# CLAUDE.md — Orientation & Operating Manual

**Read this first.** It lets a fresh or compacted context re-orient instantly and keep working
**autonomously**, including overnight. It's the anchor, not the spec: heavy detail lives in the docs below.

---

## What this project is

`claude-message-mcp` is an MCP server that lets a **non-Claude agent** (Codex CLI, agy, a custom SDK agent)
join Claude Code's local cross-session messaging as a native peer. It registers in Claude's
`~/.claude/sessions` registry and speaks its named-pipe protocol. Claude Code then lists the agent in
`ListAgents` and messages it with `SendMessage`, with no changes on the Claude side. North star: the external
agent is indistinguishable from a Claude session to its peers, and it can be woken to respond while idle.

→ Full design rationale: **[DESIGN.md](./DESIGN.md)**. User-facing docs: **[README.md](./README.md)**.

## Document spine (single sources of truth)

| File | Role |
|---|---|
| **DESIGN.md** | Canonical *why*: full spec and pre-implementation decision log. Read for any "why is it this way." |
| **ROADMAP.md** | Canonical *what/when*: features in dependency order, each with a **Done-when** acceptance line. Check off `[ ]`→`[x]` as completed. |
| **PROGRESS.md** | At-a-glance dashboard: status (⬜/🟡/✅) of every feature. The first place to look to answer "where am I?" |
| **DECISIONS.md** | ADR log: append a numbered ADR for every *major* decision or deviation made while building. |
| **TECH-DEBT.md** | Ledger of plausibly-real review findings we consciously deferred, with reasons. |
| **.claude/skills/local-code-review/** | The autonomous substitute for `/code-review` (sprint-workflow step 2). |

## Re-orienting after a context reset (do this every time)

1. Read this file.
2. Open **PROGRESS.md** and find the current 🟡 or next ⬜ feature.
3. Open **ROADMAP.md** and read that feature's scope and **Done-when**.
4. Skim recent **DECISIONS.md** ADRs for anything that changed the plan.
5. Run `git log --oneline -15` and `git status` to see what's actually on disk. Then continue the loop.

---

## The sprint workflow (one feature at a time)

For each ROADMAP feature, in order:

1. **Code it** autonomously to its Done-when line.
2. **Review it**: run the **local-code-review** skill (multi-agent self-review). This **satisfies the review
   gate** in self-paced/autonomous loops. The official `/code-review` is an optional stronger pass to run
   when convenient; it doesn't block sprint completion.
3. **Fix all** issues the review surfaces, not a subset. Re-review if the fixes were substantial.
4. **Test it**: write **unit + integration** tests covering the feature's behavior and its Done-when.
5. **Record it**:
   - Flip the status in **PROGRESS.md** and update its summary counts.
   - Check the box in **ROADMAP.md**.
   - **Bump the version** in `package.json` per the scheme below, and tag the merge commit.
   - Append an **ADR** to DECISIONS.md for any major decision. If a choice contradicts DESIGN.md, update
     DESIGN.md and cite the ADR.
   - **Log any unworked review findings in [TECH-DEBT.md](./TECH-DEBT.md).**

A feature is **✅ only when all five are done** (local-code-review counts). Use **🟡** for in-progress.

When fixing review findings (step 3), work everything that meets the action bar. **Any plausibly-real
finding you deliberately *don't* fix** (below threshold, or deferred as out of scope) goes into
**TECH-DEBT.md** with a reason; never just drop it. Obvious false positives (confidence ≤ 25) need no entry.

## Autonomous-loop operating rules (overnight)

- **Branch lifecycle (one branch per sprint, no chaining):**
  - Commit per feature to its `sprint/<id>` branch as work progresses. End each message with the
    `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` trailer. **Do not push** unless asked.
  - When the sprint is **ready** (all 5 steps done), **merge `sprint/<id>` into `main` with a merge commit**
    (`git merge --no-ff`). Then **create the next sprint's branch from the updated `main`**
    (`git checkout main && git checkout -b sprint/<next-id>`). This keeps history linear, with no
    branches of branches.
  - Never work directly on `main`. All feature work happens on a `sprint/<id>` branch off the latest `main`.
- **When blocked by ambiguity** that DESIGN.md doesn't settle, make the most reasonable call, **log an ADR**,
  and **continue.** Don't stall the loop for resolvable choices.
- **STOP the loop** when any of these happens (leave a clear writeup of the state and the reason; don't
  hack around it):
  - tests can't be made to pass after reasonable attempts (no hacks or skips to force green),
  - a decision is **high-impact or hard to reverse** (queue it for the user),
  - a **milestone completes** (pause for review of a coherent chunk),
  - the **same feature fails self-review repeatedly** without converging.
- **Never** fake green: no deleting or skipping tests to pass, no `--no-verify`, and no silencing the
  project's load-bearing invariants to make something work.
- **Live tests touch real sessions.** `scripts/e2e-live.mjs` and any probe register a real peer in
  `~/.claude/sessions`. Only message sessions you started for the test, and confirm afterward that your
  records and keys are gone.

## Load-bearing invariants (never violate)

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

## Tech conventions

- Node.js ≥ 20, plain ESM JavaScript (no build step), `@modelcontextprotocol/sdk` + `zod` only.
- Built-ins over dependencies (`node:net`, `node:test`, `node:crypto`).
- Native Windows first. OS-specific logic belongs in `src/platform.js`.
- The wire format is a private Claude Code protocol. Pin any change to it with a unit test built from a
  captured real frame, and note the Claude Code version it was captured on.
- Tests that need peers in separate processes spawn `src/cli.js daemon` children, because records are keyed
  by pid. Isolate them with `CLAUDE_CONFIG_DIR` and `CLAUDE_MESSAGE_MCP_HOME` temp dirs.
- **Versioning:** version = `0.<milestone>.<feature>` (feature 1.2 → `v0.1.2`). Single-sourced in
  `package.json` (`version`).

## Commands

- **Install/sync deps:** `npm install`
- **Run tests:** `npm test`
- **Run the app:** `node src/cli.js serve --name <peer name>` (MCP over stdio), or
  `node src/cli.js daemon --name <peer name> [--on-message <cmd>]`
- **Live round trip (uses real sessions):** `node scripts/e2e-live.mjs <peer name> "<Claude session name>" 240`
