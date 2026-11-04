---
id: ADR-0002
status: accepted
date: 2026-09-25
decision-makers: [Kevin]
made-in: trunk
supersedes: []
superseded-by:
tags: [process, versions]
---
# The pre-process baseline is reviewed against the empty tree

## Context and Problem Statement

The transport, registry, MCP tools, owner/proxy model and wake hook were built and live-verified in one session
before any review process existed. They have unit and integration tests but have never been reviewed.

## Decision Outcome

The code built before the process (package.json 0.1.0, never tagged) is the baseline. It has not been reviewed,
and nothing may claim it was. A review of the whole tree against the empty tree is committed work; findings it
fixes are fixed, and findings it defers become debt. Versions follow the rule in `AGENTS.md`.

### Consequences

Until that review is done, the baseline's review gate is open.
