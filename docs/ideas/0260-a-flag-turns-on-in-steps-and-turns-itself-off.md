---
summary: A platform flag turns on for one target first, widens step by step on good health, and turns itself off on a bad signal
hypothesis: A platform flag turns on for one app or one node first and checks health signals. It widens step by step, and it turns itself off on a bad signal. Then a bad change never reaches all targets, and no person must watch.
expected-outcome: A flagged change that is broken on purpose turns off before it reaches all targets on kore-nonprod.
measurement: On kore-nonprod, activate a flagged change that is broken on purpose. Count the targets that it reached, and record the time from the bad signal to the turn-off.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5484
---

# Idea 0260: A flag turns on in steps and turns itself off when health drops

## Context

Lane: evidence-lead. Now one activation turns a flag on for a full environment. It is near [Prove the automatic revert of a refuted change in local](https://github.com/corekraft/kore/issues/5412). It is part of the run, observe, turn off loop.
