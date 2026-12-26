---
summary: Release-gate clearance of agent-runtime-service from local proof lets the flag turn on in kore-nonprod
hypothesis: The release gate clearance of agent-runtime-service from local proof lets the flag turn on in kore-nonprod
expected-outcome: The harness records a verification outcome for agent-runtime-service in local, with the source release-gate-clearance and the result confirmed
measurement: Run idea show on this idea and read the outcome record for agent-runtime-service in local
safety-pattern: feature-flagged
date: 2026-12-26
issue: https://github.com/corekraft/kore/issues/9285
outcome: confirmed
---

# Idea 0360: Release-gate clearance of agent-runtime-service from local proof

## Outcome

- Result: confirmed
- Kind: verification
- Source: release-gate-clearance
- Flag: agent-runtime-service
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/9285#issuecomment-8086294599
- Recorded: 2026-12-26

release-gate cleared agent-runtime-service on 2026-12-26 after an evidence-freshness check that said reuse: on the local cluster, from a local proof branch that turns the flag on, the service was ready on the nonprod image digest and refused calls without a valid token and plain HTTP. The activation changes only the flag in nonprod. The admission of the new digest on kore-nonprod is not shown by this record.
