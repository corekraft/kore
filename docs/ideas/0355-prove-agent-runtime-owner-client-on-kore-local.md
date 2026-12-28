---
summary: Local proof that the flag agent-runtime-owner-client gives the realm platform the public client kore-terminal with a device-flow token for agent-runtime
hypothesis: With agent-runtime-owner-client on in a local scratch overlay, the realm platform gets the public client kore-terminal and a device-flow token carries the audience agent-runtime
expected-outcome: The client objects show Ready, one device-flow token has aud agent-runtime only, azp is the client id and the token lives 300 seconds
measurement: Run the owner-client local proof plan on kore-local with the flag on in a scratch overlay nobody pushes, and read the Keycloak objects and one token
safety-pattern: feature-flagged
date: 2026-12-25
issue: https://github.com/corekraft/kore/issues/9157
outcome: confirmed
---

# Idea 0355: Prove agent-runtime-owner-client on kore-local

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: agent-runtime-owner-client
- Environment: local
- Build: b61bcb63e4cd1fa3bb0a0fce54c8e5c60d694693
- Wiring: agent-runtime-owner-client on; features sha256:e433c757a9da8fff202b7099812e75ba98e945dff80d7f1baf4de950b00d424d
- Path: infra/charts/platform-keycloak/templates/agent-runtime-owner-client.yaml
- Evidence: Run of 2026-12-25, 13:55Z to 14:08Z, on the runner: logs proof-run.log, proof-disabled.log and proof-again.log of that run, not in git.
- Recorded: 2026-12-25

Local commit b61bcb63e on main fb0c4f00e, not pushed: only the local overlay differs. The command local up ended with exit 1 at the Backstage release. Then platform up on the same cluster ended with exit 0.

With the flag on, a throwaway person signed in with the device flow. The token had aud agent-runtime, azp kore-terminal and a life of 300 seconds. With the client disabled, the issuer refused the device request and the refresh token. With the client enabled again, the sign-in passed. The sign-in used a corrected copy of the proof tool.
