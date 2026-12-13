---
summary: Planned reboots, host upgrades and repairs go through one disruption path with a capacity budget
hypothesis: Planned reboots, host upgrades and repairs go through one disruption path. It asks the workloads if a node can stop. It allows one disruption for each machine at a time, and it waits if the pool would go below its capacity budget. Then maintenance cannot stop too much at one time.
expected-outcome: The research lists each path now and what each path needs to join one path.
measurement: List the separate paths now: the reboot window, host upgrades and repair. For each, name what it needs to join one path.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5518
---

# Idea 0278: Reboot, upgrade and repair take one path, with a budget

## Context

Lane: prod-path-lead. It is important when an environment has more than one node.
