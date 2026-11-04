---
title: package-lock.json root metadata is stale
where: package-lock.json
source: docs migration review, 2026-11-03
date: 2026-11-03
confidence: 55
---
# package-lock.json root metadata is stale

The lockfile's root entry says `"version": "1.0.0"` and `"license": "ISC"`, while `package.json` says `0.1.0` and
`MIT`. Nothing reads the lockfile's copy today, but `tools/release.ts` can't be given the lockfile as a version
file (it would refuse: the file holds 1.0.0), and anyone reading it sees the wrong version.

## Why it waits

The docs migration changes no code or dependency files. Regenerating the lockfile (`npm install` with the current
`package.json`) is a one-line fix for the next task that touches dependencies, or for the first release.
