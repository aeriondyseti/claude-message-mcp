# 002 Reach

Committed on 2026-09-25 as Milestone 2 of the old ROADMAP.md (commit 255fbcf), when the sprint workflow was set
up; converted to this layout on 2026-11-03. The gate's seventh answer, the decomposition into tasks, is the
`002.NN_slug.md` files beside this one, each with testable Done-when lines; their status is in their frontmatter.
Answers the old text did not give are left empty with a note.

## 1. The problem, and the evidence

- The server runs on native Windows only; macOS, Linux and WSL 2 use Unix sockets with a different `procStart`
  source, not implemented.
- The README's wake-hook example is unverified ("I haven't verified the exact Codex resume invocation").

No pain from actual use is recorded.

## 2. The narrowest behaviour that relieves it

Unix-socket support behind `src/platform.js`, and wake recipes for Codex CLI and agy that are tested live and
documented in the README. One task each.

## 3. Out of scope

Not stated in the old text.

## 4. Decisions it touches or supersedes

None named.

## 5. New invariants

None stated.

## 6. Interaction semantics and failure behaviour

Not stated in the old text, beyond the Done-when lines of each task.
