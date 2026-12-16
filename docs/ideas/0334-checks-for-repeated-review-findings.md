---
summary: Checks for review findings that repeat
hypothesis: Reviewers keep sending back the same findings: specs that mock against the unit-test mocking decision, and briefs that name a safety pattern which is not valid (feature-flagged for a dark-launched change); a lint rule and a brief-tool check catch these before review.
expected-outcome: Send-backs for rule-break and pattern-mismatch fall.
measurement: Send-backs per idea in the flow report over 14 days.
safety-pattern: no-behaviour-change
date: 2026-12-16
kind: harness
hypothesis-metric: rework.sendBacksPerIdea
hypothesis-direction: down
hypothesis-window: 14d
---

# Idea 0334: Checks for review findings that repeat
