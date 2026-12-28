---
summary: Turn the switch flag-activate-measurement on in local, after a real run of the command
hypothesis: With the switch on in local, harness flag activate turns a declared flag on with no outcome, so its measurement can start
expected-outcome: A declared flag turns on in local by the tool, and a flag that is not declared changes no file
measurement: A real run of harness flag activate in a worktree, with the diff after each case
safety-pattern: feature-flagged
date: 2026-12-28
issue: 9601
---

# Idea 0362: flag-activate-measurement turns a harness flag on in local to measure it
