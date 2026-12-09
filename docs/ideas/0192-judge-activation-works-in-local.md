---
summary: judge-activation works in local
hypothesis: With judge-activation on in the local overlay, the judge's precheck passes a pull request that declares the activation pattern and turns one flag on outside local with a confirmed live run on its head, and refuses the same pull request when the head holds no outcome.
expected-outcome: The precheck passes the activation with its confirmed outcome, and refuses it with no outcome, naming the outcome to record.
measurement: A replay of the precheck on a test pull request in local, with the flag on, against a head with the outcome record and against a head without it.
safety-pattern: feature-flagged
date: 2026-12-09
issue: https://github.com/corekraft/kore/issues/4070
parent: #1404
---

# Idea 0192: judge-activation works in local

The flag is off in every overlay. It turns on in local only after a replay shows the precheck passes an activation with its proof and refuses one without it.
