---
summary: A cluster-free replay on files that proves the gate accepts a nonprod live run as the proof for prod only while nonprod-clears-prod is on
hypothesis: With nonprod-clears-prod on, flag activate accepts a confirmed nonprod live-run outcome as proof for prod; with it off, it refuses.
expected-outcome: The command accepts with the flag on and refuses with the flag off and the nonprod outcome present.
measurement: Run flag activate on copies of the repository files, with an injected nonprod outcome, with the flag on and off.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5399
outcome: confirmed
---

# Idea 0280: Prove nonprod-clears-prod by a cluster-free replay in local

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: nonprod-clears-prod
- Environment: local
- Build: ec568199c4cfacf4c2642388680ad6f4c3ad9b45
- Wiring: nonprod-clears-prod on; features sha256:30bc89594f5748538584494ea713c329d39ca5c1f4647913abd8f97e284dfc89
- Path: tools/harness/src/flag/clearance.ts, tools/harness/src/flag/nonprod-proof.ts, tools/harness/src/judge/activation-run.ts
- Evidence: https://github.com/corekraft/kore/issues/5399#issuecomment-7665372747
- Recorded: 2026-12-13

Cluster-free replay on files, no cluster, host kore-agent-runner, proof commit ec0609ce9e2f017d010bc9828cab06519de14d60. Injected input: an idea record with a confirmed live-run outcome of platform-argocd-delivery in nonprod. With the flag on, flag activate for prod accepted it. With the flag off and the same input, it refused. With no outcome it refused.
