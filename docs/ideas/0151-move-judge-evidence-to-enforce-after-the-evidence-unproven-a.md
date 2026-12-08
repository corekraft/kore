---
summary: Move judge-evidence to enforce after the evidence-unproven audit window
hypothesis: With judge-evidence in enforce, the judge sends back a pull request whose Proof part does not prove the change, as missing-proof, before it can merge.
expected-outcome: After the move, no pull request merges with a Proof part that proves nothing, and the advisor finds at most 1 false finding in 10.
measurement: Count the evidence.would-refuse events that name evidence-unproven for 14 days from 2026-12-08. The advisor reads each one and decides if it is true or false. Move judge-evidence to enforce with guardrail request and guardrail activate only when at most 1 in 10 is false.
safety-pattern: feature-flagged
date: 2026-12-08
parent: https://github.com/corekraft/kore/issues/3039
issue: https://github.com/corekraft/kore/issues/3951
---

# Idea 0151: Move judge-evidence to enforce after the evidence-unproven audit window
