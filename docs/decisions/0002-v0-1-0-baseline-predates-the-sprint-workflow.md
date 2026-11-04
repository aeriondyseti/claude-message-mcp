---
id: ADR-0002
status: accepted
date: 2026-09-25
decision-makers: []
made-in: trunk
supersedes: []
superseded-by:
tags: [process, versions]
---
# v0.1.0 baseline predates the sprint workflow

## Context and Problem Statement

The transport, registry, MCP tools, owner/proxy model, and wake hook were built and live-verified in one session
before this methodology was installed. They have unit and integration tests but no local-code-review pass.

## Decision Outcome

Treat v0.1.0 as the baseline and make the first item of Milestone 1 a full-tree review of it. Version numbering
follows `v0.<milestone>.<feature>`, starting from Milestone 1.

### Consequences

Until that review is done, the baseline's review gate is open. Findings deferred from it go to the tech-debt
ledger.
