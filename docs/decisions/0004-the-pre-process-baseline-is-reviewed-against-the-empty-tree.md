---
id: ADR-0004
status: proposed
date: 2026-11-03
decision-makers: []
made-in: docs-migration
supersedes: [ADR-0002]
superseded-by:
tags: [process, versions]
---
# The pre-process baseline is reviewed against the empty tree

## Context and Problem Statement

The transport, registry, MCP tools, owner/proxy model and wake hook were built and live-verified in one session
before any review process existed. They have unit and integration tests but have never been reviewed. ADR-0002
made that baseline's full-tree review the first piece of work, and also set the version scheme
`v0.<milestone>.<feature>`, which the shared docs process retired on 2026-11-03.

## Decision Outcome

The code built before the process (package.json 0.1.0, never tagged) is the baseline. It has not been reviewed,
and nothing may claim it was. A review of the whole tree against the empty tree is committed work; findings it
fixes are fixed, and findings it defers become debt.

Versions follow the rule in `AGENTS.md` (semver, bumped from the changelog), not `v0.<milestone>.<feature>`.
