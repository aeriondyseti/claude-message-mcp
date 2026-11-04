---
id: ADR-0003
status: proposed
date: 2026-11-03
decision-makers: []
made-in: docs-migration
supersedes: [ADR-0001]
superseded-by:
tags: [docs]
---
# The design is reference; decisions are records

## Context and Problem Statement

ADR-0001 made DESIGN.md the canonical record of the decisions taken before the build, and a DECISIONS.md log the
record of those taken while building. On 2026-11-03 the repo moved to the shared docs process: DESIGN.md became
`docs/reference/design.md` and the log became one record per file in `docs/decisions/`. ADR-0001 no longer
describes where anything lives.

## Decision Outcome

`docs/reference/design.md` describes the design as it is now, including the design choices made before the build,
and is edited in place. A decision about the project's direction is a record in `docs/decisions/`; changing one of
the design choices takes a new record, and `design.md` is edited to match. Records are superseded, never amended.
