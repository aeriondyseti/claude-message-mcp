---
id: ADR-0001
status: accepted
date: 2026-09-25
decision-makers: []
made-in: trunk
supersedes: []
superseded-by:
tags: [docs]
---
# Pre-implementation design decisions live in DESIGN.md

## Context and Problem Statement

Foundational design choices were settled before any code was written. We need a single source of truth for those
without duplicating them across docs.

## Decision Outcome

DESIGN.md is the canonical record of all **pre-implementation** design decisions. The DECISIONS.md log starts from
the **first build sprint** and records decisions made *during* implementation.

### Consequences

To understand "why is it this way," read DESIGN.md first, then scan the ADRs for changes and refinements made while
building. If an implementation decision contradicts DESIGN.md, the ADR documents the deviation and DESIGN.md should
be updated to match (with a pointer to the ADR).
