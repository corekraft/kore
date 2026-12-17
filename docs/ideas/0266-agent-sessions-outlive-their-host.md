---
summary: Each lane session keeps its state in an append-only log, so a host loss resumes sessions on another host
hypothesis: Each lane session keeps its state in an append-only log, and the agent loop and its sandbox are disposable. Then after a host loss or a machine move, sessions resume on another host and the agents do not stop.
expected-outcome: After a host stops, most test sessions resume on another host with little lost work.
measurement: Stop a host that runs test sessions. Count the sessions that resume on another host, and the work that they lost.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5490
---

# Idea 0266: Agent sessions outlive their host

## Context

Lane: harness-lead. The machine move of 2026-12-11 stopped all agents.
