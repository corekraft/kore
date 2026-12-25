---
summary: The nonprod step of agent-substrate: one platform up with the flag on installs Agent Substrate on kore-nonprod
hypothesis: With agent-substrate on in nonprod, one platform up installs Agent Substrate beside the running workloads, with no setup Job while agent-runtime.sandbox-api is off
expected-outcome: platform up ends with exit 0, the releases go from 35 to 39, no substrate setup Job exists, the snapshot store mounts its closed access file, the certificate signer may delete or update no trust bundle of another signer, and the Undercurrent frontend and BFF images stay the same
measurement: One platform up on kore-nonprod from a frozen commit with the release locks, with read-only checks before and after
safety-pattern: feature-flagged
date: 2026-12-25
issue: https://github.com/corekraft/kore/issues/9108
---

# Idea 0352: Prove agent-substrate on kore-nonprod
