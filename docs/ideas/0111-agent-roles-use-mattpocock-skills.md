---
summary: Roles beyond the griller invoke the mattpocock skills that fit them, such as grill-with-docs and domain-modeling, as a complement to their own definitions
hypothesis: Only the griller role uses the mattpocock skills today; if the roles in .claude/agents that question, research or write (researcher, answerer, writer, product-lead) invoke the parts that fit them, such as grill-with-docs to stress-test a brief and domain-modeling to keep terms and ADRs in step with the glossary, their output uses the domain language and needs fewer send-backs, without replacing the role definitions.
expected-outcome: Briefs, tickets and PRs from those roles use glossary terms, and fewer are sent back for wrong terms, missed domain boundaries or untested assumptions.
measurement: Over 14 days before and after, judge and challenger send-backs per idea in categories about terminology, domain boundaries or unexamined assumptions, and the share of PRs that add a term which also update the domain's GLOSSARY.md.
safety-pattern: no-behaviour-change
date: 2026-12-02
issue: https://github.com/corekraft/kore/issues/3055
---

# Idea 0111: Agent roles use parts of the mattpocock skills
