---
summary: The nonprod step of agent-substrate: one platform up with the flag on installs Agent Substrate on kore-nonprod
hypothesis: With agent-substrate on in nonprod, one platform up installs Agent Substrate beside the running workloads, with no setup Job while agent-runtime.sandbox-api is off
expected-outcome: platform up ends with exit 0, the releases go from 35 to 39, no substrate setup Job exists, the snapshot store mounts its closed access file, the certificate signer may delete or update no trust bundle of another signer, and the Undercurrent frontend and BFF images stay the same
measurement: One platform up on kore-nonprod from a frozen commit with the release locks, with read-only checks before and after
safety-pattern: feature-flagged
date: 2026-12-25
issue: https://github.com/corekraft/kore/issues/9108
outcome: confirmed
---

# Idea 0352: Prove agent-substrate on kore-nonprod

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: agent-substrate
- Environment: nonprod
- Build: c7bfafef9bad26d8d82aa7017c1a977f7bcfe366
- Wiring: agent-substrate on; features sha256:ec533a132cda1f8693af692c471e966973f2d6edf94e33e822235efd293c51b7
- Path: platform up --environment nonprod with the release locks of v0.85.0
- Evidence: https://github.com/corekraft/kore/issues/8479#issuecomment-8053634800
- Recorded: 2026-12-25

One platform up of commit a9c6c61b5 on kore-nonprod ended with exit 0: 39 releases, no substrate-setup Job left, the golden store pod mounts the S3 configuration with writes closed, the certificate signer cannot update or delete a trust bundle of another name, the two pinned Undercurrent images run. The compare of git with the cluster ends with exit 1: 31 difference lines, 29 of them there before the run, two new (the secret volume defaultMode of StatefulSet ate-golden-store, the annotations of Namespace ate-system). kore-gateway-api is not compared. No sandbox ran. Later commits of the branch change one test list and records only.
