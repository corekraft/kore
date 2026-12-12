---
summary: judge-activation works in local
hypothesis: With judge-activation on in the local overlay, the judge's precheck passes a pull request that declares the activation pattern and turns one flag on outside local with a confirmed live run on its head, and refuses the same pull request when the head holds no outcome.
expected-outcome: The precheck passes the activation with its confirmed outcome, and refuses it with no outcome, naming the outcome to record.
measurement: A replay of the precheck on a test pull request in local, with the flag on, against a head with the outcome record and against a head without it.
safety-pattern: feature-flagged
date: 2026-12-09
issue: https://github.com/corekraft/kore/issues/4070
parent: #1404
outcome: confirmed
---

# Idea 0192: judge-activation works in local

The flag is off in every overlay. It turns on in local only after a replay shows the precheck passes an activation with its proof and refuses one without it.

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: judge-activation
- Environment: local
- Build: c8a7385ebf5b40aed888b10cbb1820c6282abdb2
- Wiring: judge-activation off; features sha256:0703eb8e91c639c999d8616e92e728b90cb2bfd96c9ea7af491124403040fa61
- Path: judge precheck activation gate on pull request 4197
- Evidence: replay of the real precheck on pull request 4197 head 51ad4a4c in local: flag off, flag on, flag on with the head outcome removed
- Recorded: 2026-12-09

With the flag off the precheck refused the activation pattern as unknown. With it on, the declaration and the activation rules passed and found the in-cluster-ca flip in vps. With the head outcome removed it refused and named the missing confirmed outcome. Only the flag read of the local overlay and, in the third case, the head outcome text were injected.
