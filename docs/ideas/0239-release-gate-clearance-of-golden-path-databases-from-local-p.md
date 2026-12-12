---
summary: Release-gate clearance of golden-path-databases from local proof
hypothesis: Local proof of golden-path-databases, recorded as a confirmed verification, lets the release gate clear golden-path-databases for nonprod and prod.
expected-outcome: The idea records a confirmed local verification of golden-path-databases from release-gate-clearance evidence.
measurement: Read the idea's Outcome section and its outcome event in the ledger for golden-path-databases in local, with the evidence it cites.
safety-pattern: feature-flagged
date: 2026-12-12
issue: https://github.com/corekraft/kore/issues/5199
outcome: confirmed
---

# Idea 0239: Release-gate clearance of golden-path-databases from local proof

## Outcome

- Result: confirmed
- Kind: verification
- Source: release-gate-clearance
- Flag: golden-path-databases
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/5130#issuecomment-7660848857
- Recorded: 2026-12-12

With the flag on in runs 2 and 4 of the local run, the PostgreSQL claim read Ready and DatabaseHealthy, on the same volume in both runs. The release gate granted the clearance, and Evidence Freshness answered reuse for current main; turning the flag off leaves the Application OutOfSync.
