# Tech Debt Ledger

Known issues we **consciously chose not to fix now** — so they're not lost. Sources: code-review findings
that fell below the action threshold or were deferred as out-of-scope, acknowledged shortcuts taken to
keep a sprint focused, and "good enough for now" decisions worth revisiting.

**What to log here:** plausibly-real review findings we didn't work (e.g. confidence ~26–79), any ≥80
finding we deliberately defer (with a reason), and intentional shortcuts. **Don't** log obvious false
positives (confidence ≤ 25) or things a linter/typechecker already handles.

**Status key:** 🔵 Open · 🟢 Resolved · ⚪ Won't-fix (with reason)

| ID | Date | Sprint | Source | Description | Conf./Severity | Why deferred | Suggested fix | Status |
|---|---|---|---|---|---|---|---|---|
<!-- TD-0001 | YYYY-MM-DD | <sprint> | review (<dimension>) | ... | <conf>/<sev> | ... | ... | 🔵 Open -->

---

### Notes
- Add a row whenever the review (or development) surfaces something we don't fix in the current sprint.
- Reference the originating `reviews/<sprint-id>.md` when relevant.
- Periodically (e.g. at milestone boundaries) triage this ledger: promote anything that's grown important
  into a ROADMAP item or an immediate fix; mark resolved/won't-fix items accordingly.
