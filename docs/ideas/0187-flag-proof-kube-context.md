---
summary: Behind flag-proof-kube-context, the flag gates also count a verification outcome recorded under an overlay's kubeContext, so a kore-vps live run counts for vps
hypothesis: With flag-proof-kube-context on, flag activate, flag audit and flag progress count a live run recorded as kore-vps for the vps overlay, which they do not count with it off
expected-outcome: With the flag on, a kore-vps live run is the proof of its flag in vps, and a run recorded as k3d-kore-local is not
measurement: The cases of tools/harness/integration/flag-audit-kube-context.spec.ts with the flag off and on, and harness flag progress --environment vps on a recorded kore-vps live run with the flag off and then on
safety-pattern: feature-flagged
date: 2026-12-09
issue: https://github.com/corekraft/kore/issues/3174
---

# Idea 0187: Count a live run recorded under an overlay's kubeContext
