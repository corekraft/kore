---
summary: Release-gate clearance of platform-portal from local proof
hypothesis: Local proof of platform-portal, recorded as a confirmed verification, lets the release gate clear platform-portal for nonprod and prod.
expected-outcome: The idea records a confirmed local verification of platform-portal from release-gate-clearance evidence.
measurement: Read the idea's Outcome section and its outcome event in the ledger for platform-portal in local, with the evidence it cites.
safety-pattern: feature-flagged
date: 2026-12-12
issue: https://github.com/corekraft/kore/issues/5196
outcome: confirmed
---

# Idea 0236: Release-gate clearance of platform-portal from local proof

## Outcome

- Result: confirmed
- Kind: verification
- Source: release-gate-clearance
- Flag: platform-portal
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/5130#issuecomment-7660848857
- Recorded: 2026-12-12

With the flag on in the local run, the Backstage pod ran 2 of 2 and the client backstage and realm platform read Synced and Ready. The release gate granted the clearance, and Evidence Freshness answered reuse for current main.
