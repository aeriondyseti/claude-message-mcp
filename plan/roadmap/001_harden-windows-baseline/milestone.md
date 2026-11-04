# 001 Harden the Windows baseline

Committed on 2026-09-25 as Milestone 1 of the old ROADMAP.md (commit 255fbcf), when the sprint workflow was set
up; converted to this layout on 2026-11-03. The gate's seventh answer, the decomposition into tasks, is the
`001.NN_slug.md` files beside this one, each with testable Done-when lines; their status is in their frontmatter.
Answers the old text did not give are left empty with a note.

## 1. The problem, and the evidence

- The baseline (package.json 0.1.0, never tagged) was built and live-verified in one session on 2026-09-25,
  before any review process existed. It has unit and integration tests but has never been reviewed (ADR-0002).
- The wire format is a private Claude Code protocol captured from 2.1.282; a Claude Code release could change it,
  and nothing tells the user when they run an unqualified version.
- Claude's delivery receipts and hold/refuse notices are not interpreted: control frames are stored as raw
  `control` entries (shown as `notice` by the tools), and text notices arrive as ordinary messages.
- `notify_when_idle` isn't advertised, so Claude reports "version without idle notices" instead of subscribing.

No pain from actual use is recorded; these are the limits the design and README name.

## 2. The narrowest behaviour that relieves it

A reviewed baseline; a warning when the Claude Code version is outside the qualified set; delivery notices as
structured inbox entries linked to the message they concern; and idle notices for Claude sessions that ask for
them. One task each.

## 3. Out of scope

Not stated in the old text. Unix sockets and the wake recipes are milestone 002's.

## 4. Decisions it touches or supersedes

ADR-0002 (the baseline predates the process; 001.01 is the review it calls for), and ADR-0004, proposed to
supersede it with the same review and the new version rule.

## 5. New invariants

None stated. 001.02 works under the existing rule that version-sensitive wire details live only in
`src/protocol.js` and `src/registry.js`.

## 6. Interaction semantics and failure behaviour

From the Done-when lines: `whoami` reports `compatibility: "unqualified"` with the observed version; a held message
produces a `held` notice entry referencing the sent `msg_id`; exactly one idle notice follows the peer's next wake.
Failure behaviour was not stated; each task settles its own before code.

The old ROADMAP listed these tasks "in dependency order" without naming the dependencies, so `depends:` is left
empty rather than guessed.
