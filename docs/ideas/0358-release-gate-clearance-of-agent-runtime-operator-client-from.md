---
summary: Release-gate clearance of agent-runtime-operator-client from local proof lets the flag turn on in kore-nonprod
hypothesis: The release gate clearance of agent-runtime-operator-client from local proof lets the flag turn on in kore-nonprod
expected-outcome: The harness records a verification outcome for agent-runtime-operator-client in local, with the source release-gate-clearance and the result confirmed
measurement: Run idea show on this idea and read the outcome record for agent-runtime-operator-client in local
safety-pattern: feature-flagged
date: 2026-12-25
issue: https://github.com/corekraft/kore/issues/9160
outcome: confirmed
---

# Idea 0358: Release-gate clearance of agent-runtime-operator-client from local proof

## Outcome

- Result: confirmed
- Kind: verification
- Source: release-gate-clearance
- Flag: agent-runtime-operator-client
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/9158#issuecomment-8068403286
- Recorded: 2026-12-25

The local proof of agent-runtime-operator-client, [Prove agent-runtime-operator-client on kore-local](0356-prove-agent-runtime-operator-client-on-kore-local.md), clears the flag for every environment outside local. With the flag on, the client got a token with aud agent-runtime and no role claim. With the client disabled, the issuer gave no token. The release gate granted the clearance on 2026-12-25. This record turns no flag on.
