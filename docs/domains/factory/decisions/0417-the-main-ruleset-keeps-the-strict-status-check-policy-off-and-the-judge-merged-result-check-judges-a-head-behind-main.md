---
status: accepted
summary: The declared main ruleset keeps the strict status check policy off, as the live ruleset does, so the judge's merge path checks a head behind main.
date: 2026-12-25
last-verified: 2026-12-26
---

# ADR 0417: The main ruleset keeps the strict status check policy off, and the judge's merged-result check judges a head behind main

Source: [The declared main ruleset says strict true, live is false](https://github.com/corekraft/kore/issues/6047)

Corrects: [The judge approves a pull request through its own tool before it merges](0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md), in its consequence about the ruleset's up-to-date rule.

## Context

The declared main ruleset in `.github/rulesets/main.json` had the strict status check policy on. The live ruleset had it off. With the policy off, an open pull request does not run its checks again after each merge to main.

## Decision

The declared main ruleset keeps `strict_required_status_checks_policy` off, as the live ruleset does. owner-main decided this on 2026-12-23. The owner approved it on 2026-12-25. A person made the edit.

The policy stays off because the repository runs a limited number of GitHub jobs at one time. With the policy on, each merge to main means that every other open pull request must update its branch. It must then run its checks again before it can merge. Those runs wait for the same jobs. Decide this again when the number of jobs no longer limits the merges.

## What covers a head behind main

With the policy off, the judge's merge path checks a head behind main. It runs two checks: the merged-result check, and the main-red gate, which refuses a merge while main is red.

These checks run in the merge path of the judge; the full run tests main as it was when it started.

## Consequences

- The ruleset's stale-review rule and the merge's `--match-head-commit` still refuse a head nobody verified.
