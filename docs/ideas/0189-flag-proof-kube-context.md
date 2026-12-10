---
summary: Behind flag-proof-kube-context, the flag gates also count a verification outcome recorded under an overlay's kubeContext, so a kore-vps live run counts for vps
hypothesis: With flag-proof-kube-context on, flag activate, flag audit and flag progress count a live run recorded as kore-vps for the vps overlay, which they do not count with it off
expected-outcome: With the flag on, a kore-vps live run is the proof of its flag in vps, and a run recorded as k3d-kore-local is not
measurement: The cases of tools/harness/integration/flag-audit-kube-context.spec.ts with the flag off and on, and harness flag progress --environment vps on a recorded kore-vps live run with the flag off and then on
safety-pattern: feature-flagged
date: 2026-12-09
issue: https://github.com/corekraft/kore/issues/3174
outcome: confirmed
---

# Idea 0189: Count a live run recorded under an overlay's kubeContext

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: flag-proof-kube-context
- Environment: local
- Build: 7a0931b88f4a280b5b448c84cf5402da46080ee0
- Wiring: flag-proof-kube-context on; features sha256:3f8886f1ee8be7e22f356391fb5f47d1ebba093213d43b05208700ffdb687b58
- Path: tools/harness/src/flag/proof-names-switch.ts
- Evidence: https://github.com/corekraft/kore/issues/3174#issuecomment-7588247523
- Recorded: 2026-12-10

The flag-audit-kube-context spec passed 22 of 22. On the recorded kore-vps live run, flag progress for vps showed no live run with the flag off and a recorded live run with it on, and flag activate accepted it.
