---
summary: Release-gate clearance of platform-shared-gateway from local proof
hypothesis: The release gate's clearance of platform-shared-gateway from local proof lets the flag turn on in nonprod and prod.
expected-outcome: The harness records a verification outcome for platform-shared-gateway in local, with the source release-gate-clearance and the result confirmed.
measurement: Run idea show on this idea and read the outcome record for platform-shared-gateway in local.
safety-pattern: feature-flagged
date: 2026-12-12
issue: https://github.com/corekraft/kore/issues/5203
outcome: confirmed
---

# Idea 0233: Release-gate clearance of platform-shared-gateway from local proof

## Outcome

- Result: confirmed
- Kind: verification
- Source: release-gate-clearance
- Flag: platform-shared-gateway
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/5130#issuecomment-7660633877
- Recorded: 2026-12-12

In run 2 of the local run, with platform-shared-gateway on, HTTPS answered 200 on the root and 302 on the API path, with reach.via shared. The release gate granted the clearance, and Evidence Freshness answered reuse for current main.
