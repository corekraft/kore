---
summary: Local proof that the flag agent-runtime-owner-client gives the realm platform the public client kore-terminal with a device-flow token for agent-runtime
hypothesis: With agent-runtime-owner-client on in a local scratch overlay, the realm platform gets the public client kore-terminal and a device-flow token carries the audience agent-runtime
expected-outcome: The client objects show Ready, one device-flow token has aud agent-runtime only, azp is the client id and the token lives 300 seconds
measurement: Run the owner-client local proof plan on kore-local with the flag on in a scratch overlay nobody pushes, and read the Keycloak objects and one token
safety-pattern: feature-flagged
date: 2026-12-25
issue: https://github.com/corekraft/kore/issues/9157
---

# Idea 0355: Prove agent-runtime-owner-client on kore-local
