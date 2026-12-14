---
summary: The unquoted heredoc tag refusal gets its own guardrail row, so role-read-only can retire with no gap
hypothesis: Once the unquoted heredoc tag refusal has its own guardrail row, role-read-only can retire (“Read-only roles are bounded by their role definitions, not the role-read-only guard” decision 1) with no gap in the heredoc refusal.
expected-outcome: Every unquoted heredoc tag refusal is recorded under unquoted-heredoc-tag, and none is left under role-read-only alone.
measurement: Count guard.block events by rule for unquoted-heredoc-tag and role-read-only over the audit window; role-read-only falls to zero for the heredoc refusal with no drop in refusals
safety-pattern: no-behaviour-change
date: 2026-12-01
issue: 2913
---

# Idea 0106: The unquoted heredoc tag refusal gets its own guardrail row
