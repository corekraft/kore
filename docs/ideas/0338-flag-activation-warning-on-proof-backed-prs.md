---
summary: Quiet the flag-activation warning on proof-backed activation pull requests
hypothesis: The flag-activation audit rule warns on every environment.yaml flag edit; in the sessions from 2026-12-12 to 2026-12-16 it warned 34 times in 12 sessions, and all 7 overrides were activation pull requests that carried proof records and the advisor's ruling and that the owner merged, so the warning cost turns without catching a miss.
expected-outcome: The rule stays quiet when the edit is on a branch whose activation carries proof records, and still warns on a bare flag edit or flag activate with no proof; overrides of flag-activation in retro-scan fall to near zero.
measurement: rework.frictionPerIdea in harness flow report over the window, with retro-scan rules.audit flag-activation overridden and repeated counts before and after.
safety-pattern: no-behaviour-change
date: 2026-12-16
kind: harness
hypothesis-metric: rework.frictionPerIdea
hypothesis-direction: down
hypothesis-window: 14d
---

# Idea 0338: Quiet the flag-activation warning on proof-backed activation pull requests
