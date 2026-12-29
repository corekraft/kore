---
summary: Release-gate clearance of agent-runtime-owner-client from local proof lets the flag turn on in kore-nonprod
hypothesis: The release gate clearance of agent-runtime-owner-client from local proof lets the flag turn on in kore-nonprod
expected-outcome: The harness records a verification outcome for agent-runtime-owner-client in local, with the source release-gate-clearance and the result confirmed
measurement: Run idea show on this idea and read the outcome record for agent-runtime-owner-client in local
safety-pattern: feature-flagged
date: 2026-12-25
issue: https://github.com/corekraft/kore/issues/9159
outcome: confirmed
---

# Idea 0357: Release-gate clearance of agent-runtime-owner-client from local proof

## Outcome

- Result: confirmed
- Kind: verification
- Source: release-gate-clearance
- Flag: agent-runtime-owner-client
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/9157#issuecomment-8068403003
- Recorded: 2026-12-25

The local proof of agent-runtime-owner-client, [Prove agent-runtime-owner-client on kore-local](0355-prove-agent-runtime-owner-client-on-kore-local.md), clears the flag for every environment outside local. With the flag on, the device flow gave a token with aud agent-runtime and azp kore-terminal. With the client disabled, the issuer refused the sign-in. The release gate granted the clearance on 2026-12-25. This record turns no flag on.
