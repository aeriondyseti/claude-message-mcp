# Build Roadmap

Sequenced, **session-sized** features. Each item is independently buildable and has a **Done-when**
acceptance line. When that passes, the session is complete. Build order respects dependencies.

Legend: `[ ]` todo · `[x]` done · each `§` cites the relevant [DESIGN.md](./DESIGN.md) section.

Baseline **v0.1.0** (pre-bootstrap): Windows transport, registry, MCP tools, owner/proxy, wake hook, and
tests were built and verified live before this roadmap existed. They haven't been through local-code-review
yet; feature 1.1 covers that.

---

## Milestone 1 — Harden the Windows baseline

- [ ] **1.1 Review the baseline** *(§3–5)*: run local-code-review over the whole v0.1.0 tree (base = root
  commit's parent / empty tree), fix all actionable findings, and log the rest in TECH-DEBT.md.
  **Done-when:** `reviews/1.1.md` exists, every actionable finding is fixed or logged in TECH-DEBT, and
  `npm test` passes.
- [ ] **1.2 Claude Code version guard** *(§4.6, inv. 9)*: detect the Claude Code version from live session
  records and warn in `whoami`/logs when it's outside the qualified set. Advertise the qualified version from
  one constant.
  **Done-when:** a record with an unqualified `version` makes `whoami` report `compatibility: "unqualified"`
  with the observed version, a unit test covers qualified, unqualified and missing cases, and `npm test` passes.
- [ ] **1.3 Interpret delivery notices** *(§2)*: parse Claude's hold, refuse, deliver and expire notices
  (control frames and `[Cross-session delivery notice]` text) into structured inbox entries linked to the
  originating `msg_id`.
  **Done-when:** a message sent to a bypass-mode Claude session without `--mode bypass` produces a `held`
  notice entry referencing the sent `msg_id`, verified live and pinned by a captured-frame unit test.
- [ ] **1.4 Support `notify_when_idle`** *(§appendix)*: implement the idle-subscription control frames and
  advertise `notify_idle` in `peerFeatures`. Send the notice when the agent goes idle (wake command exits, or
  no waiter is active).
  **Done-when:** a Claude session's `SendMessage(notify_when_idle: true)` to the peer succeeds, and exactly
  one `[Cross-session idle notice]` arrives after the peer's next wake completes (live), with the control
  frame shapes pinned in unit tests.

## Milestone 2 — Reach

- [ ] **2.1 Unix-socket support (macOS/Linux/WSL 2)** *(§2)*: socket paths, optional auth, and the
  platform's `procStart` source behind `platform.js`.
  **Done-when:** the integration suite passes on Linux (CI or WSL), and a live round trip with a Linux
  Claude Code session is recorded in DECISIONS.md.
- [ ] **2.2 Verified wake recipes** *(§4.4)*: document and test `--on-message` recipes for Codex CLI and
  agy that resume the agent's existing conversation headlessly.
  **Done-when:** for each agent, a live test shows a Claude message waking it, the woken run replying via
  `send_message` as the same peer name, and the reply reaching Claude. The recipes are in the README.
