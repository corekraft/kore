---
summary: Local proof that the flag agent-runtime-operator-client gives the realm platform one confidential client with the client credentials grant for agent-runtime
hypothesis: With agent-runtime-operator-client on in a local scratch overlay, the realm platform gets the confidential client agent-runtime-operator that takes the client credentials grant only
expected-outcome: The five client objects show Ready, the Secret has the key clientSecret, one token has aud agent-runtime only and suborg factory, and with disabled true the same request gets no token
measurement: Run the operator-client local proof plan on kore-local with the flag on in a scratch overlay nobody pushes, and read the objects, the Secret key names and two token requests
safety-pattern: feature-flagged
date: 2026-12-25
issue: https://github.com/corekraft/kore/issues/9158
---

# Idea 0356: Prove agent-runtime-operator-client on kore-local
