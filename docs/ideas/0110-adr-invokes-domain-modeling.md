---
summary: The write-adr skill tells the writer to invoke the domain-modeling skill, so each ADR also updates its domain's glossary and context
hypothesis: write-adr records a decision but never invokes domain-modeling, so new terms and boundary changes in an ADR do not reach the domain's GLOSSARY.md or CHARTER.md; if write-adr invokes domain-modeling as a step, the ADR and the domain model change together.
expected-outcome: ADRs that introduce or change a domain term land with a matching GLOSSARY.md or CHARTER.md edit in the same PR, and fewer glossary drift fixes follow later.
measurement: Over 14 days before and after, the share of merged PRs adding an ADR that also touch the domain's GLOSSARY.md or CHARTER.md, and the count of later PRs that only fix glossary drift.
safety-pattern: no-behaviour-change
date: 2026-12-02
issue: https://github.com/corekraft/kore/issues/3053
---

# Idea 0110: Writing an ADR also invokes the domain-modeling skill
