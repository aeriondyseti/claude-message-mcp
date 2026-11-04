---
id: ADR-0001
status: accepted
date: 2026-09-25
decision-makers: [Kevin]
made-in: trunk
supersedes: []
superseded-by:
tags: [docs]
---
# The design is reference; decisions are records

## Context and Problem Statement

Foundational design choices were settled before any code was written. They need one home that says how the
project is built, without duplicating them across docs, and the decisions taken later need a home of their own.

## Decision Outcome

`docs/reference/design.md` describes the design as it is now, including the choices settled before the build, and
is edited in place. A decision about the project's direction is a record in `docs/decisions/`.

### Consequences

To understand "why is it this way", read `design.md` first, then the records in force (`docs/decisions/index.md`).
Changing one of the design choices takes a record, and `design.md` is edited to match.
