---
summary: Local proof that the flag agent-runtime-operator-client gives the realm platform one confidential client with the client credentials grant for agent-runtime
hypothesis: With agent-runtime-operator-client on in a local scratch overlay, the realm platform gets the confidential client agent-runtime-operator that takes the client credentials grant only
expected-outcome: The five client objects show Ready, the Secret has the key clientSecret, one token has aud agent-runtime only and suborg factory, and with disabled true the same request gets no token
measurement: Run the operator-client local proof plan on kore-local with the flag on in a scratch overlay nobody pushes, and read the objects, the Secret key names and two token requests
safety-pattern: feature-flagged
date: 2026-12-25
issue: https://github.com/corekraft/kore/issues/9158
outcome: confirmed
---

# Idea 0356: Prove agent-runtime-operator-client on kore-local

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: agent-runtime-operator-client
- Environment: local
- Build: b61bcb63e4cd1fa3bb0a0fce54c8e5c60d694693
- Wiring: agent-runtime-operator-client on; features sha256:e433c757a9da8fff202b7099812e75ba98e945dff80d7f1baf4de950b00d424d
- Path: infra/charts/platform-keycloak/templates/agent-runtime-operator-client.yaml
- Evidence: Run of 2026-12-25, 13:55Z to 14:08Z, on the runner: logs proof-run.log, proof-disabled.log and proof-again.log of that run, not in git.
- Recorded: 2026-12-25

Local commit b61bcb63e on main fb0c4f00e, not pushed: only the local overlay differs. The command local up ended with exit 1 at the Backstage release. Then platform up on the same cluster repaired it and ended with exit 0.

The disabled check ran on local commit b0239657d, which sets disabled true for both clients in the local Keycloak values file. The enabled-again step ran on local commit 24f83ece1. It sets both to false again, so its files equal b61bcb63e. No one pushed these commits.

With the flag on, the client got a token with aud agent-runtime and kore_suborg factory. The azp was the client id of the service account of agents--local. The token had a life of 300 seconds and no role claim. With the client disabled, the same secret got no token.
